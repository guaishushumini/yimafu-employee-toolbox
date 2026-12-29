import {$,app,actions,icon,esc,btn,link,empty,toast,canOpenSystem} from './ui.js'

export const portals=[
  ['易码付工作后台','admin.payymf.com','LayoutDashboard','blue'],
  ['易码付智能设备','wx.payymf.com','Smartphone','teal'],
  ['易码付AI中台','xcx.payymf.com','Sparkles','purple']
]

// Only include business modules returned for this account. External sites
// keep their own sign-in, exactly as in the module center.
function applications(){
  const {catalog,grants,canHR}=app.home
  const modules=new Map(catalog.map(m=>[m.id,m]))
  const tools=[]
  const site=(i,id,sub,keywords)=>{
    const [name,host]=portals[i]
    tools.push({id,name,sub,host,keywords})
  }
  const add=(id,sub,keywords)=>{
    const m=modules.get(id)
    if(m)tools.push({id,name:m.name,sub,keywords,action:'openModule'})
    modules.delete(id)
  }
  site(2,'ai','探索商户 AI 应用','人工智能 智能体 AI助手 智能应用')
  add('verify','核验记录与设备状态','商户 门店 蜻蜓 刷脸 会员 开户 绑机')
  add('launch','授权、提审与上架','支付宝 发布 小程序 模板 商户')
  // 微信小程序上架属于系统管理，不放在工作台应用列表。
  modules.delete('wechat')
  if(!app.phone&&grants.battle)tools.push({id:'battle',name:'战役数据大屏',sub:app.home.hasBattleScreen?'N5 店转数据与排名':'追踪目标与团队排名',action:'nav',newTab:app.home.hasBattleScreen,keywords:'业绩 排行榜 战报 数据 指标'})
  if(!app.phone&&app.home.user.role!=='merchant'&&modules.has('feedback'))tools.push({id:'feedback',name:'吐槽大会',sub:'匿名反馈、建议与表扬',action:'nav',keywords:'吐槽 建议 表扬 求助 反馈'})
  add('hr',canHR?'员工风险排查与档案':'个人自查与任务进度',canHR?'复核 征信 自查 员工档案 官方查询':'征信 员工 任务')
  if(!app.phone&&grants.training){
    tools.push({id:'training',name:'培训中心',sub:'课程学习与考试查分',action:'nav',keywords:'培训 学习 视频 课件 考试 成绩'})
    // 培训中心在电脑端使用专门的课程工作台，避免把原生小程序分包再渲染成第二张卡片。
    modules.delete('training')
  }
  site(0,'office','管理易码付日常业务','业务系统 运营 工作后台')
  site(1,'hardware','查看设备运营数据','设备 统计 终端 综合平台 管理')
  for(const m of modules.values())tools.push({id:m.id,name:m.name,sub:m.summary,action:'openModule'})
  return tools
}
function systemApplications(){
  if(app.phone)return []
  return [
    ['merchants','商户管理',app.home.user.role==='agent'?'查看本人创建的商户':'开通登录与分配业务','新增商户 核验 硬件商城 服务类 商城 超市 商户账号 商户密码'],
    ['members','账号权限',app.home.user.role==='admin'?'开通管理员与业务账号':'管理名下代理商账号','员工账号 开通账号 重置密码 角色 登录编号 手机号'],
    ['agencies','代理商管理','分配业务和商家范围','代理商权限 代理商账号'],
    ['wechat','微信小程序上架','查看微信体验版、上架版本和最新设计同步状态','微信 小程序 体验版 上架 发布 设计'],
    ['appDisplay','应用显示','添加或隐藏后台和员工端应用','应用 显示 隐藏 上架 模块'],
    ['logs','操作日志','查询后台操作记录','操作人 操作历史'],
    ['demoTool','演示工具','切换管理员、员工和人事视角','演示 身份 员工 管理员 人事']
    ,['xiaowukongConfig','小悟空配置','管理关怀话术、每日语录与聊天开关','小悟空 情绪 关怀 语录 聊天 智能体']
  ].filter(([id])=>id==='demoTool'?app.home.demo:canOpenSystem(id)).map(([id,name,sub,keywords])=>({id,name,sub,keywords,action:'nav'}))
}

// Hand-drawn two-tone glyphs share the raised edges of the toolbox artwork.
const glyphs={
  ai:'<path d="M20 5c2.6 12.7 5.8 16 18 19-12.2 2.8-15.4 6-18 19-2.7-13-6-16.2-18-19C14 21 17.3 17.7 20 5Z"/><path d="M36 1c.9 6.6 2.6 8.4 9 10-6.4 1.3-8.1 3.5-9 10-1.4-6.5-3-8.7-9-10 6-1.6 7.6-3.4 9-10Z" fill="#fee293"/><path d="M37 30q1 6 7 7-6 1-7 7-1-6-7-7 6-1 7-7Z" opacity=".8"/>',
  verify:'<g stroke="white" fill="none" stroke-width="4" stroke-linecap="round"><path d="M6 16V9q0-3 3-3h7m16 0h7q3 0 3 3v7m0 16v7q0 3-3 3h-7M16 42H9q-3 0-3-3v-7M17 17v4m14-4v4M17 29q7 8 14 0"/></g>',
  launch:'<path d="m12 25-9-1 9-10q2-2 11 0M24 36l1 9 10-9q2-2 0-11M13 33Q3 36 4 44q8 0 11-9" fill="#a4f4ff"/><path fill-rule="evenodd" d="M12 27C21 11 29 4 44 4 44 19 37 27 21 36Zm14-9a4.6 4.6 0 1 0 9.2 0 4.6 4.6 0 1 0-9.2 0"/>',
  battle:'<rect x="6" y="27" width="8" height="15" rx="2.5" fill="#ffdda7"/><rect x="20" y="20" width="8" height="22" rx="2.5" opacity=".86"/><rect x="34" y="13" width="8" height="29" rx="2.5"/><path d="m6 19 12-10 7 3L36 4" fill="none" stroke="white" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>',
  feedback:'<path d="M7 9q0-4 4-4h26q4 0 4 4v18q0 4-4 4H22l-8 7v-7h-3q-4 0-4-4Z" fill="none" stroke="white" stroke-width="3" stroke-linejoin="round"/><path d="M15 15h18M15 22h11" stroke="#ffd36f" stroke-width="3" stroke-linecap="round"/>' ,
  hr:'<circle cx="34" cy="17" r="7" opacity=".65"/><path opacity=".65" d="M24 40v-4c0-13 22-13 22 0v4Z"/><circle cx="18" cy="15" r="9"/><path d="M3 39q0-13 15-13t15 13q0 2-2 2H5q-2 0-2-2Z"/>',
  training:'<path opacity=".72" d="M9 23v10q15 14 30 0V23l-15 7Z"/><path d="M2 16 23 6q1-.5 2 0l21 10q2 1 0 2L25 28q-1 .5-2 0L2 18q-2-1 0-2Z"/><path d="M44 18v14" stroke="white" stroke-width="3" stroke-linecap="round"/>',
  office:'<rect x="5" y="5" width="16" height="21" rx="4"/><rect x="26" y="5" width="17" height="12" rx="4" fill="#a1ecff"/><rect x="5" y="31" width="16" height="12" rx="4" fill="#a1ecff"/><rect x="26" y="22" width="17" height="21" rx="4"/>',
  hardware:'<path fill-rule="evenodd" d="M12 4h24q4 0 4 4v24q0 4-4 4H12q-4 0-4-4V8q0-4 4-4Zm1 6v18h22V10Z"/><path d="M18 36h12l5 6H13Z" fill="#b0ffeb"/><path d="M18 17q6-6 12 0m-9 4q3-3 6 0" fill="none" stroke="white" stroke-width="3" stroke-linecap="round"/><circle cx="24" cy="25" r="1.4"/>',
  guide:'<path d="M5 7q11-2 17 4v30q-6-6-17-4ZM43 7Q32 5 26 11v30q6-6 17-4Z"/>'
}
function art(id){
  const adminIcon=({__proto__:null,merchants:['House','launch'],members:['UsersRound','hr'],agencies:['Landmark','verify'],wechat:['Smartphone','verify'],appDisplay:['PanelsTopLeft','training'],logs:['History','training'],demoTool:['UsersRound','verify'],album:['LibraryBig','album']})[id]
  if(adminIcon)return `<span class="ymf-icon ymf-${adminIcon[1]}">${icon(adminIcon[0],28)}</span>`
  const kind=Object.hasOwn(glyphs,id)?id:'guide'
  return `<span class="ymf-icon ymf-${kind}"><svg viewBox="0 0 48 48" aria-hidden="true">${glyphs[kind]}</svg></span>`
}
const key=kind=>'ymf.home.v1.'+app.home.user.id+'.'+kind
const fallback=new Map()
function ids(kind){
  const k=key(kind)
  try{
    const a=JSON.parse(localStorage.getItem(k))
    if(Array.isArray(a))return a.filter(x=>typeof x==='string')
  }catch{}
  return fallback.get(k)||[]
}
function save(kind,items){
  const k=key(kind)
  fallback.set(k,items)
  try{localStorage.setItem(k,JSON.stringify(items))}catch{}
}
function card(tool,stars){
  const {id,name,sub,host,action,newTab}=tool
  const saved=stars.has(id),title=(saved?'取消收藏':'收藏')+name
  const attrs=host?`href="https://${host}/" target="_blank" rel="noopener noreferrer"`:`type="button" data-act="${action}" data-id="${esc(id)}"`
  const tag=host?'a':'button'
  return `<article class="ymf-card">
    <${tag} class="ymf-open" ${attrs} data-tool="${esc(id)}" aria-label="${esc(name+(host||newTab?'（新标签页打开）':''))}">
      ${art(id)}<b>${esc(name)}${host||newTab?icon('ArrowUpRight',16):''}</b><span class="ymf-desc">${esc(sub)}</span>
    </${tag}>
    <button class="ymf-star" data-act="ymfStar" data-id="${esc(id)}" aria-label="${esc(title)}" title="${esc(title)}" aria-pressed="${saved}">${icon('Star',18)}</button>
  </article>`
}
const modes=[['all','全部应用','LayoutGrid'],['stars','我的收藏','Star'],['recent','最近使用','History']]
const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/\s+/g,'')
function results(mode,query){
  const tools=applications(),stars=new Set(ids('stars')),q=normalize(query)
  const available=new Map(tools.map(t=>[t.id,t]))
  const group=mode==='all'?tools:ids(mode).map(id=>available.get(id)).filter(Boolean)
  const found=group.filter(t=>!q||normalize([t.name,t.sub,t.host,t.keywords].join(' ')).includes(q))
  if(found.length)return found.map(t=>card(t,stars)).join('')
  const [title,msg]=q?['没有找到匹配的应用','试试其他关键词，或查看全部应用。']:mode==='stars'?['还没有收藏','点击应用右上角的星标，即可收藏。']:['还没有使用记录','打开过的应用会出现在这里。']
  return '<div class="ymf-empty">'+empty(title,msg)+link('ymfAll','查看全部应用')+'</div>'
}
function paint(){
  const root=$('.ymf-home')
  if(!root)return
  const q=$('.ymf-search input',root).value
  const mode=root.dataset.mode
  for(const el of root.querySelectorAll('[data-act=ymfMode]'))el.setAttribute('aria-pressed',String(el.dataset.id===mode))
  $('.ymf-clear',root).hidden=!q
  $('kbd',root).hidden=!!q
  $('.ymf-grid',root).innerHTML=results(mode,q)
}
actions.ymfMode=id=>{
  $('.ymf-home').dataset.mode=id
  paint()
}
actions.ymfClear=()=>{
  const input=$('.ymf-search input')
  input.value='';paint();input.focus()
}
actions.ymfAll=()=>{actions.ymfMode('all');actions.ymfClear()}
actions.ymfStar=id=>{
  const stars=ids('stars'),remove=stars.includes(id)
  save('stars',remove?stars.filter(x=>x!==id):[id,...stars])
  const focus=document.activeElement?.matches('.ymf-star')
  paint()
  if(focus)Array.from(document.querySelectorAll('.ymf-star')).find(el=>el.dataset.id===id)?.focus({preventScroll:true})
  toast(remove?'已取消收藏':'已加入我的收藏')
}
document.addEventListener('input',e=>{
  if(e.target.matches('.ymf-search input')){
    if(e.target.value.trim())$('.ymf-home').dataset.mode='all'
    paint()
  }
})
document.addEventListener('keydown',e=>{
  const input=$('.ymf-search input')
  if(!input||e.isComposing||$('dialog[open]'))return
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();input.focus();input.select()}
  if(e.target!==input)return
  if(e.key==='Escape'){actions.ymfClear();input.blur()}
  if(e.key==='Enter'&&input.value.trim()){e.preventDefault();$('.ymf-open')?.click()}
})
function remember(e){
  const target=e.target.closest('.ymf-open')
  if(!target||e.button>1)return
  const id=target.dataset.tool
  save('recent',[id,...ids('recent').filter(x=>x!==id)].slice(0,16))
}
document.addEventListener('click',remember,true)
document.addEventListener('auxclick',remember,true)

export function workbench(){
  const {user,tasks,grants}=app.home
  const system=systemApplications()
  const n=tasks.filter(t=>!t.closed).length
  const canSeePresence=['admin','manager','hr'].includes(user.role)
  const presence=canSeePresence?`<span class="ymf-presence" title="最近两分钟有客户端请求的员工">${icon('UsersRound',14)}员工在线 <b data-online-employees>${Number(app.home.onlineEmployees||0)}</b></span>`:''
  const hour=new Date().getHours()
  const greeting=hour<6?'夜深了':hour<12?'上午好':hour<14?'中午好':hour<18?'下午好':'晚上好'
  const hotkey=/Mac|iPhone|iPad/.test(navigator.platform)?'⌘ K':'Ctrl K'
  return `<div class="ymf-home" data-mode="all">
    <section class="ymf-hero">
      <div class="ymf-sky" aria-hidden="true"><i></i><i></i><i></i><img src="/assets/treasure.png" alt=""></div>
      <div class="ymf-intro">
        <div class="ymf-hello"><strong>${greeting}，${esc(user.name)}</strong>${n?link('openModule',n+' 项个人待办','hr','ClipboardCheck'):''}${presence}</div>
        <h1>如你所想，<span>易码付百宝箱</span></h1>
        <p>各种 AI 应用，一站式备齐</p>
        <div class="ymf-search" role="search">${icon('Search',21)}<input type="text" autocomplete="off" maxlength="80" aria-label="搜索应用或功能" placeholder="搜索应用名称或功能" enterkeyhint="search"><kbd>${hotkey}</kbd><button type="button" class="ico ymf-clear" hidden data-act="ymfClear" aria-label="清空搜索">${icon('X',20)}</button></div>
        <button class="ymf-hero-companion" type="button" data-act="xiaowukong"><img src="/assets/Xiaowukong.png" alt="小悟空"><span><b>小悟空陪你工作</b><small>累了就聊两句，给自己一点温柔的鼓励</small></span><span class="ymf-hero-companion-arrow">${icon('ArrowUpRight',17)}</span></button>
      </div>
    </section>
    <div class="ymf-bar"><div class="ymf-tabs" role="group" aria-label="应用分类">${modes.map(([id,title,ic])=>btn('ymfMode',title,ic,'ymf-tab',id,'aria-pressed="'+(id==='all')+'"')).join('')}</div>
    ${app.phone?'':'<div class="ymf-links">'+(grants.modules?btn('editModule','创建模块','Plus','btn ymf-create'):'')+link('nav','模块中心','modules','Boxes')+'</div>'}</div>
    <div class="ymf-grid" aria-live="polite">${results('all','')}</div>
    ${system.length?'<section class="ymf-system-panel"><div class="ymf-section-title"><div><h2>系统设置</h2><p>账号、应用显示、微信上架、智能体配置和操作记录</p></div><span>'+icon('ShieldCheck',19)+'</span></div><div class="ymf-grid">'+system.map(t=>card(t,new Set(ids('stars')))).join('')+'</div></section>':''}
    <button class="xiaowukong-fab" data-act="xiaowukong" aria-label="打开小悟空" ${app.canCall?'title="长按或按 Shift + Enter 呼叫员工" aria-keyshortcuts="Shift+Enter"':''}><span class="xiaowukong-fab-bubble"><b>悟空碎碎念</b><span>你不是走得慢，只是背着别人看不见的重量。</span><i></i></span><span class="xiaowukong-fab-orb"><img draggable="false" src="/assets/Xiaowukong.png" alt=""></span><span class="xiaowukong-fab-copy"><b>小悟空</b><small>${app.canCall?'点按聊天 · 长按呼叫员工':'陪你聊两句'}</small></span></button>
  </div>`
}
