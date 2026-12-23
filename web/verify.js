import {$,app,api,actions,esc,icon,tile,btn,link,primary,badge,dialog,head,notice,table,empty,input,select,toast,submitters} from './ui.js'
const tabs={stats:['核验概览','LayoutDashboard'],records:['核验记录','ClipboardList'],devices:['核验设备','ScanFace'],shops:['核验商家','Landmark']}
const labels={pending:['等待 API 接入','综合平台尚未连接。可先用示例数据体验核验流程。'],scope:['等待商家授权','接口尚未确认数据归属，暂不展示跨商家数据。'],offline:['同步未完成','暂时无法获取核验数据，请重试或联系管理员。'],unbound:['待绑定商家','请联系管理员，在代理商管理中绑定综合平台商家 ID。'],sample:['示例数据','示例仅供体验，不计入正式统计。'],live:['已连接','数据来自易码付综合平台。']}
const initial=()=>({op:'stats',preview:false,page:1,shop:'',q:'',result:'',date_from:'',date_to:''})
let filter=initial(),owner='',v,serial=0
const active=()=>app.phone?app.view==='verify':app.page==='verify'
export async function loadVerify(){
 if(owner!==app.home.user.id){owner=app.home.user.id;filter=initial()}
 if(app.home.grants.verify===1)filter.op='stats'
 const seq=++serial
 const res=await api('verify/'+filter.op,filter)
 if(seq===serial){v=res;filter.shop=res.shop}
}
const num=n=>n==null?'—':n.toLocaleString('zh-CN')
function stats(d){
 const today=d?.today
 const cards=[['今日核验',today?.total,'ScanFace','blue'],['核验通过',today?.pass,'CircleCheck','teal'],['禁止通行',today?.deny,'ShieldAlert','rose'],['核验异常',today?.error,'TriangleAlert','orange']]
 const activity=[['今日开卡',today?.issued,'IdCard'],['在线设备',d?d.devices.online+' / '+d.devices.total:null,'Laptop'],['核验商家',d?.shops,'Landmark'],['累计会员卡',d?.cards,'WalletCards'],['刷脸会员',d?.members,'UsersRound']]
 const days=d?.days||[]
 const max=Math.max(1,...days.map(x=>x.pass+x.deny))
 const trend=days.length?`<div class="vf-chart">${days.map(x=>`<div class="vf-day" title="${x.date}　通过 ${x.pass}　禁止 ${x.deny}"><div><b>${num(x.pass+x.deny)}</b><i style="height:${x.deny/max*78}%"></i><em style="height:${x.pass/max*78}%"></em></div><small>${x.date.slice(5).replace('-','/')}</small></div>`).join('')}</div>`:
 `<div class="vf-empty">${icon('Activity',32)}<b>${d?'暂无趋势数据':labels[v.status][0]}</b><small>${d?'有记录后将在此显示。':labels[v.status][1]}</small></div>`
 return '<div class="vf-metrics">'+cards.map(([t,n,ic,c])=>`<div class="box acc-metric">${tile(ic,c,23)}<div><small>${t}</small><strong>${num(n)}</strong></div></div>`).join('')+'</div>'+
 '<div class="vf-split"><section class="box">'+head('近 14 天核验趋势','<div class="vf-legend"><i></i>通过<i></i>禁止</div>')+trend+'</section>'+
 '<section class="box">'+head('运营概况')+'<div class="vf-state">'+activity.map(([t,n,ic])=>`<div>${icon(ic,18)}${t}<b>${num(n)}</b></div>`).join('')+'</div></section></div>'
}
function panel(op,d){
 const cols={records:['核验时间','商家','设备','设备 SN','核验结果','会员卡'],devices:['设备 SN','名称','所属商家','状态','最近在线'],shops:['商家 ID','名称','状态','设备','会员卡','刷脸会员','最低年龄']}
 const mark=t=>badge(esc(t),['在线','通过','启用'].includes(t)?'teal':['禁止','已停用','停用'].includes(t)?'rose':t==='异常'?'orange':'gray')
 const rows=(d?.rows||[]).map(r=>op==='records'?[esc(r.time),esc(r.shop),esc(r.device),esc(r.sn),mark(r.result),esc(r.card)]:op==='devices'?[esc(r.sn),esc(r.name),esc(r.shop||'未绑定'),mark(r.status),esc(r.last)]:[esc(r.id),esc(r.name),mark(r.status),r.devices,r.cards,r.members,r.age+' 岁'])
 const f=filter
 const tools=`<form class="vf-tools" data-form="vfSearch">${input('q',op==='shops'?'搜索商家':'商家、设备名称或 SN',60,f.q,'aria-label="搜索"')}${op==='records'?select('result',[['','全部结果'],['pass','通过'],['deny','禁止'],['error','异常']],f.result)+'<input type="date" name="date_from" aria-label="开始日期" value="'+f.date_from+'"><input type="date" name="date_to" aria-label="结束日期" value="'+f.date_to+'">':''}<button class="btn primary">${icon('Search')}查询</button>${btn('vfTab','重置','','btn',op)}</form>`
 return '<section class="box list">'+head(tabs[op][0],d?'<small>共 '+num(d.total)+' 条</small>':'')+
  (d?tools+(rows.length?table(cols[op],rows):empty('没有符合条件的数据'))+
  `<div class="row pager"><small>第 ${d.page} / ${d.pages} 页</small><div class="actions">${btn('vfPage','上一页','','btn',-1,d.page===1?'disabled':'')+btn('vfPage','下一页','','btn',1,d.page>=d.pages?'disabled':'')}</div></div>`:
  empty(labels[v.status][0],labels[v.status][1]))+'</section>'
}
export function verifyPage(){
 const [status,desc]=labels[v.status]
 const ctl=v.ids.length&&!v.preview?select('vfShop',v.ids.map(x=>[x,'商家 ID '+x]),v.shop,'aria-label="选择商家"'):''
 return `<div class="vf-page"><section class="vf-hero"><div class="vf-copy"><div class="actions"><h1>易码付核验通</h1><span class="vf-dot vf-${v.status}">${status}</span></div>
 <p>${v.preview?desc:'蜻蜓刷脸核验　·　门店设备与会员数据'}</p>
 <div class="actions wrap">${v.preview?btn('vfSample','退出示例','ArrowLeft'):!v.data?btn('vfSample','体验示例','FlaskConical'):''}${btn('vfRefresh','刷新','RefreshCw','btn vf-ghost')}${app.home.user.role==='admin'?btn('vfInfo','接入说明','Link','btn vf-ghost'):''}</div></div>
 <img src="/assets/verify.svg" alt=""></section>
 <div class="vf-bar"><div class="vf-tabs">${Object.entries(tabs).filter(([k])=>k==='stats'||v.manager).map(([k,[t,ic]])=>btn('vfTab',t,ic,k===v.op?'selected':'',k)).join('')}</div>
 <div class="actions"><small>${esc(v.scope==='公司'?'公司范围':v.scope)}${v.preview?' · 体验模式':v.status==='live'?' · '+v.updated:''}</small>${ctl}</div></div>
 ${v.op==='stats'?stats(v.data):panel(v.op,v.data)}
 <small class="vf-foot">${icon('LockKeyhole',14)}${v.status==='sample'?'当前为示例数据，未读取真实会员资料。':v.manager?'仅查看授权范围内的数据。核验操作由门店设备发起。':'当前账号可查看核验概览。'}</small></div>`
}
async function update(patch){
 const previous=filter
 filter={...filter,...patch}
 try{
   await loadVerify()
   const el=$('.vf-page')
   if(active()&&el)el.outerHTML=verifyPage()
 }catch(err){filter=previous;throw err}
}
actions.vfTab=op=>update({...initial(),op,preview:v.preview,shop:v.shop})
actions.vfSample=()=>update({...initial(),op:v.op,preview:!v.preview,shop:v.shop})
actions.vfPage=n=>update({page:filter.page+Number(n)})
actions.vfRefresh=()=>update({})
submitters.vfSearch=b=>update({q:b.q,result:b.result||'',date_from:b.date_from||'',date_to:b.date_to||'',page:1})
document.addEventListener('change',e=>{if(e.target.name==='vfShop')update({shop:e.target.value,page:1}).catch(err=>toast(err.message))})
actions.vfInfo=()=>dialog('综合平台接入说明',notice(labels[v.status][1])+table(['数据','综合平台接口'],Object.entries(tabs).map(([k,[s]])=>[s,'GET /api/fv/'+k]))+'<p>后台通过服务端连接综合平台。代理商按绑定商家查询，统计和记录需要接口确认商家 ID。</p><p>接口凭证由服务端配置。页面不接收支付宝密钥、设备凭证或个人证件。</p>',btn('close','知道了'))
