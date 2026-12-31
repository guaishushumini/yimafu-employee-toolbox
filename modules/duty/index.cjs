const {ownerCandidates,boardMessage}=require('../../server/message-delivery.cjs')
const {ensure,allow,field,pick,find,uid}=require('../../server/common.cjs')
const {stamp,day}=require('../hr/matching.cjs')

const datePattern=/^\d{4}-\d{2}-\d{2}$/
const timePattern=/^(?:[01]\d|2[0-3]):[0-5]\d$/
const manager=(state,user)=>user.role==='admin'||(state.duty?.adminIds||[]).includes(user.id)
const activePeople=users=>users.filter(x=>x.role!=='merchant'&&!x.disabled).map(x=>({id:x.id,name:x.name,role:x.role,no:x.no||''}))
function seed(){return {plans:[],adminIds:[],reminders:{}}}
function validDate(value,label){ensure(datePattern.test(String(value||'')),label+'格式不正确');const d=new Date(value+'T00:00:00');ensure(!Number.isNaN(d.getTime())&&day(d)===value,label+'无效');return value}
function addDays(value,count){const d=new Date(value+'T00:00:00');d.setDate(d.getDate()+count);return day(d)}
function weekday(value){return new Date(value+'T00:00:00').getDay()||7}
function dateList(start,end){const rows=[];for(let value=start;value<=end;value=addDays(value,1))rows.push(value);return rows}
function person(users,id){return users.find(x=>x.id===id&&x.role!=='merchant'&&!x.disabled)}
function cleanEntry(raw,users,date,index=0){
  validDate(date,'值日日期')
  const assigneeId=String(raw?.assigneeId||'');const employee=person(users,assigneeId)
  ensure(employee,'请选择有效的值日员工')
  const time=String(raw?.time||'').trim();if(time)ensure(timePattern.test(time),'值日时间格式不正确')
  return {id:raw?.id||uid(),date,weekday:weekday(date),assigneeId,assigneeName:employee.name,task:field(raw?.task||'值日检查',120,true),location:field(raw?.location||'',80,true),time,order:index,status:raw?.status==='已完成'?'已完成':'待执行',completedAt:raw?.completedAt||'',completedBy:raw?.completedBy||''}
}
function entriesFrom(b,users,start,end,cycle){
  if(Array.isArray(b.entries)&&b.entries.length)return b.entries.map((x,i)=>cleanEntry(x,users,x.date,i))
  const rows=[]
  if(cycle==='daily'){
    const assigneeId=String(b.assigneeId||'');
    for(const date of dateList(start,end))rows.push(cleanEntry({assigneeId,task:b.task,location:b.location,time:b.time},users,date,rows.length))
  }else{
    const weekly=Array.isArray(b.weekly)?b.weekly:[]
    const byWeek=new Map(weekly.map(x=>[Number(x.weekday),x]))
    for(const date of dateList(start,end)){const row=byWeek.get(weekday(date));if(row)rows.push(cleanEntry(row,users,date,rows.length))}
  }
  ensure(rows.length>0,'请至少安排一名值日员工')
  return rows
}
function summary(plan){return {...plan,entries:plan.entries.map(x=>({...x}))}}
function message(state,userId,entry,plan,ctx){
  state.feedback??={items:[],comments:[],reactions:[],reports:[],messages:[],deliveries:[]}
  state.feedback.messages??=[]
  const item={id:uid(),userId,type:'duty_reminder',title:'今日值日提醒',summary:[plan.title,entry.task,entry.time?entry.time+' 开始':''].filter(Boolean).join(' · '),dutyId:entry.id,readAt:'',createdAt:stamp()}
  state.feedback.messages.unshift(item);state.feedback.messages=state.feedback.messages.slice(0,20000)
  ctx.wechat?.queue(state,[userId],item)
}
function tick(state,users,ctx={}){
  state.duty??=seed();state.duty.reminders??={}
  const now=new Date(),today=day(now),current=String(now.getHours()).padStart(2,'0')+':'+String(now.getMinutes()).padStart(2,'0')
  for(const plan of state.duty.plans||[]){
    if(plan.status!=='published')continue
    const remindAt=plan.remindAt||'08:00'
    if(current<remindAt)continue
    for(const entry of plan.entries||[]){
      if(entry.date!==today||!entry.assigneeId)continue
      const key=entry.id+':'+today
      if(state.duty.reminders[key])continue
      state.duty.reminders[key]=stamp();message(state,entry.assigneeId,entry,plan,ctx);ctx.changed=true
    }
  }
  const keys=Object.keys(state.duty.reminders);if(keys.length>5000)for(const key of keys.slice(0,keys.length-5000))delete state.duty.reminders[key]
}
function handle(state,user,op,b,ctx){
  state.duty??=seed();state.duty.adminIds??=[];state.duty.plans??=[]
  const d=state.duty,users=ctx.users||[]
  if(op==='my'){
    const rows=[]
    for(const plan of d.plans.filter(x=>x.status==='published'))for(const entry of plan.entries||[])if(entry.assigneeId===user.id)rows.push({planId:plan.id,planTitle:plan.title,cycle:plan.cycle,...entry})
    return rows.sort((a,b)=>a.date.localeCompare(b.date)).slice(0,90)
  }
  if(op==='detail'){
    let found
    for(const plan of d.plans)for(const entry of plan.entries||[])if(entry.id===b.id)found={plan,entry}
    ensure(found,'值日安排不存在',404)
    allow(manager(state,user)||found.entry.assigneeId===user.id)
    return {plan:summary(found.plan),entry:{...found.entry}}
  }
  if(op==='complete'){
    let found
    for(const plan of d.plans)for(const entry of plan.entries||[])if(entry.id===b.id)found={plan,entry}
    ensure(found,'值日安排不存在',404);allow(manager(state,user)||found.entry.assigneeId===user.id)
    const done=b.done!==false
    const completedNow=done&&found.entry.status!=='已完成'
    found.entry.status=done?'已完成':'待执行';found.entry.completedAt=done?stamp():'';found.entry.completedBy=done?user.id:'';ctx.changed=true
    if(completedNow)boardMessage(state,ctx,d.adminIds.length?d.adminIds:users.filter(u=>u.role==='admin').map(u=>u.id),'值日完成提醒','有新的值日完成记录，请查看',found.entry.id,{dutyId:found.entry.id})
    return {...found.entry}
  }
  allow(manager(state,user))
  if(op==='people')return activePeople(users)
  if(op==='list')return d.plans.filter(x=>x.status!=='archived').map(summary)
  if(op==='admins'){
    allow(user.role==='admin')
    return {admins:d.adminIds.map(id=>{const u=users.find(x=>x.id===id);return u&&{id:u.id,name:u.name,role:u.role}}).filter(Boolean),people:ownerCandidates(state,users)}
  }
  if(op==='setAdmins'){
    allow(user.role==='admin');ensure(Array.isArray(b.adminIds),'管理员名单格式不正确')
    const valid=new Set(ownerCandidates(state,users).map(x=>x.id))
    ensure(b.adminIds.every(id=>valid.has(id)),'值日管理员账号无效或已停用')
    d.adminIds=[...new Set(b.adminIds)];ctx.changed=true
    return {adminIds:d.adminIds}
  }
  if(op==='publish'||op==='create'){
    const title=field(b.title||'值日安排',80),cycle=pick(b.cycle||'daily',['daily','weekly'])
    const start=validDate(b.startDate,'开始日期'),end=validDate(b.endDate||start,'结束日期');ensure(start<=end,'结束日期不能早于开始日期')
    const remindAt=String(b.remindAt||'08:00');ensure(timePattern.test(remindAt),'提醒时间格式不正确')
    const plan={id:uid(),title,cycle,startDate:start,endDate:end,remindAt,createdBy:user.id,createdByName:user.name,createdAt:stamp(),updatedAt:stamp(),status:'published',entries:entriesFrom(b,users,start,end,cycle)}
    d.plans.unshift(plan);d.plans=d.plans.slice(0,300);ctx.changed=true
    boardMessage(state,ctx,d.adminIds.length?d.adminIds:users.filter(u=>u.role==='admin').map(u=>u.id),'值日安排已发布','有新的值日安排，请进入值日板块查看',plan.id)
    return summary(plan)
  }
  if(op==='update'){
    const plan=find(d.plans,b.id);ensure(plan.status!=='archived','值日表已撤回')
    const title=field(b.title||plan.title,80),cycle=pick(b.cycle||plan.cycle,['daily','weekly'])
    const start=validDate(b.startDate||plan.startDate,'开始日期'),end=validDate(b.endDate||plan.endDate,'结束日期');ensure(start<=end,'结束日期不能早于开始日期')
    const remindAt=String(b.remindAt||plan.remindAt||'08:00');ensure(timePattern.test(remindAt),'提醒时间格式不正确')
    Object.assign(plan,{title,cycle,startDate:start,endDate:end,remindAt,entries:entriesFrom(b,users,start,end,cycle),updatedAt:stamp()});ctx.changed=true;return summary(plan)
  }
  if(op==='archive'){const plan=find(d.plans,b.id);plan.status='archived';plan.archivedAt=stamp();ctx.changed=true;return {ok:true}}
  ensure(false,'无此值日操作',404)
}
module.exports={seed,manager,handle,tick}
