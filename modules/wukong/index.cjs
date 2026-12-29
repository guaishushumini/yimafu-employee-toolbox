const {allow,ensure,field,pick,uid}=require('../../server/common.cjs')
const {stamp}=require('../hr/matching.cjs')

const internal=u=>u&&!u.disabled&&!u.agencyId&&['admin','manager','employee','hr'].includes(u.role)
const actionNames=['请到我这里来','请马上联系我','请处理一项工作','请回个电话']
function people(users,user){
  const seen=new Set([user.id])
  return users.filter(x=>internal(x)&&!seen.has(x.id)&&seen.add(x.id))
    .map(({id,name,role,no})=>({id,name,role,no:no||''}))
}
function handle(state,user,op,b,ctx){
  allow(internal(user))
  const calls=state.wukong?.calls||[]
  if(op==='people')return people(ctx.users,user)
  if(op==='list')return calls.filter(x=>x.callerId===user.id||x.targetUserId===user.id).slice(0,100)
  if(op==='pending'){
    const unread=calls.filter(x=>x.targetUserId===user.id&&!x.readAt)
    return {next:unread.at(-1)||null,count:unread.length}
  }
  if(op==='read'){
    const call=calls.find(x=>x.id===b.id&&x.targetUserId===user.id)
    ensure(call,'呼叫记录不存在',404)
    if(!call.readAt){call.readAt=stamp();ctx.changed=true}
    return {readAt:call.readAt}
  }
  if(op==='call'){
    const target=ctx.users.find(x=>x.id===b.targetUserId&&internal(x)&&x.id!==user.id)
    ensure(target,'请选择有效的员工')
    const action=pick(b.action,actionNames)
    const mode=pick(b.mode,['strong','voice'])
    const content=field(b.content,240,true)
    const now=Date.now()
    ensure(calls.filter(x=>x.callerId===user.id&&x.sentAt>now-60000).length<10,'呼叫太频繁，请稍后再试',429)
    const call={id:uid(),callerId:user.id,callerName:user.name,targetUserId:target.id,targetName:target.name,
      action,content,mode,createdAt:stamp(),sentAt:now,readAt:''}
    // Keep PC calls out of the shared mobile inbox and WeChat delivery queue.
    state.wukong={calls:[call,...calls].slice(0,10000)}
    ctx.changed=true
    return call
  }
  ensure(false,'无此小悟空操作',404)
}
module.exports={handle}
