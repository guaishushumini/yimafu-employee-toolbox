export const $=(s,el=document)=>el.querySelector(s)
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
export const icon=(n,z=18)=>`<svg class="ic" width="${z}" height="${z}" aria-hidden="true"><use href="/assets/icons.svg#${n}"/></svg>`
export const btn=(act,title,ic='',cls='btn',id='',attrs='')=>`<button type="button" class="${cls}" data-act="${act}" data-id="${esc(id)}" ${attrs} ${!title?'aria-label="'+esc(({X:'关闭',Bell:'通知',PanelLeft:'收放侧栏',EyeOff:'显示证件',Eye:'隐藏证件',ChevronLeft:'上一页',ChevronRight:'下一页',ArrowLeft:'返回',RefreshCw:'刷新'})[ic]||act)+'"':''}>${ic?icon(ic,cls.includes('ico')?20:17):''}${title}</button>`
export const link=(act,title,id='',ic='')=>btn(act,title,ic,'link',id)
export const primary=(act,title,ic='Plus',id='')=>btn(act,title,ic,'btn primary',id)
export const tile=(n,col='blue',size=21)=>`<span class="tile ${col}">${icon(n,size)}</span>`
export const avatar=(name)=>`<span class="avatar ${['blue','teal','purple','orange','rose','cyan'][name.charCodeAt(0)%6]}">${esc(name.slice(0,1))}</span>`
export const badge=(s,col)=>`<span class="badge ${col||(/已复核|已排除|已发布|已启用/.test(s)?'teal':/待复核|待审核|需重新/.test(s)?'orange':/已退回|异议/.test(s)?'rose':/待本人|办理|待补充/.test(s)?'blue':'gray')}">${esc(s)}</span>`
export const opt=(items,val)=>items.map(item=>{
  const [v,label]=Array.isArray(item)?item:[item,item]
  return `<option value="${esc(v)}" ${v===val?'selected':''}>${esc(label)}</option>`
}).join('')
export const select=(name,items,val='',attrs='')=>`<select name="${name}" ${attrs}>${opt(items,val)}</select>`
export const field=(title,html,cls='')=>`<label class="field ${cls}"><span>${title}</span>${html}</label>`
export const input=(name,ph='',len=60,v='',attrs='required')=>`<input name="${name}" placeholder="${esc(ph)}" value="${esc(v)}" autocomplete="off" maxlength="${len}" ${attrs}>`
export const area=(name,ph='',v='',max=180,required=true)=>`<textarea name="${name}" placeholder="${esc(ph)}" rows="${max>500?8:3}" maxlength="${max}" ${required?'required':''}>${esc(v)}</textarea>`
export const date=(name,val,max=val)=>`<input type="date" name="${name}" value="${val}" ${max?'max="'+max+'"':''} required>`
export const agree=(title='已获得员工授权，且本次核验与岗位相关')=>`<label class="agree"><input type="checkbox" name="agree" required>${title}</label>`
export const notice=(text,clr='blue')=>`<div class="notice ${clr}">${icon('Info',17)}<span>${text}</span></div>`
export const kv=(obj)=>`<div class="kv">${Object.entries(obj).map(([k,v])=>`<span>${k}</span><div>${esc(v||'—')}</div>`).join('')}</div>`
export const head=(title,action='')=>`<div class="row head"><h2>${title}</h2>${action}</div>`
export const pageHead=(title,sub,actions='')=>`<div class="row pagehead"><div><h1>${title}</h1><p>${sub}</p></div><div class="actions">${actions}</div></div>`
export const empty=(title='暂无记录',desc='')=>`<div class="empty">${icon('FolderOpen',36)}<b>${title}</b>${desc?'<p>'+desc+'</p>':''}</div>`
export const table=(cols,rows)=>rows.length?`<div class="tablewrap"><table><thead><tr>${cols.map(t=>'<th>'+t+'</th>').join('')}</tr></thead><tbody>${rows.map(row=>'<tr>'+row.map(cell=>'<td>'+cell+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`:empty('没有符合条件的记录')
export const actions={}
export const submitters={}
export const app={lists:{},phone:new URLSearchParams(location.search).has('phone'),page:location.hash.slice(1),filter:'',query:'',index:1}
const sk=app.phone?'miniSession':'webSession'
const persistentSessionKey=app.phone?'ymfMiniWebSession':'ymfWebSession'
const sessionLifetime=30*24*3600000
let sessionVersion=0
function readStorage(storage,key){try{return storage?.getItem(key)||''}catch{return ''}}
function writeStorage(storage,key,value){try{storage?.setItem(key,value)}catch{}}
function removeStorage(storage,key){try{storage?.removeItem(key)}catch{}}
function readPersistent(key=persistentSessionKey){
  const raw=readStorage(globalThis.localStorage,key)
  if(!raw)return ''
  try{
    const saved=JSON.parse(raw)
    if(saved?.token&&Number(saved.expiresAt)>Date.now())return saved.token
  }catch{}
  removeStorage(globalThis.localStorage,key)
  return ''
}
export function getSession(kind='current'){
  const key=kind==='web'?'webSession':sk
  const persistent=kind==='web'?'ymfWebSession':persistentSessionKey
  return readStorage(globalThis.sessionStorage,key)||readPersistent(persistent)
}
export function setSession(v){
  sessionVersion++
  if(v){
    writeStorage(globalThis.sessionStorage,sk,v)
    writeStorage(globalThis.localStorage,persistentSessionKey,JSON.stringify({token:v,expiresAt:Date.now()+sessionLifetime}))
  }else{
    removeStorage(globalThis.sessionStorage,sk)
    removeStorage(globalThis.localStorage,persistentSessionKey)
  }
  app.lists={}
}
function responseError(status){
  if(status===401)return '登录已过期，请重新登录'
  if(status===429)return '操作过于频繁，请稍后再试'
  if(status===413)return '上传内容过大，请缩小文件后再试'
  return '服务暂时不可用，请稍后刷新'
}
export async function api(path,data={}){
  const version=sessionVersion
  const token=getSession()||(app.phone&&!app.demo?getSession('web'):'')||''
  const timed=['mode','home','session','logout'].includes(path)&&globalThis.AbortSignal?.timeout
  let res,value
  try{
    res=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
      body:JSON.stringify(data),signal:timed?AbortSignal.timeout(path==='logout'?5000:18000):undefined})
    value=await res.json().catch(()=>null)
  }catch(e){
    if(version===sessionVersion)throw Error(e.name==='TimeoutError'?'连接超时，请稍后再试':'网络连接中断，请检查网络后刷新确认')
  }
  // Responses from a previous sign-in must never update the next account.
  if(version!==sessionVersion)throw Object.assign(Error('登录账号已切换'),{stale:true})
  if(!res.ok||!value)throw Object.assign(Error(value?.error||responseError(res.status)),{status:res.status})
  return value
}
export const hr=(op,b)=>api('hr/'+op,b)
let timer
export function toast(s){
  const t=$('#toast')
  t.textContent=s
  if(document.querySelector('dialog[open]'))document.querySelector('dialog:last-of-type').append(t)
  else document.body.append(t)
  t.classList.add('show');clearTimeout(timer);timer=setTimeout(()=>t.classList.remove('show'),3200)
}
export function closeAll(){
  document.body.append($('#toast'))
  document.querySelectorAll('dialog').forEach(d=>d.remove())
  document.body.classList.remove('dialog-open')
}
function close(d){document.body.append($('#toast'));d?.remove();if(!document.querySelector('dialog[open]'))document.body.classList.remove('dialog-open')}
export function dialog(title,body,foot='',cls=''){
  const d=document.createElement('dialog')
  d.setAttribute('aria-label',title);d.className=cls
  d.innerHTML=`<div class="dtop row"><h2>${title}</h2>${btn('close','','X','ico')}</div><div class="dbody">${body}</div>${foot?'<div class="dfoot actions">'+foot+'</div>':''}`
  document.body.append(d)
  d.addEventListener('cancel',e=>{e.preventDefault();close(d)})
  d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close(d)}})
  if(typeof d.showModal==='function')d.showModal()
  else{d.setAttribute('open','');document.body.classList.add('dialog-open')}
  document.body.classList.add('dialog-open')
  return d
}
export function formDialog(title,body,save,submit,extra='',cls=''){
  const d=dialog(title,`<form class="stack" autocomplete="off">${body}<div class="error" role="alert"></div><div class="actions formfoot">${extra}${btn('close','取消')}<button class="btn primary">${save}</button></div></form>`,'',cls)
  $('form',d).onSave=submit
  return d
}
export function confirmAction(title,note,save,fn){return formDialog(title,notice(note,'orange'),save,fn)}
export const values=form=>({...Object.fromEntries(new FormData(form)),agree:!!form.elements.agree?.checked})
export function fail(err){
  if(err.stale)return
  if(err.status===401){setSession('');return actions.login?.()}
  toast(err.message||'操作未完成')
}
actions.close=(_,el)=>close(el.closest('dialog'))
document.addEventListener('click',async e=>{
  const el=e.target.closest('[data-act]')
  if(el?.dataset.act==='feedbackDetail'&&e.target.closest('[data-inline-comment]'))return
  if(el&&!el.disabled){
    const fn=actions[el.dataset.act]
    if(fn){e.preventDefault();try{await fn(el.dataset.id,el)}catch(err){fail(err)}}
  }
})
document.addEventListener('submit',async e=>{
  e.preventDefault()
  const form=e.target
  if(form.busy)return
  const target=e.submitter,err=$('.error',form)
  if(err)err.textContent=''
  try{
    const b=values(form)
    form.busy=true
    if(target)target.disabled=true
    await (form.onSave||submitters[form.dataset.form])(b,form,target)
  }catch(error){if(err&&error.status!==401)err.textContent=error.message;else fail(error)}
  finally{form.busy=false;if(target)target.disabled=false}
})
export function filterbar(ph,items=[],title='全部状态'){
  return `<div class="actions filters"><label class="with">${icon('Search',17)}${input('q',ph,80,app.query,'aria-label="搜索"')}</label>${items.length?select('filter',[['',title],...items],app.filter,'aria-label="筛选"'):''}</div>`
}
export function paginate(rows,cols,row,limit=9){
  const max=Math.max(1,Math.ceil(rows.length/limit));app.index=Math.min(Math.max(1,app.index),max)
  return table(cols,rows.slice((app.index-1)*limit,app.index*limit).map(row))+`<div class="row pager"><span>共 ${rows.length} 条</span><div class="actions">${btn('paginate','','ChevronLeft','ico',app.index-1,app.index<=1?'disabled':'')}${app.index} / ${max}${btn('paginate','','ChevronRight','ico',app.index+1,app.index>=max?'disabled':'')}</div></div>`
}
export function matches(...fields){return fields.filter(Boolean).join(' ').toLowerCase().includes(app.query.trim().toLowerCase())}
export function download(url,name){const a=document.createElement('a');a.download=name;a.href=url;a.click()}
export const roleName={admin:'最高管理员',manager:'管理员',agent:'代理商',employee:'员工',hr:'人事专员'}
export const canOpenSystem=id=>{
  const {user,catalog}=app.home
  if(user.role==='agent')return id==='merchants'&&catalog.some(m=>['verify','launch'].includes(m.id))
  return user.role==='admin'||(user.canDelegate&&['members','agencies'].includes(id))
}
