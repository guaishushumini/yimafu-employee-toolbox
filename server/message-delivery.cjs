const {uid}=require('./common.cjs')
const {stamp}=require('../modules/hr/matching.cjs')

function audienceUsers(users,audience){
  return (Array.isArray(users)?users:[])
    .filter(x=>x&&!x.disabled&&x.role!=='merchant')
    .filter(x=>audience!=='hr'||['admin','manager','hr'].includes(x.role))
    .map(x=>x.id)
}

function queueStaffMessage(state,item,ctx,type){
  if(!ctx?.wechat||!Array.isArray(ctx.users))return
  state.feedback??={items:[],comments:[],reactions:[],reports:[],messages:[],deliveries:[]}
  state.feedback.messages??=[]
  const createdAt=item.createdAt||stamp()
  const summary=String(item.body||'请打开小程序消息中心查看').replace(/\s+/g,' ').trim().slice(0,120)||'请打开小程序消息中心查看'
  const ids=audienceUsers(ctx.users,item.audience)
  for(const userId of new Set(ids)){
    const message={id:uid(),userId,type,title:String(item.title||'员工提醒').slice(0,80),summary,feedbackId:'',sourceId:item.id||'',readAt:'',createdAt}
    state.feedback.messages.unshift(message)
    ctx.wechat.queue(state,[userId],message)
  }
  state.feedback.messages=state.feedback.messages.slice(0,20000)
}

module.exports={audienceUsers,queueStaffMessage}

// Receiver IDs come from the board's server-side permissions, never a submitted form.
function ownerCandidates(state,users){
  const {enabled}=require('./access.cjs')
  const names=new Map((state.passwords||[]).map(p=>[p.id,p.username||'']))
  return users.filter(u=>u.role!=='merchant'&&enabled(state,u)).map(u=>({
    id:u.id,name:u.name,no:u.no||'',role:u.role,username:names.get(u.id)||u.username||''
  }))
}
function boardMessage(state,ctx,ids,title,summary,sourceId,links={}){
  if(!ids.length)return
  const eligible=new Set(ownerCandidates(state,ctx.users).map(u=>u.id))
  state.feedback??={items:[],comments:[],reactions:[],reports:[],messages:[],deliveries:[]}
  const inbox=state.feedback.messages??=[]
  for(const userId of new Set(ids)){
    if(!eligible.has(userId))continue
    const message={id:uid(),type:'board_submission',userId,title,summary,sourceId,readAt:'',createdAt:stamp(),...links}
    inbox.unshift(message)
    ctx.wechat?.queue(state,[userId],message)
  }
  inbox.length=Math.min(20000,inbox.length)
}
module.exports.ownerCandidates=ownerCandidates
module.exports.boardMessage=boardMessage
