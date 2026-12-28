import {$,app,api,actions,btn,primary,link,icon,badge,tile,esc,roleName,pageHead,head,empty,table,dialog,formDialog,confirmAction,agree,closeAll,toast,field,input,select,area,notice,kv,filterbar,paginate,matches} from './ui.js'
import {portals,workbench} from './workbench.js'
import {contentCount} from './xiaowukong-content.js'
export {workbench as work,workbench as moduleCards}
const isAdmin=()=>app.home.grants.modules===2
export function manage(m){
  const own=m.ownerId===app.home.user.id
  const active=m.active
  return `<section class="box item"><div class="row">${tile(m.id==='album'?'LibraryBig':m.id==='launch'?'Rocket':m.id==='verify'?'ScanFace':m.native?'BriefcaseBusiness':'BookOpen',m.id==='verify'?'teal':m.id==='album'?'purple':m.native?'blue':'purple')}${badge(m.status&&m.status!=='已发布'?m.status:active?'已启用':'已下架')}</div>
    <h2>${esc(m.draft?.name||m.name)}</h2><p>${esc(m.draft?.summary||m.summary)}</p>
    <small>${esc(m.native?'原生分包 · '+m.id:m.owner+' · 图文指引')}${m.version?'　v'+m.version:''}${m.live&&m.status!=='已发布'?(active?' · 旧版在线':' · 已下架'):''}</small>
    ${m.reason?notice('退回意见 · '+esc(m.reason),'orange'):''}
    <div class="actions wrap">
    ${m.native?(active?link('openModule','进入模块',m.id):''):link('readDraft','查看内容',m.id)}
    ${!m.native&&own&&m.status!=='待审核'?link('editModule','编辑',m.id):''}
    ${isAdmin()&&m.status==='待审核'?link('reviewModule','审核',m.id):''}
    ${(m.native?app.home.user.role==='admin':isAdmin()&&m.live)?link('toggle',active?'下架':'启用',m.id):''}</div></section>`
}
function battleCard(){
  const {user,hasBattleScreen:external,demo}=app.home
  return '<section class="box item"><div class="row">'+tile('Activity','orange')+badge(external?'N5 店转':'自定义战役','blue')+'</div>'+
    '<h2>战役数据大屏</h2><p>'+(external?'查看易码付 N5 店转数据与排名。':'追踪战役目标、战队进度和个人排名。')+'</p>'+
    '<div class="actions wrap">'+link('nav','打开大屏','battle',external?'ArrowUpRight':'')+
    (external?link('nav','自定义战役','campaigns'):'')+
    (user.role==='admin'&&!demo?link('battleLink','设置链接'):'')+'</div></section>'
}
actions.battleLink=()=>{
  const current=app.home.hasBattleScreen
  formDialog('设置战役大屏链接',notice('有战役权限的公司账号将打开此大屏。代理商继续查看本组织战役。')+
    field('易码付 N5 大屏链接',input('url','https://admin.payymf.com/n5-screen/#…',160,'','required type="url" spellcheck="false"'))+
    agree('已核对访问范围，确认更新公司大屏入口。'),'保存链接',
    b=>change('battle/setScreen',b,'战役大屏链接已保存'),current?link('restoreBattle','恢复自定义战役'):'')
}
actions.restoreBattle=()=>confirmAction('恢复自定义战役','公司大屏将恢复显示百宝箱内的战役，已有战报和 N5 平台数据将保留。','确认恢复',
  ()=>change('battle/setScreen',{agree:true,reset:true},'已恢复自定义战役'))
export function modules(){
  const create=app.home.grants.modules
  const links=portals.map(([name,host,ic,color])=>`<a class="box site-card" href="https://${host}/" target="_blank" rel="noopener noreferrer" aria-label="${name}（新标签页打开）">${tile(ic,color,22)}<span><b>${name}</b><small>${host}</small></span>${icon('ArrowUpRight',19)}</a>`)
  const cards=[...app.home.built,...app.home.modules].filter(m=>m.id!=='wechat').map(manage)
  if(!app.phone&&app.home.grants.battle)cards.push(battleCard())
  return pageHead('模块中心','访问常用系统，管理已授权的业务模块。',create?btn('dev','开发指南','CodeXml')+primary('editModule','创建模块'):'')+
    head('常用系统')+'<div class="site-grid">'+links.join('')+'</div>'+head('业务模块')+
    '<div class="grid">'+(cards.join('')||empty('暂无已授权的模块'))+'</div>'
}

function displayCard(m){
  const live=m.live||m
  const canToggle=!!m.native||!!m.live
  const title=m.native?'系统内置应用':'自定义模块'
  return `<section class="box item app-display-card"><div class="row">${tile(m.id==='wechat'?'Smartphone':m.id==='launch'?'Rocket':m.id==='verify'?'ScanFace':m.id==='album'?'LibraryBig':m.native?'BriefcaseBusiness':'BookOpen',m.active?'blue':'gray')} ${badge(m.active?'已显示':'已隐藏',m.active?'teal':'gray')}</div><h2>${esc(live.name||m.name)}</h2><p>${esc(live.summary||m.summary||'')}</p><small>${title}${m.version?'　v'+m.version:''}</small><div class="actions">${canToggle?btn('toggle',m.active?'隐藏应用':'显示应用',m.active?'EyeOff':'Eye','btn',m.id):notice('请先发布模块','orange')}</div></section>`
}
export function appVisibility(){
  const built=app.home.built.filter(m=>m.native)
  const custom=app.home.modules.filter(m=>m.live)
  return pageHead('应用显示','统一管理后台和员工端可见的应用，隐藏后入口会保留配置但不再展示。')+
    notice('新增的原生功能和已发布模块都可以在这里显示或隐藏。微信小程序上架已归入系统管理，不会出现在工作台的应用列表。')+
    head('原生应用')+'<div class="grid app-display-grid">'+(built.map(displayCard).join('')||empty('暂无原生应用'))+'</div>'+
    head('已发布模块')+'<div class="grid app-display-grid">'+(custom.map(displayCard).join('')||empty('暂无已发布模块'))+'</div>'
}
const mod=id=>app.home.modules.find(m=>m.id===id)
const xwSetting=(key,fallback)=>{
  try{return localStorage.getItem('ymf.xiaowukong.'+key) ?? fallback}catch{return fallback}
}
export function xiaowukongConfig(){
  const enabled=xwSetting('enabled','1')==='1',chat=xwSetting('chat','1')==='1'
  return pageHead('小悟空配置','管理员设置员工可见的关怀内容、每周轮换和聊天能力。')+
    notice('小悟空是百宝箱里的J A R V I S 情绪陪伴智能体，员工从右下角入口打开。内置共'+contentCount()+'条情绪共鸣内容，每周自动换一组，漂浮话术每10分钟更新。它不会占用应用卡片，也不会改变吐槽大会的消息提醒。')+
    '<div class="xiaowukong-admin-grid">'+
    '<section class="box item xiaowukong-settings" data-wukong-settings><div class="row"><div><h2>基础设置</h2><p>控制入口和员工可用能力</p></div>'+badge(enabled?'已启用':'已停用',enabled?'teal':'gray')+'</div>'+
      '<label class="setting-line"><span><b>员工端显示小悟空</b><small>网页端和微信小程序都显示悬浮入口</small></span><input type="checkbox" name="enabled" '+(enabled?'checked':'')+'></label>'+
      '<label class="setting-line"><span><b>允许员工和小悟空聊天</b><small>员工可以输入心情或工作压力，小悟空只做陪伴回应</small></span><input type="checkbox" name="chat" '+(chat?'checked':'')+'></label>'+
      '<label class="field"><span>每日更新时段</span><select name="refresh"><option>每天 09:00</option><option '+(xwSetting('refresh','')==='每天 12:00'?'selected':'')+'>每天 12:00</option><option '+(xwSetting('refresh','')==='每天 18:00'?'selected':'')+'>每天 18:00</option></select></label>'+
      '<label class="field"><span>陪伴语气</span><select name="tone"><option>温柔关怀</option><option '+(xwSetting('tone','')==='元气打气'?'selected':'')+'>元气打气</option><option '+(xwSetting('tone','')==='轻松幽默'?'selected':'')+'>轻松幽默</option></select></label>'+
      '<button class="btn primary" data-act="xiaowukongSave" type="button">保存小悟空配置</button></section>'+
    '<section class="box item xiaowukong-library"><div><h2>每日内容库</h2><p>内置 ${contentCount()} 条情绪共鸣内容，每周自动换一组。漂浮话术每10分钟更换一次，管理员仍可补充自己的内容。</p></div>'+
      '<label class="field"><span>关怀话术</span><textarea name="care" rows="4" data-wukong-settings-text placeholder="每行一条">'+esc(xwSetting('care','师父，今天也辛苦了，先喝口水再继续。\n把肩膀放松一点，慢一点也没关系。'))+'</textarea></label>'+
      '<label class="field"><span>喜欢的名言</span><textarea name="quotes" rows="4" data-wukong-settings-text placeholder="每行一条">'+esc(xwSetting('quotes','你不是走得慢，只是背着别人看不见的重量。\n请相信现在的坚持有意义。'))+'</textarea></label>'+
      '<label class="field"><span>打鸡血语录</span><textarea name="boost" rows="4" data-wukong-settings-text placeholder="每行一条">'+esc(xwSetting('boost','你不需要燃烧自己，也可以稳稳地发光。\n把今天过好就已经很勇敢。'))+'</textarea></label>'+
      '<button class="btn" data-act="xiaowukongReset" type="button">恢复示例内容</button></section>'+
    '<section class="box item xiaowukong-admin-preview"><div class="row"><div><h2>员工端预览</h2><p>入口保持轻量，打开后进入陪伴面板</p></div><span class="xiaowukong-mini-state">实时预览</span></div><div class="xiaowukong-preview-card"><img src="/assets/Xiaowukong.png" alt=""><div><b>小悟空</b><p>今天也辛苦了，先照顾好自己。<br>我可以陪你聊聊，给你一句喜欢的话。</p></div></div><div class="xiaowukong-preview-list"><span>今日关怀</span><b>把肩膀放松一点，慢一点也没关系。</b><span>今日一句</span><b>你不是走得慢，只是背着别人看不见的重量。</b><span>今日打气</span><b>先完成，再完美。你的努力会留下答案。</b></div></section></div>'
}
actions.xiaowukongSave=()=>{
  const root=document.querySelector('[data-wukong-settings]')?.closest('.xiaowukong-admin-grid')||document
  const get=name=>root.querySelector('[name="'+name+'"]')
  const set=(key,val)=>{try{localStorage.setItem('ymf.xiaowukong.'+key,val)}catch{}}
  set('enabled',get('enabled')?.checked?'1':'0');set('chat',get('chat')?.checked?'1':'0');set('refresh',get('refresh')?.value||'每天 09:00');set('tone',get('tone')?.value||'温柔关怀')
  for(const name of ['care','quotes','boost'])set(name,get(name)?.value||'')
  toast('小悟空配置已保存')
}
actions.xiaowukongReset=()=>{
  const values={care:'师父，今天也辛苦了，先喝口水再继续。\n如果心里很吵，先陪自己安静三分钟。',quotes:'你不是走得慢，只是背着别人看不见的重量。\n请相信现在的坚持有意义。',boost:'你不需要燃烧自己，也可以稳稳地发光。\n把今天过好就已经很勇敢。'}
  for(const [key,value] of Object.entries(values)){try{localStorage.setItem('ymf.xiaowukong.'+key,value)}catch{}}
  actions.nav('xiaowukongConfig')
  toast('已恢复示例内容')
}
async function change(op,b,msg){
  await api(op,b);closeAll();await actions.refresh();toast(msg)
}
actions.openModule=id=>{
  const m=app.home.catalog.find(x=>x.id===id)
  if(!m)return toast('模块已下架')
  if(['verify','launch','feedback'].includes(id))return app.phone?actions.mobile(id):actions.nav(id)
  if(id==='album')return app.phone?actions.mobile(id):actions.nav(id)
  if(id==='hr')return app.phone?actions.mobile('hr'):app.home.canHR?actions.nav('risk'):actions.preview('hr')
  if(m.native)return dialog(esc(m.name),notice('请在微信小程序中打开此原生模块。'))
  dialog(esc(m.name),'<p>'+esc(m.summary)+'</p><div class="prose">'+esc(m.body)+'</div>')
}
actions.readDraft=id=>{
  const m=mod(id)
  dialog(esc(m.draft.name),'<p>'+esc(m.draft.summary)+'</p><div class="prose">'+esc(m.draft.body)+'</div>',m.status==='待审核'&&isAdmin()?primary('reviewModule','审核','Check',id):'')
}
actions.editModule=id=>{
  const m=mod(id),d=m?.draft
  formDialog(m?'编辑模块':'创建模块',notice('图文指引发布后全体员工可见，可用于入职须知、办事流程或团队手册。请勿填写个人资料。')+
   field('模块名称',input('name','例如 新人入职指南',20,d?.name))+
   field('模块简介',input('summary','一句话介绍用途',60,d?.summary))+
   field('正文',area('body','填写操作步骤或指引内容',d?.body,2000)),
   '提交审核',(b,form,el)=>change('save',{id,rev:m?.rev,...b,submit:el?.value!=='draft'},el?.value==='draft'?'已保存草稿':'已提交审核'),
   '<button class="btn" value="draft">存草稿</button>')
}
actions.reviewModule=id=>{
  const m=mod(id)
  formDialog('审核模块',kv({'提交人':m.owner,'模块':m.draft.name,'简介':m.draft.summary})+'<div class="prose">'+esc(m.draft.body)+'</div>'+field('审核意见（退回时必填）',area('reason','请写明需要修改的内容','',180,false)),
    '通过并发布',(b,f,el)=>change('decide',{id,rev:m.rev,...b,action:el?.value==='back'?'退回':'通过'},'审核完成'),'<button class="btn" value="back">退回</button>')
}
actions.toggle=id=>{
  const m=mod(id)||app.home.built.find(x=>x.id===id)
  confirmAction(m.active?'下架模块':'启用模块',m.active?'下架后入口将隐藏，相关数据保留。':'启用后员工端即可访问已发布版本。','确认',()=>change('toggle',{id,active:!m.active},'已更新模块状态'))
}
actions.dev=()=>dialog('模块开发指南',`<h3>图文指引</h3><p>在模块中心创建并预览内容，提交管理员审核。修改已发布模块时，员工仍可查看上一个发布版本。</p><h3>独立原生模块</h3><p>在项目目录执行以下命令，生成独立目录和微信分包。</p><code>node scripts/module.cjs travel 出差助手</code><p>编辑 miniprogram/modules/travel，模块清单在 modules/travel/manifest.json。新代码需要合并、测试和微信版本发布。</p>${notice('开发者只能维护自己的草稿。人事数据需要额外的岗位权限。')}`,app.home.grants.modules?primary('editModule','创建图文模块'):btn('close','关闭'))
actions.help=()=>dialog('使用帮助',`<h3>人事核验</h3><p>从员工档案选择已授权的员工，或输入姓名及证件号临时核验。系统只匹配资料库内的记录。官网查询后请登记依据，交由人事复核。</p><h3>员工自查</h3><p>人事登记独立书面授权后，员工从小程序的「人事百宝箱」查看任务、办理或反馈异议。</p><h3>数据与权限</h3><p>${app.home.demo?'现在是本机演示环境，请使用虚构信息。点击右上角头像可切换身份。':'员工仅能查看本人任务。人事人员可以访问核验工作台。'}</p>`,btn('dev','模块开发指南','CodeXml'))
export function logs(){
  return pageHead('操作日志','查看核验、资料变更及模块发布操作。')+`<section class="box list"><div class="head">${filterbar('操作人或操作名称')}</div><div id="list">${logRows()}</div></section>`
}
export function logRows(){return paginate(app.logs.filter(x=>matches(x.by,x.action)),['操作时间','操作人','操作内容','关联编号'],x=>[x.time,esc(x.by),esc(x.action),esc(x.ref?.slice(0,10)||'—')])}
