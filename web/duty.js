import {api,app,actions,btn,primary,field,input,select,formDialog,confirmAction,dialog,esc,empty,pageHead,head,badge,toast} from './ui.js'

const weekdays=[['1','周一'],['2','周二'],['3','周三'],['4','周四'],['5','周五'],['6','周六'],['7','周日']]
const cycleLabel={daily:'每日值日',weekly:'每周值日'}
export async function loadDuty(){
  app.duty=await api('duty/list')
  app.dutyPeople=await api('duty/people')
}
const personOptions=()=>[['','请选择员工'],...(app.dutyPeople||[]).map(x=>[x.id,x.name])]
function entryRows(plan){
  return plan.entries.map(x=>`<tr><td>${esc(x.date)}　${weekdays.find(w=>w[0]===String(x.weekday))?.[1]||''}</td><td>${esc(x.assigneeName)}</td><td>${esc(x.task)}</td><td>${esc(x.location||'—')}</td><td>${esc(x.time||'—')}</td><td>${badge(x.status,x.status==='已完成'?'teal':'orange')}</td></tr>`).join('')
}
function planCard(plan){
  const rows=plan.entries.slice(0,8)
  return `<section class="box item duty-plan"><div class="row"><div><h2>${esc(plan.title)}</h2><p>${cycleLabel[plan.cycle]} · ${esc(plan.startDate)} 至 ${esc(plan.endDate)}</p></div><div class="actions">${badge(plan.status==='published'?'已发布':'已撤回',plan.status==='published'?'teal':'gray')}${btn('dutyArchive','撤回','Archive','btn',plan.id)}</div></div><div class="duty-plan-meta">提醒时间 ${esc(plan.remindAt)}　·　${plan.entries.length} 个值日安排　·　发布人 ${esc(plan.createdByName)}</div><div class="tablewrap"><table><thead><tr><th>日期</th><th>员工</th><th>事项</th><th>地点</th><th>时间</th><th>状态</th></tr></thead><tbody>${rows.length?entryRows({...plan,entries:rows}):'<tr><td colspan="6">暂无安排</td></tr>'}</tbody></table></div>${plan.entries.length>8?'<p class="muted">仅显示前 8 条，完整安排可继续下滑查看。</p>':''}</section>`
}
export function dutyPage({mobile=false}={}){
  const rows=app.duty||[]
  const now=new Date(),today=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0')+'-'+String(now.getDate()).padStart(2,'0')
  const todayRows=rows.flatMap(p=>p.entries.filter(x=>x.date===today).map(x=>({...x,planTitle:p.title})))
  const action=primary('dutyCreate','发布值日表','Plus')+(app.home.user.role==='admin'?btn('dutyAdmins','设置板块管理员','UsersRound','btn'): '')
  return `<section class="duty-page">${pageHead('易码付值日','只有值日板块管理员可以发布和管理安排，员工通过消息接收本人值日提醒。',action)}<section class="duty-today box"><div class="row"><div><h2>今日值日</h2><p>${today}</p></div><span class="badge blue">${todayRows.length} 项</span></div>${todayRows.length?'<div class="duty-today-list">'+todayRows.map(x=>`<div class="row"><b>${esc(x.assigneeName)}</b><span>${esc(x.task)} · ${esc(x.location||'未设置地点')} · ${esc(x.time||'全天')}</span>${badge(x.status,x.status==='已完成'?'teal':'orange')}</div>`).join('')+'</div>':empty('今天暂无值日安排')}</section>${head('已发布值日表',btn('dutyRefresh','刷新','RefreshCw','btn'))}<div class="duty-list">${rows.map(planCard).join('')||empty('暂无值日表','发布后员工会按安排收到本人提醒')}</div></section>`
}
function weeklyFields(){return weekdays.map(([day,label])=>field(label,select('weekly_'+day,personOptions(),''),'duty-weekly-row')).join('')}
actions.dutyCreate=()=>{
  const body=field('值日表名称',input('title','例如：本周办公区值日',80))+field('排班模式',select('cycle',[['daily','每日值日'],['weekly','每周值日']],'daily','data-duty-cycle'))+
    field('开始日期','<input type="date" name="startDate" required>')+field('结束日期','<input type="date" name="endDate" required>')+field('提醒时间','<input type="time" name="remindAt" value="08:00" required>')+
    `<div class="duty-daily-fields">${field('值日员工',select('assigneeId',personOptions(),''))}</div><div class="duty-weekly-fields" hidden>${weeklyFields()}</div>`+
    field('值日事项',input('task','例如：前台、会议室和公共区域检查',120,'值日检查'))+field('地点',input('location','例如：办公区',80))+field('值日时间','<input type="time" name="time">')
  const d=formDialog('发布值日表',body,'发布',async(b,form)=>{
    const cycle=form.elements.cycle.value
    if(cycle==='weekly')b.weekly=weekdays.map(([weekday])=>({weekday:Number(weekday),assigneeId:form.elements['weekly_'+weekday].value,task:b.task,location:b.location,time:b.time})).filter(x=>x.assigneeId)
    await api('duty/create',b);document.querySelector('dialog[open]')?.remove();await actions.refresh();toast('值日表已发布')
  })
  const toggle=()=>{const weekly=d.querySelector('[name=cycle]').value==='weekly';d.querySelector('.duty-daily-fields').hidden=weekly;d.querySelector('.duty-weekly-fields').hidden=!weekly}
  d.querySelector('[name=cycle]').addEventListener('change',toggle);toggle()
}
actions.dutyRefresh=()=>actions.refresh()
actions.dutyArchive=id=>confirmAction('撤回值日表','撤回后员工不再收到这张值日表的后续提醒，历史记录仍保留。','确认撤回',async()=>{await api('duty/archive',{id});document.querySelector('dialog[open]')?.remove();await actions.refresh();toast('值日表已撤回')})
actions.dutyDetail=async id=>{
  const x=await api('duty/detail',{id}),e=x.entry
  dialog('值日安排',`<p class="muted">${esc(x.plan.title)} · ${esc(e.date)}</p><div class="kv"><span>值日员工</span><div>${esc(e.assigneeName)}</div><span>值日事项</span><div>${esc(e.task)}</div><span>地点</span><div>${esc(e.location||'—')}</div><span>时间</span><div>${esc(e.time||'全天')}</div><span>状态</span><div>${badge(e.status,e.status==='已完成'?'teal':'orange')}</div></div>`,e.status==='已完成'?'':btn('dutyComplete','标记已完成','Check','btn primary',e.id))
}
actions.dutyComplete=async id=>{await api('duty/complete',{id});document.querySelector('dialog[open]')?.remove();toast('已标记完成');if(app.phone)await actions.refresh()}
actions.dutyAdmins=async()=>{
  const data=await api('duty/admins'),checked=new Set(data.admins.map(x=>x.id))
  const body='<p class="muted">只有被选中的账号可以进入易码付值日管理。员工仍只会收到自己的提醒。</p><div class="stack duty-admin-list">'+data.people.map(x=>`<label><input type="checkbox" name="adminId" value="${esc(x.id)}" ${checked.has(x.id)?'checked':''}> ${esc(x.name)} · ${esc(x.role)}</label>`).join('')+'</div>'
  formDialog('设置值日板块管理员',body,'保存',async(b,form)=>{const adminIds=[...form.querySelectorAll('input[name=adminId]:checked')].map(x=>x.value);await api('duty/setAdmins',{adminIds});document.querySelector('dialog[open]')?.remove();toast('值日板块管理员已更新');await actions.refresh()})
}
