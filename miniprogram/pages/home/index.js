const {page,api,tip,login}=require('../../api')
page({
  data:{home:null,tasks:[],count:0,busy:false},
  async refresh(){
    const home=await api('home')
    const tasks=home.tasks.filter(t=>!t.closed)
    this.setData({home,tasks:tasks.slice(0,3),count:tasks.length})
  },
  open(e){
    const m=this.data.home.catalog.find(x=>x.id===e.currentTarget.dataset.id)
    const url=m.native?m.route:'/pages/module/index?id='+m.id
    wx.navigateTo({url,fail:()=>tip('请更新小程序后再试')})
  },
  async bind(e){
    if(this.data.busy)return
    this.setData({busy:true})
    try{
      await login(e.detail.value.token.trim())
      await this.retry()
    }catch(err){tip(err)}finally{this.setData({busy:false})}
  }
})
