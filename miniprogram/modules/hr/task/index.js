const {api,page,tip}=require('../../../api')
page({
 data:{item:null,feedback:'',busy:false,channels:[{name:'司法执行',url:'https://zxgk.court.gov.cn/gkw/html/zhzxgk/index.html'},{name:'裁判文书',url:'https://wenshu.court.gov.cn/'},{name:'法院公告',url:'https://rmfygg.court.gov.cn/'},{name:'公共信用',url:'https://www.creditchina.gov.cn/'},{name:'个人征信',url:'https://www.pbccrc.org.cn/'}]},
 async refresh(){
   if(!this.query.id){wx.setNavigationBarTitle({title:'自查指引'});return}
   const tasks=await api('hr/mine')
   const item=tasks.find(x=>x.id===this.query.id)
   const channel=item?.channel||'个人征信',channelInfo=this.data.channels.find(x=>x.name===channel)||this.data.channels[4]
   this.setData({item:item||null,channelInfo,hasRequiredAttachment:!!item?.attachments?.some(x=>x.channel===channel&&x.attached)})
   if(!item)throw Error('任务不存在或已清理')
 },
 input(e){this.setData({feedback:e.detail.value})},
 copy(){wx.setClipboardData({data:'https://www.pbccrc.org.cn/zxfw/gr/cx/20241029/6bb3ada5b92641779ee33e06c30f1e4c.html'})},
 openChannel(e){wx.setClipboardData({data:e.currentTarget.dataset.url});tip('查询网址已复制，请在浏览器打开')},
 upload(e){
  const channel=e.currentTarget.dataset.channel,t=this.data.item
  if(!t||this.data.busy)return
  wx.chooseMessageFile({count:1,type:'file',extension:['pdf','png','jpg','jpeg'],success:res=>{
   const file=res.tempFiles[0];if(file.size>2*1024*1024)return tip('文件请控制在 2 MB 内')
   this.setData({busy:true});wx.getFileSystemManager().readFile({filePath:file.path,encoding:'base64',success:async r=>{try{const ext=(file.name||'pdf').split('.').pop().toLowerCase(),mime=ext==='pdf'?'application/pdf':ext==='png'?'image/png':'image/jpeg';const item=await api('hr/taskAttachment',{id:t.id,channel,file:'data:'+mime+';base64,'+r.data});this.setData({item,hasRequiredAttachment:true});tip('材料已上传并回传员工档案')}catch(err){tip(err)}finally{this.setData({busy:false})}},fail:()=>{this.setData({busy:false});tip('文件读取失败')}})
  }})
 },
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
