import {$,app,actions,api,esc,icon,btn,link,dialog,toast,fail,table,select} from './ui.js'
import {skyline,instrument,wings,medal} from './battle-art.js'
import {installManager} from './battle-manage.js'

const call=(op,data)=>api('battle/'+op,data)
const hues=['#4aeaff','#52f1c7','#ffcb70','#9c9dff','#ff9dc6','#94f599','#85c6ff','#ff9e84']
const num=v=>v.toLocaleString('zh-CN',{maximumFractionDigits:2})
const pct=(n,d)=>d?100*n/d:0
const pad=n=>String(n).padStart(2,'0')
const short=n=>n>=100000000?num(n/100000000)+'亿':n>=10000?num(n/10000)+'万':num(n)
const display=(n,unit)=>{
 const full=num(n)
 if(full.length+unit.length<=9||n<10000)return full
 return /^[亿万]/.test(unit)?full:short(n)
}
const rankArrow='<svg class="ic" width="17" height="17" viewBox="0 0 24 24"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg>'
const clock=new Intl.DateTimeFormat('zh-CN',{hourCycle:'h23',timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit',second:'2-digit'})
let info,selected='',idx=0,rank='amount',range=7,tp=0,pp=0,news=0,rotate=false,checkTimer,clockTimer,rotateTimer,loadId=0,updated=''
const now=()=>clock.format(new Date())
const current=()=>info.board
const m=()=>current().metrics[idx]
const live=()=>!!$('#battle')
const getPage=()=>({info,idx,board:current()})
const resetPages=()=>{tp=0;pp=0;news=0}
const teamSort=(a,b)=>rank==='amount'?b.values[idx]-a.values[idx]||a.name.localeCompare(b.name,'zh'):b.values[idx]/b.targets[idx]-a.values[idx]/a.targets[idx]||b.values[idx]-a.values[idx]
const peopleSort=(a,b)=>b.values[idx]-a.values[idx]||a.member.localeCompare(b.member,'zh')
const phase=()=>{
 const c=current()
 return info.today<c.start?'即将开始':info.today>c.end?'已结束':info.today===c.end?'最后一天':'进行中'
}
export async function loadBattle(id=selected,force=false){
 const seq=++loadId
 const next=await call('view',{id})
 if(seq!==loadId||!['battle','campaigns'].includes(app.page))return false
 const changed=force||!info||info.today!==next.today||info.board.id!==next.board.id||info.board.version!==next.board.version||JSON.stringify(info.list)!==JSON.stringify(next.list)||info.manager!==next.manager
 if(!info||next.board.id!==info.board.id||JSON.stringify(info.board.metrics)!==JSON.stringify(next.board.metrics)||force){
   idx=next.board.primary;rank=next.board.rank;resetPages();rotate=false
 }
 selected=next.board.id
 info=next;updated=now()
 if($('#checkedAt'))$('#checkedAt').textContent=updated+' 已同步'
 return changed
}
export function leaveBattle(){
 clearInterval(checkTimer);clearInterval(clockTimer);clearInterval(rotateTimer);loadId++
 if(live()&&document.fullscreenElement)document.exitFullscreen().catch(()=>{})
}
function title(t,action=''){
 return `<div class="b-head"><h2>${esc(t)}</h2>${action}</div>`
}
function pages(act,page,total,limit){
 if(total<=limit)return ''
 const n=Math.ceil(total/limit)
 return `<div class="bpages">${btn(act,'','ChevronLeft','bp',-1)}<span>${page+1} / ${n}</span>${btn(act,'','ChevronRight','bp',1)}</div>`
}
function spark(data,color,i){
 const max=Math.max(...data,1),min=Math.min(...data,0)
 const pts=data.map((v,j)=>[j*120/Math.max(1,data.length-1),37-(v-min)/(max-min)*31])
 if(pts.length<2)return ''
 const groups=[]
 pts.forEach((p,j)=>{
   if(data[j]==null)return
   if(data[j-1]==null)groups.push([])
   groups.at(-1).push(p)
 })
 const marks=groups.map(points=>{
   const line=points.map(a=>a.join(',')).join(' '),[x,y]=points.at(-1)
   return `<polygon points="${points[0][0]},42 ${line} ${x},42" fill="url(#spark${i})"/><polyline points="${line}" fill="none" stroke="${color}" stroke-width="2.1" stroke-linejoin="round"/><circle cx="${x}" cy="${y}" r="3" fill="${color}"/>`
 }).join('')
 return `<svg class="spark" viewBox="0 0 120 42" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="spark${i}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${color}" stop-opacity=".36"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
 ${marks}</svg>`
}
function metrics(){
 const c=current(),total=c.metrics.length
 return `<div class="metricrail mcount${Math.min(total,4)}">${c.metrics.map((metric,i)=>{
   const value=c.totals[i]
   return `<button data-act="bmetric" data-id="${i}" aria-pressed="${i===idx}" class="bindicator ${i===idx?'selected':''}" style="--h:${hues[i]}"><div><span>${esc(metric.name)}</span>
   <div class="bvalue" style="--scale:${Math.min(1,8/(display(value,metric.unit).length+metric.unit.length))}" title="${num(value)}"><b class="digits">${display(value,metric.unit)}</b><small>${esc(metric.unit)}</small></div></div>
   <div class="bspark"><span>今日 <b>${c.trend.at(-1)?.date===info.today&&c.trend.at(-1).reported?'+'+short(c.added[i]):'—'}</b></span>${spark(c.trend.slice(-14).map(d=>d.reported?d.values[i]:null),hues[i],i)}</div></button>`
 }).join('')}</div>`
}
function gauge(){
 const c=current(),total=c.totals[idx],target=c.targets[idx],rate=pct(total,target)
 const label=rate>9999?short(rate):rate.toFixed(1)
 const stats=[['战役目标',target],['累计完成',total],[total>target?'超出目标':'还需完成',Math.abs(target-total)]]
 return `<section class="gauge">${skyline()}<div class="dialwrap">${instrument(rate)}
 <div class="dialcopy"><span>${esc(m().name)}</span><strong class="digits" style="--shrink:${Math.min(1,5/label.length)}">${label}<small>%</small></strong><span>目标完成率</span></div></div>
 <div class="targetrow">${stats.map(([l,v])=>`<div style="--scale:${Math.min(1,10/(display(v,m().unit).length+m().unit.length))}" title="${num(v)} ${esc(m().unit)}"><span>${l}</span><div><b class="digits">${display(v,m().unit)}</b><small>${esc(m().unit)}</small></div></div>`).join('')}</div></section>`
}
function teams(){
 const arr=[...current().teams].sort(teamSort)
 tp%=Math.ceil(arr.length/8)
 const action=`<div class="bseg">${['amount','rate'].map((r,i)=>btn('bsort',i?'完成率':'完成量','',rank===r?'on':'',r)).join('')}</div>`
 return title('战队排行榜',action)+`<div class="bkey"><span>名次　战队</span><span>完成量 / 目标（${esc(m().unit)}）</span></div><div class="teamlist">${arr.slice(tp*8,tp*8+8).map((t,j)=>{
   const pos=j+tp*8+1,val=t.values[idx],target=t.targets[idx],rate=pct(val,target)
   return `<button title="${esc(t.name)}　${num(val)} / ${num(target)} ${esc(m().unit)}" class="bteam place${pos}" data-act="bteam" data-id="${current().teams.indexOf(t)}"><span class="place digits">${pad(pos)}</span>
     <span class="bteaminfo"><span class="bteamline"><b>${esc(t.name)}</b><span class="tnum"><strong class="digits">${short(val)}</strong> / ${short(target)}</span></span>
       <span class="bteamline"><span class="bartrack"><i style="width:${Math.min(100,rate)}%"></i></span><span class="tpercent">${rate.toFixed(1)}%</span></span></span></button>`
 }).join('')}</div><div class="btotal"><span>${arr.length} 支战队　已达标 <b>${arr.filter(t=>t.values[idx]>=t.targets[idx]).length}</b> 支</span>${pages('bteamPage',tp,arr.length,8)||link('ballTeams','全部战队','','ArrowUpRight')}</div>`
}
function people(){
 const list=[...current().members].sort(peopleSort)
 const n=Math.max(1,Math.ceil((list.length-3)/3));pp%=n
 return title('个人英雄榜',link('ballPeople','完整榜单','','ChevronRight'))+
  (list.length?`<div class="podium">${[1,0,2].map(i=>{
    const p=list[i]
    return p?`<button class="winner top${i}" data-act="bmember" data-id="${current().members.indexOf(p)}">${medal(i)}<b>${esc(p.member)}</b><small>${esc(p.team)}</small><strong class="digits">${short(p.values[idx])}</strong></button>`:'<span></span>'
  }).join('')}</div>
  <div class="others">${list.slice(3+pp*3,6+pp*3).map((p,i)=>`<button data-act="bmember" data-id="${current().members.indexOf(p)}"><em>${pad(4+i+pp*3)}</em><b>${esc(p.member)}</b><span>${esc(p.team)}</span><strong class="digits">${short(p.values[idx])}</strong></button>`).join('')}</div>
  <div class="btotal"><span>共 ${list.length} 人 · ${esc(m().unit)}</span>${pages('bpp',pp,list.length-3,3)}</div>`:blank('暂无成员上报'))
}
const blank=t=>`<div class="blank">${icon('Activity',28)}${t}</div>`
function newsPanel(){
 const rows=current().latest
 news%=Math.ceil(rows.length/4)||1
 return title('最新战报',pages('bnews',news,rows.length,4))+
  (rows.length?`<div class="dispatches">${rows.slice(4*news,4*news+4).map(r=>`<div><time>${r.date.slice(5).replace('-','/')}</time><span>${esc(r.team)}</span><b>${esc(r.member)}</b><strong>+${display(r.values[idx],m().unit)}<small> ${esc(m().unit)}</small></strong></div>`).join('')}</div>`:blank('暂无战报'))
}
function trend(){
 const c=current(),rows=c.trend.slice(-range)
 const head=title('每日新增趋势',`<div class="bseg">${[7,14,30].map(v=>btn('brange',v+'天','',range===v?'on':'',v)).join('')}</div>`)
 if(!rows.some(r=>r.reported))return head+blank(c.rowCount?'所选时段暂无战报':'等待战报数据')
 const raw=Math.max(...rows.map(r=>r.values[idx]),.04),base=10**Math.max(-2,Math.floor(Math.log10(raw/4))-1),step=Math.ceil(raw/4/base)*base
 const x=i=>rows.length===1?313:75+i*505/(rows.length-1)
 const y=v=>163-v/step*35
 const points=rows.map((r,i)=>[x(i),y(r.values[idx])])
 let area='',grid='',line='',prior=null
 for(const [i,r] of rows.entries()){
   const [X,Y]=points[i]
   if(!r.reported){prior=null;continue}
   if(!prior)line+='M'+X+' '+Y
   else {
     const [a,b]=prior,mid=(a+X)/2
     const part=`C${mid},${b} ${mid},${Y} ${X},${Y}`
     line+=part
     area+=`M${a},164V${b}${part}V164Z`
   }
   prior=[X,Y]
 }
 for(let i=0;i<=4;i++)grid+=`<path d="M63 ${y(step*i)}H585" stroke="#245080" stroke-dasharray="3 5"/><text x="54" y="${y(step*i)+4}" text-anchor="end">${short(i*step)}</text>`
 const skip=Math.ceil(rows.length/7)
 return head+`<div class="chart-area"><svg role="img" aria-label="${esc(m().name)}，每日新增，单位${esc(m().unit)}" viewBox="0 0 615 203" preserveAspectRatio="none">
 <defs><linearGradient id="barea" x2="0" y2="1"><stop stop-color="#13daff" stop-opacity=".4"/><stop offset="1" stop-color="#095fff" stop-opacity=".02"/></linearGradient></defs>
 ${grid}<path d="${area}" fill="url(#barea)"/><path d="${line}" fill="none" stroke="#33defc" stroke-width="3" style="filter:drop-shadow(0 0 4px #10bbff)"/>
 ${rows.map((r,i)=>{
 const [X,Y]=points[i]
 const show=(rows.length-1-i)%skip===0
 const tooltip=r.date+'　'+(r.reported?num(r.values[idx])+' '+m().unit:'未上报')
 return `<g data-hint="${esc(tooltip)}">${show?'<text x="'+X+'" y="189" text-anchor="middle">'+r.date.slice(5).replace('-','/')+'</text>':''}
 ${r.reported?`<circle cx="${X}" cy="${Y}" r="${range===30?2.6:4.7}" fill="#0b2f5b" stroke="#61efff" stroke-width="2.5"/>${range===7?`<text x="${X}" y="${Y-11}" text-anchor="middle" fill="#beeaff">${short(r.values[idx])}</text>`:''}`:''}
 <rect x="${X-Math.min(35,250/rows.length)}" y="3" width="${Math.min(70,500/rows.length)}" height="170" fill="transparent"/></g>`
 }).join('')}</svg><div id="chartHint"></div></div>`
}
export function battle(){
 const c=current()
 const days=Math.round((Date.parse(c.end)-Date.parse(info.today))/86400000)
 const selector=info.list.length?select('battleSelect',info.list.map(x=>[x.id,x.name]),c.id,'aria-label="切换战役"'):'<b>'+esc(c.name)+'</b>'
 const tag=c.sample?'示例数据':!c.published?'仅管理员可见':phase()
 const picker=c.metrics.length>4?select('metricSelect',c.metrics.map((x,i)=>[i,x.name+' · '+x.unit]),idx,'aria-label="选择指标"'):''
 return `<div id="battle">
 <div class="bheader">${wings()}
 <div class="bleft">${btn('bexit','返回后台','ArrowLeft','bcontrol')}<span class="b-date">${info.today.replaceAll('-','.')}</span><span class="digits bclock">${now()}</span></div>
 <h1>易码付<span>战役数据大屏</span></h1>
 <div class="bright">${info.manager?btn('bmanage','战役管理','Settings2','bcontrol'):''}${btn('brefresh','','RefreshCw','bcontrol','','title="刷新数据" aria-label="刷新大屏"')}
 ${btn('bfull',rankArrow+'<span>'+(document.fullscreenElement?'退出全屏':'全屏')+'</span>','','bcontrol')}</div></div>
 <div class="bsub"><div class="bcname">${icon('Zap',19)}${selector}<span class="statebadge ${c.published?'real':''}">${tag}</span></div>
 <div class="bcycle">${icon('CalendarDays',16)}${c.start.replaceAll('-','.')} — ${c.end.replaceAll('-','.')}<strong>${phase()==='进行中'?'距结束 '+days+' 天':phase()}</strong></div>
 <div class="bswitch">${picker}${btn('brotate',rotate?'停止轮播':'指标轮播',rotate?'Check':'RefreshCcw','b-rotate '+(rotate?'active':''),'',c.metrics.length===1?'disabled':'')}</div></div>
 <div class="bmetrics">${metrics()}</div>
 <div class="bbody"><section class="bpnl bteams">${teams()}</section>
 <div class="bcore">${gauge()}<section class="bpnl btrend">${trend()}</section></div>
 <div class="brightcol"><section class="bpnl bpeople">${people()}</section><section class="bpnl bnews">${newsPanel()}</section></div></div>
 <div class="bfoot"><span>${c.sample?'演示数据仅供预览 · 不计入正式战役':'按日上报 · '+(c.updated?'最近变更 '+c.updated:'暂无战报')}</span>
 <span class="pulse" id="checkedAt">${updated} 已同步</span><span>每 30 秒刷新</span></div>
 </div>`
}
function draw(){
 if(!live())return
 $('#app').innerHTML=battle()
 $('.bindicator.selected')?.scrollIntoView({block:'nearest',inline:'nearest'})
}
async function refresh(id=selected,force=false){
 if(await loadBattle(id,force))draw()
}
export function bindBattle(){
 clearInterval(checkTimer);clearInterval(clockTimer);clearInterval(rotateTimer)
 $('.bindicator.selected')?.scrollIntoView({block:'nearest',inline:'nearest'})
 clockTimer=setInterval(()=>{if($('.bclock'))$('.bclock').textContent=now()},1000)
 checkTimer=setInterval(()=>{
   if(live()&&!$('dialog[open]'))refresh().catch(e=>{
     if(e.status===401||e.status===403){leaveBattle();fail(e)}
     else if($('#checkedAt'))$('#checkedAt').textContent='同步中断 · 上次 '+updated
   })
 },30000)
 rotateTimer=setInterval(()=>{
  if(rotate&&live()&&!$('dialog[open]'))actions.bmetric((idx+1)%current().metrics.length)
 },12000)
}
actions.bmetric=id=>{idx=Number(id);resetPages();draw()}
actions.brotate=()=>{rotate=!rotate;draw()}
actions.bsort=r=>{rank=r;tp=0;$('.bteams').innerHTML=teams()}
actions.brange=id=>{range=+id;$('.btrend').innerHTML=trend()}
actions.bteamPage=delta=>{tp+=Math.ceil(current().teams.length/8)+Number(delta);$('.bteams').innerHTML=teams()}
actions.bpp=delta=>{pp+=Math.ceil((current().members.length-3)/3)+Number(delta);$('.bpeople').innerHTML=people()}
actions.bnews=delta=>{news+=Math.ceil(current().latest.length/4)+Number(delta);$('.bnews').innerHTML=newsPanel()}
actions.brefresh=async()=>{await refresh();draw();toast('战报已刷新')}
actions.bexit=()=>actions.nav('work')
actions.bfull=async()=>{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
document.addEventListener('fullscreenchange',()=>{if(live())draw()})
document.addEventListener('change',e=>{
 if(e.target.name==='battleSelect')refresh(e.target.value,true).catch(fail)
 if(e.target.name==='metricSelect')actions.bmetric(e.target.value)
})
document.addEventListener('pointermove',e=>{
 const hint=$('#chartHint');if(!hint)return
 const el=e.target.closest('[data-hint]')
 hint.style.display=el?'block':'none'
 if(el){
  const box=hint.parentNode.getBoundingClientRect()
  hint.textContent=el.dataset.hint
  hint.style.left=Math.max(6,Math.min(box.width-hint.offsetWidth-8,e.clientX-box.left-75))+'px'
 }
})
function details(rows,label){
 const c=current()
 dialog(label,table(['战队','成员',...c.metrics.map(x=>esc(x.name)+'（'+esc(x.unit)+'）')],rows.map(p=>[esc(p.team),esc(p.member),...p.values.map(num)])),btn('close','关闭'),'board-modal')
}
actions.bmember=id=>{const p=current().members[+id];details([p],esc(p.member)+' · 累计成绩')}
actions.bteam=id=>{const t=current().teams[+id];details(current().members.filter(p=>p.team===t.name).sort(peopleSort),esc(t.name)+' · 成员成绩')}
actions.ballPeople=()=>details([...current().members].sort(peopleSort),'完整个人榜 · '+esc(m().name))
actions.ballTeams=()=>{
 const rows=[...current().teams].sort(teamSort)
 dialog('完整战队榜 · '+esc(m().name),table(['排名','战队','目标','完成量','完成率','今日新增'],rows.map((t,j)=>[j+1,esc(t.name),num(t.targets[idx]),num(t.values[idx]),pct(t.values[idx],t.targets[idx]).toFixed(1)+'%',num(t.added[idx])])),btn('close','关闭'),'board-modal')
}
installManager({call,getPage,refresh})
