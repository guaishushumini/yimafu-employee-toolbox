import {connectCalls,bindPress} from './wukong-calls.js?v=2.1.28'
import {merchantPage} from './merchants.js'
import {loginFields,syncPortal,setupLogin,maskPhone} from './password.js?v=2.1.28'
import {loadLaunch,launchPage} from './launch.js'
import {loadVerify,verifyPage} from './verify.js'
import {accessPage} from './access.js?v=2.1.40-agent1'
import {loadBattle,battle,bindBattle,leaveBattle} from './battle.js'
import {loadTraining,training,bindTraining} from './training.js?v=2.1.42-owners1'
import {loadFeedback,loadFeedbackPublish,feedback,feedbackPublishPage,messages} from './feedback.js?v=2.1.45-oa2'
import {loadWechat,wechatPage,serviceCard} from './wechat.js?v=2.1.45-oa2'
import {loadNotifications,notificationsPage} from './notifications.js?v=2.1.42-reads1'
import {loadAnnouncements,announcementsPage,announcementGate} from './announcements.js'
import {albumPage,loadAlbum} from './album.js'
import {loadDuty,dutyPage} from './duty.js?v=2.1.42-owners1'
import {loadAppeals,appealsPage} from './billing-appeals.js?v=2.1.42-owners1'
import {downloadCenterPage,mountDownloadQr} from './downloads.js?v=2.1.28'
import {resonance,dailyAt,floatingAt,loveAt,contentCount,boost as wukongBoost,weekIndex} from './xiaowukong-content.js'
const pcTraining=['training','培训中心','GraduationCap']
import {$,app,actions,api,hr,btn,link,primary,icon,tile,badge,esc,canOpenSystem,roleName,dialog,closeAll,toast,fail,input,setSession,getSession,empty,formDialog,area,agree,notice,kv} from './ui.js'
import {nav,riskPage,pageList,listRows,sources,pending,channels} from './hr/pages.js?v=2.1.28'
import {insurancePage} from './hr/insurance.js'
import {steps} from './hr/actions.js?v=2.1.28'
import {work,modules,logs,logRows,moduleCards,manage,appVisibility,xiaowukongConfig} from './platform.js'
const main=[['work','工作台','LayoutDashboard'],['modules','模块中心','Boxes'],['notifications','重要通知','Bell'],['announcements','公告中心','Megaphone'],['messageCenter','消息中心','Bell']]
const services=[['verify','易码付核验通','ScanFace'],['launch','支付宝小程序上架','Rocket']]
const business=[['battle','战役数据大屏','Activity'],['feedback','吐槽大会','MessageSquare'],['album','王牌军相册','LibraryBig'],['duty','易码付值日','CalendarCheck'],['appeals','账单申诉','ReceiptText']]
const campaigns=['campaigns','自定义战役','Activity']
const quick=[['downloads','下载中心','Download']]
const isBattle=k=>k==='battle'||k==='campaigns'
const admin=[['members','账号权限','UsersRound'],['merchants','商户管理','House'],['agencies','代理商管理','Landmark'],['wechat','微信小程序上架','Smartphone'],['appDisplay','应用显示','PanelsTopLeft'],['logs','操作日志','History'],['demoTool','演示工具','UsersRound'],['xiaowukongConfig','小悟空配置','Sparkles']]
const sectionIcons={services:'WalletCards',business:'Activity',hr:'BriefcaseBusiness',system:'ShieldCheck'}
const current=()=>[...main,...services,...business,...nav,...admin,pcTraining,campaigns,...quick,['feedbackPublish','发布反馈','MessageSquare']].find(x=>x[0]===app.page)
const isHr=()=>nav.some(x=>x[0]===app.page)
function permitted(k){
  const {user,catalog,grants}=app.home
  if(k==='messageCenter')return user.role!=='merchant'
  if(k==='feedbackPublish')k='feedback'
  if(['feedback','appeals','duty','album'].includes(k)||services.some(([id])=>id===k))return catalog.some(m=>m.id===k)
  if(isBattle(k))return grants.battle>0
  return k!=='training'||grants.training>0
}
function sections(){
  const {canHR}=app.home
  return [
    ['services','商户服务',services],
    ['business','业务运营',business],
    ['hr',canHR?'人事百宝箱':'员工学习',canHR?[nav[0],pcTraining,...nav.slice(1)]:[pcTraining]],
    ['system','系统管理',admin.filter(([id])=>id==='demoTool'?app.home.demo:canOpenSystem(id))]
  ]
}
// 侧栏默认保持清爽，点击分组标题后再展开具体功能。
const folded=new Set(['services','business','hr','system'])
function resetSidebar(){folded.clear();for(const key of ['services','business','hr','system'])folded.add(key)}
actions.section=(key,el)=>{
  const hidden=!folded.has(key)
  if(hidden)folded.add(key)
  else folded.delete(key)
  el.setAttribute('aria-expanded',String(!hidden))
  el.nextElementSibling.hidden=hidden
}
function sidebar(){
  const {home,h}=app
  const items=rows=>rows.filter(([k])=>permitted(k)).map(([k,title,ic])=>{
    if(k==='battle'&&home.hasBattleScreen)return btn('nav','<span>'+title+'</span>'+icon('ArrowUpRight',15),ic,'nav',k,'title="战役数据大屏（新标签页打开）"')
    const count=k==='messageCenter'?home.messageCount:k==='review'&&h?h.records.filter(pending).length:0
    if(k==='messageCenter')return btn('messageCenter','<span>'+title+'</span>'+(count?'<em>'+count+'</em>':''),ic,'nav '+(app.page==='messageCenter'?'active':''),k,'title="消息中心，点击查看全部提醒"')
    return btn('nav','<span>'+title+'</span>'+(count?'<em>'+count+'</em>':''),ic,'nav '+(k===app.page?'active':''),k,'title="'+title+'"')
  }).join('')
  return `<aside><button class="brand" data-act="nav" data-id="work"><img src="/assets/Xiaowukong.png" alt="小悟空"><span>易码付百宝箱<small>小悟空陪伴工作台</small></span></button>
  <nav>${items(main)}${sections().map(([key,title,rows])=>{
    const visibleRows=rows.filter(([k])=>permitted(k))
    const links=items(visibleRows)
    if(!links)return ''
    const hidden=folded.has(key)
    const currentGroup=visibleRows.some(([id])=>id===app.page)
    return `<section class="navgroup navgroup-${key}"><button class="section-label${currentGroup?' is-current':''}" data-act="section" data-id="${key}" title="${title}，点击${hidden?'展开':'收起'}" aria-label="${title}，点击${hidden?'展开':'收起'}" aria-expanded="${!hidden}" aria-current="${currentGroup?'page':'false'}" aria-controls="nav-${key}"><span class="section-icon">${icon(sectionIcons[key]||'Folder',17)}</span><span>${title}</span><span class="section-count" aria-hidden="true">${visibleRows.length}</span>${icon('ChevronDown',16)}</button><div id="nav-${key}" ${hidden?'hidden':''}>${links}</div></section>`
  }).join('')}</nav>
  <div class="bottom">${btn('dev','<span>开发指南</span>','CodeXml','nav')}${btn('help','<span>使用帮助</span>','CircleHelp','nav')}
  <div class="local">${icon('LockKeyhole',15)}<span>${home.demo?'本机演示':'易码付'} · 加密存储</span></div></div></aside>
  <button class="scrim" data-act="collapse" aria-label="隐藏菜单"></button>`
}
function top(){
  const {home,h}=app
  const count=h?.records.filter(pending).length||home.tasks.filter(t=>!t.closed).length
  return `<header class="row"><div class="actions">${btn('collapse','','PanelLeft','ico')}<i class="line"></i><div class="crumb">${sections().find(([, ,rows])=>rows.some(([id])=>id===app.page))?.[1]||'易码付百宝箱'}${icon('ChevronRight',15)}</div><b>${current()[1]}</b></div>
    <div class="actions userbar">${home.demo?btn('demoTool','演示工具','UsersRound','btn demo-switch'):''}${btn('preview','小程序预览','Smartphone','btn preview')}${btn('nav','下载中心','Download','btn download-center','downloads')}<div class="bell ${home.notificationCount?'has-unread':''}">${btn('inbox','','Bell','ico')}${(count||home.notificationCount)?'<i></i>':''}</div><i class="line"></i>
    <button data-act="profile" aria-label="我的账号" class="actions profilebtn"><img src="/assets/avatar.svg" alt=""><b>${esc(home.user.name)}</b>${icon('ChevronDown',15)}</button></div></header>`
}
function merchantHome(){
  const u=app.home.user
  const body=!permitted(u.business)?notice('所属业务暂未开放，请联系服务商。','orange'):u.business==='verify'?verifyPage():launchPage()
  $('#app').innerHTML=`<div class="merchant-shell"><div class="merchant-head row">
    <div class="actions"><img class="merchant-brand" width="36" src="/assets/Xiaowukong.png" alt="小悟空"><b>${esc(u.name)}</b>${badge(u.typeName,'blue')}</div>
    <div class="actions">${btn('merchantProfile','我的账号','UserRound')}${btn('logout','退出','LogOut')}</div></div>
    <main>${body}</main></div>`
}
actions.merchantProfile=()=>{
  const u=app.home.user
  dialog('商户账号',kv({'商户':u.name,'商户编号':u.code,'登录账号':u.username,'商户类型':u.typeName,'业务平台':u.business==='verify'?'易码付核验通':'支付宝小程序上架'}),
    btn('password','修改密码','LockKeyhole')+btn('logout','退出登录','LogOut'))
}
function detachFloatingWukong(){
  document.querySelectorAll('body > .xiaowukong-fab,body > .mobile-wukong-fab').forEach(el=>el.remove())
}
function mountFloatingWukong(){
  const selector=app.phone?'.mobile-wukong-fab':app.page==='work'?'.xiaowukong-fab':''
  if(!selector)return
  const fab=document.querySelector('#app '+selector)
  if(fab){
    document.body.appendChild(fab)
    if(!app.phone)bindPress(fab)
  }
}
function render(){
  detachFloatingWukong()
  if(app.home.user.role==='merchant')return merchantHome()
  if(app.phone){mobile();mountFloatingWukong();return}
  if(isBattle(app.page)){ $('#app').innerHTML=battle();bindBattle();return }
  const fn=({work,modules,notifications:notificationsPage,announcements:announcementsPage,sources,risk:riskPage,insurance:insurancePage,members:accessPage,merchants:merchantPage,agencies:accessPage,wechat:wechatPage,appDisplay:appVisibility,xiaowukongConfig,verify:verifyPage,launch:launchPage,logs,training,feedback,messageCenter:messages,feedbackPublish:feedbackPublishPage,album:albumPage,duty:dutyPage,appeals:appealsPage,downloads:downloadCenterPage})[app.page]||pageList
  $('#app').innerHTML=sidebar()+'<div class="shell">'+top()+'<main>'+(app.page==='messageCenter'?serviceCard():'')+fn()+'</main></div>'
  mountFloatingWukong()
  if(app.page==='training')bindTraining()
  if(app.page==='downloads')mountDownloadQr().catch(()=>{})
}
let version=0
actions.refresh=async()=>{
  const v=++version
  const home=await api('home')
  if(v!==version)return
  const merchant=home.user.role==='merchant'
  if(!app.home&&!app.phone&&merchant!==merchantPortal()){
    setSession('')
    return actions.login()
  }
  app.home=home
  connectCalls(home)
  if(home.setup){
    closeAll()
    return setupLogin(home)
  }
  if(merchant){
    app.page=app.view=home.user.business
    if(!app.phone&&location.hash!=='#'+app.page)history.replaceState(null,'','#'+app.page)
    if(permitted(app.page))await (app.page==='verify'?loadVerify():loadLaunch())
    if(v===version)render()
    return
  }
  if((app.phone&&(app.page==='training'||isBattle(app.page)))||!current()||!permitted(app.page)||(isHr()&&!home.canHR)||(admin.some(x=>x[0]===app.page)&&!canOpenSystem(app.page)))app.page='work'
  if(!app.phone&&location.hash!=='#'+app.page)history.replaceState(null,'','#'+app.page)
  if(app.page==='battle'&&home.hasBattleScreen){
    const {url}=await api('battle/screen')
    if(v===version)location.replace(url)
    return
  }
  if(isBattle(app.page)){await loadBattle();if(v===version)render();return}
  if(app.page==='messageCenter'){
    const [rows,wechat]=await Promise.all([api('feedback/messages'),api('wechat/status').catch(()=>null)])
    if(v===version){app.feedbackMessages=rows;app.wechat=wechat;render()}
    return
  }
  if(app.phone&&['feedback','feedbackPublish','album','duty'].includes(app.view)&&!permitted(app.view))app.view='home'
  if(app.page==='feedback'){await loadFeedback();if(v===version)render();return}
  if(app.page==='feedbackPublish'){await loadFeedbackPublish();if(v===version)render();return}
  if(app.page==='duty'){await loadDuty();if(v===version)render();return}
  if(app.page==='appeals'){await loadAppeals();if(v===version)render();return}
  if((app.phone?app.view:app.page)==='album')await loadAlbum()
  if((app.phone?app.view:app.page)==='duty')await loadDuty()
  if(app.page==='wechat'){await loadWechat();if(v===version)render();return}
  if(app.page==='notifications'){await loadNotifications();if(v===version)render();return}
  if(app.page==='announcements'){await loadAnnouncements();if(v===version)render();return}
  if(app.phone&&((['verify','launch'].includes(app.view)&&!permitted(app.view))||(!home.grants.modules&&app.view==='create')||(!home.catalog.some(x=>x.id==='hr')&&['hr','desk','guide'].includes(app.view))))app.view='home'
  if((app.phone?app.view:app.page)==='launch')await loadLaunch()
  else if((app.phone?app.view:app.page)==='verify')await loadVerify()
  else if((app.phone?app.view:app.page)==='feedback')await loadFeedback()
  else if(app.phone&&app.view==='messages')app.messages=await api('feedback/messages')
  if(v!==version)return
  const dashboard=home.canHR&&(!['verify','launch'].includes(app.phone?app.view:app.page)&&!['members','merchants','agencies'].includes(app.page))?await hr('dashboard'):null
  if(v!==version)return
  const extra={h:dashboard}
  if(!app.phone&&app.page==='training')await loadTraining()
  else if(app.page==='logs')extra.logs=await api('logs')
  else if(app.page==='merchants')extra.access=await api('access/merchants')
  else if(['members','agencies'].includes(app.page))extra.access=await api('access/list')
  if(v!==version)return
  Object.assign(app,extra)
  render()
  if(!app.phone&&app.announcementCount)await loadAnnouncements().then(()=>announcementGate())
}
actions.nav=async(k,el)=>{
  if(k==='demoTool'){
    closeAll();actions.demoTool();return
  }
  if(k==='battle'&&el&&app.home.hasBattleScreen){
    const tab=window.open('about:blank','_blank')
    if(tab)tab.opener=null
    try{
      const {url}=await api('battle/screen')
      if(tab)tab.location.replace(url)
      else location.assign(url)
    }catch(e){tab?.close();throw e}
    return
  }
  const group=sections().find(([, ,rows])=>rows.some(([id])=>id===k))
  if(group)folded.delete(group[0])
  if(isBattle(app.page)&&!isBattle(k))leaveBattle()
  closeAll();document.body.classList.remove('expanded')
  if(el?.dataset.filter&&k==='members')delete app.lists.members
  Object.assign(app,{page:k,filter:el?.dataset.filter||'',query:'',index:1})
  if(app.phone){app.view='desk';app.page=k}
  else if(location.hash!=='#'+k&&app.home.user.role!=='merchant')history.pushState(null,'','#'+k)
  // Keep the previous page from accepting edits under the new route.
  const main=$('main'),navigation=version+1
  if(main){main.inert=true;main.setAttribute('aria-busy','true')}
  try{
    await actions.refresh()
    if(navigation===version)window.scrollTo(0,0)
  }catch(e){
    if(navigation!==version||e.stale)return
    if(!main||e.status===401)throw e
    main.innerHTML=notice(esc(e.message),'orange')+'<div class="actions">'+btn('reload','重新加载','RefreshCw')+btn('nav','返回工作台','House','btn','work')+'</div>'
  }finally{
    if(main&&navigation===version){main.inert=false;main.removeAttribute('aria-busy')}
  }
}
actions.collapse=()=>document.body.classList.toggle(innerWidth<901?'expanded':'compact')
function repaint(){
  if($('#list'))$('#list').innerHTML=app.page==='logs'?logRows():listRows()
}
document.addEventListener('input',e=>{
  if(e.target.name==='q'){app.query=e.target.value;app.index=1;repaint()}
})
document.addEventListener('change',e=>{
  if(e.target.name==='filter'){app.filter=e.target.value;app.index=1;repaint()}
})
actions.paginate=id=>{app.index=Number(id);repaint()}
actions.messageCenter=()=>actions.nav('messageCenter')
actions.inbox=()=>{
  const entries=[]
  if(app.home.notificationCount)entries.push(['notifications','重要通知',app.home.notificationCount])
  if(app.home.messageCount)entries.push(['messageCenter','消息中心',app.home.messageCount])
  if(app.home.trainingReportCount)entries.push(['training','待查看的必学回传',app.home.trainingReportCount])
  if(app.home.canHR&&app.h){
    const review=app.h.records.filter(pending).length
    const count=app.h.tasks.filter(t=>['本人已办理','异议处理中','已出示待复核'].includes(t.state)).length
    if(review)entries.push(['review','待复核的员工记录',review])
    if(count)entries.push(['credit','需跟进的征信任务',count])
  }
  const n=app.home.modules.filter(m=>m.status==='待审核').length
  if(n&&app.home.grants.modules===2)entries.push(['modules','待审核的模块',n])
  dialog('待办提醒',entries.map(([page,label,count])=>`<button class="row pick" data-act="${page==='messageCenter'?'messageCenter':'nav'}" data-id="${page}"><b>${label}</b>${count} 项 ${icon('ChevronRight')}</button>`).join('')||empty('暂无待办'))
}
actions.profile=()=>dialog('当前账号',kv({'登录编号':app.home.user.username||'未设置','手机号':maskPhone(app.home.user.phone),'姓名':app.home.user.name,'角色':roleName[app.home.user.role],'工号':app.home.user.no})+switches(),(!app.home.demo?btn('password','账号密码','LockKeyhole'):'')+btn('logout','退出登录','LogOut'))
function switches(){
  return app.home.demo?'<h3>切换演示身份</h3>'+app.home.demoUsers.map(u=>`<button class="pick row" data-act="switch" data-id="${u.id}">${u.name} · ${roleName[u.role]}${u.id===app.home.user.id?icon('Check'):icon('ChevronRight')}</button>`).join(''):''
}
actions.demoTool=()=>{
  if(!app.home?.demo)return
  const current=app.home.user.id
  const cards=app.home.demoUsers.map(u=>`<button class="demo-switch-card ${u.id===current?'active':''}" data-act="switch" data-id="${esc(u.id)}">
    <span class="demo-switch-avatar ${u.role}">${esc(u.name.slice(0,1))}</span>
    <span class="demo-switch-copy"><b>${esc(u.name)}</b><small>${esc(roleName[u.role]||u.role)} · ${esc(u.no||'演示账号')}</small></span>
    <span class="demo-switch-state">${u.id===current?'当前视角':icon('ChevronRight',18)}</span>
  </button>`).join('')
  dialog('演示工具',`<div class="demo-switch-intro"><span class="demo-switch-mark">${icon('UsersRound',21)}</span><div><b>切换员工视角</b><p>用于查看不同角色的页面、应用权限和消息提醒。</p></div></div><div class="demo-switch-note">仅使用虚构演示身份，不会访问正式员工数据。</div><div class="demo-switch-grid">${cards}</div>`,'','demo-switch-dialog')
}
actions.switch=async id=>{
  const {session}=await api('session',sessionRequest({demoUser:id}))
  setSession(session);resetSidebar();closeAll();app.view='home';app.page='';await actions.refresh()
}
const merchantPortal=()=>new URLSearchParams(location.search).get('portal')==='merchant'
const sessionRequest=body=>({...body,client:app.phone?'web-mobile':'web',remember:true})
actions.logout=async()=>{
  let message=''
  try{await api('logout')}catch(e){
    if(e.stale)return
    if(e.status!==401)message='已清除本页登录信息，网络异常，未能确认服务器退出状态'
  }
  setSession('')
  syncPortal(app.home?.user.role==='merchant',true)
  actions.login()
  if(message)toast(message)
}
actions.login=()=>{
  try{
    const pending=localStorage.getItem(pendingVersionKey)
    if(pending&&pending!==buildVersion&&!hasWorkbenchSession())return forceWorkbenchUpdate(pending)
  }catch{}
  connectCalls(null)
  version++
  detachFloatingWukong()
  document.body.classList.remove('expanded','compact')
  leaveBattle()
  const merchant=app.home?app.home.user.role==='merchant':merchantPortal()
  syncPortal(merchant)
  $('#toast').classList.remove('show')
  resetSidebar()
  Object.assign(app,{launch:null,home:null,h:null,access:null,logs:null,lists:{},query:'',filter:'',index:1})
  closeAll()
  $('#app').innerHTML=`<div class="login box"><img class="login-brand" src="/assets/Xiaowukong.png" width="56" alt="小悟空"><h1>易码付百宝箱</h1><p>业务管理平台</p><form class="stack"><div id="login-fields">${loginFields(merchant?'merchant':'provider')}</div><div class="error" role="alert"></div><button class="btn primary">${app.demo&&!merchant?'登录或进入服务商演示':'登录'}</button></form></div>`
  $('form').onSave=async (b,form)=>{
    const submit=$('.primary',form),label=submit.textContent
    submit.textContent='登录中…'
    form.setAttribute('aria-busy','true')
    try{
      const credentials=b.portal==='merchant'?{portal:'merchant',username:b.username,password:b.password}:app.demo&&!(b.username||b.password)?{demoUser:app.phone?'member':'admin'}:{portal:'provider',username:b.username,password:b.password}
      const {session}=await api('session',sessionRequest(credentials))
      setSession(session);app.page=location.hash.slice(1);await actions.refresh()
    }catch(e){
      if(e.stale)return
      $('.error',form).textContent=e.status===401?'登录未成功，请核对登录入口、账号和密码，或联系管理员确认账号状态。':e.message
      const secret=$('input[name=password]',form)
      if(e.status===401&&secret){secret.type='password';secret.value='';secret.focus()
        const toggle=$('[data-act=revealPassword]',form)
        toggle.setAttribute('aria-label','显示'+secret.getAttribute('aria-label'))
        toggle.innerHTML=icon('Eye')
      }
    }finally{
      form.removeAttribute('aria-busy')
      submit.textContent=label
    }
  }
}
actions.preview=id=>{
  const d=dialog('小程序预览',`<iframe title="员工小程序" src="/?phone=1&mini=1&v=2.1.7${id==='hr'?'&page=hr':['verify','launch'].includes(app.page)?'&page='+app.page:''}"></iframe>`,'','phonebox')
  const frame=$('iframe',d)
  const sync=()=>frame?.contentWindow?.postMessage({type:'ymf-preview-session',token:getSession('web')||''},location.origin)
  frame?.addEventListener('load',sync)
  setTimeout(sync,300)
  d.addEventListener('cancel',()=>actions.refresh().catch(fail))
  $('.dtop button',d).addEventListener('click',()=>actions.refresh().catch(fail))
}
const taskRow=t=>`<button class="mrow" data-act="myTask" data-id="${t.id}">${tile('FileCheck2','blue')}<span><b>${t.autoCheck?'全量核验 · ':''}${esc(t.channel||'个人征信')}任务</b><small>截止 ${t.expiry}</small></span>${badge(t.state)}${icon('ChevronRight',15)}</button>`
const pages={launch:'支付宝小程序上架',verify:'易码付核验通',feedback:'吐槽大会',feedbackPublish:'发布反馈',album:'王牌军相册',duty:'易码付值日',home:'易码付百宝箱',hr:'人事百宝箱',create:'创作中心',me:'我的',desk:'风险排查',guide:'自查指引'}
function miniIcon(id){return ({feedback:'MessageSquare',hr:'ShieldCheck',launch:'Boxes',verify:'ScanSearch',training:'BookOpen',duty:'CalendarCheck'}[id]||'LayoutGrid')}
function miniLogo(id){return ({feedback:'feedback',hr:'hr',launch:'launch',wechat:'wechat',verify:'verify',training:'training',duty:'duty'}[id]||'custom')}
function mobileCatalog(){
  const catalog=[...(app.home?.catalog||[])],order=app.home?.layout?.order||[],byId=new Map(catalog.map(m=>[m.id,m]))
  const result=order.map(id=>byId.get(id)).filter(Boolean)
  for(const m of catalog)if(!result.includes(m))result.push(m)
  return result
}
function miniCard(m,index,editing,total){return `<div class="mini-app-card logo-${miniLogo(m.id)}"><button class="mini-app-open" data-act="mobile" data-id="${esc(m.id)}"><span class="mini-app-icon">${icon(miniIcon(m.id),25)}</span><span class="mini-app-copy"><b>${esc(m.name)}</b><small>${esc(m.summary)}</small></span></button>${editing?`<div class="mini-layout-controls"><button data-act="layoutMove" data-id="${index}|-1" ${index?'':'disabled'}>上移</button><button data-act="layoutMove" data-id="${index}|1" ${index===total-1?'disabled':''}>下移</button></div>`:''}</div>`}
function miniMessage(m){return `<button class="mini-message" data-act="mobileMessage" data-id="${esc(m.id)}"><span class="mini-message-icon">${icon(m.dutyId?'CalendarCheck':'Bell',21)}</span><span><b>${esc(m.title)}</b><small>${esc(m.summary)} · ${esc(m.createdAt)}</small></span>${m.readAt?'':'<em>未读</em>'}</button>`}
const wukongQuotes=resonance
function wukongNow(){
  const now=new Date(),week=weekIndex(now)
  return {quote:dailyAt(now),floating:floatingAt(now),love:loveAt(now),boost:wukongBoost[week%wukongBoost.length]}
}
function mobileWukong(){
  const now=wukongNow(),quote=app.wukongManualQuote||now.quote,messages=app.wukongMessages||[]
  const fab='<button class="mobile-wukong-fab" data-act="xiaowukong" aria-label="打开小悟空"><span class="mobile-wukong-character"><img src="/assets/Xiaowukong.png" alt=""></span><span><b>小悟空</b><small>陪你聊两句</small></span><span class="mobile-wukong-bubble">'+esc(now.floating)+'</span></button>'
  if(!app.xiaowukongOpen)return fab
  const log=messages.map(m=>`<div class="mobile-wukong-line ${m.mine?'mine':''}"><span>${esc(m.text)}</span></div>`).join('')
  return `<div class="mobile-wukong-layer"><div class="mobile-wukong-panel"><div class="mobile-wukong-head"><div class="mobile-wukong-avatar"><img src="/assets/Xiaowukong.png" alt=""></div><div><b>小悟空</b><small>J A R V I S · 情绪陪伴</small></div><button data-act="xiaowukong" aria-label="关闭">×</button></div><div class="mobile-wukong-greeting">师父，今天也辛苦了，先喝口水再继续。<small>想聊天、听一句喜欢的话，或者来点打气，我都在。</small></div><div class="mobile-wukong-hero"><span></span><span class="mobile-wukong-hero-character"><img src="/assets/Xiaowukong.png" alt=""></span><b>师父，我在！</b><small>点一下就能继续聊</small></div><div class="mobile-wukong-card"><div class="mobile-wukong-label">今日共鸣 <button data-act="mobileWukongRefresh">换一句</button></div><p>${esc(quote)}</p></div><div class="mobile-wukong-card"><div class="mobile-wukong-label">至尊宝情话</div><p>${esc(now.love)}</p></div><div class="mobile-wukong-card boost"><div class="mobile-wukong-label">今日打气</div><p>${esc(now.boost)}</p></div><div class="mobile-wukong-chat"><div class="mobile-wukong-label">和小悟空聊聊</div><div class="mobile-wukong-prompts"><button data-act="mobileWukongPrompt" data-id="大话西游">讲讲《大话西游》</button><button data-act="mobileWukongPrompt" data-id="紫霞仙子">聊聊紫霞仙子</button></div><div class="mobile-wukong-log">${log||'<p class="mobile-wukong-empty">把今天的心情告诉我，我会认真听。</p>'}</div><div class="mobile-wukong-input-row"><input class="mobile-wukong-input" placeholder="说说你现在的心情" maxlength="120"><button data-act="mobileWukongSend" aria-label="发送">${icon('Send',18)}</button></div></div></div></div>${fab}`
}
function mobile(){
  const {tasks,user,canHR,messageCount}=app.home
  const p=app.view||'home'
  let body=''
  const title=s=>'<h2 class="mini-title">'+s+'</h2>'
  if(p==='home'){
    const ordered=mobileCatalog(),columns=app.home.layout?.columns===2?2:3,editing=!!app.layoutEditing
    body=`<section class="mini-hero"><img src="/assets/treasure.png" alt=""><div><h1>如你所想，<strong>易码付百宝箱</strong></h1><p>各种 AI 应用，一站式备齐</p></div></section>
      <div class="mini-greeting">你好，${esc(user.name)}</div>
      <div class="mini-section-head"><h2>全部应用</h2><span class="mini-count">${ordered.length} 个</span><button class="mini-layout-toggle" data-act="layoutEdit">${editing?'完成':'编辑布局'}</button></div>
      ${editing?`<div class="mini-layout-hint">应用顺序和卡片列数只对当前员工生效。<span>布局</span><button data-act="layoutColumns" data-id="2" class="${columns===2?'active':''}">两列</button><button data-act="layoutColumns" data-id="3" class="${columns===3?'active':''}">三列</button></div>`:''}
      <div class="mini-app-grid ${columns===2?'two':''}">${ordered.map((m,i)=>miniCard(m,i,editing,ordered.length)).join('')||'<div class="mini-empty">暂无已开通应用</div>'}</div>
      ${tasks.length?title('个人任务')+'<div class="box">'+tasks.map(taskRow).join('')+'</div>':''}
      <button class="mini-card mini-message-entry" data-act="mobile" data-id="messages">${tile('Bell','blue',24)}<span><b>消息中心</b><small>${messageCount?messageCount+' 条未读提醒':'暂无未读提醒'}</small></span>${messageCount?'<em>'+messageCount+'</em>':''}${icon('ChevronRight',20)}</button>`
  }
  if(p==='messages')body=`<div class="mini-page-title row"><span>消息中心</span>${btn('markAllRead','全部已读','Check','link','all')}</div><div class="mini-list">${(app.messages||[]).map(miniMessage).join('')||'<div class="mini-empty">暂无消息</div>'}</div>`
  if(p==='launch')body=launchPage()
  if(p==='verify')body=verifyPage()
  if(p==='feedback')body=feedback()
  if(p==='feedbackPublish')body=feedbackPublishPage({mobile:true})
  if(p==='album')body=albumPage()
  if(p==='duty')body=dutyPage({mobile:true})
  if(p==='hr')body=`<div class="mhero"><img class="art" src="/assets/shield.svg" alt=""><h1>人事百宝箱</h1><p>员工自查与进度跟踪</p></div>
    <section class="box mini-insurance"><div class="row"><span class="mini-insurance-icon">${tile('HeartHandshake','teal',22)}</span><span class="grow"><b>我的商业险</b><small>我的保障</small></span><span class="mini-insurance-status">在保</span></div><div class="mini-insurance-grid"><div><small>保障类型</small><b>员工</b></div><div><small>投保日期</small><b>2025-12-01</b></div><div><small>保障状态</small><b class="ok">保障中</b></div></div></section>
    ${canHR?'<button class="box mrow" data-act="nav" data-id="risk">'+tile('ShieldCheck')+'<span>员工风险排查</span>'+icon('ChevronRight')+'</button>':''}
    ${title('我的核验任务')}<div class="box">${tasks.map(taskRow).join('')||empty('暂无任务')}</div>
    ${title('办理帮助')}<div class="box"><button class="mrow" data-act="mobile" data-id="guide">${tile('BookOpen','teal')}<span>个人征信自查指引</span>${icon('ChevronRight')}</button></div>`
  if(p==='desk'&&canHR)body=`<div class="desk"><div class="actions wrap">${nav.map(([k,name])=>btn('nav',name,'',k===app.page?'btn primary':'btn',k)).join('')}</div>${app.page==='risk'?riskPage():app.page==='sources'?sources():pageList()}</div>`
  if(p==='guide')body='<div class="box item">'+steps+link('copy','复制征信中心网址','https://www.pbccrc.org.cn/','Copy')+'</div>'
  if(p==='create')body=primary('editModule','创建模块')+title('我的模块')+app.home.modules.filter(m=>m.ownerId===user.id).map(manage).join('')
  if(p==='me'){
    const presence=['admin','manager','hr'].includes(user.role)?`<div class="presence-summary"><span>${icon('UsersRound',20)}</span><div><b>员工在线员工数</b><small>最近两分钟有客户端请求的员工</small></div><strong data-online-employees>${Number(app.home.onlineEmployees||0)}</strong></div>`:''
    body=`${title('我的任务')}<div class="box">${tasks.map(taskRow).join('')||empty('暂无任务')}</div>${presence}<div class="box item">${kv({'姓名':user.name,'登录编号':user.username,'手机号':maskPhone(user.phone),'工号':user.no,'角色':roleName[user.role]})}${switches()}${!app.home.demo?btn('password','账号密码','LockKeyhole')+btn('logout','退出登录','LogOut'):''}${btn('refresh','刷新数据','RefreshCw')}</div>`
  }
  const back=!['home','create','me'].includes(p)
  const backPage=p==='feedbackPublish'?'feedback':p==='desk'||p==='guide'?'hr':'home'
  $('#app').innerHTML=`<div class="mobile"><div class="mtop">${back?btn('mobile','','ChevronLeft','ico',backPage):''}${pages[p]||'发布反馈'}<span>•••　◉</span></div>
    <div class="mbody">${body}</div><div class="mtabs">${[['home','首页','House'],['create','创作','LayoutGrid'],['me','我的','UserRound']].filter(([k])=>k!=='create'||app.home.grants.modules).map(([id,name,ic])=>btn('mobile',name,ic,'mtab '+(id===p?'on':''),id)).join('')}</div>${p==='home'?mobileWukong():''}</div>`
}
actions.xiaowukong=()=>{
  if(app.phone){app.xiaowukongOpen=!app.xiaowukongOpen;render();return}
  const now=wukongNow(),quote=app.wukongManualQuote||now.quote
  dialog('小悟空',`<div class="xiaowukong-dialog"><div class="xiaowukong-profile"><img src="/assets/Xiaowukong.png" alt=""><div><b>小悟空</b><small>J A R V I S · 情绪陪伴</small></div><span class="badge teal">已开启</span></div><div class="xiaowukong-greeting">曾经有一份真诚的爱情放在我面前。<small>想聊天、听一句喜欢的话，或者来点打气，我都在。</small></div><div class="xiaowukong-hero-figure"><span class="xiaowukong-hero-orbit"></span><span class="xiaowukong-hero-character"><img src="/assets/Xiaowukong.png" alt=""></span><b>师父，我在！</b><small>点一下就能继续聊</small></div><div class="xiaowukong-quote"><div class="xiaowukong-label">今日共鸣 ${btn('xiaowukongRefresh','换一句','RefreshCw','link')}</div><p class="xw-quote-text">${esc(quote)}</p></div><div class="xiaowukong-quote"><div class="xiaowukong-label">至尊宝情话</div><p>${esc(now.love)}</p></div><div class="xiaowukong-quote boost"><div class="xiaowukong-label">今日打气</div><p>${esc(now.boost)}</p></div><div class="xiaowukong-chat"><div class="xiaowukong-label">和小悟空聊聊</div><div class="xiaowukong-prompts">${btn('xiaowukongPrompt','讲讲《大话西游》','','','大话西游')}${btn('xiaowukongPrompt','聊聊紫霞仙子','','','紫霞仙子')}</div><div class="xw-chat-log"><p class="xw-chat-empty">把今天的心情告诉我，我会认真听。</p></div><div class="xw-chat-row"><input class="xw-chat-input" placeholder="说说你现在的心情" maxlength="120"><button data-act="xiaowukongSend" aria-label="发送">${icon('Send',18)}</button></div></div></div>`,app.canCall?btn('xiaowukongCall','呼叫员工','Bell','btn primary')+btn('wkHistory','呼叫记录'):'','xiaowukong-dialog')
}
actions.xiaowukongRefresh=()=>{app.wukongQuoteIndex=((app.wukongQuoteIndex||0)+1)%wukongQuotes.length;app.wukongManualQuote=wukongQuotes[app.wukongQuoteIndex];const el=document.querySelector('.xw-quote-text');if(el)el.textContent=app.wukongManualQuote}
actions.xiaowukongSend=()=>{
  const input=document.querySelector('.xw-chat-input');if(!input)return
  const text=input.value.trim();if(!text)return
  const log=document.querySelector('.xw-chat-log');if(!log)return
  if(log.querySelector('.xw-chat-empty'))log.innerHTML=''
  log.insertAdjacentHTML('beforeend',`<p class="xw-chat-mine">${esc(text)}</p><p class="xw-chat-reply">我听到了。先把这件事放在心上，给自己一点空间，再决定下一步。</p>`);input.value=''
}
function wukongMovieReply(topic){
  return topic==='紫霞仙子'?'紫霞仙子既浪漫又勇敢。她相信自己的选择，也愿意为选择承担后果。我们可以聊她的爱情、自由，或者那份带着遗憾的坚持。':'可以。大话西游借至尊宝和紫霞仙子的相遇，讲一个人从逃避到承担。月光宝盒、紫青宝剑和爱情交织在一起，最后留下的是错过、选择和成长。'
}
actions.xiaowukongPrompt=topic=>{
  const log=document.querySelector('.xw-chat-log');if(!log)return
  if(log.querySelector('.xw-chat-empty'))log.innerHTML=''
  log.insertAdjacentHTML('beforeend',`<p class="xw-chat-mine">${esc(topic)}</p><p class="xw-chat-reply">${esc(wukongMovieReply(topic))}</p>`)
}
actions.mobileWukongRefresh=()=>{app.wukongQuoteIndex=((app.wukongQuoteIndex||0)+1)%wukongQuotes.length;app.wukongManualQuote=wukongQuotes[app.wukongQuoteIndex];render()}
actions.mobileWukongSend=()=>{
  const input=document.querySelector('.mobile-wukong-input');if(!input)return
  const text=input.value.trim();if(!text)return
  app.wukongMessages=[...(app.wukongMessages||[]),{mine:true,text},{mine:false,text:'我听到了。先给自己一点空间，再决定下一步。'}];render()
}
actions.mobileWukongPrompt=topic=>{app.wukongMessages=[...(app.wukongMessages||[]),{mine:true,text:topic},{mine:false,text:wukongMovieReply(topic)}];render()}
actions.layoutEdit=()=>{app.layoutEditing=!app.layoutEditing;render()}
actions.layoutMove=async token=>{
  const [indexText,deltaText]=String(token).split('|'),index=Number(indexText),delta=Number(deltaText),ordered=mobileCatalog(),target=index+delta
  if(!Number.isInteger(index)||!Number.isInteger(target)||target<0||target>=ordered.length)return
  const order=ordered.map(m=>m.id);[order[index],order[target]]=[order[target],order[index]]
  try{app.home.layout={order,columns:app.home.layout?.columns===2?2:3};await api('layout/save',app.home.layout);render();toast('应用顺序已保存')}catch(e){fail(e)}
}
actions.layoutColumns=async columns=>{
  columns=Number(columns);if(columns!==2&&columns!==3)return
  try{app.home.layout={order:mobileCatalog().map(m=>m.id),columns};await api('layout/save',app.home.layout);render();toast('卡片布局已保存')}catch(e){fail(e)}
}
actions.mobile=async id=>{
  const entry=app.home.catalog.find(x=>x.id===id)
  if(entry&&(!entry.native||entry.appId||id==='training'))return actions.openModule(id)
  closeAll();app.view=id;await actions.refresh();scrollTo(0,0)
}
actions.mobileMessage=async id=>{const row=(app.messages||[]).find(x=>x.id===id);if(!row)return;await api('feedback/read',{id});if(row.appealId)return actions.mobile('appeals');if(!row.feedbackId&&!row.dutyId)return actions.refresh();if(row.dutyId){const x=await api('duty/detail',{id:row.dutyId}),e=x.entry;return dialog('值日安排',`<p>${esc(x.plan.title)} · ${esc(e.date)}</p><div class="kv"><span>事项</span><div>${esc(e.task)}</div><span>地点</span><div>${esc(e.location||'—')}</div><span>时间</span><div>${esc(e.time||'全天')}</div><span>状态</span><div>${badge(e.status,e.status==='已完成'?'teal':'orange')}</div></div>`,e.status==='已完成'?'':btn('dutyComplete','标记已完成','Check','btn primary',e.id))}return actions.mobile('feedback')}
actions.myTask=id=>{
  const t=app.home.tasks.find(x=>x.id===id)
  const channel=t.channel||'个人征信',channelInfo=channels.find(c=>c[0]===channel)||channels[4],hasUpload=(t.attachments||[]).some(x=>x.channel===channel&&x.attached)
  const files=(t.attachments||[]).map(x=>`<div class="mini-uploaded"><b>${esc(x.channel)}</b><small>${esc(x.date)} · 已回传员工档案</small></div>`).join('')
  const slot=`<label class="mini-upload-slot"><span>${esc(channel)}（必传）</span><a href="${esc(channelInfo[4])}" target="_blank" rel="noreferrer noopener">先打开查询网址 ↗</a><input type="file" accept=".pdf,.png,.jpg,.jpeg" data-task-upload data-task-id="${esc(id)}" data-task-channel="${esc(channel)}"><small>完成查询后上传 PDF / 图片，未上传不能提交</small></label>`
  dialog(channel+'任务',badge(t.state)+kv({'核验渠道':channel,'目的':t.purpose,'查阅范围':t.scope,'授权期':t.start+' 至 '+t.expiry,'经办人':t.by,'人事回复':t.reply})+`<h3 class="mini-upload-title">${channel}材料</h3><p class="mini-upload-hint">先打开对应官方查询网址，按页面流程完成查询，上传本渠道结果。每条任务必须上传材料后才能点击已办理。</p><div class="mini-upload-grid">${slot}</div>${files?'<h3 class="mini-upload-title">已上传材料</h3>'+files:''}${hasUpload?'':'<div class="notice orange">请先上传本渠道材料</div>'}`+steps+
    link('copy','复制官方渠道说明','https://www.pbccrc.org.cn/zxfw/gr/cx/20241029/6bb3ada5b92641779ee33e06c30f1e4c.html','Copy'),
    (!t.closed?link('respond','撤回',id+'|已撤回'):'')+((!t.closed||t.state==='已复核')&&t.state!=='异议处理中'?btn('respond','提出异议','','btn',id+'|异议处理中'):'')+
    (hasUpload&&['待本人办理','待补充材料'].includes(t.state)?primary('respond','已办理','Check',id+'|本人已办理'):''))
}
let wukongSlot=-1
let wukongMotionFrame=0
function updateWukongMotion(){
  const max=Math.max(document.documentElement.scrollHeight-window.innerHeight,1)
  const progress=Math.min(1,Math.max(0,window.scrollY/max))
  const top=70+progress*8
  const drift=Math.sin(window.scrollY/180)*4
  document.documentElement.style.setProperty('--xw-top',top.toFixed(2)+'vh')
  document.documentElement.style.setProperty('--xw-drift',drift.toFixed(1)+'px')
}
function queueWukongMotion(){
  if(wukongMotionFrame)return
  wukongMotionFrame=requestAnimationFrame(()=>{wukongMotionFrame=0;updateWukongMotion()})
}
window.addEventListener('scroll',queueWukongMotion,{passive:true})
window.addEventListener('resize',queueWukongMotion)
updateWukongMotion()
function syncWukongFloating(){
  const slot=Math.floor(Date.now()/300000)
  if(slot===wukongSlot)return
  wukongSlot=slot
  const text=floatingAt(new Date())
  document.querySelectorAll('.xiaowukong-fab-bubble > span,.mobile-wukong-bubble').forEach(el=>{el.textContent=text})
}
syncWukongFloating()
setInterval(syncWukongFloating,30000)
let presenceTimer
async function syncPresence(){
  if(!getSession()||!app.home)return
  try{
    const value=await api('presence')
    if(!value||!app.home)return
    app.home.onlineEmployees=Number(value.onlineEmployees||0)
    app.home.onlineStaff=Number(value.onlineStaff||0)
    document.querySelectorAll('[data-online-employees]').forEach(el=>{el.textContent=String(app.home.onlineEmployees)})
  }catch{}
}
presenceTimer=setInterval(syncPresence,60000)
let alertTimer,alertBaselineReady=false,lastAlertTotal=0
function syncAlertBadge(){
  const total=Number(app.home?.messageCount||0)+Number(app.home?.notificationCount||0)+Number(app.home?.announcementCount||0)
  document.querySelector('.bell')?.classList.toggle('has-unread',total>0)
  return total
}
async function syncDesktopAlerts(){
  if(!getSession()||!app.home)return
  try{
    const next=await api('home')
    if(!next?.user||next.user.id!==app.home.user.id)return
    const previous=Number(app.home.messageCount||0)+Number(app.home.notificationCount||0)+Number(app.home.announcementCount||0)
    Object.assign(app.home,{messageCount:Number(next.messageCount||0),notificationCount:Number(next.notificationCount||0),announcementCount:Number(next.announcementCount||0),trainingReportCount:Number(next.trainingReportCount||0)})
    const total=syncAlertBadge()
    if(!alertBaselineReady){alertBaselineReady=true;lastAlertTotal=total;return}
    if(total>lastAlertTotal||total>previous){
      const amount=Math.max(1,total-lastAlertTotal,total-previous)
      toast('小悟空提醒你，有 '+amount+' 条新消息')
      if(document.hidden&&window.Notification?.permission==='granted')try{new Notification('小悟空提醒',{body:'有新的工作通知，请打开易码付百宝箱查看',tag:'ymf-workbench-alert'})}catch{}
    }
    lastAlertTotal=total
  }catch{}
}
alertTimer=setInterval(syncDesktopAlerts,30000)
syncDesktopAlerts()
document.addEventListener('change',async e=>{
  const input=e.target.closest('input[data-task-upload]')
  if(!input||!input.files?.[0])return
  const file=input.files[0]
  if(file.size>2*1024*1024){toast('文件请控制在 2 MB 内');input.value='';return}
  const reader=new FileReader()
  reader.onload=async()=>{
    try{await hr('taskAttachment',{id:input.dataset.taskId,channel:input.dataset.taskChannel,file:reader.result});toast('材料已上传并回传员工档案');await actions.refresh();actions.myTask(input.dataset.taskId)}catch(err){toast(err.message||'上传失败')}
    finally{input.value=''}
  }
  reader.readAsDataURL(file)
})
actions.respond=token=>{
  const [id,state]=token.split('|'),t=app.home.tasks.find(t=>t.id===id)
  formDialog(state,state==='本人已办理'?agree('我已在本人设备完成查询，将向经办人出示约定事项。'):state==='已撤回'?notice('撤回后本次任务将停止办理。'):area('feedback','说明需要核实的问题，请勿填写证件号或债务信息。'),'确认提交',async b=>{
    await hr('respond',{id,state,version:t.version,...b})
    closeAll();await actions.refresh();toast('已反馈给人事')
  })
}
async function start(){
  const {demo}=await api('mode');app.demo=demo
  if(app.phone){
    const page=new URLSearchParams(location.search).get('page')
    app.view=['hr','verify','launch','feedback','album','duty'].includes(page)?page:'home'
  }
  if(!getSession()){
    if(!app.phone||!demo&&!getSession('web')||new URLSearchParams(location.search).get('portal')==='merchant')return actions.login()
    if(demo){
      const {session}=await api('session',sessionRequest({demoUser:app.phone?'member':'admin'}))
      setSession(session)
    }
  }
  try{await actions.refresh()}catch(e){
    if(e.status!==401)throw e
    setSession('')
    if(!demo||!app.phone)return actions.login()
    const {session}=await api('session',sessionRequest({demoUser:app.phone?'member':'admin'}))
    setSession(session);await actions.refresh()
  }
}
if(!app.phone&&'serviceWorker' in navigator)navigator.serviceWorker.register('/service-worker.js').catch(()=>{})
window.addEventListener('hashchange',()=>{if(!app.phone&&app.home)actions.nav(location.hash.slice(1)).catch(fail)})
actions.reload=()=>location.reload()
const buildVersion=document.querySelector('meta[name="ymf-build"]')?.content||''
const pendingVersionKey='ymfPendingBuildVersion'
let updateWaiting=false,updateReloading=false
function hasActiveEditor(){
  const active=document.activeElement
  return !!active&&(/^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)||active.isContentEditable)
}
function hasWorkbenchSession(){
  return !!getSession()||!!getSession('web')
}
function forceWorkbenchUpdate(latest){
  if(updateReloading)return
  updateReloading=true
  try{localStorage.removeItem(pendingVersionKey)}catch{}
  const url=new URL(location.href)
  if(latest)url.searchParams.set('v',latest)
  location.replace(url.href)
}
function applyWorkbenchUpdate(latest){
  if(latest)try{localStorage.setItem(pendingVersionKey,latest)}catch{}
  if(hasWorkbenchSession()||app.home){
    updateWaiting=true
    toast('工作台有新版本，当前会话继续使用，退出后下次登录自动更新')
    return
  }
  forceWorkbenchUpdate(latest)
}
function setupAutoUpdate(){
  if(app.phone)return
  const checkVersion=async()=>{
    try{
      const response=await fetch('/version.json?ts='+Date.now(),{cache:'no-store'})
      if(!response.ok)return
      const latest=(await response.json()).version
      if(buildVersion&&latest&&latest!==buildVersion)applyWorkbenchUpdate(latest)
      else if(latest===buildVersion)try{localStorage.removeItem(pendingVersionKey)}catch{}
    }catch{}
  }
  checkVersion()
  setInterval(checkVersion,10*60*1000)
  if(!('serviceWorker' in navigator))return
  navigator.serviceWorker.register('/service-worker.js').then(registration=>{
    registration.update().catch(()=>{})
    navigator.serviceWorker.addEventListener('controllerchange',()=>{
      if(navigator.serviceWorker.controller)applyWorkbenchUpdate()
    })
  }).catch(()=>{})
  document.addEventListener('focusout',()=>{if(updateWaiting&&!hasActiveEditor())applyWorkbenchUpdate()})
}
setupAutoUpdate()
window.addEventListener('message',e=>{
  if(e.origin!==location.origin||e.data?.type!=='ymf-preview-session'||typeof e.data.token!=='string'||!e.data.token)return
  setSession(e.data.token)
  if(app.phone)actions.refresh().catch(fail)
})
start().catch(e=>{
  if(e.stale)return
  if($('#app').children.length)return fail(e)
  $('#app').innerHTML='<section class="login box"><h2>暂时无法打开后台</h2><p>'+esc(e.message)+'</p>'+
    primary('reload','重新加载','RefreshCw')+(app.home?btn('logout','退出登录','LogOut'):'')+'</section>'
})
