import {app,api,actions,esc,primary,btn,empty,formDialog,field,input,area,select,toast,notice,dialog,closeAll,confirmAction} from './ui.js'

const canManage=()=>['admin','manager','hr'].includes(app.home.user.role)
const canDelete=x=>canManage()&&(app.home.user.role==='admin'||x.authorId===app.home.user.id)
const audience=x=>x==='all'?'全员':x==='boss'?'老板':'指定人'
const filters=['全部','待查看','已查看','处理中','已回复','已关闭']
let filter='全部',fbView='feed'

function viewNav(){
  const count=app.home.messageCount||0
  return `<div class="fb-view-nav" aria-label="吐槽大会分区">${btn('feedbackView','吐槽大会','MessageSquare','btn '+(fbView==='feed'?'active':''),'feed')}${btn('feedbackView','消息中心　'+(count||''),'Bell','btn '+(fbView==='messages'?'active':''),'messages')}${canManage()?btn('feedbackView','管理处理','Settings2','btn '+(fbView==='admin'?'active':''),'admin'):''}</div>`
}

export async function loadFeedback(){
  app.feedback=await api('feedback/list',{status:filter==='全部'?'':filter})
  if(fbView==='messages')app.feedbackMessages=await api('feedback/messages')
}
function rewardCard(x){
  if(!x.reward)return ''
  const pending=x.reward.status==='待领取'
  return `<div class="fb-reward"><b>🎁 老板已打赏 ¥${esc(x.reward.amount)}</b><span>${pending?'可以凭口令领取':'该口令红包已领取'}</span>${pending?btn('feedbackClaim','输入口令','KeyRound','btn primary',x.id):''}</div>`
}
function row(x,admin=false){
  const deleteAction=admin&&canDelete(x)?btn('feedbackDelete','删除发布','Trash2','btn danger',x.id):''
  return `<article class="fb-card" data-act="feedbackDetail" data-id="${esc(x.id)}"><div class="row"><div class="grow"><div><span class="fb-tag">${esc(x.category)}</span><b> ${esc(audience(x.audienceType))}</b></div><small>${esc(x.authorName)}　·　${esc(x.createdAt)}</small></div><span class="fb-status">${esc(x.status)}</span></div><p>${esc(x.content)}</p>${rewardCard(x)}<small>${x.comments||0} 条评论　♡ ${x.reactions||0} 人支持</small>${admin?'<div class="fb-admin-action">'+btn('feedbackDetail','处理反馈','Settings2','btn')+deleteAction+'</div>':''}</article>`
}
function messages(){
  const rows=app.feedbackMessages||[]
  return `<section class="fb-content">${viewNav()}<section class="fb-panel"><div class="fb-message-list">${rows.length?rows.map(x=>`<div class="fb-message row"><div class="grow"><b>${esc(x.title)}</b><small>${esc(x.summary)}　·　${esc(x.createdAt)}</small></div>${x.feedbackId?btn('feedbackDetail','打开','','link',x.feedbackId):''}${!x.readAt?btn('feedbackRead','标为已读','Check','link',x.id):''}</div>`).join(''):empty('暂无消息')}</div></section></section>`
}
function feed(){
  const rows=app.feedback||[]
  return `<section class="fb-content">${viewNav()}<section class="fb-hero"><div><h2>说点真实想法</h2><p>实名或匿名都可以，反馈会被记录并跟进。</p></div><div class="fb-hero-art">💬</div></section><div class="fb-toolbar"><div class="fb-tabs">${filters.map(x=>btn('feedbackFilter',x,'','btn '+(filter===x?'active':''),x)).join('')}</div><div class="fb-toolbar-right"><span>${rows.length} 条反馈</span>${primary('feedbackCreate','发布反馈','Plus')}</div></div><div class="fb-grid">${rows.map(row).join('')||empty('暂时还没有反馈')}</div></section>`
}
function admin(){
  return `<section class="fb-content">${viewNav()}<section class="fb-hero"><div><h2>管理处理</h2><p>管理员可以查看匿名身份并推进处理状态。</p></div><div class="fb-hero-art">✓</div></section><div class="fb-grid">${(app.feedback||[]).map(x=>row(x,true)).join('')||empty('暂时还没有反馈')}</div></section>`
}
export function feedback(){
  const body=fbView==='messages'?messages():fbView==='admin'?admin():feed()
  return body
}
actions.feedbackView=async id=>{fbView=id||'feed';await actions.refresh()}
actions.feedbackFilter=async id=>{filter=id;await actions.refresh()}
actions.feedbackExit=()=>actions.nav('work')
actions.feedbackRead=async id=>{await api('feedback/read',{id});await actions.refresh();toast('已标为已读')}
actions.feedbackDelete=id=>{
  const item=(app.feedback||[]).find(x=>x.id===id)
  if(!item)return
  confirmAction('删除反馈','删除后这条反馈、评论和支持记录都会从工作台隐藏，确认继续吗？','确认删除',async()=>{await api('feedback/delete',{id});closeAll();await actions.refresh();toast('反馈已删除')})
}
actions.feedbackCreate=async()=>{
  const people=await api('feedback/people')
  const d=formDialog('发布反馈',field('发布对象',select('audienceType',[['all','对全员说'],['boss','对老板说'],['person','对指定人说']],'all'))+field('指定人',select('targetUserId',[['','请选择指定人'],...people.map(x=>[x.id,x.name])],''),'target-person')+field('分类',select('category',[['吐槽','吐槽'],['建议','建议'],['表扬','表扬'],['求助','求助']],'吐槽'))+field('身份',select('authorMode',[['real','实名'],['anonymous','匿名']],'real'))+field('内容',area('content','请写下具体反馈，最多 1000 字','',1000)),'提交反馈',async b=>{await api('feedback/create',b);closeAll();await actions.refresh();toast('反馈已发布')})
  const audienceEl=d.querySelector('[name=audienceType]'),person=d.querySelector('.target-person')
  const toggle=()=>{const on=audienceEl.value==='person';person.hidden=!on;d.querySelector('[name=targetUserId]').required=on}
  audienceEl.addEventListener('change',toggle);toggle()
}
function rewardBlock(x){
  if(!x.reward)return ''
  const pending=x.reward.status==='待领取'
  return `<div class="fb-reward"><b>🎁 老板已打赏 ¥${esc(x.reward.amount)}</b><span>${pending?'可以凭口令领取':'该口令红包已领取'}</span>${pending?btn('feedbackClaim','输入口令','KeyRound','btn primary',x.id):''}</div>`
}
actions.feedbackClaim=id=>formDialog('领取口令红包',notice('请输入老板公布的口令，领取后状态会同步到反馈详情。')+field('口令',input('password','请输入口令',20)),'确认领取',async b=>{await api('feedback/claimReward',{id,password:b.password});closeAll();await actions.refresh();toast('领取成功')})
actions.feedbackReward=id=>formDialog('发放口令红包',notice('当前先登记虚拟红包，真实微信现金发放需配置商户支付能力。')+field('金额',input('amount','1 至 200 元',6))+field('口令',input('password','至少 4 个字符',20))+field('有效期',input('expiresAt','可选，例如 2026-12-31',10,'','type="date"')),'确认打赏',async b=>{await api('feedback/reward',{id,...b});closeAll();toast('已发放口令红包');await actions.refresh()})
actions.feedbackDetail=async id=>{
  const x=await api('feedback/detail',{id})
  const rewardAction=canManage()&&['建议','表扬'].includes(x.category)?btn('feedbackReward','发放打赏','Gift','btn',id):''
  const deleteAction=canDelete(x)?btn('feedbackDelete','删除发布','Trash2','btn danger',id):''
  const comments=x.comments.map(c=>`<div class="fb-comment"><b>${esc(c.authorName)}</b><small>${esc(c.createdAt)}</small><p>${esc(c.content)}</p></div>`).join('')||empty('还没有评论')
  dialog(esc(x.category)+' · '+esc(x.authorName),`${rewardBlock(x)}<p class="fb-detail-content">${esc(x.content)}</p><small>${esc(audience(x.audienceType))}　·　${esc(x.createdAt)}　·　${esc(x.status)}</small><hr><h3>评论</h3><div class="fb-comments">${comments}</div><form class="stack" data-feedback-form>${field('评论',input('content','写下你的看法',500))}${field('评论身份',select('authorMode',[['real','实名评论'],['anonymous','匿名评论']],'real'))}${canManage()?field('处理状态',select('status',[['待查看','待查看'],['已查看','已查看'],['处理中','处理中'],['已回复','已回复'],['已关闭','已关闭'],['隐藏','隐藏']],x.status))+field('处理说明',area('handlerNote','填写处理说明',x.handlerNote||'',500)):''}</form>`,deleteAction+rewardAction+btn('close','关闭'))
  const d=document.querySelector('dialog[open]'),f=d?.querySelector('[data-feedback-form]')
  if(f)f.onsubmit=async e=>{e.preventDefault();const b=Object.fromEntries(new FormData(f));if(b.content)await api('feedback/comment',{id,content:b.content,authorMode:b.authorMode});if(canManage()&&b.status)await api('feedback/update',{id,status:b.status,handlerNote:b.handlerNote});closeAll();await actions.refresh();toast('已保存')}
}
