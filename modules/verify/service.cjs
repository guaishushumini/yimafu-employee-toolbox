const {allow,ensure,field,pick}=require('../../server/common.cjs')
const {verificationShops,agencyOf}=require('../../server/access.cjs')
const {merchants:merchantAccounts}=require('../../server/merchants.cjs')
const {stamp,dateValue}=require('../hr/matching.cjs')
const {handle,summary,list,online,label,time,count,resultNames}=require('./index.cjs')
const {root,gateway}=require('./gateway.cjs')
const {identifier,manage,operations}=require('./manage.cjs')
const {openMerchant}=require('./opening.cjs')
const tabs=['stats','records','temporary','devices','shops','members']
const missing=()=>ensure(false,'综合平台返回的数据不完整，请刷新重试。',502)
const last4=p=>typeof p==='string'&&/^\d{4,11}$/.test(p)?p.slice(-4):''
function merchant(m,withTail=false){
 if(!Number.isSafeInteger(m.merchant_id)||m.merchant_id<1||typeof m.active!=='boolean'||!m.name)missing()
 return {id:String(m.merchant_id),external:identifier(m.external_id),name:label(m.name),active:m.active,
   status:m.active?'启用':'停用',age:count(m.min_age),card:m.card_enabled===true,template:!!m.card_template_id,
   devices:Array.isArray(m.device_sns)?m.device_sns.length:null,...(withTail?{phoneTail:last4(m.phone)}:{})}
}
function opQuery(raw){
 if(typeof raw==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(raw))return raw
 return field(raw,60,true)
}
function filters(input){
 const page=input.page??1
 ensure(Number.isInteger(page)&&page>=1&&page<=1000000,'无效的页码')
 const b={page,q:opQuery(input.q),result:pick(input.result||'',['','pass','deny','error'])}
 for(const k of ['date_from','date_to'])if(input[k]){
   ensure(dateValue(String(input[k]))===input[k],'日期无效')
   b[k]=input[k]
 }
 ensure(!b.date_from||!b.date_to||b.date_from<=b.date_to,'开始日期不能晚于结束日期')
 return b
}
function page(rows,b){
 const q=b.q.toLowerCase()
 const found=rows.filter(x=>[x.name,x.shop,x.id,x.external,x.sn,x.phoneTail,x.syncId&&String(x.syncId)].some(s=>s?.toLowerCase().includes(q)))
 return {total:found.length,page:b.page,pages:Math.max(1,Math.ceil(found.length/20)),rows:found.slice((b.page-1)*20,b.page*20)}
}
async function directory(call,path,params={}){
 const rows=[]
 for(let page=1;page<=100;page++){
   const d=await call(path,{query:{...params,page}})
   if(params.resource&&(d.resource!==params.resource||d.sync_id!==null||d.merchant_id!==null))missing()
   if(!Array.isArray(d.rows)||d.page!==page||typeof d.has_more!=='boolean'||d.rows.length>50||d.has_more&&!d.rows.length)missing()
   rows.push(...d.rows)
   if(!d.has_more)return rows
 }
 ensure(false,'授权目录超过 5000 条，请联系管理员调整网站授权范围。',502)
}
async function readSync(call,managed){
 const byId=new Map(managed.map(m=>[m.id,m]))
 const seen=new Set(),items=[]
 let after=0
 for(;;){
   const page=await call('/merchant-sync',{query:{after}})
   if(!Array.isArray(page.rows)||page.rows.length>50||typeof page.has_more!=='boolean')missing()
   for(const r of page.rows){
     const id=String(r.merchant_id)
     if(!Number.isSafeInteger(r.sync_id)||r.sync_id<=after||!Number.isSafeInteger(r.merchant_id)||r.merchant_id<1||
         typeof r.name!=='string'||!r.name||typeof r.active!=='boolean'||seen.has(id))missing()
     seen.add(id)
     after=r.sync_id
     const existing=byId.get(id),tail=last4(r.phone_last4)
     if(existing){
       if(existing.name!==label(r.name)||existing.active!==r.active||existing.age!==r.min_age||
           existing.card!==(r.card_enabled===true)||tail&&existing.phoneTail&&tail!==existing.phoneTail)missing()
       if(tail)existing.phoneTail=tail
       existing.syncId=after
       items.push(existing)
     }else items.push({id,syncId:after,external:'',name:label(r.name),active:r.active,status:r.active?'启用':'停用',
       age:count(r.min_age),card:r.card_enabled===true,devices:null,phoneTail:tail,readOnly:true})
   }
   if(!page.has_more){
     if(page.next_after!=null)missing()
     return items
   }
   if(!page.rows.length||page.next_after!==after||items.length>=100000)missing()
 }
}
async function syncDevices(call,shops){
 const bySeq=new Map(shops.filter(m=>m.syncId).map(m=>[m.syncId,m]))
 const groups=new Map([...bySeq.keys()].map(id=>[id,[]])),seen=new Set()
 for(const row of await directory(call,'/merchant-sync',{resource:'devices'})){
   const shop=bySeq.get(row.sync_id)
   if(!shop||String(row.merchant_id)!==shop.id||seen.has(row.sn)||typeof row.active!=='boolean')missing()
   seen.add(identifier(row.sn,true))
   groups.get(row.sync_id).push(row)
 }
 return groups
}
function maskedId(x){
 const suffix=typeof x==='string'?x.match(/[a-zA-Z0-9]{1,4}$/)?.[0]:''
 return suffix?'****'+suffix:'—'
}
// Only expose the documented masked fields. Legacy reports may also include
// unrelated payment, identity and error data, none of which is forwarded.
function reportInfo(raw,op){
 const row={
   age:Number.isInteger(raw.age)&&raw.age>=0&&raw.age<=150?raw.age:null,
   maskedName:typeof raw.name_masked==='string'&&/^.?\*{1,30}.?$/u.test(raw.name_masked)?raw.name_masked:'',
   code:maskedId(op==='members'?raw.uid:raw.alipay_uid)
 }
 if(op==='members'){
   row.cardAt=time(raw.card_at)
   row.lastResult=Object.hasOwn(resultNames,raw.last_result)?resultNames[raw.last_result]:'—'
 }else{
   row.recordId=Number.isSafeInteger(raw.id)&&raw.id>0?String(raw.id):''
   row.ageCheck=[true,1].includes(raw.is_adult)?'达标':[false,0].includes(raw.is_adult)?'未达标':'—'
 }
 return row
}
function members(d){
 return {page:count(d.page),pages:count(d.pages),total:count(d.total),rows:d.rows.map(m=>({
   code:maskedId(m.uid),card:m.is_member?'已开卡':'未开卡',visits:count(m.visits),pass:count(m.pass_cnt),deny:count(m.deny_cnt),
   first:time(m.first_at),last:time(m.last_at)
 }))}
}
// The old API can only report a single authorized store. Fetch a bounded
// page of stores, without treating a sum of store members as unique people.
async function compareShops(call,shops,op,f,business){
 const pageSize=6,pages=Math.ceil(shops.length/pageSize),page=Math.min(f.page,pages),offset=(page-1)*pageSize
 const batch=shops.slice(offset,offset+pageSize)
 const rows=[]
 const recordOp=op==='temporary'?'records':op
 async function load(m){
   const sync=business&&m.syncId
   const query=recordOp==='stats'?{}:{...f,page:1}
   if(recordOp!=='records')delete query.result
   if(op==='temporary')query.temporary='1'
   const d=sync?await call('/merchant-sync',{query:{resource:recordOp,sync_id:m.syncId,...query}}):
     await call('/merchants/'+m.external+'/'+recordOp,{query})
   if(sync&&(d.resource!==recordOp||d.sync_id!==m.syncId||String(d.merchant_id)!==m.id))missing()
   if(d.shop_id!=null&&String(d.shop_id)!==m.id||d.external_id!=null&&d.external_id!==m.external||d.shops>1)missing()
   const row={id:m.id,name:m.name,readOnly:!!m.readOnly,active:m.active}
   if(op==='stats')return {...row,...summary(d)}
   if(d.page!==1||!Array.isArray(d.rows)||d.rows.length>20||d.rows.some(x=>
     x.shop_id!=null&&String(x.shop_id)!==m.id||x.external_id!=null&&x.external_id!==m.external))missing()
   return {...row,total:count(d.total),last:time(recordOp==='records'?d.rows[0]?.created_at:d.rows[0]?.last_at)}
 }
 for(let n=0;n<batch.length;n+=3)rows.push(...await Promise.all(batch.slice(n,n+3).map(load)))
 const data={rows,total:shops.length,page,pages}
 if(op!=='stats'||!rows.length)return data
 const today={total:0,pass:0,deny:0,error:0,issued:0},devices={total:0,online:0}
 const days=new Map()
 let cards=0
 for(const row of rows){
   for(const k of Object.keys(today))today[k]+=row.today[k]
   devices.total+=row.devices.total
   devices.online+=row.devices.online
   cards+=row.cards
   for(const day of row.days){
     const sum=days.get(day.date)||{date:day.date,pass:0,deny:0,error:0}
     for(const k of ['pass','deny','error'])sum[k]+=day[k]
     days.set(day.date,sum)
   }
   delete row.days
 }
 return {...data,today,devices,days:[...days.values()].sort((a,b)=>a.date.localeCompare(b.date)).slice(-14),cards,shops:rows.length}
}
// The upstream numeric ID can be recycled. Pin each approved assignment
// to its original website and external ID before returning any store data.
function rememberAssignments(store,site,all){
 const state=store.get(),known=state.verifyAssignments||[]
 const byId=new Map(all.map(m=>[m.id,m]))
 const pins=new Map(known.map(p=>[p.agencyId+'/'+p.id,p]))
 for(const a of [...(state.agencies||[]),...merchantAccounts(state)]){
   for(const id of a.shops){
     const m=byId.get(id),key=a.id+'/'+id
     if(m&&!pins.has(key))pins.set(key,{agencyId:a.id,id,site,external:m.external})
   }
 }
 if(pins.size!==known.length)store.save({...state,verifyAssignments:[...pins.values()]})
 return pins
}
function createVerify({store,demo,config,request=gateway()}){
 const current=()=>store.get().verifyLink??config
 const locks=new Set()
 return async function verify(user,op,b,check){
   const s=store.get(),admin=user.role==='admin',manager=user.grants.verify===2
  // An agent who was explicitly allowed to open merchants may inspect the
  // detailed data for the merchants created by that login. The shop filter
  // below still limits the result to that agent's own verified shops.
   const selfService=user.role==='agent'&&user.canOpenVerify===true
   allow(user.grants.verify>0&&!s.disabled.includes('verify'))
   const opening=op==='openMerchant'
   if(opening)allow(!demo&&(admin||user.role==='agent'&&user.agencyId&&user.canOpenVerify))
   else if(op!=='stats')allow(manager||selfService)
   const write=Object.hasOwn(operations,op)
   const csv=['recordsExport','membersExport'].includes(op)
   if(write||csv||op==='connect'||op==='disconnect')allow(admin&&!demo)
   ensure(tabs.includes(op)||opening||write||csv||['connect','disconnect'].includes(op),'无此功能',404)
   if(b.preview===true){
     allow(user.role!=='merchant')
     allow(!write&&!csv&&op!=='members'&&tabs.includes(op))
     return handle(s,user,op,b,null)
   }
   const saved=current()
   const scoped=!!user.agencyId,bound=scoped?verificationShops(s,user):[]
   const base={op,manager,detail:manager||selfService,admin,preview:false,scope:scoped?user.agencyName:'公司',updated:stamp(),shop:'',ids:[],choices:[],scopes:[],api:admin?root:undefined}
   if(scoped&&b.shop)allow(bound.includes(String(b.shop)))
   if(scoped&&!bound.length&&!opening)return {...base,status:'unbound',message:user.canOpenVerify?
     '点击「新增核验商户」开通第一家门店，无需填写商家 ID。':user.role==='agent'?
     '暂无本人创建且已获授权的核验商户。请在商户管理中新增，或联系管理员核对权限。':undefined}
   function guard(){
     check()
     if(scoped&&s!==store.get()){
       const currentShops=new Set(verificationShops(store.get(),user))
       ensure(bound.every(id=>currentShops.has(id)),'商户权限已变化，请刷新重试',409)
     }
     const now=current()
     ensure(saved?.token===now?.token&&saved?.enabled===now?.enabled,'接入设置发生变化，请刷新',409)
   }
   const audit=(action,ref='',link)=>{
     guard()
     const next=structuredClone(store.get())
     if(link)next.verifyLink=link
     next.logs.unshift({time:stamp(),by:user.name,action:'核验通 · '+action,ref})
     next.logs.length=Math.min(next.logs.length,10000)
     store.save(next)
   }
   if(op==='disconnect'){
     ensure(b.agree===true,'请确认断开连接')
     audit('断开网站接入','',{enabled:false})
     return {ok:true}
   }
   const token=op==='connect'&&typeof b.token==='string'&&b.token.trim()?b.token.trim():saved?.enabled&&saved.token
   if(!token||demo){
     ensure(tabs.includes(op),'请先配置并测试网站专用密钥')
     return {...base,status:'pending'}
   }
   const call=async(path,opts)=>{
     guard()
     const data=await request(token,path,opts)
     guard()
     return data
   }
   const bad=(status,message)=>({...base,status,message})
   try{
     const cap=await call('/capabilities')
     if(!Array.isArray(cap.scopes)||typeof cap.name!=='string'||typeof cap.all_sns!=='boolean')missing()
     const has=k=>cap.scopes.includes(k)
     const need=k=>ensure(has(k),'网站尚未获授权限 '+k,403)
     if(opening){
       need('merchants.read')
       need('merchants.write')
       return await openMerchant({store,operator:user,body:b,site:cap.name,call,locks,guard,need})
     }
     if(op==='connect'){
       need('merchants.read')
       if(token!==saved?.token||!saved?.enabled)audit('接入网站 · '+label(cap.name),'',{enabled:true,token})
       return {ok:true,name:label(cap.name)}
     }
     if(admin)Object.assign(base,{scopes:cap.scopes.filter(x=>typeof x==='string'),site:label(cap.name),all:cap.all_sns})
     base.canMembers=(manager||selfService)&&has('members')
     base.canBind=(admin||selfService)&&has('merchants.read')&&has('merchants.write')&&has('devices.bind')
     if(write){
       const key=op==='changePlatform'?'platform':String(b.external||b.sn||op)
       ensure(!locks.has(key),'相同目标正在处理，请稍后再试',409)
       locks.add(key)
       try{return await manage(op,b,{call,need,audit})}finally{locks.delete(key)}
     }
     if(!has('merchants.read')){
       if(csv)need('merchants.read')
       return bad('scope','请给网站开通商户查询权限。')
     }
     const f=filters(b)
     const all=(await directory(call,'/merchants')).map(m=>merchant(m,admin&&!scoped))
     if(new Set(all.map(m=>m.id)).size!==all.length||new Set(all.map(m=>m.external)).size!==all.length)missing()
     // Only the original management list can establish assignments. Never pin a directory row.
     const pins=rememberAssignments(store,cap.name,all)
     const sync=admin&&!scoped&&['all','selected'].includes(cap.merchant_sync)&&!csv
     const business=sync&&cap.sync_data===true
     if(admin&&!scoped){
       base.syncMode=['all','selected','none'].includes(cap.merchant_sync)?cap.merchant_sync:'unsupported'
       base.supportsSyncData=typeof cap.sync_data==='boolean'
       base.syncData=business
       base.managed=all.length
     }
     if(sync){
       const listed=await readSync(call,all)
       base.synchronized=listed.length
       base.aggregate=business&&cap.merchant_sync==='all'
       all.push(...listed.filter(m=>m.readOnly))
     }
     const secondary=user.role==='merchant'?agencyOf(s,user)?.creatorAgencyId:null
     const owners=user.role==='agent'?new Map(merchantAccounts(s).filter(m=>m.merchantType==='verify').map(m=>[m.shops[0],m.id])):null
     const merchants=all.filter(m=>{
       if(!scoped)return true
       const pinned=id=>{
         const pin=pins.get(id+'/'+m.id)
         return pin?.site===cap.name&&pin.external===m.external
       }
       return bound.includes(m.id)&&pinned(user.agencyId)&&(!secondary||pinned(secondary))&&(!owners||pinned(owners.get(m.id)))
     })
     const selection=String(b.shop||'')
   const single=['stats','records','temporary','members'].includes(op)||csv
     const aggregate=op==='stats'&&!selection&&base.aggregate
     const readable=merchants.filter(m=>!m.readOnly||business)
     const canCompare=admin&&!scoped&&!csv&&single&&readable.length>1&&!(op==='stats'&&base.aggregate)
     const grouped=canCompare&&!selection&&b.compare===true
     if(canCompare)base.canCompare=true
     const chosen=selection?merchants.find(m=>m.id===selection):(single&&!aggregate&&!grouped?readable[0]:null)
     if(scoped&&!merchants.length)return bad('unbound','请管理员核对网站授权和商家 ID。若商户编号已变更，请移除旧绑定后重新授权。')
     base.choices=merchants.map(({id,name,external,readOnly,syncId})=>({id,name,external,...(syncId?{syncId,readOnly:!!readOnly}:{})}))
     if(chosen?.readOnly)base.readOnly=true
     base.ids=merchants.map(m=>m.id)
     base.shop=chosen?.id||''
     if(selection&&(!chosen||b.syncId!=null&&b.syncId!==chosen.syncId&&!csv)){
       base.shop=''
       if(csv)allow(false)
       return bad('scope','商户授权或同步编号已变化，请重新选择商户。')
     }
     if(single&&!aggregate&&!grouped&&(!chosen||chosen.readOnly&&!business)){
       if(sync&&merchants.length)return bad('scope','当前只同步商户名单。请在综合平台的同步范围中开启只读业务数据。')
       if(csv)allow(false)
       return bad('empty','网站已连接，尚未授权门店。请在综合平台授权已有商户，或在这里开户。')
     }
     const scope=({devices:'devices.read',shops:'merchants.read',membersExport:'members',recordsExport:'records',temporary:'records'})[op]||op
     if(!has(scope)){
       if(csv)need(scope)
       return bad('scope','网站尚未获授权限 '+scope+'，请在综合平台的网站接入中勾选。')
     }
     let data
     if(grouped){
       data=await compareShops(call,readable,op,f,business)
       base.grouped=true
     }else if(op==='shops'){
       if(business&&has('devices.read')&&merchants.some(m=>m.readOnly)){
         const sns=await syncDevices(call,merchants)
         for(const m of merchants)if(m.readOnly)m.devices=sns.get(m.syncId).length
       }
       data=page(chosen?[chosen]:merchants,f)
     }
     else if(op==='devices'){
       const map=new Map(merchants.filter(m=>m.external).map(m=>[m.external,m]))
       const owned=(await directory(call,'/devices')).filter(d=>(d.external_id!=null&&map.get(d.external_id)?.external)||(!scoped&&d.external_id==null))
       const devices=new Map(owned.map(d=>[d.sn,d]))
       if(devices.size!==owned.length)missing()
       if(business){
         const synced=await syncDevices(call,merchants)
         for(const shop of merchants)for(const d of synced.get(shop.syncId)||[]){
           if(devices.has(d.sn)){
             if(devices.get(d.sn).external_id!==shop.external)missing()
           }else devices.set(d.sn,{...d,readOnly:true,owner:shop})
         }
       }
       const rows=[...devices.values()].filter(d=>!chosen||(d.readOnly?d.owner.id===chosen.id:!!chosen.external&&d.external_id===chosen.external)).map(d=>({
         name:label(d.name),active:d.active===true,sn:identifier(d.sn,true),status:online(d),last:time(d.last_seen_at),
         shop:d.owner?.name||map.get(d.external_id)?.name||'',shopId:d.owner?.id||map.get(d.external_id)?.id||'',
         external:d.readOnly?'':d.external_id||'',...(d.readOnly?{readOnly:true}:{})
       }))
       data=page(rows,f)
     }else{
       const useSync=aggregate||business&&chosen?.syncId&&!csv
       const path=useSync?'/merchant-sync':'/merchants/'+chosen.external
       const detail=useSync?null:(await call(path)).merchant
       const m=useSync?chosen:merchant(detail)
       if(!useSync&&(m.id!==chosen.id||m.external!==chosen.external))missing()
       const recordOp=['records','temporary'].includes(op)
       const kind=recordOp?'records':op.replace('Export','')
       if(kind!=='records')delete f.result
       if(op==='temporary')f.temporary='1'
       if(csv){
         ensure(selection&&b.agree===true,'请先选择商户并确认导出')
         delete f.page
         const result=await call(path+'/'+kind+'/export',{query:f,csv:true})
         audit(kind==='records'?'导出脱敏核验记录':'导出脱敏会员记录',chosen.external)
         return result
       }
       const d=useSync?await call(path,{query:{resource:kind,sync_id:chosen?.syncId,...(op==='stats'?{}:f)}}):
         await call(path+'/'+kind,op==='stats'?{}:{query:f})
       if(useSync&&(d.resource!==kind||d.sync_id!==(chosen?.syncId??null)||d.merchant_id!==(chosen?Number(chosen.id):null)))missing()
       if(aggregate){if(d.shops!==base.synchronized)missing()}
       else if(d.shop_id!=null&&String(d.shop_id)!==chosen.id||d.external_id!=null&&d.external_id!==chosen.external||d.shops>1)missing()
       if(op==='stats')data=summary(d)
       else{
         if(d.page!==f.page||d.rows.length>20||d.rows.some(x=>x.shop_id!=null&&String(x.shop_id)!==chosen.id||x.external_id!=null&&x.external_id!==chosen.external))missing()
         data=recordOp?list(op,{...d,rows:d.rows.map(x=>({...x,shop_name:m.name}))},'',f):members(d)
         for(const [i,row] of data.rows.entries()){
           if(admin&&!scoped&&op!=='temporary')Object.assign(row,reportInfo(d.rows[i],op))
           if(recordOp&&(!has('devices.read')||!cap.all_sns&&!useSync&&
               (!Array.isArray(detail.device_sns)||!detail.device_sns.includes(row.sn)))){
             row.sn='';row.device=''
           }
         }
       }
     }
     return {...base,status:'live',data}
   }catch(e){
     if(!tabs.includes(op)||e.status===401||e.status===409&&e.code==null)throw e
     const denied=e.status===403||['SCOPE_REQUIRED','MERCHANT_NOT_FOUND','MERCHANT_REMOVED','SN_NOT_ALLOWED'].includes(e.code)
     if(denied||e.code==='INVALID_TOKEN')Object.assign(base,{choices:[],ids:[],shop:'',scopes:[],canMembers:false})
     return bad(e.code==='INVALID_TOKEN'?'invalid':denied?'scope':'offline',e.status?e.message:'综合平台数据格式异常，请刷新后重试。')
   }
 }
}
module.exports={createVerify}
