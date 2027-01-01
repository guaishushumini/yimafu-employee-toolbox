import {app,api,esc,badge,empty,pageHead,notice,actions,btn,toast,dialog,closeAll,confirmAction,formDialog,field} from './ui.js'

export async function loadWechat(){
  app.wechat=await api('wechat/status')
}

actions.wechatReopen=async()=>{
  await api('wechat/reopen')
  await actions.refresh()
  toast('已恢复本账号的订阅入口')
}

const reminderText='本人申诉和反馈处理结果，以及全员反馈、评论及回复、板块待办、值日、公司公告。新场景匹配到服务号模板后推送，可随时调整。'
function personalButton(o){
  if(!o?.quick)return ''
  return o.bound?btn('officialChoices','提醒设置','Bell'):btn('officialQuick','扫码绑定服务号','QrCode','btn primary')
}
export function serviceCard(){
  const o=app.wechat?.notifications?.official
  if(!o?.quick)return ''
  return `<section class="box row wechat-notify" style="padding:16px;margin-bottom:16px;gap:10px;flex-wrap:wrap">
    <div><b>${esc(o.name)}</b><p style="margin:4px 0 0">${o.bound?'服务号已绑定 · 按本人选择接收提醒':'用本人微信扫码确认，无需填写绑定码'}</p></div>${personalButton(o)}</section>`
}
actions.officialQuick=async()=>{
  const o=app.wechat?.notifications?.official
  if(!o?.quick||o.bound)return
  const {url,ticket,proof}=await api('wechat/officialPair',{agree:true})
  const d=formDialog('绑定我的服务号',
    '<p>请先关注「'+esc(o.name)+'」，再用本人微信扫码确认。二维码 5 分钟内有效，请勿转发。</p>'+
    '<canvas style="width:218px;align-self:center;max-width:100%;margin:auto" aria-label="个人微信绑定二维码"></canvas>'+
    notice('同意绑定后，通过服务号接收'+reminderText),
    '已扫码，同意绑定',async()=>{
      const result=await api('wechat/officialFinish',{ticket,proof,agree:true})
      if(!result.bound)throw Error('请先用微信扫码并确认')
      closeAll()
      await actions.refresh()
      toast('已绑定本人微信')
    })
  try{
    if(!window.QRCode)await new Promise((resolve,reject)=>{
      const script=document.createElement('script')
      script.src='/assets/qrcode.js';script.onload=resolve;script.onerror=reject;document.head.append(script)
    })
    await window.QRCode.toCanvas(d.querySelector('canvas'),url,{width:272,margin:4})
  }catch{closeAll();toast('二维码未加载，请重试')}
}
actions.officialChoices=()=>{
  const o=app.wechat?.notifications?.official
  if(!o?.quick||!o.bound)return
  const rows=o.options.map(x=>`<label class="row" style="padding:10px 0;gap:10px;cursor:pointer">
    <input type="checkbox" name="scene" value="${esc(x.key)}" ${x.on?'checked':''}>
    <b class="grow">${esc(x.name)}</b>${badge(x.partial?'部分已配置':x.title?'模板已配置':'待配置模板',x.title?'teal':'gray')}</label>`).join('')
  formDialog('服务号提醒设置',notice('已绑定「'+esc(o.name)+'」。本人申诉与反馈处理结果保持开启。下列选中项目匹配模板后启用推送。')+rows,
    '同意并保存',async(_,form)=>{
      await api('wechat/officialPreferences',{keys:new FormData(form).getAll('scene'),agree:true})
      closeAll()
      await actions.refresh()
      toast('已保存本人提醒设置')
    },btn('officialRemove','解除绑定','','btn danger'))
}
actions.officialRemove=()=>confirmAction('解除服务号绑定','将停止本人所有服务号提醒，站内消息与小程序订阅保持不变。','解除绑定',async()=>{
  await api('wechat/officialUnbind')
  closeAll()
  await actions.refresh()
  toast('已解除绑定')
})
function templateStates(o){
  if(!o?.options?.length)return ''
  const n=o.options.filter(x=>x.title&&!x.partial).length
  const partial=o.options.filter(x=>x.partial).length
  return `<div class="row" style="flex-wrap:wrap;gap:8px;margin:14px 0"><b>新增提醒 · 已配置 ${n}/${o.options.length}${partial?' · 部分配置 '+partial+' 项':''}</b>
    ${o.options.map(x=>badge(esc(x.name)+' · '+(x.partial?'部分已配置':x.title?'已配置':'待配'),x.title?'teal':'gray')).join('')}${(o.subtopics||[]).filter(x=>x.title).map(x=>badge(esc(x.name)+' · 已配置','teal')).join('')}</div>`
}
let candidates=[]
actions.officialRoute=index=>{
  const t=candidates[Number(index)]
  if(!t)return
  confirmAction(t.remove?'停用提醒模板':'启用提醒模板',
    esc(t.name+' · '+t.title)+(t.remove?'。停用后保留站内消息。':'。请确认微信批准的用途与本业务一致。只对自愿开启该项的接收人生效，不补发旧消息。'),
    t.remove?'停用':'确认启用',async()=>{
      await api('wechat/officialConfigure',{key:t.key,id:t.id,remove:t.remove,confirm:true})
      closeAll()
      await actions.refresh()
      toast('服务号模板设置已更新')
    })
}

function officialPanel(s,n){
  const info=s.officialSetup
  if(app.home.user.role!=='admin')return ''
  if(info&&!info.ready)return `<section class="box wechat-notify">
    <div class="row"><div><h2>服务号提醒</h2><small>${esc(info.name)} · ${esc(info.appid)}</small></div>${badge('待接入','orange')}</div>
    <p>工单处理结果通知 · 62333</p>
    <p>完成核验后，仅当前最高管理员可绑定试用。员工的提醒设置保持不变。</p>
    ${btn('officialSetup','配置服务号','LockKeyhole','btn primary')}</section>`
  if(!n.official?.inspectReady)return ''
  const o=n.official,r=o.testResult
  const hint=!o.enabled?'当前账号暂未开放绑定。':o.bound?
    '已绑定当前账号，可接收本人申诉与反馈的处理结果。':'用本人微信扫码即可绑定，也可以在小程序消息中心操作。'
  const label={pending:'正在发送，请刷新查看结果',sent:'微信已受理，请在服务号中确认收件',failed:'未确认发送成功',skipped:'未发送，请检查账号绑定状态'}
  const reason={official_unfollowed:'请先关注服务号',official_template_mismatch:'请重新核对工单处理结果模板',official_user_unconfirmed:'无法核验关注状态'}
  const receipt=r?.receipt?' · 消息编号 '+r.receipt:''
  const code=Number.isInteger(r?.code)?' · 微信返回码 '+r.code:''
  const summary=r?notice(esc(new Date(r.sentAt||r.createdAt).toLocaleString('zh-CN',{hour12:false})+' · '+(reason[r.error]||label[r.status])+code+receipt)):''
  const pending=r?.status==='pending'&&Date.now()-Date.parse(r.createdAt)<300000
  return `<section class="box wechat-notify"><div class="row"><div><h2>服务号提醒</h2><small>${esc(info?.name||n.official.name)} · 已接入</small></div>
    ${badge(n.official.bound?'本账号已绑定':'本账号未绑定',n.official.bound?'teal':'orange')}</div>
    <p>${hint}</p>${templateStates(o)}
    <div class="actions wrap">${o.canTest&&!pending?btn('officialTest','发送服务号测试给我','Bell','btn primary'):''}
    ${personalButton(o)}${btn('officialTemplates','核对服务号模板')}
    ${r?btn('refresh','刷新服务号测试结果','RefreshCw'):''}</div>${summary}</section>`
}
actions.officialTest=()=>{
  const o=app.wechat?.notifications?.official
  if(!o?.canTest)return
  confirmAction('服务号提醒自检','将核验关注状态和工单模板，通过「'+esc(o.name)+'」向当前管理员本人发送一条自检结果。不会消耗小程序订阅次数。','确认发送一条',async()=>{
    await api('wechat/officialTest',{confirm:true})
    closeAll()
    await actions.refresh()
    toast('已提交服务号自检，请刷新查看结果')
  })
}
actions.officialSetup=()=>{
  const info=app.wechat?.officialSetup
  if(app.home.user.role!=='admin'||!info||info.ready)return
  if(location.origin!=='https://yg.payymf.com')return toast('请在百宝箱正式网站配置服务号')
  formDialog('配置服务号',
    `<div><h3>${esc(info.name)}</h3><small>服务号 AppID · ${esc(info.appid)}</small></div>`+
    field('服务号 AppSecret','<input type="password" required name="serviceSecret" maxlength="128" autocomplete="new-password" autocapitalize="off" spellcheck="false" placeholder="输入服务号开发密钥">')+
    notice('服务器会向微信验证密钥，核对 62333「工单处理结果通知」及三个字段。验证通过后加密保存，仅为当前账号开放绑定。此操作不会发送消息。'),
    '验证并保存',async (values,form,target)=>{
      const secret=values.serviceSecret.trim()
      form.reset()
      delete values.serviceSecret
      if(target)target.textContent='正在核验…'
      try{await api('wechat/officialSetup',{appid:info.appid,secret})}
      finally{if(target)target.textContent='验证并保存'}
      closeAll()
      await actions.refresh()
      toast('已核验服务号和结果模板，请继续绑定')
    })
}
actions.officialTemplates=async()=>{
  const rows=await api('wechat/officialTemplates')
  const labels={feedback_status:'本人反馈处理结果',appeal_update:'本人申诉处理结果',appeal_new:'申诉负责人待办'}
  const current=app.wechat?.notifications?.official
  const options=[...(current?.options||[]),...(current?.subtopics||[])]
    .map(x=>x.partial?{...x,name:x.baseName,title:''}:x)
  candidates=[]
  const controls=options.map(x=>{
    const matches=rows.filter(t=>t.suggestion?.key===x.key)
    const choices=matches.map(t=>{
      const i=candidates.push({key:x.key,title:t.title,name:x.name,id:t.id})-1
      return '<p>'+esc(t.title+' · '+(t.labels?.length===t.fields.length?t.labels:t.fields).join('、'))+'</p>'+btn('officialRoute',x.title?'重新匹配':'启用此模板','','btn',i)
    }).join('')
    let remove=''
    if(x.title){
      const i=candidates.push({key:x.key,title:x.title,name:x.name,remove:true})-1
      remove=btn('officialRoute','停用','','link',i)
    }
    return `<div class="wechat-check"><div class="row"><b>${esc(x.name)}</b>${remove}</div><small>${esc(x.title||'待配置')}</small>${choices||'<p>未找到标题与字段均匹配的专用模板</p>'}</div>`
  }).join('')
  const list=rows.map(t=>`<div class="wechat-check"><b>${esc(t.title)}</b>
    <p>${esc((t.labels?.length===t.fields.length?t.labels.map((label,i)=>label+' ('+t.fields[i]+')'):t.fields).join('、')||'未识别字段')}</p>
    <small>${esc(t.matched.map(k=>labels[k]).join('、')||(t.suggestion?'可选用':'未匹配配置'))}</small></div>`).join('')
  dialog('核对服务号模板',notice('只启用用途一致的模板。名称和时间类字段可自动匹配，不传员工身份、评论原文或业务详情。')+controls+'<h3>微信返回的模板</h3>'+(list||empty('暂无模板')))
}
actions.wechatTemplate=async()=>{
  const {title,content,fields,type}=await api('wechat/template')
  const kind=({2:'一次性订阅',3:'长期订阅'})[type]||'订阅类型未确认'
  dialog('微信订阅模板','<h3>'+esc(title)+' · '+kind+'</h3><p style="white-space:pre-wrap">'+esc(content)+'</p>'+notice('当前发送字段为 '+esc(fields.join('、'))))
}
actions.wechatTest=async()=>{
  await api('wechat/test')
  await actions.refresh()
  toast('已加入本账号的测试队列')
}
actions.wechatBackfill=id=>{
  confirmAction('补发全员吐槽提醒','只补发这条全员反馈，排除发布者、已有通知和无权限账号。每条限补发一次。','确认补发',async()=>{
    const {count}=await api('wechat/backfill',{id})
    closeAll()
    await actions.wechatFeedbackReport()
    toast('已为 '+count+' 个账号补发站内提醒，微信结果请刷新查看')
  })
}
actions.wechatFeedbackReport=async()=>{
  const rows=await api('wechat/feedbackReport')
  const records=rows.map(r=>`<div class="wechat-check">
    <div class="row"><b>${esc(r.createdAt)}${r.mine?' · 我发布的':''}</b>${badge('微信已受理 '+r.sent,'teal')}</div>
    <p>站内已通知 ${r.inbox} 人 · 待发送 ${r.pending} · 失败 ${r.failed}</p>
    <small>未绑定 ${r.unbound} · 未订阅 ${r.unsubscribed} · 订阅不可用 ${r.expired} · 其他 ${r.other}</small>
    ${r.mine&&r.selfNotice?'<small>旧版另有发布者本人提醒 · '+esc(({sent:'微信已受理',skipped:'已跳过',pending:'待发送',failed:'发送失败'})[r.selfStatus]||'无回执')+'</small>':''}
    <p>按当前权限应通知 ${r.eligible} 人，其中 ${r.missing} 人无站内记录</p>
    <small>当前未绑定 ${r.noBinding} · 已绑定未获有效授权 ${r.noConsent} · 曾授权 ${r.previouslyAllowed}</small>
    ${r.id&&r.missing?btn('wechatBackfill','补发漏掉的提醒','Bell','btn',r.id):''}
  </div>`).join('')
  dialog('全员吐槽提醒记录',notice('最近 5 条公开反馈，不计发布人。微信受理不代表手机已读，历史授权也不代表仍有可用次数。')+(records||empty('暂无公开反馈')))
}
function selfTest(n){
  if(app.home.user.role!=='admin'||app.home.demo||!n.enabled)return ''
  const result=n.testResult
  const canSend=n.bound&&n.templates?.some(x=>x.key==='feedback'&&['accept','acceptWithAlert','acceptWithAudio'].includes(x.recorded||x.status))
  const latest=result?new Date(result.sentAt||result.createdAt).toLocaleString('zh-CN',{hour12:false}):''
  const label={pending:'正在发送，请刷新查看结果',sent:'微信接口已受理，请查看微信服务通知',failed:'未确认发送成功',skipped:'未发送，请检查绑定与订阅'}
  const code=Number.isInteger(result?.code)?'（微信返回码 '+result.code+'）':''
  const summary=result?notice(esc(latest+' · '+label[result.status]+code)):''
  return '<h3>管理员自测</h3><p>仅发送给当前登录账号绑定的微信，可能会用掉一次订阅机会。</p>'+
    '<div class="actions wrap">'+btn('wechatTemplate','核对微信模板')+btn('wechatFeedbackReport','查看全员吐槽提醒记录')+
    (canSend&&result?.status!=='pending'?btn('wechatTest','发送小程序测试给我','Bell'):'')+
    (result?btn('refresh','刷新测试结果','RefreshCw'):'')+'</div>'+summary
}

export function wechatPage(){
  const s=app.wechat
  if(!s)return empty('暂无微信小程序上架信息')
  const checks=(s.checks||[]).map(x=>`<div class="wechat-check"><div class="row"><b>${esc(x.name)}</b>${badge(x.status,'teal')}</div><small>${esc(x.note)}</small></div>`).join('')
  const features=(s.design?.features||[]).map(x=>`<li>${esc(x)}</li>`).join('')
  const n=s.notifications||{}
  const statusName={accept:'曾授权',acceptWithAlert:'曾授权',acceptWithAudio:'曾授权',reject:'未授权',expired:'需重新订阅',renew:'待再次订阅',ban:'暂不可用',filter:'模板被过滤'}
  const reopen=app.home.user.role==='admin'&&n.enabled
    ? n.reopen?notice('本账号的订阅入口已恢复，请重新进入小程序首页，点击「开启」。'):btn('wechatReopen','恢复本账号的订阅入口','Bell')
    : ''
  const templates=(n.templates||[]).map(x=>`<div class="wechat-check"><div class="row"><b>${esc(x.key)}</b>${badge(statusName[x.status]||'待授权',statusName[x.status]==='曾授权'?'teal':'orange')}</div><small>${esc(x.id)}</small></div>`).join('')
  return pageHead('微信小程序上架','放在系统设置中，查看体验版和最新设计同步状态。')+
    officialPanel(s,n)+
    `<section class="box wechat-release"><div class="row"><div><h2>${esc(s.projectName)}</h2><small>AppID：${esc(s.appId)}</small></div>${badge(s.release?.status||'未发布','teal')}</div><div class="wechat-meta"><div><span>版本</span><b>${esc(s.release?.version||'—')}</b></div><div><span>代码包</span><b>${esc(s.release?.packageSize||'—')}</b></div><div><span>更新时间</span><b>${esc(s.release?.updatedAt||'—')}</b></div></div></section>`+
    `<section class="box wechat-design"><div class="row"><div><h2>最新设计 · ${esc(s.design?.name||'吐槽大会')}</h2><small>${esc(s.design?.summary||'')}</small></div>${badge(s.design?.status||'待同步','teal')}</div><ul>${features}</ul></section>`+
    `<section class="box wechat-notify"><div class="row"><div><h2>微信提醒</h2><small>${esc(n.channel||'微信服务通知')} · ${n.enabled?'服务端已配置':'等待后台配置模板'}</small></div>${badge(n.bound?'已绑定':'未绑定',n.bound?'teal':'orange')}</div><p>${n.enabled?'下方显示本账号的订阅记录。历史授权不代表仍可接收通知，可在小程序消息中心再次订阅。':'请在正式配置中填写 AppID、AppSecret 和订阅消息模板 ID。密钥只放服务端。'}</p>${templates||notice('暂无订阅模板')}${reopen}${selfTest(n)}</section>`+
    `<section class="box wechat-checks"><div class="head"><h2>上架检查</h2></div>${checks||notice('暂无检查记录')}</section>`
}
