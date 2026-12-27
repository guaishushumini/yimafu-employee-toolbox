const test=require('node:test')
const assert=require('node:assert/strict')
const {gateway,root}=require('../modules/verify/gateway.cjs')
const {createVerify}=require('../modules/verify/service.cjs')
const token='fv1_'+'t'.repeat(43)
const admin={role:'admin',name:'测试',grants:{verify:2}}
const agent={role:'agent',id:'a',name:'门店',agencyId:'x',grants:{verify:2}}
const one={external_id:'shop-A',merchant_id:101,name:'A 店',active:true,min_age:18,device_sns:['SN_123'],phone:'not-public'}
const two={external_id:'101',merchant_id:202,name:'B 店',active:true,min_age:20}
const stats={today:{total:1,pass:1,deny:0,error:0,issued:0},devices:{total:1,online:0},cards:3,members:3,days:[]}
function setup(){
 let s={disabled:[],logs:[],agencies:[{id:'x',shops:['101','202'],grants:{verify:2}}],
   accounts:['101','202'].map((id,i)=>({id:'merchant'+id,role:'merchant',shops:[id],merchantType:'verify',
     createdBy:i?'b':'a',creatorAgencyId:'x'}))}
 const store={get:()=>s,save:v=>{s=v}}
 const calls=[]
 const fixtures={
   '/capabilities':{name:'测试网站',all_sns:false,scopes:['merchants.read','merchants.write','devices.read','devices.bind','records','members','stats']},
   '/merchants':{page:1,has_more:false,rows:[two,one]},
   '/devices':{page:1,has_more:false,rows:[{sn:'SN_123',name:'甲',external_id:'shop-A',active:true},{sn:'SN_456',name:'乙',external_id:'101',active:false}]},
   '/merchants/shop-A':{merchant:one},'/merchants/shop-A/stats':stats,
   '/merchants/shop-A/records':{page:1,pages:1,total:1,rows:[{shop_id:101,result:'pass',phone:'not-public',alipay_uid:'secret',name_masked:'private'}]}
 }
 const req=gateway(async(url,init)=>{
   assert.equal(init.headers.Authorization,'Bearer '+token)
   assert(!init.headers.Origin)
   assert(url.href.startsWith(root+'/'))
   assert.equal(init.redirect,'error')
   const path=url.pathname.slice(new URL(root).pathname.length)
   calls.push({path,q:url.searchParams,body:init.body})
   if(path==='/merchants'&&init.method==='POST')return Response.json({ok:true,created:true,merchant:one},{status:201})
   if(path==='/merchants/shop-A/records'&&url.searchParams.get('temporary')==='1')return Response.json({ok:true,page:1,pages:1,total:1,rows:[{
     id:88,shop_id:101,created_at:'2026-12-27T10:00:00+08:00',result:'pass',is_adult:1,device_sn:'SN_123',device_name:'甲',verification_type:'temporary'
   }]})
   const d=fixtures[path]
   return d?Response.json({ok:true,...d}):Response.json({ok:false,code:'SCOPE_REQUIRED'},{status:403})
 })
 const service=createVerify({store,demo:false,request:req})
 const run=(op,b={},user=admin)=>service(user,op,b,()=>{})
 return {run,store,fixtures,calls}
}
test('v1 按网站权限与商家数字 ID 交集解析外部编号，去除敏感字段',async()=>{
 const m=setup()
 assert.equal((await m.run('stats')).status,'pending')
 await m.run('connect',{token})
 const s=await m.run('stats',{},agent)
 assert.equal(s.status,'live')
 assert.deepEqual(s.ids,['101'])
 assert.deepEqual((await m.run('shops',{},agent)).data.rows.map(x=>x.name),['A 店'])
 assert.deepEqual((await m.run('shops',{},{...agent,id:'b'})).ids,['202'])
 assert.equal((await m.run('shops',{},{...agent,id:'new'})).status,'unbound')
 assert.deepEqual((await m.run('stats',{preview:true},agent)).ids,['101'])
 await assert.rejects(m.run('stats',{shop:'202',preview:true},agent),{status:403})
 assert.equal(s.shop,'101')
 assert(m.calls.some(c=>c.path==='/merchants/shop-A/stats'))
 const devices=await m.run('devices',{},agent)
 assert.deepEqual(devices.data.rows.map(x=>x.sn),['SN_123'])
 const records=await m.run('records',{result:'pass',date_from:'2026-01-01'},agent)
 assert.equal(records.data.rows[0].result,'通过')
 assert(!JSON.stringify([s,devices,records,m.store.get().logs]).match(/fv1_|not-public|secret|private|B 店/))
 assert.equal(m.calls.at(-1).q.get('date_from'),'2026-01-01')
 const temporary=await m.run('temporary',{},agent)
 assert.equal(temporary.data.rows[0].adultCheck,'满18岁')
 assert(!JSON.stringify(temporary).match(/private|secret|not-public|mock_uid|name_masked|card_status|birth_date/))
 assert.equal(m.calls.at(-1).q.get('temporary'),'1')
 await assert.rejects(m.run('records',{shop:'202'},agent),{status:403})
 m.fixtures['/merchants/shop-A/records'].rows[0].shop_id=202
 assert.equal((await m.run('records',{},agent)).status,'offline')
 await assert.rejects(m.run('devices',{}, {...agent,grants:{verify:1}}),{status:403})
})
test('开户仅允许管理员使用已授权接口，服务端限制目标域名、请求参数和确认',async()=>{
 const m=setup()
 await m.run('connect',{token})
 const create={agree:true,external:'shop-A',name:'A 店',phone:'13900000000',sns:['SN_123'],unexpected:'drop'}
 await assert.rejects(m.run('create',create,agent),{status:403})
 await assert.rejects(m.run('create',{...create,external:'../admin'}),{status:400})
 await assert.rejects(m.run('create',{...create,agree:false}),{status:400})
 await assert.rejects(m.run('full',{...create,confirm:'shop-A'}),{status:403})
 const result=await m.run('create',create)
 assert(result.created)
 assert.deepEqual(JSON.parse(m.calls.at(-1).body),{external_id:'shop-A',name:create.name,phone:create.phone,device_sns:create.sns})
 assert(!JSON.stringify(m.store.get().logs).includes(create.phone))
 m.fixtures['/capabilities'].scopes=['merchants.read']
 await assert.rejects(m.run('create',create),{status:403})
 await m.run('disconnect',{agree:true})
 assert(!JSON.stringify(m.store.get()).includes(token))
})
test('无效密钥不覆盖原连接，商户授权撤销后无数据',async()=>{
 const m=setup()
 await m.run('connect',{token})
 await assert.rejects(m.run('connect',{token:'not-valid'}))
 assert.equal(m.store.get().verifyLink.token,token)
 m.fixtures['/merchants'].rows=[two]
 const result=await m.run('records',{},agent)
 assert.equal(result.status,'unbound')
 assert(!result.data)
 assert(!m.calls.find(x=>x.path.endsWith('/records')))
})
test('上游商户数字 ID 复用时，代理商不能继承新店的访问权',async()=>{
 const m=setup()
 await m.run('connect',{token})
 assert.equal((await m.run('stats',{},agent)).status,'live')
 m.fixtures['/merchants'].rows=[{...one,external_id:'replacement'}]
 const count=m.calls.length
 assert.equal((await m.run('shops',{},agent)).status,'unbound')
 assert.equal((await m.run('stats',{},agent)).status,'unbound')
 assert(!m.calls.slice(count).some(x=>x.path.includes('/replacement')))
})

function syncCase(){
 const state={disabled:[],logs:[],agencies:[],accounts:[]}
 const store={get:()=>state,save:v=>Object.assign(state,v)}
 const all=[one,{merchant_id:303,name:'新店',min_age:18,active:true}]
 const perms={name:'测试网站',all_sns:true,scopes:['merchants.read','stats','records','members','devices.read'],merchant_sync:'all',sync_data:true}
 const calls=[]
 const request=async(_,p,{query:q={}}={})=>{
   calls.push([p,q])
   if(p==='/capabilities')return perms
   if(p==='/merchants')return {rows:[one],page:1,has_more:false}
   if(p==='/devices')return {rows:[{sn:'SN_123',external_id:'shop-A',active:true}],page:1,has_more:false}
   assert.equal(p,'/merchant-sync')
   if(!q.resource){
     const m=all[q.after]
     const more=q.after+1<all.length
     return {rows:m?[{...m,sync_id:q.after+1}]:[],has_more:more,next_after:more?q.after+1:null}
   }
   const id=q.sync_id?all[q.sync_id-1].merchant_id:null
   const meta={merchant_id:id,sync_id:q.sync_id??null,resource:q.resource}
   if(q.resource==='stats')return {...meta,...stats,shops:q.sync_id?1:all.length}
   if(q.resource==='devices')return {...meta,page:1,has_more:false,rows:[
     {sn:'SN_123',merchant_id:101,sync_id:1,active:true},{sn:'SN_456',merchant_id:303,sync_id:2,active:true}]}
   return {...meta,total:1,pages:1,page:1,rows:[{shop_id:id,name_masked:'张*',age:22,uid:'****1234',phone:'not-public',is_adult:1,
     alipay_uid:'****1234',visits:1,pass_cnt:1,deny_cnt:0,result:'pass'}]}
 }
 const service=createVerify({store,demo:false,config:{enabled:true,token},request})
 return {run:(op,shop='',u=admin,syncId)=>service(u,op,{shop,syncId},()=>{}),calls,perms,all}
}
test('核验同步只给管理员增加可见范围，翻页、合并、自动读取新增并保留管理权限',async()=>{
 const {run,all,calls}=syncCase()
 const r=await run('shops')
 assert.equal(r.status,'live')
 assert.equal(r.synchronized,2)
 assert.equal(r.managed,1)
 assert.deepEqual(r.ids,['101','303'])
 assert.equal(r.data.rows[1].readOnly,true)
 assert.equal(r.data.rows[1].external,'')
 const devices=await run('devices')
 assert.equal(devices.data.total,2)
 assert.equal(devices.data.rows[1].readOnly,true)
 assert.equal((await run('devices','303')).data.rows[0].sn,'SN_456')
 assert.equal((await run('stats')).data.shops,2)
 assert.equal((await run('stats','303')).data.shops,1)
 all.push({merchant_id:404,name:'未来门店',min_age:18,active:true})
 assert.equal((await run('stats')).data.shops,3)
 const employee={...admin,role:'manager'}
 assert.deepEqual((await run('shops','',employee)).ids,['101'])
 assert.equal((await run('records','303',employee)).status,'scope')
 const temporary=await run('temporary','303')
 assert.equal(temporary.data.rows[0].adultCheck,'满18岁')
 const tempCall=calls.at(-1)
 assert.equal(tempCall[0],'/merchant-sync')
 assert.equal(tempCall[1].resource,'records')
 assert.equal(tempCall[1].temporary,'1')
})
test('只读会员、记录脱敏，撤销后无残留，名单模式禁止读取业务或导出',async()=>{
 const {run,perms}=syncCase()
 for(const op of ['records','members']){
   const res=await run(op,'303')
   assert.equal(res.status,'live')
   assert.equal(res.data.rows[0].age,22)
   assert.equal(res.data.rows[0].maskedName,'张*')
   assert(!JSON.stringify(res).includes('not-public'))
   await assert.rejects(run(op+'Export','303'),{status:403})
 }
 perms.sync_data=false
 assert.equal((await run('members','303')).status,'scope')
 perms.merchant_sync='none'
 assert.deepEqual((await run('shops')).ids,['101'])
 assert.equal((await run('stats','303')).status,'scope')
})
test('同步目录冲突时停止展示，不误合并同一数字编号',async()=>{
 const {run,all}=syncCase()
 all.push({...one})
 const r=await run('shops')
 assert.equal(r.status,'offline')
 assert.equal(r.data,undefined)
})

test('管理门店资料单独验权，名单及日志只保留手机尾号',async()=>{
 const {run,fixtures,store}=setup()
 const shop={...one,contact:'测试联系人',phone:'13800001234'}
 fixtures['/merchants'].rows=[shop]
 fixtures['/merchants/shop-A']={merchant:shop}
 fixtures['/capabilities'].scopes.push('platform')
 fixtures['/config']={default_card_template_id:'111222333'}
 await run('connect',{token})
 const dir=await run('shops',{q:'1234'})
 assert.equal(dir.data.rows[0].phoneTail,'1234')
 assert(!JSON.stringify(dir).includes(shop.phone))
 const b={external:'shop-A',shop:'101',checkDefault:true}
 const info=await run('shopInfo',b)
 assert.equal(info.template,'平台默认模板')
 assert.equal(info.phone,shop.phone)
 assert.equal(info.contact,shop.contact)
 assert.deepEqual(info.sns,shop.device_sns)
 await assert.rejects(run('shopInfo',b,agent),{status:403})
 await assert.rejects(run('shopInfo',{...b,shop:'202'}),{status:409})
 assert(!JSON.stringify([store.get().logs,await run('shops',{},agent)]).includes('1234'))
})

test('原版管理接口仅向最高管理员补充脱敏档案和核验结果，隐藏越权设备',async()=>{
 const {fixtures,run}=setup()
 const person={name_masked:'李*',age:24,cert_masked:'secret',mobile_masked:'secret',phone:'secret',uid:'private3142'}
 Object.assign(fixtures['/merchants/shop-A/records'].rows[0],person,{id:1001,is_adult:1,alipay_uid:'private3142',device_sn:'NOT-ALLOWED',device_name:'secret'})
 fixtures['/merchants/shop-A/members']={page:1,pages:1,total:1,rows:[{...person,is_member:true,visits:0,pass_cnt:0,deny_cnt:0,card_at:'2026-10-10T12:00:00'}]}
 await run('connect',{token})
 const params={shop:'101'}
 const record=(await run('records',params)).data.rows[0]
 const member=(await run('members',params)).data.rows[0]
 assert.equal(record.ageCheck,'达标')
 assert.equal(record.maskedName,'李*')
 assert.equal(record.code,'****3142')
 assert.equal(record.recordId,'1001')
 assert.equal(member.cardAt,'2026-10-10 12:00')
 assert.equal(member.last,'—')
 assert.equal(member.visits,0)
 assert.doesNotMatch(JSON.stringify([member,record]),/private|secret|NOT-ALLOWED/)
 assert.equal((await run('records',params,agent)).data.rows[0].age,undefined)
})

test('同步名单和业务开关独立，按同步编号合并已授权设备，不向同名门店转交旧筛选',async()=>{
 const {run,perms,all,calls}=syncCase()
 all[1].phone_last4='4501'
 const shops=await run('shops')
 assert.equal(shops.data.rows[1].devices,1)
 assert.equal(shops.data.rows[1].phoneTail,'4501')
 assert.equal((await run('records','303',admin,900)).status,'scope')
 perms.sync_data=false
 calls.length=0
 assert.equal((await run('shops')).data.rows[1].devices,null)
 assert.equal((await run('stats','303')).status,'scope')
 assert(!calls.some(([p,q])=>p==='/merchant-sync'&&q.resource))
})

test('管理范围汇总展示各门店，保留零值，会员人数不跨店相加，单店核对不扩大代理权限',async()=>{
 const {run,fixtures,calls}=setup()
 fixtures['/merchants/101/stats']={...stats,days:[{date:'2026-12-24',pass_:1,deny:0,error:1}]}
 const row={shop_id:202,created_at:'2026-12-24T12:01:01',name_masked:'陈*',uid:'sensitive'}
 fixtures['/merchants/101/records']={total:0,page:1,rows:[]}
 fixtures['/merchants/shop-A/members']={total:1,page:1,rows:[{...row,shop_id:101}]}
 fixtures['/merchants/101/members']={total:1,page:1,rows:[row]}
 await run('connect',{token})
 const screen=await run('stats',{compare:true})
 assert.equal(screen.grouped,true)
 assert.equal(screen.data.shops,2)
 assert.equal(screen.data.members,undefined)
 assert.equal(screen.data.today.total,2)
 assert.equal(screen.data.days[0].error,1)
 assert.equal(screen.data.rows.length,2)
 const records=await run('records',{compare:true,q:'甲',result:'pass'})
 assert.deepEqual(records.data.rows.map(x=>x.total),[0,1])
 assert(calls.filter(c=>c.path.endsWith('/records')).every(c=>c.q.get('q')==='甲'&&c.q.get('result')==='pass'))
 const members=await run('members',{compare:true})
 assert.doesNotMatch(JSON.stringify(members),/sensitive|陈\*/)
 assert.equal((await run('stats',{compare:true,shop:'101'})).data.shops,1)
 assert.equal((await run('stats',{compare:true},agent)).grouped,undefined)
 assert.deepEqual((await run('stats',{compare:true},agent)).ids,['101'])
 fixtures['/merchants/101/records']={total:1,page:1,rows:[{shop_id:101}]}
 const conflict=await run('records',{compare:true})
 assert.equal(conflict.status,'offline')
 assert(!conflict.data)
})
