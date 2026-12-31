const {boardMessage}=require('./message-delivery.cjs')
const {ensure,allow,find,field,uid,pick,hasEmployeeFeatures}=require('./common.cjs')
const access=require('./access.cjs')
const {battles,companyScreen}=require('./battles.cjs')
const hr=require('../modules/hr/index.cjs')
const {stamp,day}=require('../modules/hr/matching.cjs')
const native=require('../miniprogram/catalog.json')
const feedback=require('../modules/feedback/index.cjs')
const wechat=require('../modules/wechat/index.cjs')
const album=require('../modules/album/index.cjs')
const notifications=require('./notifications.cjs')
const announcements=require('./announcements.cjs')
const wukong=require('../modules/wukong/index.cjs')
const duty=require('../modules/duty/index.cjs')
const appeals=require('../modules/appeals/index.cjs')
function initial(demo){
  return {hr:require('../modules/hr/seed.cjs')(demo),feedback:feedback.seed(),notifications:notifications.seed(),announcements:announcements.seed(),wukong:{calls:[]},album:{photos:[]},appeals:appeals.seed(),duty:{...duty.seed(),adminIds:demo?['admin']:[]},logs:[],modules:[],disabled:[],layouts:{}}
}
const admin=user=>user.role==='admin'
function dispatch(state,user,route,b,context){
  const {demo,users}=context
  const log=(action,ref='')=>{
    state.logs.unshift({time:stamp(),by:user.name,action,ref})
    state.logs=state.logs.slice(0,10000)
    context.changed=true
  }
  if(route.startsWith('album/')){
    allow(!state.disabled.includes('album'))
    context.log=log
    return album.handle(state,user,route.slice(6),b,context)
  }
  const g=user.grants||access.defaults(user.role)
  const moduleManager=g.modules===2
  if(route==='feedback/readAll'){
    const result=feedback.handle(state,user,'readAll',b,context)
    if(b.scope!=='feedback'){
      const rows=notifications.handle(state,user,'list',{},context)
      const n=state.notifications
      for(const item of rows)if(item.unread){
        n.reads[user.id]??={}
        n.reads[user.id][item.id]=stamp()
        context.changed=true
      }
    }
    // Announcements require an explicit acknowledgement. Reading the inbox
    // must not acknowledge an announcement or complete a pending task.
    return result
  }
  if(route.startsWith('feedback/')){
    allow(!state.disabled.includes('feedback'))
    const op=route.slice(9)
    if(['list','detail','people','messages','read','create','comment','react','report','claimReward','reward'].includes(op))return feedback.handle(state,user,op,b,context)
    allow(['admin','manager','hr'].includes(user.role))
    return feedback.handle(state,user,op,b,context)
  }
  if(route.startsWith('wechat/')){
    return wechat.handle(state,user,route.slice(7),b,context)
  }
  if(route.startsWith('notifications/')){
    const op=route.slice(14)
    allow(op==='list'||op==='read'||['admin','manager'].includes(user.role))
    return notifications.handle(state,user,op,b,context)
  }
  if(route.startsWith('announcements/')){
    const op=route.slice(14)
    allow(op==='list'||op==='ack'||['admin','manager'].includes(user.role))
    return announcements.handle(state,user,op,b,context)
  }
  if(route.startsWith('wukong/')){
    return wukong.handle(state,user,route.slice(7),b,context)
  }
  if(route.startsWith('duty/')){
    allow(!state.disabled.includes('duty')||duty.manager(state,user))
    return duty.handle(state,user,route.slice(5),b,context)
  }
  if(route.startsWith('appeals/'))return appeals.handle(state,user,route.slice(8),b,context)
  if(route.startsWith('battle/')){
    allow(g.battle>0)
    if(route==='battle/setScreen'||route==='battle/screen')allow(!demo)
    return battles(state,user,route.slice(7),b,log)
  }
  const built=native.map(m=>({...m,active:!state.disabled.includes(m.id),native:true}))
  const live=(g.modules?state.modules:[]).filter(m=>m.live&&m.active).map(m=>({...m.live,active:true,id:m.id,owner:m.owner,version:m.version}))
  const hrOn=!!g.hr&&!state.disabled.includes('hr')
  const catalogFor=()=>{
    const visible=built.filter(m=>{
      if(!m.active)return false
      if(m.id==='appeals')return appeals.canCreate(user,state)
      if(user.role==='merchant')return m.id===user.business&&g[m.id]>0
      if(['feedback','album','work'].includes(m.id)&&user.role==='agent')return hasEmployeeFeatures(user)
      if(m.id==='feedback')return !!user.staffId||g.hr>0||['admin','manager','hr'].includes(user.role)
      if(m.id==='duty')return !user.agencyId&&duty.manager(state,user)
      return g[m.id]??!user.agencyId
    })
    const training=visible.filter(m=>m.id==='training')
    return [...visible.filter(m=>m.id!=='training'),...live,...training]
  }
  const layoutFor=()=>{
    const saved=state.layouts?.[user.id]
    return {order:Array.isArray(saved?.order)?saved.order:[],columns:saved?.version>=2&&saved?.columns===2?2:3,version:2}
  }
  if(route==='layout/get')return layoutFor()
  if(route==='layout/save'){
    const catalog=catalogFor(),ids=new Set(catalog.map(m=>m.id))
    ensure(Array.isArray(b.order)&&b.order.length<=catalog.length,'布局顺序无效')
    const order=[]
    for(const id of b.order){
      ensure(typeof id==='string'&&ids.has(id),'布局包含不可用应用')
      if(!order.includes(id))order.push(id)
    }
    const pinned=catalog.filter(m=>m.pinned).map(m=>m.id)
    const normalized=[...pinned,...order.filter(id=>!pinned.includes(id))]
    for(const m of catalog)if(!normalized.includes(m.id))normalized.push(m.id)
    ensure(b.columns===2||b.columns===3,'布局列数无效')
    state.layouts??={}
    state.layouts[user.id]={order:normalized,columns:b.columns,version:2}
    context.changed=true
    return state.layouts[user.id]
  }
  if(route==='home'){
    const tasks=hrOn?hr.mine(state.hr,user):[]
    // 培训中心按账号的 training 权限展示。代理商也可以使用已授予的培训入口，
    // 由 training 接口继续执行服务端权限校验。吐槽大会在演示环境也保持可见，
    // 方便直接在微信体验版查看匿名评论和口令红包流程。
    const catalog=catalogFor()
    const messageCount=feedback.inbox(state.feedback,user).filter(x=>!x.readAt).length
    const notificationCount=(state.notifications?.items||[]).filter(x=>!x.archived&&(!x.expiresAt||Date.parse(x.expiresAt)>=Date.now())&&(x.audience==='all'||(x.audience==='staff'&&user.role!=='merchant')||(x.audience==='hr'&&['admin','manager','hr'].includes(user.role)))&&!state.notifications?.reads?.[user.id]?.[x.id]).length
    const announcementCount=(state.announcements?.items||[]).filter(x=>!x.archived&&(!x.expiresAt||Date.parse(x.expiresAt)>=Date.now())&&(x.audience==='all'||(x.audience==='staff'&&user.role!=='merchant')||(x.audience==='hr'&&['admin','manager','hr'].includes(user.role)))&&!state.announcements?.acks?.[user.id]?.[x.id]).length
    const trainingReportCount=(state.school?.reports||[]).filter(x=>x.status==='待查看'&&(user.role==='admin'||x.reviewerIds?.includes(user.id))).length
    const presence=context.presence?context.presence():{onlineEmployees:0,onlineStaff:0,updatedAt:new Date().toISOString()}
    return {demo,user,grants:g,canHR:hr.authorized(user)&&hrOn,appealManager:appeals.canManage(state,user),today:day(),tasks,messageCount,notificationCount,announcementCount,trainingReportCount,...presence,
      hasBattleScreen:!demo&&g.battle>0&&companyScreen(state,user),
      catalog,
      layout:layoutFor(),
      built:admin(user)?built:catalog.filter(m=>m.native),
      modules:g.modules?state.modules.filter(m=>moduleManager||m.ownerId===user.id):[],
      demoUsers:demo&&user.role!=='merchant'?users.filter(x=>!x.managed).map(({id,name,role})=>({id,name,role})):[]}
  }
  if(route.startsWith('hr/')){
    allow(hrOn&&(g.hr===2||['mine','respond','taskAttachment'].includes(route.slice(3))))
    const result=hr.handle(state.hr,user,route.slice(3),b,log,context)
    if(route==='hr/respond'){
      const ids=users.filter(u=>!u.agencyId&&u.role!=='merchant'&&access.enabled(state,u)&&access.identity(state,u).grants.hr===2).map(u=>u.id)
      boardMessage(state,context,ids,'人事任务提醒','有新的任务反馈，请进入人事板块查看',b.id)
    }
    return result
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
    if(b.submit===true){
      const ids=users.filter(u=>!u.agencyId&&u.role!=='merchant'&&access.enabled(state,u)&&access.identity(state,u).grants.modules===2).map(u=>u.id)
      boardMessage(state,context,ids,'模块审核提醒','有新的模块待审核，请进入模块中心查看',m.id)
    }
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
  if(['accounts','issue','disable'].includes(route)||route.startsWith('access/'))return access.accounts(state,user,route,b,context,log)
  allow(admin(user))
  ensure(false,'无此功能',404)
}
module.exports={initial,dispatch}
