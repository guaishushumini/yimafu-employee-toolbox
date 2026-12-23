import {$,app,actions,api,esc,btn,link,primary,badge,icon,tile,dialog,formDialog,confirmAction,closeAll,toast,field,input,select,area,notice,kv,agree,empty,fail} from './ui.js'
const run=(op,b)=>api('launch/'+op,b)
const selected=id=>app.launch.rows.find(r=>r.id===id)
const ref=r=>({id:r.id,rev:r.rev})
const consoleLink='<a href="https://open.alipay.com/platform/home.htm" target="_blank" rel="noopener noreferrer">支付宝开放平台 '+icon('ArrowUpRight',15)+'</a>'
const setup=()=>app.launch.admin&&!app.phone?btn('launchSetup','服务商设置','Settings2'):''
const color=s=>s==='已上架'?'teal':['已驳回','需处理'].includes(s)?'rose':s==='待授权'?'orange':'blue'
const source=r=>r.mode==='template'?'模板生成':'已有版本'
const stepLabels=['商户授权','版本检查','提交审核','自动上架']
const steps=(pos=-1)=>'<div class="la-steps">'+stepLabels.map((t,i)=>`<span class="${i<pos?'done':i===pos?'current':''}"><i>${i<pos?icon('Check',15):i+1}</i>${t}</span>`).join('')+'</div>'
let poll,query='',filter=''
const onPage=()=>app.home&&(app.phone?app.view:app.page)==='launch'
export async function loadLaunch(){
  clearTimeout(poll)
  const data=await run('list')
  if(!onPage())return
  app.launch=data
  query=filter=''
  schedule()
}
function schedule(){
  clearTimeout(poll)
  if(!app.launch?.rows.some(r=>r.busy||r.awaiting||r.stage==='审核中'))return
  poll=setTimeout(async()=>{
    if(!onPage())return
    if(document.hidden)return schedule()
    try{
      const owner=app.home.user.id
      const data=await run('list')
      if(!onPage()||owner!==app.home.user.id)return
      app.launch=data
      paint()
      const qr=$('dialog[data-qr]')
      if(qr&&selected(qr.dataset.qr)?.authorized){
        const id=qr.dataset.qr
        closeAll();actions.launchInfo(id)
      }
      schedule()
    }catch(e){fail(e)}
  },app.launch.rows.some(r=>r.busy||r.awaiting)?3000:60000)
}
function summary(r){
  return kv({'商户名称':r.name,'小程序 AppID':r.merchant,'上架版本':'v'+r.version+' · '+source(r),...(r.templateId?{'模板':r.templateId+' · '+(r.templateVersion||'最新在架版本')}:{})})
}
function nextButton(r){
  if(!app.launch.manage||app.phone||r.busy)return ''
  if(r.stage==='待授权')return app.launch.configured?primary('launchAuth','扫码授权','ScanLine',r.id):setup()
  if(r.canStart)return primary('launchSend',r.stage==='待上架'?'确认上架':'一键上架','Rocket',r.id)
  return r.authorized?btn('launchSync','同步状态','RefreshCw','btn',r.id):''
}
function results(){
  const {rows,admin}=app.launch
  const match=rows.filter(r=>(!filter||filter===r.stage)&&[r.name,r.merchant,r.agencyName].join(' ').toLowerCase().includes(query.toLowerCase()))
  if(!rows.length)return `<div class="la-empty">${tile('Files','blue',26)}<h3>暂无上架任务</h3><p>${app.launch.manage&&!app.phone?'新建任务后，可以在这里跟踪每个商户的上架进度。':'商户的上架进度会显示在这里。'}</p></div>`
  if(!match.length)return empty('没有匹配的上架任务')
  return match.map(r=>`<div class="la-item"><div><b>${esc(r.name)}</b><small>${esc(r.merchant)}${admin&&r.agencyName?' · '+esc(r.agencyName):''}</small></div><div>v${r.version}<small>${source(r)}</small></div><div>${badge(r.stage,color(r.stage))}<small>${esc(r.updated)}</small></div><div class="actions">${link('launchInfo','详情',r.id)}${nextButton(r)}</div></div>`).join('')
}
function paint(){
  if(!$('#la-rows'))return
  $('#la-rows').innerHTML=results()
  $('#la-count').textContent=app.launch.rows.length
}
document.addEventListener('input',e=>{
  if(e.target.name==='launchQuery'){query=e.target.value.trim();paint()}
  if(e.target.name==='launchStage'){filter=e.target.value;paint()}
})
export function launchPage(){
  const {rows,configured,manage,admin}=app.launch
  const mobile=app.phone
  const status=configured?'已配置服务商':'待配置服务商'
  const text=configured?'商户使用支付宝扫码授权后，核对版本即可提审。':admin?'先配置支付宝第三方应用，再邀请商户扫码授权。':'请联系管理员完成支付宝服务商设置。'
  return `<div class="launch-panel">
    ${mobile?notice('这里可查看上架进度，请在电脑端完成授权和提审。'):`<div class="row wrap la-top"><h1>支付宝小程序上架</h1><div class="actions">${setup()}${manage?primary('launchEdit','新建上架任务'):''}</div></div>
    <section class="la-hero"><img src="/assets/launch.svg" alt=""><div>${badge(status,configured?'teal':'blue')}<h2>一次提交，<span>审核通过后自动上架</span></h2><p>${text}</p>
    <div class="actions wrap">${btn('launchDemo','体验流程','MousePointerClick')}${link('launchGuide','上架前准备','','BookOpen')}</div></div></section>
    ${steps()}`}
    <section class="box"><div class="head row wrap la-tools"><h2>上架任务 <small id="la-count">${rows.length}</small></h2><div class="actions wrap">
      ${rows.length?'<label class="with">'+icon('Search',16)+input('launchQuery','商户名称或 AppID',50,'','aria-label="搜索上架任务"')+'</label>'+select('launchStage',[['','全部状态'],'待授权','待提交','构建中','检查中','提审中','审核中','待上架','上架中','已上架','需处理','已驳回','同步中'],'','aria-label="筛选上架状态"'):''}
      ${btn('refresh','','RefreshCw','ico','','title="刷新进度"')}</div></div>
      <div id="la-rows">${results()}</div>
    </section>
  </div>`
}
actions.launchGuide=()=>dialog('上架前准备',`<h3>1　配置服务商</h3><p>管理员在${consoleLink}创建第三方应用，代理范围选择小程序，开通商家授权、小程序开发和版本管理等权限。使用模板时，先发布模板并完成商户订购。</p>
<h3>2　准备商户资料</h3><p>请商户准备小程序 AppID。首次发布前，先在支付宝完善应用名称、图标、类目、截图、资质和备案。本工具沿用平台已有资料。未备案可能触发受限发布。</p>
<h3>3　选择版本并授权</h3><p>已有开发版本请填写原版本号。使用模板时请填高于现有版本的新版本号。让商户用支付宝扫码，选择相同 AppID 授权。</p>
<h3>4　核对并提交</h3><p>点击「一键上架」后，系统检查版本并提交给支付宝，审核通过后申请自动上架。若显示「待上架」，可手动确认发布。</p>`,btn('close','知道了')+setup())
actions.launchSetup=()=>{
  const d=app.launch
  const file=(name,required)=>'<input type="file" accept=".pem,.txt,.key,.pub" name="'+name+'" '+(required?'required':'')+'>'
  const body=notice('在'+consoleLink+'中选择第三方应用和 RSA2 公钥模式。请将下方地址设为授权回调地址。')+
    '<div class="la-url"><code>'+esc(d.callback)+'</code>'+link('copy','复制',d.callback,'Copy')+'</div>'+
    field('服务商第三方应用 AppID',input('appId','16 位应用 ID',16,d.appId,'required pattern="[0-9]{16}" inputmode="numeric"'))+
    field('应用私钥文件',file('privateKey',!d.configured))+field('支付宝公钥文件',file('publicKey',!d.configured))+
    '<small>支持 PEM 或纯文本。'+(d.configured?'两个文件都留空时沿用原密钥。':'')+'仅由管理员在此上传，保存后无法回显。</small>'+
    '<div class="two">'+field('模板 AppID（选填）',input('templateId','16 位模板应用 ID',16,d.templateId,'pattern="[0-9]{16}"'))+field('模板版本（选填）',input('templateVersion','默认最新在架版本',20,d.templateVersion,''))+'</div>'
  if(app.home.demo)return dialog('服务商设置',notice('本机演示不接收真实密钥。请在正式站点配置。','orange')+kv({'回调地址':d.callback}),btn('close','关闭'))
  formDialog('服务商设置',body,'保存设置',async b=>{
    for(const key of ['privateKey','publicKey']){
      if(b[key].size>8192)throw Error('密钥文件请小于 8 KB')
      b[key]=await b[key].text()
    }
    await run('configure',b);closeAll();await actions.refresh();toast('设置已保存，首次商户授权时将验证密钥')
  })
}
actions.launchEdit=id=>{
  const r=selected(id),d=app.launch
  const locked=r?.authorized||r?.started
  const modes=[['existing','使用已有开发版本']]
  if(d.templateId||r?.templateId)modes.unshift(['template','由服务商模板生成'])
  const body=(!d.configured?notice('可以先保存商户资料。完成服务商设置后即可发起授权。'):'')+
    field('商户名称',input('name','填写商户或门店名称',40,r?.name))+
    field('商户小程序 AppID',input('merchant','16 位小程序 AppID',16,r?.merchant,'pattern="[0-9]{16}" inputmode="numeric" required '+(locked?'readonly':'')))+
    '<div class="two">'+field('版本来源',select('mode',modes,r?.mode,locked?'disabled':''))+field('版本号',input('version','例如 1.0.0',20,r?.version||'1.0.0','required '+(locked?'readonly':'')))+'</div>'+
    field('版本说明',area('desc','概述本次发布的主要功能',r?.desc||'优化门店服务入口和页面展示，提升用户使用体验。',500))+
    '<small>请按实际功能修改说明，填写 30 至 500 个字符，汉字计 2 个字符。新建模板版本须高于现有版本。</small>'
  formDialog(id?'编辑上架任务':'新建上架任务',body,d.configured&&!locked?'保存并生成授权码':'保存任务',async b=>{
    const saved=await run('save',{...b,...(r?ref(r):{}),mode:locked?r.mode:b.mode})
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
  const controls=(r.editable&&!app.phone?(!r.started&&r.stage==='待授权'?link('launchRemove','删除草稿',id):'')+btn('launchEdit','编辑','Pencil','btn',id):'')+
    (r.canStart&&!app.phone?link('launchSync','同步',id):'')+nextButton(r)
  dialog('上架详情',summary(r)+notice(esc(r.desc))+'<h3>处理记录</h3><div class="la-history">'+history+'</div>'+consoleLink,controls||btn('close','关闭'))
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
actions.launchDemo=()=>{
  const d=dialog('体验上架流程',notice('模拟演示 · 仅使用示例商户，不会调用支付宝或生成正式记录。')+
    '<div class="la-demo">'+tile('House','teal')+'<div><b>云朵咖啡 · 示例门店</b><p>服务商模板　v1.0.0</p></div></div><div id="la-sim" aria-live="polite"></div>',btn('close','退出体验')+'<button class="btn primary" id="la-forward"></button>')
  const forward=$('#la-forward',d)
  function show(n){
    if(!d.isConnected)return
    const info=[['待授权','商户用支付宝扫码，选择自己的小程序。','模拟商户授权'],['已授权','核对商户与版本后，点击一次即可启动上架。','一键上架（模拟）'],['构建中','生成商户版本并检查安全扫描结果。'],['审核中','已模拟提交，等待平台审核。'],['已上架','示例版本审核通过，已模拟自动上架。实际结果以支付宝为准。','完成体验']][n]
    $('#la-sim',d).innerHTML=steps(n===2?1:n===3?2:n)+'<div class="la-preview">'+badge('模拟 · '+info[0],n===4?'teal':'blue')+'<p>'+info[1]+'</p></div>'
    forward.hidden=!info[2]
    forward.textContent=info[2]||''
    if(info[2])forward.onclick=()=>n===4?closeAll():show(n+1)
    else setTimeout(()=>show(n+1),900)
  }
  show(0)
}
