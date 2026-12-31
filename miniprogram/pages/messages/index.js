const {page,api,tip}=require('../../api')
const {initialReminder,loadReminder,requestReminder}=require('../../subscribe')
page({
  data:{rows:[],visibleRows:[],messageFilter:'unread',unread:0,...initialReminder},
  async refresh(){
    await Promise.all([loadReminder(this),this.loadMessages()])
  },
  async loadMessages(){
    const rows=await api('feedback/messages')
    const unread=rows.filter(x=>!x.readAt).length
    this.setData({rows,visibleRows:this.data.messageFilter==='unread'?rows.filter(x=>!x.readAt):rows,unread})
  },
  async enableNotify(){return requestReminder(this)},
  async markAllRead(){
    if(this.data.marking)return
    this.setData({marking:true})
    try{
      await api('feedback/readAll',{scope:'all'})
      await this.loadMessages()
      tip('消息已全部标为已读')
    }catch(e){tip(e)}finally{this.setData({marking:false})}
  },
  filterMessages(e){const messageFilter=e.currentTarget.dataset.value;this.setData({messageFilter,visibleRows:messageFilter==='unread'?this.data.rows.filter(x=>!x.readAt):this.data.rows})},
  async open(e){const m=this.data.visibleRows[Number(e.currentTarget.dataset.i)];if(!m)return;await api('feedback/read',{id:m.id});if(m.dutyId)wx.navigateTo({url:'/modules/duty/detail/index?id='+m.dutyId});else if(m.appealId)wx.navigateTo({url:'/modules/appeals/index/index'});else if(m.feedbackId)wx.navigateTo({url:'/modules/feedback/index/index?id='+m.feedbackId});this.retry()}
})
