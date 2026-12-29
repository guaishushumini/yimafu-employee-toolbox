import {$,app,api,actions,esc,pageHead,icon,primary,btn,link,badge,table,dialog,tile,notice,empty,formDialog,confirmAction,field,input,select,closeAll,toast} from './ui.js'

import {passwordField} from './password.js'

const rows=()=>app.access.accounts.filter(x=>x.role==='merchant')
const get=id=>rows().find(x=>x.id===id)
const agent=()=>app.home.user.role==='agent'
const canOpen=()=>agent()&&app.home.user.canOpenVerify&&!app.home.demo&&app.access.merchantTypes.some(t=>t.id==='verify')
const types=()=>app.access.merchantTypes.filter(t=>!agent()||app.home.grants[t.business]===2).map(t=>[t.id,t.name+' · '+t.platform])
const accessLabel=u=>u.level===1?'仅概览':u.business==='verify'?'明细查询':'上架管理'
const filters=()=>app.lists.merchants??={q:'',type:'',status:'',page:1}
const tones={verify:'teal',mall:'purple',supermarket:'orange',hardware:'blue',service:'cyan'}
const size=12
function counters(){
  const all=rows()
  const groups=[{id:'',name:agent()?'我创建的商户':'全部商户'},...app.access.merchantTypes]
  return groups.map(({id,name})=>{
    const n=id?all.filter(u=>u.merchantType===id).length:all.length
    const symbol=({verify:'ScanFace',mall:'Boxes',supermarket:'House',hardware:'Laptop',service:'HeartHandshake'})[id]||'UsersRound'
    return `<button class="acc-metric box" type="button" data-act="merchantTypeFilter" data-id="${esc(id)}" aria-pressed="${filters().type===id}">
      ${tile(symbol,tones[id]||'blue',22)}<span><small>${esc(name)}</small><strong>${n}</strong></span></button>`
  }).join('')
}
function list(){
  const state=filters(),q=state.q.trim().toLowerCase()
  const all=rows()
  const items=all.filter(u=>(!state.type||u.merchantType===state.type)&&(!state.status||state.status===(u.disabled?'off':'on'))&&
    (!q||[u.name,u.code,u.username,u.shopId].join(' ').toLowerCase().includes(q)))
  if(!all.length)return empty(agent()?'暂无本人创建的商户':'尚未开通商户',canOpen()?'点击「新增核验商户」，填写店名和登录手机号即可开户。':types().length?'点击「新增商户」设置商户类型和登录账号。':'如需开通商户，请联系管理员授予对应业务的管理权限。')
  if(!items.length)return empty('没有匹配的商户','请更换关键词或清空筛选条件。')
  const pages=Math.ceil(items.length/size)
  state.page=Math.min(pages,Math.max(1,state.page))
  const start=(state.page-1)*size
  const data=items.slice(start,start+size).map(u=>[
    '<b>'+esc(u.name)+'</b><small class="acc-sub">'+esc(u.code)+'</small>'+(u.creatorLabel?'<small class="acc-sub">创建 · '+esc(u.creatorLabel)+'</small>':''),esc(u.username||'未开通百宝箱登录'),badge(u.typeName,tones[u.merchantType]),
    (u.business==='verify'?'核验通 · ID '+esc(u.shopId):'支付宝小程序上架')+'<small class="acc-sub">'+accessLabel(u)+'</small>',
    badge(u.disabled?'已停用':'已启用',u.disabled?'gray':'teal'),
    agent()?(u.username?link('merchantLink','复制登录链接'):link('nav','进入核验通','verify')):'<div class="actions wrap">'+link('merchantEdit','编辑归属',u.id)+(!u.disabled?link('password','账号密码',u.id):'')+link('merchantToggle',u.disabled?'启用':'停用',u.id)+'</div>'
  ])
  return table(['商户 / 编号','百宝箱登录账号','商户类型','业务平台','状态','操作'],data)+
    `<div class="row pager"><span aria-live="polite">共 ${items.length} 家</span><div class="actions">
      ${btn('merchantPage','','ChevronLeft','ico',-1,state.page===1?'disabled':'')}${state.page} / ${pages}
      ${btn('merchantPage','','ChevronRight','ico',1,state.page===pages?'disabled':'')}</div></div>`
}
export function merchantPage(){
  const f=filters()
  const intro=agent()?'仅显示当前账号在已授权业务中创建的商户。':'按业务平台分配商户权限，商户登录后直接进入对应后台。'
  return pageHead('商户管理',intro,(canOpen()?primary('vfOpenMerchant','新增核验商户'):'')+(agent()?'':btn('merchantLink','复制登录链接','Copy'))+(types().length?primary('merchantEdit','新增商户'):''))+
    '<div class="metrics merchant-counts" role="group" aria-label="按商户类型筛选">'+counters()+'</div>'+
    '<section class="box list merchant-directory"><div class="head acc-filter"><label class="with">'+icon('Search')+input('merchantSearch','商户名称、编号、账号或商家 ID',60,f.q,'aria-label="查找商户" type="search"')+'</label>'+
    select('merchantStatus',[['','全部状态'],['on','已启用'],['off','已停用']],f.status,'aria-label="商户状态"')+
    btn('merchantReset','清空筛选','','link','',f.q||f.type||f.status?'':'hidden')+'</div><div id="merchant-list">'+list()+'</div></section>'+
    notice(canOpen()?'通过「新增核验商户」开通综合平台门店后，可在核验通查看本人门店的明细。设备绑定仍需综合平台授权。百宝箱商户登录需另行开通。':agent()?'有管理权限的业务可以新增商户。核验商户须使用管理员已授权的商家 ID。修改归属、重置密码或停用请联系最高管理员。':
      '核验商户按综合平台商家 ID 隔离。商城、超市、硬件商城和服务类商户可在各自后台新建小程序，已有任务请在上架详情中关联商户。')
}
function paint(){
  const f=filters()
  for(const card of document.querySelectorAll('.merchant-counts button'))card.setAttribute('aria-pressed',String(card.dataset.id===f.type))
  $('[data-act=merchantReset]').hidden=!(f.q||f.type||f.status)
  $('#merchant-list').innerHTML=list()
}
document.addEventListener('input',e=>{
  if(!['merchantSearch','merchantStatus'].includes(e.target.name))return
  Object.assign(filters(),{page:1,q:$('[name=merchantSearch]').value,status:$('[name=merchantStatus]').value})
  paint()
})
actions.merchantTypeFilter=type=>{Object.assign(filters(),{type,page:1});paint()}
actions.merchantReset=()=>{
  delete app.lists.merchants
  $('[name=merchantSearch]').value=$('[name=merchantStatus]').value=''
  paint()
}
actions.merchantPage=step=>{
  filters().page+=Number(step)
  paint()
  $('.merchant-directory').scrollIntoView({block:'start'})
}
actions.merchantLink=async()=>{
  const url=new URL('/?portal=merchant',location.origin).href
  try{await navigator.clipboard.writeText(url);toast('商户登录链接已复制，不含账号或密码')}
  catch{
    const d=dialog('商户登录链接',field('请手动复制链接',input('merchantUrl','',256,url,'readonly')))
    $('input',d).select()
  }
}
actions.merchantEdit=id=>{
  const u=get(id)
  const body='<div class="two">'+field('商户名称',input('name','门店或企业名称',40,u?.name))+field('商户编号',input('code','例如 SH001',28,u?.code,'required pattern="[A-Za-z0-9_\\-]+" title="仅限字母、数字、短横线和下划线"'))+'</div>'+
    field('商户类型与业务平台',select('merchantType',types(),u?.merchantType))+
    field('综合平台商家 ID',input('shopId',agent()?'填写管理员已授权的商家 ID':'填写核验通商家列表中的数字 ID',15,u?.shopId,'required inputmode="numeric" pattern="[1-9][0-9]{0,14}"'),'merchant-bind')+
    field('商户权限',select('level',[['2','管理本商户上架任务'],['1','仅查看业务概览或进度']],String(u?.level||2)))+
    '<div class="merchant-hint"></div>'+
    (u?notice('修改归属后，当前商户的所有登录会话将失效。','orange'):
    field('登录账号',input('username','手机号或登录名，至少 3 位',40))+
    passwordField('初始密码','password','至少 10 个字符',true)+
    passwordField('确认密码','repeat','再次输入初始密码',true))
  const d=formDialog(u?'编辑商户归属':'新增商户',body,u?'保存归属':'开通商户登录',async b=>{
    if(!u&&b.password!==b.repeat)throw Error('两次输入的密码不一致')
    const {repeat,...data}=b
    await api('access/merchant',{...data,id:u?.id,revision:u?.revision,level:Number(b.level)})
    if(!u)Object.assign(filters(),{page:1,type:'',status:'',q:data.code.trim()})
    closeAll();await actions.refresh();toast(u?'已更新商户归属':'已开通，请从商户登录入口进入')
  })
  const kind=$('[name=merchantType]',d)
  function show(){
    const verify=kind.value==='verify',readOnly=$('[name=level]',d).value==='1'
    $('.merchant-bind',d).hidden=!verify
    $('[name=shopId]',d).disabled=!verify
    $('[name=level]',d).options[0].textContent=verify?'查看本商户核验明细、设备和会员到访':'管理本商户上架任务'
    $('.merchant-hint',d).innerHTML=notice(verify?
      (readOnly?'仅可查看对应商家的核验概览。':'仅可查看这个商家 ID 的核验数据，不能操作其他商家或修改平台接入。'):
      (readOnly?'仅可查看本商户的上架进度，不能新建或修改任务。':'仅展示对应类型的门店模板和本商户任务。可在上架详情中关联已有任务。'))
  }
  kind.onchange=show;$('[name=level]',d).onchange=show;show()
}
actions.merchantToggle=id=>{
  const u=get(id),op=u.disabled?'启用':'停用'
  confirmAction(op+'商户',esc(u.name)+(u.disabled?' 将恢复原账号密码登录。':' 将立即退出，停用期间无法登录。'),'确认'+op,async()=>{
    await api(u.disabled?'access/enable':'disable',{id,revision:u.revision})
    closeAll();await actions.refresh();toast('商户已'+op)
  })
}
