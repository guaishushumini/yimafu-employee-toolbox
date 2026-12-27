const {createHash,randomBytes}=require('node:crypto')
const {ensure,allow,field,pick}=require('../../server/common.cjs')
const {identifier}=require('./manage.cjs')
const {agencyOf,enabled,identity}=require('../../server/access.cjs')
const {merchants,saveMerchant}=require('../../server/merchants.cjs')
const {stamp}=require('../hr/matching.cjs')

function allowedOrg(state,user){
 const actor=state.accounts?.find(a=>a.id===user.id)
 allow(user.role==='agent'&&actor?.role==='agent'&&enabled(state,actor)&&actor.agencyId===user.agencyId)
 const current=identity(state,actor)
 allow(current.canOpenVerify&&!current.initial&&!state.disabled.includes('verify'))
 const org=agencyOf(state,actor)
 ensure(org.shops.length<500,'代理商已达 500 家商户上限，请联系管理员')
 return org
}

// Never accept an existing shop ID or external ID from an agent. Keep the
// generated identifier across network retries without storing a phone in logs.
async function openMerchant({store,operator,body,site,call,locks,guard,need}){
 const delegated=operator.role==='admin'
 const keys=['name','phone','contact','agree']
 let user=operator
 if(delegated){
   const state=store.get()
   const target=state.accounts?.find(a=>a.role==='agent'&&a.id===body.agentId)
   allow(target&&enabled(state,target))
   user=identity(state,target)
   keys.push('agentId','sn','min_age','card_enabled')
 }
 allow(Object.keys(body).every(k=>keys.includes(k)))
 const by=delegated?operator.name+' 代 '+user.agencyName+' · '+user.name:user.name
 ensure(body.agree===true,'请核对商户信息并确认开户')
 const name=field(body.name,40),phone=body.phone,contact=field(body.contact,30,true)
 ensure(typeof phone==='string'&&/^1[3-9]\d{9}$/.test(phone),'请填写有效的 11 位商户登录手机号')
 const sn=delegated&&body.sn?identifier(body.sn,true):''
 const age=body.min_age??18,card=pick(body.card_enabled??false,[true,false])
 ensure(Number.isInteger(age)&&age>=18&&age<=100,'最低年龄须为 18 到 100 的整数')
 if(sn)need('devices.bind')
 const fingerprint=createHash('sha256').update(JSON.stringify([site,user.agencyId,user.id,phone,name,contact,age,card,sn])).digest('hex')
 const key='open/'+user.agencyId
 ensure(!locks.has(key),'本代理商正在开户，请稍后重试',409)
 locks.add(key)
 try{
   guard()
   const state=store.get()
   allowedOrg(state,user)
   const retry=state.verifyOpenings?.find(p=>p.fingerprint===fingerprint)
   const prior=merchants(state).find(m=>m.openingKey===fingerprint)
   if(prior){
     ensure(!prior.disabled&&prior.merchantType==='verify'&&prior.shops[0]===prior.openedShop&&
       agencyOf(state,user).shops.includes(prior.openedShop),'此商户已变更，请联系管理员核对',409)
     return {shopId:prior.openedShop,code:prior.code,existing:true}
   }
   if(card){
     need('platform')
     const config=await call('/config')
     ensure(config.default_card_template_id,'请先在综合平台配置默认会员卡模板')
   }
   const external=retry?.external||'FV'+randomBytes(12).toString('hex').toUpperCase().match(/.{12}/g).join('_')
   allowedOrg(store.get(),user)
   if(!retry){
     const fresh=structuredClone(store.get())
     const requests=fresh.verifyOpenings??=[]
     ensure(requests.filter(p=>p.userId===user.id).length<50,'有多个开户请求未确认，请联系管理员核对',409)
     requests.push({fingerprint,external,userId:user.id})
     fresh.logs.unshift({by,time:stamp(),action:'核验通 · 申请新增商户',ref:external})
     fresh.logs.length=Math.min(10000,fresh.logs.length)
     store.save(fresh)
   }
   let result
   try{
     result=await call('/merchants',{method:'POST',data:{
       external_id:external,name,phone,...(contact?{contact}:{}),min_age:age,card_enabled:card,...(sn?{device_sns:[sn]}:{})
     }})
   }catch(e){
     if(['PHONE_TAKEN','DEVICE_CONFLICT','DEVICE_DISABLED','SN_NOT_ALLOWED','INVALID_INPUT','SCOPE_REQUIRED'].includes(e.code)&&!retry){
       const latest=store.get()
       store.save({...latest,verifyOpenings:latest.verifyOpenings.filter(p=>p.fingerprint!==fingerprint)})
     }
     throw e
   }
   const m=result.merchant
   const next=structuredClone(store.get())
   const org=allowedOrg(next,user)
   const same=m?.external_id===external&&Number.isSafeInteger(m?.merchant_id)&&m.merchant_id>0&&
     m.name===name&&m.phone===phone
   const replay=retry&&result.created===false
   if(!same||!(result.created===true||replay)){
     next.verifyOpenings=next.verifyOpenings.filter(p=>p.fingerprint!==fingerprint)
     store.save(next)
     ensure(false,'平台未确认新商户身份，请联系最高管理员核对，未分配访问权限',409)
   }
   const id=String(m.merchant_id)
   ensure(!next.agencies.some(a=>a.shops.includes(id))&&!merchants(next).some(a=>a.shops.includes(id))&&
     !next.verifyAssignments?.some(p=>p.id===id),'商家 ID 已有归属，请联系最高管理员核对',409)
   // Save the shop, creator and both verification bindings in one snapshot.
   const account=saveMerchant(next,{merchantType:'verify',name,code:external,shopId:id,level:1})
   Object.assign(account,{createdBy:user.id,creatorAgencyId:org.id,openingKey:fingerprint,openedShop:id})
   org.shops.push(id)
   org.revision++
   for(const agencyId of [org.id,account.id])(next.verifyAssignments??=[]).push({agencyId,id,site,external})
   next.verifyOpenings=next.verifyOpenings.filter(p=>p.fingerprint!==fingerprint)
   next.logs.unshift({time:stamp(),by,action:'核验通 · 新增商户 · '+name+(sn?' · 绑定设备':'')+(card?' · 默认会员卡':''),ref:external})
   next.logs.length=Math.min(10000,next.logs.length)
   guard()
   store.save(next)
   return {shopId:id,code:external,existing:false,...(delegated?{phoneMatches:m.phone===phone,age:m.min_age,
     cardEnabled:m.card_enabled===true,defaultCard:card&&!m.card_template_id,bound:!!sn&&m.device_sns?.includes(sn)}:{})}
 }finally{locks.delete(key)}
}
module.exports={openMerchant}
