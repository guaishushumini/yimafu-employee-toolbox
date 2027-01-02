const crypto=require('node:crypto')
const {enabled}=require('../../server/access.cjs')
const {ensure,allow,field,pick,find,uid,hasEmployeeFeatures}=require('../../server/common.cjs')
const {stamp}=require('../hr/matching.cjs')

function seed(){return {items:[],comments:[],reactions:[],reports:[],messages:[],deliveries:[]}}
const anonymousAliases=['黑猫警长','神秘人','观察员007','认真小熊','加班侠','星星旅人','远方来客','机灵鬼','兔子先生','小小发光体','云朵观察员','匿名骑士','暖心队友','火眼金睛','摸鱼侦探','玻璃海','未来信使','月亮邮差','灵感捕手','认真先生','轻风','纸飞机','柠檬汽水','小太阳','森林守望者','蓝色鲸鱼','芝士年糕','远行者','灰度观察员','星河旅人','甜橙','安静的树','小火苗','早起鸟','夜航船','白云','叮当猫','透明人','朔风','一颗小行星']
const randomAlias=()=>anonymousAliases[crypto.randomInt(anonymousAliases.length)]
function hydrateAliases(f,ctx){
  let changed=false
  for(const item of f.items||[])if(item.authorMode==='anonymous'&&!item.anonymousAlias){item.anonymousAlias=randomAlias();changed=true}
  for(const comment of f.comments||[])if(comment.authorMode==='anonymous'&&!comment.anonymousAlias){comment.anonymousAlias=randomAlias();changed=true}
  if(changed&&ctx)ctx.changed=true
}
const manager=u=>['admin','manager','hr'].includes(u.role)
const canRevealAnonymous=u=>u?.role==='admin'
function notify(state,userIds,type,title,summary,feedbackId,ctx,commentId){
  state.feedback.messages??=[]
  const created=[],eligible=new Set(ctx.users.filter(u=>recipient(state,u)).map(u=>u.id))
  for(const userId of new Set(userIds.filter(Boolean))){
    if(!eligible.has(userId))continue
    const message={id:uid(),userId,type,title,summary,feedbackId,readAt:'',createdAt:stamp(),...(commentId?{commentId}:{})}
    state.feedback.messages.unshift(message);created.push(message)
  }
  state.feedback.messages=state.feedback.messages.slice(0,20000)
  if(ctx?.wechat)for(const message of created)ctx.wechat.queue(state,[message.userId],message)
  return created
}
function visible(state,user,item){
  if(item.status==='隐藏'&&!manager(user))return false
  if(manager(user))return true
  if(item.authorId===user.id)return true
  if(item.audienceType==='all')return true
  if(item.audienceType==='boss')return user.role==='admin'||item.targetUserId===user.id
  return item.targetUserId===user.id
}
function recipient(state,u){return hasEmployeeFeatures(u)&&enabled(state,u)}
function broadcastRecipients(state,users,item){
  return new Set(users.filter(u=>u.id!==item.authorId&&recipient(state,u)).map(u=>u.id))
}
function missedRecipients(state,users,item){
  const missing=broadcastRecipients(state,users,item)
  for(const m of state.feedback.messages||[])if(m.feedbackId===item.id&&m.type==='feedback_new')missing.delete(m.userId)
  for(const d of state.feedback.deliveries||[])if(d.feedbackId===item.id&&d.eventType==='feedback_new')missing.delete(d.userId)
  return missing
}
function mayBackfill(state,user,item){
  const age=Date.now()-Date.parse(item.createdAt.replace(' ','T'))
  return user.role==='admin'&&item.authorId===user.id&&item.audienceType==='all'&&!item.deletedAt&&
    item.status!=='隐藏'&&!state.disabled?.includes('feedback')&&!item.reminderBackfillAt&&age>=0&&age<86400000
}
function backfill(state,user,id,ctx){
  const item=find(state.feedback.items,id)
  allow(mayBackfill(state,user,item))
  const ids=[...missedRecipients(state,ctx.users,item)]
  ensure(ids.length,'没有需要补发的账号',409)
  const created=notify(state,ids,'feedback_new','新的全员反馈','有一条全员反馈，请查看',item.id,ctx)
  for(const m of created)if(item.readBy?.includes(m.userId))m.readAt=m.createdAt
  item.reminderBackfillAt=stamp()
  ctx.changed=true
  return {count:created.length}
}
function people(state,users,user){return users.filter(x=>x.id!==user.id&&recipient(state,x)).map(x=>({id:x.id,name:x.name,role:x.role}))}
function canReadMessage(user,message){
  return message.userId===user.id&&(!message.feedbackId||hasEmployeeFeatures(user))
}
// Older versions sent a new-post notice to moderators even for their own posts.
function inbox(f,user){
  const authored=new Set((f?.items||[]).filter(x=>x.authorId===user.id).map(x=>x.id))
  return (f?.messages||[]).filter(m=>canReadMessage(user,m)).map(m=>
    m.type==='feedback_new'&&!m.readAt&&authored.has(m.feedbackId)?{...m,readAt:m.createdAt}:m)
}
function readStatus(f,user,item){
  const messages=(f.messages||[]).filter(x=>x.userId===user.id&&x.feedbackId===item.id)
  if(messages.some(x=>!x.readAt&&(x.type!=='feedback_new'||item.authorId!==user.id)))return '未读'
  if(messages.length||item.authorId===user.id||item.readBy?.includes(user.id))return '已读'
  return '未读'
}
function summary(f,item,users,viewer){
  const author=users.find(x=>x.id===item.authorId)
  const reward=item.reward?{amount:item.reward.amount,status:item.reward.status,claimedAt:item.reward.claimedAt||'',expiresAt:item.reward.expiresAt||'',note:item.reward.note||''}:null
  const row={...item,readStatus:readStatus(f,viewer,item),reward,authorName:item.authorMode==='anonymous'&&!canRevealAnonymous(viewer)?item.anonymousAlias||'匿名':author?.name||'已离职',targetName:users.find(x=>x.id===item.targetUserId)?.name||'',comments:0,reactions:0}
  if(!canRevealAnonymous(viewer)){
    delete row.authorMode
    delete row.anonymousAlias
    if(item.authorMode==='anonymous')delete row.authorId
  }
  delete row.readBy
  delete row.reminderBackfillAt
  return row
}
function handle(state,user,op,b,ctx){
  state.feedback??=seed(); const f=state.feedback, users=ctx.users
  // The inbox also contains the user's own appeals and duty reminders.
  if(op==='messages')return inbox(f,user).slice(0,100)
  if(op==='readAll'){
    const scope=pick(b.scope||'all',['all','feedback','notifications'])
    const at=stamp()
    let messages=0,posts=0
    for(const m of f.messages||[]){
      if(m.readAt||!canReadMessage(user,m))continue
      if(scope==='feedback'&&!m.feedbackId||scope==='notifications'&&m.type!=='notification')continue
      m.readAt=at
      messages++
    }
    if(scope!=='notifications'&&hasEmployeeFeatures(user)){
      for(const item of f.items){
        if(item.deletedAt||item.authorId===user.id||!visible(state,user,item)||item.readBy?.includes(user.id))continue
        item.readBy??=[]
        item.readBy.push(user.id)
        posts++
      }
    }
    if(messages||posts)ctx.changed=true
    return {messages,posts}
  }
  if(op==='read'){const m=find(f.messages,b.id);allow(canReadMessage(user,m));m.readAt=stamp();ctx.changed=true;return {}}
  allow(hasEmployeeFeatures(user))
  hydrateAliases(f,ctx)
  if(op==='people')return people(state,users,user)
  if(op==='list'){
    const sort=pick(b.sort||'latest',['latest','hot'])
    const category=['吐槽','建议','表扬','求助'].includes(String(b.category||''))?String(b.category):''
    const rows=f.items.filter(x=>!x.deletedAt&&visible(state,user,x)).filter(x=>!category||x.category===category).map(x=>summary(f,x,users,user)).filter(x=>b.read!=='unread'||x.readStatus==='未读')
    for(const x of rows){x.comments=f.comments.filter(c=>c.feedbackId===x.id&&!c.deletedAt).length;x.reactions=f.reactions.filter(r=>r.feedbackId===x.id).length}
    rows.sort((a,b)=>{
      if(sort==='hot'){
        const hotB=b.reactions*3+b.comments*2,hotA=a.reactions*3+a.comments*2
        if(hotB!==hotA)return hotB-hotA
      }
      const timeB=Date.parse(String(b.createdAt||'').replace(' ','T'))||0
      const timeA=Date.parse(String(a.createdAt||'').replace(' ','T'))||0
      return timeB-timeA
    })
    return rows
  }
  if(op==='create'){
    const audience=pick(b.audienceType,['all','boss','person']),category=pick(b.category,['吐槽','建议','表扬','求助'])
    const content=field(b.content,1000); const mode=pick(b.authorMode||'anonymous',['real','anonymous'])
    let targetUserId=''
    if(audience==='person'){targetUserId=String(b.targetUserId||'');ensure(users.some(x=>x.id===targetUserId&&x.id!==user.id&&recipient(state,x)),'请选择有效的指定人')}
    if(audience==='boss')targetUserId=users.find(x=>x.role==='admin')?.id||''
    const item={id:uid(),orgId:'company',authorId:user.id,authorMode:mode,anonymousAlias:mode==='anonymous'?randomAlias():'',audienceType:audience,targetUserId,category,content,status:'待查看',handlerId:'',handlerNote:'',createdAt:stamp(),updatedAt:stamp(),closedAt:'',deletedAt:''}
    f.items.unshift(item);ctx.changed=true
    const recipients=audience==='all'?[...broadcastRecipients(state,users,item)]:
      [targetUserId,...users.filter(manager).map(x=>x.id)].filter(id=>id!==user.id)
    notify(state,recipients,'feedback_new',audience==='all'?'新的全员反馈':'新的反馈','有一条新的反馈待查看',item.id,ctx)
    return summary(f,item,users,user)
  }
  if(op==='reward'){
    allow(['admin','manager'].includes(user.role));
    const item=find(f.items,b.id); ensure(!item.deletedAt,'反馈已移除',404)
    ensure(!item.reward||item.reward.status==='已领取','这条反馈已经有待领取的打赏')
    const amountText=String(b.amount??'').trim()
    const amount=amountText?Number(amountText):null
    if(amountText)ensure(Number.isFinite(amount)&&amount>=1&&amount<=200,'打赏金额需在 1 至 200 元之间')
    const password=field(b.password,20);ensure(password.length>=4,'口令至少 4 个字符')
    item.reward={id:uid(),amount:amount==null?'':Number(amount.toFixed(2)),passwordHash:crypto.createHash('sha256').update(password).digest('hex'),status:'待领取',claimedBy:'',claimedAt:'',expiresAt:field(b.expiresAt||'',30,true),createdBy:user.id,createdAt:stamp(),note:field(b.note||'搜索口令红包，领取',100,true)}
    item.updatedAt=stamp();ctx.changed=true
    const recipients=item.audienceType==='person'?[item.targetUserId]:item.audienceType==='boss'?[item.authorId]:users.filter(x=>x.role==='employee'||x.role==='hr').map(x=>x.id)
    notify(state,recipients,'feedback_reward','老板已发放口令红包',item.reward.amount?`这条反馈已获得 ${item.reward.amount} 元打赏，可凭口令领取`:'这条反馈已获得口令红包，可凭口令领取',item.id,ctx)
    return summary(f,item,users,user)
  }
  if(op==='claimReward'){
    const item=find(f.items,b.id); ensure(!item.deletedAt,'反馈已移除',404)
    allow(visible(state,user,item));const reward=item.reward;ensure(reward,'这条反馈还没有打赏');ensure(reward.status==='待领取','打赏已领取或不可用');if(reward.expiresAt)ensure(reward.expiresAt>=new Date().toISOString().slice(0,10),'打赏已过期');if(item.audienceType==='person')allow(item.targetUserId===user.id);const password=field(b.password,20);const hash=crypto.createHash('sha256').update(password).digest('hex');ensure(hash===reward.passwordHash,'口令不正确');reward.status='已领取';reward.claimedBy=user.id;reward.claimedAt=stamp();item.updatedAt=stamp();ctx.changed=true;return {amount:reward.amount,status:reward.status}
  }
  const item=find(f.items,b.id); ensure(!item.deletedAt,'反馈已移除',404)
  if(op==='detail'){
    allow(visible(state,user,item))
    for(const message of f.messages||[])if(message.userId===user.id&&message.feedbackId===item.id&&!message.readAt){message.readAt=stamp();ctx.changed=true}
    if(item.authorId!==user.id){item.readBy=Array.isArray(item.readBy)?item.readBy:[];if(!item.readBy.includes(user.id)){item.readBy.push(user.id);ctx.changed=true}}
    const comments=f.comments.filter(c=>c.feedbackId===item.id&&!c.deletedAt).map(c=>{
      const row={...c,authorName:c.authorMode==='anonymous'&&!canRevealAnonymous(user)?c.anonymousAlias||'匿名':(users.find(x=>x.id===c.authorId)?.name||'已离职')}
      if(!canRevealAnonymous(user)){
        delete row.authorMode
        delete row.anonymousAlias
        if(c.authorMode==='anonymous')delete row.authorId
      }
      return row
    })
    const reactions=f.reactions.filter(r=>r.feedbackId===item.id)
    return {...summary(f,item,users,user),comments,reactions:reactions.length,reacted:reactions.some(r=>r.userId===user.id),reports:f.reports.filter(x=>x.feedbackId===item.id).length}
  }
  if(op==='comment'){
    allow(visible(state,user,item))
    const content=field(b.content,500),authorMode=pick(b.authorMode||'real',['real','anonymous'])
    const parent=b.replyTo&&f.comments.find(c=>c.id===b.replyTo&&c.feedbackId===item.id&&!c.deletedAt)
    ensure(!b.replyTo||parent,'被回复的评论已不存在')
    const comment={id:uid(),feedbackId:item.id,authorId:user.id,authorMode,anonymousAlias:authorMode==='anonymous'?randomAlias():'',content,createdAt:stamp(),deletedAt:'',...(parent?{replyTo:parent.id}:{})}
    f.comments.push(comment)
    ctx.changed=true
    const recipients=[item.authorId,item.targetUserId,parent?.authorId].filter(id=>id&&id!==user.id&&users.some(u=>u.id===id&&visible(state,u,item)))
    notify(state,recipients,'feedback_comment',parent?'收到新回复':'收到新评论',parent?'反馈中有一条新回复':'你的反馈收到一条新评论',item.id,ctx,comment.id)
    return {}
  }
  if(op==='react'){allow(visible(state,user,item));const old=f.reactions.find(x=>x.feedbackId===item.id&&x.userId===user.id);if(old)f.reactions=f.reactions.filter(x=>x!==old);else f.reactions.push({feedbackId:item.id,userId:user.id,type:'support',createdAt:stamp()});ctx.changed=true;return {active:!old,reactions:f.reactions.filter(r=>r.feedbackId===item.id).length}}
  if(op==='report'){allow(visible(state,user,item));f.reports.push({id:uid(),feedbackId:item.id,reporterId:user.id,reason:field(b.reason,80),note:field(b.note||'',300,true),status:'待处理',handledBy:'',createdAt:stamp(),handledAt:''});ctx.changed=true;notify(state,users.filter(x=>manager(x)).map(x=>x.id),'feedback_report','有新的反馈举报','请及时处理举报',item.id,ctx);return {}}
  if(op==='delete'){
    allow(manager(user))
    allow(user.role==='admin'||item.authorId===user.id)
    const deletedAt=stamp()
    item.deletedAt=deletedAt
    for(const row of f.comments)if(row.feedbackId===item.id&&!row.deletedAt)row.deletedAt=deletedAt
    for(const row of f.reactions)if(row.feedbackId===item.id&&!row.deletedAt)row.deletedAt=deletedAt
    for(const row of f.reports)if(row.feedbackId===item.id&&!row.deletedAt)row.deletedAt=deletedAt
    ctx.changed=true
    return {}
  }
  allow(manager(user))
  if(op==='update'){const status=pick(b.status,['待查看','已查看','处理中','已回复','已关闭','隐藏']);item.status=status;item.handlerId=user.id;item.handlerNote=field(b.handlerNote||'',500,true);item.updatedAt=stamp();if(status==='已关闭')item.closedAt=stamp();ctx.changed=true;notify(state,[item.authorId,item.targetUserId],'feedback_status','反馈状态已更新','你的反馈状态已更新为“'+status+'”',item.id,ctx);return {}}
  ensure(false,'无此反馈操作',404)
}
module.exports={seed,handle,anonymousAliases,canReadMessage,inbox,broadcastRecipients,recipient,mayBackfill,backfill}
