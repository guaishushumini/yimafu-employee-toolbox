const {page,api,tip}=require('../../api')
page({
  data:{modules:[],edit:null,busy:false},
  async refresh(){
    const home=await api('home')
    if(!home.grants.modules){this.setData({modules:[],edit:null});throw Error('当前账号未开通图文模块')}
    this.setData({modules:home.modules.filter(m=>m.ownerId===home.user.id)})
  },
  editor(e){
    const m=this.data.modules.find(x=>x.id===e.currentTarget.dataset.id)
    this.setData({edit:m?{id:m.id,rev:m.rev,...m.draft}:{name:'',summary:'',body:''}})
    wx.pageScrollTo({scrollTop:0})
  },
  change(e){this.setData({['edit.'+e.currentTarget.dataset.field]:e.detail.value})},
  cancel(){this.setData({edit:null})},
  async save(e){
    if(this.data.busy)return
    this.setData({busy:true})
    try{
      const submit=e.currentTarget.dataset.kind==='submit'
      await api('save',{...this.data.edit,submit})
      this.cancel()
      await this.retry()
      tip(submit?'已提交管理员审核':'草稿已保存')
    }catch(err){tip(err)}finally{this.setData({busy:false})}
  }
})
