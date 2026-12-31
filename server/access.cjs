const {allow,ensure,pick,field,find,uid}=require('./common.cjs')
const {typeOf,types,merchants,saveMerchant,permittedTypes,visibleMerchants}=require('./merchants.cjs')
const {providerProfile,entryFor}=require('./provider.cjs')
const keys=['verify','launch','battle','training','hr','modules']
const agentLimit={verify:2,launch:2,battle:2,training:2,hr:0,modules:0}
const independent={...agentLimit,modules:2}
const full=Object.fromEntries(keys.map(k=>[k,2]))
const none=Object.fromEntries(keys.map(k=>[k,0]))
const templateRoles=['agent','employee','hr','manager']
const roleLimit=role=>role==='agent'?agentLimit:full
function defaults(role){
 if(role==='admin')return {...full}
 if(role==='agent')return {...agentLimit}
 if(role==='manager')return {...full}
 if(role==='merchant')return {...none}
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
function managerPolicy(raw){
 const grants=policy(raw)
 ensure(grants.hr!==1,'管理员没有员工档案，人事板块请选择关闭或管理')
 return grants
}
function roleDefaults(state,role){
 const stored=state?.rolePolicies?.[role]
 if(!stored)return defaults(role)
 return role==='manager'?managerPolicy(stored):policy(stored,roleLimit(role))
}
function rolePolicyView(state){
 return Object.fromEntries(templateRoles.map(role=>[role,roleDefaults(state,role)]))
}
function cap(grants,max){
 return Object.fromEntries(keys.map(k=>[k,Math.min(grants[k]??0,max[k]??0)]))
}
// Only management rights on agency-facing businesses can be delegated.
function delegable(manager){
 return Object.fromEntries(keys.map(k=>[k,manager?.grants?.[k]===2?agentLimit[k]:0]))
}
function supervisor(state,org){
 return org?.managerId&&state.accounts?.find(a=>a.id===org.managerId&&a.role==='manager')
}
function orgBlocked(state,org){
 if(!org||org.disabled)return true
 if(!org.managerId)return false
 const owner=supervisor(state,org)
 return !owner||!!owner.disabled
}
function orgLimit(state,org){
 if(!org)return none
 return cap(org.grants,org.managerId?delegable(supervisor(state,org)):agentLimit)
}
function canDelegate(user){
 return user.role==='manager'&&Object.values(delegable(user)).some(Boolean)
}
// Check before password work, then again against the exact snapshot being saved.
function checkAccess(state,user,route,b){
 if(user.role==='admin')return
 allow(b.employeeFeatures===undefined)
 if(route==='access/merchants'){
   allow(user.role==='agent'&&permittedTypes(state,user).length>0)
   return
 }
 allow(canDelegate(user))
 const owns=id=>!!id&&state.agencies?.some(a=>a.id===id&&a.managerId===user.id)
 if(route==='access/list'||route==='accounts')return
 if(route==='access/rolePolicy'){
   allow(user.role==='admin')
   return
 }
 if(route==='access/agency'||route==='access/agencyStatus'){
   allow((!b.id&&route==='access/agency'||owns(b.id))&&
     (b.managerId===undefined||b.managerId===user.id))
   return
 }
 if(route==='issue'){
   allow(owns(b.agencyId)&&!b.id&&!b.independent&&!b.staffId&&(!b.role||b.role==='agent'))
   return
 }
 allow(['access/grants','disable','access/reset','access/enable'].includes(route))
 const target=state.accounts?.find(a=>a.id===b.id)
 allow(target?.role==='agent'&&owns(target.agencyId))
 // A delegated password reset must not give a supervisor the employee's access.
 if(target.employeeFeatures)allow(!['access/reset','access/enable'].includes(route))
}
function agencyOf(state,u){
 if(u.role==='merchant')return merchants(state).find(m=>m.id===u.id)
 return u.agencyId&&(state.agencies||[]).find(a=>a.id===u.agencyId)
}
// Restrict live verification and previews to the intersection of assigned
// shop IDs and active merchant accounts owned by this login.
function verificationShops(state,user){
 const source=agencyOf(state,user)
 const assigned=source?.shops||[]
 if(user.role==='merchant'&&source?.creatorAgencyId){
   const org=state.agencies?.find(a=>a.id===source.creatorAgencyId)
   if(orgBlocked(state,org)||!orgLimit(state,org).verify)return []
   return assigned.filter(id=>org.shops.includes(id))
 }
 if(user.role!=='agent')return assigned
 const mine=new Set(visibleMerchants(state,user).filter(m=>!m.disabled&&m.merchantType==='verify').flatMap(m=>m.shops))
 return assigned.filter(id=>mine.has(id))
}
function enabled(state,a){
 if(!a||a.disabled)return false
 if(a.role==='merchant')return !!typeOf(a)&&[1,2].includes(a.level)
 if(a.role==='agent'||a.agencyId)return a.role==='agent'&&!orgBlocked(state,agencyOf(state,a))
 return true
}
// Project the actor into a safe request identity. Never expose authentication material.
function identity(state,u){
 const {id,name,no}=u
 if(u.role==='merchant'){
   const type=typeOf(u)
   // A merchant is its own tenant. Never inherit company or reseller grants.
   return {id,name,role:'merchant',agencyId:id,agencyName:name,merchantType:type.id,business:type.business,
     typeName:type.name,kind:type.kind,code:u.code,level:u.level,shopId:u.shops[0]||'',
     grants:{...none,[type.business]:u.level},username:state.passwords?.find(e=>e.id===id)?.username||''}
 }
 const org=agencyOf(state,u)
 const source=u.role==='admin'?defaults('admin'):u.permissionsMode==='role'?roleDefaults(state,u.role):(u.grants||roleDefaults(state,u.role))
 const grants=u.role==='admin'?source:cap(source,u.role==='agent'?orgLimit(state,org):full)
 const role=['admin','manager','agent'].includes(u.role)?u.role:grants.hr===2?'hr':'employee'
 const employeeFeatures=role==='agent'&&u.employeeFeatures===true
 // The opt-in is per login. Never copy it to the agency or its role template.
 if(employeeFeatures)grants.modules=1
 const login=entryFor(state,id)
 return {id,name,no,role,grants,...(role==='manager'?{delegable:delegable(u),canDelegate:canDelegate(u)}:{}),
   ...(role==='agent'?{employeeFeatures,canOpenVerify:grants.verify>0&&u.canOpenVerify===true}:{}),
   username:login?.username||'',phone:login?.phone||'',initial:!!login?.initial,hasPassword:!!login?.hash,agencyId:org?.id||'',agencyName:org?.name||'',permissionMode:u.permissionsMode==='role'?'role':'personal'}
}
function accountList(state,users){
 return users.map(u=>({...identity(state,u),managed:!!u.managed,bound:!!u.openid,disabled:!!u.disabled,
  independent:!!u.independent,orgDisabled:u.role==='agent'&&orgBlocked(state,agencyOf(state,u)),revision:u.revision||0,permissionMode:u.permissionsMode==='role'?'role':'personal'}))
}
function clearPassword(state,u){
 const entry=entryFor(state,u.id)
 if(entry){delete entry.hash;delete entry.salt;delete entry.initial}
}
function setInitial(state,u,ctx,profile){
 ensure(ctx.initial?.phone===profile.phone&&ctx.initial.hash,'账号初始化失败')
 delete u.tokenHash
 delete u.openid
 state.passwords=[...(state.passwords||[]).filter(e=>e.id!==u.id),{...ctx.initial,...profile,id:u.id}]
}
function change(u,ctx){
 u.revision=(u.revision||0)+1
 ;(ctx.revoke??=[]).push(u.id)
}
function checkRevision(u,b){
 if(b.revision!==undefined)ensure(b.revision===(u.revision||0),'设置已变化，请刷新后重试',409)
}
function updateAgents(all,org,ctx){
 for(const u of all.filter(x=>x.role==='agent'&&x.agencyId===org.id)){
   u.grants=cap(u.grants,org.grants)
   if(!u.grants.verify)delete u.canOpenVerify
   change(u,ctx)
 }
}
function setVerifyOpening(u,b,root){
 if(b.canOpenVerify!==undefined){
   allow(root&&u.role==='agent')
   u.canOpenVerify=pick(b.canOpenVerify,[true,false])
 }
 if(!u.grants.verify)delete u.canOpenVerify
}
function setEmployeeFeatures(u,b,root){
 if(b.employeeFeatures===undefined)return
 allow(root&&u.role==='agent'&&!!u.agencyId)
 u.employeeFeatures=pick(b.employeeFeatures,[true,false])
}
function updateAgencies(all,orgs,manager,ctx){
 const limit=delegable(manager)
 for(const org of orgs.filter(x=>x.managerId===manager.id)){
   org.grants=cap(org.grants,limit)
   org.revision++
   updateAgents(all,org,ctx)
 }
}
function accounts(state,user,route,b,ctx,log){
 checkAccess(state,user,route,b)
 const users=ctx.users,all=state.accounts??=[],orgs=state.agencies??=[]
 const root=user.role==='admin',canBind=root||user.grants.verify===2
 if(route==='access/rolePolicy'){
   allow(root)
   const role=pick(b.role,templateRoles)
   const grants=role==='manager'?managerPolicy(b.grants):policy(b.grants,roleLimit(role))
   state.rolePolicies??={}
   state.rolePolicies[role]=grants
   for(const target of all.filter(x=>x.role===role&&x.permissionsMode==='role')){
     target.grants=role==='agent'?cap(grants,orgLimit(state,agencyOf(state,target))):{...grants}
     change(target,ctx)
   }
   log('调整角色默认权限 · '+role,role)
   return {role,grants,updated:all.filter(x=>x.role===role&&x.permissionsMode==='role').length}
 }
 if(route==='access/merchants'){
   const options=permittedTypes(state,user)
   const names=new Map(users.map(u=>[u.id,u.name]))
   const orgNames=new Map(orgs.map(a=>[a.id,a.name]))
   const directory=visibleMerchants(state,user).map(m=>{
     const row={...identity(state,m),disabled:!!m.disabled,revision:m.revision||0}
     if(!root)return row
     return {...row,creatorLabel:[orgNames.get(m.creatorAgencyId),names.get(m.createdBy)].filter(Boolean).join(' · ')}
   })
   return {merchantTypes:options,accounts:directory}
 }
 if(route==='accounts'||route==='access/list'){
   const visible=root?orgs:orgs.filter(a=>a.managerId===user.id)
   const ids=new Set(visible.map(a=>a.id))
   const accounts=accountList(state,root?users:all.filter(u=>u.role==='agent'&&ids.has(u.agencyId)))
   if(route==='accounts')return accounts
   return {merchantTypes:root?types:[],accounts,rolePolicies:root?rolePolicyView(state):undefined,agencies:visible.map(a=>({...a,grants:orgLimit(state,a),
     shops:canBind?a.shops:undefined,orgDisabled:orgBlocked(state,a),count:all.filter(x=>x.agencyId===a.id).length})),
     staff:root?state.hr.staff.filter(s=>!users.some(u=>u.no===s.no)).map(({id,no,name,dept})=>({id,no,name,dept})):[]}
 }
 if(route==='access/merchant'&&b.id){
   const m=saveMerchant(state,b)
   ;(ctx.revoke??=[]).push(m.id)
   log('修改商户归属 · '+m.name,m.id)
   return {id:m.id}
 }
 if(route==='access/agency'){
   const org=b.id?find(orgs,b.id):{id:uid(),revision:0,disabled:false}
   checkRevision(org,b)
   const name=field(b.name,40),code=field(b.code,28).toUpperCase()
   ensure(/^[A-Z0-9_-]+$/.test(code),'代理商编号仅限字母、数字、短横线和下划线')
   ensure(!orgs.some(a=>a!==org&&(a.name===name||a.code===code)),'代理商名称或编号重复')
   const managerId=root?(b.managerId===undefined?org.managerId||'':b.managerId):user.id
   ensure(typeof managerId==='string','请选择负责管理员')
   const owner=supervisor(state,{managerId})
   if(managerId)ensure(owner&&(!owner.disabled||org.managerId===managerId),'负责管理员不存在或已停用')
   const grants=policy(b.grants,managerId?delegable(owner):agentLimit)
   if(!root&&!b.id)ensure(Object.values(grants).some(Boolean),'请至少授权一个业务板块')
   if(!canBind)allow(b.shops===undefined||Array.isArray(b.shops)&&!b.shops.length)
   const requested=canBind?b.shops??org.shops??[]:org.shops||[]
   ensure(Array.isArray(requested)&&requested.length<=500,'单个代理商最多绑定 500 家商家')
   const shops=[...new Set(requested.map(x=>String(x).trim()))]
   ensure(shops.every(x=>/^[1-9]\d{0,14}$/.test(x)),'请填写综合平台的数字商家 ID')
   const taken=new Set(orgs.filter(a=>a!==org).flatMap(a=>a.shops))
   ensure(!shops.some(x=>taken.has(x)),'部分商家已绑定其他代理商，请核对归属')
   if(state.verifyAssignments)state.verifyAssignments=state.verifyAssignments.filter(p=>p.agencyId!==org.id||shops.includes(p.id))
   const reassigned=b.id&&(org.managerId||'')!==managerId
   Object.assign(org,{name,code,grants,shops,managerId,revision:org.revision+1})
   if(!b.id)orgs.push(org)
   updateAgents(all,org,ctx)
   log((reassigned?'转交代理商 · ':b.id?'修改代理商权限 · ':'新建代理商 · ')+org.name+(reassigned?' → '+(owner?.name||'最高管理员'):''),org.id)
   return {id:org.id}
 }
 if(route==='access/agencyStatus'){
   const org=find(orgs,b.id);checkRevision(org,b)
   org.disabled=pick(b.disabled,[true,false]);org.revision++
   updateAgents(all,org,ctx)
   log((org.disabled?'停用代理商 · ':'启用代理商 · ')+org.name,org.id)
   return {id:org.id}
 }
 if(route==='issue'){
   let u
   if(b.role==='manager'){
     allow(root)
     ensure(!b.id&&!b.staffId&&!b.agencyId&&!b.independent,'请单独开通管理员')
     u={id:uid(),managed:true,name:field(b.name,30),role:'manager',permissionsMode:b.permissionMode==='role'?'role':'personal',grants:managerPolicy(b.grants)}
     if(u.permissionsMode==='role')u.grants=roleDefaults(state,'manager')
     ensure(Object.values(u.grants).includes(2),'请至少选择一个管理板块')
     ensure(!users.some(x=>!x.agencyId&&x.name===u.name),'已有同名内部账号')
   }else if(b.agencyId){
     ensure(!b.id,'代理商账号请单独开通')
     const org=find(orgs,b.agencyId)
     allow(!orgBlocked(state,org))
     u={id:uid(),managed:true,name:field(b.name,30),agencyId:org.id,role:'agent',permissionsMode:b.permissionMode==='role'?'role':'personal',grants:policy(b.grants,orgLimit(state,org))}
     if(u.permissionsMode==='role')u.grants=cap(roleDefaults(state,'agent'),orgLimit(state,org))
     setVerifyOpening(u,b,root)
     setEmployeeFeatures(u,b,root)
     ensure(!all.some(x=>x.agencyId===org.id&&x.name===u.name),'该代理商已有同名账号')
   }else if(b.independent===true){
     ensure(!b.id&&!b.staffId,'请单独开通独立账号')
     u={id:uid(),managed:true,independent:true,name:field(b.name,30),role:'employee',permissionsMode:b.permissionMode==='role'?'role':'personal',grants:policy(b.grants,independent)}
     if(u.permissionsMode==='role')u.grants=cap(roleDefaults(state,'employee'),independent)
     ensure(!users.some(x=>!x.agencyId&&x.name===u.name),'已有同名内部账号')
   }else{
     const staff=find(state.hr.staff,b.staffId)
     u=users.find(x=>x.no===staff.no)
     if(b.id){
       const target=find(all,b.id)
       allow(!target.agencyId&&target.role!=='manager'&&target.id===u?.id)
       checkRevision(target,b)
       u=target
     }else{
       ensure(!u,'该员工已有账号')
       u={id:uid(),no:staff.no,name:staff.name,managed:true}
     }
     const role=pick(b.role||'employee',['hr','employee'])
     u.permissionsMode=b.permissionMode==='role'?'role':'personal'
     u.grants=u.permissionsMode==='role'?roleDefaults(state,role):b.grants?policy(b.grants):b.id&&u.grants&&role===u.role?u.grants:roleDefaults(state,role)
     u.role=u.grants.hr===2?'hr':'employee'
   }
   const profile=providerProfile(state,u,b)
   if(!b.id||b.agencyId)all.push(u)
   u.disabled=false
   setInitial(state,u,ctx,profile)
   change(u,ctx)
   log((u.role==='manager'?'开通管理员 · ':'开通账号 · ')+u.name,u.id)
   if(u.employeeFeatures)log('开通基础员工功能 · '+u.name,u.id)
   return {id:u.id,username:profile.username}
 }
 const u=find(all,b.id)
 checkRevision(u,b)
 if(u.role==='merchant'){
   allow(route==='disable'||route==='access/enable')
   ensure(Boolean(u.disabled)!==(route==='disable'),'商户状态已变化',409)
   u.disabled=route==='disable'
   change(u,ctx)
   log((u.disabled?'停用商户 · ':'启用商户 · ')+u.name,u.id)
   return {id:u.id}
 }
 const org=agencyOf(state,u)
 if(route==='access/grants'){
   const previousEmployeeFeatures=!!u.employeeFeatures
   setEmployeeFeatures(u,b,root)
   const limit=u.role==='manager'?full:org?orgLimit(state,org):u.independent?independent:full
   u.permissionsMode=b.permissionMode==='role'?'role':'personal'
   u.grants=u.permissionsMode==='role'?cap(roleDefaults(state,u.role),limit):u.role==='manager'?managerPolicy(b.grants):policy(b.grants,limit)
   const previous=!!u.canOpenVerify
   setVerifyOpening(u,b,root)
   if(u.role==='manager')updateAgencies(all,orgs,u,ctx)
   else if(!org)u.role=u.grants.hr===2?'hr':'employee'
   const label=previous===!!u.canOpenVerify?'调整业务权限':u.canOpenVerify?'允许新增核验商户':'收回新增核验商户权限'
   log(label+' · '+u.name,u.id)
   if(previousEmployeeFeatures!==!!u.employeeFeatures)log((u.employeeFeatures?'开通':'收回')+'基础员工功能 · '+u.name,u.id)
 }else if(route==='access/reset'||route==='access/enable'){
   const enabling=route==='access/enable'
   allow(!org||!orgBlocked(state,org))
   ensure(Boolean(u.disabled)===enabling,'账号状态已变化',409)
   const profile=providerProfile(state,u,{phone:ctx.initial?.phone})
   setInitial(state,u,ctx,profile)
   u.disabled=false
   if(enabling&&u.role==='manager')updateAgencies(all,orgs,u,ctx)
   change(u,ctx)
   log((enabling?'启用账号 · ':'重置密码 · ')+u.name,u.id)
   return {id:u.id,username:profile.username}
 }else if(route==='disable'){
   ensure(!u.disabled,'账号状态已变化',409)
   u.disabled=true
   if(u.role==='manager')updateAgencies(all,orgs,u,ctx)
   clearPassword(state,u)
   delete u.tokenHash
   delete u.openid
   log('停用账号 · '+u.name,u.id)
 }else ensure(false,'无此操作',404)
 change(u,ctx)
 return {id:u.id}
}
module.exports={accounts,identity,enabled,agencyOf,defaults,checkAccess,verificationShops}
