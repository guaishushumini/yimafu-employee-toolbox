import {app,api,esc,badge,empty,pageHead,notice,actions,btn,toast,dialog} from './ui.js'

export async function loadWechat(){
  app.wechat=await api('wechat/status')
}

actions.wechatReopen=async()=>{
  await api('wechat/reopen')
  await actions.refresh()
  toast('已恢复本账号的订阅入口')
}

actions.wechatTemplate=async()=>{
  const {title,content,fields}=await api('wechat/template')
  dialog('微信订阅模板','<h3>'+esc(title)+'</h3><p style="white-space:pre-wrap">'+esc(content)+'</p>'+notice('当前发送字段为 '+esc(fields.join('、'))))
}
actions.wechatTest=async()=>{
  await api('wechat/test')
  await actions.refresh()
  toast('已加入本账号的测试队列')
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
    '<div class="actions wrap">'+btn('wechatTemplate','核对微信模板')+
    (canSend&&result?.status!=='pending'?btn('wechatTest','发一条测试给我','Bell'):'')+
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
    `<section class="box wechat-release"><div class="row"><div><h2>${esc(s.projectName)}</h2><small>AppID：${esc(s.appId)}</small></div>${badge(s.release?.status||'未发布','teal')}</div><div class="wechat-meta"><div><span>版本</span><b>${esc(s.release?.version||'—')}</b></div><div><span>代码包</span><b>${esc(s.release?.packageSize||'—')}</b></div><div><span>更新时间</span><b>${esc(s.release?.updatedAt||'—')}</b></div></div></section>`+
    `<section class="box wechat-design"><div class="row"><div><h2>最新设计 · ${esc(s.design?.name||'吐槽大会')}</h2><small>${esc(s.design?.summary||'')}</small></div>${badge(s.design?.status||'待同步','teal')}</div><ul>${features}</ul></section>`+
    `<section class="box wechat-notify"><div class="row"><div><h2>微信提醒</h2><small>${esc(n.channel||'微信服务通知')} · ${n.enabled?'服务端已配置':'等待后台配置模板'}</small></div>${badge(n.bound?'已绑定':'未绑定',n.bound?'teal':'orange')}</div><p>${n.enabled?'下方显示本账号的订阅记录。历史授权不代表仍可接收通知，可在小程序消息中心再次订阅。':'请在正式配置中填写 AppID、AppSecret 和订阅消息模板 ID。密钥只放服务端。'}</p>${templates||notice('暂无订阅模板')}${reopen}${selfTest(n)}</section>`+
    `<section class="box wechat-checks"><div class="head"><h2>上架检查</h2></div>${checks||notice('暂无检查记录')}</section>`
}
