const {page,api,tip}=require('../../../api')
const statuses=['全部','待处理','已处理','需要向支付宝申诉']
page({
  data:{rows:[],statuses,filter:'全部',manager:false,form:false,machineNo:'',issue:'',edit:null,response:'',editStatus:'待处理',image:'',busy:false},
  async refresh(){
    wx.setNavigationBarTitle({title:'账单申诉'})
    const home=await api('home'),manager=!!home.appealManager||['admin','manager','hr'].includes(home.user.role)
    const rows=await api('appeals/list',{status:this.data.filter==='全部'?'':this.data.filter})
    this.setData({rows,manager})
  },
  input(e){this.setData({[e.currentTarget.dataset.k]:e.detail.value})},
  filter(e){this.setData({filter:e.currentTarget.dataset.v},()=>this.refresh())},
  showForm(){this.setData({form:true})},
  hideForm(){this.setData({form:false,machineNo:'',issue:''})},
  async submit(){
    if(this.data.busy)return
    const d=this.data
    if(!d.machineNo.trim()||!d.issue.trim())return tip('请填写机器号和申诉问题')
    this.setData({busy:true})
    try{await api('appeals/create',{machineNo:d.machineNo,issue:d.issue});this.hideForm();await this.refresh();tip('账单申诉已提交，负责人会收到提醒')}catch(e){tip(e)}finally{this.setData({busy:false})}
  },
  edit(e){
    const row=this.data.rows[Number(e.currentTarget.dataset.i)]
    if(row)this.setData({edit:row,response:row.response||'',editStatus:row.status,image:''})
  },
  closeEdit(){this.setData({edit:null,response:'',image:'',editStatus:'待处理'})},
  status(e){this.setData({editStatus:e.currentTarget.dataset.v})},
  chooseImage(){
    const done=res=>{
      const path=res.tempFilePaths?.[0]||res.tempFiles?.[0]?.tempFilePath
      if(!path)return
      wx.getFileSystemManager().readFile({filePath:path,encoding:'base64',success:r=>{const name=res.tempFiles?.[0]?.name||path;const ext=name.split('.').pop().toLowerCase();const mime=ext==='png'?'image/png':ext==='webp'?'image/webp':'image/jpeg';this.setData({image:'data:'+mime+';base64,'+r.data})},fail:()=>tip('图片读取失败')})
    }
    if(typeof wx.chooseMedia==='function')wx.chooseMedia({count:1,mediaType:['image'],sourceType:['album','camera'],success:done})
    else wx.chooseImage({count:1,sourceType:['album','camera'],success:done})
  },
  async save(){
    if(this.data.busy||!this.data.edit)return
    if(!this.data.response.trim()&&!this.data.image)return tip('请填写处理原因或上传处理图片')
    this.setData({busy:true})
    try{await api('appeals/update',{id:this.data.edit.id,status:this.data.editStatus,response:this.data.response,responseImage:this.data.image});this.closeEdit();await this.refresh();tip('处理结果已保存，对应业务员会收到提醒')}catch(e){tip(e)}finally{this.setData({busy:false})}
  }
})
