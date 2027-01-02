'use strict'
;(async()=>{
  const report=document.querySelector('output')
  const result=document.querySelector('strong')
  report.textContent=''
  let checks=0,widget
  function check(ok,what){
    if(!ok)throw Error(what)
    checks++
    report.textContent+='✓ '+what+'\n'
  }
  const host=()=>document.querySelector('xiao-wukong')
  const el=q=>host().shadowRoot.querySelector(q)
  const mount=opts=>widget=window.XiaoWukong.mount(opts)
  try{
    const original=mount({userId:'one',userName:'角色甲',quotes:['第一句','第二句']})
    const orb=el('.orb')
    await orb.querySelector('img').decode()
    check(orb.querySelector('img').naturalWidth>0,'相对脚本位置加载透明原图')
    check(orb.offsetWidth===(matchMedia('(max-width:640px)').matches?52:64),'宿主按钮全宽时仍显示紧凑图标')
    orb.click()
    el('[data-action=next]').click()
    check(el('.q0 p').textContent==='第二句','切换每日共鸣')
    check(!el('[data-action=call]'),'访客不展示通讯录')
    widget.open('talk')
    const msg='<b>纯文本</b>'
    el('.talk textarea').value=msg
    el('.talk form').requestSubmit()
    check(!el('.mine b')&&el('.mine').textContent===msg,'聊天不渲染输入的标签')
    widget.setSummary({tasks:4,messages:2})
    widget.close()
    check(el('.orb i').textContent==='6','待办和消息合并显示')
    const oldHost=host()
    let reply
    const wait=new Promise(resolve=>{reply=resolve})
    mount({userId:'two',request:()=>wait})
    check(!oldHost.isConnected&&document.querySelectorAll('xiao-wukong').length===1,'切换账号只保留一个实例')
    original.show()
    check(!original.getState().visible,'旧实例不能恢复')
    mount({userId:'three',userName:'角色丙'})
    reply({count:1,next:{id:'one',callerName:'甲',targetUserId:'two'}})
    await wait
    await Promise.resolve()
    widget.open()
    check(el('.incoming').hidden&&!el('.body').textContent.includes('角色甲')&&el('.body').textContent.includes('角色丙'),'上个账号的异步回包不会覆盖新账号')
    widget.hide()
    check(el('.orb').getClientRects().length===0,'隐藏组件')
    widget.show()
    check(el('.orb').getClientRects().length===1,'恢复组件')
    let spoken='',attention='',queue=null
    mount({userId:'voice-test',autoRead:true,dedupeAudio:false,
      request:async()=>({next:queue,count:queue?1:0}),
      onAttention:k=>{attention=k},speak:text=>{spoken=text}})
    await widget.refresh()
    queue={id:'demo1',mode:'voice',targetUserId:'voice-test',callerName:'角色乙',action:'请回个电话',content:'确认排班'}
    await widget.refresh()
    check(!el('.incoming').hidden&&attention==='call'&&spoken.includes('确认排班'),'朗读与来电回调可交给宿主网站')
    el('[data-action=later]').click()
    await widget.refresh()
    check(el('.incoming').hidden&&widget.getState().unconfirmed===1,'稍后提醒不会误标为已读')
    let revoke=false
    mount({userId:'four',request:async()=>{if(revoke)throw Object.assign(Error(),{status:403});return {next:null,count:0}}})
    await widget.refresh()
    revoke=true
    await widget.refresh()
    check(!host(),'权限撤销时清除会话和组件')
    mount({})
    widget.destroy()
    check(!host(),'主动退出不留界面')
    result.textContent=checks+' 项全部通过'
  }catch(e){
    result.textContent='未通过 · '+e.message
    result.style.color='#bc3828'
  }finally{widget?.destroy()}
})()
