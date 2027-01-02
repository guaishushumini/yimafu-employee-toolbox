const {allow}=require('../../server/common.cjs')
const {broadcastRecipients,mayBackfill,backfill}=require('../feedback/index.cjs')

// Keep the audit limited to counts. Do not return authors, message text or OpenIDs.
function feedbackReport(state,user,ctx){
  const f=state.feedback||{}
  const recent=(f.items||[]).filter(x=>x.audienceType==='all'&&!x.deletedAt&&x.status!=='隐藏').slice(0,5)
  const deliveries=new Map((f.deliveries||[]).map(d=>[d.messageId,d]))
  return recent.map(item=>{
    const recipients=broadcastRecipients(state,ctx.users,item)
    const records=new Map((f.messages||[]).filter(m=>m.feedbackId===item.id&&m.type==='feedback_new').map(m=>[m.userId,m]))
    const totals={id:mayBackfill(state,user,item)?item.id:'',createdAt:item.createdAt,mine:item.authorId===user.id,eligible:recipients.size,missing:0,noBinding:0,noConsent:0,previouslyAllowed:0,
      inbox:0,sent:0,pending:0,unbound:0,unsubscribed:0,expired:0,failed:0,other:0,selfNotice:records.has(item.authorId),selfStatus:deliveries.get(records.get(item.authorId)?.id)?.status||''}
    for(const id of recipients){
      const n=ctx.wechat.status(state,{id})
      if(!n.bound)totals.noBinding++
      else if(n.templates.some(t=>t.key==='feedback'&&['accept','acceptWithAudio','acceptWithAlert'].includes(t.recorded)))totals.previouslyAllowed++
      else totals.noConsent++
      if(!records.has(id))totals.missing++
    }
    for(const [id,m] of records){
      if(id===item.authorId)continue
      totals.inbox++
      const d=deliveries.get(m.id)
      if(['sent','failed','pending'].includes(d?.status))totals[d.status]++
      else if(d?.error==='openid_not_bound')totals.unbound++
      else if(d?.error==='user_not_subscribed')totals.unsubscribed++
      else if(d?.error==='subscription_unavailable')totals.expired++
      else totals.other++
    }
    return totals
  })
}
function handle(state,user,op,b={},ctx={}){
  if(op==='officialPair')return ctx.wechat.official.pairStart(state,user,b,ctx)
  if(op==='officialFinish')return ctx.wechat.official.pairFinish(state,user,b,ctx)
  if(op==='officialPreferences')return ctx.wechat.official.preferences(state,user,b,ctx)
  if(op==='officialConfigure')return ctx.wechat.official.configure(state,user,b,ctx)
  if(op==='officialTest'){
    allow(user.role==='admin'&&!ctx.demo&&ctx.client==='web'&&b.confirm===true)
    return ctx.wechat.official.testSelf(state,user,ctx)
  }
  if(op==='officialTemplates'){
    allow(user.role==='admin'&&!ctx.demo)
    return ctx.wechat.official.inspect()
  }
  if(op==='officialBind')return ctx.wechat.official.bind(state,user,b,ctx)
  if(op==='officialUnbind')return ctx.wechat.official.unbind(state,user,ctx)
  // Subscription settings stay available independently of the release module.
  allow(['status','bind','subscribe','reopen','template','test','feedbackReport','backfill'].includes(op))
  if(op==='backfill'){
    allow(user.role==='admin')
    return backfill(state,user,b.id,ctx)
  }
  if(op==='feedbackReport'){
    allow(user.role==='admin')
    return feedbackReport(state,user,ctx)
  }
  if(op==='template'||op==='test'){
    allow(user.role==='admin'&&!ctx.demo)
    if(op==='template')return ctx.wechat.inspectTemplate()
    return ctx.wechat.testSelf(state,user,ctx)
  }
  if(op==='reopen'){
    allow(user.role==='admin')
    state.wechatReminderPrompts??={}
    state.wechatReminderPrompts[user.id]=true
    ctx.changed=true
    return {requested:true}
  }
  if(op==='bind')return ctx.wechat.bind(state,user,b,ctx)
  if(op==='subscribe')return ctx.wechat.subscribe(state,user,b,ctx)
  const notifications=ctx.wechat?.status(state,user)||{enabled:false,bound:false,templates:[],channel:'微信服务通知'}
  return {
    projectName:'易码付百宝箱',
    appId:'wx63fe1c1eb7c9eb4d',
    release:{version:'2.1.46',status:'已上传微信开发者工具，审核状态以微信公众平台为准',packageSize:'2.1 MB',updatedAt:'2027-01-02 11:15'},
    design:{name:'培训、反馈和消息体验',version:'2.1.46',status:'已上传开发版',summary:'优化视频播放与学习进度，修复反馈发布、评论和支持计数。',features:['培训视频一键播放，切课时忽略旧视频','学完标记与进度同步','换行评论、回复和消息详情返回','优化小悟空对话和悬浮按钮']},
    notifications,
    ...(ctx.client==='web'&&user.role==='admin'?{officialSetup:ctx.wechat?.setupInfo?.(user)}:{}),
    // Older home pages check the root object again when tapping the button.
    templates:notifications.templates,enabled:notifications.enabled,bound:notifications.bound,
    checks:[
      {name:'开发版代码',status:'已上传',note:'2.1.46 已上传微信开发者工具，审核与线上版本请查看微信公众平台。'},
      {name:'小悟空右下角陪伴',status:'已同步',note:'网页端、移动端和小程序端的右下浮层位置已统一。'},
      {name:'口令红包',status:'演示流程',note:'当前为金额记录和一次性口令领取，不发放真实微信零钱红包。'}
    ]
  }
}
module.exports={handle}
