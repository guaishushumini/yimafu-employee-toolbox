const {ensure}=require('./common.cjs')

const normalize=v=>typeof v==='string'?v.trim().toLowerCase():''
const mobile=s=>/^1[3-9]\d{9}$/.test(s)
const validNumber=s=>/^[a-z0-9][a-z0-9._-]{0,39}$/.test(s)&&!mobile(s)
const entryFor=(s,id)=>s.passwords?.find(e=>e.id===id)
const lookup=(s,key)=>key&&s.passwords?.find(e=>e.username===key||e.phone===key)
function phoneOf(value){
  const phone=normalize(value)
  ensure(mobile(phone),'请填写 11 位中国大陆手机号')
  return phone
}
function unique(s,id,username,phone){
  for(const key of [username,phone]){
    const owner=lookup(s,key)
    ensure(!owner||owner.id===id,key===phone?'该手机号已被使用':'该登录编号或账号已被使用',409)
  }
}
function providerProfile(s,u,b){
  const old=entryFor(s,u.id)
  const phone=phoneOf(b.phone===undefined?old?.phone:b.phone)
  let username=normalize(b.username===undefined?old?.username:b.username)
  if(!username){
    const staff=normalize(u.no)
    if(validNumber(staff)&&!lookup(s,staff))username=staff
    else{
      const reserved=new Set((s.passwords||[]).map(e=>e.username))
      let i=1
      do{username='fws'+String(i++).padStart(4,'0')}while(reserved.has(username))
    }
  }
  ensure(validNumber(username),'登录编号限 1 至 40 位字母、数字、点、短横线或下划线，以字母或数字开头，不能使用手机号')
  unique(s,u.id,username,phone)
  return {username,phone}
}
// Keep old mobile logins working, without treating merchant usernames as provider phones.
function upgradeProviders(store,users){
  if(!store.get().passwords?.some(e=>!e.phone&&mobile(e.username)))return
  const s=structuredClone(store.get())
  let changed=false
  for(const e of s.passwords||[]){
    if(e.phone||!mobile(e.username))continue
    const u=users.find(a=>a.id===e.id)
    if(!u||u.role==='merchant')continue
    Object.assign(e,providerProfile(s,u,{phone:e.username,username:''}))
    changed=true
  }
  if(changed)store.save(s)
}
function setupFor(s,u){
  if(u.role==='merchant')return ''
  const e=entryFor(s,u.id)
  if(e?.initial)return 'activate'
  if(!e?.hash)return 'register'
  return !e.phone?'phone':''
}
module.exports={normalize,entryFor,lookup,unique,phoneOf,providerProfile,upgradeProviders,setupFor}
