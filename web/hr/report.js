import {$,app,actions,hr,esc,btn,link,primary,badge,dialog,formDialog,confirmAction,closeAll,notice,head,input,field,date,toast} from '../ui.js'

export function options(){
  return `<section class="hrScope"><div class="row"><b>本次查询范围</b>${badge('免费模式','teal')}</div>
    <div class="hrPicks">
      <div><strong>资料库比对</strong><small>${app.h.lib.length?'已导入 '+app.h.lib.length+' 条资料':'暂无授权资料'}</small></div>
      <label><strong><input type="checkbox" name="notice" ${app.demo?'disabled':'checked'}>法院公告</strong><small>${app.demo?'演示时不联网':'仅发姓名，查询首页'}</small></label>
      <div><strong>执行、失信、限消</strong><small>打开官网验证后逐项登记</small></div>
      <div><strong>裁判文书与信用</strong><small>按官网提示登录核实</small></div>
    </div></section>`
}
const execAreas=['被执行人','失信被执行人','限制消费']
export function executionProgress(r){
 const rows=r.manual.filter(m=>m.channel==='司法执行').slice().sort((a,b)=>b.date.localeCompare(a.date))
 const areas=execAreas.map(label=>{
   const row=rows.find(m=>m.execAreas?.includes(label))
   const ok=!!row&&!['待核实身份','暂无法查询'].includes(row.result)
   return {label,ok,detail:row?row.result+' · '+row.date:'待补查'}
 })
 const count=areas.filter(a=>a.ok).length
 const status=count===3?'三项均已登记':'待补查 '+(3-count)+' 项'
 const lines=areas.map(a=>a.label+'　'+a.detail)
 if(rows.some(m=>!m.execAreas?.length))lines.push('有历史登记未注明核验项目，未计入三项进度。')
 return {areas,count,status,lines}
}

export function execSelection(){
  return '<section class="execSelect"><b>本次核实项目</b><div class="actions wrap">'+execAreas.map((label,i)=>`<label class="agree"><input type="checkbox" name="area${i}">${label}</label>`).join('')+'</div><small>仅勾选实际查询且结果相同的项目。结果不同时，请分开登记。</small></section>'
}
const types={zhixing:'被执行',shixin:'失信被执行',xiangao:'限制消费',zhongben:'终本案件',caipan:'民商事裁判',shenpan:'民商事审判流程',weifa:'行政违法'}
const num=r=>r.id.slice(-8).toUpperCase()
const reports=id=>app.h.records.find(r=>r.id===id)
const task=r=>app.h.tasks.find(t=>t.recordId===r.id)
const redact=x=>String(x??'').replace(/(?:[0-9０-９][\s-]*){8,}[xX]?/g,'〔已遮盖〕')
const foot='报告仅反映所列渠道和查询时点。同名、未查、未见记录均不能单独证明本人是否存在风险。请核实身份、案件角色、履行状态和员工说明。'
function auto(r,k){
  const a=r.batch?.[k],isNotice=k==='notice'
  if(!a)return ['未发起','原记录未包含自动查询。']
  if(a.status==='pending')return r.state==='查询中'?['查询中','请稍后刷新。']:['查询中断','未取得结果，系统不会自动重试。']
  if(a.status==='unconfigured')return ['未接通','本次未向服务商发送员工信息。']
  if(a.status==='off')return ['本次未选','未发起自动查询。']
  if(a.status==='error')return ['查询失败',isNotice?'未取得有效响应，请到官网核实。':`请核实权限、网络及扣费记录。${a.code?'服务商代码 '+a.code:''}不自动重试。`]
  if(a.status==='empty')return ['本次未见记录',isNotice?'法院公告网按姓名检索，未返回匹配公告。':'服务商返回查无记录（230603），仅限实际覆盖范围。']
  if(isNotice&&a.status==='list')return [a.same?'同名待核':'待查看原文',`首页 ${a.rows} 条公告，当事人栏有 ${a.same} 条完整同名。此数仅统计当事人栏，不代表正文中出现的次数。${a.more?'还有后续页面。':''}请核对原文与身份。`]
  if(!isNotice&&a.status==='data'&&a.groups?.length)return [a.groups.some(x=>x.count)?'有线索待核':'已返回',
    (a.partial?'详情不全，请核对服务商记录。':'')+'不同类别可能包含同一案件。',
    ...Object.entries(types).map(([k,label])=>{
      const g=a.groups.find(x=>x.kind===k)
      return label+' · '+(g?g.count+' 条'+(g.refs.length?'\n'+g.refs.join('\n'):''):'未返回该分类')
    })]
  return ['待核实','返回格式异常。']
}
export function report(r,printing=false){
  const t=task(r),b=r.batch,grant=b?.grant,id=r.id
  const n=[b?.notice,b?.vendor].filter(x=>['list','empty','data'].includes(x?.status)).length
  const card=(name,status,lines,links='')=>`<section class="reportBlock"><div class="row wrap"><b>${esc(name)}</b>${badge(status,/失败|中断|待核|同名/.test(status)?'orange':/已返回|登记|核实|查询中/.test(status)?'blue':'gray')}</div>
    ${lines.filter(Boolean).map(x=>`<p>${esc(redact(x))}</p>`).join('')}${printing||!links?'':`<div class="actions wrap">${links}</div>`}</section>`
  const manual=(i,name,short,hint)=>{
    const rows=r.manual.filter(m=>m.channel===short)
    const [state,...detail]=i===2?auto(r,'notice'):[i===0?'待安全验证':i===1?'待检索':'待官网核实',hint]
    return card(name,rows[0]?.result||state,[...(i===2||!rows.length?detail:[]),i===2&&b?.notice.at&&'自动返回 '+b.notice.at,
      ...rows.map(x=>[x.date,x.result,x.by,x.ref,x.note,x.attached?'已附脱敏材料':''].filter(Boolean).join(' · '))],
      link('channel',i===0?'去验证':i===2?'查看公告':'打开官网',i+'|'+id,'ArrowUpRight')+(!r.invalid?link('official','登记结果',i+'|'+id):''))
  }
  const [status,...details]=auto(r,'vendor')
  const ex=executionProgress(r)
  const execBody=ex.lines.concat(r.manual.filter(m=>m.channel==='司法执行').map(m=>[m.execAreas?.join('、'),m.date,m.result,m.by,m.ref,m.note,m.attached?'已附脱敏材料':''].filter(Boolean).join(' · ')))
  if(ex.count<3)execBody.push('公告检索不覆盖执行名单。请在中国执行信息公开网核对姓名、证件号并完成安全验证。')
  const direct='<a class="btn primary" href="https://zxgk.court.gov.cn/gkw/html/zhzxgk/index.html" target="_blank" rel="noopener noreferrer">去官网验证 ↗</a>'

  return `<div class="screenReport">
    <div class="reportTop"><div class="row wrap"><b>员工风险核验报告</b><small>${esc(num(r))}</small></div>
    <p>${b?.mode==='free'?'免费模式　·　':''}执行核验 ${ex.count}/3 项已登记　·　自动返回 ${n} 个渠道</p>
    <div class="row wrap"><small>发起时间　${esc(r.time)}</small>${printing||r.invalid?'':link('assist','员工配合单',id,'FileText')}</div></div>
    ${card('中国执行信息公开网',ex.status,execBody,direct+link('copy','复制姓名',r.name,'Copy')+(r.invalid?'':link('official','登记结果','0|'+id)))}
    ${card('核验资料库',r.invalid?'依据已变更':!r.scope?'未导入资料':r.hits.length?'有线索待核':'本次未匹配',
      ['比对 '+r.scope+' 条资料，现有 '+r.hits.length+' 条线索。',...r.hits.map(({row,kind})=>[kind,row.type,row.date,row.source,row.ref].filter(Boolean).join(' · '))],link('tab','查看匹配明细',id+'|all'))}
    ${manual(2,'人民法院公告网','法院公告')}
    ${grant||b?.vendor?.status==='data'||b?.vendor?.status==='empty'?card('历史企业司法查询',status,[...details,b?.vendor.at&&'自动返回 '+b.vendor.at,grant&&'用途 '+grant.purpose+' · 授权至 '+grant.expiry]):''}

    ${manual(1,'中国裁判文书网','裁判文书','在官网检索并按提示登录。')}
    ${manual(3,'信用中国','公共信用','自然人服务按官网开放范围办理。')}
    ${card('个人征信',t?.state||'未发起',[t?'仅记录办理进度，不列示报告内容。':'有岗位必要性并取得单独书面授权后，由本人认证。'],link('tab',t?'查看进度':'本人办理',id+'|task'))}
    ${card('人工复核',r.state,[r.invalid?'核验依据已变更，请重新核验。':r.review?[r.review.finding,r.review.note,r.review.by,r.review.time].filter(Boolean).join(' · '):r.followup||'请核对原始来源，补充人工复核意见。'])}
    <p class="hrFoot">${foot}</p></div>`
}
function choices(t){
  const items=[
    ['cases','人民法院在线服务','zxfw.court.gov.cn','按官网指引登录本人案件服务，核对约定事项。'],
    ['publiccredit','信用中国','www.creditchina.gov.cn','通过官网开放的自然人服务办理约定事项。']
  ]
  if(t&&['待本人办理','待补充材料'].includes(t.state)&&!t.closed&&t.start<=app.h.today&&t.expiry>=app.h.today)items.push(['guide','征信中心 · 个人自查','www.pbccrc.org.cn','授权至 '+t.expiry+'，仅向经办人出示约定事项。'])
  return items
}
const tip='请核对官网域名，使用本人设备完成认证。请勿交出验证码、登录密码、人脸照片或整份个人征信报告。手机无法办理时请在电脑端访问官网。'
const qr=([file,name,host,note],pick=false)=>`<label class="hrQr">${pick?`<input type="checkbox" name="${file}">`:''}${pick?'<span class="pickCode"></span>':`<img src="/assets/${file}.png" alt="${name}二维码">`}<span><b>${name}</b><small>${host}</small><span>${esc(note)}</span></span></label>`
async function print(title,html){
  const section=document.createElement('section')
  section.id='print'
  section.innerHTML=`<div class="hrHeading"><b>易码付 · 人事百宝箱</b><span>${esc(app.h.today)}</span></div><h1>${title}</h1>`+html
  document.body.append(section)
  try{await Promise.all([...section.querySelectorAll('img')].map(i=>i.decode()));window.print()}finally{section.remove()}
}
actions.print=async id=>{
  const r=reports(id)
  if(r.state==='查询中')throw Error('请等待自动查询完成。')
  await print('核验报告 · 内部资料',`<div class="hrIdentity">${esc(r.name)}　${esc(r.masked)}　${esc(r.by)}</div>`+report(r,true))
}
function assist(name,id,t){
  const items=choices(t)
  const sheet=formDialog('员工配合单',notice(`当前对象　${esc(name)}。仅在官网要求员工本人登录或认证时勾选对应事项，勾选后显示办理码。二维码只含官网地址，打印件不含姓名或证件号。`)+items.map(x=>qr(x,true)).join('')+
    `<small>${items.length===2?'有效征信任务须先关联员工并登记书面授权。':''}${tip}</small>`,'打印所选事项',async b=>{
      const selected=items.filter(([key])=>b[key]==='on')
      if(!selected.length)throw Error('请先选择办理事项')
      if(b.guide){
        const h=await hr('dashboard'),now=h.tasks.find(v=>v.id===t.id)
        if(!now||now.closed||now.expiry<h.today||now.version!==t.version)throw Error('任务已变更或授权失效，请刷新')
      }
      await print('员工配合单',(id?'<p>核验编号　'+esc(id)+'</p>':'')+selected.map(x=>qr(x)).join('')+`<p class="hrFoot">${tip}</p>`)
    })
  for(const box of sheet.querySelectorAll('.hrQr input')){
    box.onchange=()=>{
      const v=items.find(x=>x[0]===box.name)
      box.nextElementSibling.innerHTML=box.checked?`<img src="/assets/${v[0]}.png" alt="${v[1]}二维码">`:''
    }
  }
}
actions.assist=async id=>{
  const r=reports(id)
  const h=await hr('dashboard')
  if(!h.records.some(x=>x.id===id&&!x.invalid))throw Error('记录已变更，请刷新')
  app.h=h
  assist(r.name,num(r),task(r))
}
export function onName(f){
  const ready=/^[\p{L}][\p{L} .·'-]{0,38}[\p{L}]$/u.test(f.elements.name.value.trim())

  const key=f.dataset.staff
  const t=key&&app.h.staff.some(s=>s.id===key&&s.name===f.elements.name.value.trim())&&app.h.tasks.find(t=>t.staffId===key&&!t.closed)
  const list=ready?choices(t).filter(x=>x[0]==='guide'):[]
  $('.hrQuick',f).hidden=!list.length
  $('[data-act=nameNotice]',f).hidden=!ready
  $('.quickCodes',f).innerHTML=ready?list.map(([k,title,host])=>`<button type="button" data-act="zoomCode" data-id="${k}" title="点击放大"><img src="/assets/${k}.png" alt="${title}二维码"><span>${title}<small>${host}</small></span></button>`).join(''):''
}
document.addEventListener('input',e=>{
  const f=e.target.form
  if(!f?.matches('form.check'))return
  if(e.target.name==='name')onName(f)
  if(['name','card'].includes(e.target.name)){f.elements.agree.checked=false}
})
actions.quickCodes=async(_,el)=>{
  const f=el.closest('form'),s=f.dataset.staff
  const name=f.elements.name.value.trim()
  if(s){
    app.h=await hr('dashboard')
    if(!app.h.staff.some(x=>x.id===s&&x.name===name)||s!==f.dataset.staff)throw Error('员工信息已变更，请刷新')
  }
  assist(name,'',s&&app.h.tasks.find(t=>t.staffId===s&&!t.closed))
}
actions.nameNotice=(_,el)=>{
  const name=el.closest('form').elements.name.value.trim()
  if(!/^[\p{L}][\p{L} .·'-]{0,38}[\p{L}]$/u.test(name))throw Error('请填写完整姓名')
  dialog('按姓名查询法院公告',notice('仅向人民法院公告网发送姓名「'+esc(name)+'」。请核实授权，姓名检索不能确认身份，查询不会自动归档。')+
    `<a class="btn primary" target="_blank" rel="noreferrer noopener" href="https://rmfygg.court.gov.cn/web/rmfyportal/noticeinfo?content=${encodeURIComponent(name)}">确认并打开官网</a>`)
}

actions.zoomCode=async(k,el)=>{
  const f=el.closest('form'),id=f.dataset.staff
  if(k==='guide'){app.h=await hr('dashboard');onName(f)}
  const t=id&&app.h.tasks.find(x=>x.staffId===id&&!x.closed)
  const v=choices(t).find(x=>x[0]===k)
  if(!v)throw Error('请刷新并核实授权进度')
  dialog(v[1],`<div class="largeQr"><img src="/assets/${v[0]}.png" alt="官网二维码"><b>${v[2]}</b><p>${esc(v[3])}</p></div>`+notice(tip),btn('close','关闭'))
}
