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
    release:{version:'2.1.41',status:'已上传微信开发者工具，待提交审核',packageSize:'2.0 MB',updatedAt:'2026-12-31 15:39'},
    design:{name:'微信订阅与员工功能',version:'2.1.41',status:'已上传开发版',summary:'首页保留微信提醒入口，在「我的」可再次订阅。最高管理员可按代理商账号开放基础员工功能。',features:['首页常驻微信提醒入口','消息中心支持再次订阅','授权失败提示与设置入口','代理商逐账号开通员工功能']},
    notifications,
    // Older home pages check the root object again when tapping the button.
    templates:notifications.templates,enabled:notifications.enabled,bound:notifications.bound,
    checks:[
      {name:'开发版代码',status:'已上传，待提交审核',note:'2.1.41 已上传微信开发者工具。可从首页「微信提醒」或「我的」进入微信订阅通知。'},
      {name:'小悟空右下角陪伴',status:'已同步',note:'网页端、移动端和小程序端的右下浮层位置已统一。'},
      {name:'口令红包',status:'演示流程',note:'当前为金额记录和一次性口令领取，不发放真实微信零钱红包。'}
    ]
  }
}
module.exports={handle}
