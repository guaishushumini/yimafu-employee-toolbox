const {page,api,tip}=require('../../api')
page({
  data:{rows:[],unread:0,notifyReady:false,notifyBound:false,notifyConfigured:false,templates:[],notifyMessage:''},
  async refresh(){
    const rows=await api('feedback/messages')
    let notify={enabled:false,bound:false,templates:[]}
    try{notify=await api('wechat/status')}catch(e){}
    this.setData({rows,unread:rows.filter(x=>!x.readAt).length,notifyReady:!!notify.enabled&&notify.templates?.some(x=>x.status!=='accept'),notifyBound:!!notify.bound&&notify.templates?.some(x=>x.status==='accept'),notifyConfigured:!!notify.enabled,templates:notify.templates||[]})
  },
  async enableNotify(){
    const ids=this.data.templates.filter(x=>x.id&&x.status!=='accept').slice(0,3).map(x=>x.id)
    if(!ids.length){tip('请先在后台配置提醒模板');return}
    if(typeof wx.requestSubscribeMessage!=='function'){tip('请在微信真机中开启提醒');return}
    try{
      const result=await new Promise((resolve,reject)=>wx.requestSubscribeMessage({tmplIds:ids,success:resolve,fail:reject}))
      await Promise.all(ids.map(id=>api('wechat/subscribe',{templateId:this.data.templates.find(x=>x.id===id)?.key||id,status:result[id]||'reject'})))
      this.setData({notifyMessage:'已更新微信提醒授权'})
      await this.retry()
    }catch(e){tip(e.message||'微信提醒授权未完成')}
  },
  async open(e){const m=this.data.rows[Number(e.currentTarget.dataset.i)];if(!m)return;await api('feedback/read',{id:m.id});if(m.dutyId)wx.navigateTo({url:'/modules/duty/detail/index?id='+m.dutyId});else if(m.feedbackId)wx.navigateTo({url:'/modules/feedback/index/index?id='+m.feedbackId});this.retry()}
})
