const {scrypt,randomBytes,timingSafeEqual}=require('node:crypto')
const derive=require('node:util').promisify(scrypt)
const {ensure,allow}=require('./common.cjs')
const {enabled}=require('./access.cjs')
const {saveMerchant,checkCreate}=require('./merchants.cjs')
const {normalize,entryFor,lookup,unique,phoneOf,providerProfile,setupFor}=require('./provider.cjs')
const {stamp}=require('../modules/hr/matching.cjs')
const validName=s=>/^[a-z0-9][a-z0-9._-]{2,39}$/.test(s)
const validPassword=p=>typeof p==='string'&&p.length>=10&&p.length<=128&&p.trim().length>=10
function passwords({store,actors,sessions,saveSessions=()=>{}}){
  let busy=0
  const limit=new Map()
  const dummy={salt:randomBytes(16).toString('hex'),hash:randomBytes(32).toString('hex')}
  async function hash(value,salt){
    ensure(busy<3,'当前登录较多，请稍后重试',429)
    busy++
    try{return await derive(value,Buffer.from(salt,'hex'),32,{N:32768,r:8,p:3,maxmem:48*1024*1024})}
    finally{busy--}
  }
  async function matches(entry,value){
    const e=entry?.hash?entry:dummy
    const buf=await hash(value,e.salt)
    return timingSafeEqual(buf,Buffer.from(e.hash,'hex'))&&e!==dummy
  }
  function throttle(key){
    const now=Date.now()
    for(const [k,x] of limit)if(x.until<=now)limit.delete(k)
    const slot=limit.get(key)||{until:now+60000,n:0}
    ensure(slot.n<8&&limit.size<4096,'操作较频繁，请一分钟后再试',429)
    slot.n++
    limit.set(key,slot)
  }
  const actor=id=>actors().find(x=>x.id===id)
  function checkSession(token,auth){
    ensure(sessions.get(token)===auth&&auth.exp>Date.now(),'登录已过期，请重新登录',401)
  }
  async function login(b){
    const username=normalize(b.username)
    const msg='账号或密码不正确，或账号已停用'
    ensure(/^[a-z0-9][a-z0-9._-]{0,39}$/.test(username)&&validPassword(b.password),msg,401)
    const e=lookup(store.get(),username)
    const key=e?'login/'+e.id:'unknown/'+username
    throttle(key)
    const ok=await matches(e,b.password)
    const u=ok&&actor(e.id)
    const current=lookup(store.get(),username)
    ensure(ok&&current?.hash===e.hash&&current.id===e.id&&enabled(store.get(),u)&&
      (b.portal??'provider')===(u.role==='merchant'?'merchant':'provider'),msg,401)
    limit.delete(key)
    return u
  }
  async function digest(password){
    const salt=randomBytes(16).toString('hex'),value=await hash(password,salt)
    return {salt,hash:value.toString('hex')}
  }
  async function initial(b,temporaryPassword){
    const phone=phoneOf(b.phone)
    return {phone,initial:true,...await digest(temporaryPassword||'a'+phone)}
  }
  async function prepare(profile,password){
    const {username,phone}=profile
    if(!phone)ensure(validName(username),'账号请填写 3 到 40 位字母、数字、点、短横线及下划线，以字母或数字开头')
    const p=normalize(password)
    ensure(validPassword(password)&&p!==username,'密码需为 10 到 128 个字符，且不能和账号相同')
    if(phone)ensure(p!==phone&&p!=='a'+phone,'新密码不能使用手机号或初始密码')
    return {...profile,...await digest(password)}
  }
  async function provision(user,b,token){
    allow(!b.id)
    checkCreate(store.get(),user,b)
    const auth=sessions.get(token)
    const entry=await prepare({username:normalize(b.username)},b.password)
    checkSession(token,auth)
    const s=structuredClone(store.get())
    unique(s,null,entry.username)
    const u=saveMerchant(s,b,user)
    ;(s.passwords??=[]).push({...entry,id:u.id})
    s.logs.unshift({time:stamp(),by:user.name,action:'开通商户 · '+u.name,ref:u.id})
    s.logs.length=Math.min(10000,s.logs.length)
    store.save(s)
    return {id:u.id}
  }
  async function change(user,b,token){
    const auth=sessions.get(token),id=b.id||user.id,self=id===user.id
    const u=actor(id)
    allow(enabled(store.get(),u)&&(self||user.role==='admin'&&u.managed&&u.role!=='admin'))
    throttle('edit/'+user.id)
    const state=store.get(),old=entryFor(state,id)
    const setup=self&&setupFor(state,u)
    if(self&&old?.hash&&setup!=='activate'&&(setup!=='phone'||b.password!==undefined)){
      ensure(typeof b.current==='string'&&b.current.length<=128&&await matches(old,b.current),'当前密码不正确')
    }
    const merchant=u.role==='merchant'
    const profile=merchant?{username:normalize(b.username)}:providerProfile(state,u,
      setup==='activate'?{}:setup==='phone'?{phone:b.phone}:b)
    let entry
    if(setup==='phone'&&b.password===undefined){
      ensure(!await matches(old,'a'+profile.phone)&&!await matches(old,profile.phone),'原密码与手机号或初始密码相同，请同时设置新密码')
      entry={...old,...profile}
    }else{
      if(setup==='activate'&&u.role==='manager'){
        ensure(typeof b.password==='string'&&b.password.length<=128&&!await matches(old,b.password),'新密码不能与临时密码相同')
      }
      entry=await prepare(profile,b.password)
    }
    checkSession(token,auth)
    const s=structuredClone(store.get())
    allow(enabled(s,actor(id)))
    ensure(entryFor(s,id)?.hash===old?.hash&&actor(id).revision===u.revision,'账号设置已变化，请刷新重试',409)
    unique(s,id,entry.username,entry.phone)
    s.passwords=[...(s.passwords||[]).filter(e=>e.id!==id),{...entry,id}]
    const action=setup==='phone'?'补充手机号码':(old?.hash?'修改':'设置')+'账号密码'
    s.logs.unshift({time:stamp(),by:user.name,action:action+' · '+u.name,ref:id})
    s.logs.length=Math.min(10000,s.logs.length)
    store.save(s)
    for(const [k,x] of sessions)if(x.id===id&&k!==token)sessions.delete(k)
    saveSessions()
    limit.delete('login/'+id)
    return {ok:true}
  }
  return {login,change,provision,initial,prepare}
}
module.exports={passwords}
