import {app,api,actions,btn,icon,esc,badge,empty,formDialog,field,area,select,notice,closeAll,toast,fail,$,pageHead} from './ui.js'

const statusOptions=[['','全部状态'],['待处理','待处理'],['已处理','已处理'],['需要向支付宝申诉','需要向支付宝申诉']]
let status='',query=''
const canManage=()=>!!app.home?.appealManager||['admin','manager','hr'].includes(app.home?.user?.role)
const canConfigure=()=>app.home?.user?.role==='admin'
const canCreate=()=>canManage()||['merchant','agent','employee'].includes(app.home?.user?.role)
const readFile=file=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('图片读取失败'));reader.readAsDataURL(file)})
const statusBadge=x=>badge(x,x==='已处理'?'teal':x==='需要向支付宝申诉'?'orange':'blue')
function card(x){
  const response=x.response||x.responseImage?`<div class="appeal-response"><div class="row"><b>负责人处理</b>${statusBadge(x.status)}</div>${x.response?`<p>${esc(x.response)}</p>`:''}${x.responseImage?`<img src="${esc(x.responseImage)}" alt="负责人上传的处理图片">`:''}<small>${esc(x.handledByName||'负责人')} · ${esc(x.handledAt||x.updatedAt||'')}</small></div>`:''
  return `<article class="appeal-card"><div class="row"><div class="grow"><div class="appeal-machine">${icon('ReceiptText',18)}<b>机器号 ${esc(x.machineNo)}</b></div><small>${esc(x.createdByName)}${x.agencyName?' · '+esc(x.agencyName):''} · ${esc(x.createdAt)}</small></div>${statusBadge(x.status)}</div><div class="appeal-issue"><b>申诉问题</b><p>${esc(x.issue)}</p></div>${response}${canManage()?`<div class="actions appeal-card-actions">${btn('appealHandle','处理申诉','ClipboardCheck','btn',x.id)}</div>`:''}</article>`
}
export async function loadAppeals(){app.appeals=await api('appeals/list',{status,q:query});return app.appeals}
export function appealsPage(){
  const rows=app.appeals||[]
  const action=canConfigure()?btn('appealOwners','设置板块负责人','UsersRound','btn'):''
  return `<section class="appeals-page"><section class="appeals-hero"><div><span class="appeals-kicker">BILLING APPEAL · 01</span><h1>账单申诉</h1><p>合作伙伴提交机器账单问题，板块负责人统一回复、跟进和记录处理结果。</p></div><div class="appeals-hero-mark">₿</div></section>${pageHead('账单申诉','设置两名负责人后，只有他们和最高管理员可以回复申诉。',action)}${canCreate()?`<section class="box appeal-form-card"><div class="row"><div><h2>提交账单申诉</h2><p class="muted">填写机器号和具体问题，提交后板块负责人会收到提醒。</p></div></div><form data-form="appealCreate" class="appeal-form"><div class="two"><label class="field"><span>机器号</span><input name="machineNo" placeholder="例如 N5-2026-001" maxlength="40" required></label><label class="field"><span>申诉问题</span><input name="issue" placeholder="请填写账单异常或需要核对的原因" maxlength="2000" required></label></div><div class="actions"><button type="submit" class="btn primary">${icon('Send',17)}提交申诉</button></div></form></section>`:''}<section class="appeals-toolbar box"><div class="row"><div class="actions appeals-filters"><label class="with">${icon('Search',17)}<input id="appealquery" placeholder="搜索机器号、申诉人或问题" value="${esc(query)}" maxlength="80"></label>${select('appealstatus',statusOptions,status,'aria-label="申诉状态"')}</div><button class="btn ico" data-act="appealSearch" aria-label="刷新申诉">${icon('RefreshCw',17)}</button></div><p class="muted">${canManage()?'负责人视图 · 可筛选待处理、已处理和需要向支付宝申诉':'我的申诉记录'}</p></section><section class="appeal-list">${rows.map(card).join('')||empty(canManage()?'暂无符合条件的账单申诉':'你还没有提交账单申诉')}</section></section>`
}

actions.appealSearch=async()=>{query=$('#appealquery')?.value.trim()||'';status=$('[name=appealstatus]')?.value||'';await actions.refresh()}
actions.appealOwners=async()=>{
  const data=await api('appeals/owners'),checked=new Set(data.owners.map(x=>x.id))
  const body='<p class="muted">勾选最多两名负责人。只有他们和最高管理员可以回复账单申诉，员工仍可提交自己的申诉。</p><div class="stack duty-admin-list">'+data.people.map(x=>`<label><input type="checkbox" name="ownerId" value="${esc(x.id)}" ${checked.has(x.id)?'checked':''}> ${esc(x.name)} · ${esc(x.role)}</label>`).join('')+'</div>'
  formDialog('设置账单申诉负责人',body,'保存',async(b,form)=>{const ownerIds=[...form.querySelectorAll('input[name=ownerId]:checked')].map(x=>x.value);await api('appeals/setOwners',{ownerIds});document.querySelector('dialog[open]')?.remove();toast('账单申诉负责人已更新');await actions.refresh()})
}
actions.appealHandle=id=>{
  const item=(app.appeals||[]).find(x=>x.id===id)
  if(!item)return
  formDialog('处理账单申诉',notice('可填写处理原因，也可以同时上传截图或凭证。状态“待处理”表示待跟进，“需要向支付宝申诉”表示需要提交给支付宝处理。')+kvAppeal(item)+field('处理状态',select('status',statusOptions.slice(1),item.status,'required'))+field('处理原因',area('response','说明核对结果、后续动作或需要补充的资料','',2000,false))+field('处理图片（选填）','<input name="responseImage" type="file" accept="image/jpeg,image/png,image/webp">'),'保存处理结果',async(b,form)=>{
    const file=form.querySelector('[name=responseImage]')?.files?.[0]
    if(file){if(file.size>4*1024*1024)throw Error('处理图片请控制在 4 MB 内');b.responseImage=await readFile(file)}else b.responseImage=''
    await api('appeals/update',{id,status:b.status,response:b.response,responseImage:b.responseImage});closeAll();await actions.refresh();toast('账单申诉处理结果已保存')
  })
}
function kvAppeal(x){return `<div class="appeal-dialog-summary"><b>机器号 ${esc(x.machineNo)}</b><p>${esc(x.issue)}</p><small>提交人 ${esc(x.createdByName)} · ${esc(x.createdAt)}</small></div>`}

document.addEventListener('submit',e=>{
  const form=e.target.closest('[data-form="appealCreate"]')
  if(!form)return
  e.preventDefault()
  const b=Object.fromEntries(new FormData(form))
  api('appeals/create',b).then(()=>{form.reset();actions.refresh();toast('账单申诉已提交')}).catch(fail)
})
document.addEventListener('change',e=>{if(e.target.matches('[name=appealstatus]')){status=e.target.value;actions.refresh().catch(fail)}})
