const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {once}=require('node:events')
const {initAdmin}=require('../scripts/init-admin.cjs')
const {createServer}=require('../server/start.cjs')
const {identity}=require('../server/access.cjs')
const {saveMerchant}=require('../server/merchants.cjs')
const {createVerify}=require('../modules/verify/service.cjs')
const password='testing-merchant-2026'
async function setup(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'merchant-test-'))
 const token='test-only-provider-'.repeat(3)
 const credentials={username:'provider',phone:'13800000100',password}
 await initAdmin(dir,{id:'admin',role:'admin'},credentials)
 const server=createServer({dir,demo:false,config:{users:[{id:'admin',name:'服务商',role:'admin'}]}})
 server.listen(0,'127.0.0.1');await once(server,'listening')
 t.after(()=>{server.close();fs.rmSync(dir,{recursive:true,force:true})})
 const req=key=>async(op,b={},status=200)=>{
  const res=await fetch('http://127.0.0.1:'+server.address().port+'/api/'+op,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+key},body:JSON.stringify(b)})
  const result=await res.json()
  assert.equal(res.status,status,op+' '+(result.error||''))
  return result
 }
 const login=async(b,status=200)=>req((await req('')('session',b,status)).session)
 const root=await login(credentials)
 const open=async(username,merchantType,shopId='',level=2)=>{
   const b={username,code:username,name:'测试商店',merchantType,shopId,password,level,grants:{hr:2,modules:2}}
   const {id}=await root('access/merchant',b)
   return {id,b,api:await login({username,password,portal:'merchant'})}
 }
 return {root,open,login,token,dir}
}
test('服务商与商户分入口，核验商户只能查自有门店，修改归属、停用、密码重置均撤销会话',async t=>{
 const {root,open,login,token,dir}=await setup(t)
 await login({portal:'merchant',username:'provider',password},401)
 await login({portal:'merchant',token},401)
 const {api,b,id}=await open('verify1','verify','115')
 await login(b,401)
 await login({...b,portal:'provider'},401)
 const h=await api('home')
 assert.equal(h.user.business,'verify')
 assert.deepEqual(h.catalog.map(x=>x.id),['appeals','verify'])
 assert.deepEqual(Object.entries(h.grants).filter(([,v])=>v),[['verify',2]])
 assert.equal((await api('verify/stats')).status,'pending')
 for(const op of ['launch/list','access/list','logs','access/merchant','hr/mine','battle/view','training/catalog','verify/connect','verify/recordsExport'])await api(op,{},403)
 await api('verify/stats',{shop:'116'},403)
 await api('verify/records',{preview:true},403)
 await api('access/password',{id:'admin',username:'admin',password},403)
 await root('access/grants',{id,grants:{hr:2}},403)
 await root('access/reset',{id},403)
 await root('access/merchant',{...b,username:'different',code:'different'},400)
 await root('access/merchant',{...b,shopId:'116',code:'different'},409)
 await root('access/merchant',{...b,merchantType:'invalid',id,revision:1},400)
 await root('access/merchant',{...b,id,revision:1,merchantType:'supermarket',level:1})
 await api('home',{},401)
 const user=await login({...b,portal:'merchant'})
 await user('verify/stats',{},403)
 assert.deepEqual((await user('launch/list')).designs.map(x=>x.kind),['超市','超市'])
 await user('launch/save',{},403)
 await root('disable',{id})
 await user('home',{},401)
 await login({...b,portal:'merchant'},401)
 await root('access/enable',{id})
 const active=await login({...b,portal:'merchant'})
 await root('access/password',{id,username:b.username,password:password+'-2'})
 await active('home',{},401)
 await login({...b,portal:'merchant'},401)
 const reset=await login({...b,portal:'merchant',password:password+'-2'})
 assert.equal((await reset('home')).user.role,'merchant')
 assert(!JSON.stringify([await root('access/list'),await root('logs')]).includes(password))
 assert(!fs.readFileSync(path.join(dir,'workspace.bin')).includes(password))
})
test('上架与核验隔离，商户模板和任务由服务端限定，管理员明确关联或收回',async t=>{
 const {root,open}=await setup(t)
 const a=await open('mall1','mall'),b=await open('market2','supermarket'),c=await open('mall3','mall')
 const cfg=await a.api('launch/list')
 assert.deepEqual(cfg.designs.map(x=>x.kind),['商城','商城'])
 assert.deepEqual(cfg.merchants,[])
 const draft={name:'某店',mode:'shop',appName:'示例商城',version:'1.0.0',desc:'展示本店商品和分类，支持搜索商品及整理购物清单。',
  shop:{...cfg.designs[0],phone:'400-111-1111',address:'示例街道'}}
 await a.api('launch/configure',{},403)
 await b.api('launch/save',draft,403)
 await a.api('launch/save',{...draft,agencyId:b.id})
 const r=(await a.api('launch/list')).rows[0]
 assert.equal(r.ownerId,a.id)
 assert.equal((await b.api('launch/list')).rows.length,0)
 assert.equal((await c.api('launch/list')).rows.length,0)
 await c.api('launch/remove',r,404)
 await a.api('launch/assign',{...r,agree:true,merchantId:b.id},403)
 await root('access/merchant',{...a.b,id:a.id,merchantType:'verify',revision:1,shopId:'410'},400)
 await root('launch/assign',{...r,agree:true})
 assert.equal((await a.api('launch/list')).rows.length,0)
 const task=(await root('launch/list')).rows[0]
 await root('launch/assign',{...task,agree:true,merchantId:b.id},400)
 await root('launch/assign',{...task,agree:true,merchantId:c.id})
 assert.deepEqual((await c.api('launch/list')).rows.map(x=>x.id),[r.id])
 await c.api('verify/stats',{},403)
})
test('核验商户按分配的商家 ID 和上游编号过滤门店、设备和记录',async()=>{
 let s={logs:[],disabled:[]}
 const account=saveMerchant(s,{code:'TEST1',name:'测试店',merchantType:'verify',shopId:'13'})
 const u=identity(s,account)
 const store={get:()=>s,save:v=>{s=v}}
 const shop={name:'一店',active:true,merchant_id:13,external_id:'ext13',min_age:18}
 const all=[shop,{...shop,merchant_id:14,external_id:'ext14',name:'二店'}]
 const fixtures={'/capabilities':{name:'网站',scopes:['merchants.read','devices.read','records'],all_sns:true},
   '/merchants':{page:1,has_more:false,rows:all},'/devices':{page:1,has_more:false,rows:all.map(m=>({sn:m.external_id,name:m.name,external_id:m.external_id}))},
   '/merchants/ext13':{merchant:shop},'/merchants/ext13/records':{page:1,pages:1,total:1,rows:[{shop_id:13,result:'pass'}]}}
 const service=createVerify({store,demo:false,config:{enabled:true,token:'test'},request:async(token,path)=>fixtures[path]})
 for(const op of ['shops','devices','records']){
   const obj=await service(u,op,{},()=>{})
   assert.equal(obj.status,'live')
   assert.equal(obj.data.rows.length,1)
   assert(!JSON.stringify(obj).includes('ext14'))
 }
 shop.external_id='new'
 assert.equal((await service(u,'shops',{},()=>{})).status,'unbound')
})

test('代理商商户目录按创建账号隔离，同组织和跨组织均不能越权，历史与公司商户不自动分配',async t=>{
 const {root,login,open}=await setup(t)
 const policy={verify:2,launch:2}
 const org=await root('access/agency',{name:'一区',code:'A',shops:['101','102','103'],grants:policy})
 const other=await root('access/agency',{name:'二区',code:'B',shops:['201'],grants:policy})
 const make=async(name,phone,agencyId,grants=policy)=>{
   const {id}=await root('issue',{name,phone,agencyId,grants})
   const api=await login({username:phone,password:'a'+phone})
   await api('access/password',{password})
   return {id,api,phone}
 }
 const a=await make('甲','13800000401',org.id),b=await make('乙','13800000402',org.id),c=await make('丙','13800000403',other.id)
 const company=await open('company1','verify','103')
 const shop=(code,id)=>({name:'测试商户'+code,username:code,code,merchantType:'verify',shopId:id,password,level:2})
 const ids=async api=>(await api('access/merchants')).accounts.map(m=>m.id)
 for(const u of [a,b,c])assert.deepEqual(await ids(u.api),[])
 const first=await a.api('access/merchant',{...shop('shopA','101'),createdBy:b.id,creatorAgencyId:other.id,agencyId:other.id})
 const second=await b.api('access/merchant',shop('shopB','102'))
 const third=await c.api('access/merchant',shop('shopC','201'))
 const mall=await a.api('access/merchant',{...shop('mallA'),merchantType:'mall'})
 assert.deepEqual(await ids(a.api),[first.id,mall.id])
 assert.deepEqual(await ids(b.api),[second.id])
 assert.deepEqual(await ids(c.api),[third.id])
 const all=await root('access/merchants')
 assert.equal(all.accounts.length,5)
 assert.equal(all.accounts.find(m=>m.id===first.id).creatorLabel,'一区 · 甲')
 const own=await a.api('access/merchants')
 assert(!JSON.stringify(own).includes('shopB')&&!JSON.stringify(own).includes('company1'))
 assert(!('agencies' in own)&&!('staff' in own)&&!('createdBy' in own.accounts[0]))
 await a.api('access/merchant',shop('outside','201'),403)
 await a.api('access/merchant',shop('bound','103'),400)
 await a.api('access/list',{},403)
 await a.api('accounts',{},403)
 await company.api('access/merchants',{},403)
 for(const id of [first.id,second.id,company.id]){
   for(const op of ['access/merchant','access/password','disable','access/enable'])
     await a.api(op,{id,revision:1},403)
 }
 await a.api('verify/stats',{shop:'102'},403)
 await a.api('verify/stats',{shop:'103'},403)
 await b.api('verify/stats',{shop:'101'},403)
 const merchant=await login({username:'shopA',password,portal:'merchant'})
 assert.equal((await merchant('verify/stats')).status,'pending')
 await root('disable',{id:first.id})
 assert.equal((await a.api('verify/stats')).status,'unbound')
 await root('access/enable',{id:first.id})
 await root('access/grants',{id:a.id,grants:{launch:1}})
 await a.api('access/merchants',{},401)
 const limited=await login({username:a.phone,password})
 assert.deepEqual(await ids(limited),[mall.id])
 assert.deepEqual((await limited('access/merchants')).merchantTypes.map(t=>t.id),['mall','supermarket','hardware','service'])
 await limited('access/merchant',{...shop('mallB'),merchantType:'mall'},403)
 await limited('access/merchant',shop('shopD','101'),403)
 await root('access/grants',{id:a.id,grants:{}})
 await (await login({username:a.phone,password}))('access/merchants',{},403)
 await root('access/grants',{id:a.id,grants:policy})
 await root('access/agency',{id:org.id,name:'一区',code:'A',shops:['102'],grants:policy})
 assert.deepEqual(await ids(await login({username:a.phone,password})),[mall.id])
 const closed=await login({username:'shopA',password,portal:'merchant'})
 assert.equal((await closed('verify/stats')).status,'unbound')
})
test('没有创建人信息的旧商户不会被代理商按组织、姓名或商家 ID 认领',()=>{
 const {visibleMerchants}=require('../server/merchants.cjs')
 const state={accounts:[],agencies:[{id:'org',shops:['16']}]}
 const old=saveMerchant(state,{name:'测试',code:'M1',shopId:'16',merchantType:'verify',createdBy:'a',creatorAgencyId:'org'})
 assert(!old.createdBy)
 assert.equal(visibleMerchants(state,{role:'agent',id:'a',name:'测试',agencyId:'org',grants:{verify:2}}).length,0)
 assert.equal(visibleMerchants(state,{role:'admin'}).length,1)
})
test('硬件和服务商户只可使用各自四套模板且任务互相隔离',async t=>{
 const {open}=await setup(t)
 const a=await open('device1','hardware'),b=await open('service1','service')
 for(const [user,other,kind] of [[a,b,'硬件商城'],[b,a,'服务']]){
   const {designs}=await user.api('launch/list')
   assert.deepEqual(designs.map(t=>t.kind),Array(4).fill(kind))
   const task={name:'示例店',mode:'shop',appName:'示例门店',version:'1.0.0',desc:'展示门店设备和服务信息，提供电话咨询。',shop:{...designs[0],phone:'400-111-1111',address:'示例街道'}}
   await other.api('launch/save',task,403)
   await user.api('launch/save',task)
   assert.deepEqual((await user.api('launch/list')).rows.map(r=>r.design),[designs[0].id])
 }
})
test('三个配图集与下载包可访问，其他 JPEG 文件不在公开清单',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'shop-assets-'))
 const server=createServer({dir,demo:true})
 server.listen(0,'127.0.0.1');await once(server,'listening')
 t.after(()=>{server.close();fs.rmSync(dir,{recursive:true,force:true})})
 const req=p=>fetch('http://127.0.0.1:'+server.address().port+'/'+p)
 for(const file of ['shop/devices.jpg','shop/services.jpg','shop/shops.jpg','assets/alipay-shop.zip']){
   const r=await req(file)
   assert.equal(r.status,200)
   assert.equal(r.headers.get('content-type'),file.endsWith('jpg')?'image/jpeg':'application/zip')
   assert(Buffer.from(await r.arrayBuffer()).equals(fs.readFileSync(path.join(__dirname,'../web',file))))
 }
 assert.equal((await req('shop/other.jpg')).status,404)
})
