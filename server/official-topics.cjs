// Only match service-specific titles and fields we can populate truthfully.
// Static labels never include a name, account, machine number or user-entered text.
const {identity,enabled}=require('./access.cjs')
const {hasEmployeeFeatures}=require('./common.cjs')
const {day}=require('../modules/hr/matching.cjs')
const topics={
  feedback_new:{name:'吐槽大会全员新消息',subject:'全员反馈',progress:'有新的全员反馈',title:/^(全员反馈|新反馈|员工反馈|意见反馈提交|反馈发布)(通知|提醒)$/},
  feedback_comment:{name:'评论及回复',subject:'反馈评论',progress:'收到新评论或回复',title:/^(新评论|评论|评论回复|留言回复|反馈评论|评论互动)(通知|提醒)$/},
  board_submission:{name:'板块负责人新待办',subject:'板块待办',progress:'有新提交待查看',title:/^(新待办|待办|待办事项|待办任务|任务待办|任务提交|待处理任务|工作待办)(通知|提醒)$/},
  duty_reminder:{name:'值日提醒',subject:'今日值日',progress:'请查看今日值日安排',title:/^(值日|值日安排|值班|值班安排|排班|排班安排|值班安排已确认)(通知|提醒)$/},
  announcement:{name:'公司公告',subject:'公司公告',progress:'有新公告待阅读',title:/^(公司公告|企业公告|员工公告|内部公告|单位公告|公告发布|新公告)(通知|提醒)$/}
}
const keys=Object.keys(topics)
const subtopics={
  feedback_pending:{name:'反馈负责人待办',subject:'意见反馈',progress:'有新反馈待处理',title:/^(意见反馈待处理|反馈待处理|反馈处理待办)(通知|提醒)$/},
  appeal_pending:{name:'申诉负责人待办',subject:'账单申诉',progress:'有新申诉待处理',title:/^(待处理工单|工单待处理|申诉待处理|新工单待处理)(通知|提醒)$/}
}
const all={...topics,...subtopics}
const keyFor=type=>type==='appeal_new'?'board_submission':keys.includes(type)?type:null
function suggest(title,content,fields){
  const key=Object.keys(all).find(k=>all[k].title.test(title))
  if(!key||fields.length<2||fields.length>5||new Set(fields).size!==fields.length)return
  const mapping={}
  for(const match of String(content).matchAll(/([^{}\r\n]+?)\s*[:：]\s*\{\{\s*(\w+)\.DATA\s*\}\}/g)){
    const label=match[1].trim(),field=match[2]
    if(/^thing\d+$/.test(field)){
      if(key==='feedback_pending'&&label==='反馈人')mapping[field]='authorLabel'
      else if(key==='feedback_pending'&&/^(反馈内容|反馈摘要|问题描述|问题内容|诉求内容|意见内容)$/.test(label))mapping[field]='progress'
      else if(key==='duty_reminder'&&/^(值日|值班|排班)?(岗位|班次)$/.test(label))mapping[field]='subject'
      else if(/(标题|名称|主题|类型|模块|板块|事项|项目|类别)$/.test(label))mapping[field]='subject'
      else if(/(提醒内容|通知内容|事项说明|待办内容|摘要|提示|任务说明|备注)$/.test(label))mapping[field]='progress'
    }else if(key==='duty_reminder'&&/^time\d+$/.test(field)&&/^(值日|值班|排班|开始|上班)时间$/.test(label))mapping[field]='dutyTime'
    else if(/^time\d+$/.test(field)&&/^(提交|通知|提醒|创建|发布|反馈|回复|评论|生成|接收|申请|发生|发起)?时间$/.test(label))mapping[field]='createdAt'
    else if(/^date\d+$/.test(field)&&/日期$/.test(label))mapping[field]='date'
    else if(/^character_string\d+$/.test(field)&&/(编号|单号)$/.test(label))mapping[field]='reference'
  }
  if(fields.every(f=>mapping[f])&&Object.values(mapping).some(x=>['subject','progress'].includes(x)))return {key,fields:mapping}
}
function board(state,actor,m,users){
  const user=identity(state,actor),grants=user.grants,id=user.id,source=m.sourceId
  const on=k=>!state.disabled?.includes(k)
  const duty=state.duty
  switch(m.title){
    case '人事任务提醒':return on('hr')&&!actor.agencyId&&grants.hr===2&&state.hr?.tasks?.some(t=>t.id===source)
    case '模块审核提醒':return on('modules')&&!actor.agencyId&&grants.modules===2&&state.modules?.some(t=>t.id===source&&t.status==='待审核')
    case '值日完成提醒':
    case '值日安排已发布':return on('duty')&&(duty?.adminIds?.length?duty.adminIds.includes(id):user.role==='admin')&&
      duty?.plans?.some(p=>p.status==='published'&&(p.id===source||p.entries?.some(e=>e.id===source&&e.status==='已完成')))
    case '必学回传提醒':return on('training')&&grants.training===2&&state.school?.reports?.some(r=>r.id===source&&r.status==='待查看'&&r.reviewerIds.includes(id))
    case '培训阅卷提醒':{
      const a=state.school?.attempts?.find(r=>r.id===source),student=users.find(u=>u.id===a?.student)
      return on('training')&&grants.training===2&&a&&a.total==null&&student&&a.student!==id&&(user.role==='admin'||(student.agencyId||'')===(user.agencyId||''))
    }
    case '小程序上架提醒':return on('launch')&&grants.launch===2&&state.launch?.rows?.some(r=>r.id===source&&(user.role==='admin'||user.agencyId===r.agencyId&&(user.role!=='agent'||id===r.createdBy)))
    default:return false
  }
}
function dutyEntry(state,id,userId){
  for(const plan of state.duty?.plans||[]){
    if(plan.status!=='published')continue
    const found=plan.entries.find(e=>e.id===id&&e.assigneeId===userId&&e.date===day()&&e.status!=='已完成')
    if(found)return found
  }
}
function feedbackOwner(state,actor,m){
  const item=state.feedback?.items?.find(x=>x.id===m.feedbackId)
  return m.type==='feedback_new'&&actor&&enabled(state,actor)&&hasEmployeeFeatures(actor)&&actor.id===m.userId&&
    !state.disabled?.includes('feedback')&&item&&!item.deletedAt&&item.authorId!==actor.id&&
    ['admin','manager','hr'].includes(actor.role)&&['待查看','已查看'].includes(item.status)&&
    (!item.handlerId||item.handlerId===actor.id)
}
function eligible(state,actor,m,users=[]){
  if(!actor||!m||m.userId!==actor.id||!enabled(state,actor)||!hasEmployeeFeatures(actor))return false
  const id=actor.id,on=k=>!state.disabled?.includes(k)
  if(m.type==='feedback_new'||m.type==='feedback_comment'){
    const item=state.feedback?.items?.find(x=>x.id===m.feedbackId)
    if(!on('feedback')||!item||item.deletedAt||item.status==='隐藏')return false
    if(m.type==='feedback_new')return item.audienceType==='all'&&item.authorId!==id
    const comment=state.feedback.comments?.find(c=>c.id===m.commentId&&c.feedbackId===item.id&&!c.deletedAt)
    if(!comment||comment.authorId===id)return false
    const parent=comment.replyTo&&state.feedback.comments.find(c=>c.id===comment.replyTo&&c.feedbackId===item.id&&!c.deletedAt)
    return item.authorId===id||item.targetUserId===id||parent?.authorId===id&&
      (item.audienceType==='all'||['admin','manager','hr'].includes(actor.role))
  }
  if(m.type==='announcement'){
    const a=state.announcements?.items?.find(x=>x.id===m.sourceId)
    return on('announcements')&&a&&!a.archived&&(!a.expiresAt||Date.parse(a.expiresAt)>=Date.now())&&
      (['staff','all'].includes(a.audience)||a.audience==='hr'&&['admin','manager','hr'].includes(actor.role))&&!state.announcements.acks?.[id]?.[a.id]
  }
  if(m.type==='duty_reminder')return on('duty')&&!!dutyEntry(state,m.dutyId,id)
  if(m.type==='appeal_new'){
    const owners=state.appeals?.ownerIds
    return on('appeals')&&(owners?.length?owners.includes(id):['admin','manager','hr'].includes(actor.role))&&state.appeals?.items?.some(x=>x.id===m.appealId&&x.status==='待处理')
  }
  return m.type==='board_submission'&&board(state,actor,m,users)
}
module.exports={topics,all,subtopics,feedbackOwner,keys,keyFor,suggest,eligible,dutyEntry}
