const {api,tip,sessionGuard,bindWechat}=require('./api')
const accepted=value=>['accept','acceptWithAlert','acceptWithAudio'].includes(value)
const idsFor=rows=>[...new Set(rows.map(x=>x.id))].slice(0,3)
const initialReminder={official:null,notifyReady:false,notifyIds:[],notifyBusy:false,notifyRepeat:false,notifyHint:'正在读取订阅状态…',notifyMessage:''}

async function loadReminder(page){
  const current=sessionGuard(),load=(page.reminderLoad||0)+1
  page.reminderLoad=load
  let next
  try{
    const status=await api('wechat/status')
    const config=status.notifications||status
    const rows=(Array.isArray(config.templates)?config.templates:[]).filter(x=>x&&x.id)
    const pending=rows.filter(x=>!accepted(x.status)||!config.bound)
    const enabled=!!config.enabled&&rows.length>0
    const repeat=enabled&&rows.every(x=>accepted(x.recorded||x.status))
    next={
      official:config.official||null,
      notifyReady:enabled&&pending.length>0,notifyRepeat:repeat,
      notifyIds:enabled?idsFor(pending.length?pending:rows):[],
      notifyHint:!enabled?'服务端暂未配置订阅模板，请联系管理员。':
        repeat?'你曾允许订阅。需要继续接收微信服务通知时，可再次订阅。':
        '订阅后可在微信接收新反馈、评论和处理结果等提醒。'
    }
  }catch{
    next={official:null,notifyReady:false,notifyRepeat:false,notifyIds:[],notifyHint:'订阅状态加载失败，请点击下方按钮重试。'}
  }
  if(current()&&page.reminderLoad===load)page.setData(next)
}

async function requestReminder(page){
  if(page.data.notifyBusy)return
  const ids=page.data.notifyIds
  if(!ids.length)return loadReminder(page)
  if(typeof wx.requestSubscribeMessage!=='function')return tip('请在手机微信中订阅')
  const current=sessionGuard()
  page.setData({notifyBusy:true,notifyMessage:''})
  let result
  try{
    // Call WeChat directly in the tap handler, before any network round trip.
    result=await new Promise((resolve,reject)=>wx.requestSubscribeMessage({tmplIds:ids,success:resolve,fail:reject}))
    if(!current())return
    const allowed=ids.filter(id=>accepted(result[id]))
    if(allowed.length)await bindWechat()
    for(const id of ids){
      if(!current())return
      if(accepted(result[id])||['reject','filter','ban'].includes(result[id])){
        await api('wechat/subscribe',{templateId:id,status:result[id]})
      }
    }
    if(!current())return
    const message=allowed.length===ids.length?'本次微信订阅已成功':
      allowed.length?'部分提醒订阅成功，请检查微信设置':
      ids.some(id=>['ban','filter'].includes(result[id]))?'订阅模板不可用，请联系管理员':'未获得授权，请检查微信设置后重试'
    page.setData({notifyMessage:message})
    tip(message)
    await loadReminder(page)
  }catch(e){
    if(!current())return
    const code=Number(e?.errCode)
    const message=result?'订阅结果未能同步，请重新订阅':
      code===20004?'微信通知已关闭，请在微信设置中开启':
      code===20001?'订阅模板不可用，请联系管理员':'微信订阅未完成，请在手机微信中重试'
    page.setData({notifyMessage:message})
    tip(message)
  }finally{
    if(current())page.setData({notifyBusy:false})
  }
}
module.exports={initialReminder,loadReminder,requestReminder}
