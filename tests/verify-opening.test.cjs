const test=require('node:test')
const assert=require('node:assert/strict')
const {accounts,identity,verificationShops}=require('../server/access.cjs')
const {visibleMerchants}=require('../server/merchants.cjs')
const {createVerify}=require('../modules/verify/service.cjs')
const admin={role:'admin',name:'总管',grants:{verify:2}}
const body={name:'测试门店',phone:'13900009999',agree:true}
const org={id:'org',grants:{verify:1},name:'测试代理',shops:[],revision:1}
const agent={id:'a',name:'代理甲',role:'agent',agencyId:org.id,grants:{verify:1},canOpenVerify:true}
function setup(){
 let state=structuredClone({agencies:[org],accounts:[agent,{...agent,id:'b',name:'代理乙',canOpenVerify:false}],logs:[],disabled:[]})
 const store={get:()=>state,save:s=>{state=s}}
 const posted=[],options={template:'1234567'}
 let shop
 const request=async(token,path,{method,data}={})=>{
   if(path==='/capabilities')return {name:'site',all_sns:true,scopes:['stats','merchants.read','merchants.write','devices.bind','platform']}
   if(path==='/config')return {default_card_template_id:options.template}
   if(path==='/merchants'&&method==='POST'){
     posted.push(data)
     const created=!shop
     shop={...data,merchant_id:19,active:true,card_template_id:'',...options.override}
     if(options.interrupt)await options.interrupt()
     return {created,merchant:shop}
   }
   if(path==='/merchants')return {page:1,has_more:false,rows:[shop,{merchant_id:55,external_id:'unrelated',active:true,name:'别家门店',min_age:19}]}
   if(path==='/merchants/'+shop.external_id)return {merchant:shop}
   if(path==='/merchants/'+shop.external_id+'/stats')return {today:{total:0,pass:0,deny:0,error:0,issued:0},devices:{total:1,online:0},cards:0,members:0,days:[]}
   throw Error('unexpected route')
 }
 const verify=createVerify({store,demo:false,config:{enabled:true,token:'test'},request})
 const who=(i=0)=>identity(state,state.accounts[i])
 const run=(op,b={},u=who())=>verify(u,op,b,()=>{})
 const open=(b={},u)=>run('openMerchant',{...body,...b},u)
 return {open,run,posted,who,store,options}
}
test('单独新增权限允许开首店并查看本人门店，设备绑定仍按网站权限校验',async()=>{
 const {open,run,posted,who,store}=setup()
 assert.equal((await run('stats')).status,'unbound')
 for(const b of [{agentId:'b'},{shopId:'123'},{external_id:'other'},{device_sns:['abc']},{card_enabled:true},{min_age:21},{preview:true}]){
   await assert.rejects(open(b),{status:403})
 }
 await assert.rejects(open({},who(1)),{status:403})
 for(const op of ['create','device','bind','platform','edit'])await assert.rejects(run(op),{status:403})
 assert.equal(posted.length,0)
 const m=await open({sn:'X123'})
 assert.equal(m.shopId,'19')
 assert.equal((await open({sn:'X123'})).existing,true)
 assert.equal(posted.length,1)
 assert.deepEqual(posted[0].device_sns,['X123'])
 assert.match(m.code,/^FV[A-F0-9]{12}_[A-F0-9]{12}$/)
 assert.deepEqual(posted[0],{name:body.name,phone:body.phone,external_id:m.code,min_age:18,card_enabled:false,device_sns:['X123']})
 const s=store.get()
 assert.deepEqual(verificationShops(s,who()),['19'])
 assert.equal(visibleMerchants(s,who()).length,1)
 assert.equal(visibleMerchants(s,who(1)).length,0)
 assert.equal((await run('stats',{},who(1))).status,'unbound')
 assert.deepEqual((await run('stats')).ids,['19'])
 assert.equal((await run('shops')).status,'live')
 assert.deepEqual((await run('shops')).ids,['19'])
 await assert.rejects(run('stats',{shop:'19'},who(1)),{status:403})
 assert.equal((await run('records')).status,'scope')
 assert(!JSON.stringify(s).includes(body.phone))
})
test('最高管理员代办检查目标权限、固定模板和设备，并保留代办记录',async()=>{
 const {open,posted,who,store,options}=setup()
 const params={agentId:'a',card_enabled:true,sn:'AB01',min_age:18}
 await assert.rejects(open({...params,agentId:'b'},admin),{status:403})
 options.template=''
 await assert.rejects(open(params,admin),/默认会员卡模板/)
 assert.equal(posted.length,0)
 options.template='123456'
 const m=await open(params,admin)
 assert(m.defaultCard&&m.cardEnabled&&m.bound&&m.phoneMatches)
 assert.equal(m.age,18)
 assert.deepEqual(posted[0],{external_id:m.code,name:body.name,phone:body.phone,min_age:18,card_enabled:true,device_sns:['AB01']})
 assert.deepEqual(verificationShops(store.get(),who()),['19'])
 assert.equal(who().grants.verify,1)
 assert.match(store.get().logs[0].by,/总管.*代理甲/)
})
test('请求超时后重试复用外部编号，不会认领不匹配的商户',async()=>{
 const t=setup()
 t.options.interrupt=()=>{throw Error('timeout')}
 await assert.rejects(t.open(),/timeout/)
 assert.equal(t.store.get().agencies[0].shops.length,0)
 delete t.options.interrupt
 await t.open()
 assert.equal(t.posted[0].external_id,t.posted[1].external_id)
 assert.equal(t.store.get().verifyOpenings.length,0)
 const r=setup()
 r.options.override={phone:'13900008888'}
 await assert.rejects(r.open(),{status:409})
 assert.equal(r.store.get().agencies[0].shops.length,0)
})
test('开户中收回权限后不可写入，其他管理员不能添加特殊权限，关闭核验通自动清除',async()=>{
 const {options,store,open,who}=setup()
 options.interrupt=()=>{store.get().accounts[0].canOpenVerify=false}
 await assert.rejects(open(),{status:403})
 const s=store.get()
 assert.equal(s.agencies[0].shops.length,0)
 const manager={id:'manager',role:'manager',grants:{verify:2}}
 s.accounts.push(manager)
 s.agencies[0].managerId=manager.id
 const grant=(u,patch)=>accounts(s,u,'access/grants',{id:'a',grants:{verify:1},...patch},{users:s.accounts},()=>{})
 assert.throws(()=>grant(manager,{canOpenVerify:true}),{status:403})
 grant(admin,{canOpenVerify:true})
 assert.equal(who().canOpenVerify,true)
 grant(manager,{grants:{verify:0}})
 grant(manager,{grants:{verify:1}})
 assert.equal(who().canOpenVerify,false)
})
