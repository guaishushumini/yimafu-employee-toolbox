const {ensure,allow,field,find,uid}=require('./common.cjs')
const {stamp}=require('../modules/hr/matching.cjs')
const {queueStaffMessage}=require('./message-delivery.cjs')
function seed(){return {items:[],reads:{}}}
function handle(state,user,op,b,ctx){
  state.notifications??=seed()
  const n=state.notifications
  if(op==='list'){
    const now=Date.now()
    const rows=n.items.filter(x=>!x.archived&&(!x.expiresAt||Date.parse(x.expiresAt)>=now))
      .filter(x=>x.audience==='all'||(x.audience==='staff'&&user.role!=='merchant')||(x.audience==='hr'&&['admin','manager','hr'].includes(user.role)))
      .map(x=>({...x,readAt:n.reads[user.id]?.[x.id]||'',unread:!n.reads[user.id]?.[x.id]}))
    return rows
  }
  if(op==='read'){
    const item=find(n.items,b.id)
    n.reads[user.id]??={};n.reads[user.id][item.id]=stamp();ctx.changed=true
    return {ok:true}
  }
  allow(['admin','manager'].includes(user.role))
  if(op==='publish'){
    const title=field(b.title,80),body=field(b.body,5000)
    const item={id:uid(),title,body,level:['urgent','important','normal'].includes(b.level)?b.level:'important',audience:['all','staff','hr'].includes(b.audience)?b.audience:'all',pinned:b.pinned===true,expiresAt:b.expiresAt||'',authorId:user.id,author:user.name,createdAt:stamp(),archived:false}
    if(item.expiresAt)ensure(/^\d{4}-\d{2}-\d{2}$/.test(item.expiresAt),'有效期格式不正确')
    n.items.unshift(item);n.items=n.items.slice(0,500);queueStaffMessage(state,item,ctx,'notification');ctx.changed=true
    return item
  }
  if(op==='archive'){const item=find(n.items,b.id);item.archived=true;item.archivedAt=stamp();ctx.changed=true;return {ok:true}}
  if(op==='adminList')return n.items
  ensure(false,'无此通知操作',404)
}
module.exports={seed,handle}
