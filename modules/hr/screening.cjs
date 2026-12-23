const {ensure,allow}=require('../../server/common.cjs')
const {stamp}=require('./matching.cjs')
const kinds=['zhixing','shixin','xiangao','zhongben','caipan','shenpan','weifa']
const noticeURL='https://rmfygg.court.gov.cn/web/rmfyportal/noticeinfo?p_p_id=noticelist_WAR_rmfynoticeListportlet&p_p_lifecycle=2&p_p_state=normal&p_p_mode=view&p_p_resource_id=initNoticeList&p_p_cacheability=cacheLevelPage&p_p_col_id=column-1&p_p_col_count=1'
async function post(url,body,ms,max){
  const res=await fetch(url,{method:'POST',body,redirect:'error',cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(ms)})
  if(res.status!==200||!res.body)throw Error('unavailable')
  const chunks=[]
  let size=0
  for await(const chunk of res.body){
    size+=chunk.length
    if(size>max)throw Error('size')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}
const number=v=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?v:typeof v==='string'&&/^\d{1,9}$/.test(v)?Number(v):null
function parseNotice(j,name){
  const total=number(j.iTotalDisplayRecords),rows=j.data
  if(total===null||!Array.isArray(rows)||rows.length!==Math.min(15,total)||j.error||j.sError)throw Error('notice')
  if(!total){
    if(number(j.iTotalRecords)!==0)throw Error('inconsistent')
    return {status:'empty'}
  }
  if(!rows.every(x=>typeof x.tosendPeople==='string'&&typeof x.court==='string'&&/^\d{4}-\d\d-\d\d/.test(x.publishDate)))throw Error('format')
  const same=rows.filter(x=>x.tosendPeople.split(/[;；、，,\s]+/).includes(name)).length
  return {status:'list',rows:rows.length,same,more:total>rows.length}
}
async function notice(name){
  const aoData=JSON.stringify(Object.entries({sEcho:1,iColumns:6,sColumns:',,,,,',iDisplayStart:0,iDisplayLength:15}).map(([name,value])=>({name,value})))
  const params={content:'',searchContent:name,courtParam:'',IEVersion:'ie',flag:'click',noticeType:'',noticeTypeVal:'全部',noticeSource:'',sourceTypeVal:'全部',isWebCountNotice:'',aoData}
  const form=new URLSearchParams(Object.entries(params).map(([k,v])=>['_noticelist_WAR_rmfynoticeListportlet_'+k,v]))
  return parseNotice(await post(noticeURL,form,9500,512000),name)
}
function parseVendor(j){
  const code=number(j.error_code)
  if(code===null)throw Error('code')
  if(code===230603)return {status:'empty',code}
  if(code)return {status:'error',code}
  const groups=[]
  let partial=number(j.result?.fxpgnum)>1
  for(const kind of kinds){
    const tally=number(j.result?.fxnavigate?.[kind]?.num),items=j.result?.fxcontent?.[kind]
    if(items!=null&&!Array.isArray(items))throw Error('format')
    if(!items?.length&&tally===null)continue
    const rows=items||[],count=Math.max(rows.length,tally||0)
    if((tally!==null&&tally!==rows.length)||count>5)partial=true
    const refs=rows.slice(0,5).map(x=>['casenum','court','sslong','state','pctype']
      .map(k=>x[k]).filter(s=>typeof s==='string').map(s=>s.replace(/(?:[0-9０-９][\s-]*){8,}[xX]?/g,'〔已遮盖〕').slice(0,100)).join(' / ')).filter(Boolean)
    groups.push({kind,count,refs})
  }
  if(!groups.length)throw Error('missing')
  return {status:'data',partial,groups}
}
// This deployment accepts public notice searches only. Reject stale clients requesting a paid channel.
function configure(){allow(false)}
const waiting=b=>b&&Date.now()-b.started<35000&&b.notice.status==='pending'
function prepare(hr,b,demo){
  ensure(!b.vendor&&!b.confirmCharge,'当前为免费模式，收费查询已关闭。请刷新后再试。',403)
  if(!b.report)return null
  const lookup=b.notice===true
  ensure(!demo||!lookup,'演示环境不发送外部请求')
  const batch={mode:'free',started:Date.now(),notice:{status:lookup?'pending':'off'},vendor:{status:'off'}}
  if(lookup){
    ensure(typeof b.requestId==='string'&&/^[a-zA-Z0-9-]{20,64}$/.test(b.requestId),'请求编号无效')
    ensure(!hr.records.some(r=>r.batch?.requestId===b.requestId),'这次请求已受理，请刷新核验记录。',409)
    batch.requestId=b.requestId
  }
  return batch
}
async function complete(store,id,_unusedCard,_unusedKey,services={notice}){
  const record=store.get().hr.records.find(r=>r.id===id)
  if(record?.batch?.notice?.status!=='pending')return
  let result
  try{result=await services.notice(record.name)}
  catch{result={status:'error'}}
  const state=structuredClone(store.get()),r=state.hr.records.find(x=>x.id===id)
  if(!r||r.batch?.notice?.status!=='pending')return
  r.batch.notice={...result,at:stamp()}
  r.version++
  state.logs.unshift({time:stamp(),by:r.by,action:'法院公告'+(result.status==='error'?'未完成':'已返回'),ref:id})
  state.logs=state.logs.slice(0,10000)
  store.save(state)
}
module.exports={notice,parseNotice,parseVendor,configure,prepare,waiting,complete}
