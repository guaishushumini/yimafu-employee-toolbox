const {ensure,allow,find,field,uid,pick}=require('./common.cjs')
const access=require('./access.cjs')
const hr=require('../modules/hr/index.cjs')
const {stamp,day}=require('../modules/hr/matching.cjs')
const native=require('../miniprogram/catalog.json')
function initial(demo){
  return {hr:require('../modules/hr/seed.cjs')(demo),logs:[],modules:[],disabled:[]}
}
const admin=user=>user.role==='admin'
function dispatch(state,user,route,b,context){
  const {demo,users}=context
  const log=(action,ref='')=>{
    state.logs.unshift({time:stamp(),by:user.name,action,ref})
    state.logs=state.logs.slice(0,10000)
    context.changed=true
  }
  const g=user.grants||access.defaults(user.role)
  const moduleManager=g.modules===2
  if(route.startsWith('battle/')){
    allow(g.battle>0)
    return require('./battles.cjs').battles(state,user,route.slice(7),b,log)
  }
  const built=native.map(m=>({...m,active:!state.disabled.includes(m.id),native:true}))
  const live=(g.modules?state.modules:[]).filter(m=>m.live&&m.active).map(m=>({...m.live,active:true,id:m.id,owner:m.owner,version:m.version}))
  const hrOn=!!g.hr&&!state.disabled.includes('hr')
  if(route==='home'){
    const tasks=hrOn?hr.mine(state.hr,user):[]
    const visible=built.filter(m=>m.active&&(g[m.id]??!user.agencyId))
    return {demo,user,grants:g,canHR:hr.authorized(user)&&hrOn,today:day(),tasks,
      catalog:[...visible,...live],
      built:admin(user)?built:visible,
      modules:g.modules?state.modules.filter(m=>moduleManager||m.ownerId===user.id):[],
      demoUsers:demo?users.filter(x=>!x.managed).map(({id,name,role})=>({id,name,role})):[]}
  }
  if(route.startsWith('hr/')){
    allow(hrOn&&(g.hr===2||['mine','respond'].includes(route.slice(3))))
    return hr.handle(state.hr,user,route.slice(3),b,log,context)
  }
  if(route==='logs'){
    allow(admin(user))
    return state.logs
  }
  if(route==='save'){
    allow(g.modules>0)
    const draft={name:field(b.name,20),summary:field(b.summary,60),body:field(b.body,2000)}
    ensure(!built.some(x=>x.name===draft.name),'名称与内置模块重复')
    let m
    if(b.id){
      m=find(state.modules,b.id)
      allow(m.ownerId===user.id)
      ensure(m.rev===b.rev && m.status!=='待审核','版本已更新或正在审核，请刷新')
    }else{
      m={id:uid(),ownerId:user.id,owner:user.name,rev:0,version:0,active:false}
      state.modules.unshift(m)
    }
    Object.assign(m,{draft,rev:m.rev+1,status:b.submit===true?'待审核':'草稿',time:stamp(),reason:''})
    log(b.submit?'提交模块审核':'保存模块草稿',m.id)
    return {id:m.id}
  }
  if(route==='decide'){
    allow(moduleManager)
    const m=find(state.modules,b.id)
    ensure(m.status==='待审核'&&m.rev===b.rev,'审核状态有变，请刷新',409)
    const ok=pick(b.action,['通过','退回'])==='通过'
    if(ok){
      ensure(!live.some(x=>x.name===m.draft.name&&x.id!==m.id),'已有同名模块')
      m.live={...m.draft};m.version++;m.active=true
    }
    m.status=ok?'已发布':'已退回'
    m.reason=ok?'':field(b.reason,180)
    m.rev++
    m.time=stamp()
    log('模块审核 · '+b.action,m.id)
    return {}
  }
  if(route==='toggle'){
    const m=[...built,...state.modules].find(x=>x.id===b.id)
    allow(m?.native?admin(user):moduleManager)
    ensure(m && (m.native||m.live),'请先完成发布')
    ensure(typeof b.active==='boolean'&&m.active!==b.active,'状态有变，请刷新')
    if(m.native)state.disabled=b.active?state.disabled.filter(x=>x!==b.id):[...state.disabled,b.id]
    else m.active=b.active
    log((b.active?'启用':'下架')+'模块',b.id)
    return {}
  }
  allow(admin(user))
  if(['accounts','issue','disable'].includes(route)||route.startsWith('access/'))return access.accounts(state,route,b,context,log)
  ensure(false,'无此功能',404)
}
module.exports={initial,dispatch}
