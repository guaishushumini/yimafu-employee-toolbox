const {ensure,allow,field,pick,uid,hasEmployeeFeatures}=require('../../server/common.cjs')

const MAX_BYTES=4*1024*1024
const kinds=['年度记忆','关键时刻','团队活动']
const imageTypes=new Set(['image/jpeg','image/png','image/webp'])
const managerRoles=new Set(['admin','manager','hr'])

function bucket(state){
  state.album??={photos:[]}
  if(!Array.isArray(state.album.photos))state.album.photos=[]
  return state.album
}

function year(value){
  const text=String(value??'').trim()
  ensure(/^(19|20|21)\d{2}$/.test(text),'年份请填写四位数字')
  return text
}

function image(value){
  ensure(typeof value==='string'&&value.length<=6*1024*1024,'照片请控制在 4 MB 内')
  const match=/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(value||'')
  ensure(match&&imageTypes.has(match[1]),'只支持 JPG、PNG 或 WebP 图片')
  const bytes=Buffer.from(match[2],'base64')
  ensure(bytes.length>0&&bytes.length<=MAX_BYTES,'照片请控制在 4 MB 内')
  return {mime:match[1],bytes:bytes.length,data:'data:'+match[1]+';base64,'+bytes.toString('base64')}
}

function safePhoto(row){
  return {id:row.id,year:row.year,kind:row.kind,title:row.title,caption:row.caption,name:row.name,mime:row.mime,bytes:row.bytes,data:row.data,createdAt:row.createdAt,date:row.createdAt?.slice(0,10)||row.year,createdBy:row.createdBy}
}

function list(state,link){
  const photos=(state.album?.photos||[]).slice().sort((a,b)=>String(b.year).localeCompare(String(a.year))||String(b.createdAt).localeCompare(String(a.createdAt)))
  return {photos:photos.map(row=>{
    const photo=safePhoto(row)
    if(link){
      photo.data=link(row.id)
      photo.thumb=row.thumb?photo.data+'&thumb=1':photo.data
    }
    return photo
  }),years:[...new Set(photos.map(x=>x.year))],kinds}
}

function media(state,user,id,thumb){
  allow(hasEmployeeFeatures(user)&&!state.disabled.includes('album'))
  const row=state.album?.photos?.find(x=>x.id===id)
  ensure(row,'照片已删除',404)
  const data=thumb&&row.thumb||row.data
  const prefix=/^data:(image\/(?:jpeg|png|webp));base64,/.exec(data)
  ensure(prefix,'图片格式不支持',415)
  return {type:prefix[1],body:Buffer.from(data.slice(prefix[0].length),'base64')}
}

function handle(state,user,op,b={},context={}){
  const compact=b.compact===true||context.client==='miniprogram'
  if(op==='list'){
    allow(hasEmployeeFeatures(user))
    return {...list(state,compact&&context.albumLink),canManage:managerRoles.has(user.role)}
  }
  allow(managerRoles.has(user.role))
  const album=bucket(state)
  if(op==='upload'){
    if(b.uploadId!=null){
      ensure(typeof b.uploadId==='string'&&/^[a-zA-Z0-9_-]{8,80}$/.test(b.uploadId),'上传编号无效')
      const saved=album.photos.find(x=>x.uploadId===b.uploadId&&x.ownerId===user.id)
      if(saved)return {id:saved.id}
    }
    const file=image(b.file)
    const kind=pick(b.kind,kinds)
    // Older mini clients use a temporary file path as both title and name.
    const generated=compact&&(!b.name||b.name.length>120||/\d{15}/.test(String(b.name).replace(/[\s-]/g,'')))
    const row={id:uid(),year:year(b.year),kind,title:generated?kind:field(b.title||'未命名照片',60),caption:field(b.caption||'',180,true),name:generated?'team-photo':field(b.name||'team-photo',120,true),mime:file.mime,bytes:file.bytes,data:file.data,createdAt:new Date().toISOString(),createdBy:user.name}
    if(b.uploadId){row.uploadId=b.uploadId;row.ownerId=user.id}
    if(b.thumb){
      const thumb=image(b.thumb)
      ensure(thumb.bytes<=96*1024,'缩略图太大')
      row.thumb=thumb.data
    }
    album.photos.unshift(row)
    context.changed=true
    context.log?.('上传团队照片',row.id)
    return compact?{id:row.id}:{photo:safePhoto(row),...list(state)}
  }
  if(op==='organize'){
    ensure(Array.isArray(b.ids)&&b.ids.length>0,'请选择照片')
    const ids=new Set(b.ids),rows=album.photos.filter(x=>ids.has(x.id))
    ensure(rows.length===ids.size,'部分照片已删除，请刷新后再试',409)
    const nextYear=b.year&&year(b.year),nextKind=b.kind&&pick(b.kind,kinds)
    ensure(nextYear||nextKind,'请选择年份或分类')
    for(const row of rows){
      const autoTitle=row.uploadId&&row.title===row.year+' 年 · '+row.kind
      if(nextYear)row.year=nextYear
      if(nextKind)row.kind=nextKind
      if(autoTitle)row.title=row.year+' 年 · '+row.kind
    }
    context.changed=true
    context.log?.('调整团队照片分类',rows.length+' 张')
    return {updated:rows.length}
  }
  if(op==='delete'){
    const index=album.photos.findIndex(x=>x.id===b.id)
    ensure(index>=0,'照片不存在或已删除',404)
    const [row]=album.photos.splice(index,1)
    context.changed=true
    context.log?.('删除团队照片',row.id)
    return compact?{deleted:row.id}:{deleted:row.id,...list(state)}
  }
  ensure(false,'无此相册功能',404)
}

module.exports={handle,list,media,kinds,MAX_BYTES}
