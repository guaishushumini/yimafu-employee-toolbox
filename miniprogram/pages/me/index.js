const {page,api,login,tip,logout}=require('../../api')
page({
  async refresh(){const home=await api('home');this.setData({home:{user:{name:home.user.name,role:home.user.role,id:home.user.id,no:home.user.no,agencyName:home.user.agencyName},demo:home.demo,demoUsers:home.demoUsers},tasks:home.tasks||[],role:{admin:'最高管理员',manager:'管理员',agent:'代理商',merchant:'商户',hr:'人事专员',employee:'员工'}[home.user.role]})},
  openTask(e){wx.navigateTo({url:'/modules/hr/task/index?id='+e.currentTarget.dataset.id})},
  // IDE-BEGIN
  async changeUser(e){
    if(!this.data.local)return
    await logout()
    try{await login('',e.currentTarget.dataset.id);wx.reLaunch({url:'/pages/home/index'})}catch(err){tip(err)}
  },
  switchEnv(){
    if(!this.data.isIDE)return
    wx.setStorageSync('env',this.data.local?'live':'demo')
    tip('已切换，请重新编译小程序')
  }
  // IDE-END
})
