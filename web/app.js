import {loadLaunch,launchPage} from './launch.js'
import {loadVerify,verifyPage} from './verify.js'
import {accessPage} from './access.js'
import {loadBattle,battle,bindBattle,leaveBattle} from './battle.js'
import {loadTraining,training,bindTraining} from './training.js'
const pcTraining=['training','培训中心','GraduationCap']
import {$,app,actions,api,hr,btn,link,primary,icon,tile,badge,esc,roleName,dialog,closeAll,toast,fail,input,setSession,empty,formDialog,area,agree,notice,kv} from './ui.js'
import {nav,riskPage,pageList,listRows,sources,pending} from './hr/pages.js'
import {steps} from './hr/actions.js'
import {work,modules,logs,logRows,moduleCards,manage} from './platform.js'
const main=[['work','工作台','LayoutDashboard'],['modules','模块中心','Boxes']]
const services=[['verify','易码付核验通','ScanFace'],['launch','支付宝小程序上架','Rocket']]
const business=[['battle','战役数据大屏','Activity']]
const admin=[['members','账号权限','UsersRound'],['agencies','代理商管理','Landmark'],['logs','操作日志','History']]
const current=()=>[...main,...services,...business,...nav,...admin,pcTraining].find(x=>x[0]===app.page)
const isHr=()=>nav.some(x=>x[0]===app.page)
const permitted=k=>services.some(([id])=>id===k)?app.home.catalog.some(m=>m.id===k):!['training','battle'].includes(k)||app.home.grants[k]>0
function sections(){
  const {canHR,user}=app.home
  return [
    ['services','商户服务',services],
    ['business','业务运营',business],
    ['hr',canHR?'人事百宝箱':'员工学习',canHR?[nav[0],pcTraining,...nav.slice(1)]:[pcTraining]],
    ['system','系统管理',user.role==='admin'?admin:[]]
  ]
}
const folded=new Set(['hr'])
function resetSidebar(){folded.clear();folded.add('hr')}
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
    const count=k==='review'&&h?h.records.filter(pending).length:0
    return btn('nav','<span>'+title+'</span>'+(count?'<em>'+count+'</em>':''),ic,'nav '+(k===app.page?'active':''),k,'title="'+title+'"')
  }).join('')
  return `<aside><button class="brand" data-act="nav" data-id="work"><img src="/assets/brand.svg" alt=""><span>易码付百宝箱<small>管理后台</small></span></button>
  <nav>${items(main)}${sections().map(([key,title,rows])=>{
    const links=items(rows)
    if(!links)return ''
    const hidden=folded.has(key)
    return `<section class="navgroup"><button class="section-label" data-act="section" data-id="${key}" title="${title}" aria-label="${title}" aria-expanded="${!hidden}" aria-controls="nav-${key}"><span>${title}</span>${icon('ChevronDown',16)}</button><div id="nav-${key}" ${hidden?'hidden':''}>${links}</div></section>`
  }).join('')}</nav>
  <div class="bottom">${btn('dev','<span>开发指南</span>','CodeXml','nav')}${btn('help','<span>使用帮助</span>','CircleHelp','nav')}
  <div class="local">${icon('LockKeyhole',15)}<span>${home.demo?'本机演示':'易码付'} · 加密存储</span></div></div></aside>
  <button class="scrim" data-act="collapse" aria-label="隐藏菜单"></button>`
}
function top(){
  const {home,h}=app
  const count=h?.records.filter(pending).length||home.tasks.filter(t=>!t.closed).length
  return `<header class="row"><div class="actions">${btn('collapse','','PanelLeft','ico')}<i class="line"></i><div class="crumb">${sections().find(([, ,rows])=>rows.some(([id])=>id===app.page))?.[1]||'易码付百宝箱'}${icon('ChevronRight',15)}</div><b>${current()[1]}</b></div>
    <div class="actions userbar">${btn('preview','小程序预览','Smartphone','btn preview')}<div class="bell">${btn('inbox','','Bell','ico')}${count?'<i></i>':''}</div><i class="line"></i>
    <button data-act="profile" class="actions profilebtn"><img src="/assets/avatar.svg" alt=""><b>${esc(home.user.name)}</b>${icon('ChevronDown',15)}</button></div></header>`
}
function render(){
  if(app.phone)return mobile()
  if(app.page==='battle'){ $('#app').innerHTML=battle();bindBattle();return }
  const fn=({work,modules,sources,risk:riskPage,members:accessPage,agencies:accessPage,verify:verifyPage,launch:launchPage,logs,training})[app.page]||pageList
  $('#app').innerHTML=sidebar()+'<div class="shell">'+top()+'<main>'+fn()+'</main></div>'
  if(app.page==='training')bindTraining()
}
let version=0
actions.refresh=async()=>{
  const v=++version
  const home=await api('home')
  if(v!==version)return
  app.home=home
  if((app.phone&&['training','battle'].includes(app.page))||!current()||!permitted(app.page)||(isHr()&&!home.canHR)||(admin.some(x=>x[0]===app.page)&&home.user.role!=='admin'))app.page='work'
  if(app.page==='battle'){await loadBattle();if(v===version)render();return}
  if(app.phone&&((['verify','launch'].includes(app.view)&&!permitted(app.view))||(!home.grants.modules&&app.view==='create')||(!home.catalog.some(x=>x.id==='hr')&&['hr','desk','guide'].includes(app.view))))app.view='home'
  if((app.phone?app.view:app.page)==='launch')await loadLaunch()
  if(app.phone?app.view==='verify':app.page==='verify')await loadVerify()
  if(v!==version)return
  app.h=home.canHR&&(!['verify','launch'].includes(app.phone?app.view:app.page)&&!['members','agencies'].includes(app.page))?await hr('dashboard'):null
  if(!app.phone&&app.page==='training')await loadTraining()
  if(app.page==='logs')app.logs=await api('logs')
  if(['members','agencies'].includes(app.page))app.access=await api('access/list')
  if(v===version)render()
}
actions.nav=async(k,el)=>{
  const group=sections().find(([, ,rows])=>rows.some(([id])=>id===k))
  if(group)folded.delete(group[0])
  if(app.page==='battle'&&k!=='battle')leaveBattle()
  closeAll();document.body.classList.remove('expanded')
  Object.assign(app,{page:k,filter:el?.dataset.filter||'',query:'',index:1})
  if(app.phone){app.view='desk';app.page=k}
  else history.replaceState(null,'','#'+k)
  await actions.refresh();window.scrollTo(0,0)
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
actions.inbox=()=>{
  const entries=[]
  if(app.home.canHR&&app.h){
    const review=app.h.records.filter(pending).length
    const count=app.h.tasks.filter(t=>['本人已办理','异议处理中','已出示待复核'].includes(t.state)).length
    if(review)entries.push(['review','待复核的员工记录',review])
    if(count)entries.push(['credit','需跟进的征信任务',count])
  }
  const n=app.home.modules.filter(m=>m.status==='待审核').length
  if(n&&app.home.grants.modules===2)entries.push(['modules','待审核的模块',n])
  dialog('待办提醒',entries.map(([page,label,count])=>`<button class="row pick" data-act="nav" data-id="${page}"><b>${label}</b>${count} 项 ${icon('ChevronRight')}</button>`).join('')||empty('暂无待办'))
}
actions.profile=()=>dialog('当前账号',kv({'姓名':app.home.user.name,'角色':roleName[app.home.user.role],'工号':app.home.user.no})+switches(),btn('logout','退出登录','LogOut'))
function switches(){
  return app.home.demo?'<h3>切换演示身份</h3>'+app.home.demoUsers.map(u=>`<button class="pick row" data-act="switch" data-id="${u.id}">${u.name} · ${roleName[u.role]}${u.id===app.home.user.id?icon('Check'):icon('ChevronRight')}</button>`).join(''):''
}
actions.switch=async id=>{
  const {session}=await api('session',{demoUser:id})
  setSession(session);resetSidebar();closeAll();app.view='home';app.page='';await actions.refresh()
}
actions.logout=async()=>{await api('logout');setSession('');actions.login()}
actions.login=()=>{
  leaveBattle()
  resetSidebar();app.launch=null;app.home=null;app.h=null;app.access=null
  closeAll()
  $('#app').innerHTML=`<div class="login box"><img src="/assets/brand.svg" width="56" alt=""><h1>易码付百宝箱</h1><p>内部工作台</p><form class="stack">${app.demo?'':input('token','请输入个人登录凭证',256,'','type="password" required')}<div class="error"></div><button class="btn primary">${app.demo?'进入演示':'登录'}</button></form></div>`
  $('form').onSave=async b=>{
    try{
      const {session}=await api('session',{...b,demoUser:app.phone?'member':'admin'})
      setSession(session);app.page=location.hash.slice(1);await actions.refresh()
    }catch(e){$('.error').textContent=e.message}
  }
}
actions.preview=id=>{
  const d=dialog('小程序预览',`<iframe title="员工小程序" src="/?phone=1${id==='hr'?'&page=hr':['verify','launch'].includes(app.page)?'&page='+app.page:''}"></iframe>`,'','phonebox')
  d.addEventListener('cancel',()=>actions.refresh().catch(fail))
  $('.dtop button',d).addEventListener('click',()=>actions.refresh().catch(fail))
}
const taskRow=t=>`<button class="mrow" data-act="myTask" data-id="${t.id}">${tile('FileCheck2','blue')}<span><b>个人征信自查</b><small>截止 ${t.expiry}</small></span>${badge(t.state)}${icon('ChevronRight',15)}</button>`
const pages={launch:'支付宝小程序上架',verify:'易码付核验通',home:'易码付百宝箱',hr:'人事百宝箱',create:'创作中心',me:'我的',desk:'风险排查',guide:'自查指引'}
function mobile(){
  const {tasks,user,canHR}=app.home
  const p=app.view||'home'
  let body=''
  const title=s=>'<h2>'+s+'</h2>'
  if(p==='home')body=`<div class="mhero"><img class="art" src="/assets/shield.svg" alt=""><h1>你好，${esc(user.name)}</h1><p>今天有 <b>${tasks.filter(t=>!t.closed).length}</b> 项待办</p></div>${title('我的应用')}<div class="stack">${moduleCards()}</div>${title('个人任务')}<div class="box">${tasks.map(taskRow).join('')||empty('还没有任务')}</div>`
  if(p==='launch')body=launchPage()
  if(p==='verify')body=verifyPage()
  if(p==='hr')body=`<div class="mhero"><img class="art" src="/assets/shield.svg" alt=""><h1>人事百宝箱</h1><p>员工自查与进度跟踪</p></div>
    ${canHR?'<button class="box mrow" data-act="nav" data-id="risk">'+tile('ShieldCheck')+'<span>员工风险排查</span>'+icon('ChevronRight')+'</button>':''}
    ${title('我的核验任务')}<div class="box">${tasks.map(taskRow).join('')||empty('暂无任务')}</div>
    ${title('办理帮助')}<div class="box"><button class="mrow" data-act="mobile" data-id="guide">${tile('BookOpen','teal')}<span>个人征信自查指引</span>${icon('ChevronRight')}</button></div>`
  if(p==='desk'&&canHR)body=`<div class="desk"><div class="actions wrap">${nav.map(([k,name])=>btn('nav',name,'',k===app.page?'btn primary':'btn',k)).join('')}</div>${app.page==='risk'?riskPage():app.page==='sources'?sources():pageList()}</div>`
  if(p==='guide')body='<div class="box item">'+steps+link('copy','复制征信中心网址','https://www.pbccrc.org.cn/','Copy')+'</div>'
  if(p==='create')body=primary('editModule','创建模块')+title('我的模块')+app.home.modules.filter(m=>m.ownerId===user.id).map(manage).join('')
  if(p==='me')body=`<div class="box item">${kv({'姓名':user.name,'工号':user.no,'角色':roleName[user.role]})}${switches()}${btn('refresh','刷新数据','RefreshCw')}</div>`
  const back=!['home','create','me'].includes(p)
  $('#app').innerHTML=`<div class="mobile"><div class="mtop">${back?btn('mobile','','ChevronLeft','ico',p==='desk'||p==='guide'?'hr':'home'):''}${pages[p]}<span>•••　◉</span></div>
    <div class="mbody">${body}</div><div class="mtabs">${[['home','首页','House'],['create','创作','LayoutGrid'],['me','我的','UserRound']].filter(([k])=>k!=='create'||app.home.grants.modules).map(([id,name,ic])=>btn('mobile',name,ic,'mtab '+(id===p?'on':''),id)).join('')}</div></div>`
}
actions.mobile=async id=>{closeAll();app.view=id;await actions.refresh();scrollTo(0,0)}
actions.myTask=id=>{
  const t=app.home.tasks.find(x=>x.id===id)
  dialog('个人征信自查',badge(t.state)+kv({'目的':t.purpose,'查阅范围':t.scope,'授权期':t.start+' 至 '+t.expiry,'经办人':t.by,'本人反馈':t.feedback,'人事回复':t.reply})+steps+
    link('copy','复制官方渠道说明','https://www.pbccrc.org.cn/zxfw/gr/cx/20241029/6bb3ada5b92641779ee33e06c30f1e4c.html','Copy'),
    (!t.closed?link('respond','撤回',id+'|已撤回'):'')+((!t.closed||t.state==='已复核')&&t.state!=='异议处理中'?btn('respond','提出异议','','btn',id+'|异议处理中'):'')+
    (['待本人办理','待补充材料'].includes(t.state)?primary('respond','已办理','Check',id+'|本人已办理'):''))
}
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
    app.view=['hr','verify','launch'].includes(page)?page:'home'
  }
  if(!sessionStorage.getItem(app.phone?'miniSession':'webSession')){
    if(!demo&&(!app.phone||!sessionStorage.webSession))return actions.login()
    if(demo){
      const {session}=await api('session',{demoUser:app.phone?'member':'admin'})
      setSession(session)
    }
  }
  try{await actions.refresh()}catch(e){
    if(e.status!==401)throw e
    if(!demo)return actions.login()
    const {session}=await api('session',{demoUser:app.phone?'member':'admin'})
    setSession(session);await actions.refresh()
  }
}
window.addEventListener('hashchange',()=>{if(!app.phone&&app.home)actions.nav(location.hash.slice(1)).catch(fail)})
start().catch(fail)
