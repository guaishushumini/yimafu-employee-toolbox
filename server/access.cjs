const {randomBytes,createHash}=require('node:crypto')
const {allow,ensure,pick,field,find,uid}=require('./common.cjs')
const keys=['verify','launch','battle','training','hr','modules']
const agentLimit={verify:2,launch:2,battle:2,training:2,hr:0,modules:0}
const independent={...agentLimit,modules:2}
const full=Object.fromEntries(keys.map(k=>[k,2]))
const none=Object.fromEntries(keys.map(k=>[k,0]))
function defaults(role){
 if(role==='admin')return {...full}
 if(role==='agent')return {...none}
 const staff=role==='hr'
 return {verify:0,launch:0,battle:1,training:staff?2:1,hr:staff?2:1,modules:1}
}
function policy(raw,limit=full){
 ensure(raw&&typeof raw==='object'&&!Array.isArray(raw)&&Object.keys(raw).every(k=>keys.includes(k)),'请核对业务板块')
 return Object.fromEntries(keys.map(k=>{
   const value=pick(raw[k]??0,[0,1,2])
   ensure(value<=(limit[k]??0),'所选权限超出代理商的授权范围')
   return [k,value]
 }))
}
function cap(grants,max){
 return Object.fromEntries(keys.map(k=>[k,Math.min(grants[k]??0,max[k]??0)]))
}
function agencyOf(state,u){return u.agencyId&&(state.agencies||[]).find(a=>a.id===u.agencyId)}
function enabled(state,a){
 if(!a||a.disabled)return false
 if(a.role==='agent'||a.agencyId){const org=agencyOf(state,a);return !!org&&!org.disabled&&a.role==='agent'}
 return true
}
// Project the actor into a safe request identity. Never expose authentication material.
function identity(state,u){
 const {id,name,no}=u
 const org=agencyOf(state,u)
 const grants=u.role==='admin'?defaults('admin'):cap(u.grants||defaults(u.role),u.role==='agent'?cap(org?.grants||none,agentLimit):full)
 const role=u.role==='admin'?'admin':u.role==='agent'?'agent':grants.hr===2?'hr':'employee'
 return {id,name,no,role,grants,agencyId:org?.id||'',agencyName:org?.name||''}
}
function accountList(state,users){
 return users.map(u=>({...identity(state,u),managed:!!u.managed,bound:!!u.openid,disabled:!!u.disabled,
  independent:!!u.independent,orgDisabled:!!agencyOf(state,u)?.disabled,revision:u.revision||0}))
}
function assignToken(u){
 const token=randomBytes(32).toString('base64url')
 u.tokenHash=createHash('sha256').update(token).digest('hex')
 delete u.openid
 return token
}
function change(u,ctx){
 u.revision=(u.revision||0)+1
 ;(ctx.revoke??=[]).push(u.id)
}
function checkRevision(u,b){
 if(b.revision!==undefined)ensure(b.revision===(u.revision||0),'设置已变化，请刷新后重试',409)
}
function accounts(state,route,b,ctx,log){
 const users=ctx.users,all=state.accounts??=[],orgs=state.agencies??=[]
 if(route==='accounts')return accountList(state,users)
 if(route==='access/list')return {accounts:accountList(state,users),agencies:orgs.map(a=>({...a,count:all.filter(x=>x.agencyId===a.id).length})),
   staff:state.hr.staff.filter(s=>!users.some(u=>u.no===s.no)).map(({id,no,name,dept})=>({id,no,name,dept}))}
 if(route==='access/agency'){
   const org=b.id?find(orgs,b.id):{id:uid(),revision:0,disabled:false}
   checkRevision(org,b)
   const name=field(b.name,40),code=field(b.code,28).toUpperCase()
   ensure(/^[A-Z0-9_-]+$/.test(code),'代理商编号仅限字母、数字、短横线和下划线')
   ensure(!orgs.some(a=>a!==org&&(a.name===name||a.code===code)),'代理商名称或编号重复')
   const grants=policy(b.grants,agentLimit)
   ensure(Array.isArray(b.shops)&&b.shops.length<=500,'单个代理商最多绑定 500 家商家')
   const shops=[...new Set(b.shops.map(x=>String(x).trim()))]
   ensure(shops.every(x=>/^[1-9]\d{0,14}$/.test(x)),'请填写综合平台的数字商家 ID')
   const taken=new Set(orgs.filter(a=>a!==org).flatMap(a=>a.shops))
   ensure(!shops.some(x=>taken.has(x)),'部分商家已绑定其他代理商，请核对归属')
   Object.assign(org,{name,code,grants,shops,revision:org.revision+1})
   if(!b.id)orgs.push(org)
   for(const u of all.filter(x=>x.agencyId===org.id)){
     u.grants=cap(u.grants,grants)
     change(u,ctx)
   }
   log((b.id?'修改代理商权限 · ':'新建代理商 · ')+org.name,org.id)
   return {id:org.id}
 }
 if(route==='access/agencyStatus'){
   const org=find(orgs,b.id);checkRevision(org,b)
   org.disabled=pick(b.disabled,[true,false]);org.revision++
   for(const u of all.filter(x=>x.agencyId===org.id))change(u,ctx)
   log((org.disabled?'停用代理商 · ':'启用代理商 · ')+org.name,org.id)
   return {id:org.id}
 }
 if(route==='issue'){
   let u
   if(b.agencyId){
     ensure(!b.id,'代理商账号请单独开通')
     const org=find(orgs,b.agencyId)
     allow(!org.disabled)
     u={id:uid(),managed:true,name:field(b.name,30),agencyId:org.id,role:'agent',grants:policy(b.grants,org.grants)}
     ensure(!all.some(x=>x.agencyId===org.id&&x.name===u.name),'该代理商已有同名账号')
   }else if(b.independent===true){
     ensure(!b.id&&!b.staffId,'请单独开通独立账号')
     u={id:uid(),managed:true,independent:true,name:field(b.name,30),role:'employee',grants:policy(b.grants,independent)}
     ensure(!users.some(x=>!x.agencyId&&x.name===u.name),'已有同名内部账号')
   }else{
     const staff=find(state.hr.staff,b.staffId)
     u=users.find(x=>x.no===staff.no)
     if(b.id){
       const target=find(all,b.id)
       allow(!target.agencyId&&target.id===u?.id)
       checkRevision(target,b)
       u=target
     }else{
       ensure(!u,'该员工已有账号')
       u={id:uid(),no:staff.no,name:staff.name,managed:true}
     }
     const role=pick(b.role||'employee',['hr','employee'])
     u.grants=b.grants?policy(b.grants):b.id&&u.grants&&role===u.role?u.grants:defaults(role)
     u.role=u.grants.hr===2?'hr':'employee'
   }
   if(!b.id||b.agencyId)all.push(u)
   u.disabled=false
   const token=assignToken(u)
   change(u,ctx)
   log('发放登录凭证 · '+u.name,u.id)
   return {id:u.id,token}
 }
 const u=find(all,b.id)
 checkRevision(u,b)
 const org=agencyOf(state,u)
 if(route==='access/grants'){
   u.grants=policy(b.grants,org?org.grants:u.independent?independent:full)
   if(!org)u.role=u.grants.hr===2?'hr':'employee'
   log('调整业务权限 · '+u.name,u.id)
 }else if(route==='access/reset'){
   allow(!org?.disabled&&!u.disabled)
   const token=assignToken(u)
   change(u,ctx)
   log('重置登录凭证 · '+u.name,u.id)
   return {id:u.id,token}
 }else if(route==='disable'||route==='access/enable'){
   ensure(Boolean(u.disabled)!==(route==='disable'),'账号状态已变化',409)
   u.disabled=route==='disable'
   let token
   if(u.disabled){delete u.tokenHash;delete u.openid}
   else{allow(!org?.disabled);token=assignToken(u)}
   change(u,ctx)
   log((u.disabled?'停用账号 · ':'启用账号 · ')+u.name,u.id)
   return {id:u.id,token}
 }else ensure(false,'无此操作',404)
 change(u,ctx)
 return {id:u.id}
}
module.exports={accounts,identity,enabled,agencyOf,defaults}
