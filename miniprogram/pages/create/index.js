const {page,api,tip}=require('../../api')
const {apps,open}=require('../../apps')
page({
  data:{modules:[],edit:null,busy:false,catalog:[],matches:[],canCreate:false,keyword:''},
  open,
  search(e){
    const keyword=e?e.detail.value:this.data.keyword
    const q=keyword.trim().toLowerCase()
    this.setData({keyword,matches:this.data.catalog.filter(m=>(m.name+' '+m.summary).toLowerCase().includes(q))})
  },
  async refresh(){
    const home=await api('home')
    const canCreate=!!home.grants.modules
    this.setData({catalog:apps(home),canCreate,edit:canCreate?this.data.edit:null,
      modules:canCreate?home.modules.filter(m=>m.ownerId===home.user.id):[]})
    this.search()
  },
  editor(e){
    if(!this.data.canCreate)return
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
