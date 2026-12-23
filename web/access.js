import {$,app,api,actions,esc,roleName,pageHead,tile,icon,primary,btn,link,badge,table,notice,empty,formDialog,dialog,confirmAction,field,input,select,area,closeAll,toast} from './ui.js'
const parts=[
 ['verify','易码付核验通','ScanFace','查看核验统计','查看记录、设备、商家'],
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
const getOrg=id=>app.access.agencies.find(x=>x.id===id)
const getUser=id=>app.access.accounts.find(x=>x.id===id)
const orgName=u=>getOrg(u.agencyId)?.name||'公司内部'
const orgPage=()=>app.page==='agencies'
const tags=g=>'<div class="perm-tags">'+(parts.filter(([k])=>g[k]).map(([k,name])=>badge(name.replace('易码付','').replace('数据大屏','')+' · '+levels[g[k]],g[k]===2?'blue':'gray')).join('')||'<small>未授权</small>')+'</div>'
const active=(x)=>x.disabled?badge('已停用'):x.orgDisabled?badge('代理商停用','orange'):badge('已启用')
function matrix(values,max){
 return `<div class="perm-matrix"><div class="perm-line perm-top"><b>业务板块</b>${levels.map(x=>'<b>'+x+'</b>').join('')}</div>${parts.map(([k,title,ic,read,manage])=>{
  if(max&&!max[k])return ''
  const choice=values[k]||0
  return `<div class="perm-line"><div><b>${icon(ic)}${title}</b><small>${read}${!max||max[k]===2?' · 管理可'+manage:''}</small></div>${levels.map((level,i)=>`<label class="perm-option" title="${level}"><input aria-label="${title} ${level}" type="radio" name="perm_${k}" value="${i}" ${i===choice?'checked':''} ${max&&i>max[k]?'disabled':''}><span>${level}</span></label>`).join('')}</div>`
 }).join('')}</div>`
}
const grants=b=>Object.fromEntries(parts.map(([k])=>[k,Number(b['perm_'+k]||0)]))
const invite=(token,name)=>{
 const d=dialog('登录凭证已生成',notice('请将凭证单独交给「'+esc(name)+'」。关闭后无法再次查看，遗失可以重置。','orange')+'<code>'+esc(token)+'</code>',btn('close','完成')+primary('copyAccess','复制登录凭证','Copy'))
 $('[data-act=copyAccess]',d).onclick=async()=>{try{await navigator.clipboard.writeText(token);toast('凭证已复制')}catch{toast('请选中凭证手动复制')}}
}
async function change(route,b,msg){
 const result=await api(route,b)
 closeAll()
 if(result.token){
   invite(result.token,b.name||getUser(result.id)?.name||app.access.staff.find(s=>s.id===b.staffId)?.name||'账号本人')
   await actions.refresh()
 }else{
   await actions.refresh()
   toast(msg)
 }
}
let page=1
export function accessPage(){
 const {accounts,agencies}=app.access,agents=accounts.filter(u=>u.agencyId)
 const org=orgPage()
 const action=org?primary('orgEdit','新增代理商'):btn('nav','代理商管理','Landmark','btn','agencies')+primary('issue','开通账号','UserRoundPlus')
 const counters=[
 ['UsersRound','公司账号',accounts.length-agents.length,'blue'],['Landmark','代理商',agencies.length,'purple'],
 ['UserRoundCheck','代理商账号',agents.length,'teal'],['LockKeyhole','停用账号',accounts.filter(u=>u.disabled||u.orgDisabled).length,'orange']]
 page=1
 return pageHead(org?'代理商管理':'账号权限',org?'设置每个代理商可使用的业务板块、商家范围和账号。':'为每个账号独立分配使用权和管理权。修改权限后需要重新登录。',action)+
 '<div class="metrics">'+counters.map(([ic,name,n,c])=>`<div class="box acc-metric">${tile(ic,c,22)}<div><small>${name}</small><strong>${n}</strong></div></div>`).join('')+'</div>'+
 `<section class="box list"><div class="head acc-filter"><label class="with">${icon('Search')+input('accQuery',org?'搜索代理商名称或编号':'搜索姓名、工号或代理商',60,'','aria-label="搜索账号"')}</label>${!org?select('accOrg',[['','全部组织'],['internal','公司内部'],...agencies.map(a=>[a.id,a.name])],app.filter):''}${select('accStatus',[['','全部状态'],['on','已启用'],['off','已停用']])}</div><div id="account-list">${list('',org?'':app.filter,'')}</div></section>`+
 (org?notice('代理商只能使用已授权的核验通、小程序上架、战役和培训。未绑定商家时不返回核验业务数据。停用代理商会同时停止其全部账号访问。'):notice('只有系统管理员可维护账号和代理商。权限调整保留原登录凭证，重置凭证会解除微信绑定。'))
}
function list(q='',orgId='',status=''){
 const org=orgPage(),items=org?app.access.agencies:app.access.accounts
 const matches=items.filter(x=>(!q||[x.name,x.code,x.no,orgName(x)].some(v=>v?.toLowerCase().includes(q.toLowerCase())))&&
  (!orgId||(x.agencyId||'internal')===orgId)&&(!status||status===((x.disabled||x.orgDisabled)?'off':'on')))
 if(!matches.length)return org&&!items.length?empty('尚未添加代理商','先设置代理商品牌、业务权限和商家范围，再开通账号。')+'<div class="acc-first">'+primary('orgEdit','新增代理商')+'</div>':empty('没有匹配的账号或代理商')
 const pages=Math.ceil(matches.length/12)
 page=Math.min(Math.max(1,page),pages)
 const rows=matches.slice((page-1)*12,page*12)
 const result=org?table(['代理商 / 编号','商家范围','账号','授权上限','状态','操作'],rows.map(a=>[
   '<b>'+esc(a.name)+'</b><small class="acc-sub">'+esc(a.code)+'</small>',a.shops.length?a.shops.length+' 家':'暂未绑定',
   btn('orgUsers',a.count+' 个','','link',a.id),tags(a.grants),active(a),
   '<div class="actions wrap">'+link('orgEdit','编辑权限',a.id)+(!a.disabled?link('issue','开通账号',a.id):'')+link('orgToggle',a.disabled?'启用':'停用',a.id)+'</div>'
 ])):table(['账号 / 工号','所属组织','授权板块','状态','操作'],rows.map(u=>[
  '<b>'+esc(u.name)+'</b><small class="acc-sub">'+esc(u.no||(u.independent?'独立账号':roleName[u.role]))+(u.bound?' · 微信已绑定':'')+'</small>',
  esc(orgName(u)),u.role==='admin'?badge('全部管理权限','purple'):tags(u.grants),active(u),
  u.managed?'<div class="actions wrap">'+link('grantEdit','业务权限',u.id)+(!u.disabled&&!u.orgDisabled?link('accReset','重置凭证',u.id):'')+(!u.orgDisabled?link('accToggle',u.disabled?'启用':'停用',u.id):'')+'</div>':'系统账号'
 ]))
 return result+`<div class="row pager"><span>共 ${matches.length} 条</span><div class="actions">${btn('accPage','','ChevronLeft','ico',-1,page<=1?'disabled':'')}${page} / ${pages}${btn('accPage','','ChevronRight','ico',1,page>=pages?'disabled':'')}</div></div>`
}
function search(){
 const box=$('#account-list')
 if(box)box.innerHTML=list($('[name=accQuery]').value.trim(),$('[name=accOrg]')?.value||'',$('[name=accStatus]').value)
}
document.addEventListener('input',e=>{if(['accQuery','accOrg','accStatus'].includes(e.target.name)){page=1;search()}})
actions.accPage=id=>{page+=Number(id);search()}
actions.orgUsers=id=>actions.nav('members',{dataset:{filter:id}})
actions.orgEdit=id=>{
 const a=getOrg(id)
 const body='<div class="two">'+field('代理商名称',input('name','填写代理商名称',40,a?.name))+field('代理商编号',input('code','例如 SX001',28,a?.code))+'</div>'+
 field('综合平台商家 ID（选填）',area('shops','多个数字 ID 用逗号或换行分隔，可在对接后补充',a?.shops.join(', ')||'',9000,false))+
 matrix(a?.grants||{verify:1},agencyMax)+notice('这里设置该代理商的权限上限。收紧权限会同步收回下属账号的超出部分，放宽权限后仍需给账号单独授权。')
 formDialog(a?'编辑代理商权限':'新增代理商',body,'保存代理商',b=>change('access/agency',{id:a?.id,revision:a?.revision,name:b.name,code:b.code,shops:b.shops.split(/[,，、;\s；]+/).filter(Boolean),grants:grants(b)},'代理商设置已保存'),'','acc-modal')
}
actions.issue=id=>{
 const {staff,agencies}=app.access,available=agencies.filter(a=>!a.disabled)
 const body=field('账号归属',select('agencyId',[['','公司内部员工'],['standalone','公司独立账号（无需员工档案）'],...available.map(a=>[a.id,a.name])],id||available.find(x=>x.id===app.filter)?.id||(staff.length?'':'standalone')))+'<div id="issue-fields"></div>'
 const d=formDialog('开通账号',body,'生成登录凭证',b=>change('issue',{agencyId:b.agencyId==='standalone'?'':b.agencyId,independent:b.agencyId==='standalone',name:b.name,staffId:b.staffId,grants:grants(b)}),'','acc-modal')
 const sel=$('[name=agencyId]',d)
 function refresh(){
  const a=getOrg(sel.value)
  if(sel.value==='standalone'){
    $('.formfoot .primary',d).disabled=false
    $('#issue-fields',d).innerHTML=field('账号显示名',input('name','例如 区域运营',30))+matrix({verify:1},independent)+notice('公司独立账号不关联员工档案，无法办理人事业务。')
    return
  }
  const locked=a?!Object.values(a.grants).some(Boolean):!staff.length
  $('.formfoot .primary',d).disabled=locked
  $('#issue-fields',d).innerHTML=locked?(a?notice('该代理商还没有可用板块，请先编辑代理商权限。'):notice('没有待开通的员工档案。可先在员工档案中新增员工，或在上方选择代理商。')+(app.home.canHR?link('nav','前往员工档案','staff'):'')):
   (a?field('账号显示名',input('name','例如 门店运营员',30)):field('选择员工',select('staffId',staff.map(s=>[s.id,s.name+' · '+s.no+' · '+s.dept]))))+
   matrix(a?Object.fromEntries(parts.map(([k])=>[k,Math.min(a.grants[k]??0,1)])):internal,a?.grants)
 }
 sel.onchange=refresh;refresh()
}
actions.grantEdit=id=>{
 const u=getUser(id),org=getOrg(u.agencyId)
 formDialog('业务权限 · '+esc(u.name),notice(esc(orgName(u))+' · 修改后该账号需要重新登录。')+matrix(u.grants,u.independent?independent:org?.grants),'保存权限',b=>change('access/grants',{id,revision:u.revision,grants:grants(b)},'账号权限已更新'),'','acc-modal')
}
actions.orgToggle=id=>{
 const a=getOrg(id),op=a.disabled?'启用':'停用'
 confirmAction(op+'代理商',op+'「'+esc(a.name)+'」将影响该代理商名下 '+a.count+' 个账号，已有登录将失效。','确认'+op,()=>change('access/agencyStatus',{id,revision:a.revision,disabled:!a.disabled},'已'+op))
}
actions.accReset=id=>{
 const u=getUser(id)
 confirmAction('重置登录凭证','将解除「'+esc(u.name)+'」的微信绑定，原凭证和会话立即失效。','确认重置',()=>change('access/reset',{id,revision:u.revision}))
}
actions.accToggle=id=>{
 const u=getUser(id),op=u.disabled?'启用':'停用'
 confirmAction(op+'账号','「'+esc(u.name)+'」'+(u.disabled?'将获得新凭证。':'将退出登录，原凭证和微信绑定失效。'),'确认'+op,()=>change(u.disabled?'access/enable':'disable',{id,revision:u.revision},'已'+op))
}
