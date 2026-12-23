const {ensure,allow,field,pick}=require('../../server/common.cjs')
const {agencyOf}=require('../../server/access.cjs')
const {day,dateValue,stamp}=require('../hr/matching.cjs')
const paths=['stats','records','devices','shops']
const count=x=>{if(!Number.isSafeInteger(x)||x<0)throw Error('incomplete');return x}
const text=x=>String(x??'').slice(0,80)
const label=x=>text(x).replace(/\d{8,}/g,'****')
const resultNames={pass:'通过',deny:'禁止',error:'异常'}
const cardNames={issued:'已开卡',exists:'已有会员卡',failed:'开卡失败',skipped:'未开卡',none:'—'}
const time=x=>/^\d{4}-\d\d-\d\d[T ]\d\d:\d\d/.test(x)?x.slice(0,16).replace('T',' '):'—'
const online=r=>r.active?Date.now()-Date.parse(r.last_seen_at)<600000?'在线':'离线':'已停用'
function summary(d){
 const t=d.today
 return {today:{total:count(t.total),pass:count(t.pass),deny:count(t.deny),error:count(t.error),issued:count(t.issued)},
   devices:{online:count(d.devices.online),total:count(d.devices.total)},cards:count(d.cards),members:count(d.members),
   shops:d.shops==null?1:count(d.shops),days:d.days.slice(-14).map(x=>({date:dateValue(text(x.date)),pass:count(x.pass_),deny:count(x.deny)}))}
}
function list(op,d,shop,b){
 if(!Array.isArray(d.rows))throw Error('no rows')
 const data=d.rows.filter(r=>!shop||String(op==='shops'?r.id:r.shop_id)===shop)
 if(op==='records'){
   if(data.length!==d.rows.length)throw Error('scope')
   return {total:count(d.total),pages:count(d.pages),page:count(d.page),rows:data.map(x=>({
    time:time(x.created_at),shop:label(x.shop_name),device:label(x.device_name),sn:text(x.device_sn),
    result:Object.hasOwn(resultNames,x.result)?resultNames[x.result]:'未知',
    card:Object.hasOwn(cardNames,x.card_status)?cardNames[x.card_status]:'—'
   }))}
 }
 const rows=data.map(x=>op==='shops'?{id:text(x.id),name:label(x.name),status:x.active?'启用':'停用',
   devices:count(x.device_count),cards:count(x.card_count),members:count(x.member_count),age:count(x.min_age)}:
   {name:label(x.name),shop:label(x.shop_name),sn:text(x.sn),status:online(x),last:time(x.last_seen_at)})
   .filter(x=>[x.name,x.shop,x.sn,x.id].some(v=>v&&v.toLowerCase().includes(b.q.toLowerCase())))
 return {rows:rows.slice((b.page-1)*20,b.page*20),total:rows.length,page:b.page,pages:Math.max(1,Math.ceil(rows.length/20))}
}
function example(op,b){
 const shops=['星河体验店','清风体验店','云杉体验店']
 if(op==='stats')return {today:{total:326,pass:295,deny:23,error:8,issued:65},devices:{online:5,total:6},shops:3,cards:1296,members:1425,
   days:[132,170,145,202,228,175,158,198,206,244,192,215,273,295].map((pass_,i)=>({date:new Date(Date.parse(day())-(13-i)*86400000).toISOString().slice(0,10),pass_,deny:[11,13,17,20,16,18,12,24,32,25,19,23,18,23][i]}))}
 const devices=Array.from({length:6},(_,i)=>({id:i+1,sn:'DEMO-F6-00'+(i+1),name:['入口一号机','入口二号机'][i%2],shop_name:shops[i>>1],active:1,last_seen_at:new Date(Date.now()-(i===3?900:48)*1000).toISOString().slice(0,19)+'Z'}))
 if(op==='devices')return {rows:devices.map(x=>({...x,last_seen_at:stamp(new Date(x.last_seen_at)).replace(' ','T')+':00+08:00'}))}
 if(op==='shops')return {rows:shops.map((name,i)=>({id:i+1,name,active:1,min_age:18,device_count:2,card_count:[531,403,362][i],member_count:[578,436,411][i]}))}
 const today=new Date(),midnight=new Date(today).setHours(0,0,0,0)
 const all=Array.from({length:326},(_,i)=>{
  const d=devices[i%6]
  const step=i*73%326
  return {created_at:stamp(new Date(today.getTime()-i*(today.getTime()-midnight)/326)),shop_name:d.shop_name,device_name:d.name,device_sn:d.sn,
    result:step<23?'deny':step<31?'error':'pass',card_status:step<31?'skipped':step<96?'issued':'exists'}
 }).filter(r=>(!b.result||r.result===b.result)&&(!b.date_from||r.created_at.slice(0,10)>=b.date_from)&&(!b.date_to||r.created_at.slice(0,10)<=b.date_to)&&
   [r.device_name,r.device_sn,r.shop_name].some(v=>v.toLowerCase().includes(b.q.toLowerCase())))
 return {rows:all.slice((b.page-1)*20,b.page*20),page:b.page,total:all.length,pages:Math.max(1,Math.ceil(all.length/20))}
}
async function read(config,op,b,shop){
 const url=new URL('/api/fv/'+op,'https://wx.payymf.com')
 if(op==='records')for(const [k,v] of Object.entries(b))if(v)url.searchParams.set(k,v)
 if(shop)url.searchParams.set('shop_id',shop)
 const res=await fetch(url,{headers:{Authorization:'Bearer '+config.token,Accept:'application/json'},signal:AbortSignal.timeout(8000),redirect:'error'})
 if(!res.ok||!res.headers.get('content-type')?.includes('application/json'))throw Error('upstream')
 let size=0,chunks=[]
 for await(const c of res.body){
   size+=c.length
   if(size>4*1024*1024)throw Error('oversize')
   chunks.push(c)
 }
 return JSON.parse(Buffer.concat(chunks).toString())
}
async function handle(state,user,op,input,config,request=read){
 ensure(paths.includes(op),'无此功能',404)
 const manager=user.grants.verify===2
 allow(manager||op==='stats')
 const scoped=!!user.agencyId,ids=scoped?(agencyOf(state,user)?.shops||[]):[]
 const preview=input.preview===true
 const shop=scoped?String(input.shop||ids[0]||''):''
 if(scoped&&shop)allow(ids.includes(shop))
 const base={op,ids,shop,manager,scope:scoped?user.agencyName:'公司',preview,updated:stamp()}
 if(!preview&&scoped&&!shop)return {...base,status:'unbound'}
 if(!preview&&!(config?.enabled===true&&typeof config.token==='string'&&config.token.trim()))return {...base,status:'pending'}
 const page=input.page??1
 ensure(Number.isInteger(page)&&page>0&&page<=1000000,'页码无效')
 const b={page,q:field(input.q,60,true),result:pick(input.result||'',['','pass','deny','error'])}
 for(const k of ['date_from','date_to'])if(input[k]){
   ensure(dateValue(String(input[k]))===input[k],'日期无效')
   b[k]=input[k]
 }
 ensure(!b.date_from||!b.date_to||b.date_from<=b.date_to,'开始日期不能晚于结束日期')
 try{
   const d=preview?example(op,b):await request(config,op,b,shop)
   if(!preview&&shop&&['stats','records'].includes(op)&&String(d.shop_id)!==shop)return {...base,status:'scope'}
   if(!preview&&op==='stats'&&!shop)count(d.shops)
   return {...base,status:preview||d.mode==='mock'?'sample':'live',data:op==='stats'?summary(d):list(op,d,preview?'':shop,b)}
 }catch{return {...base,status:'offline'}}
}
module.exports={handle}
