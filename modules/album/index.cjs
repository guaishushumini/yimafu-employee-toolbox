const {ensure,allow,field,pick,uid}=require('../../server/common.cjs')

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

function list(state){
  const photos=bucket(state).photos.slice().sort((a,b)=>String(b.year).localeCompare(String(a.year))||String(b.createdAt).localeCompare(String(a.createdAt)))
  return {photos:photos.map(safePhoto),years:[...new Set(photos.map(x=>x.year))].sort((a,b)=>b.localeCompare(a)),kinds}
}

function handle(state,user,op,b={},context={}){
  const album=bucket(state)
  if(op==='list'){
    allow(['admin','manager','hr','employee'].includes(user.role))
    return list(state)
  }
  allow(managerRoles.has(user.role))
  if(op==='upload'){
    const file=image(b.file)
    const row={id:uid(),year:year(b.year),kind:pick(b.kind,kinds),title:field(b.title||'未命名照片',60),caption:field(b.caption||'',180,true),name:field(b.name||'team-photo',120,true),mime:file.mime,bytes:file.bytes,data:file.data,createdAt:new Date().toISOString(),createdBy:user.name}
    album.photos.unshift(row)
    context.changed=true
    context.log?.('上传团队照片',row.id)
    return {photo:safePhoto(row),...list(state)}
  }
  if(op==='delete'){
    const index=album.photos.findIndex(x=>x.id===b.id)
    ensure(index>=0,'照片不存在或已删除',404)
    const [row]=album.photos.splice(index,1)
    context.changed=true
    context.log?.('删除团队照片',row.id)
    return {deleted:row.id,...list(state)}
  }
  ensure(false,'无此相册功能',404)
}

module.exports={handle,list,kinds,MAX_BYTES}
