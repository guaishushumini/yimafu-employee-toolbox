const {page,api,login,tip,clear}=require('../../api')
page({
  async refresh(){const home=await api('home');this.setData({home,role:{admin:'管理员',agent:'代理商',hr:'人事专员',employee:'员工'}[home.user.role]})},
  async changeUser(e){
    clear()
    try{await login('',e.currentTarget.dataset.id);wx.reLaunch({url:'/pages/home/index'})}catch(err){tip(err)}
  },
  switchEnv(){
    wx.setStorageSync('env',this.data.local?'live':'demo')
    tip('已切换，请重新编译小程序')
  },
  clear(){clear();wx.reLaunch({url:'/pages/home/index'})}
})
