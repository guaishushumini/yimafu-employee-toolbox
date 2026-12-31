import {app,api,actions,btn,icon,esc,notice,dialog,empty,formDialog,field,input,select,area,confirmAction,closeAll,toast,fail} from './ui.js'

const kinds=[['年度记忆','年度相册'],['关键时刻','项目与里程碑'],['团队活动','并肩时光']]
const albums=[
  {id:'2026',year:'2026',title:'年度相册',kind:'年度记忆',summary:'记录这一年一起完成的事',tone:'blue'},
  {id:'2025',year:'2025',title:'年度相册',kind:'年度记忆',summary:'把团队成长留在时间里',tone:'purple'},
  {id:'milestone',year:'关键时刻',title:'项目与里程碑',kind:'关键时刻',summary:'重要项目、达成和庆祝瞬间',tone:'orange'},
  {id:'team',year:'团队活动',title:'并肩时光',kind:'团队活动',summary:'团建、聚会和一起出发的日子',tone:'teal'}
]
let albumFilter='all',albumYear='all'
const photos=()=>Array.isArray(app.album?.photos)?app.album.photos:[]
const canManage=()=>['admin','manager','hr'].includes(app.home?.user?.role)
const visible=()=>photos().filter(x=>(albumYear==='all'||x.year===albumYear)&&(albumFilter==='all'||(albumFilter==='year'&&x.kind==='年度记忆')||(albumFilter==='moment'&&x.kind==='关键时刻')||(albumFilter==='activity'&&x.kind==='团队活动')))
const imageTag=(data,alt,cls='')=>data?`<img class="${cls}" src="${esc(data)}" alt="${esc(alt)}" loading="lazy" decoding="async">`:''
const fileTitle=file=>String(file.name||'未命名照片').replace(/\.[^.]+$/,'').slice(0,60)||'未命名照片'
const readFile=file=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('照片读取失败'));reader.readAsDataURL(file)})
const prepareImage=file=>new Promise((resolve,reject)=>{
  if(!file||!/^image\/(jpeg|png|webp)$/.test(file.type||''))return reject(Error('只支持 JPG、PNG 或 WebP 图片'))
  if(file.size<=1.5*1024*1024)return readFile(file).then(resolve,reject)
  const url=URL.createObjectURL(file),image=new Image()
  image.onload=()=>{
    try{
      const max=1800,scale=Math.min(1,max/Math.max(image.naturalWidth||image.width,image.naturalHeight||image.height))
      const canvas=document.createElement('canvas')
      canvas.width=Math.max(1,Math.round((image.naturalWidth||image.width)*scale))
      canvas.height=Math.max(1,Math.round((image.naturalHeight||image.height)*scale))
      canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height)
      canvas.toBlob(blob=>blob?readFile(blob).then(resolve,reject):readFile(file).then(resolve,reject),'image/jpeg',.82)
    }catch(error){readFile(file).then(resolve,reject)}finally{URL.revokeObjectURL(url)}
  }
  image.onerror=()=>{URL.revokeObjectURL(url);readFile(file).then(resolve,reject)}
  image.src=url
})
const card=x=>{
  const count=photos().filter(p=>p.kind===x.kind&&(x.id==='2026'||x.id==='2025'?p.year===x.year:true)).length
  const cover=photos().find(p=>p.kind===x.kind&&(x.id==='2026'||x.id==='2025'?p.year===x.year:true))
  return `<button class="album-card" data-act="albumYearKind" data-id="${esc(x.id)}"><div class="album-cover ${x.tone}">${imageTag(cover?.data,cover?.title,'album-card-cover')}<span class="album-cover-ring"></span><b>${esc(x.year)}</b><i>✦</i></div><div class="album-card-body"><small>${esc(x.kind)}</small><h3>${esc(x.title)}</h3><p>${esc(x.summary)}</p><span class="album-count">${count} 张照片 ${icon('ChevronRight',15)}</span></div></button>`
}
const photoCard=p=>`<article class="album-photo"><button class="album-photo-open" data-act="albumPreview" data-id="${esc(p.id)}">${imageTag(p.data,p.title,'album-photo-image')}<span class="album-photo-meta"><b>${esc(p.title)}</b><small>${esc(p.kind)} · ${esc(p.createdAt?.slice(0,10)||p.year)}</small></span></button>${canManage()?btn('albumDelete','删除','Trash2','album-photo-delete',p.id):''}</article>`
export async function loadAlbum(){app.album=await api('album/list');return app.album}

export function albumPage(){
  const rows=visible(),years=[...new Set(photos().map(x=>x.year))].sort((a,b)=>b.localeCompare(a))
  const groups=years.map(year=>[year,rows.filter(x=>x.year===year)]).filter(([,items])=>items.length)
  const manage=canManage()
  const yearBody=years.length?'<div class="album-years">'+groups.map(([year,items])=>`<section class="album-year-block"><div class="album-year-head"><div><span>YEAR ARCHIVE</span><h2>${esc(year)} 年</h2></div><b>${items.length} 张照片</b></div><div class="album-photo-grid">${items.map(photoCard).join('')}</div></section>`).join('')+'</div>':'<section class="album-note">'+icon('Plus',20)+'<div><b>从第一张照片开始</b><p>点击右上角上传团队照片，照片会自动按年份整理。</p></div></section>'
  return `<div class="album-page"><section class="album-hero"><div><span class="album-kicker">TEAM ARCHIVE · 01</span><h1>王牌军相册</h1><p>把每一年和每个关键时刻，留在团队自己的相册里。</p></div><div class="album-orbit" aria-hidden="true">✦</div></section><div class="album-toolbar"><div class="album-tabs" role="group" aria-label="相册分类">${[['all','全部'],['year','年度相册'],['moment','关键时刻'],['activity','团队活动']].map(([id,title])=>btn('albumFilter',title,'','album-tab '+(albumFilter===id?'active':''),id)).join('')}</div><div class="album-toolbar-right">${years.length?select('albumYear',[['all','全部年份'],...years.map(x=>[x,x+' 年'])],albumYear,'data-album-year'):''}${manage?btn('albumUpload','上传照片','Upload','btn primary'):''}</div></div><div class="album-grid">${albums.map(card).join('')}</div>${yearBody}</div>`
}

actions.albumFilter=async id=>{albumFilter=id||'all';await actions.refresh()}
actions.albumYearKind=async id=>{
  const item=albums.find(x=>x.id===id)
  if(!item)return
  albumFilter=item.kind==='年度记忆'?'year':item.kind==='关键时刻'?'moment':'activity'
  albumYear=['2025','2026'].includes(item.year)?item.year:'all'
  await actions.refresh()
}
actions.albumYear=async year=>{albumYear=year||'all';await actions.refresh()}
actions.albumUpload=()=>{
  if(!canManage())return
  const currentYear=String(new Date().getFullYear())
  formDialog('上传团队照片',notice('支持一次勾选多张 JPG、PNG 或 WebP。大图会在浏览器中自动压缩，上传更快，单张原图不超过 20 MB，压缩后不超过 4 MB。照片会按年份归档，上传后所有有权限的团队成员都能查看。')+
    field('照片文件','<input name="file" type="file" accept="image/jpeg,image/png,image/webp" multiple required>')+
    field('归档年份',input('year','例如 2026',4,currentYear,'required inputmode="numeric"'))+
    field('照片分类',select('kind',kinds,'年度记忆'))+
    field('照片标题（选填）',input('title','例如 2026 年度团建',60,'','maxlength="60"'))+
    field('照片说明（选填）',area('caption','记录人物、地点或这次时刻','',180,false)),
    '上传',async(b,form)=>{
      const files=[...(form.querySelector('input[type=file]')?.files||[])]
      if(!files.length)throw Error('请选择至少一张照片')
      const oversized=files.find(file=>file.size>20*1024*1024)
      if(oversized)throw Error('「'+oversized.name+'」超过 20 MB，请先缩小后再上传')
      for(let i=0;i<files.length;i++){
        const file=files[i]
        toast(`正在上传第 ${i+1}/${files.length} 张`)
        try{
          const data=await prepareImage(file)
          await api('album/upload',{...b,title:b.title?.trim()||fileTitle(file),file:data,name:file.name})
        }catch(error){throw Error(`第 ${i+1} 张上传失败：${error.message||'请稍后重试'}`)}
      }
      closeAll();await actions.refresh();toast(`已上传 ${files.length} 张团队照片`)
    })
}
let previewRows=[],previewIndex=0
const showPreview=()=>{
  const item=previewRows[previewIndex]
  if(!item)return
  const previous=previewIndex>0?btn('albumPreviewStep','上一张','ChevronLeft','btn','-1'):''
  const next=previewIndex<previewRows.length-1?btn('albumPreviewStep','下一张','ChevronRight','btn','1'):''
  const counter=`<span class="album-preview-count">${previewIndex+1} / ${previewRows.length}</span>`
  const foot=(canManage()?btn('albumDelete','删除照片','Trash2','btn danger',item.id):'')+previous+next+counter+btn('close','关闭')
  dialog(esc(item.title),`<img class="album-dialog-image" src="${esc(item.data)}" alt="${esc(item.title)}" decoding="async"><div class="album-dialog-meta"><b>${esc(item.kind)} · ${esc(item.year)} 年</b><p>${esc(item.caption||'暂无照片说明')}</p><small>${esc(item.createdBy||'团队成员')} 上传于 ${esc(item.createdAt?.slice(0,10)||'')}</small><span class="album-preview-hint">可用左右按钮浏览同一筛选结果中的照片</span></div>`,foot,'album-viewer')
}
actions.albumPreview=id=>{
  previewRows=visible().filter(x=>x.data)
  previewIndex=Math.max(0,previewRows.findIndex(x=>x.id===id))
  showPreview()
}
actions.albumPreviewStep=delta=>{
  const next=previewIndex+Number(delta||0)
  if(next<0||next>=previewRows.length)return
  document.querySelectorAll('dialog').forEach(d=>d.remove())
  previewIndex=next
  showPreview()
}
actions.albumDelete=id=>{
  const item=photos().find(x=>x.id===id)
  if(!item)return
  confirmAction('删除团队照片','删除「'+esc(item.title)+'」后无法恢复，确认继续吗？','确认删除',async()=>{await api('album/delete',{id});closeAll();await actions.refresh();toast('照片已删除')})
}

document.addEventListener('change',e=>{
  const input=e.target.closest('[data-album-year]')
  if(input)actions.albumYear(input.value).catch(fail)
})
