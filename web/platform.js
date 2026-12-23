import {$,app,api,actions,btn,primary,link,icon,badge,tile,esc,roleName,pageHead,head,empty,table,dialog,formDialog,confirmAction,closeAll,toast,field,input,select,area,notice,kv,filterbar,paginate,matches} from './ui.js'
export function moduleCards(){
  return app.home.catalog.map(m=>`<button class="item box module" data-act="openModule" data-id="${m.id}"><div class="row">${tile(m.id==='launch'?'Rocket':m.id==='verify'?'ScanFace':m.native?'BriefcaseBusiness':'BookOpen',m.id==='verify'?'teal':m.native?'blue':'purple',24)}${icon('ArrowUpRight',20)}</div><h2>${esc(m.name)}</h2><p>${esc(m.summary)}</p></button>`).join('')||empty('暂无已发布模块')
}
export function work(){
  const {user,tasks}=app.home
  return `<div class="hero welcome"><img class="art" src="/assets/shield.svg" alt=""><div class="copy"><h1>你好，${esc(user.name)}</h1><p>你有 ${tasks.filter(t=>!t.closed).length} 项个人任务待办</p><div class="actions">${primary('preview','进入小程序','Smartphone')}${(app.home.grants.modules?btn('editModule','创建模块','Plus'):'')}</div></div></div>${head('我的百宝箱',app.home.grants.modules?link('nav','模块中心','modules'):'')}<div class="grid">${moduleCards()}</div>`
}
const isAdmin=()=>app.home.grants.modules===2
export function manage(m){
  const own=m.ownerId===app.home.user.id
  const active=m.active
  return `<section class="box item"><div class="row">${tile(m.id==='launch'?'Rocket':m.id==='verify'?'ScanFace':m.native?'BriefcaseBusiness':'BookOpen',m.id==='verify'?'teal':m.native?'blue':'purple')}${badge(m.status&&m.status!=='已发布'?m.status:active?'已启用':'已下架')}</div>
    <h2>${esc(m.draft?.name||m.name)}</h2><p>${esc(m.draft?.summary||m.summary)}</p>
    <small>${esc(m.native?'原生分包 · '+m.id:m.owner+' · 图文指引')}${m.version?'　v'+m.version:''}${m.live&&m.status!=='已发布'?(active?' · 旧版在线':' · 已下架'):''}</small>
    ${m.reason?notice('退回意见 · '+esc(m.reason),'orange'):''}
    <div class="actions wrap">
    ${m.native?(active?link('openModule','进入模块',m.id):''):link('readDraft','查看内容',m.id)}
    ${!m.native&&own&&m.status!=='待审核'?link('editModule','编辑',m.id):''}
    ${isAdmin()&&m.status==='待审核'?link('reviewModule','审核',m.id):''}
    ${(m.native?app.home.user.role==='admin':isAdmin()&&m.live)?link('toggle',active?'下架':'启用',m.id):''}</div></section>`
}
const portals=[
  ['易码付工作后台','admin.payymf.com','LayoutDashboard','blue'],
  ['易码付智能设备','wx.payymf.com','Smartphone','teal'],
  ['易码付AI中台','xcx.payymf.com','Sparkles','purple']
]
export function modules(){
  const create=app.home.grants.modules
  const links=portals.map(([name,host,ic,color])=>`<a class="box site-card" href="https://${host}/" target="_blank" rel="noopener noreferrer" aria-label="${name}（新标签页打开）">${tile(ic,color,22)}<span><b>${name}</b><small>${host}</small></span>${icon('ArrowUpRight',19)}</a>`)
  return pageHead('模块中心','访问常用系统，管理已授权的业务模块。',create?btn('dev','开发指南','CodeXml')+primary('editModule','创建模块'):'')+
    head('常用系统')+'<div class="site-grid">'+links.join('')+'</div>'+head('业务模块')+
    '<div class="grid">'+([...app.home.built,...app.home.modules].map(manage).join('')||empty('暂无已授权的模块'))+'</div>'
}
const mod=id=>app.home.modules.find(m=>m.id===id)
async function change(op,b,msg){
  await api(op,b);closeAll();await actions.refresh();toast(msg)
}
actions.openModule=id=>{
  const m=app.home.catalog.find(x=>x.id===id)
  if(!m)return toast('模块已下架')
  if(['verify','launch'].includes(id))return app.phone?actions.mobile(id):actions.nav(id)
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
