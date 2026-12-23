const {api,page,tip}=require('../../../api')
page({
 data:{item:null,feedback:'',busy:false},
 async refresh(){
   if(!this.query.id){wx.setNavigationBarTitle({title:'自查指引'});return}
   const tasks=await api('hr/mine')
   const item=tasks.find(x=>x.id===this.query.id)
   this.setData({item:item||null})
   if(!item)throw Error('任务不存在或已清理')
 },
 input(e){this.setData({feedback:e.detail.value})},
 copy(){wx.setClipboardData({data:'https://www.pbccrc.org.cn/zxfw/gr/cx/20241029/6bb3ada5b92641779ee33e06c30f1e4c.html'})},
 respond(e){
   const state=e.currentTarget.dataset.state,t=this.data.item
   if(this.data.busy||!t)return
   if(state==='异议处理中'&&!this.data.feedback.trim())return tip('请填写异议说明')
   wx.showModal({
     title:state==='异议处理中'?'提交异议':state,
     content:state==='本人已办理'?'确认已在本人设备上完成自查，向经办人出示约定事项？':state==='已撤回'?'撤回后本次任务将停止办理。':'人事经办人可看到你的说明。',
     success:async res=>{
       if(!res.confirm)return
       this.setData({busy:true})
       try{
         const item=await api('hr/respond',{id:t.id,version:t.version,state,agree:true,feedback:this.data.feedback})
         this.setData({item,feedback:''});tip('已反馈给人事')
       }catch(err){tip(err)}finally{this.setData({busy:false})}
     }
   })
 }
})
