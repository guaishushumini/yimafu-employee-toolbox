'use strict'
;(()=>{
  const $=q=>document.querySelector(q)
  const form=$('#settings')
  const users=[{id:'a',no:'A01',name:'小禾',role:'employee'},{id:'b',no:'B02',name:'小林',role:'manager'}]
  const state={},counts={a:{tasks:2,messages:1},b:{tasks:1,messages:0}}
  let me,peer,widget,options={}
  const request=(user,op,data={})=>window.demoWukongCalls(state,user,op,data,{users})
  const status=msg=>{$('#status').textContent=msg}
  function counters(){
    const {tasks,messages}=counts[me.id]
    $('#counters').textContent=`${me.name}有 ${tasks} 项待办，${messages} 条未读消息。`
  }
  function navigate(key){
    const dialog=$('#detail')
    const data=counts[me.id]
    dialog.querySelector('h2').textContent={tasks:'今日待办',messages:'未读消息',feedback:'发布反馈'}[key]
    dialog.querySelector('p').textContent={tasks:data.tasks?'请核对本周的排班表。':'今天的任务都完成了。',messages:data.messages?'团队例会安排已更新。':'暂时没有新消息。',feedback:'这里可以打开你自己网站的反馈表单。演示期间不会提交数据。'}[key]
    dialog.showModal()
  }
  function setup(){
    me=users.find(u=>u.id===$('#who').value)
    peer=users.find(u=>u!==me)
    const user=me
    widget=window.XiaoWukong.mount({
      autoRead:false,...options,siteId:'offline-demo',userId:user.id,userName:user.name,
      request:(op,data)=>request(user,op,data),summary:counts[user.id],onNavigate:navigate,feedback:true
    })
    $('#talk').hidden=options.chat===false
    counters()
    const json=JSON.stringify(options,null,2).replace(/</g,'\\u003c')
    $('#snippet').textContent=Object.keys(options).length
      ?`<script src="/xiaowukong.js"></script>\n<script>\n  const assistant = XiaoWukong.mount(${json});\n</script>`
      :'<script defer src="/xiaowukong.js" data-auto></script>'
  }
  function page(key){
    for(const tab of document.querySelectorAll('.tab'))tab.hidden=tab.id!==key
    for(const button of document.querySelectorAll('nav button')){
      if(button.dataset.page===key)button.setAttribute('aria-current','page')
      else button.removeAttribute('aria-current')
    }
    widget.close()
    status('')
  }
  for(const b of document.querySelectorAll('nav button'))b.onclick=()=>page(b.dataset.page)
  for(const k of ['home','talk','history','call'])$('#'+k).onclick=()=>widget.open(k)
  $('#who').onchange=()=>{setup();status('已切换到'+me.name+'，你可以查看这个角色的呼叫记录。')}
  $('#new').onclick=()=>{
    const data=counts[me.id]
    data.messages++
    widget.setSummary(data)
    counters()
  }
  $('#clear').onclick=()=>{
    const data=counts[me.id]
    data.messages=0
    widget.setSummary(data)
    counters();widget.notify('消息已读，待办和呼叫仍保留')
  }
  for(const mode of ['strong','voice'])$('#'+mode).onclick=async()=>{
    try{
      request(peer,'call',{targetUserId:me.id,action:'请回个电话',mode,content:'方便时一起确认一下明天的排班。'})
      await widget.refresh()
      status('已模拟'+peer.name+'的呼叫。多条来电会按顺序显示。')
    }catch(e){status(e.message)}
  }
  function apply(){
    options=Object.fromEntries(new FormData(form))
    for(const key of ['bubble','chat','autoRead'])options[key]=form.elements[key].checked
    for(const k of ['quotes','care','boost','floating'])if(!options[k].trim())delete options[k]
    options.refreshHour=Number(options.refreshHour)
    options.name=options.name.trim()||'小悟空'
    setup()
  }
  form.onsubmit=e=>{e.preventDefault();apply();widget.open();status('已应用，选择「网站接入」可查看当前配置。')}
  form.onreset=()=>{options={};setup();status('已恢复默认设置。')}
  $('#export').onclick=()=>{
    if(!form.reportValidity())return
    apply();page('install');$('#install').scrollIntoView({block:'start'})
  }
  $('#copy').onclick=async()=>{
    const snippet=$('#snippet')
    try{
      await navigator.clipboard.writeText(snippet.textContent)
      $('#copy').textContent='已复制'
    }catch{
      const range=document.createRange()
      range.selectNodeContents(snippet)
      const selection=getSelection()
      selection.removeAllRanges();selection.addRange(range)
      $('#copy').textContent='已选中，请手动复制'
    }
    setTimeout(()=>{$('#copy').textContent='复制代码'},2500)
  }
  setup()
})()
