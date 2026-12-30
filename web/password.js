import {$,app,actions,api,esc,icon,field,btn,formDialog,notice,closeAll,toast} from './ui.js'
export const phoneField=(value='')=>field('手机号（必填）',`<input name="phone" type="tel" value="${esc(value)}" inputmode="numeric" autocomplete="off" placeholder="请输入 11 位手机号" maxlength="11" pattern="1[3-9][0-9]{9}" title="请填写 11 位中国大陆手机号" required>`)
export const numberField=(value='',optional=false)=>field(optional?'登录编号（选填）':'登录编号',`<input name="username" type="text" value="${esc(value)}" maxlength="40" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="${optional?'留空优先使用工号，否则自动分配':'例如 FWS001'}" ${optional?'':'required'}>`)
export const maskPhone=v=>v?v.slice(0,3)+'****'+v.slice(-4):'待补充'
const account=(value='',merchant=false)=>`<input name="username" type="text" value="${esc(value)}" autocomplete="username" autocapitalize="none" placeholder="${merchant?'请输入商户登录账号':'请输入登录编号或手机号'}" required maxlength="40" spellcheck="false">`
export function passwordField(title,name,placeholder,fresh=false){
  return `<div class="field"><span>${title}</span><div class="pw-input">
    <input type="password" name="${name}" aria-label="${title}" autocomplete="${fresh?'new-password':'current-password'}"
      autocapitalize="none" spellcheck="false" placeholder="${placeholder}" required maxlength="${fresh?128:256}" ${fresh?'minlength="10"':''}>
    <button type="button" class="ico" data-act="revealPassword" aria-label="显示${title}">${icon('Eye')}</button>
  </div></div>`
}
actions.revealPassword=(_,button)=>{
  const input=button.previousElementSibling,show=input.type==='password'
  input.type=show?'text':'password'
  button.setAttribute('aria-label',(show?'隐藏':'显示')+input.getAttribute('aria-label'))
  button.innerHTML=icon(show?'EyeOff':'Eye')
}
export function syncPortal(merchant,clearPage=false){
  const url=new URL(location.href)
  if(merchant)url.searchParams.set('portal','merchant')
  else url.searchParams.delete('portal')
  if(clearPage)url.hash=''
  if(url.href!==location.href)history.replaceState(null,'',url)
}
export function loginFields(mode='provider'){
  const merchant=mode==='merchant'
  return `<div class="login-choices">${[['provider','服务商登录'],['merchant','商户登录']].map(([k,title])=>`<button type="button" data-act="authType" data-id="${k}" aria-pressed="${merchant===(k==='merchant')}">${title}</button>`).join('')}</div>
    <input type="hidden" name="portal" value="${merchant?'merchant':'provider'}">
    <div class="stack login-inputs">${!merchant&&app.demo?'<small>可使用虚构演示身份，也可输入已创建的手机号账号登录</small>':''}${field(merchant?'商户账号':'服务商编号或手机号',account('',merchant))+passwordField('密码','password','请输入密码')}</div>
    ${merchant?'<small>使用服务商开通的账号，登录后进入所属业务后台。</small>':''}<small class="login-remember">登录一次，30 天内免重复登录，退出登录会清除本机登录状态。</small>`
}
actions.authType=mode=>{
  const fields=$('#login-fields'),merchant=mode==='merchant'
  if(fields.closest('form').busy)return
  const same=merchant===($('[name=portal]',fields).value==='merchant')
  if(same)return
  syncPortal(merchant,true)
  $('#login-fields').innerHTML=loginFields(mode)
  $('.login .error').textContent=''
  $('.login .primary').textContent=mode!=='merchant'&&app.demo?'进入服务商演示':'登录'
  $('.login input:not([type=hidden])')?.focus()
}
const newPassword=()=>passwordField('新密码','password','请设置至少 10 位密码',true)+passwordField('确认新密码','repeat','再次输入新密码',true)
export function setupLogin({setup,user}){
  const bind=setup==='phone',activate=setup==='activate'
  const title=bind?'补充手机号':activate?'首次登录，请设置新密码':'完善服务商登录信息'
  const tip=bind?'保存后，登录编号和手机号都可配合原密码登录。':activate?'请设置新密码。保存后初始密码立即失效。':'填写登录编号、手机号和密码后即可进入工作台。'
  const fields=activate?'':((bind?field('登录编号',`<input readonly value="${esc(user.username)}">`):numberField(user.username))+phoneField(user.phone))
  $('#app').innerHTML=`<section class="login box"><form class="stack login-inputs">
    <h2>${title}</h2><small>${tip}</small>${fields}
    ${bind?'<label class="agree"><input type="checkbox" name="updatePassword">同时修改密码</label><div id="setup-password" class="stack" hidden></div>':newPassword()}
    <div class="error" role="alert"></div><button class="btn primary">保存并进入后台</button>${btn('logout','退出登录','','link')}
  </form></section>`
  const form=$('form')
  if(bind)$('[name=updatePassword]',form).onchange=e=>{
    const fields=$('#setup-password',form)
    fields.hidden=!e.target.checked
    fields.innerHTML=fields.hidden?'':passwordField('验证身份','current','请输入当前密码')+newPassword()
  }
  form.onSave=async b=>{
    if(b.password!==b.repeat)throw Error('两次输入的密码不一致')
    await api('access/password',{username:b.username,phone:b.phone,password:b.password,current:b.current})
    await actions.refresh()
    toast(bind?'手机号已保存':'新密码已生效')
  }
}
actions.password=id=>{
  const u=id?app.access.accounts.find(a=>a.id===id):app.home.user
  const self=u.id===app.home.user.id,merchant=u.role==='merchant'
  const edit=merchant?!!u.username:u.hasPassword
  const body=notice(self?merchant?'请使用商户登录入口。保存后其他设备会退出。':'可使用登录编号或手机号登录。保存后其他设备会退出。':'为「'+esc(u.name)+'」设置登录信息。保存后该账号将退出已有会话。')+
    (merchant?field('登录账号',account(u.username,true)):numberField(u.username)+phoneField(u.phone))+
    (edit&&self?passwordField('验证身份','current','请输入当前密码'):'')+newPassword()
  formDialog((edit?'修改':'设置')+'账号密码',body,'保存',async b=>{
    if(b.password!==b.repeat)throw Error('两次输入的密码不一致')
    await api('access/password',{id:u.id,username:b.username,phone:b.phone,password:b.password,current:b.current})
    closeAll();await actions.refresh();toast('账号密码已保存')
  })
}
