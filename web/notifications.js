import {api,app,actions,btn,primary,field,input,area,select,formDialog,dialog,esc,empty,badge,pageHead,toast,fail} from './ui.js'
const levelName={urgent:'紧急',important:'重要',normal:'通知'}
const levelColor={urgent:'rose',important:'orange',normal:'blue'}
export async function loadNotifications(){app.notifications=await api('notifications/list')}
function card(x){return `<article class="notice-card ${x.unread?'unread':''} level-${x.level}" data-id="${esc(x.id)}" data-act="notificationDetail"><div class="row"><div class="actions">${x.pinned?'<span class="pin">置顶</span>':''}${badge(levelName[x.level],levelColor[x.level])}${x.unread?'<b class="new">未读</b>':''}</div><time>${esc(x.createdAt.slice(0,16).replace('T',' '))}</time></div><h3>${esc(x.title)}</h3><p>${esc(x.body.slice(0,120))}${x.body.length>120?'…':''}</p></article>`}
export function notificationsPage(){
  const rows=app.notifications||[]
  return pageHead('重要通知','公司公告、业务提醒和需要员工确认的事项',app.home.user.role==='admin'||app.home.user.role==='manager'?primary('notificationPublish','发布通知','Plus'):'')+
    `<div class="notice-toolbar"><span>${rows.filter(x=>x.unread).length?rows.filter(x=>x.unread).length+' 条未读':'全部已读'}</span>${rows.some(x=>x.unread)?btn('markAllRead','全部已读','Check','link','notifications'):''}</div>`+
    `<section class="notice-list">${rows.length?rows.map(card).join(''):empty('暂无重要通知','新的公司公告会显示在这里')}</section>`
}
actions.notificationDetail=async(id)=>{
  const x=(app.notifications||[]).find(n=>n.id===id);if(!x)return
  if(x.unread){await api('notifications/read',{id});x.unread=false;app.home.notificationCount=Math.max(0,(app.home.notificationCount||1)-1);document.querySelector('.bell')?.classList.toggle('has-unread',app.home.notificationCount>0)}
  dialog(levelName[x.level]+' · '+x.title,`<div class="notice-detail"><p class="muted">${esc(x.author)} · ${esc(x.createdAt.slice(0,16).replace('T',' '))}</p><div class="notice-body">${esc(x.body).replace(/\n/g,'<br>')}</div>${x.expiresAt?'<p class="muted">有效期至 '+esc(x.expiresAt)+'</p>':''}</div>`)
}
actions.notificationPublish=()=>formDialog('发布重要通知',
  field('标题',input('title','例如：本周系统维护通知',80))+field('通知级别',select('level',[['important','重要'],['urgent','紧急'],['normal','普通通知']],'important'))+field('接收范围',select('audience',[['all','全体员工'],['staff','员工和管理人员'],['hr','人事相关人员']],'all'))+field('有效期',`<input type="date" name="expiresAt" aria-label="有效期，可不填">`)+field('正文',area('body','请写清楚事项、时间和员工需要完成的动作','',5000)),
  '发布',async b=>{await api('notifications/publish',b);toast('通知已发布');document.querySelector('dialog[open]')?.remove();await loadNotifications();if(app.page==='notifications')document.querySelector('main').innerHTML=notificationsPage()})
