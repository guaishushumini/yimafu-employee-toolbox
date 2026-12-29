(() => {
  const $=s=>document.querySelector(s),orb=$('#xw-orb'),panel=$('#xw-panel'),incoming=$('#xw-incoming'),target=$('#xw-target'),state=$('#xw-state'),toastEl=$('#xw-toast')
  let people=[],timer=0,suppress=false,activeCall=null,requesting=false
  const token=()=>{try{const raw=localStorage.getItem('ymfWebSession');return raw?JSON.parse(raw).token||'':''}catch{return ''}}
  const notify=s=>{toastEl.textContent=s;toastEl.classList.add('show');clearTimeout(notify.timer);notify.timer=setTimeout(()=>toastEl.classList.remove('show'),2600)}
  async function api(path,data={}){const t=token();if(!t)throw Error('请先打开工作台登录');const res=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+t},body:JSON.stringify(data)});const value=await res.json().catch(()=>null);if(!res.ok)throw Error(value?.error||'连接暂时不可用');return value}
  function fillPeople(){target.innerHTML=people.map(x=>`<option value="${x.id}">${x.name}</option>`).join('')}
  async function loadPeople(){try{people=await api('wukong/people');fillPeople();state.textContent=people.length?'长按小悟空可呼叫员工':'暂无可以呼叫的员工'}catch(e){state.textContent=e.message;if(token())notify(e.message)}}
  function resize(mode){if(window.webkit?.messageHandlers?.resizeCompanion)window.webkit.messageHandlers.resizeCompanion.postMessage(mode)}
  function openPanel(){panel.hidden=false;resize('expanded');if(!people.length)loadPeople()}
  function closePanel(){panel.hidden=true;resize('compact')}
  function speak(call){
    const text=[call.callerName+'呼叫你',call.action,call.content].filter(Boolean).join('，')
    if(!window.speechSynthesis){notify('当前设备不支持语音播报');return}
    speechSynthesis.cancel();const utterance=new SpeechSynthesisUtterance(text);utterance.lang='zh-CN';utterance.rate=.98;speechSynthesis.speak(utterance)
  }
  function showIncoming(call,count){
    activeCall=call
    $('#xw-incoming-title').textContent=call.callerName+' 呼叫你'
    $('#xw-incoming-time').textContent=(call.createdAt||'')+' · '+count+' 条待确认'
    $('#xw-incoming-action').textContent=call.action
    $('#xw-incoming-content').textContent=call.content||''
    incoming.hidden=false;resize('expanded')
    incoming.classList.toggle('voice',call.mode==='voice')
    if(call.mode==='voice')setTimeout(()=>speak(call),120)
    try{if(window.Notification?.permission==='granted')new Notification('小悟空 · '+(call.mode==='voice'?'语音播报':'强提醒'),{body:call.callerName+' 呼叫你',tag:call.id,requireInteraction:true})}catch{}
  }
  function clearIncoming(){activeCall=null;incoming.hidden=true;window.speechSynthesis?.cancel();if(panel.hidden)resize('compact')}
  orb.addEventListener('pointerdown',()=>{clearTimeout(timer);timer=setTimeout(()=>{suppress=true;openPanel()},650)})
  ;['pointerup','pointercancel','pointerleave'].forEach(name=>orb.addEventListener(name,()=>clearTimeout(timer)))
  orb.addEventListener('click',()=>{if(suppress){suppress=false;return}openPanel()})
  $('#xw-close').addEventListener('click',closePanel)
  $('#xw-send').addEventListener('click',async()=>{const send=$('#xw-send');if(!target.value){notify('请选择员工');return}send.disabled=true;try{await api('wukong/call',{targetUserId:target.value,action:$('#xw-action').value,mode:$('#xw-mode').value,content:$('#xw-content').value.trim()});notify($('#xw-mode').value==='voice'?'语音提醒已发送':'强提醒已发送');$('#xw-content').value='';closePanel()}catch(e){notify(e.message)}finally{send.disabled=false}})
  $('#xw-ack').addEventListener('click',async()=>{if(!activeCall)return;const id=activeCall.id;try{await api('wukong/read',{id});clearIncoming();notify('已确认收到')}catch(e){notify(e.message)}})
  $('#xw-play').addEventListener('click',()=>{if(activeCall)speak(activeCall)})
  $('#xw-chat').addEventListener('click',()=>{if(window.webkit?.messageHandlers?.openWorkbench)window.webkit.messageHandlers.openWorkbench.postMessage('');else location.href='/'})
  $('#xw-hide').addEventListener('click',()=>{if(window.webkit?.messageHandlers?.hideCompanion)window.webkit.messageHandlers.hideCompanion.postMessage('');else closePanel()})
  async function poll(){
    if(requesting||!token())return
    requesting=true
    try{localStorage.setItem('ymf.wukong.window',String(Date.now()));const result=await api('wukong/pending');if(result.next&&!activeCall)showIncoming(result.next,result.count);else if(!result.next&&activeCall)clearIncoming()}catch(e){}finally{requesting=false}
  }
  loadPeople();poll();setInterval(poll,5000)
})()
