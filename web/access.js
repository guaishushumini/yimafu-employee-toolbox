import {$,app,api,actions,esc,roleName,pageHead,tile,icon,primary,btn,link,badge,table,notice,empty,formDialog,dialog,confirmAction,field,input,select,area,closeAll,toast} from './ui.js'
import {phoneField,numberField,maskPhone} from './password.js'
const parts=[
 ['verify','易码付核验通','ScanFace','查看核验统计','查看授权记录、设备、商家与会员到访'],
 ['launch','支付宝小程序上架','Rocket','查看本组织上架进度','管理授权、提审与上架'],
 ['battle','战役数据大屏','Activity','查看已发布战役','创建、发布及录入战报'],
 ['training','培训中心','GraduationCap','学习课程、参加考试','查看学员进度及阅卷'],
 ['hr','人事百宝箱','BriefcaseBusiness','办理本人的自查任务','处理档案、排查和复核'],
 ['modules','图文模块','Boxes','阅读、创作及提交','审核和上下架图文模块']
]
const levels=['关闭','使用','管理']
const internal={verify:0,launch:0,battle:1,training:1,hr:1,modules:1}
const agencyMax={verify:2,launch:2,battle:2,training:2,hr:0,modules:0}
const independent={...agencyMax,modules:2}
const roleLabels={agent:'代理商',employee:'员工',hr:'人事专员',manager:'管理员'}
const roleOrder=['agent','employee','hr','manager']
const roleDefaults={agent:agencyMax,employee:internal,hr:{verify:0,launch:0,battle:1,training:2,hr:2,modules:1},manager:{verify:2,launch:2,battle:2,training:2,hr:2,modules:2}}
const getOrg=id=>app.access.agencies.find(x=>x.id===id)
const getUser=id=>app.access.accounts.find(x=>x.id===id)
const orgName=u=>getOrg(u.agencyId)?.name||'公司内部'
const orgPage=()=>app.page==='agencies'
const tags=g=>'<div class="perm-tags">'+(parts.filter(([k])=>g[k]).map(([k,name])=>badge(name.replace('易码付','').replace('数据大屏','')+' · '+levels[g[k]],g[k]===2?'blue':'gray')).join('')||'<small>未授权</small>')+'</div>'
const root=()=>app.home.user.role==='admin'
const openingOption=(org,u)=>root()&&org?.grants.verify?
 '<label class="agree"><input type="checkbox" name="canOpenVerify" value="1" '+(u?.canOpenVerify?'checked':'')+'>允许新增核验商户并查看本人门店明细。设备绑定仍需综合平台授予 devices.bind。关闭核验通时自动收回。</label>':''
const employeeOption=(org,u)=>root()&&org?
 '<label class="agree"><input type="checkbox" name="employeeFeatures" value="1" '+(u?.employeeFeatures?'checked':'')+'><span><b>基础员工功能</b><br>可参与吐槽大会、查看员工相册、使用图文模块和小程序作业端。仅对本账号生效，不开放人事档案和管理权限。</span></label>':''
const canReset=u=>root()||!u.employeeFeatures
const assigned=id=>app.access.agencies.filter(a=>a.managerId===id)
const isManager=u=>u.role==='manager'
const organizationOptions=()=>[['','全部组织'],...(root()?[['managers','管理员'],['internal','公司内部']]:[]),...app.access.agencies.map(a=>[a.id,a.name])]
const hasAccess=a=>!a.disabled&&!a.orgDisabled&&Object.values(a.grants).some(Boolean)
const active=x=>x.disabled?badge('已停用'):x.orgDisabled?badge('上级已停用','orange'):badge('已启用')
const agentScope=()=>parts.filter(([k])=>app.home.user.delegable?.[k]).map(([,name])=>name).join('、')
function matrix(values,max,manager=false){
 return `<div class="perm-matrix"><div class="perm-line perm-top"><b>业务板块</b>${levels.map(x=>'<b>'+x+'</b>').join('')}</div>${parts.map(([k,title,ic,read,manage])=>{
  if(max&&!max[k])return ''
  const choice=values[k]||0
  const hint=manager&&k==='hr'?'管理可处理公司档案、排查和复核':read+(!max||max[k]===2?' · 管理可'+manage:'')
  return `<div class="perm-line"><div><b>${icon(ic)}${title}</b><small>${hint}</small></div>${levels.map((level,i)=>`<label class="perm-option" title="${level}"><input aria-label="${title} ${level}" type="radio" name="perm_${k}" value="${i}" ${i===choice?'checked':''} ${max&&i>max[k]||manager&&k==='hr'&&i===1?'disabled':''}><span>${level}</span></label>`).join('')}</div>`
 }).join('')}</div>`
}
const grants=b=>Object.fromEntries(parts.map(([k])=>[k,Number(b['perm_'+k]||0)]))
async function change(route,b,msg){
 const result=await api(route,b)
 closeAll()
 if(result.username){
   const title=route==='issue'?b.role==='manager'?'管理员已开通':'账号已开通':route==='access/enable'?'账号已启用':'密码已重置'
   const password=result.temporaryPassword
   dialog(title,notice('登录编号 <b>'+esc(result.username)+'</b>，也可使用手机号登录。')+
     (password?field('临时密码（仅本次显示）',`<input class="manager-key" readonly value="${esc(password)}">`)+
       notice('请将临时密码单独交给管理员。首次登录必须改密，关闭此窗口后无法再次查看。','orange'):
       notice('初始密码为小写 a 加完整手机号，请通知本人尽快登录并修改密码。','orange')),
     (password?btn('copyTemporary','复制临时密码','Copy'):'')+btn('close','完成'))
 }
 if(route==='issue'&&b.role==='manager')app.lists.members={page:1,q:result.username,org:'managers',status:''}
 if(route==='access/agency'&&!b.id)delete app.lists.agencies
 await actions.refresh()
 if(route==='access/agency'&&!b.id&&hasAccess(getOrg(result.id))){
   dialog('代理商已创建',notice('已保存「'+esc(b.name)+'」的业务范围，开通账号后代理商即可登录。'),
     btn('close','稍后开通')+primary('issue','开通代理商账号','UserRoundPlus',result.id))
 }else if(!result.username)toast(msg)
}
actions.copyTemporary=async()=>{
 const input=$('dialog .manager-key')
 try{await navigator.clipboard.writeText(input.value);toast('临时密码已复制')}
 catch{input.select();toast('已选中临时密码，请手动复制')}
}
const filters=()=>app.lists[app.page]??={page:1,q:'',org:orgPage()?'':app.filter,status:''}
export function accessPage(){
 const {agencies}=app.access,accounts=app.access.accounts.filter(x=>x.role!=='merchant'),agents=accounts.filter(u=>u.agencyId)
 const org=orgPage(),owner=root()
 const action=org?primary('orgEdit','新增代理商'):(owner?link('nav','商户管理','merchants'):'')+btn('nav','代理商管理','Landmark','btn','agencies')+(owner?btn('rolePolicies','角色权限模板','ShieldCheck'):'')+
   (owner?btn('issue','开通账号','UserRoundPlus')+primary('issueManager','开通管理员','ShieldCheck'):
     agencies.some(hasAccess)?primary('issue','开通代理商账号','UserRoundPlus'):primary('orgEdit','新增代理商'))
 const counters=[
   owner?['ShieldCheck','管理员',accounts.filter(isManager).length,'blue']:['ShieldCheck','可授权板块',parts.filter(([k])=>app.home.user.delegable[k]).length,'blue'],
   ['Landmark','代理商',agencies.length,'purple'],['UserRoundCheck','代理商账号',agents.length,'teal'],
   ['LockKeyhole','停用账号',accounts.filter(u=>u.disabled||u.orgDisabled).length,'orange']]
 const f=filters()
 const intro=org?'管理代理商的负责人、业务权限与登录账号。':'按业务板块分配管理员、员工和代理商权限。'
 const title=org?'代理商管理':owner?'账号权限':'代理商账号'
 return pageHead(title,owner?intro:'仅管理名下代理商，可授权'+esc(agentScope())+'。',action)+
 '<div class="metrics">'+counters.map(([ic,name,n,c])=>`<div class="box acc-metric">${tile(ic,c,22)}<div><small>${name}</small><strong>${n}</strong></div></div>`).join('')+'</div>'+
 `<section class="box list account-directory"><div class="head acc-filter"><label class="with">${icon('Search')+input('accQuery',org?'搜索代理商名称、编号或负责人':'姓名、编号、手机号或组织',60,f.q,'type="search" aria-label="搜索账号"')}</label>${!org?select('accOrg',organizationOptions(),f.org,'aria-label="所属组织"'):''}${select('accStatus',[['','全部状态'],['on','已启用'],['off','已停用']],f.status,'aria-label="账号状态"')}${btn('accClear','清空筛选','','link','',f.q||f.status||f.org?'':'hidden')}</div><div id="account-list">${list()}</div></section>`+
 (org?notice('先为代理商选择业务板块，再为名下账号分配权限。停用代理商后，其全部账号将退出登录。'):
   notice(owner?'只有最高管理员能开通管理员。管理员可为自己名下的代理商开通账号，不能继续开通管理员。':'调整账号权限后，该账号需要重新登录。账号权限不能超过所属代理商的授权范围。'))
}
const managerName=a=>a.managerId?getUser(a.managerId)?.name||'当前管理员':'最高管理员直属'
function list(){
 const f=filters(),q=f.q.trim().toLowerCase(),orgId=f.org,status=f.status
 const org=orgPage(),items=org?app.access.agencies:app.access.accounts.filter(x=>x.role!=='merchant')
 const matches=items.filter(x=>(!q||[x.name,x.username,x.phone,x.code,x.no,org?managerName(x):orgName(x),roleName[x.role]].some(v=>v?.toLowerCase().includes(q)))&&
  (!orgId||(orgId==='managers'?isManager(x):(x.agencyId||'internal')===orgId))&&(!status||status===((x.disabled||x.orgDisabled)?'off':'on')))
 if(!matches.length)return !items.length&&org?empty('尚未添加代理商','先设置代理商信息和业务范围，再开通登录账号。'):
   !items.length&&!root()?empty('暂无代理商账号','创建代理商后，点击「开通代理商账号」。'):empty('没有匹配的账号或代理商')
 const pages=Math.ceil(matches.length/12)
 const page=f.page=Math.min(Math.max(1,f.page),pages)
 const rows=matches.slice((page-1)*12,page*12)
 const result=org?table(['代理商 / 编号','商家范围','账号','授权上限','状态','操作'],rows.map(a=>[
   '<b>'+esc(a.name)+'</b><small class="acc-sub">'+esc(a.code)+'</small>'+(root()?'<small class="acc-sub">负责 · '+esc(managerName(a))+'</small>':''),
   a.shops?a.shops.length?a.shops.length+' 家':'暂未绑定':'未授权',
   btn('orgUsers',a.count+' 个','','link',a.id),tags(a.grants),active(a),
   '<div class="actions wrap">'+link('orgEdit','编辑权限',a.id)+(hasAccess(a)?link('issue','开通账号',a.id):'')+link('orgToggle',a.disabled?'启用':'停用',a.id)+'</div>'
 ])):table(['账号 / 登录编号','所属组织','授权板块','状态','操作'],rows.map(u=>[
   '<b>'+esc(u.name)+'</b><small class="acc-sub">'+esc(u.username||u.no||(u.independent?'独立账号':roleName[u.role]))+(u.bound?' · 微信已绑定':'')+'</small><small class="acc-sub">'+esc(maskPhone(u.phone))+(u.initial?' · 待改密':'')+'</small>',
   isManager(u)?badge('管理员','purple')+'<small class="acc-sub">'+assigned(u.id).length+' 家代理商</small>':u.role==='admin'?badge('最高管理员','blue'):esc(orgName(u)),
   u.role==='admin'?badge('全部管理权限','purple'):tags(u.grants)+(u.permissionMode==='role'?badge('角色默认','blue'):badge('个人调整','purple'))+(u.employeeFeatures?badge('基础员工功能','teal'):'')+(u.canOpenVerify?badge('可新增核验商户','teal'):''),active(u),
   u.managed?'<div class="actions wrap">'+link('grantEdit','业务权限',u.id)+(root()&&!app.home.demo&&u.canOpenVerify&&!u.disabled&&!u.orgDisabled&&!u.initial?link('vfOpenMerchant','代开核验商户',u.id):'')+(!u.disabled&&!u.orgDisabled&&canReset(u)?(root()&&!app.home.demo?link('password','账号密码',u.id):'')+link('accReset','重置密码',u.id):'')+(!u.orgDisabled&&(!u.disabled||canReset(u))?link('accToggle',u.disabled?'启用':'停用',u.id):'')+'</div>':'系统账号'
 ]))
 return result+`<div class="row pager"><span>共 ${matches.length} 条</span><div class="actions">${btn('accPage','','ChevronLeft','ico',-1,page<=1?'disabled':'')}${page} / ${pages}${btn('accPage','','ChevronRight','ico',1,page>=pages?'disabled':'')}</div></div>`
}
function search(){
 const f=filters()
 $('[data-act=accClear]').hidden=!(f.q||f.org||f.status)
 $('#account-list').innerHTML=list()
}
document.addEventListener('input',e=>{
 if(!['accQuery','accOrg','accStatus'].includes(e.target.name))return
 Object.assign(filters(),{page:1,q:$('[name=accQuery]').value,org:$('[name=accOrg]')?.value||'',status:$('[name=accStatus]').value})
 search()
})
actions.accClear=()=>{
 Object.assign(filters(),{page:1,q:'',org:'',status:''})
 for(const el of document.querySelectorAll('.acc-filter input,.acc-filter select'))el.value=''
 search()
}
actions.accPage=id=>{filters().page+=Number(id);search();$('.acc-filter').scrollIntoView({block:'start'})}
actions.orgUsers=id=>actions.nav('members',{dataset:{filter:id}})
actions.orgEdit=id=>{
 const a=getOrg(id)
 const owner=root()
 const choices=app.access.accounts.filter(u=>isManager(u)&&(u.id===a?.managerId||!u.disabled&&u.canDelegate))
 const bind=owner||app.home.grants.verify===2
 const body='<div class="two">'+field('代理商名称',input('name','填写代理商名称',40,a?.name))+field('代理商编号',input('code','例如 SX001',28,a?.code))+'</div>'+
 (owner?field('负责管理员',select('managerId',[['','最高管理员直属'],...choices.map(u=>[u.id,u.name+' · '+u.username])],a?.managerId||'')):'')+
 (bind?field('综合平台商家 ID（选填）',area('shops','填写核验商家 ID，多个用逗号或换行分隔',a?.shops?.join(', ')||'',9000,false)):'')+
 '<div id="org-limits"></div>'+notice('只显示负责人有管理权的板块。收紧权限会同步收回下属账号的超出部分，放宽后需重新授权。')
 const d=formDialog(a?'编辑代理商权限':'新增代理商',body,'保存代理商',b=>change('access/agency',{
   id:a?.id,revision:a?.revision,name:b.name,code:b.code,managerId:b.managerId,
   shops:b.shops?.split(/[,，、;\s；]+/).filter(Boolean),grants:grants(b)
 },'代理商设置已保存'),'','acc-modal')
 const sel=$('[name=managerId]',d)
 function refresh(){
   const max=owner?getUser(sel.value)?.delegable||agencyMax:app.home.user.delegable
   const values=a?.grants||{}
   const lose=parts.filter(([k])=>values[k]&&!max[k]).map(([,title])=>title)
   const transfer=a&&owner&&(a.managerId||'')!==sel.value
   const message=transfer?'转交后，新负责人可以维护该代理商及其账号，原负责人失去管理权。':''
   $('#org-limits',d).innerHTML=matrix(values,max)+
     (transfer||lose.length?notice(message+(lose.length?'将同时收回'+lose.join('、')+'权限。':''),'orange'):'')
 }
 if(sel)sel.onchange=refresh
 refresh()
}
actions.rolePolicies=()=>{
 const configured=app.access.rolePolicies||roleDefaults
 const options=roleOrder.map(role=>[role,roleLabels[role]])
 const d=formDialog('角色权限模板',field('选择角色',select('role',options,'employee'))+notice('角色默认权限会提供给使用角色默认的账号。个人调整不会被角色模板覆盖，账号可以随时恢复角色默认。')+'<div id="role-policy-fields"></div>','保存角色默认权限',b=>change('access/rolePolicy',{role:b.role,grants:grants(b)},'角色默认权限已更新'),'','acc-modal role-policy-modal')
 const chooser=$('[name=role]',d)
 const refresh=()=>{
   const role=chooser.value
   $('#role-policy-fields',d).innerHTML=matrix(configured[role]||roleDefaults[role],role==='agent'?agencyMax:undefined,role==='manager')
 }
 chooser.onchange=refresh
 refresh()
}
const managerHint='前四项选「管理」后，可以授权给名下代理商。人事、图文仅限内部使用。'
actions.issueManager=()=>{
 const body='<div class="manager-fields">'+field('管理员姓名',input('name','填写管理员姓名',30))+
   phoneField()+field('登录编号（选填）',input('username','留空自动分配',40,'','autocomplete="off" autocapitalize="none"'))+'</div>'+
   notice('至少选择一个管理板块。'+managerHint)+matrix({},null,true)+
   '<small>开通后生成随机临时密码，管理员首次登录需要设置新密码。</small>'
 formDialog('开通管理员',body,'确认开通',b=>change('issue',{
   role:'manager',name:b.name,phone:b.phone,username:b.username,permissionMode:b.permissionMode||'role',grants:grants(b)
 }),'','acc-modal manager-modal')
}
actions.issue=id=>{
 const {staff,agencies}=app.access,available=agencies.filter(hasAccess)
 const company=root()
 const options=[...(company?[['','公司内部员工'],['standalone','公司独立账号（无需员工档案）']]:[]),...available.map(a=>[a.id,a.name])]
 if(!options.length)return actions.orgEdit()
 const selected=id||available.find(x=>x.id===app.filter)?.id||(company?(staff.length?'':'standalone'):available[0].id)
 closeAll()
 const body=field('账号归属',select('agencyId',options,selected))+field('权限来源',select('permissionMode',[['role','跟随角色默认权限'],['personal','单独设置权限']],'role'))+'<div class="two">'+numberField('',true)+phoneField()+'</div>'+notice('编号和手机号均可登录。初始密码为小写 a 加完整手机号，首次登录后直接设置新密码。')+'<div id="issue-fields"></div>'
 const d=formDialog('开通账号',body,'确认开通',b=>change('issue',{phone:b.phone,username:b.username,agencyId:b.agencyId==='standalone'?'':b.agencyId,independent:b.agencyId==='standalone',name:b.name,staffId:b.staffId,permissionMode:b.permissionMode||'role',grants:grants(b),canOpenVerify:company&&b.canOpenVerify==='1'?true:undefined,employeeFeatures:company&&b.employeeFeatures==='1'?true:undefined}),'','acc-modal')
 const sel=$('[name=agencyId]',d)
 function refresh(){
  const a=getOrg(sel.value)
  const source=$('[name=permissionMode]',d).value
  const bounded=(values,max)=>Object.fromEntries(parts.map(([k])=>[k,Math.min(values?.[k]??0,max?.[k]??2)]))
  if(sel.value==='standalone'){
    $('.formfoot .primary',d).disabled=false
    $('#issue-fields',d).innerHTML=field('账号显示名',input('name','例如 区域运营',30))+matrix(source==='role'?bounded(app.access.rolePolicies?.employee||roleDefaults.employee,independent):{verify:1},independent)+notice('公司独立账号使用员工角色默认权限时，无法办理人事业务。')
    return
  }
  const locked=a?!Object.values(a.grants).some(Boolean):!staff.length
  $('.formfoot .primary',d).disabled=locked
  $('#issue-fields',d).innerHTML=locked?(a?notice('该代理商还没有可用板块，请先编辑代理商权限。'):notice('没有待开通的员工档案。可先在员工档案中新增员工，或在上方选择代理商。')+(app.home.canHR?link('nav','前往员工档案','staff'):'')):
   (a?field('账号显示名',input('name','例如 门店运营员',30)):field('选择员工',select('staffId',staff.map(s=>[s.id,s.name+' · '+s.no+' · '+s.dept]))))+ 
   matrix(source==='role'?bounded(app.access.rolePolicies?.[a?'agent':'employee']||roleDefaults[a?'agent':'employee'],a?.grants):a?Object.fromEntries(parts.map(([k])=>[k,Math.min(a.grants[k]??0,1)])):internal,a?.grants)+openingOption(a)+employeeOption(a)
 }
 sel.onchange=refresh
 $('[name=permissionMode]',d).onchange=refresh
 refresh()
}
actions.grantEdit=id=>{
 const u=getUser(id),org=getOrg(u.agencyId)
 const sub=isManager(u)?'当前负责 '+assigned(id).length+' 家代理商。收回管理权会同步收回下级的对应权限，相关账号需重新登录。'+managerHint:
   esc(orgName(u))+' · 修改后该账号需要重新登录。'
 formDialog('业务权限 · '+esc(u.name),notice(sub)+field('权限来源',select('permissionMode',[['role','跟随角色默认权限'],['personal','单独设置权限']],u.permissionMode||'personal'))+matrix(u.grants,u.independent?independent:org?.grants,isManager(u))+openingOption(org,u)+employeeOption(org,u),'保存权限',b=>change('access/grants',{id,revision:u.revision,permissionMode:b.permissionMode,grants:grants(b),canOpenVerify:root()&&u.role==='agent'?b.canOpenVerify==='1':undefined,employeeFeatures:root()&&u.role==='agent'?b.employeeFeatures==='1':undefined},'账号权限已更新'),'',isManager(u)?'acc-modal manager-modal':'acc-modal')
}
actions.orgToggle=id=>{
 const a=getOrg(id),op=a.disabled?'启用':'停用'
 confirmAction(op+'代理商',op+'「'+esc(a.name)+'」将影响该代理商名下 '+a.count+' 个账号，已有登录将失效。','确认'+op,()=>change('access/agencyStatus',{id,revision:a.revision,disabled:!a.disabled},'已'+op))
}
function resetPassword(u,enable=false){
 const title=enable?'启用账号':'重置密码'
 const info=isManager(u)?'将使用随机临时密码，下次登录需设置新密码。'+(enable?'同步恢复名下未单独停用的代理商。':''):'将使用小写 a 加完整手机号作为初始密码，下次登录需设置新密码。'
 const body=notice('「'+esc(u.name)+'」'+info+(enable?'':'原密码和会话会立即失效，并解除微信绑定。'),'orange')+
   (u.phone?field('登录手机号',`<input readonly value="${esc(maskPhone(u.phone))}">`):phoneField())
 formDialog(title,body,enable?'确认启用':'确认重置',b=>change(enable?'access/enable':'access/reset',{id:u.id,revision:u.revision,phone:b.phone}))
}
actions.accReset=id=>resetPassword(getUser(id))
actions.accToggle=id=>{
 const u=getUser(id)
 if(u.disabled)return resetPassword(u,true)
 const impact=isManager(u)?'名下 '+assigned(id).length+' 家代理商的全部账号也将暂停访问。':''
 confirmAction('停用账号','「'+esc(u.name)+'」将退出登录，原密码和微信绑定失效。'+impact,'确认停用',()=>change('disable',{id,revision:u.revision},'账号已停用'))
}
