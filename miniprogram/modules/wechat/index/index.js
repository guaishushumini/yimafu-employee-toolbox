const {page,api,tip}=require('../../../api')
page({
  data:{status:null,busy:false},
  async refresh(){this.setData({status:await api('wechat/status')})},
  async openFeedback(){wx.navigateTo({url:'/modules/feedback/index/index'})},
  async refreshStatus(){if(this.data.busy)return;this.setData({busy:true});try{await this.refresh();tip('已读取最新设计')}catch(e){tip(e)}finally{this.setData({busy:false})}}
})
