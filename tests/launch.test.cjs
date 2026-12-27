const test=require('node:test')
const assert=require('node:assert/strict')
const crypto=require('node:crypto')
const {createLaunch}=require('../modules/launch/index.cjs')
const alipay=require('../modules/launch/alipay.cjs')
const {identity}=require('../server/access.cjs')
const keypair=()=>crypto.generateKeyPairSync('rsa',{modulusLength:2048,publicKeyEncoding:{type:'spki',format:'pem'},privateKeyEncoding:{type:'pkcs8',format:'pem'}})
const isv=keypair(),platform=keypair()
const appId='2026000000000001',merchant='2026000000000002',templateId='2026000000000003'
const draft={name:'测试商户',merchant,version:'1.0.0',mode:'existing',desc:'优化门店服务入口和页面展示，提升用户使用体验。'}
const settings={appId,templateId,privateKey:isv.privateKey,publicKey:platform.publicKey}
const cfg={appId,...alipay.keys(settings.privateKey,settings.publicKey)}
const admin={id:'admin',name:'管理员',role:'admin'}
const agent={role:'agent',id:'a',name:'A',agencyId:'one',grants:{launch:2}}
const other={...agent,id:'b',name:'B',agencyId:'two'}
const viewer={...agent,id:'c',grants:{launch:1}}
const token='sensitive-token-test'
function mock(){
  let s={logs:[],disabled:[],agencies:['one','two'].map(id=>({id,name:id,grants:{launch:2}}))}
  const store={get:()=>s,save:next=>{s=next}}
  const users=structuredClone([admin,agent,other,viewer])
  const calls=[],reply={
    redeem:{app_auth_token:token,auth_app_id:merchant},check:{status:'valid',auth_app_id:merchant},
    detail:{app_version:'1.0.0',status:'INIT',scan_result:'True'},audit:{},online:{},
    upload:{need_rotation:'true',build_status:'1'},build:{version_created:'true',create_status:'6'}
  }
  const service=createLaunch({store,actors:()=>users,demo:false,call:async(c,op,b,t)=>{
    calls.push({op,b})
    if(op==='categories'&&!s.launch.rows.length)assert.equal(t,undefined)
    else if(!['redeem','check','create','order'].includes(op))assert.equal(t,token)
    else assert.equal(t,undefined)
    if(reply[op] instanceof Error)throw reply[op]
    return reply[op]
  }})
  const api=(op,b={},u=agent)=>service.handle(identity(s,u),op,b)
  const row=()=>api('list').rows[0]
  const saved=()=>s.launch.rows[0]
  const uri=()=>new URL(new URL(api('authorize',row()).url).searchParams.get('redirect_uri'))
  async function callback(u=uri()){
    u.searchParams.set('app_auth_code','one-time-code')
    u.searchParams.set('app_id',appId)
    return service.callback(u.searchParams)
  }
  async function setup(mode='existing'){
    api('configure',settings,admin)
    api('save',{...draft,mode})
    assert.equal(await callback(),true)
  }
  const tick=async(n=1)=>{for(let i=0;i<n;i++){saved().at=0;await service.tick()}}
  return {users,calls,reply,api,row,saved,uri,callback,setup,tick,store}
}
test('正式站管理员只读检测已保存配置，区分未上线、拒绝与无法验签，不返回原始响应',async()=>{
  for(const [status,reply] of [
    ['ok',{mini_category_list:[]}],
    ['offline',Object.assign(Error(),{subCode:'isv.not-online-app',refusal:'private message'})],
    ['signature',Object.assign(Error(),{subCode:'isv.invalid-signature',refusal:'private message'})],
    ['refused',Object.assign(Error(),{subCode:'other',refusal:'private message'})],
    ['unverified',Error('unverified')]
  ]){
    const m=mock()
    const check=(actor=admin,id=appId)=>m.api('checkConfig',{appId:id},actor)
    assert.throws(()=>check(),{status:409})
    m.api('configure',settings,admin)
    assert.throws(()=>check(agent),{status:403})
    assert.throws(()=>check(admin,merchant),{status:409})
    const before=structuredClone(m.store.get())
    m.reply.categories=reply
    assert.deepEqual(await check(),{appId,status})
    await assert.rejects(check(),{status:429})
    assert.deepEqual(m.store.get(),before)
    assert.deepEqual(m.calls,[{op:'categories',b:{is_filter:true}}])
  }
})
test('服务商请求签名、表单参数和原文验签，拒绝未通过验签的状态',async()=>{
  assert.throws(()=>alipay.keys(isv.privateKey,isv.publicKey))
  for(const op of ['redeem','upload','audit']){
    const biz=op==='audit'?{app_version:'1.0.0',auto_online:'true',version_desc:draft.desc}:{grant_type:'authorization_code'}
    function response(bad){
      return async(url,{method,body})=>{
        assert.equal(url,'https://openapi.alipay.com/gateway.do')
        assert.equal(method,'POST')
        if(op==='audit'){assert(body instanceof FormData);assert.equal(body.get('auto_online'),'true');assert(!body.has('biz_content'))}
        else assert.deepEqual(JSON.parse(body.get('biz_content')),biz)
        const plain=Array.from(body.keys()).filter(k=>k!=='sign').sort().map(k=>k+'='+body.get(k)).join('&')
        assert(crypto.verify('RSA-SHA256',Buffer.from(plain),isv.publicKey,Buffer.from(body.get('sign'),'base64')))
        const raw='{ "code":"10000", "message": '+JSON.stringify('含有 " 和 } 的文本')+' }'
        const signature=crypto.sign('RSA-SHA256',Buffer.from(raw),platform.privateKey).toString('base64')
        const key=alipay.methods[op].replaceAll('.','_')+'_response'
        return new Response('{"'+key+'":'+(bad?raw.replace('文本','变更'):raw)+',"sign":"'+signature+'"}')
      }
    }
    assert.equal((await alipay.call(cfg,op,biz,'',response(false))).code,'10000')
    await assert.rejects(()=>alipay.call(cfg,op,biz,'',response(true)))
  }
})
test('授权回调一次有效，商户应用必须匹配，凭证不进入业务列表或日志',async()=>{
  const m=mock()
  m.api('save',draft)
  assert.throws(()=>m.api('authorize',m.row()))
  assert.throws(()=>m.api('configure',settings),{status:403})
  m.api('configure',settings,admin)
  const old=m.uri(),current=m.uri()
  assert.equal(await m.callback(old),false)
  m.reply.redeem.auth_app_id=appId
  assert.equal(await m.callback(current),false)
  assert.equal(m.row().authorized,false)
  assert.equal(await m.callback(current),false)
  const expired=m.uri();m.saved().expires=0
  assert.equal(await m.callback(expired),false)
  m.reply.redeem.auth_app_id=merchant
  assert(await m.callback())
  assert(!await m.callback(new URL('https://example.org/')))
  assert(!JSON.stringify([m.api('list',{},admin),m.store.get().logs]).match(/sensitive|one-time-code|PRIVATE KEY|PUBLIC KEY/))
  assert.throws(()=>m.api('save',{...m.row(),merchant:templateId}))
})
test('代理商隔离、只读、重复确认、关闭模块及排队期间撤回权限',async()=>{
  const m=mock();await m.setup()
  assert.equal(m.api('list',{},other).rows.length,0)
  assert.equal(m.api('list',{},viewer).rows.length,0)
  assert.equal(m.api('list',{},{...agent,grants:{launch:1}}).rows.length,1)
  const sibling={...viewer,grants:{launch:2}}
  assert.throws(()=>m.api('remove',m.row(),sibling),{status:404})
  assert.throws(()=>m.api('save',{...draft,copyFrom:m.row().id},sibling),{status:404})
  assert.throws(()=>m.api('save',draft,viewer),{status:403})
  assert.throws(()=>m.api('submit',{...m.row(),agree:true},other),{status:404})
  assert.throws(()=>m.api('submit',m.row()))
  const req={...m.row(),agree:true}
  m.api('submit',req)
  assert.throws(()=>m.api('submit',req),{status:409})
  await m.tick(2)
  m.users[1].grants.launch=0
  await m.tick()
  assert.equal(m.row().stage,'需处理')
  assert(!m.calls.some(x=>x.op==='audit'))
  m.store.get().disabled.push('launch')
  assert.throws(()=>m.api('list'),{status:403})
})
test('模板上传后等待版本创建和安全扫描，审核通过后以真实版本状态为准',async()=>{
  const m=mock();await m.setup('template')
  m.api('submit',{...m.row(),agree:true})
  m.reply.detail.scan_result='NAN'
  await m.tick(4)
  assert.equal(m.row().stage,'检查中')
  assert.equal(m.calls.find(c=>c.op==='upload').b.template_id,templateId)
  assert.deepEqual(JSON.parse(m.calls.find(c=>c.op==='upload').b.ext),{
    extEnable:true,ext:{merchantName:draft.name,appId:merchant}
  })
  m.reply.detail.scan_result='True'
  await m.tick(2)
  assert.deepEqual(m.calls.map(c=>c.op),['redeem','check','upload','build','detail','detail','audit'])
  assert.equal(m.calls.at(-1).b.auto_online,'true')
  assert.equal(m.row().stage,'审核中')
  m.reply.detail.status='AUDITING'
  await m.tick()
  m.reply.detail.status='RELEASE'
  await m.tick()
  assert.equal(m.row().stage,'已上架')
  assert.throws(()=>m.api('submit',{...m.row(),agree:true}))
})
test('提审超时不自动重发，手动上架前再次查询且必须明确确认',async()=>{
  const m=mock();await m.setup()
  m.reply.audit=Error('timeout')
  m.api('submit',{...m.row(),agree:true})
  await m.tick(6)
  assert.equal(m.row().stage,'需处理')
  assert.throws(()=>m.api('submit',{...m.row(),agree:true}))
  m.reply.detail.status='WAIT_RELEASE'
  m.api('sync',m.row());await m.tick(2)
  assert.equal(m.row().stage,'待上架')
  assert.throws(()=>m.api('submit',m.row()))
  m.api('submit',{...m.row(),agree:true});await m.tick(3)
  assert.equal(m.row().stage,'上架中')
  assert.deepEqual(m.calls.map(c=>c.op),['redeem','check','detail','audit','check','detail','check','detail','online'])
  m.reply.detail.status='RELEASE'
  await m.tick();assert.equal(m.row().stage,'已上架')
})
test('未通过安全扫描或版本不匹配时禁止提审',async()=>{
  for(const result of [{scan_result:'False'},{app_version:'1.2.3'}]){
    const m=mock()
    await m.setup()
    Object.assign(m.reply.detail,result)
    m.api('submit',{...m.row(),agree:true})
    await m.tick(4)
    assert.equal(m.row().stage,'需处理')
    assert.equal(m.calls.at(-1).op,'detail')
  }
})

const storefront=require('../web/shop/catalog.js')
const shopDraft={...draft,mode:'shop',merchant:'',appName:'测试小店',shop:{...storefront[0],phone:'400-000-0000',address:'测试路'}}
const request={agree:true,account:'mall@example.org',legal:'测试法人',license:'123456789012345678',company:'测试公司',contact:'测试联系人',mobile:'13800000000'}
const image='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+xJ1sAAAAASUVORK5CYII='
const materials={category:'1_2_3',slogan:'选购门店商品，到店自提',description:'提供商品信息及店铺服务，支持搜索与筛选。',screens:[image],logo:image,door:image}
async function createShop(){
 const m=mock()
 m.api('configure',{...settings,shopTemplateId:templateId,shopTemplateVersion:'1.1.0'},admin)
 m.api('save',shopDraft)
 assert.equal(m.row().stage,'待创建')
 assert.throws(()=>m.api('authorize',m.row()))
 assert.throws(()=>m.api('create',{...m.row(),...request,agree:false}))
 assert.throws(()=>m.api('create',{...m.row(),...request,mobile:'11'}))
 const b={...m.row(),...request}
 m.api('create',b)
 assert.throws(()=>m.api('create',b),{status:409})
 return m
}
test('企业代创建、商户确认、授权、构建、体验、类目、资料提审和自动上架',async()=>{
 const m=await createShop()
 m.reply.create={order_no:'P100'}
 await m.tick()
 assert.equal(m.row().stage,'待商户确认')
 assert.equal(m.calls[0].b.create_mini_request.out_order_no,m.row().outOrderNo)
 assert.equal(m.calls[0].b.create_mini_request.app_name,shopDraft.appName)
 assert(!JSON.stringify(m.store.get()).includes(request.mobile))
 m.reply.order={order_no:'P100',out_order_no:m.row().outOrderNo,status:'PROCESS'}
 await m.tick()
 assert.equal(m.row().merchant,'')
 assert.throws(()=>m.api('save',{...m.row(),name:'新店名'}))
 m.reply.order={...m.reply.order,status:'AGREED',min_app_id:merchant}
 m.api('order',m.row())
 await m.tick()
 assert.equal(m.row().merchant,merchant)
 assert.equal(m.row().stage,'待授权')
 assert.throws(()=>m.api('save',{...m.row(),merchant:templateId}))
 assert(await m.callback())
 assert.throws(()=>m.api('submit',{...m.row(),agree:true}))
 m.api('generate',{...m.row(),agree:true})
 await m.tick(4)
 assert.equal(m.row().uploaded,true)
 assert.equal(m.row().stage,'待提交')
 assert.throws(()=>m.api('generate',{...m.row(),agree:true}))
 const upload=m.calls.find(x=>x.op==='upload').b
 assert.equal(upload.template_version,'1.1.0')
 const config=JSON.parse(upload.ext)
 assert.equal(config.extEnable,true)
 assert.equal(config.ext.appId,merchant)
 assert.equal(config.ext.merchantName,shopDraft.name)
 assert.deepEqual(config.ext.shop.items,shopDraft.shop.items)
 assert(!config.ext.templatePreview)
 assert(!m.calls.some(x=>x.op==='audit'))
 m.reply.experience={};m.reply.preview={exp_qr_code_url:'https://qr.alipay.com/demo'}
 m.api('experience',{...m.row(),agree:true})
 await m.tick(4)
 assert.equal(m.row().preview,m.reply.preview.exp_qr_code_url)
 assert.equal(m.api('list',{},viewer).rows.length,0)
 assert(!m.api('list',{},{...agent,grants:{launch:1}}).rows[0].preview)
 m.reply.categories={mini_category_list:['零售','商超','便利店'].map((category_name,i)=>({category_name,category_id:String(i+1),parent_category_id:String(i)}))}
 assert.deepEqual((await m.api('categories',m.row())).choices,[{code:'1_2_3',name:'零售 / 商超 / 便利店'}])
 m.reply.requirements={category_require_info_list:[{category_code:'1_2_3',door_photo_required:true}]}
 assert((await m.api('requirements',{...m.row(),category:'1_2_3'})).door)
 assert.throws(()=>m.api('submit',{...m.row(),agree:true,materials:{...materials,logo:'bad'}}))
 m.api('submit',{...m.row(),agree:true,materials:{...materials,door:''}})
 await m.tick(3)
 assert.equal(m.row().note,'该类目需要门头照')
 assert(!m.saved().materials)
 m.api('submit',{...m.row(),agree:true,materials})
 assert(!JSON.stringify(m.row()).includes(image))
 await m.tick(4)
 const audit=m.calls.at(-1)
 assert.equal(audit.op,'audit')
 assert.equal(audit.b.auto_online,'true')
 assert.equal(audit.b.mini_category_ids,'1_2_3')
 assert.equal(audit.b.files.first_screen_shot.value,image)
 assert(!JSON.stringify(m.store.get()).includes(image))
 m.reply.detail.status='RELEASE'
 await m.tick()
 assert.equal(m.row().stage,'已上架')
})
test('代创建结果不明时仅查单，核验双订单号，超时或拒绝后重新申请需重新确认',async()=>{
 const m=await createShop()
 m.reply.create=Error('timeout')
 await m.tick(4)
 assert.equal(m.calls.length,1)
 assert.equal(m.row().stage,'需处理')
 assert.throws(()=>m.api('create',{...m.row(),...request}))
 m.reply.order={order_no:'other',out_order_no:'wrong',status:'AGREED',min_app_id:merchant}
 m.api('order',{...m.row(),orderNo:'other'})
 await m.tick()
 assert.equal(m.row().merchant,'')
 assert(!m.row().orderNo)
 m.reply.order={order_no:'right',out_order_no:m.row().outOrderNo,status:'REJECTED'}
 m.api('order',{...m.row(),orderNo:'right'})
 await m.tick()
 assert.equal(m.row().stage,'待创建')
 assert(!m.row().outOrderNo)
 assert.equal(m.calls.filter(x=>x.op==='create').length,1)
})
test('提审图片按 multipart 文件上传，签名仅包含文本字段',async()=>{
 const biz={app_version:'1.0.0',files:{app_logo:{type:'png',value:image}}}
 const result=await alipay.call(cfg,'audit',biz,token,async(url,{body})=>{
   assert(!body.has('files'))
   assert.equal(body.get('app_logo').type,'image/png')
   assert.equal(Buffer.from(await body.get('app_logo').arrayBuffer()).toString('base64'),image)
   const fields=Array.from(body.keys()).filter(k=>!['app_logo','sign'].includes(k)).sort().map(k=>k+'='+body.get(k)).join('&')
   assert(crypto.verify('RSA-SHA256',Buffer.from(fields),isv.publicKey,Buffer.from(body.get('sign'),'base64')))
   const raw='{"code":"10000"}'
   const sign=crypto.sign('RSA-SHA256',Buffer.from(raw),platform.privateKey).toString('base64')
   return new Response('{"alipay_open_mini_version_audit_apply_response":'+raw+',"sign":"'+sign+'"}')
 })
 assert.equal(result.code,'10000')
})
test('门店模板仅在开发及体验时展示示例，正式版校验生成版本中的门店归属',async t=>{
 const path=require.resolve('../web/shop/pages/home/index.js')
 t.after(()=>{delete global.Page;delete global.my;delete require.cache[path]})
 let spec
 global.Page=x=>{spec=x}
 require(path)
 const preview=require('../web/shop/ext.json')
 const load=(file,envVersion='release',appId=merchant)=>{
   global.my={getAccountInfoSync:()=>({miniProgram:{appId,envVersion}}),
     getExtConfigSync:()=>file.extEnable?file.ext:{},setNavigationBar(){}}
   const p={...spec,data:structuredClone(spec.data),setData(x){Object.assign(this.data,x)}}
   p.onLoad()
   return p.data
 }
 for(const env of ['develop','trial'])assert(load(preview,env).example)
 for(const env of ['release','gray'])assert(!load(preview,env).ready)
 assert(!load({},'trial').ready)
 const templateShell='2021007137615161'
 assert(load(preview,'release',templateShell).ready)
 assert(load({},'release',templateShell).ready)
 assert(!load({...preview,ext:{templatePreview:true,appId:templateShell}},'release',templateShell).ready)
 assert(!load({...preview,ext:{templatePreview:true,appId:'2021007136604747'}},'release',templateShell).ready)
 const m=mock()
 m.api('configure',{...settings,shopTemplateId:templateId},admin)
 m.api('save',{...shopDraft,merchant})
 assert(await m.callback())
 m.api('generate',{...m.row(),agree:true})
 await m.tick(2)
 const file=JSON.parse(m.calls.find(c=>c.op==='upload').b.ext)
 assert(!load(file,'release',templateId).ready)
 assert(!load({...file,extEnable:false}).ready)
 const live=load(file)
 assert(live.ready&&!live.example)
 assert.equal(live.name,shopDraft.name)
 assert.equal(live.shop.phone,shopDraft.shop.phone)
 assert.deepEqual(live.shop.items,shopDraft.shop.items)
})
test('模板预览可切换全部设计，切换时清空原来的选购清单和筛选条件',t=>{
 const path=require.resolve('../web/shop/pages/home/index.js')
 t.after(()=>{delete global.Page;delete global.my;delete require.cache[path]})
 let p
 global.Page=page=>{p={...page,setData(x){Object.assign(this.data,x)}}}
 global.my={getAccountInfoSync:()=>({miniProgram:{envVersion:'trial'}}),
   getExtConfigSync:()=>require('../web/shop/ext.json').ext,setNavigationBar(){},pageScrollTo(){}}
 require(path)
 p.onLoad()
 assert.deepEqual(p.data.designs.map(d=>d.id),storefront.map(t=>t.id))
 for(const theme of [...storefront.slice(1),storefront[0]]){
   p.search({detail:{value:'试查'}})
   p.change({currentTarget:{dataset:{i:0,delta:1}}})
   p.toggle()
   p.previewTheme({currentTarget:{dataset:{id:theme.id}}})
   assert.equal(p.data.theme.id,theme.id)
   assert.equal(p.data.count,0)
   assert.equal(p.data.cart,false)
   assert.equal(p.data.amount,'0.00')
   assert.equal(p.data.search,'')
   assert.equal(p.data.visible[0].title,theme.items[0].title)
   assert(p.data.shop.address.includes(theme.kind))
 }
})
test('门店模板读取实际配置，分类、搜索、选购数量及金额按分计算',t=>{
 const path=require.resolve('../web/shop/pages/home/index.js')
 t.after(()=>{delete global.Page;delete global.my;delete require.cache[path]})
 let spec,copied,phone
 global.Page=x=>{spec=x}
 require(path)
 for(const theme of storefront){
   const shop={...theme,phone:'400-000-0000'}
   global.my={getExtConfigSync:()=>({extConfig:{merchantName:'门店甲',shop}}),setNavigationBar(){},setClipboard:o=>{copied=o.text},makePhoneCall:o=>{phone=o.number},pageScrollTo(){}}
   const p={...spec,data:structuredClone(spec.data),setData(x){Object.assign(this.data,x)}}
   p.onLoad()
   assert.deepEqual(p.data.designs,[])
   p.previewTheme({currentTarget:{dataset:{id:storefront[1].id}}})
   assert.equal(p.data.name,'门店甲')
   assert.equal(p.data.theme.id,theme.id)
   p.search({detail:{value:theme.items[0].title}})
   assert.equal(p.data.visible.length,1)
   const event={currentTarget:{dataset:{i:0,delta:1}}}
   if(theme.kind==='服务'){
     p.change(event)
     assert.equal(p.data.count,1)
     p.toggle();p.copy();p.call()
     assert(copied.includes('咨询清单'));assert(!copied.includes('×'));assert.equal(phone,shop.phone)
     p.change(event)
     assert.equal(p.data.cart,false)
     continue
   }
   p.change(event);p.change(event)
   assert.equal(p.data.amount,(Number(theme.items[0].price)*2).toFixed(2))
   p.toggle();p.copy();p.call()
   assert(copied.includes('× 2'));assert.equal(phone,shop.phone)
   p.change({currentTarget:{dataset:{i:0,delta:-2}}})
   assert.equal(p.data.cart,false)
 }
})
test('硬件与服务模板可以存草稿，仅用支持它们的在架版本生成，计价与图集经过服务端校验',async()=>{
 assert.equal(storefront.length,12)
 for(const t of storefront.filter(x=>x.minVersion)){
   const m=mock(),shop={...t,phone:'400-000-0000',address:'测试门店'}
   const configure=v=>m.api('configure',{...settings,shopTemplateId:templateId,shopTemplateVersion:v},admin)
   configure('1.0.0')
   const save=item=>m.api('save',{...shopDraft,merchant,shop:{...shop,items:[{...shop.items[0],...item}]}})
   for(const bad of [{image:0},{image:48},{pricing:'other'},{pricing:'fixed',price:'0'},{detail:' '},{category:'全部'}])assert.throws(()=>save(bad))
   if(t.kind==='硬件商城')assert.throws(()=>save({pricing:'quote'}))
   m.api('save',{...shopDraft,merchant,shop})
   assert(await m.callback())
   for(const v of ['1.0.0','','1.0.9']){
     configure(v)
     assert.equal(m.api('list').designs.find(d=>d.id===t.id).compatible,false)
     assert.throws(()=>m.api('generate',{...m.row(),agree:true}),{status:409})
   }
   assert(!m.calls.some(c=>c.op==='upload'))
   configure('1.1.0')
   m.api('generate',{...m.row(),agree:true})
   await m.tick(2)
   const req=m.calls.find(c=>c.op==='upload').b
   assert.equal(req.template_version,'1.1.0')
   assert.deepEqual(JSON.parse(req.ext).ext.shop.items,t.items)
 }
})
test('硬件规格检索与咨询清单混合计价，面议不显示虚假合计',t=>{
 const path=require.resolve('../web/shop/pages/home/index.js')
 t.after(()=>{delete global.Page;delete global.my;delete require.cache[path]})
 let p,copied
 global.Page=x=>{p={...x,setData(d){Object.assign(p.data,d)}}}
 global.my={setNavigationBar(){},setClipboard:o=>{copied=o.text}}
 require(path)
 p.start({},true,storefront.find(x=>x.id==='counter'))
 p.search({detail:{value:'usb'}})
 assert.equal(p.data.visible.length,1)
 assert.equal(p.data.visible[0].src,'/devices.jpg')
 p.reset();assert.equal(p.data.visible.length,4)
 p.start({},true,storefront.find(x=>x.id==='install'))
 const tap=i=>p.change({currentTarget:{dataset:{i}}})
 tap(1);assert.equal(p.data.estimate,'¥59.00')
 tap(0);assert.equal(p.data.estimate,'¥188.00 起')
 tap(3);assert.equal(p.data.estimate,'需询价')
 p.copy();assert.match(copied,/面议/);assert(!copied.includes('188.00'))
 tap(3);tap(0);assert.equal(p.data.estimate,'¥59.00')
})
