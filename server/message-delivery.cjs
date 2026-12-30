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
