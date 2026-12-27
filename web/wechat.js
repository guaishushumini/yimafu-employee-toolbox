import {app,api,esc,badge,empty,pageHead,head,notice,icon} from './ui.js'

export async function loadWechat(){
  app.wechat=await api('wechat/status')
}

export function wechatPage(){
  const s=app.wechat
  if(!s)return empty('暂无微信小程序上架信息')
  const checks=(s.checks||[]).map(x=>`<div class="wechat-check"><div class="row"><b>${esc(x.name)}</b>${badge(x.status,'teal')}</div><small>${esc(x.note)}</small></div>`).join('')
  const features=(s.design?.features||[]).map(x=>`<li>${esc(x)}</li>`).join('')
  const n=s.notifications||{}
  const templates=(n.templates||[]).map(x=>`<div class="wechat-check"><div class="row"><b>${esc(x.key)}</b>${badge(x.status==='accept'?'已授权':x.status==='reject'?'未授权':x.status||'待授权',x.status==='accept'?'teal':'orange')}</div><small>${esc(x.id)}</small></div>`).join('')
  return pageHead('微信小程序上架','放在系统设置中，查看体验版和最新设计同步状态。')+
    `<section class="box wechat-release"><div class="row"><div><h2>${esc(s.projectName)}</h2><small>AppID：${esc(s.appId)}</small></div>${badge(s.release?.status||'未发布','teal')}</div><div class="wechat-meta"><div><span>版本</span><b>${esc(s.release?.version||'—')}</b></div><div><span>代码包</span><b>${esc(s.release?.packageSize||'—')}</b></div><div><span>更新时间</span><b>${esc(s.release?.updatedAt||'—')}</b></div></div></section>`+
    `<section class="box wechat-design"><div class="row"><div><h2>最新设计 · ${esc(s.design?.name||'吐槽大会')}</h2><small>${esc(s.design?.summary||'')}</small></div>${badge(s.design?.status||'待同步','teal')}</div><ul>${features}</ul></section>`+
    `<section class="box wechat-notify"><div class="row"><div><h2>微信提醒</h2><small>${esc(n.channel||'微信服务通知')} · ${n.enabled?'服务端已配置':'等待后台配置模板'}</small></div>${badge(n.bound?'已绑定':'未绑定',n.bound?'teal':'orange')}</div><p>${n.enabled?'员工在小程序消息中心授权后，反馈、评论、处理结果和打赏会异步发送。':'请在正式配置中填写 AppID、AppSecret 和订阅消息模板 ID。密钥只放服务端。'}</p>${templates||notice('暂无订阅模板')}</section>`+
    `<section class="box wechat-checks"><div class="head"><h2>上架检查</h2></div>${checks||notice('暂无检查记录')}</section>`
}
