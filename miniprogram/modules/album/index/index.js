const {api,page,tip,sessionGuard}=require('../../../api')
const kinds=['年度记忆','关键时刻','团队活动']
const pageSize=24,MB=1024*1024
const thisYear=()=>String(new Date().getFullYear())
const call=(fn,options)=>new Promise((resolve,reject)=>fn({...options,success:resolve,fail:reject}))

async function pickPhotos(){
  const options={count:9,sourceType:['album'],sizeType:['original','compressed']}
  let result
  if(typeof wx.chooseMedia==='function'){
    try{result=await call(wx.chooseMedia,{...options,mediaType:['image']})}
    catch(e){if(!/not support|not implemented|不支持/i.test(e.errMsg||e.message)||!wx.chooseImage)throw e}
  }
  if(!result)result=await call(wx.chooseImage,options)
  const paths=result.tempFilePaths||[]
  const files=result.tempFiles?.length?result.tempFiles:paths.map(path=>({path}))
  const batch=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)
  return files.map((file,i)=>({...file,path:file.tempFilePath||file.path||paths[i],uploadId:batch+'-'+i,number:i+1}))
}
async function compress(file,limit,quality){
  if(!wx.compressImage)return file.path
  const scale=Math.min(1,limit/Math.max(file.width||0,file.height||0))
  const size=file.width&&file.height&&scale<1?{
    compressedWidth:Math.max(1,Math.round(file.width*scale)),compressedHeight:Math.max(1,Math.round(file.height*scale))
  }:{}
  const r=await call(wx.compressImage,{src:file.path,quality,...size}).catch(()=>null)
  return r?.tempFilePath||file.path
}
async function readImage(filePath,max){
  const fs=wx.getFileSystemManager()
  const r=await call(o=>fs.readFile(o),{filePath,encoding:'base64'}).catch(()=>null)
  if(!r?.data)throw Error('照片读取失败，请重新选择')
  const s=r.data
  if(s.length*3/4-(s.endsWith('==')?2:s.endsWith('=')?1:0)>max)return ''
  const mime=s.startsWith('/9j/')?'jpeg':s.startsWith('iVBORw0KGgo')?'png':s.startsWith('UklGR')?'webp':''
  if(!mime)throw Error('请使用 JPG、PNG 或 WebP 照片')
  return 'data:image/'+mime+';base64,'+s
}
async function prepare(file){
  if(!file.path)throw Error('照片读取失败，请重新选择')
  if((!file.width||!file.height)&&wx.getImageInfo){
    const info=await call(wx.getImageInfo,{src:file.path}).catch(()=>null)
    if(info){file.width=info.width;file.height=info.height}
  }
  const path=await compress(file,2560,88)
  if(path===file.path&&file.size>20*MB)throw Error('原图过大且无法压缩')
  const data=await readImage(path,4*MB)||await readImage(await compress(file,1600,68),4*MB)
  if(!data)throw Error('压缩后仍超过 4 MB')
  let thumb=''
  if(data.length>128*1024&&file.width&&file.height){
    const small=await compress(file,384,65)
    if(small!==file.path)thumb=await readImage(small,96*1024).catch(()=>'')
  }
  return {file:data,thumb}
}

page({
  data:{
    tabs:['全部',...kinds],kind:'全部',year:'全部年份',yearIndex:0,years:['全部年份'],
    groups:[],total:0,hasMore:false,loading:true,canManage:false,
    editing:false,chosen:0,sheet:'',targetYear:'',targetKind:'',
    busy:false,progress:'',failed:0,message:''
  },
  onUnload(){this.left=true;this.failedFiles=null;this.photos=null},
  async refresh(){
    if(this.data.busy)return
    return this.loadAlbum()
  },
  async loadAlbum(){
    const request=this.requestId=(this.requestId||0)+1
    if(this.current&&!this.current()){
      this.photos=[];this.failedFiles=null;this.selected=null
      this.setData({groups:[],total:0,failed:0,canManage:false,editing:false,chosen:0,message:'',sheet:''})
    }
    try{
      const result=await api('album/list',{compact:true})
      if(this.left||request!==this.requestId)return
      this.current=sessionGuard()
      this.loadedAt=Date.now()
      this.photos=result.photos
      const years=['全部年份',...result.years]
      const year=years.includes(this.data.year)?this.data.year:'全部年份'
      if(!result.canManage){this.selected=null;this.failedFiles=null}
      if(this.selected)this.selected=new Set(this.photos.filter(x=>this.selected.has(x.id)).map(x=>x.id))
      this.setData({years,year,yearIndex:years.indexOf(year),canManage:result.canManage,
        editing:!!this.selected,chosen:this.selected?.size||0,loading:false,error:''})
      this.renderRows()
    }catch(e){
      if(this.left||request!==this.requestId)return
      if([401,403].includes(e.status)){
        this.photos=[];this.selected=null;this.failedFiles=null
        this.setData({groups:[],total:0,canManage:false,editing:false,chosen:0,sheet:'',failed:0,message:''})
      }
      this.setData({loading:false,error:e.message||'相册加载失败，请重试'})
    }
  },
  renderRows(reset=false){
    const {year,kind}=this.data
    if(reset||!this.limit)this.limit=pageSize
    const rows=(this.photos||[]).filter(x=>(year==='全部年份'||year===x.year)&&(kind==='全部'||kind===x.kind))
    this.rows=rows
    const groups=[]
    for(let i=0;i<rows.length;i++){
      const x=rows[i]
      let group=groups[groups.length-1]
      if(!group||group.year!==x.year){
        if(i>=this.limit)break
        group={year:x.year,count:0,photos:[]}
        groups.push(group)
      }
      group.count++
      if(i<this.limit)group.photos.push({id:x.id,title:x.title,kind:x.kind,src:x.broken?'':x.thumb||x.data,selected:!!this.selected?.has(x.id)})
    }
    this.setData({groups,total:rows.length,hasMore:rows.length>this.limit})
    if(reset)wx.pageScrollTo?.({scrollTop:0,duration:0})
  },
  onReachBottom(){
    if(this.data.hasMore){this.limit+=pageSize;this.renderRows()}
  },
  filter(kind,year){
    if(this.data.busy||this.data.editing)return
    this.setData({kind,year,yearIndex:this.data.years.indexOf(year)})
    this.renderRows(true)
  },
  choose(e){this.filter(e.currentTarget.dataset.kind,this.data.year)},
  yearFilter(e){this.filter(this.data.kind,this.data.years[Number(e.detail.value)])},
  clearFilter(){this.filter('全部','全部年份')},
  imageError(e){
    const {id,src}=e.currentTarget.dataset
    const photo=this.photos?.find(x=>x.id===id)
    if(!photo||src!==(photo.thumb||photo.data))return
    if(src!==photo.data)photo.thumb=photo.data
    else photo.broken=true
    this.renderRows()
  },
  details(e){
    if(this.data.editing||this.data.busy||!this.current?.())return
    const item=this.rows.find(x=>x.id===e.currentTarget.dataset.id)
    if(!item)return
    const content=[item.year+' 年 · '+item.kind,item.caption,item.date&&'上传日期 '+item.date].filter(Boolean).join('\n')
    wx.showModal({title:item.title||'照片信息',content,showCancel:false,confirmText:'知道了'})
  },
  async open(e){
    const id=e.currentTarget.dataset.id
    if(this.data.editing)return this.toggle(id)
    let item=this.rows?.find(x=>x.id===id)
    if(!item||this.data.busy||!this.current?.())return
    if(item.broken||Date.now()-this.loadedAt>=5*60000){
      await this.loadAlbum()
      if(this.left||this.data.error||!this.current())return
      item=this.rows.find(x=>x.id===id)
      if(!item)return tip('照片已移出当前相册')
    }
    wx.previewImage({current:item.data,urls:this.rows.map(x=>x.data),fail:()=>tip('预览失败，请下拉刷新后重试')})
  },
  edit(){
    if(!this.data.canManage||this.data.busy)return
    this.selected=this.selected?null:new Set()
    this.setData({editing:!!this.selected,chosen:0})
    this.renderRows()
  },
  toggle(id){
    if(!this.selected||this.data.busy)return
    if(this.selected.has(id))this.selected.delete(id)
    else this.selected.add(id)
    this.setData({chosen:this.selected.size})
    this.renderRows()
  },
  showSheet(e){
    if(!this.data.canManage||this.data.busy)return
    const sheet=e.currentTarget.dataset.sheet,move=sheet==='move'
    if(move&&!this.selected?.size)return tip('请先选择照片')
    const {year,kind}=this.data
    const targetKind=move?'保持原分类':kind==='全部'?kinds[0]:kind
    const options=move?['保持原分类',...kinds]:kinds
    this.setData({sheet,options,targetKind,kindIndex:options.indexOf(targetKind),targetYear:move?'':year==='全部年份'?thisYear():year,today:thisYear()})
  },
  closeSheet(){this.setData({sheet:''})},
  yearChange(e){this.setData({targetYear:e.detail.value.slice(0,4)})},
  kindChange(e){this.setData({kindIndex:Number(e.detail.value),targetKind:this.data.options[Number(e.detail.value)]})},
  async organize(){
    const ids=[...(this.selected||[])]
    if(!ids.length||!this.data.canManage||this.data.busy||!this.current?.())return
    const year=this.data.targetYear,kind=this.data.kindIndex?this.data.targetKind:''
    if(!year&&!kind)return tip('请先选择新年份或分类')
    await this.change('organize',{ids,year,kind},'已整理 '+ids.length+' 张照片',{year:year||this.data.year,kind:kind||this.data.kind})
  },
  remove(){
    if(!this.data.canManage||this.data.busy||this.selected?.size!==1)return
    const [id]=this.selected
    wx.showModal({title:'删除这张照片？',content:'删除后无法恢复。',confirmText:'删除',confirmColor:'#c43434',
      success:r=>{if(r.confirm&&this.selected?.has(id))this.change('delete',{id},'照片已删除')}})
  },
  async change(action,body,notice,filter={}){
    if(this.left||!this.current?.()||this.data.busy)return
    this.setData({busy:true})
    try{
      await api('album/'+action,{...body,compact:true})
      if(this.left||!this.current())return
      this.selected=null
      this.setData({...filter,editing:false,chosen:0,sheet:''})
      this.limit=pageSize
      await this.loadAlbum()
      if(!this.left){wx.pageScrollTo?.({scrollTop:0,duration:0});tip(notice)}
    }catch(e){if(!this.left)tip(e)}
    finally{if(!this.left)this.setData({busy:false})}
  },
  async upload(){
    if(!this.data.canManage||this.data.busy||!this.current?.())return
    const current=this.current,{targetYear:year,targetKind:kind}=this.data
    this.setData({busy:true})
    try{
      const files=await pickPhotos()
      if(this.left||!current())return
      if(!files.length)return tip('没有选中照片')
      this.closeSheet()
      await this.sendBatch(files.map(file=>({...file,year,kind})))
    }catch(e){
      if(!this.left&&!/cancel/i.test(e.errMsg||''))tip('无法选择照片，请检查微信相册权限后重试')
    }finally{if(!this.left)this.setData({busy:false})}
  },
  async retryFailed(){
    if(this.data.busy||!this.data.canManage||!this.failedFiles?.length||!this.current?.())return
    this.setData({busy:true})
    try{await this.sendBatch(this.failedFiles)}
    finally{if(!this.left)this.setData({busy:false})}
  },
  async sendBatch(files){
    const current=this.current,failed=[]
    let reason=''
    this.setData({failed:0,message:''})
    wx.pageScrollTo?.({scrollTop:0,duration:0})
    for(let i=0;i<files.length;i++){
      if(this.left||!current())return
      this.setData({progress:'正在上传 '+(i+1)+' / '+files.length})
      const item=files[i],{year,kind,uploadId}=item
      try{
        const content=await prepare(item)
        if(this.left||!current())return
        await api('album/upload',{year,kind,uploadId,title:year+' 年 · '+kind,name:'team-photo-'+item.number,compact:true,...content})
      }catch(e){
        if(this.left||!current())return
        failed.push(item)
        if(!reason)reason='第 '+item.number+' 张'+(e.message||'上传失败')
      }
    }
    if(this.left||!current())return
    this.failedFiles=failed
    const n=files.length-failed.length
    const message=failed.length?'已上传 '+n+' 张，失败 '+failed.length+' 张。'+reason:''
    this.setData({failed:failed.length,message,progress:''})
    if(n){
      this.limit=pageSize
      this.setData({year:files[0].year,kind:files[0].kind})
      await this.loadAlbum()
      if(!failed.length&&!this.left)tip('已上传 '+n+' 张照片')
    }
  }
})
