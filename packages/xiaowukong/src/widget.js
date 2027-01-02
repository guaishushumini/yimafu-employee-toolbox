(function (root) {
  'use strict'
  /*@LIB*/
  const styles = /*@STYLE*/''
  const avatar = /*@IMAGE*/''
  const script = typeof document !== 'undefined' ? document.currentScript : null
  const actions = ['请到我这里来','请马上联系我','请处理一项工作','请回个电话']
  const tones = ['温柔关怀','元气打气','轻松幽默']
  const n = v => Number.isFinite(Number(v)) ? Math.max(0, Math.trunc(Number(v))) : 0
  const norm = s => String(s || '').toLowerCase().replace(/[\s·•。，“”！？、,.!?]/g,'')
  const escape = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
  const list = (v, fallback) => {
    const rows = (Array.isArray(v) ? v : String(v || '').split('\n')).map(s => String(s).trim()).filter(Boolean)
    return rows.length ? rows : fallback
  }
  const pick = (arr,i) => arr[((i % arr.length)+arr.length)%arr.length]
  const byName = (person,q) => norm(person.name).includes(q) || norm(person.no).includes(q)
  function parseVoice(text,people){
    const q=norm(text)
    const matches=people.filter(p=>[p.name,p.no].some(v=>norm(v)&&q.includes(norm(v))))
    const target=matches.length===1 ? matches[0] : null
    const action=/来一下|过来|到我这里/.test(q)?actions[0]:/马上联系|联系我/.test(q)?actions[1]:/回个电话|打电话/.test(q)?actions[3]:actions[2]
    let content=String(text)
    if(target)for (const key of [target.name,target.no])if(key)content=content.replace(key,'')
    content=content.replace(/请到我这里来|请马上联系我|请处理一项工作|请回个电话|来一下|过来|到我这里|马上联系|联系我|回个电话|打电话|语音|播报|朗读/g,'').replace(/[，,。.!！?？]/g,' ').trim()
    return {target,action,content:content.slice(0,240),mode:/语音|朗读|播报/.test(q)?'voice':'strong'}
  }
  function totals(data={}){
    const {tasks,messages,messageCount,announcementCount,notificationCount,trainingReportCount}=data
    return {tasks:Array.isArray(tasks)?tasks.filter(t=>!t.closed).length:n(tasks),
      messages:messages==null?n(messageCount)+n(announcementCount)+n(notificationCount)+n(trainingReportCount):n(messages)}
  }
  function localReply(text,tone){
    if(/紫霞/.test(text))return '紫霞仙子既浪漫又勇敢。她相信自己的选择，也愿意为选择承担后果。我们可以聊她的爱情、自由，或者那份带着遗憾的坚持。'
    if(/大话西游/.test(text))return '可以。大话西游借至尊宝和紫霞仙子的相遇，讲一个人从逃避到承担。月光宝盒、紫青宝剑和爱情交织在一起，最后留下的是错过、选择和成长。'
    if(/累|压力|加班|疲|困/.test(text))return '师父，辛苦了。先松松肩，喝口水。今天最耗力的是哪件事？'
    if(/焦虑|紧张|担心|害怕/.test(text))return '咱们慢一点。你现在最担心哪一步？先一起找个能做的小动作。'
    if(/开心|好消息|高兴|成功/.test(text))return '替你高兴！今天这份开心，最想记住的是哪个瞬间？'
    if(/鼓励|打气|加油/.test(text))return pick(boost,dayNumber())
    if(tone===tones[1])return '我听着呢！咱们把第一步拆小一点，五分钟能做完哪一件？'
    if(tone===tones[2])return '筋斗云先停一下，给脑袋放个小假。师父，今天哪件事最想吐槽？'
    return '我听到了。先给自己一点空间，再决定下一步。想从哪件事说起？'
  }
  const glyph = {
    close:'M6 6l12 12M18 6L6 18',next:'M9 5l7 7-7 7',send:'M4 12L20 4l-5 16-4-6-7-2ZM11 14l9-10',
    rotate:'M20 5v5h-5M4 19v-5h5M19.5 10a8 8 0 0 0-14-3M4.5 14a8 8 0 0 0 14 3',
    alert:'M5 16h14l-2-3V9a5 5 0 0 0-10 0v4l-2 3Zm5 3q2 3 4 0M12 2v2',
    task:'M9 4H5v17h14V4h-4M9 3h6v4H9ZM8 13l3 3 5-5',
    call:'M6 3h3l2 5-2 2q1 4 5 5l2-2 5 2v3q0 3-4 3Q4 19 3 7q0-4 3-4Z',
    history:'M4 10a8 8 0 1 1 1 7M3 5v6h6M12 8v5l3 2',
    mic:'M9 6a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0ZM6 11v1a6 6 0 0 0 12 0v-1M12 18v3',
    sun:'M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2M7 12a5 5 0 1 1 10 0 5 5 0 1 1-10 0Z',
    chat:'M4 17a9 8 0 1 1 5 3l-5 1ZM9 11h.1m3.9 0h.1m3.9 0h.1',
    speaker:'M3 10v5h4l5 4V5L7 10ZM15 9q4 3 0 6m3-9q7 6 0 12'
  }
  const icon=k=>`<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${glyph[k]}"/></svg>`
  const button=(id,text,cls='')=>`<button type="button" class="${cls}" data-action="${id}">${text}</button>`
  const active=new Map()
  function mount(options={}){
    if(!document.body)throw Error('请在页面 body 就绪后再挂载小悟空')
    const o={id:'main',name:'小悟空',tone:tones[0],chat:true,enabled:true,refreshHour:9,...options}
    active.get(o.id)?.destroy()
    const caller=typeof o.request==='function'&&o.calls!==false&&!!o.userId
    const homeLink=typeof o.onNavigate==='function'
    const host=document.createElement('xiao-wukong')
    host.dataset.widget=String(o.id)
    const shadow=host.attachShadow({mode:'open'})
    const style=document.createElement('style')
    if(script?.nonce)style.nonce=script.nonce
    style.textContent=styles
    const box=document.createElement('div')
    const css=(name,v)=>box.style.setProperty('--'+name,v)
    if(/^#[0-9a-f]{6}$/i.test(o.color))css('accent',o.color)
    for(const [name,val] of Object.entries({right:o.right??22,bottom:o.bottom??22,mobile:o.mobileBottom??74}))css(name,n(val)+'px')
    host.style.setProperty('--xwk-layer',String(n(o.zIndex??2147483000)))
    const img='<img alt="" draggable="false">'
    function loadImages(node){for(const el of node.querySelectorAll('img:not([src])'))el.src=avatar}
    const tabs=[['home','陪伴','sun'],...(o.chat?[['talk','聊聊','chat']]:[]),...(caller?[['call','呼叫','call'],['history','记录','history']]:[])]
    box.innerHTML=`<div class="anchor" lang="zh-CN">
      <button type="button" class="orb" data-action="toggle" aria-label="打开${escape(o.name)}" aria-expanded="false">
        <span class="bubble"><b>悟空碎碎念</b><span></span></span>${img}<i hidden></i>
      </button>
      <section class="panel" role="dialog" aria-label="${escape(o.name)}助手" hidden>
        <div class="bar">${img}<div><strong>${escape(o.name)}</strong><small>J A R V I S　·　情绪陪伴</small></div>
          <button type="button" data-action="close" aria-label="关闭面板">${icon('close')}</button></div>
        <nav ${tabs.length===1?'hidden':''}>${tabs.map(([k,l,i])=>button(k,icon(i)+l)).join('')}</nav>
        <div class="body"></div>
      </section>
      <div class="incoming" role="alertdialog" aria-label="员工呼叫" hidden></div>
      <div class="toast" role="status" hidden></div>
    </div>`
    loadImages(box)
    shadow.append(style,box)
    const $=q=>box.querySelector(q)
    const orb=$('.orb'),panel=$('.panel'),body=$('.body'),incoming=$('.incoming')
    if(caller){orb.title='点击打开，长按呼叫员工';orb.setAttribute('aria-keyshortcuts','Shift+Enter')}
    const controller=new AbortController(),signal=controller.signal
    const listen=(el,name,fn)=>el.addEventListener(name,fn,{signal})
    const quotes=list(o.quotes,resonance),cares=list(o.care,care),boosts=list(o.boost,boost),floatingLines=list(o.floating,floating),loves=list(o.love,love)
    const prefKey=JSON.stringify(['xwk-v1',o.siteId||'',o.id,o.userId||''])
    let autoRead=o.autoRead!==false
    try{const val=localStorage.getItem(prefKey);if(val!=null)autoRead=val==='1'}catch{}
    let view='',seq=0,held=false,press,tipTimer,recognition,speech,notifyHandle,current=null,snooze=0
    let summary=totals(o.summary),ready=o.summary!=null,unconfirmed=0,quoteIndex=-1,dayKey='',chatBusy=false,busy=false,checking=false
    let draft='',people=[],target=null,history=[],visible=!!o.enabled
    const log=[],timers=[]
    const api={open,close,refresh,notify,setSummary,show,hide,destroy,parseVoice,
      getState:()=>({view,visible,...summary,unconfirmed,quoteIndex,calling:caller})}
    function tip(text){
      if(!visible||signal.aborted)return
      const node=$('.toast')
      node.textContent=text;node.hidden=false;clearTimeout(tipTimer)
      tipTimer=setTimeout(()=>{node.hidden=true},3800)
    }
    function tick(redraw=true){
      const now=new Date(), slot=Math.floor(now.getTime()/300000)
      const daily=new Date(now)
      daily.setHours(daily.getHours()-Math.min(23,n(o.refreshHour)))
      const key=daily.toDateString()
      const d=new Date(Date.UTC(daily.getFullYear(),daily.getMonth(),daily.getDate(),12))
      if(dayKey!==key){
        dayKey=key
        quoteIndex=quotes===resonance?resonance.indexOf(dailyAt(d)):Math.floor(d.getTime()/86400000)%quotes.length
        if(quoteIndex<0)quoteIndex=0
        if(redraw&&view==='home')renderHome()
      }
      const total=summary.messages+summary.tasks+unconfirmed
      const badge=$('.orb i')
      badge.hidden=!total;badge.textContent=total>99?'99+':String(total)
      const bubble=$('.bubble')
      bubble.hidden=o.bubble===false
      bubble.querySelector('b').textContent=total&&slot%2?'工作提醒':'悟空碎碎念'
      bubble.querySelector('span').textContent=total&&slot%2 ? brief() : pick(floatingLines,slot)
      for(const key of ['tasks','messages']){
        const count=$('[data-count="'+key+'"]')
        if(count)count.textContent=summary[key]
      }
      return d
    }
    function brief(){return [summary.tasks&&'待办 '+summary.tasks+' 项',summary.messages&&'未读 '+summary.messages+' 条',unconfirmed&&'呼叫 '+unconfirmed+' 条'].filter(Boolean).join(' · ')}
    function renderHome(){
      const d=tick(false),week=weekIndex(d)
      const greeting=pick(cares,dayNumber(d))
      const chips=[['tasks','今日待办','task'],['messages','未读消息','alert']]
      const cards=[['今日共鸣',quotes[quoteIndex]],['至尊宝情话',pick(loves,week+d.getUTCDate())],['今日打气',pick(boosts,week)]]
      body.innerHTML=`<div class="hero"><div><b>${escape(o.userName||'师父')}，我在！</b><p>${escape(greeting)}</p></div>${img}</div>
        ${(homeLink||o.summary||o.getSummary||ready)?`<div class="stats">${chips.map(([k,l,i])=>`<button type="button" data-action="${k}" ${homeLink?'':'disabled'}>${icon(i)}${l}<b data-count="${k}">${summary[k]}</b></button>`).join('')}</div>`:''}
        ${cards.map(([l,t],i)=>`<article class="quote q${i}"><header>${l}${i===0?button('next',icon('rotate')+'换一句'):''}</header><p>${escape(t)}</p></article>`).join('')}
        ${o.chat?button('talk','和小悟空聊聊'+icon('next'),'primary full'):''}
        ${homeLink&&o.feedback?button('feedback','发布反馈','full plain'):''}`
      loadImages(body)
    }
    function open(next='home'){
      if(!visible||signal.aborted)return
      if(!tabs.some(([id])=>id===next))next='home'
      stopVoiceInput()
      view=next;seq++;panel.hidden=false;orb.hidden=true
      orb.setAttribute('aria-expanded','true')
      for(const el of box.querySelectorAll('nav button'))el.setAttribute('aria-pressed',String(el.dataset.action===view))
      body.scrollTop=0
      if(view==='home')renderHome()
      if(view==='talk')renderChat()
      if(view==='call')renderCall()
      if(view==='history')renderHistory()
      if(!incoming.hidden)panel.hidden=true
      else if(view==='home')$('.bar button').focus({preventScroll:true})
      else if(view==='talk')$('.talk textarea').focus({preventScroll:true})
      else if(view==='call')$('.search').focus({preventScroll:true})
    }
    function close(){
      stopVoiceInput();view='';seq++;panel.hidden=true;orb.hidden=!!current
      orb.setAttribute('aria-expanded','false')
    }
    function renderChat(){
      const prompts=['讲讲《大话西游》','聊聊紫霞仙子','今天有点累','给我打打气']
      body.innerHTML=`<div class="talk"><div class="log" role="log"></div><div class="chips">${prompts.map((p,i)=>button('prompt'+i,p)).join('')}</div>
        <form><textarea aria-label="聊天内容" maxlength="500" rows="2" placeholder="说说你现在的心情"></textarea>
        <button aria-label="发送" class="primary">${icon('send')}</button></form></div>`
      const text=$('.talk textarea')
      text.value=draft;text.oninput=()=>draft=text.value
      $('.talk form').onsubmit=e=>{e.preventDefault();sendChat(text.value)}
      text.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();sendChat(text.value)}}
      prompts.forEach((p,i)=>{$('[data-action=prompt'+i+']').onclick=()=>sendChat(p,true)})
      renderLog()
    }
    function renderLog(){
      if(view!=='talk')return
      const el=$('.log')
      el.innerHTML=`<p>${escape(pick(cares,dayNumber()))}<br>想聊些什么？</p>`+log.map(m=>`<p class="${m.mine?'mine':''}">${escape(m.text)}</p>`).join('')+(chatBusy?'<small>小悟空正在想…</small>':'')
      el.scrollTop=el.scrollHeight
      $('.talk form button').disabled=chatBusy
    }
    async function sendChat(value,prompt=false){
      const text=value.trim()
      if(!text||chatBusy||!o.chat)return
      if(!prompt){draft='';$('.talk textarea').value=''}
      log.push({mine:true,text})
      chatBusy=true;renderLog()
      try{
        const result=typeof o.reply==='function'?await o.reply(text,{history:log.slice(-12).map(m=>({...m})),tone:o.tone,signal}):localReply(text,o.tone)
        if(signal.aborted)return
        if(typeof result!=='string'||!result.trim())throw Error()
        log.push({text:result.slice(0,4000)})
      }catch{if(!signal.aborted)log.push({text:'暂时没有收到回复，请稍后再试。'})}
      finally{chatBusy=false;if(log.length>100)log.splice(0,log.length-100);if(!signal.aborted)renderLog()}
    }
    async function request(op,data={}){
      if(signal.aborted)throw Error('组件已退出')
      try{return await o.request(op,data,{signal})}
      catch(e){if([401,403].includes(e?.status))destroy();throw e}
    }
    function stopVoiceInput(){if(recognition){const r=recognition;recognition=null;try{r.abort()}catch{}}}
    function filterPeople(value){
      const q=norm(value)
      const found=people.filter(p=>byName(p,q))
      const exact=found.filter(p=>norm(p.name)===q||norm(p.no)===q)
      if(!target&&q&&exact.length===1)target=exact[0]
      const rows=target?[target]:found.slice(0,8)
      $('.results').innerHTML=rows.map(p=>`<button type="button" data-index="${people.indexOf(p)}" aria-pressed="${p===target}">${escape(p.name)}<small>${escape(p.no||'')}</small></button>`).join('')||'<small>没有匹配员工</small>'
      $('.send-call').disabled=!target||busy
    }
    function choose(p){
      target=p;$('.search').value=p.name;filterPeople(p.name)
    }
    async function renderCall(){
      const t=seq
      target=null;people=[]
      body.innerHTML=`<form class="compose">
        <label>呼叫对象<input class="search" type="search" maxlength="60" placeholder="搜索姓名或工号" autocomplete="off"></label>
        <div class="results"><small>正在获取通讯录…</small></div>
        ${button('voice',icon('mic')+'语音呼叫','listen')}<small>例：小林，来一下。请核对对象后发送。</small>
        <label>请对方做什么<select name="action">${actions.map(x=>'<option>'+x+'</option>').join('')}</select></label>
        <label>提醒方式<select name="mode"><option value="strong">强提醒 · 弹窗确认</option><option value="voice">语音留言 · 朗读文字</option></select></label>
        <label>补充内容<textarea rows="2" maxlength="240" placeholder="选填，最多 240 字"></textarea></label>
        <button disabled class="primary full send-call">发送呼叫</button></form>`
      const form=$('.compose'),query=$('.search')
      query.oninput=()=>{target=null;filterPeople(query.value)}
      $('.results').onclick=e=>{const b=e.target.closest('[data-index]');if(b)choose(people[Number(b.dataset.index)])}
      form.onsubmit=async e=>{
        e.preventDefault()
        if(busy||!target)return
        const chosen=target
        busy=true;$('.send-call').disabled=true
        try{
          await request('call',{targetUserId:chosen.id,action:form.elements.action.value,mode:form.elements.mode.value,content:form.querySelector('textarea').value.trim()})
          if(signal.aborted)return
          if(t===seq)open('history')
          tip('已发送给'+chosen.name+'，等待对方确认')
        }catch{if(!signal.aborted)tip('呼叫未确认，请检查权限、内容或查看呼叫记录')}
        finally{busy=false;if(view==='call'&&!signal.aborted)$('.send-call').disabled=!target}
      }
      try{
        const data=await request('people')
        if(signal.aborted||seq!==t)return
        people=data.filter(p=>p.id&&p.name&&p.id!==o.userId)
        filterPeople(query.value)
        if(!people.length)$('.results').textContent='暂无可以呼叫的员工'
      }catch{if(!signal.aborted&&t===seq)$('.results').innerHTML=button('call','无法获取通讯录，点击重试','plain')}
    }
    function voiceInput(){
      if(view!=='call'||recognition||!people.length)return
      const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition
      if(!Recognition)return tip('此浏览器不支持语音识别，请输入姓名或工号')
      try{
        const r=recognition=new Recognition()
        const b=$('.listen')
        r.lang='zh-CN';r.interimResults=false;r.maxAlternatives=1
        r.onresult=e=>{
          if(r!==recognition||view!=='call'||signal.aborted||current)return
          const parsed=parseVoice(e.results?.[0]?.[0]?.transcript||'',people)
          if(parsed.target)choose(parsed.target)
          else{target=null;$('.search').value='';filterPeople('');tip('请从列表确认一名员工')}
          const form=$('.compose')
          form.elements.action.value=parsed.action
          form.elements.mode.value=parsed.mode
          form.querySelector('textarea').value=parsed.content
          if(parsed.target&&o.autoSendVoice===true)form.requestSubmit()
        }
        r.onerror=()=>{if(recognition===r)tip('没有听清，请检查麦克风权限或手动填写')}
        r.onend=()=>{if(recognition===r){recognition=null;b.disabled=false;b.textContent='语音呼叫'}}
        r.start();b.disabled=true;b.textContent='正在听…'
      }catch{recognition=null;tip('语音识别暂不可用')}
    }
    async function renderHistory(){
      const t=seq
      body.innerHTML='<p>正在读取记录…</p>'
      try{
        const result=await request('list')
        if(signal.aborted||seq!==t)return
        history=result.slice(0,100)
        body.innerHTML=button('history',icon('rotate')+'刷新记录','plain')+(history.map((x,i)=>`<article class="entry"><header>${escape(x.callerName)} → ${escape(x.targetName)}<small>${x.readAt?'已收到':'待确认'}</small></header>
          <p>${escape([x.action,x.content].filter(Boolean).join(' · '))}</p>
          <small>${x.mode==='voice'?'语音播报':'强提醒'} · ${escape(x.createdAt)}${x.readAt?' · 确认于 '+escape(x.readAt):''}</small>
          ${x.mode==='voice'?button('play'+i,'播放语音','plain'):''}
          ${!x.readAt&&x.targetUserId===o.userId?button('show'+i,'查看呼叫','plain'):''}</article>`).join('')||'<p>暂时没有呼叫记录。</p>')
      }catch{if(!signal.aborted&&t===seq)body.innerHTML=button('history','呼叫记录加载失败，点击重试','plain')}
    }
    function speak(text){
      if(!visible||signal.aborted)return
      if(typeof o.speak==='function'){Promise.resolve().then(()=>o.speak(text,{signal})).catch(()=>tip('未能朗读，请查看文字'));return}
      if(!window.speechSynthesis||!window.SpeechSynthesisUtterance)return tip('当前设备不支持朗读，请查看文字')
      try{
        stopSpeech()
        const u=new SpeechSynthesisUtterance(text)
        speech=u;u.lang='zh-CN';u.rate=.98
        u.onend=()=>{if(speech===u)speech=null}
        u.onerror=()=>{if(speech===u){speech=null;tip('未能朗读，请点击播放或查看文字')}}
        speechSynthesis.speak(u)
      }catch{tip('未能朗读，请查看文字')}
    }
    function stopSpeech(){if(speech){speech=null;window.speechSynthesis?.cancel()}}
    const readCall=x=>speak([x.callerName+'呼叫你',x.action,x.content].filter(Boolean).join('，'))
    function desktop(text){
      if(!o.desktopNotifications||document.hasFocus()||window.Notification?.permission!=='granted')return
      try{
        notifyHandle?.close()
        notifyHandle=new Notification(o.name,{body:text,tag:'xwk-'+o.id})
        notifyHandle.onclick=()=>window.focus()
      }catch{}
    }
    function notify(text,{read=false}={}){
      if(!visible||signal.aborted)return
      tip(String(text));desktop('有新的工作提醒，请打开查看')
      if(read&&autoRead)speak(String(text))
    }
    function setSummary(value,announce=ready){
      if(signal.aborted||!value)return
      const before=summary
      summary=totals(value);ready=true;tick()
      if(view==='home'&&!$('.stats'))renderHome()
      if(announce&&(summary.tasks>before.tasks||summary.messages>before.messages))notify('小悟空提醒你，'+brief(),{read:o.readSummary===true&&!current})
    }
    let summaryBusy=false
    async function loadSummary(){
      if(!visible||signal.aborted||!o.getSummary||summaryBusy)return
      summaryBusy=true
      try{const v=await o.getSummary({signal});if(!signal.aborted&&visible)setSummary(v)}
      catch(e){if([401,403].includes(e?.status))destroy();else if(!ready&&visible&&!signal.aborted)tip('暂未取得工作提醒，稍后自动重试')}
      finally{summaryBusy=false}
    }
    function dismiss(){
      current=null;incoming.hidden=true;incoming.replaceChildren()
      panel.hidden=!view;orb.hidden=!!view;stopSpeech();notifyHandle?.close()
    }
    function receive(x){
      if(signal.aborted||!visible||!x||x.targetUserId!==o.userId||x.readAt||x.id===current?.id)return
      const voice=x.mode==='voice'
      stopVoiceInput();current=x;panel.hidden=true;orb.hidden=true;incoming.hidden=false;incoming.classList.toggle('voice',voice)
      incoming.innerHTML=`<div class="bar">${img}<div><strong>${escape(x.callerName)} 呼叫你</strong><small>${escape(x.createdAt)} · ${unconfirmed} 条待确认</small></div></div>
        <article><small>${voice?'语音留言':'强提醒'}</small><h3>${escape(x.action)}</h3><p>${escape(x.content)}</p></article>
        ${voice?`<div class="row">${button('play',icon('speaker')+'播放语音','plain')}<label><input type="checkbox" ${autoRead?'checked':''}> 以后自动朗读</label></div>`:''}
        <div class="row">${button('later','稍后提醒','plain')}${button('ack','我已收到','primary')}</div>`
      loadImages(incoming)
      if(typeof o.onAttention==='function')o.onAttention('call')
      if(voice){
        incoming.querySelector('input').onchange=e=>{autoRead=e.target.checked;try{localStorage.setItem(prefKey,autoRead?'1':'0')}catch{}if(!autoRead)stopSpeech()}
        if(autoRead){
          let play=true
          if(o.dedupeAudio!==false)try{
            const key=prefKey+':lastVoice'
            if(localStorage.getItem(key)===String(x.id))play=false
            else localStorage.setItem(key,String(x.id))
          }catch{}
          if(play)readCall(x)
        }
      }
      desktop('有一条待确认的员工呼叫')
    }
    async function ack(){
      if(!current||busy)return
      const x=current,b=incoming.querySelector('.primary')
      busy=true;b.disabled=true
      try{
        await request('read',{id:x.id})
        if(signal.aborted||current!==x)return
        pollEpoch++;dismiss();unconfirmed=Math.max(0,unconfirmed-1);tick();tip('已确认收到')
        if(view==='history')open('history')
        busy=false;poll()
      }catch{if(!signal.aborted)tip('确认失败，请重试')}
      finally{b.disabled=false;busy=false}
    }
    let pollWarning=false,pollEpoch=0
    async function poll(){
      if(!caller||signal.aborted||!visible||checking||busy)return
      checking=true
      const epoch=pollEpoch
      try{
        const data=await request('pending')
        if(signal.aborted||!visible||busy||epoch!==pollEpoch)return
        pollWarning=false
        unconfirmed=n(data.count);tick()
        if(!data.next){if(current)dismiss();return}
        if(current&&current.id!==data.next.id)dismiss()
        if(Date.now()>=snooze)receive(data.next)
      }catch(e){
        if(!signal.aborted&&visible&&epoch===pollEpoch){
          if(!pollWarning)tip('呼叫暂时离线，请检查登录状态')
          pollWarning=true
        }
      }finally{checking=false}
    }
    function refresh(){if(visible&&!signal.aborted){tick();return Promise.all([poll(),loadSummary()])}}
    function hide(){pollEpoch++;visible=false;box.hidden=true;clearTimeout(press);clearTimeout(tipTimer);$('.toast').hidden=true;close();dismiss()}
    function show(){if(!signal.aborted){box.hidden=false;visible=true;refresh()}}
    function destroy(){
      if(signal.aborted)return
      hide();controller.abort();timers.forEach(clearInterval);clearTimeout(press);clearTimeout(tipTimer)
      log.length=0;people=[];history=[];body.replaceChildren();host.remove();active.delete(o.id)
    }
    function act(k){
      if(k==='toggle')return open()
      if(k==='close'){close();orb.focus({preventScroll:true});return}
      if(tabs.some(([key])=>key===k))return open(k)
      if(k==='next'){quoteIndex=(quoteIndex+1)%quotes.length;$('.q0 p').textContent=quotes[quoteIndex]}
      if(k==='voice')voiceInput()
      if(k==='ack')ack()
      if(k==='later'){snooze=Date.now()+60000;dismiss();tip('1 分钟后再提醒')}
      if(k==='play'&&current)readCall(current)
      if(/^play\d+$/.test(k))readCall(history[+k.slice(4)])
      if(/^show\d+$/.test(k))receive(history[+k.slice(4)])
      if(['tasks','messages','feedback'].includes(k)&&homeLink){close();o.onNavigate(k)}
    }
    listen(box,'click',e=>{
      const k=e.target.closest('button')?.dataset.action
      if(held&&k==='toggle'&&e.detail){held=false;return}
      if(k)act(k)
    })
    listen(box,'keydown',e=>{
      if(e.key==='Escape'&&!current){e.preventDefault();close();orb.focus()}
      if(caller&&e.target===orb&&e.shiftKey&&e.key==='Enter'){e.preventDefault();open('call')}
    })
    if(caller){
      const release=()=>{clearTimeout(press);orb.classList.remove('holding')}
      listen(orb,'pointerdown',e=>{
        if(!e.isPrimary||e.button!==0)return
        held=false;release();orb.classList.add('holding')
        press=setTimeout(()=>{release();held=true;open('call')},650)
      })
      for(const event of ['pointerup','pointercancel','pointerleave','lostpointercapture'])listen(orb,event,release)
    }
    listen(window,'focus',refresh)
    listen(document,'visibilitychange',()=>{if(!document.hidden)refresh()})
    active.set(o.id,api)
    document.body.append(host)
    box.hidden=!visible
    timers.push(setInterval(()=>{if(visible)tick()},15000))
    if(caller)timers.push(setInterval(poll,Math.max(3000,n(o.pollMs)||5000)))
    if(o.getSummary)timers.push(setInterval(loadSummary,Math.max(10000,n(o.summaryMs)||15000)))
    refresh()
    return api
  }
  const lib=Object.freeze({mount,parseVoice,totals,localReply,contentCount,dailyAt,weeklyAt,floatingAt,loveAt,version:'1.0.0'})
  if(!script&&typeof module==='object'&&module.exports)module.exports=lib
  else{
    root.XiaoWukong=lib
    if(script?.hasAttribute('data-auto')){
      const start=()=>mount({name:script.dataset.name||'小悟空',color:script.dataset.color})
      if(document.body)start()
      else document.addEventListener('DOMContentLoaded',start,{once:true})
    }
  }
})(globalThis)
