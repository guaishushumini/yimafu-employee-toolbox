import {$,app,actions,api,esc,btn,link,primary,badge,icon,tile,dialog,formDialog,confirmAction,closeAll,toast,field,input,select,area,notice,kv,agree,empty,fail} from './ui.js'
import {gallery,designName,sourceLink,shopDetails,pending as shopPending} from './launch-shop.js'
const run=(op,b)=>api('launch/'+op,b)
const selected=id=>app.launch.rows.find(r=>r.id===id)
const ref=r=>({id:r.id,rev:r.rev})
const consoleLink='<a href="https://open.alipay.com/platform/home.htm" target="_blank" rel="noopener noreferrer">支付宝开放平台 '+icon('ArrowUpRight',15)+'</a>'
const setup=()=>app.launch.admin&&!app.phone?btn('launchSetup','服务商设置','Settings2'):''
const color=s=>s==='已上架'?'teal':['已驳回','需处理'].includes(s)?'rose':s==='待授权'?'orange':'blue'
const source=r=>designName(r)||(r.mode==='template'?'模板生成':'已有版本')
const stepLabels=['创建应用','商户授权','生成版本','提交审核','自动上架']
const steps=(pos=-1)=>'<div class="la-steps">'+stepLabels.map((t,i)=>`<span class="${i<pos?'done':i===pos?'current':''}"><i>${i<pos?icon('Check',15):i+1}</i>${t}</span>`).join('')+'</div>'
let poll,request=0
const taskFilters=()=>app.lists.launch??={query:'',filter:''}
const onPage=()=>app.home&&(app.phone?app.view:app.page)==='launch'
export async function loadLaunch(){
  clearTimeout(poll)
  const pending=++request
  const data=await run('list')
  if(!onPage()||pending!==request)return
  app.launch=data
  if(!data.rows.length)delete app.lists.launch
  schedule()
}
function schedule(delay){
  clearTimeout(poll)
  if(!app.launch?.rows.some(r=>r.busy||r.awaiting||['审核中','待商户确认'].includes(r.stage)))return
  poll=setTimeout(async()=>{
    if(!onPage())return
    if(document.hidden)return schedule()
    try{
      const owner=app.home.user.id,pending=++request
      const data=await run('list')
      if(!onPage()||owner!==app.home.user.id||pending!==request)return
      app.launch=data
      paint()
      const qr=$('dialog[data-qr]')
      if(qr&&selected(qr.dataset.qr)?.authorized){
        const id=qr.dataset.qr
        closeAll();actions.launchInfo(id)
      }
      schedule()
    }catch(e){
      if(!onPage()||e.stale)return
      fail(e)
      if(!e.status||e.status>=500||e.status===429)schedule(30000)
    }
  },delay||(app.launch.rows.some(r=>r.busy||r.awaiting)?3000:60000))
}
function summary(r){
  return kv({'商户名称':r.name,...(r.appName?{'小程序名称':r.appName}:{}),'小程序 AppID':r.merchant||'商户确认创建后获取',...(r.orderNo?{'创建申请单':r.orderNo}:{}),'上架版本':'v'+r.version+' · '+source(r),...(r.templateId?{'模板':r.templateId+' · '+(r.templateVersion||'最新在架版本')}:{})})
}
function nextButton(r){
  if(!app.launch.manage||app.phone||r.busy)return ''
  if(r.stage==='待创建')return app.launch.configured?primary('shopCreate','代创建','Plus',r.id):app.home.demo?btn('launchDemo','模拟上架','MousePointerClick','btn',r.id):setup()
  if(!r.merchant&&r.outOrderNo)return btn('shopOrder',r.orderNo?'查询进度':'核对申请','RefreshCw','btn',r.id)
  if(r.shop&&r.canStart&&r.stage==='待提交'){
    if(shopPending(r))return btn('shopPreview','预览草稿','Eye','btn',r.id)
    if(!r.uploaded)return app.launch.shopTemplateId?primary('shopBuild','生成版本','CloudUpload',r.id):setup()
    return primary('shopAudit','填写提审资料','FileCheck2',r.id)
  }
  if(r.stage==='待授权')return app.launch.configured?primary('launchAuth','扫码授权','ScanLine',r.id):setup()
  if(r.canStart)return primary('launchSend',r.stage==='待上架'?'确认上架':'一键上架','Rocket',r.id)
  return r.authorized?btn('launchSync','同步状态','RefreshCw','btn',r.id):''
}
function matchingTasks(){
  const {query,filter}=taskFilters(),q=query.trim().toLowerCase()
  return app.launch.rows.filter(r=>(!filter||filter===r.stage)&&
    [r.name,r.appName,r.merchant,r.agencyName,r.version,r.orderNo,designName(r)].join(' ').toLowerCase().includes(q))
}
function countText(match){
  const total=app.launch.rows.length
  return match.length===total?total:match.length+' / '+total
}
function results(match){
  const {rows,admin}=app.launch
  if(!rows.length)return `<div class="la-empty">${tile('Files','blue',26)}<h3>暂无上架任务</h3><p>${app.launch.manage&&!app.phone?'新建任务后，可以在这里跟踪每个商户的上架进度。':'商户的上架进度会显示在这里。'}</p></div>`
  if(!match.length)return empty('没有匹配的上架任务','请更换关键词或清空筛选条件。')
  return match.map(r=>`<div class="la-item"><div><b>${esc(r.name)}</b><small>${esc(r.merchant||r.appName)}${admin&&r.agencyName?' · '+esc(r.agencyName):''}</small></div><div>v${r.version}<small>${source(r)}</small></div><div>${badge(r.stage,color(r.stage))}<small>${esc(r.updated)}</small></div><div class="actions">${link('launchInfo','详情',r.id)}${nextButton(r)}</div></div>`).join('')
}
function paint(){
  if(!$('#la-rows'))return
  const match=matchingTasks(),f=taskFilters()
  $('#la-rows').innerHTML=results(match)
  $('#la-count').textContent=countText(match)
  $('[data-act=launchClear]').hidden=!(f.query||f.filter)
}
document.addEventListener('input',e=>{
  if(e.target.name==='launchQuery'){taskFilters().query=e.target.value;paint()}
  if(e.target.name==='launchStage'){taskFilters().filter=e.target.value;paint()}
})
actions.launchClear=()=>{
  delete app.lists.launch
  $('[name=launchQuery]').value=$('[name=launchStage]').value=''
  paint()
}
export function launchPage(){
  const {rows,configured,manage}=app.launch
  const mobile=app.phone,match=matchingTasks(),{query,filter}=taskFilters()
  const merchant=app.home.user.role==='merchant'
  const status=app.home.demo?'本机演示':!configured?'待配置服务商':!app.launch.shopTemplateId?'待绑定门店模板':'门店模板 '+(app.launch.shopTemplateVersion||'已配置')
  return `<div class="launch-panel">
    ${mobile?notice('这里可查看上架进度，请在电脑端完成创建、授权和提审。'):`<div class="row wrap la-top"><div class="actions wrap"><h1>支付宝小程序上架</h1>${badge(status,app.launch.shopTemplateId?'teal':'blue')}</div><div class="actions wrap">${setup()}${manage?btn('launchEdit','接入已有版本','Layers'):''}</div></div>
    ${steps()}
    ${merchant&&manage&&!configured?notice('可以先预览模板、保存草稿。服务商完成支付宝接入后，即可申请创建小程序或发起授权。'):''}
    `}
    ${manage?gallery():''}
    <section class="box"><div class="head row wrap la-tools"><h2>上架任务 <small id="la-count" aria-live="polite">${countText(match)}</small></h2><div class="actions wrap">
      ${rows.length?'<label class="with">'+icon('Search',16)+input('launchQuery','名称、模板、AppID 或版本号',50,query,'type="search" aria-label="搜索上架任务"')+'</label>'+select('launchStage',[['','全部状态'],'待创建','创建中','待商户确认','待授权','待提交','构建中','检查中','提审中','审核中','待上架','上架中','已上架','需处理','已驳回','同步中'],filter,'aria-label="筛选上架状态"'):''}
      ${btn('launchClear','清空筛选','','link','',query||filter?'':'hidden')}
      ${btn('refresh','','RefreshCw','ico','','title="刷新进度"')}</div></div>
      <div id="la-rows">${results(match)}</div>
    </section>
  </div>`
}
actions.launchGuide=()=>dialog('小程序上架指南',`${app.home.user.role==='merchant'?'':'<h3>服务商准备</h3><p>在'+consoleLink+'开通代创建、商家授权、模板开发和版本管理权限。'+sourceLink+'，用支付宝开发者工具上传并发布统一门店模板，再在服务商设置中填写在架模板 AppID，按平台要求完成订购。</p>'}
<h3>1　选模板，创建应用</h3><p>按业务选门店设计，填写应用名称、商品或服务项目。如果已有小程序，直接填 AppID。代创建需填写企业支付宝及执照信息，商户在支付宝确认后自动回填 AppID。</p>
<h3>2　授权和生成版本</h3><p>由商户用支付宝扫码授权对应应用。确认店铺内容，生成开发版本。在详情中生成体验版并核对展示内容、报价和门店电话。</p>
<h3>3　提交审核并上架</h3><p>选择支付宝实际经营类目，按要求上传图标、真实截图和资质。完成平台备案及隐私政策等要求后，确认提审，通过后申请自动上架。已有开发版本沿用平台保存的资料。</p>`,btn('close','知道了')+setup())
actions.launchCheckConfig=async(id,el)=>{
  const form=el.form,result=$('[data-check-result]',form)
  if(form.elements.appId.value!==id||form.elements.privateKey.files.length||form.elements.publicKey.files.length){
    result.textContent='请先保存修改后的应用编号或密钥，再检测。'
    return
  }
  const messages={
    ok:'类目查询成功，支付宝响应验签通过。商户授权和模板上架进度需单独核对。',
    offline:'支付宝响应验签通过。第三方应用尚未上线，请在开放平台查看审核进度。',
    signature:'支付宝未通过请求签名校验，请核对应用私钥与开放平台登记的应用公钥。',
    refused:'支付宝响应验签通过，类目查询未获许可。请核对应用状态和接口授权。',
    unverified:'未能验证支付宝响应，请检查服务器网络和支付宝公钥。'
  }
  el.disabled=true
  result.textContent='正在向支付宝查询类目，不涉及商户数据…'
  try{
    const data=await run('checkConfig',{appId:id})
    result.textContent=messages[data.status]||messages.unverified
  }catch(err){
    result.textContent='本次检测未完成。'
    throw err
  }finally{el.disabled=false}
}
actions.launchSetup=()=>{
  const d=app.launch
  const file=(name,required)=>'<input type="file" accept=".pem,.txt,.key,.pub" name="'+name+'" '+(required?'required':'')+'>'
  const body=notice('在'+consoleLink+'中选择第三方应用和 RSA2 公钥模式。请将下方地址设为授权回调地址。')+
    '<div class="la-url"><code>'+esc(d.callback)+'</code>'+link('copy','复制',d.callback,'Copy')+'</div>'+
    field('服务商第三方应用 AppID',input('appId','16 位应用 ID',16,d.appId,'required pattern="[0-9]{16}" inputmode="numeric"'))+
    (d.configured?'<div class="stack"><div>'+link('launchCheckConfig','检测已保存的接入配置',d.appId,'RefreshCw')+'</div><small data-check-result role="status">仅查询支付宝类目，不会创建应用或提审。</small></div>':'')+
    field('应用私钥文件',file('privateKey',!d.configured))+field('支付宝公钥文件',file('publicKey',!d.configured))+
    '<small>支持 PEM 或纯文本。'+(d.configured?'两个文件都留空时沿用原密钥。':'')+'仅由管理员在此上传，保存后无法回显。</small>'+
    '<h3>统一门店模板</h3>'+sourceLink+'<small>请在支付宝发布这份统一模板后填入对应信息。硬件商城、服务类请明确填写 1.1.0 或更高的在架版本。</small>'+
    '<div class="two">'+field('门店模板 AppID',input('shopTemplateId','16 位模板应用 ID',16,d.shopTemplateId,'pattern="[0-9]{16}"'))+field('门店模板版本',input('shopTemplateVersion','最新在架版本',20,d.shopTemplateVersion,''))+'</div>'+
    '<h3>其他通用模板</h3><div class="two">'+field('模板 AppID（选填）',input('templateId','16 位模板应用 ID',16,d.templateId,'pattern="[0-9]{16}"'))+field('模板版本（选填）',input('templateVersion','默认最新在架版本',20,d.templateVersion,''))+'</div>'
  if(app.home.demo)return dialog('服务商设置',notice('本机演示不接收真实密钥。请在正式站点配置。','orange')+kv({'回调地址':d.callback})+sourceLink,btn('close','关闭'))
  formDialog('服务商设置',body,'保存设置',async b=>{
    for(const key of ['privateKey','publicKey']){
      if(b[key].size>8192)throw Error('密钥文件请小于 8 KB')
      b[key]=await b[key].text()
    }
    await run('configure',b);closeAll();await actions.refresh();toast('设置已保存，可在服务商设置中检测接入配置')
  })
}
actions.launchEdit=id=>{
  const r=selected(id),d=app.launch
  if(r?.shop)return actions.shopEdit(id)
  const locked=r?.authorized||r?.started
  const modes=[['existing','使用已有开发版本']]
  if((d.templateId&&app.home.user.role!=='merchant')||r?.templateId)modes.unshift(['template','由服务商模板生成'])
  const body=(!d.configured?notice('可以先保存商户资料。完成服务商设置后即可发起授权。'):'')+
    field('商户名称',input('name','填写商户或门店名称',40,r?.name))+
    field('商户小程序 AppID',input('merchant','16 位小程序 AppID',16,r?.merchant,'pattern="[0-9]{16}" inputmode="numeric" required '+(locked?'readonly':'')))+
    '<div class="two">'+field('版本来源',select('mode',modes,r?.mode,locked?'disabled':''))+field('版本号',input('version','例如 1.0.0',20,r?.version||'1.0.0','required '+(locked?'readonly':'')))+'</div>'+
    field('版本说明',area('desc','概述本次发布的主要功能',r?.desc||'优化门店服务入口和页面展示，提升用户使用体验。',500))+
    '<small>请按实际功能修改说明，填写 30 至 500 个字符，汉字计 2 个字符。新建模板版本须高于现有版本。</small>'
  formDialog(id?'编辑上架任务':'新建上架任务',body,d.configured&&!locked?'保存并生成授权码':'保存任务',async b=>{
    const saved=await run('save',{...b,...(r?ref(r):{}),mode:locked?r.mode:b.mode})
    if(!r)delete app.lists.launch
    closeAll();await actions.refresh()
    if(d.configured&&!locked)await actions.launchAuth(saved.id)
    else toast('任务已保存')
  })
}
actions.launchAuth=async id=>{
  const r=selected(id)
  const {url}=await run('authorize',ref(r))
  closeAll()
  const d=dialog('邀请商户授权',summary(r)+'<canvas class="la-qr" aria-label="支付宝商户授权二维码"></canvas>'+notice('请商户用支付宝扫码，选择上方小程序。链接 15 分钟有效，重新生成后旧链接失效。'),btn('copy','复制授权链接','Copy','btn',url)+primary('launchCheck','已授权，查看进度','RefreshCw',id))
  d.dataset.qr=id
  r.rev++;r.awaiting=true
  schedule()
  try{
    if(!window.QRCode)await new Promise((resolve,reject)=>{
      const script=document.createElement('script')
      script.src='/assets/qrcode.js';script.onload=resolve;script.onerror=reject;document.head.append(script)
    })
    await window.QRCode.toCanvas($('canvas',d),url,{width:228,margin:2})
  }catch{if(d.isConnected)toast('二维码加载失败，请复制授权链接')}
}
actions.launchCheck=async id=>{
  closeAll();await actions.refresh()
  if(selected(id))actions.launchInfo(id)
}
actions.launchInfo=id=>{
  const r=selected(id)
  if(!r)return
  const history=r.history.map(e=>`<div class="la-event"><div class="row"><b>${esc(e.stage)}</b><small>${esc(e.time)}</small></div><p>${esc(e.note)}</p></div>`).join('')
  const owner=app.launch.merchants.find(x=>x.id===r.ownerId)
  const assign=app.launch.admin&&!app.phone&&!r.busy?link('launchAssign',owner?'解除关联 · '+esc(owner.name):'关联商户',id,'Link'):''
  const hint=!app.launch.configured||r.shop&&r.canStart&&!r.uploaded&&!app.launch.shopTemplateId
  const controls=(r.editable&&!app.phone?(!r.started&&!r.created&&['待创建','待授权'].includes(r.stage)?link('launchRemove','删除草稿',id):'')+btn('launchEdit','编辑','Pencil','btn',id):'')+
    (r.canStart&&!app.phone?link('launchSync','同步',id):'')+nextButton(r)
  dialog('上架详情',summary(r)+notice(esc(r.desc))+shopDetails(r)+assign+(shopPending(r)?notice('生成此版本需绑定在架的门店模板 1.1.0 或更高版本。','orange'):'')+(hint?notice(app.home.demo?'本机演示不调用支付宝。可体验模拟流程。':'请联系管理员完成服务商和门店模板配置。','orange'):'')+'<h3>处理记录</h3><div class="la-history">'+history+'</div>'+consoleLink,controls||btn('close','关闭'))
}
actions.launchAssign=id=>{
  const r=selected(id),current=app.launch.merchants.find(x=>x.id===r.ownerId)
  const kind=app.launch.designs.find(x=>x.id===r.design)?.kind
  const options=app.launch.merchants.filter(m=>!m.disabled&&(!kind||m.kind===kind)).map(m=>[m.id,m.code+' · '+m.name+'（'+m.kind+'）'])
  if(!current&&!options.length)return dialog('关联商户',notice('请先在商户管理中新建与该模板类型匹配的商户。'),primary('nav','商户管理','House','merchants'))
  formDialog(current?'解除商户关联':'关联商户',summary(r)+
    (current?notice('将从「'+esc(current.name)+'」后台移除此任务，恢复原管理范围。'):field('选择商户',select('merchantId',[['','请选择商户'],...options],'','required')))+
    agree(current?'确认收回该商户对此任务的访问权限。':'已核实商户归属。商户可按权限查看或管理此任务及后续上架。'),'确认'+(current?'解除关联':'关联'),async b=>{
      await run('assign',{...ref(r),...b});closeAll();await actions.refresh();toast('商户关联已更新')
    })
}
actions.launchRemove=id=>{
  const r=selected(id)
  confirmAction('删除上架草稿','确认删除「'+esc(r.name)+'」的未提交草稿？关联授权链接将失效。','删除草稿',async()=>{
    await run('remove',ref(r));closeAll();await actions.refresh();toast('草稿已删除')
  })
}
actions.launchSync=async id=>{
  await run('sync',ref(selected(id)));closeAll();await actions.refresh();toast('正在查询支付宝状态')
}
actions.launchSend=id=>{
  const r=selected(id),online=r.stage==='待上架'
  formDialog(online?'确认正式上架':'确认提交支付宝审核',summary(r)+notice(esc(r.desc))+
    notice(online?'将直接向支付宝提交此版本的上架申请。':'沿用支付宝已保存的应用资料，审核通过后自动上架。未完成备案可能导致受限发布。','orange')+
    agree('已获得商户同意，已核对版本、上架资料和备案状态。'),online?'确认上架':'一键上架',async b=>{
      await run('submit',{...ref(r),agree:b.agree});closeAll();await actions.refresh();toast('任务已启动，可在详情中查看进度')
    })
}
actions.launchDemo=id=>{
  const r=selected(id)
  const d=dialog('体验上架流程',notice('模拟演示 · 不调用支付宝，不修改真实进度。')+
    '<div class="la-demo">'+tile('House','teal')+'<div><b>'+esc(r?.name||'青叶百货 · 示例门店')+'</b><p>'+esc(r?source(r):'门店模板')+'　v'+esc(r?.version||'1.0.0')+'</p></div></div><div id="la-sim" aria-live="polite"></div>',btn('close','退出体验')+'<button class="btn primary" id="la-forward"></button>')
  const forward=$('#la-forward',d)
  const states=[
    ['代创建','提交企业账号、营业执照和联系人，商户在支付宝确认后获取 AppID。','模拟商户确认'],
    ['扫码授权','商户用支付宝扫码，选择新创建的小程序授权。','模拟扫码授权'],
    ['生成版本','根据店铺设计和商品生成开发版本，核对体验版。','模拟生成版本'],
    ['提审','核对真实截图、经营类目及资质，确认提审并申请自动上架。','模拟提审'],
    ['已上架','模拟审核通过并自动上架。实际结果以支付宝为准。','完成体验']]
  function show(n){
    const [stage,note,action]=states[n]
    $('#la-sim',d).innerHTML=steps(n)+'<div class="la-preview">'+badge('模拟 · '+stage,n===4?'teal':'blue')+'<p>'+note+'</p></div>'
    forward.textContent=action
    forward.onclick=()=>n===4?closeAll():show(n+1)
  }
  show(0)
}
