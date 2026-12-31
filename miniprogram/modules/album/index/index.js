const {api,page,tip}=require('../../../api')
const kinds=['年度记忆','关键时刻','团队活动']
const baseAlbums=[
  {id:'2026',year:'2026',filterYear:'2026',title:'年度相册',kind:'年度记忆',summary:'记录这一年一起完成的事',tone:'blue'},
  {id:'2025',year:'2025',filterYear:'2025',title:'年度相册',kind:'年度记忆',summary:'把团队成长留在时间里',tone:'purple'},
  {id:'milestone',year:'关键时刻',filterYear:'all',title:'项目与里程碑',kind:'关键时刻',summary:'重要项目、达成和庆祝瞬间',tone:'orange'},
  {id:'team',year:'团队活动',filterYear:'all',title:'并肩时光',kind:'团队活动',summary:'团建、聚会和一起出发的日子',tone:'teal'}
]
function groups(rows){
  const map=new Map()
  for(const row of rows){if(!map.has(row.year))map.set(row.year,[]);map.get(row.year).push(row)}
  return [...map].map(([year,photos])=>({year,photos}))
}
function compressPath(path){
  if(typeof wx.compressImage!=='function')return Promise.resolve(path)
  return new Promise(resolve=>wx.compressImage({src:path,quality:82,success:r=>resolve(r.tempFilePath||path),fail:()=>resolve(path)}))
}
page({
 data:{tab:'all',viewYear:'all',albums:baseAlbums,allPhotos:[],groups:[],years:[],canManage:false,uploadYear:String(new Date().getFullYear()),kinds,kindIndex:0},
 async refresh(){
   wx.setNavigationBarTitle({title:'王牌军相册'})
   const [home,result]=await Promise.all([api('home'),api('album/list')])
   const albums=baseAlbums.map(x=>({...x,count:result.photos.filter(p=>p.kind===x.kind&&(x.id==='2025'||x.id==='2026'?p.year===x.year:true)).length}))
   this.setData({albums,allPhotos:result.photos,years:result.years,canManage:['admin','manager','hr'].includes(home.user.role)})
   this.filterRows()
 },
 filterRows(){
   const rows=this.data.allPhotos.filter(x=>(this.data.viewYear==='all'||x.year===this.data.viewYear)&&(this.data.tab==='all'||(this.data.tab==='year'&&x.kind==='年度记忆')||(this.data.tab==='moment'&&x.kind==='关键时刻')||(this.data.tab==='activity'&&x.kind==='团队活动')))
   this.setData({groups:groups(rows)})
 },
 choose(e){this.setData({tab:e.currentTarget.dataset.tab},()=>this.filterRows())},
 yearFilter(e){this.setData({viewYear:e.currentTarget.dataset.year||'all'},()=>this.filterRows())},
 yearChange(e){this.setData({uploadYear:e.detail.value})},
 kindChange(e){this.setData({kindIndex:Number(e.detail.value)||0})},
 open(e){
   const item=this.data.allPhotos.find(x=>x.id===e.currentTarget.dataset.id)
   if(item&&wx.previewImage){
     const rows=this.data.allPhotos.filter(x=>(this.data.viewYear==='all'||x.year===this.data.viewYear)&&(this.data.tab==='all'||(this.data.tab==='year'&&x.kind==='年度记忆')||(this.data.tab==='moment'&&x.kind==='关键时刻')||(this.data.tab==='activity'&&x.kind==='团队活动'))&&x.data)
     wx.previewImage({current:item.data,urls:rows.map(x=>x.data)})
   }
   else if(item)tip(item.title)
 },
  upload(){
   if(!this.data.canManage||this.data.busy)return
   const onSelected=res=>{
     const paths=Array.isArray(res.tempFilePaths)?res.tempFilePaths:[]
     const files=(Array.isArray(res.tempFiles)?res.tempFiles:[]).map((file,index)=>({
       path:file.tempFilePath||file.path||paths[index]||'',
       size:Number(file.size)||0,
       name:file.name||''
     }))
     if(!files.length)for(const path of paths)files.push({path,size:0,name:''})
     const valid=files.filter(item=>item.path)
     if(!valid.length)return tip('没有选中照片')
     const oversized=valid.find(item=>item.size>20*1024*1024)
     if(oversized)return tip('单张原图不能超过 20 MB，系统会自动压缩后上传')
     this.setData({busy:true,uploadIndex:0,uploadTotal:valid.length})
     const manager=wx.getFileSystemManager()
     const read=path=>new Promise((resolve,reject)=>manager.readFile({filePath:path,encoding:'base64',success:resolve,fail:reject}))
     const run=async()=>{
       for(let index=0;index<valid.length;index++){
         const item=valid[index],path=item.path
         try{
           const compressed=await compressPath(path),r=await read(compressed)
           if(String(r.data||'').length>5.6*1024*1024)throw Error('压缩后仍超过 4 MB，请换一张更小的照片')
           const name=item.name||path.split('/').pop()||'team-photo',ext=String(compressed).split('.').pop().toLowerCase(),mime=ext==='png'?'image/png':ext==='webp'?'image/webp':'image/jpeg'
           await api('album/upload',{year:this.data.uploadYear,kind:this.data.kinds[this.data.kindIndex],title:name.replace(/\.[^.]+$/,'').slice(0,60)||'团队照片',caption:'',name,file:'data:'+mime+';base64,'+r.data})
           this.setData({uploadIndex:index+1})
         }catch(error){throw Error(`第 ${index+1} 张上传失败：${error.message||'照片读取失败'}`)}
       }
       await this.refresh();tip(`已上传 ${valid.length} 张团队照片`)
     }
     run().catch(error=>tip(error)).finally(()=>this.setData({busy:false,uploadIndex:0,uploadTotal:0}))
   }
   if(typeof wx.chooseMedia==='function'){
     wx.chooseMedia({count:9,mediaType:['image'],sourceType:['album'],success:onSelected})
   }else{
     wx.chooseImage({count:9,sizeType:['original','compressed'],sourceType:['album'],success:onSelected})
   }
  },
 remove(e){
   if(!this.data.canManage||this.data.busy)return
   const id=e.currentTarget.dataset.id
   const run=async()=>{this.setData({busy:true});try{await api('album/delete',{id});await this.refresh();tip('照片已删除')}catch(err){tip(err)}finally{this.setData({busy:false})}}
   if(typeof wx.showModal!=='function')return run()
   wx.showModal({title:'删除团队照片',content:'删除后无法恢复，确认继续吗？',success:r=>{if(r.confirm)run()}})
 }
})
