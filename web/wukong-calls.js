import {app,actions,api,getSession,fail,toast,dialog,formDialog,field,select,area,esc,btn,roleName} from './ui.js'

const companion=document.body.hasAttribute('data-companion')
const pc=!app.phone&&!/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)&&!(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)
const bridge=window.webkit?.messageHandlers
const options=['请到我这里来','请马上联系我','请处理一项工作','请回个电话']
const actionLabel=x=>x.mode==='voice'?'语音播报':'强提醒'
const avatar='<img class="wk-avatar" src="/assets/Xiaowukong.png" alt="">'
let active='',timer=0,requesting=false,incoming=null,silentUntil=0,reminder=null
const read=key=>{try{return localStorage.getItem(key)}catch{return null}}
const write=(key,value)=>{try{localStorage.setItem(key,value)}catch{}}
const normalize=s=>String(s||'').toLowerCase().replace(/[\s·•。，“”！？、,.!?]/g,'')
function findPeople(people,query){
  const q=normalize(query)
  if(!q)return people.slice(0,8)
  return people.filter(x=>normalize(x.name).includes(q)||normalize(x.no).includes(q)).slice(0,8)
}
function parseVoice(text,people){
  const value=String(text||'').trim(),norm=normalize(value)
  const found=people.filter(x=>normalize(x.name)&&norm.includes(normalize(x.name))||x.no&&norm.includes(normalize(x.no))).sort((a,b)=>normalize(b.name).length-normalize(a.name).length)
  const target=found[0]
  const action=/来一下|过来|到我这里/.test(value)?'请到我这里来':/马上联系|联系我/.test(value)?'请马上联系我':/回个电话|打电话/.test(value)?'请回个电话':'请处理一项工作'
  const mode=/语音|播报|朗读/.test(value)?'voice':'strong'
  let content=value
  if(target){content=content.replace(target.name,'');if(target.no)content=content.replace(target.no,'')}
  content=content.replace(/请到我这里来|请马上联系我|请处理一项工作|请回个电话|来一下|过来|到我这里|马上联系|联系我|回个电话|打电话|语音|播报|朗读/g,'').replace(/[，,。.!！?？]/g,' ').replace(/\s+/g,' ').trim()
  return {target:target||null,action,mode,content}
}
function dispose(d){
  if(d?.contains(document.querySelector('#toast')))document.body.append(document.querySelector('#toast'))
  d?.remove()
}
function clearReminder(){
  if(incoming?.call.mode==='voice')window.speechSynthesis?.cancel()
  dispose(incoming?.dialog);incoming=null;reminder?.close();reminder=null
}
function stop(){active='';clearInterval(timer);clearReminder();silentUntil=0;document.querySelectorAll('dialog.wk-card').forEach(dispose)}
function eligible(user){return pc&&user&&!user.agencyId&&['admin','manager','employee','hr'].includes(user.role)}
export function connectCalls(home){
  const token=getSession();app.canCall=!!(pc&&token&&(companion||(!home?.setup&&eligible(home?.user))))
  if(!app.canCall){stop();return}
  if(active===token)return
  stop();active=token;timer=setInterval(poll,5000);poll()
}
function voiceKey(userId){return 'ymf.wukong.auto.'+userId}
function speak(x){
  const text=[x.callerName+'呼叫你',x.action,x.content].filter(Boolean).join('，')
  if(bridge?.speakCall){bridge.speakCall.postMessage(text);return}
  if(!window.speechSynthesis||!window.SpeechSynthesisUtterance)return toast('当前设备不支持朗读，请查看文字')
  speechSynthesis.cancel();const speech=new SpeechSynthesisUtterance(text);speech.lang='zh-CN';speech.onerror=e=>{if(!['interrupted','canceled'].includes(e.error))toast('暂时无法自动朗读，请点击播放或查看文字')};speechSynthesis.speak(speech)
}
function showIncoming(call,count){
  clearReminder();const voice=call.mode==='voice'
  const body=`<div class="wk-person">${avatar}<div><b>${esc(call.callerName)} 呼叫你</b><small>${esc(call.createdAt)} · ${count} 条待确认</small></div></div><div class="wk-request"><strong>${esc(call.action)}</strong>${call.content?'<p>'+esc(call.content)+'</p>':''}</div>${voice?'<div class="row"><button class="btn wk-play">播放语音</button><label class="agree"><input type="checkbox">以后自动朗读</label></div>':''}`
  const d=dialog(actionLabel(call),body,'<button class="btn wk-later">稍后提醒</button><button class="btn primary wk-ack">我已收到</button>','wk-card wk-incoming '+(voice?'':'wk-urgent'))
  incoming={call,dialog:d};d.querySelector('.dtop button').remove();d.addEventListener('cancel',e=>e.preventDefault(),true);d.addEventListener('click',e=>{if(e.target===d)e.stopImmediatePropagation()},true)
  d.querySelector('.wk-later').onclick=()=>{silentUntil=Date.now()+60000;clearReminder();toast('1 分钟后再提醒')}
  const ack=d.querySelector('.wk-ack');ack.onclick=async()=>{ack.disabled=true;try{await api('wukong/read',{id:call.id});if(incoming?.call.id===call.id){clearReminder();poll()}}catch(e){fail(e)}finally{ack.disabled=false}}
  if(voice){const auto=d.querySelector('input');auto.checked=read(voiceKey(call.targetUserId))==='1';auto.onchange=()=>write(voiceKey(call.targetUserId),auto.checked?'1':'0');d.querySelector('.wk-play').onclick=()=>speak(call);if(auto.checked)speak(call)}
  if(bridge?.attention){bridge.attention.postMessage('call');return}
  if(!document.hasFocus()){try{if(window.Notification?.permission==='granted'){reminder=new Notification('小悟空 · '+actionLabel(call),{body:'你有一条待确认的员工呼叫',tag:call.id,requireInteraction:true});reminder.onclick=()=>window.focus()}}catch{}if(companion)window.focus()}
}
export async function poll(){
  if(!active||active!==getSession()||requesting)return
  const token=active
  if(!companion&&Number(read('ymf.wukong.window'))>Date.now()-12000){if(incoming)clearReminder();return}
  requesting=true
  try{const {next,count}=await api('wukong/pending');if(active!==token||getSession()!==token)return;if(companion)write('ymf.wukong.window',String(Date.now()));if(!next){if(incoming)clearReminder();return}if(Date.now()<silentUntil||incoming?.call.id===next.id&&incoming.dialog.isConnected)return;showIncoming(next,count)}catch(e){if(active===token&&[401,403].includes(e.status)){stop();if(companion)actions.login(e.status)}}finally{requesting=false}
}
window.addEventListener('focus',poll)
function renderTargetResults(d,people,query){
  const box=d.querySelector('#wk-target-results'),hidden=d.querySelector('[name="targetUserId"]'),input=d.querySelector('[name="targetQuery"]'),send=d.querySelector('.formfoot .primary')
  const rows=findPeople(people,query)
  box.innerHTML=rows.map(x=>`<button type="button" class="wk-target-option${hidden.value===x.id?' selected':''}" data-target-id="${esc(x.id)}" aria-pressed="${hidden.value===x.id}"><b>${esc(x.name)}</b><small>${esc(x.no||roleName[x.role]||x.role)}</small></button>`).join('')||'<small class="wk-target-empty">没有匹配员工</small>'
  box.querySelectorAll('[data-target-id]').forEach(button=>button.onclick=()=>{const x=people.find(p=>p.id===button.dataset.targetId);if(!x)return;hidden.value=x.id;input.value=`${x.name}${x.no?' · '+x.no:''}`;send.disabled=false;renderTargetResults(d,people,input.value)})
  if(!hidden.value){const exact=rows.filter(x=>normalize(x.name)===normalize(query)||normalize(x.no)===normalize(query));if(exact.length===1){hidden.value=exact[0].id;send.disabled=false}}
}
function speechRecognition(){return window.SpeechRecognition||window.webkitSpeechRecognition}
function startVoiceCall(d,people){
  const Recognition=speechRecognition();if(!Recognition){toast('当前浏览器不支持语音识别，请直接搜索姓名');return}
  const button=d.querySelector('#wk-voice-call');button.disabled=true;button.textContent='正在听…'
  const recognition=new Recognition();recognition.lang='zh-CN';recognition.interimResults=false;recognition.maxAlternatives=1
  recognition.onresult=e=>{
    const text=e.results?.[0]?.[0]?.transcript?.trim()||'';const parsed=parseVoice(text,people);const query=d.querySelector('[name="targetQuery"]');const hidden=d.querySelector('[name="targetUserId"]');const action=d.querySelector('[name="action"]');const mode=d.querySelector('[name="mode"]');const content=d.querySelector('[name="content"]')
    query.value=text;hidden.value=parsed.target?.id||'';if(parsed.target)query.value=`${parsed.target.name}${parsed.target.no?' · '+parsed.target.no:''}`;if(parsed.target)action.value=parsed.action;mode.value=parsed.mode;content.value=parsed.content;renderTargetResults(d,people,query.value)
    if(parsed.target){d.querySelector('.formfoot .primary').disabled=false;d.querySelector('form').requestSubmit()}else toast('没有听清员工姓名，请从搜索结果点选')
  }
  recognition.onerror=()=>toast('没有听清，请再说一次员工姓名和事项')
  recognition.onend=()=>{button.disabled=false;button.textContent='语音呼叫'}
  recognition.start()
}
let opening=false
actions.xiaowukongCall=async()=>{
  if(!app.canCall||!active){if(companion)actions.login();return}
  if(opening||document.querySelector('dialog.wk-card'))return
  opening=true;const token=active
  try{
    const people=await api('wukong/people');if(active!==token||getSession()!==token||incoming)return
    const targetPicker='<div class="wk-target-picker"><input name="targetQuery" placeholder="输入姓名或工号搜索" autocomplete="off" maxlength="60"><input type="hidden" name="targetUserId"><div id="wk-target-results"></div><button type="button" id="wk-voice-call" class="btn wk-voice-btn">语音呼叫</button><small>可以说“张三来一下”，小悟空会自动匹配并发送。</small></div>'
    const d=formDialog('呼叫员工',`<div class="wk-person">${avatar}<div><b>小悟空传话</b><small>对方在电脑上确认后，你可以查看回执。</small></div></div>`+field('呼叫对象',targetPicker)+field('请他做什么',select('action',options,options[0]))+field('提醒方式',select('mode',[['strong','强提醒 · 弹窗确认'],['voice','语音播报 · 可朗读文字']],'strong'))+field('补充内容',area('content','选填，最多 240 字','',240,false)),'发送呼叫',async b=>{
      const query=d.querySelector('[name="targetQuery"]');if(!b.targetUserId){const exact=people.filter(x=>normalize(x.name)===normalize(query.value)||normalize(x.no)===normalize(query.value));if(exact.length===1)b.targetUserId=exact[0].id;else throw Error('请搜索并点选员工')}
      if(active!==token||getSession()!==token)throw Error('账号已切换，请重新打开呼叫面板')
      const call=await api('wukong/call',b);if(active!==token)return;dispose(d);toast('已发送给'+call.targetName+'，等待对方确认')
    },btn('wkHistory','呼叫记录','','link'),'wk-card wk-compose')
    const input=d.querySelector('[name="targetQuery"]');const send=d.querySelector('.formfoot .primary');send.disabled=true;input.addEventListener('input',()=>{d.querySelector('[name="targetUserId"]').value='';send.disabled=true;renderTargetResults(d,people,input.value)});d.querySelector('#wk-voice-call').onclick=()=>startVoiceCall(d,people);renderTargetResults(d,people,'')
    if(!people.length){d.querySelector('.error').textContent='暂无可呼叫的员工';send.disabled=true}
  }finally{opening=false}
}
actions.wkHistory=async()=>{const token=active;const calls=await api('wukong/list');if(!token||token!==active||token!==getSession())return;const entries=calls.map(x=>`<article class="wk-entry"><div class="row"><b>${esc(x.callerName)} → ${esc(x.targetName)}</b><small>${x.readAt?'已收到':'待确认'}</small></div><p>${esc([x.action,x.content].filter(Boolean).join(' · '))}</p><small>${actionLabel(x)} · ${esc(x.createdAt)}${x.readAt?' · 确认于 '+esc(x.readAt):''}</small></article>`).join('');dialog('呼叫记录',entries||'<p>还没有呼叫记录</p>','','wk-card')}
export function bindPress(button){
  if(!button||!pc||!companion&&!app.canCall)return
  let timeout=0,held=false;const cancel=()=>{clearTimeout(timeout);button.classList.remove('wk-pressing')}
  button.addEventListener('pointerdown',e=>{if(e.button!==0||!e.isPrimary)return;held=false;cancel();button.classList.add('wk-pressing');timeout=setTimeout(()=>{cancel();if(!button.isConnected)return;held=true;actions.xiaowukongCall().catch(fail)},650)})
  for(const name of ['pointerup','pointercancel','pointerleave','lostpointercapture'])button.addEventListener(name,cancel)
  button.addEventListener('click',e=>{if(held&&e.detail){e.stopImmediatePropagation();e.preventDefault()}held=false},true)
  button.addEventListener('keydown',e=>{if(e.shiftKey&&e.key==='Enter'){e.preventDefault();actions.xiaowukongCall().catch(fail)}})
}
