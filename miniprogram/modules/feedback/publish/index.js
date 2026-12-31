const {page,api,tip}=require('../../../api')

page({
  data:{people:[],audience:'all',category:'吐槽',authorMode:'anonymous',targetName:'',targetUserId:'',content:'',busy:false},
  async refresh(){
    wx.setNavigationBarTitle({title:'发布反馈'})
    this.setData({people:await api('feedback/people')})
  },
  choose(e){this.setData({[e.currentTarget.dataset.k]:e.currentTarget.dataset.v})},
  input(e){this.setData({content:e.detail.value})},
  person(e){const p=this.data.people[Number(e.detail.value)];if(p)this.setData({targetUserId:p.id,targetName:p.name})},
  async submit(e){
    if(this.data.busy)return
    const content=String((e?.detail?.value?.content??this.data.content)||'').trim()
    if(!content)return tip('请先填写反馈内容')
    if(this.data.audience==='person'&&!this.data.targetUserId)return tip('请选择指定人')
    this.setData({content,busy:true})
    try{
      await api('feedback/create',{audienceType:this.data.audience,category:this.data.category,authorMode:this.data.authorMode||'anonymous',targetUserId:this.data.targetUserId,content})
      this.setData({content:'',targetUserId:'',targetName:'',audience:'all',category:'吐槽',authorMode:'anonymous'})
      tip('已发布')
      wx.navigateBack({delta:1,fail:()=>wx.redirectTo({url:'/modules/feedback/index/index'})})
    }catch(error){tip(error)}finally{this.setData({busy:false})}
  }
})
