import {options,executionProgress} from './report.js'
import {app,esc,btn,link,primary,tile,avatar,badge,icon,table,filterbar,matches,paginate,head,pageHead,empty,agree,input} from '../ui.js'
export const nav=[
  ['risk','风险排查','ShieldCheck'],['records','核验记录','Files'],['review','复核中心','ClipboardCheck'],['insurance','员工保障','HeartHandshake'],
  ['credit','征信自查','FileCheck2'],['staff','员工档案','UsersRound'],['library','核验资料库','Database'],['sources','官方查询','Globe']
]
export const channels=[
  ['司法执行','中国执行信息公开网','Landmark','blue','https://zxgk.court.gov.cn/gkw/html/zhzxgk/index.html','核对被执行人、失信被执行人、限制消费及履行情况。'],
  ['裁判文书','中国裁判文书网','Scale','purple','https://wenshu.court.gov.cn/','核对当事人身份、诉讼角色和裁判生效情况。'],
  ['法院公告','人民法院公告网','Megaphone','orange','https://rmfygg.court.gov.cn/','核实公告当事人。同名公告无法单独证明身份。'],
  ['公共信用','信用中国','ShieldCheck','teal','https://www.creditchina.gov.cn/','查询公开信用信息、行政处罚及信用修复情况。'],
  ['个人征信','中国人民银行征信中心','FileText','cyan','https://www.pbccrc.org.cn/','由员工本人在官方渠道办理，仅核对单独授权的事项。']
]
export const pending=r=>['待复核','需重新核验'].includes(r.state)
export const checkForm=()=>`<form data-form="check" id="check" class="check" autocomplete="off">
  <div class="actions checkfields">
    <label class="with">${icon('UserRound',19)}${input('name','请输入员工姓名',40,'','required aria-label="员工姓名"')}</label>
    <div class="with">${icon('IdCard',20)}${input('card','请输入 18 位身份证号',25,'','type="password" required aria-label="身份证号" autocomplete="new-password"')}${btn('eye','','EyeOff','ico')}</div>
    <button class="btn primary search">${icon('Search',19)}生成报告</button>
  </div>
  <div class="actions under">${agree("已获得所选渠道的授权，确认与岗位相关")}<i class="line"></i>${link('picker','从员工档案选择','','UsersRound')}<button data-act="nameNotice" type="button" class="link" hidden>仅查公告</button></div>
  ${options()}
  <section class="hrQuick" hidden><div class="row wrap"><b>本人办理 · 征信自查</b><div class="actions">${link('quickCodes','员工配合单','','Printer')}</div></div>
    <div class="quickCodes"></div><small>仅限已登记的书面授权事项。二维码仅含官方指引，不代替书面授权。</small></section>
  <div class="error" role="alert"></div>
</form>`
export function person(r){
  return `<div class="person">${avatar(r.name)}<div><b>${esc(r.name)}</b>${r.no?'<small>'+esc(r.no)+'</small>':''}</div></div>`
}
export function summary(r){
  if(r.invalid)return '依据有变更'
  if(r.autoCheck)return '已自动回传档案'+(r.hits.length?' · '+r.hits.length+' 条线索':'')
  if(r.batch)return (r.hits.length?r.hits.length+' 条线索 · ':'')+'执行 '+executionProgress(r).count+'/3 项已登记'
  if(r.hits.length)return r.hits.length>1?r.hits.length+' 条本地线索':r.hits[0].kind
  return r.manual.length?'官网已登记':r.scope?'未匹配':'暂无资料'
}
const go=(title,page)=>link('nav',title+icon('ChevronRight',15),page)
const rowsTitle=['员工姓名','所属部门','核验情况','状态','核验时间','操作']
const recordCells=(r,full=true)=>[person(r),esc(r.dept),esc(summary(r)),badge(r.state),full?r.time:r.time.slice(5),link('record','查看',r.id)]
const portal=(c,i)=>`<button class="portal" data-act="channel" data-id="${i}">${tile(c[2],c[3],21)}<span><b>${c[0]}</b><small>${c[1]}</small></span>${icon('ArrowUpRight',17)}</button>`
export function metrics(){
  const {records,tasks}=app.h
  return `<div class="metrics">${[
    ['records','累计核验',records.length,'Files','blue'],
    ['review','待人工复核',records.filter(pending).length,'Clock3','orange'],
    ['credit','征信自查中',tasks.filter(t=>!t.closed).length,'FileSearch','purple'],
    ['records','已完成复核',records.filter(r=>r.review).length,'CircleCheck','teal','已完成']
  ].map(([id,title,v,ic,col,f])=>`<button class="metric box" data-act="nav" data-id="${id}" data-filter="${f||''}">${tile(ic,col,24)}<span><small>${title}</small><strong>${v}</strong></span>${icon('ChevronRight',17)}</button>`).join('')}</div>`
}
export function riskPage(){
  const {records}=app.h
  return `<section class="hero">
    <img class="art" src="/assets/shield.svg" alt="">
    <div class="copy"><h1>员工风险排查</h1>
    <p>免费模式 · 自动比对资料、查询公告，执行信息需在官网验证。</p>
    ${checkForm()}</div>
  </section>
  ${metrics()}
  <div class="split">
    <section class="box recent">${head('最近核验',go('查看全部','records'))}
      ${records.length?table(rowsTitle,records.slice(0,6).map(r=>recordCells(r,false))):empty('暂无核验记录','授权后可从上方发起核验')}
    </section>
    <section class="box portals">${head('官方查询入口',go('全部','sources'))}
      ${channels.map(portal).join('')}
    </section>
  </div>
  <div class="footnote">${icon('LockKeyhole',14)}${app.home.demo?'本机演示环境，员工及核验资料均为虚构。':''}仅供授权人员核实，同名和未匹配均不能作为用工结论。</div>`
}
export function pageList(){
  const {staff,records,tasks,lib,options}=app.h, p=app.page
  const list={
    records:['核验记录','查看本地比对结果、官网登记及复核意见。',btn('export','导出摘要','Download')+primary('newCheck','发起核验'),'姓名、工号或部门',['查询中','待复核','已完成','已复核','已排除同名','未匹配','待补充资料','需重新核验']],
    review:['复核中心','核对身份与依据，排除同名，跟进需要补充的资料。',btn('nav','全部核验记录','Files','btn','records'),'姓名或工号',['待复核','需重新核验']],
    credit:['征信自查','可建立单项自查任务，也可以全量核验并自动回传内部档案。',btn('guide','自查指引','BookOpen')+primary('startFullTask','全量核验并回传','ShieldCheck')+primary('startTask','发起自查'),'姓名、工号或部门',['待本人办理','本人已办理','已出示待复核','已复核','待补充材料','异议处理中','授权已到期','已撤回','已取消']],
    staff:['员工档案','按工号关联员工，选定档案后可直接发起核验。',btn('import','导入花名册','Upload','btn','staff')+primary('newStaff','新增员工'),'姓名、工号或部门',[...new Set(staff.map(s=>s.dept))],'全部部门'],
    library:['核验资料库','录入已获授权的资料，区分证件一致、部分匹配与仅同名。',btn('import','批量导入','Upload','btn','library')+primary('newSource','录入资料'),'姓名、来源或编号',options.kinds,'全部类型']
  }[p]
  return pageHead(...list.slice(0,3))+`<section class="box list"><div class="row head">${filterbar(...list.slice(3))}${btn('refresh','','RefreshCw','ico')}</div><div id="list">${listRows()}</div></section>`
}
export function filteredRecords(){
  return app.h.records.filter(r=>(app.page!=='review'||pending(r))&&matches(r.name,r.no,r.dept)&&(!app.filter||r.state===app.filter||(app.filter==='已完成'&&r.review)))
}
export function listRows(){
  const {staff,tasks,lib}=app.h
  const filter=(s)=>!app.filter||s===app.filter
  if(app.page==='staff')return paginate(staff.filter(r=>filter(r.dept)&&matches(r.name,r.no,r.dept)),['员工','部门','岗位','证件号','关联核验','操作'],s=>[person(s),esc(s.dept),esc(s.job),s.masked,app.h.records.filter(r=>r.staffId===s.id).length,(app.h.records.find(r=>r.staffId===s.id)?link('record','查看档案',app.h.records.find(r=>r.staffId===s.id).id):'')+link('choose','核验',s.id)+link('startTask','发起自查',s.id)])
  if(app.page==='library')return paginate(lib.filter(r=>filter(r.type)&&matches(r.name,r.source,r.ref)),['姓名','信息类型','来源','核实日期','证件号','操作'],r=>[esc(r.name),esc(r.type),esc(r.source),r.date,r.masked,link('sourceDetail','详情',r.id)])
  if(app.page==='credit')return paginate(tasks.filter(r=>filter(r.state)&&matches(r.name,r.no,r.dept)),['员工','核验渠道','核对范围','授权截止','进度','经办人','操作'],t=>[person(t),esc(t.channel||'个人征信'),esc(t.scope),t.expiry,badge(t.state),esc(t.by),link('task','查看任务',t.id)])
  return paginate(filteredRecords(),rowsTitle,r=>recordCells(r))
}
export function sources(){
  return pageHead('官方查询','打开官网后由经办人核实，再登记查询事实与依据。',primary('newCheck','发起核验'))+
    `<section class="box head row wrap"><div class="actions wrap">${icon('UserRound',18)}<select id="subject" aria-label="选择员工"><option value="">选择员工以带入姓名</option>${app.h.staff.map(s=>`<option value="${s.id}">${esc(s.name+' · '+s.no)}</option>`).join('')}</select></div><span class="muted">不向网站传递证件号或员工档案</span></section>
    <div class="grid">${channels.map((c,i)=>`<section class="box item">${tile(c[2],c[3])}<h2>${c[1]}</h2><p>${c[5]}</p><div class="actions">${btn('channel',i===4?'本人办理指引':'查询入口','ArrowUpRight','btn',i)}${i<4?link('pickRecord','登记结果',i):link('startTask','发起自查')}</div></section>`).join('')}</div>`
}
