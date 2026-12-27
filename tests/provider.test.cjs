const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const crypto=require('node:crypto'),{once}=require('node:events')
const {createServer}=require('../server/start.cjs')
const {initAdmin}=require('../scripts/init-admin.cjs')
const {createStore}=require('../server/store.cjs')
const token=crypto.randomBytes(32).toString('hex')
const config={users:[{id:'admin',name:'管理员',role:'admin',tokenHash:crypto.createHash('sha256').update(token).digest('hex')}]}
const adminPhone='13800000200',password='test-account-setup-2026'
async function setup(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'provider-test-'))
 let server
 const restart=async()=>{
   if(server)await new Promise(resolve=>server.close(resolve))
   server=createServer({dir,demo:false,config})
   server.listen(0,'127.0.0.1')
   await once(server,'listening')
 }
 await initAdmin(dir,config.users[0],{username:'admin',password,phone:adminPhone})
 await restart()
 t.after(()=>{server.close();fs.rmSync(dir,{recursive:true,force:true})})
 const req=key=>async(op,b={},expected=200)=>{
   const res=await fetch('http://127.0.0.1:'+server.address().port+'/api/'+op,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+key},body:JSON.stringify(b)})
   const response=await res.json()
   assert.equal(res.status,expected,op+' '+(response.error||''))
   return response
 }
 const login=async(b,status)=>req((await req('')('session',b,status)).session)
 await login({token},401)
 const root=await login({username:'admin',password})
 return {root,login,dir,restart}
}
const member={independent:true,grants:{verify:1},name:'运营甲',username:'FWS900',phone:'13900000201'}
test('服务商必须留手机号，编号与手机号共用密码、权限和首次激活状态',async t=>{
 const {root,login,dir}=await setup(t)
 for(const phone of [undefined,'','12345678901','1380000000','138000000000',13800000000])await root('issue',{...member,phone},400)
 await root('issue',{...member,phone:adminPhone},409)
 await root('issue',{...member,username:'ADMIN'},409)
 await root('issue',{...member,username:member.phone},400)
 const issued=await root('issue',member)
 const {id}=issued
 assert(!('token' in issued))
 const entry=(await root('access/list')).accounts.find(a=>a.id===id)
 assert(entry.initial&&entry.phone===member.phone)
 const initial={portal:'provider',username:member.phone,password:'a'+member.phone}
 await login({...initial,portal:'merchant'},401)
 const first=await login(initial),other=await login({...initial,username:member.username})
 const h=await first('home')
 assert.equal(h.setup,'activate')
 assert(!('needToken' in h)&&!h.catalog&&!h.user.phone&&!h.user.username)
 for(const op of ['access/list','verify/stats','training/catalog','hr/mine','launch/list','logs','issue'])await first(op,{},403)
 await first('access/password',{password:initial.password},400)
 await first('access/password',{password,phone:adminPhone,username:'mismatch'})
 assert.equal((await first('home')).user.id,id)
 await other('home',{},401)
 await login(initial,401)
 await login({...initial,username:member.username},401)
 for(const username of [' FwS900 ',member.phone]){
   const me=await login({username,password})
   const home=await me('home')
   assert.equal(home.user.id,id)
   assert.equal(home.user.phone,member.phone)
   assert.equal(home.grants.verify,1)
   await me('access/list',{},403)
 }
 await root('access/merchant',{code:'M1',name:'门店',merchantType:'mall',username:member.phone,password,level:1},409)
 assert(!JSON.stringify(await root('logs')).includes(member.phone))
 assert(!fs.readFileSync(path.join(dir,'workspace.bin')).includes(member.phone))
})
test('服务商旧手机号迁移、商户手机号用户名保持原样、旧编号补手机号后密码继续可用',async t=>{
 const {root,login,dir,restart}=await setup(t)
 const memberId=(await root('issue',member)).id
 await root('access/password',{id:memberId,username:'fws0001',password})
 const shop={code:'M8',name:'门店',merchantType:'mall',username:'13900000204',password,level:1}
 await root('access/merchant',shop)
 const store=createStore(dir,false),s=store.get()
 for(const e of s.passwords){
   if(e.id==='admin')e.username=e.phone
   delete e.phone
 }
 store.save(s)
 await restart()
 const admin=await login({username:adminPhone,password})
 const h=await admin('home')
 assert.equal(h.user.phone,adminPhone)
 assert.equal(h.user.username,'fws0002')
 assert.equal((await (await login({username:'FWS0002',password}))('home')).user.id,'admin')
 const a=await login({username:'fws0001',password})
 assert.equal((await a('home')).setup,'phone')
 await a('verify/stats',{},403)
 await a('access/password',{phone:shop.username},409)
 await a('access/password',{phone:''},400)
 await a('access/password',{phone:member.phone,username:'ignored'})
 assert.equal((await a('home')).user.username,'fws0001')
 assert.equal((await (await login({username:member.phone,password}))('home')).user.id,memberId)
 const merchant=await login({...shop,portal:'merchant'})
 assert.equal((await merchant('home')).user.role,'merchant')
 await login({username:shop.username,password},401)
 await restart()
 assert.equal((await (await login({username:adminPhone,password}))('home')).user.username,h.user.username)
})
test('服务商换号、停用和重置，双入口同步失效且不释放他人手机号',async t=>{
 const {root,login}=await setup(t)
 const {id}=await root('issue',{...member,username:''})
 const person=await login({username:member.phone,password:'a'+member.phone})
 const page=await person('home')
 assert(page.setup==='activate'&&!('needToken' in page))
 await person('access/password',{password})
 const username=(await person('home')).user.username
 assert.match(username,/^fws\d+$/)
 const phone='13900000202'
 const another=await login({username:member.phone,password})
 await person('access/password',{username,current:password,password,phone:''},400)
 await person('access/password',{username,current:password,password,phone})
 await another('home',{},401)
 await login({username:member.phone,password},401)
 const now=await login({username:phone,password})
 await root('disable',{id})
 await now('home',{},401)
 await root('issue',{...member,name:'运营乙',phone},409)
 await root('access/enable',{id})
 await login({username:phone,password},401)
 await login({username,password},401)
 const reset=await root('access/reset',{id})
 assert(!('token' in reset))
 const recovered=await login({username, password:'a'+phone})
 assert.equal((await recovered('home')).setup,'activate')
 await recovered('access/password',{password:'changed-password-2026'})
 for(const key of [phone,username]){
  assert.equal((await (await login({username:key,password:'changed-password-2026'}))('home')).user.id,id)
 }
})
