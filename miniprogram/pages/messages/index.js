const {page,api,tip}=require('../../api')
const accepted=status=>['accept','acceptWithAudio','acceptWithAlert'].includes(status)
page({
  data:{rows:[],visibleRows:[],messageFilter:'unread',unread:0,notifyReady:false,notifyBound:false,notifyConfigured:false,templates:[],notifyMessage:''},
  async refresh(){
    const rows=await api('feedback/messages')
    let notify={enabled:false,bound:false,templates:[]}
    try{const status=await api('wechat/status');notify=status.notifications||status}catch(e){}
    const templates=Array.isArray(notify.templates)?notify.templates:[]
    const unread=rows.filter(x=>!x.readAt).length
    this.setData({rows,visibleRows:this.data.messageFilter==='unread'?rows.filter(x=>!x.readAt):rows,unread,notifyReady:!!notify.enabled&&templates.some(x=>!accepted(x.status)),notifyBound:!!notify.bound&&templates.some(x=>accepted(x.status)),notifyConfigured:!!notify.enabled,templates})
  },
  filterMessages(e){const messageFilter=e.currentTarget.dataset.value;this.setData({messageFilter,visibleRows:messageFilter==='unread'?this.data.rows.filter(x=>!x.readAt):this.data.rows})},
  async enableNotify(){
    // One public template can back several logical reminder types. WeChat
    // rejects duplicate template IDs in a single request, so ask once per ID.
    const ids=[...new Set(this.data.templates.filter(x=>x.id&&!accepted(x.status)).slice(0,3).map(x=>x.id))]
    if(!ids.length){tip('请先在后台配置提醒模板');return}
    if(typeof wx.requestSubscribeMessage!=='function'){tip('请在微信真机中开启提醒');return}
    try{
      const result=await new Promise((resolve,reject)=>wx.requestSubscribeMessage({tmplIds:ids,success:resolve,fail:reject}))
      await Promise.all(ids.map(id=>api('wechat/subscribe',{templateId:id,status:result[id]||'reject'})))
      this.setData({notifyMessage:'已更新微信提醒授权'})
      await this.retry()
    }catch(e){tip(e.message||'微信提醒授权未完成')}
  },
  async open(e){const m=this.data.visibleRows[Number(e.currentTarget.dataset.i)];if(!m)return;await api('feedback/read',{id:m.id});if(m.dutyId)wx.navigateTo({url:'/modules/duty/detail/index?id='+m.dutyId});else if(m.feedbackId)wx.navigateTo({url:'/modules/feedback/index/index?id='+m.feedbackId});this.retry()}
})
