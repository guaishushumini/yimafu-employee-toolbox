import {app,api,actions,esc,primary,btn,empty,formDialog,field,input,area,select,toast,notice,dialog,closeAll,confirmAction,pageHead,submitters} from './ui.js'

const canManage=()=>['admin','manager','hr'].includes(app.home.user.role)
const canDelete=x=>canManage()&&(app.home.user.role==='admin'||x.authorId===app.home.user.id)
const audience=x=>x==='all'?'全员':x==='boss'?'老板':'指定人'
const filters=['全部','待查看','已查看','处理中','已回复','已关闭']
const categories=['全部','吐槽','建议','表扬','求助']
let sort='latest'
let filter='全部',category='全部',fbView='feed',fbReadView='unread',messageFilter='unread'

function viewNav(){
  const count=app.home.messageCount||0
  return `<div class="fb-view-nav" aria-label="吐槽大会分区">${btn('feedbackView','吐槽大会','MessageSquare','btn '+(fbView==='feed'?'active':''),'feed')}${btn('feedbackView','消息中心　'+(count||''),'Bell','btn '+(fbView==='messages'?'active':''),'messages')}${canManage()?btn('feedbackView','管理处理','Settings2','btn '+(fbView==='admin'?'active':''),'admin'):''}</div>`
}

export async function loadFeedback(){
  const status=fbView==='admin'?(filter==='全部'?'':filter):''
  app.feedback=await api('feedback/list',{status,category:category==='全部'?'':category,sort,read:'all'})
  if(fbView==='messages')app.feedbackMessages=await api('feedback/messages')
}
export async function loadFeedbackPublish(){app.feedbackPeople=await api('feedback/people')}
function rewardCard(x){
  if(!x.reward)return ''
  const pending=x.reward.status==='待领取'
  const title=x.reward.amount?`🎁 老板已打赏 ¥${esc(x.reward.amount)}`:'🎁 老板已发放口令红包'
  return `<div class="fb-reward"><b>${title}</b><span>${pending?esc(x.reward.note||'可以凭口令领取'):'该口令红包已领取'}</span>${pending?btn('feedbackClaim','输入口令','KeyRound','btn primary',x.id):''}</div>`
}
function row(x,admin=false){
  const deleteAction=admin&&canDelete(x)?btn('feedbackDelete','删除发布','Trash2','btn danger',x.id):''
  const identity=admin&&app.home.user.role==='admin'?`<span class="fb-identity ${x.authorMode==='anonymous'?'anonymous':'real'}">${x.authorMode==='anonymous'?'匿名发布':'实名发布'}</span>`:''
  const inlineComment=`<form class="fb-inline-comment" data-form="feedbackInlineComment" data-inline-comment><div class="fb-inline-comment-head"><b>直接评论</b><select name="authorMode" aria-label="评论身份"><option value="real" selected>实名评论</option><option value="anonymous">匿名评论</option></select></div><div class="fb-inline-comment-row"><textarea name="content" placeholder="写下你的看法，支持换行" maxlength="500" required></textarea><input type="hidden" name="id" value="${esc(x.id)}"><button type="submit" class="btn primary">发表评论</button></div></form>`
  const rewardAction=canManage()?btn('feedbackReward','发放打赏','Gift','btn',x.id):''
  const actionBlock=rewardAction||admin?`<div class="fb-admin-action">${rewardAction}${admin?btn('feedbackDetail','处理反馈','Settings2','btn',x.id)+deleteAction:''}</div>`:''
  return `<article class="fb-card" data-act="feedbackDetail" data-id="${esc(x.id)}"><div class="row"><div class="grow"><div><span class="fb-tag">${esc(x.category)}</span><b> ${esc(audience(x.audienceType))}</b></div><small>${esc(x.authorName)}　·　${esc(x.createdAt)} ${identity}</small></div><span class="fb-status ${x.readStatus==='已读'?'read':'unread'}">${esc(admin?x.status:x.readStatus)}</span></div><p>${esc(x.content)}</p>${rewardCard(x)}<small>${x.comments||0} 条评论　♡ ${x.reactions||0} 人支持</small>${inlineComment}${actionBlock}</article>`
}
actions.markAllRead=async(scope,button)=>{
  if(button.disabled)return
  button.disabled=true
  try{
    await api('feedback/readAll',{scope})
    await actions.refresh()
    toast(scope==='feedback'?'吐槽大会已全部标为已读':scope==='notifications'?'重要通知已全部标为已读':'消息已全部标为已读')
  }finally{button.disabled=false}
}
export function messages(){
  const all=app.feedbackMessages||[],rows=messageFilter==='unread'?all.filter(x=>!x.readAt):all
  const tabs=`<div class="fb-message-tabs">${btn('feedbackMessageFilter','未读 '+(app.home.messageCount??all.filter(x=>!x.readAt).length),'','btn '+(messageFilter==='unread'?'active':''),'unread')}${btn('feedbackMessageFilter','全部 '+all.length,'','btn '+(messageFilter==='all'?'active':''),'all')}${btn('markAllRead','全部已读','Check','link','all')}</div>`
  return `<section class="fb-content">${app.page==='messageCenter'?pageHead('消息中心','查看本人收到的提醒'):viewNav()}<section class="fb-panel">${tabs}<div class="fb-message-list">${rows.length?rows.map(x=>`<div class="fb-message row"><div class="grow"><b>${esc(x.title)}</b><small>${esc(x.summary)}　·　${esc(x.createdAt)}</small></div><span class="fb-message-status ${x.readAt?'read':'unread'}">${x.readAt?'已读':'未读'}</span>${x.dutyId?btn('dutyDetail','查看值日','CalendarCheck','link',x.dutyId):x.feedbackId?btn('feedbackDetail','打开','','link',x.feedbackId):x.appealId?btn('nav','打开账单申诉','ReceiptText','link','appeals'):''}${!x.readAt?btn('feedbackRead','标为已读','Check','link',x.id):''}</div>`).join(''):empty(messageFilter==='unread'?'暂无未读消息':'暂无消息')}</div></section></section>`
}
function feed(){
  const allRows=app.feedback||[], rows=fbReadView==='unread'?allRows.filter(x=>x.readStatus==='未读'):allRows
  return `<section class="fb-content">${viewNav()}<section class="fb-hero"><div><h2>说点真实想法</h2><p>实名或匿名都可以，反馈会被记录并跟进。</p></div><div class="fb-hero-art">💬</div></section><div class="fb-toolbar"><div class="fb-toolbar-left"><div class="fb-sort-tabs" aria-label="内容排序"><span>排序</span>${[['latest','最新'],['hot','最热']].map(([id,label])=>btn('feedbackSort',label,'','btn '+(sort===id?'active':''),id)).join('')}</div><div class="fb-tabs" aria-label="想法分类">${categories.map(x=>btn('feedbackCategory',x,'','btn '+(category===x?'active':''),x)).join('')}</div>${canManage()?`<div class="fb-tabs" aria-label="管理状态筛选">${filters.map(x=>btn('feedbackFilter',x,'','btn '+(filter===x?'active':''),x)).join('')}</div>`:''}<div class="fb-tabs" aria-label="消息状态筛选">${btn('feedbackReadFilter','未读 '+allRows.filter(x=>x.readStatus==='未读').length,'','btn '+(fbReadView==='unread'?'active':''),'unread')}${btn('feedbackReadFilter','全部 '+allRows.length,'','btn '+(fbReadView==='all'?'active':''),'all')}${btn('markAllRead','全部已读','Check','link','feedback')}</div></div><div class="fb-toolbar-right"><span>${rows.length} 条反馈</span>${btn('nav','发布反馈','Plus','btn primary','feedbackPublish')}</div></div><div class="fb-grid">${rows.map(row).join('')||empty('暂时还没有反馈')}</div></section>`
}
function admin(){
  return `<section class="fb-content">${viewNav()}<section class="fb-hero"><div><h2>管理处理</h2><p>只有最高管理员可以查看匿名发布的真实姓名和身份模式，其他人只看到随机角色名。</p></div><div class="fb-hero-art">✓</div></section><div class="fb-grid">${(app.feedback||[]).map(x=>row(x,true)).join('')||empty('暂时还没有反馈')}</div></section>`
}
export function feedback(){
  const body=fbView==='messages'?messages():fbView==='admin'?admin():feed()
  return body
}
actions.feedbackView=async id=>{fbView=id||'feed';await actions.refresh()}
actions.feedbackFilter=async id=>{filter=id;await actions.refresh()}
actions.feedbackReadFilter=async id=>{fbReadView=id==='all'?'all':'unread';await actions.refresh()}
actions.feedbackSort=async id=>{sort=id||'latest';await actions.refresh()}
actions.feedbackCategory=async id=>{category=id||'全部';await actions.refresh()}
actions.feedbackExit=()=>actions.nav('work')
actions.feedbackMessageFilter=async id=>{messageFilter=id==='all'?'all':'unread';await actions.refresh()}
actions.feedbackRead=async id=>{await api('feedback/read',{id});await actions.refresh();toast('已标为已读')}
actions.feedbackCreate=async()=>{
  if(app.phone){await loadFeedbackPublish();app.view='feedbackPublish';await actions.refresh();return}
  await actions.nav('feedbackPublish')
}
actions.feedbackDelete=id=>{
  const item=(app.feedback||[]).find(x=>x.id===id)
  if(!item)return
  confirmAction('删除反馈','删除后这条反馈、评论和支持记录都会从工作台隐藏，确认继续吗？','确认删除',async()=>{await api('feedback/delete',{id});closeAll();await actions.refresh();toast('反馈已删除')})
}
export function feedbackPublishPage({mobile=false}={}){
  const people=app.feedbackPeople||[]
  const back=mobile?btn('mobile','返回吐槽大会','ArrowLeft','btn','feedback'):btn('nav','返回吐槽大会','ArrowLeft','btn','feedback')
  const cancel=mobile?btn('mobile','取消','ArrowLeft','btn','feedback'):'<button type="button" class="btn" data-act="nav" data-id="feedback">取消</button>'
  return `<section class="fb-content fb-publish-page">${pageHead('发布反馈','填写完成后提交，默认使用匿名身份。你也可以在身份处改为实名。',back)}<form class="box fb-publish-form" data-form="feedbackPublish">${field('发布对象',select('audienceType',[['all','对全员说'],['boss','对老板说'],['person','对指定人说']],'all','data-feedback-audience'))}${field('指定人',select('targetUserId',[['','请选择指定人'],...people.map(x=>[x.id,x.name])],''),'target-person')}${field('分类',select('category',[['吐槽','吐槽'],['建议','建议'],['表扬','表扬'],['求助','求助']],'吐槽'))}${field('身份',select('authorMode',[['anonymous','匿名'],['real','实名']],'anonymous'))}${field('内容',area('content','请写下具体反馈，最多 1000 字','',1000))}<div class="actions">${cancel}<button type="submit" class="btn primary">发布反馈</button></div></form></section>`
}
submitters.feedbackPublish=async (b,form)=>{await api('feedback/create',{...b,authorMode:b.authorMode||'anonymous'});form.reset();fbReadView='unread';fbView='feed';toast('反馈已发布');if(app.phone){app.view='feedback';await actions.refresh()}else await actions.nav('feedback')}
submitters.feedbackInlineComment=async (b,form)=>{const content=String(b.content||'').trim();if(!content)return;await api('feedback/comment',{id:b.id,content,authorMode:b.authorMode||'real'});form.reset();toast('评论已发布');await actions.refresh()}
document.addEventListener('change',e=>{
  const audienceEl=e.target.closest('[data-feedback-audience]')
  if(!audienceEl)return
  const form=audienceEl.closest('[data-form]')||audienceEl.closest('.mobile')||document
  const target=form.querySelector('.target-person'),selectEl=target?.querySelector('[name=targetUserId]')
  if(target){target.hidden=audienceEl.value!=='person';if(selectEl)selectEl.required=audienceEl.value==='person'}
})
function rewardBlock(x){
  if(!x.reward)return ''
  const pending=x.reward.status==='待领取'
  const title=x.reward.amount?`🎁 老板已打赏 ¥${esc(x.reward.amount)}`:'🎁 老板已发放口令红包'
  return `<div class="fb-reward"><b>${title}</b><span>${pending?esc(x.reward.note||'可以凭口令领取'):'该口令红包已领取'}</span>${pending?btn('feedbackClaim','输入口令','KeyRound','btn primary',x.id):''}</div>`
}
actions.feedbackClaim=id=>formDialog('领取口令红包',notice('请输入老板公布的口令，领取后状态会同步到反馈详情。')+field('口令',input('password','请输入口令',20)),'确认领取',async b=>{await api('feedback/claimReward',{id,password:b.password});closeAll();await actions.refresh();toast('领取成功')})
actions.feedbackReward=id=>formDialog('发放口令红包',notice('员工可凭口令领取。备注：搜索口令红包，领取')+field('口令',input('password','至少 4 个字符',20)),'确认打赏',async b=>{await api('feedback/reward',{id,password:b.password,note:'搜索口令红包，领取'});closeAll();toast('已发放口令红包');await actions.refresh()})
actions.feedbackDetail=async id=>{
  const x=await api('feedback/detail',{id})
  const rewardAction=canManage()?btn('feedbackReward','发放打赏','Gift','btn',id):''
  const deleteAction=canDelete(x)?btn('feedbackDelete','删除发布','Trash2','btn danger',id):''
  const identity=app.home.user.role==='admin'?`<span class="fb-identity ${x.authorMode==='anonymous'?'anonymous':'real'}">${x.authorMode==='anonymous'?'匿名发布':'实名发布'}</span>`:''
  const comments=x.comments.map(c=>`<div class="fb-comment"><b>${esc(c.authorName)}</b>${app.home.user.role==='admin'?`<span class="fb-identity ${c.authorMode==='anonymous'?'anonymous':'real'}">${c.authorMode==='anonymous'?'匿名评论':'实名评论'}</span>`:''}<small>${esc(c.createdAt)}</small><p>${c.replyTo?'回复 · ':''}${esc(c.content)}</p><button type="button" class="link" data-reply-id="${esc(c.id)}">回复</button></div>`).join('')||empty('还没有评论')
  const detailStatus=canManage()?x.status:x.readStatus
  dialog(esc(x.category)+' · '+esc(x.authorName),`${rewardBlock(x)}<p class="fb-detail-content">${esc(x.content)}</p><small>${esc(audience(x.audienceType))}　·　${esc(x.createdAt)}　·　${esc(detailStatus)} ${identity}</small><hr><h3>评论</h3><div class="fb-comments">${comments}</div><form class="stack" data-feedback-form>${field('评论',area('content','写下你的看法，支持换行','',500))}${field('评论身份',select('authorMode',[['real','实名评论'],['anonymous','匿名评论']],'real'))}${canManage()?field('处理状态',select('status',[['待查看','待查看'],['已查看','已查看'],['处理中','处理中'],['已回复','已回复'],['已关闭','已关闭'],['隐藏','隐藏']],x.status))+field('处理说明',area('handlerNote','填写处理说明',x.handlerNote||'',500)):''}</form>`,deleteAction+rewardAction+btn('close','关闭'))
  const d=document.querySelector('dialog[open]'),f=d?.querySelector('[data-feedback-form]')
  if(f)for(const button of d.querySelectorAll('[data-reply-id]'))button.onclick=()=>{
    const next=button.dataset.replyId===f.dataset.reply?'':button.dataset.replyId
    for(const el of d.querySelectorAll('[data-reply-id]'))el.textContent=el.dataset.replyId===next?'取消回复':'回复'
    f.dataset.reply=next
    f.elements.content.placeholder=next?'回复此评论，支持换行':'写下你的看法，支持换行'
    f.elements.content.focus()
  }
  if(f)f.onsubmit=async e=>{e.preventDefault();const b=Object.fromEntries(new FormData(f));if(b.content){await api('feedback/comment',{id,content:b.content,authorMode:b.authorMode,replyTo:f.dataset.reply||''});f.elements.content.value=''}if(canManage()&&b.status&&(b.status!==x.status||b.handlerNote!==(x.handlerNote||'')))await api('feedback/update',{id,status:b.status,handlerNote:b.handlerNote});closeAll();await actions.refresh();toast('已保存')}
}
