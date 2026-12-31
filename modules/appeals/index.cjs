const {ensure,allow,find,field,pick,uid}=require('../../server/common.cjs')
const {stamp}=require('../hr/matching.cjs')

const statuses=['待处理','已处理','需要向支付宝申诉']
const statusAliases={'正在申诉':'需要向支付宝申诉'}
const managerRoles=new Set(['admin','manager','hr'])
const partnerRoles=new Set(['merchant','agent','employee'])

function seed(){return {items:[],ownerIds:[]}}
function bucket(state){
  state.appeals??=seed()
  if(!Array.isArray(state.appeals.items))state.appeals.items=[]
  if(!Array.isArray(state.appeals.ownerIds))state.appeals.ownerIds=[]
  for(const item of state.appeals.items){
    if(statusAliases[item.status])item.status=statusAliases[item.status]
  }
  return state.appeals
}
function text(value,limit,label){
  const s=typeof value==='string'?value.trim():''
  ensure(s&&s.length<=limit,label+'不能为空或过长')
  ensure(!/[<>]/.test(s),label+'不能包含网页标签')
  return s
}
function machineNo(value){
  const s=typeof value==='string'?value.trim():''
  ensure(/^[A-Za-z0-9][A-Za-z0-9._/-]{1,39}$/.test(s),'请填写有效机器号')
  return s
}
function image(value){
  if(!value)return ''
  ensure(typeof value==='string'&&value.length<=6*1024*1024,'处理图片请控制在 4 MB 内')
  const match=/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(value)
  ensure(match,'只支持 JPG、PNG 或 WebP 图片')
  const bytes=Buffer.from(match[2],'base64')
  ensure(bytes.length>0&&bytes.length<=4*1024*1024,'处理图片请控制在 4 MB 内')
  return 'data:'+match[1]+';base64,'+bytes.toString('base64')
}
function activePeople(users){return (users||[]).filter(x=>x.role!=='merchant'&&!x.disabled)}
function ownerIds(state,users){
  const configured=(state.appeals?.ownerIds||[]).filter(id=>activePeople(users).some(x=>x.id===id))
  return configured.length?configured:activePeople(users).filter(x=>managerRoles.has(x.role)).map(x=>x.id)
}
function canManage(state,user){
  if(user.role==='admin')return true
  const configured=state.appeals?.ownerIds||[]
  return configured.length?configured.includes(user.id):managerRoles.has(user.role)
}
function canCreate(user,state){return canManage(state||{appeals:{ownerIds:[]}},user)||partnerRoles.has(user.role)}
function visible(state,user,item){return canManage(state,user)||item.createdBy===user.id}
function safe(item){
  return {id:item.id,machineNo:item.machineNo,issue:item.issue,status:statusAliases[item.status]||item.status,createdBy:item.createdBy,createdByName:item.createdByName,agencyId:item.agencyId||'',agencyName:item.agencyName||'',createdAt:item.createdAt,updatedAt:item.updatedAt,response:item.response||'',responseImage:item.responseImage||'',handledBy:item.handledBy||'',handledByName:item.handledByName||'',handledAt:item.handledAt||''}
}
function notify(state,userIds,type,title,summary,appealId,ctx){
  state.feedback??={items:[],comments:[],reactions:[],reports:[],messages:[],deliveries:[]}
  state.feedback.messages??=[]
  for(const userId of new Set(userIds.filter(Boolean))){
    const message={id:uid(),userId,type,title,summary,appealId,readAt:'',createdAt:stamp()}
    state.feedback.messages.unshift(message)
    if(ctx?.wechat)ctx.wechat.queue(state,[userId],message)
  }
  state.feedback.messages=state.feedback.messages.slice(0,20000)
}
function handle(state,user,op,b={},ctx={}){
  const a=bucket(state)
  if(a.items.some(x=>statusAliases[x.status]))ctx.changed=true
  if(op==='list'){
    allow(canCreate(user,state))
    const requested=statusAliases[String(b.status||'')]||String(b.status||'')
    const status=statuses.includes(requested)?requested:''
    const q=String(b.q||'').trim().toLowerCase()
    return a.items.filter(x=>visible(state,user,x)).filter(x=>!status||x.status===status).filter(x=>!q||[x.machineNo,x.issue,x.createdByName,x.agencyName].join(' ').toLowerCase().includes(q)).sort((x,y)=>String(y.updatedAt||y.createdAt).localeCompare(String(x.updatedAt||x.createdAt))).map(safe)
  }
  if(op==='create'){
    allow(canCreate(user,state))
    const machine=machineNo(b.machineNo),issue=text(b.issue,2000,'申诉问题'),now=stamp()
    const item={id:uid(),machineNo:machine,issue,status:'待处理',createdBy:user.id,createdByName:user.name,agencyId:user.agencyId||'',agencyName:user.agencyName||'',createdAt:now,updatedAt:now,response:'',responseImage:'',handledBy:'',handledByName:'',handledAt:''}
    a.items.unshift(item);a.items=a.items.slice(0,20000)
    const managers=ownerIds(state,ctx.users)
    notify(state,managers,'appeal_new','新的账单申诉','机器号 '+machine+' 有一条账单申诉待处理',item.id,ctx)
    ctx.changed=true;ctx.log?.('提交账单申诉',item.id)
    return safe(item)
  }
  if(op==='detail'){
    const item=find(a.items,b.id);allow(visible(state,user,item));return safe(item)
  }
  if(op==='update'){
    allow(canManage(state,user))
    const item=find(a.items,b.id),requested=statusAliases[String(b.status||'')]||String(b.status||''),status=pick(requested,statuses),response=typeof b.response==='string'?b.response.trim():''
    ensure(response.length<=2000,'处理说明不能超过 2000 字')
    const responseImage=image(b.responseImage)
    ensure(response||responseImage,'请填写处理原因或上传处理图片')
    item.status=status;item.response=response;item.responseImage=responseImage;item.handledBy=user.id;item.handledByName=user.name;item.handledAt=stamp();item.updatedAt=item.handledAt
    notify(state,[item.createdBy],'appeal_update','账单申诉有新处理结果','机器号 '+item.machineNo+' 当前状态为 '+status,item.id,ctx)
    ctx.changed=true;ctx.log?.('处理账单申诉 · '+status,item.id)
    return safe(item)
  }
  if(op==='owners'){
    allow(user.role==='admin')
    const ids=ownerIds(state,ctx.users)
    return {owners:ids.map(id=>ctx.users.find(x=>x.id===id)).filter(Boolean).map(x=>({id:x.id,name:x.name,role:x.role,no:x.no||''})),people:activePeople(ctx.users).map(x=>({id:x.id,name:x.name,role:x.role,no:x.no||''})),configured:a.ownerIds.length>0}
  }
  if(op==='setOwners'){
    allow(user.role==='admin')
    ensure(Array.isArray(b.ownerIds),'负责人名单格式不正确')
    const ids=[...new Set(b.ownerIds.map(String))]
    ensure(ids.length<=2,'最多设置两名账单申诉负责人')
    ensure(ids.every(id=>activePeople(ctx.users).some(x=>x.id===id)),'负责人账号无效或已停用')
    a.ownerIds=ids;ctx.changed=true
    return {ownerIds:a.ownerIds}
  }
  ensure(false,'无此账单申诉操作',404)
}
module.exports={seed,handle,statuses,canManage,canCreate}
