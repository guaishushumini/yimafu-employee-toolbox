import {installVerifyTools} from './verify-tools.js'
import {$,app,api,actions,esc,icon,tile,btn,link,primary,badge,dialog,head,notice,table,empty,input,select,toast,submitters} from './ui.js'
const tabs={stats:['核验概览','LayoutDashboard'],records:['核验记录','ClipboardList'],temporary:['临时核验','ScanFace'],devices:['核验设备','ScanFace'],shops:['核验商家','Landmark'],members:['会员到访','UsersRound']}
const labels={pending:['待配置','尚未接入综合平台，可先使用示例数据。'],invalid:['密钥失效','请管理员更新网站密钥。'],empty:['已连接 · 待授权','暂无授权商户。'],scope:['等待商家授权','接口尚未确认数据归属，暂不展示跨商家数据。'],offline:['同步未完成','暂时无法获取核验数据，请重试或联系管理员。'],unbound:['待绑定商家','请联系管理员，在代理商管理中绑定综合平台商家 ID。'],sample:['示例数据','示例仅供体验，不计入正式统计。'],live:['已连接','数据来自易码付综合平台。']}
const initial=()=>({op:'stats',preview:false,page:1,shop:'',q:'',result:'',date_from:'',date_to:''})
let filter=initial(),owner='',v,serial=0,pending=0
const active=()=>app.phone?app.view==='verify':app.page==='verify'
export async function loadVerify(){
 if(owner!==app.home.user.id){owner=app.home.user.id;filter=initial();v=null}
 // Agents allowed to open merchants can also inspect the detailed data for
 // the merchants they created. Accounts without that flag stay on overview.
 if(app.home.grants.verify===1&&!app.home.user.canOpenVerify)filter.op='stats'
 const seq=++serial
 pending++
 try{
   const syncId=filter.shop&&!filter.preview?v?.choices?.find(m=>m.id===filter.shop)?.syncId:undefined
   const res=await api('verify/'+filter.op,{...filter,syncId,compare:true})
   if(seq!==serial||!res)return false
   v=res;filter.shop=res.shop
   return true
 }finally{pending--}
}
const num=n=>n==null?'—':n.toLocaleString('zh-CN')
function stats(d){
 const today=d?.today
 const cards=[['今日核验',today?.total,'ScanFace','blue'],['核验通过',today?.pass,'CircleCheck','teal'],['禁止通行',today?.deny,'ShieldAlert','rose'],['核验异常',today?.error,'TriangleAlert','orange']]
 const activity=[['今日开卡',today?.issued,'IdCard'],['在线设备',d?d.devices.online+' / '+d.devices.total:null,'Laptop'],['核验商家',d?.shops,'Landmark'],['累计会员卡',d?.cards,'WalletCards'],['刷脸会员',d?.members,'UsersRound']]
 if(v.grouped)activity.pop()
 const days=d?.days||[]
 const max=Math.max(1,...days.map(x=>x.pass+x.deny+x.error))
 const trend=days.length?`<div class="vf-chart">${days.map(x=>`<div class="vf-day" title="${x.date}　通过 ${x.pass}　禁止 ${x.deny}　异常 ${x.error}"><div><b>${num(x.pass+x.deny+x.error)}</b><span class="vf-error-bar" style="height:${x.error/max*78}%"></span><i style="height:${x.deny/max*78}%"></i><em style="height:${x.pass/max*78}%"></em></div><small>${x.date.slice(5).replace('-','/')}</small></div>`).join('')}</div>`:
 `<div class="vf-empty">${icon('Activity',32)}<b>${d?'暂无趋势数据':labels[v.status][0]}</b><small>${d?'有记录后将在此显示。':esc(v.message||labels[v.status][1])}</small></div>`
 return '<div class="vf-metrics">'+cards.map(([t,n,ic,c])=>`<div class="box acc-metric">${tile(ic,c,23)}<div><small>${t}</small><strong>${num(n)}</strong></div></div>`).join('')+'</div>'+
 '<div class="vf-split"><section class="box">'+head('近 14 天核验趋势','<div class="vf-legend"><i></i>通过<i></i>禁止<i></i>异常</div>')+trend+'</section>'+
 '<section class="box">'+head('运营概况')+'<div class="vf-state">'+activity.map(([t,n,ic])=>`<div>${icon(ic,18)}${t}<b>${num(n)}</b></div>`).join('')+'</div></section></div>'
}
const admin=()=>app.home.user.role==='admin'&&!app.phone&&!app.home.demo&&!v.preview
const can=key=>admin()&&v.scopes?.includes(key)
function groupedRows(op,d){
 const jump=(id,title,tab)=>link('vfDrill',title,tab+'/'+id)
 const name=r=>'<b>'+esc(r.name)+'</b>'+(r.readOnly?'<small class="acc-sub">同步只读</small>':!r.active?'<small class="acc-sub">已停用</small>':'')
 if(op==='stats'){
   return table(['核验门店','今日核验','通过 / 禁止 / 异常','在线设备','累计会员卡','刷脸会员','操作'],d.rows.map(r=>[
     name(r),num(r.today.total),[r.today.pass,r.today.deny,r.today.error].join(' / '),
     r.devices.online+' / '+r.devices.total,num(r.cards),num(r.members),
     '<div class="actions">'+jump(r.id,'概览','stats')+(can('records')?jump(r.id,'记录','records'):'')+(v.canMembers?jump(r.id,'会员','members'):'')+'</div>'
   ]))
 }
 const records=['records','temporary'].includes(op)
 return table(['核验门店',records?'核验记录数':'会员条目数',records?'最近核验':'最近到访','操作'],d.rows.map(r=>[
   name(r),'<b>'+num(r.total)+'</b>',esc(r.last),jump(r.id,records?'查看记录':'查看会员',op)
 ]))
}
function panel(op,d){
 const mock=v.status==='sample',isRecord=['records','temporary'].includes(op),isReport=isRecord||op==='members'
 const cols={records:['核验时间','商家','设备','设备 SN','核验结果','会员卡'],temporary:['核验时间','商家','设备 / SN','核验结果','是否满18岁'],devices:['设备 SN','名称','所属商家','状态','最近在线'],shops:mock?['商家 ID','名称','状态','设备','会员卡','刷脸会员','最低年龄']:['商家 ID','外部编号','名称','状态','授权设备','自动开卡','最低年龄'],members:['会员标识','开卡状态','到访次数','通过','禁止','首次到访','最近到访']}
 const pair=(title,sub)=>'<span>'+esc(title||'—')+'</span>'+(sub?'<small class="acc-sub">'+esc(sub)+'</small>':'')
 const mark=t=>badge(t,['在线','通过','启用','已开卡'].includes(t)?'teal':['禁止','已停用','停用'].includes(t)?'rose':t==='异常'?'orange':'gray')
 const edit=admin()&&!isReport&&op!=='stats'
 const extended=v.admin&&!mock
 if(extended&&op==='records')cols.records=['核验时间 / 编号','商家','设备 / SN','会员 / 姓名','年龄 / 门槛','核验结果','会员卡']
 if(extended&&op==='members')cols.members=['会员 / 姓名','年龄','开卡状态 / 时间','到访次数','通过','禁止','最近结果','首次到访','最近到访']
 if(extended&&op==='shops')cols.shops=['商家 ID','名称 / 手机尾号','外部编号 / 同步编号','状态','授权设备','自动开卡','最低年龄']
 if(edit)cols[op].push('操作')
 const rows=v.grouped?d.rows:(d?.rows||[]).map((r,i)=>{
   const age=r.age==null?'—':r.age+' 岁'
   if(op==='temporary')return [esc(r.time),esc(r.shop),pair(r.device,r.sn),mark(r.result),mark(r.adultCheck)]
   if(extended&&op==='records')return [pair(r.time,r.recordId&&'#'+r.recordId),esc(r.shop),pair(r.device,r.sn),pair(r.code,r.maskedName),pair(age,r.ageCheck),mark(r.result),mark(r.card)]
   if(extended&&op==='members')return [pair(r.code,r.maskedName),age,mark(r.card)+(r.cardAt==='—'?'':'<small class="acc-sub">'+esc(r.cardAt)+'</small>'),r.visits,r.pass,r.deny,mark(r.lastResult),esc(r.first),esc(r.last)]
   if(op==='records')return [esc(r.time),esc(r.shop),esc(r.device),esc(r.sn||'—'),mark(r.result),mark(r.card)]
   if(op==='members')return [esc(r.code),mark(r.card),r.visits,r.pass,r.deny,esc(r.first),esc(r.last)]
   const cells=op==='devices'?[esc(r.sn),esc(r.name),esc(r.shop||'未绑定'),mark(r.status),esc(r.last)]:
    mock?[esc(r.id),esc(r.name),mark(r.status),r.devices,r.cards,r.members,r.age+' 岁']:
    extended?[esc(r.id),pair(r.name,r.phoneTail&&'尾号 '+r.phoneTail),pair(r.external,r.syncId&&'同步 #'+r.syncId),mark(r.status),r.devices??'—',r.card?'开启':'关闭',r.age+' 岁']:
    [esc(r.id),esc(r.external||'—'),esc(r.name),mark(r.status),r.devices??'—',r.card?'开启':'关闭',r.age+' 岁']
   if(edit)cells.push('<div class="actions wrap">'+(r.readOnly?badge('同步只读','blue'):link('vfDetails','管理',i))+
     (op==='shops'&&(!r.readOnly||v.syncData)&&can('stats')?link('vfShopStats','概览',r.id):'')+'</div>')
   return cells
 })
 const f=filter
 const tools=`<form class="vf-tools" data-form="vfSearch">${input('q',op==='shops'?(extended?'名称、编号或手机尾号':'名称或商户编号'):op==='members'?'姓名或编号尾号':isRecord?'设备名称或 SN':'商家、设备名称或 SN',64,f.q,'aria-label="搜索"')}${isRecord?select('result',[['','全部结果'],['pass','通过'],['deny','禁止'],['error','异常']],f.result):''}${isReport?'<input type="date" name="date_from" aria-label="开始日期" value="'+f.date_from+'"><input type="date" name="date_to" aria-label="结束日期" value="'+f.date_to+'">':''}<button class="btn primary">${icon('Search')}查询</button>${btn('vfTab','重置','','btn',op)}</form>`
 return '<section class="box list">'+head(v.grouped?'按门店查看'+(op==='stats'?'核验数据':tabs[op][0]):tabs[op][0],d?'<div class="actions"><small>共 '+num(d.total)+(v.grouped?' 家':' 条')+'</small>'+((op==='records'||op==='members')&&admin()&&!v.grouped&&!v.readOnly&&d.total?link('vfExport','导出脱敏 CSV',op,'Download'):'')+'</div>':'')+
  (d?(op==='stats'?'':tools)+(rows.length?v.grouped?groupedRows(op,d):table(cols[op],rows):empty('没有符合条件的数据'))+
  `<div class="row pager"><small>第 ${d.page} / ${d.pages} 页</small><div class="actions">${btn('vfPage','上一页','','btn',-1,d.page===1?'disabled':'')+btn('vfPage','下一页','','btn',1,d.page>=d.pages?'disabled':'')}</div></div>`:
  empty(labels[v.status][0],esc(v.message||labels[v.status][1])))+'</section>'
}
export function verifyPage(){
 const [status,desc]=labels[v.status]
 const multi=['shops','devices'].includes(v.op)
 if(app.home.user.role==='merchant'&&!v.data&&!v.message)v.message='暂无可用核验数据，请联系服务商核对商户绑定和业务接入。'
 const choices=(v.choices||[]).map(r=>[r.id,r.name+' · '+(r.readOnly?'同步只读 #'+r.syncId:r.external)])
 if(multi)choices.unshift(['','全部授权范围'])
 if(v.op==='stats'&&v.aggregate)choices.unshift(['','全部商户汇总'])
 if(v.canCompare)choices.unshift(['','按门店汇总'])
 else if(!multi&&!v.shop&&!(v.op==='stats'&&v.aggregate))choices.unshift(['','请选择门店'])
 const syncLabel=v.syncMode==='all'?'全部商户':'指定商户'
 const syncHint=v.synchronized!=null?syncLabel+' '+v.synchronized+' 家 · '+(v.syncData?'业务只读':'仅名单')+' · 管理 '+v.managed+' 家':(v.managed??v.ids.length)+' 家管理授权 · '+(v.syncMode==='unsupported'?'当前版本仅支持管理门店':'同步未开启')
 const scopeHint=v.admin&&v.synchronized!=null&&!v.syncData?
   notice(v.supportsSyncData?'当前仅同步商户名单。要查看只读门店的统计和明细，请在综合平台开启「只读同步业务数据」。':'综合平台当前版本只支持名单同步，统计和明细仅覆盖已授权管理的门店。'):''
 const ctl=v.ids.length&&!v.preview?select('vfShop',choices,v.shop,'aria-label="选择商家"'):''
 const more=(app.home.user.canOpenVerify&&!app.home.demo&&!v.preview?primary('vfOpenMerchant','新增核验商户'):'')+
  (can('merchants.write')?primary('vfCreate','开户绑机'):'')+(can('devices.write')?btn('vfRegister','设备入库','ScanLine'):'')+(can('devices.bind')?btn('vfAttach','绑定设备','Link'):'')
 return `<div class="vf-page"><section class="vf-hero"><div class="vf-copy"><div class="actions"><h1>易码付核验通</h1><span class="vf-dot vf-${v.status}">${status}</span></div>
 <p>${v.preview?desc:v.admin&&v.site?'已接入 '+esc(v.site)+'　·　'+syncHint:'蜻蜓刷脸核验　·　门店设备与会员数据'}</p>
 <div class="actions wrap">${v.preview?btn('vfSample','退出示例','ArrowLeft'):app.home.user.role!=='merchant'&&!v.data&&v.op!=='members'?btn('vfSample','体验示例','FlaskConical'):''}${btn('vfRefresh','刷新','RefreshCw','btn vf-ghost')}${app.home.user.role==='admin'&&!app.phone?btn('vfInfo',admin()?'接入设置':'接入说明','Settings2','btn vf-ghost'):''}</div></div>
 <img src="/assets/verify.svg" alt=""></section>
 ${more?'<div class="actions wrap vf-admin">'+more+'</div>':''}
 <div class="vf-bar"><div class="vf-tabs">${Object.entries(tabs).filter(([k])=>k==='stats'||v.detail&&(k!=='members'||v.canMembers)).map(([k,[t,ic]])=>btn('vfTab',t,ic,k===v.op?'selected':'',k)).join('')}</div>
 <div class="actions wrap"><small>${esc(v.scope==='公司'?'公司范围':v.scope)}${v.preview?' · 体验模式':v.status==='live'?' · '+v.updated+(v.admin?' · 每分钟刷新':''):''}</small>${ctl}</div></div>
 ${scopeHint}${v.grouped&&v.data.pages>1?notice('本页展示第 '+v.data.page+' 页门店的数据，翻页可查看其他门店。'):''}
 ${v.op==='stats'?stats(v.data):''}${v.op!=='stats'||v.grouped?panel(v.op,v.data):''}
 <small class="vf-foot">${icon('LockKeyhole',14)}${v.status==='sample'?'当前为示例数据，未读取真实会员资料。':v.detail?'仅查看授权范围内的数据。核验操作由门店设备发起。':'当前账号可查看核验概览。'}</small></div>`
}
async function update(patch){
 const previous=filter
 const request=filter={...filter,...patch}
 try{
   if(!await loadVerify())return
   const el=$('.vf-page')
   if(active()&&el)el.outerHTML=verifyPage()
 }catch(err){if(filter===request)filter=previous;throw err}
}
actions.vfDrill=id=>{
 const [op,shop]=id.split('/')
 return update({...(op===v.op?{}:initial()),op,shop,page:1})
}
actions.vfShopStats=shop=>update({...initial(),shop})
actions.vfTab=op=>update({...initial(),op,preview:v.preview,shop:op===v.op||['stats','records','temporary','members'].includes(op)?v.shop:''})
actions.vfSample=()=>update({...initial(),op:v.op,preview:!v.preview,shop:v.shop})
actions.vfPage=n=>update({page:filter.page+Number(n)})
actions.vfRefresh=()=>update({})
async function refreshSync(){
 if(document.hidden||pending||!active()||!v?.admin||v.preview||!app.home?.user||
    owner!==app.home.user.id||!$('.vf-page')||$('dialog[open]')||$('.vf-tools:focus-within'))return
 const draft=$('.vf-tools')
 if(draft&&[...new FormData(draft)].some(([k,val])=>val!==(filter[k]||'')))return
 const page=$('.vf-page'), before=v
 try{await update({})}catch(e){
   if(e.stale)return
   if(e.status===401)return actions.logout()
   if(v===before&&page.isConnected&&active()){
     v={...v,data:null,choices:[],ids:[],shop:'',status:'offline',message:'自动刷新失败，请重新连接后重试。'}
     page.outerHTML=verifyPage()
   }
 }
}
setInterval(refreshSync,60000)
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshSync()})
submitters.vfSearch=b=>update({q:b.q,result:b.result||'',date_from:b.date_from||'',date_to:b.date_to||'',page:1})
document.addEventListener('change',e=>{if(e.target.name==='vfShop')update({shop:e.target.value,page:1}).catch(err=>toast(err.message))})
installVerifyTools(()=>v,()=>filter,can,async(reset=false,shop='')=>update(reset?{...initial(),shop}:{}))
