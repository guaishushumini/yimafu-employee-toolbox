import {report,onName,execSelection} from './report.js'
import {$,app,actions,submitters,hr,esc,icon,btn,link,primary,tile,badge,dialog,formDialog,confirmAction,closeAll,notice,kv,head,input,field,select,date,area,agree,toast,download,empty} from '../ui.js'
import {channels,person,summary,checkForm,filteredRecords} from './pages.js'
import {parseCSV,parseXlsx} from './sheet.js'
const get=(key,id)=>app.h[key].find(x=>x.id===id)
const latest=async(op,b,msg)=>{
  const result=await hr(op,b)
  closeAll()
  await actions.refresh()
  if(msg)toast(msg)
  return result
}
const open=(url,title)=>`<a class="btn" href="${esc(url)}" target="_blank" rel="noreferrer noopener">${title}${icon('ArrowUpRight',16)}</a>`
const choose=(s,f)=>{
  f.dataset.staff=s.id
  f.elements.name.value=s.name
  f.elements.name.readOnly=true
  const c=f.elements.card
  c.value='';c.readOnly=s.hasCard;c.required=!s.hasCard;c.placeholder=s.hasCard?s.masked:'请输入 18 位身份证号'
  f.elements.agree.checked=false;onName(f)
  $('.under button',f).dataset.act='resetStaff'
  $('.under button',f).innerHTML=icon('X',16)+'取消选择 · '+esc(s.no)
}
actions.resetStaff=(_,el)=>{
  const f=el.closest('form')
  f.outerHTML=checkForm()
}
actions.eye=(_,el)=>{
  const c=el.closest('form').elements.card
  c.type=c.type==='password'?'text':'password'
  el.innerHTML=icon(c.type==='password'?'EyeOff':'Eye',17)
}
actions.picker=(_,el)=>{
  const f=el.closest('form')
  const d=dialog('选择员工',`<label class="with">${icon('Search')}${input('term','搜索姓名、工号或部门',50,'','autofocus')}</label><div id="people"></div>`)
  const render=()=>{
    const q=$('input',d).value.toLowerCase()
    const s=app.h.staff.filter(x=>[x.name,x.no,x.dept].join(' ').toLowerCase().includes(q))
    $('#people',d).innerHTML=s.map(x=>`<button class="pick row" type="button" data-staff="${x.id}">${person(x)}<small>${esc(x.dept)} · ${x.masked}</small>${icon('ChevronRight',16)}</button>`).join('')||empty('未找到员工')
  }
  $('input',d).oninput=render;render()
  $('#people',d).onclick=e=>{const id=e.target.closest('button')?.dataset.staff;if(id){choose(get('staff',id),f);d.remove()}}
}
actions.newCheck=()=>dialog('发起员工核验',checkForm(),'','wide')
actions.choose=id=>{const d=actions.newCheck();choose(get('staff',id),$('form',d))}
submitters.check=async(b,f)=>{
  const submit=$('.search',f)
  const text=submit.innerHTML,wrapper=f.closest('dialog')
  f.dataset.request||=crypto.randomUUID()
  const payload={...b,report:true,requestId:f.dataset.request,staffId:f.dataset.staff,notice:b.notice==='on'}
  submit.textContent='查询中…'
  const lock=[...f.elements].filter(x=>!x.disabled)
  lock.forEach(x=>x.disabled=true)
  try{
    const r=await hr('check',payload)
    f.elements.card.value=''
    if(!f.isConnected||(wrapper&&!wrapper.open))return toast('报告已生成，请在核验记录中查看')
    closeAll();await actions.refresh();actions.record(r.id)
  }finally{lock.forEach(x=>x.disabled=false);submit.innerHTML=text}
}
function record(id,tab='report'){
  const r=get('records',id)
  const t=app.h.tasks.find(t=>t.recordId===id)
  const facts=r.hits.map(({row:x,kind})=>`<section class="item card">${head(esc(x.type),badge(kind,kind==='仅同名'?'orange':'blue'))}${kv({'来源':x.source,'核实日期':x.date,'案号或编号':x.ref,'摘要':x.note})}</section>`).join('')
  const opinions=r.review?kv({'处理进度':r.review.outcome,'核实结果':r.review.finding,'复核意见':r.review.note,'经办人':r.review.by+' · '+r.review.time}):r.followup?notice(esc(r.followup)):''
  const official=r.manual.map(m=>`<div class="item card">${head(esc(m.channel),badge(m.result))}${m.execAreas?.length?'<p>'+esc(m.execAreas.join('、'))+'</p>':''}${kv({'核实日期':m.date,'经办人':m.by,'案号或编号':m.ref,'核验依据':m.note})}${m.attached?link('file','下载脱敏附件',r.id+'|'+m.id,'Paperclip'):''}</div>`).join('')
  const evidenceChannels=[...channels.slice(0,4),['个人征信','中国人民银行征信中心','FileText','cyan','https://www.pbccrc.org.cn/']]
  const evidence=evidenceChannels.map(c=>{const m=r.manual.find(x=>x.channel===c[0]);const review=r.review?.outcome||((m?.result==='待复核')?'待人工复核':'未复核');return `<div class="evidence-row"><div><b>${esc(c[0])}</b><small>${m?.note?esc(m.note):m?.date?'已登记查询结果':'尚未上传材料'}</small></div><span>${badge(m?.result||'待上传')} ${badge(review,review==='已复核'?'teal':review==='待人工复核'?'orange':'gray')}</span><div class="actions">${m?.attached?link('file','查看材料',r.id+'|'+m.id,'Paperclip'):''}${m?link('official','编辑结果',evidenceChannels.indexOf(c)+'|'+r.id,'Pencil'):''}</div></div>`}).join('')
  const tabs=[['report','核验报告'],['all','本地比对'],['official','官网核实'],['task','征信自查']]
  const body=`<div class="row profile">${person(r)}${badge(r.state)}</div>${kv({'证件号':r.masked,'发起人':r.by+' · '+r.time})}<section class="box evidence-panel"><div class="row"><h3>逐项核验材料</h3><small>上传材料、查询结果和复核状态</small></div>${evidence}</section>
    <div class="tabs">${tabs.map(([k,v])=>btn('tab',v,'',k===tab?'active':'',r.id+'|'+k)).join('')}</div>
    ${r.invalid?notice('部分核验依据已移除，请重新核验。','orange'):''}
    ${tab==='report'?report(r):tab==='all'?`${opinions}${head('本地比对','<small>共比对 '+r.scope+' 条资料</small>')}${facts||notice(r.scope?'本地未匹配，不代表没有其他记录。':'核验时资料库为空，请登记官网核实结果。')}${facts?notice('仅同名或部分号码相符时，请核实身份与后续履行情况。','orange'):''}${official?head('官网登记')+official:''}`:
      tab==='official'?`${official}${head('官方渠道')}${channels.slice(0,4).map((c,i)=>`<div class="row entry">${tile(c[2],c[3])}<b>${c[0]}</b>${link('channel','官网',i+'|'+r.id,'ArrowUpRight')}${!r.invalid?link('official','登记结果',i+'|'+r.id):''}</div>`).join('')}`:
      t?`<div class="row entry"><b>${badge(t.state)}</b>${link('task','查看自查任务',t.id)}</div>`+(t.closed&&r.staffId?primary('startTask','重新发起','Plus',r.staffId+'|'+id):''):
      notice(r.staffId?'个人征信须另行取得书面授权，由员工本人办理。':'临时核验未关联工号，请从员工档案单独发起自查。')+
      (r.staffId?primary('startTask','发起自查','Plus',r.staffId+'|'+r.id):'')}`
  const footer=btn('removeRecord','删除','Trash2','link danger',id)+`<span class="spacer"></span>`+(r.state==='查询中'?btn('reloadReport','刷新进度','RefreshCw','btn',id):btn('print','打印 / 存为 PDF','Printer','btn',id))+
    (r.invalid?primary(r.staffId?'choose':'newCheck','重新核验','RefreshCw',r.staffId):r.hits.length||r.manual.length?primary('review','人工复核','ClipboardCheck',id):['all','report'].includes(tab)?primary('tab','去官网核实','ArrowRight',id+'|official'):'')
  return dialog('核验报告',body,footer,'drawer reportDrawer')
}
actions.record=id=>record(id)
actions.tab=(token,el)=>{const [id,tab]=token.split('|');el.closest('dialog').remove();record(id,tab)}
actions.reloadReport=async id=>{closeAll();await actions.refresh();if(get('records',id))record(id)}
actions.removeRecord=id=>confirmAction('删除核验记录','将一并删除该条核验下的登记结果、复核意见和附件。','确认删除',()=>latest('removeRecord',{id,version:get('records',id).version},'已删除核验记录'))
actions.review=id=>{
  const r=get('records',id),o=app.h.options
  const d=formDialog('人工复核',notice('核对身份、案件角色及后续状态。无法排除同名时，请保留待复核。')+
    field('处理进度',select('outcome',o.outcomes,r.review?.outcome))+
    field('核实结果',select('finding',[['','请选择核实结果'],...o.findings],r.review?.finding))+
    field('复核意见',area('note','说明依据及员工反馈，请勿填写完整证件号',r.review?.note||r.followup))+
    agree('已核实来源和身份，并考虑员工的说明及更正'),'保存意见',async b=>{
      await latest('review',{id,version:r.version,...b});record(id)
    })
  const change=()=>{
    const v=$('select',d).value
    $('[name=finding]',d).closest('label').hidden=v!=='已复核'
    $('[name=agree]',d).required=v!=='待复核'
    $('[name=agree]',d).closest('label').hidden=v==='待复核'
  }
  $('select',d).onchange=change;change()
}
actions.channel=token=>{
  const [i,id]=token.split('|'),c=channels[i]
  if(+i===4)return actions.guide()
  const s=id?get('records',id):get('staff',$('#subject')?.value)
  const name=s?.name||(!id&&$('form.check [name=name]')?.value.trim())
  dialog(c[1],tile(c[2],c[3],24)+'<p>'+c[5]+'</p>'+
    (name?`<div class="row entry"><b>${esc(name)}</b>${link('copy','复制姓名',name,'Copy')}</div>`:'')+
    notice('在官网完成登录或验证，核对后再登记。无法访问时请选择“暂无法查询”。')+
    `<div class="actions wrap">${open(c[4],'打开官网')}${name&&+i===2?open('https://rmfygg.court.gov.cn/web/rmfyportal/noticeinfo?content='+encodeURIComponent(name),'带入姓名查询公告'):''}</div>`,
    id&&!get('records',id).invalid?primary('official','登记结果','FilePlus2',token):'')
}
actions.copy=async s=>{await navigator.clipboard.writeText(s);toast('已复制')}
actions.pickRecord=i=>{
  const records=app.h.records.filter(x=>!x.invalid&&(!$('#subject')?.value||x.staffId===$('#subject').value))
  dialog('选择关联核验',records.map(r=>`<button class="pick row" data-act="official" data-id="${i}|${r.id}">${person(r)}<small>${r.time}</small>${icon('ChevronRight')}</button>`).join('')||empty('还没有对应记录'),primary('newCheck','发起核验'))
}
const fileData=file=>new Promise((resolve,reject)=>{
  const reader=new FileReader()
  reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('文件读取失败'));reader.readAsDataURL(file)
})
actions.official=token=>{
  const [i,id]=token.split('|'),r=get('records',id)
  formDialog('登记官网核实结果',kv({'员工':r.name+' '+r.masked,'渠道':channels[i][1]})+
    (+i===0?execSelection():'')+field('核实日期',date('date',app.h.today))+
    field('查询结果',select('result',[['','请选择实际查询结果'],...app.h.options.results],'','required'))+
    field('案号或编号（选填）',input('ref','请勿填写证件号',70,'',''))+
    field('核验依据',area('note','填写查询范围、角色、履行情况或无法查询的原因'))+
    field('脱敏附件（选填，限 2 MB）','<input type="file" name="file" accept=".pdf,.png,.jpg,.jpeg">')+
    agree('已取得授权并核对材料范围，新增登记后需重新复核'),'保存登记',async b=>{
      if(+i===0){
        b.execAreas=['被执行人','失信被执行人','限制消费'].filter((x,n)=>b['area'+n]==='on')
        if(!b.execAreas.length)throw Error('请勾选本次实际核实的项目')
      }
      if(b.file.size>2097152)throw Error('附件请控制在 2 MB 内')
      b.file=b.file.size?await fileData(b.file):null
      await latest('official',{id,version:r.version,channel:channels[i][0],...b})
      record(id,+i===0?'report':'official')
    })
}
actions.file=async token=>{
  const [id,item]=token.split('|')
  const {file}=await hr('attachment',{id,item})
  download(file,'脱敏附件.'+file.split('/')[1].split(';')[0])
}
export const steps=`<ol class="steps"><li>确认岗位用途、查阅范围、授权与保存期限。</li><li>在本人设备上通过官方渠道查询，登录和验证由本人完成。</li><li>只向经办人出示约定事项。无需上传完整报告、账户或验证码。</li><li>如需更正或撤回，请从本人任务反馈或联系人事。</li></ol>`
actions.guide=()=>dialog('员工征信自查指引',`<div class="row guide"><img src="/assets/guide.png" alt="征信中心官方查询渠道二维码"><div><b>扫码查看官方查询说明</b><p>中国人民银行征信中心</p></div></div>${steps}<div class="actions wrap">${open(channels[4][4],'征信中心官网')}${open('https://ipcrs.pbccrc.org.cn/','个人服务平台')}${btn('printGuide','打印指引','Printer')}</div>`)
actions.startTask=token=>{
  const [staffId,recordId,mode]=token.split('|'),o=app.h.options
  const id=staffId||$('#subject')?.value
  const options=app.h.staff.filter(s=>!recordId||s.id===id).map(s=>[s.id,s.name+' · '+s.no+' · '+s.dept])
  if(!options.length)return actions.newStaff()
  const full=mode==='full'
  formDialog(full?'全量核验并回传档案':'发起单项核验任务',notice(full?'系统会自动比对核验资料库中的全部可查项，并把初筛结果回传员工档案。员工仍需上传所选渠道材料。':'每次只建立一个渠道任务，任务会出现在该工号绑定的员工端。员工必须上传该渠道材料后才能提交。')+
    field('关联员工',select('staffId',[['','请选择员工'],...options],id,'required'))+
    field('核验渠道',select('channel',channels.map(x=>[x[0],x[0]]),'个人征信','required'))+
    field('岗位及具体目的',input('purpose','填写岗位、核验原因及约定时段',100))+
    field('授权范围',select('scope',[['','请选择约定事项'],...(full?[['全部可查项','全部可查项 · 自动回传档案']]:[]),...o.scopes],full?'全部可查项':'','required'))+
    field('书面授权编号',input('proof','内部凭据编号，勿填证件号'))+
    '<div class="two">'+field('授权起始日',date('start',app.h.today))+field('授权截止日',date('expiry','',''))+'</div>'+
    agree('已告知查阅人、期限和更正渠道，取得本人单独书面授权'),'建立任务',async b=>{
      const result=await latest('startTask',{...b,recordId});actions.task(result.id)
    })
}
actions.startFullTask=token=>actions.startTask((token||'')+'|full')
actions.task=id=>{
  const t=get('tasks',id)
  const channel=t.channel||'个人征信'
  dialog(channel+'任务',`<div class="row profile">${person(t)}${badge(t.state)}</div>`+kv({'核验渠道':channel,'核对目的':t.purpose,'授权范围':t.scope,'书面凭据':t.proof,'有效期':t.start+' 至 '+t.expiry,'经办人':t.by,'更新于':t.time,'本人反馈':t.feedback,'人事回复':t.reply,'办理渠道':t.method,'出具日期':t.date,'核实情况':t.result,'档案回传':t.autoArchive})+
    notice(t.autoCheck?'已自动完成资料库比对并回传员工档案。员工仍需上传本渠道材料后才能提交。':'每个核验渠道单独建立任务，员工必须上传本渠道材料后才能提交。请勿留存完整报告或无关的个人信息。'),
    btn('guide','自查指引','BookOpen')+(t.closed?btn('removeTask','清理记录','Trash2','link danger',id):primary('progress','更新进度','ClipboardCheck',id)))
}
actions.removeTask=id=>confirmAction('清理自查任务','将删除这条授权登记和办理记录。','确认清理',()=>latest('removeTask',{id},'已清理'))
actions.progress=id=>{
  const t=get('tasks',id),o=app.h.options
  const choices=t.state==='异议处理中'?['待补充材料','已取消']:[t.state==='已出示待复核'?'已复核':'已出示待复核','待补充材料','已取消']
  const d=formDialog('更新征信自查进度',field('进度',select('state',choices))+
    `<div class="stack" id="verified">${field('本人查询渠道',select('method',[['','请选择'],...o.methods],t.method))}${field('报告出具日期',date('date',t.date||'',app.h.today))}${field('约定事项核实情况',select('result',[['','请选择'],...(t.scope===o.scopes[0]?o.creditResults.slice(0,1):o.creditResults)],t.result))}${agree('本人已出示资料，已核对身份、日期和授权范围')}</div>`+
    field('回复员工',area('reply','需要补充、处理异议或取消时必填。请勿记录具体债务。','',180,false)),'保存进度',async b=>{
      await latest('updateTask',{id,version:t.version,...b});actions.task(id)
    })
  const change=()=>{
    const v=$('[name=state]',d).value,show=['已复核','已出示待复核'].includes(v)
    $('#verified',d).hidden=!show
    $('#verified',d).querySelectorAll('input,select').forEach(el=>el.required=show)
  }
  $('[name=state]',d).onchange=change;change()
}
actions.newStaff=()=>formDialog('新增员工','<div class="two">'+field('姓名',input('name','员工姓名',40))+field('工号',input('no','唯一工号',32))+field('部门',input('dept','部门',42))+field('岗位',input('job','岗位',42))+'</div>'+field('身份证号（选填）',input('card','仅在有必要且获授权时填写',18,'','type="password"'))+agree('已确认有权处理本次录入的人事资料'),'保存档案',b=>latest('staff',{rows:[b],agree:b.agree},'已新增档案'))
actions.newSource=()=>formDialog('录入核验资料',field('姓名',input('name','员工姓名',40))+field('证件号（选填）',input('card','未知位使用 * ，无法确认时留空',18,'','type="password"'))+
  '<div class="two">'+field('类型',select('type',app.h.options.kinds))+field('核实日期',date('date',app.h.today))+'</div>'+field('信息来源',input('source','注明核实平台'))+field('案号或编号',input('ref','与摘要至少填一项',70,'',''))+field('摘要',area('note','请勿填写完整证件或账号','',180,false))+agree('已确认资料来源与使用授权'),'保存资料',b=>latest('import',{rows:[['姓名','身份证号','信息类型','信息来源','核实日期','案号或编号','摘要'],[b.name,b.card,b.type,b.source,b.date,b.ref,b.note]],agree:b.agree},'已录入资料'))
actions.sourceDetail=id=>{
  const x=get('lib',id)
  dialog('资料详情',kv({'姓名':x.name,'证件号':x.masked,'类型':x.type,'来源':x.source,'核实日期':x.date,'案号或编号':x.ref,'摘要':x.note}),btn('removeSource','删除资料','Trash2','link danger',id))
}
actions.removeSource=id=>confirmAction('删除核验资料','关联的核验记录会变为“需重新核验”，原复核意见将失效。','确认删除',()=>latest('removeSource',{id},'已删除资料'))
actions.import=kind=>{
  const staff=kind==='staff',title=staff?'员工花名册':'核验资料'
  const d=formDialog('导入'+title,notice('仅导入首张工作表，支持 Excel 和 CSV，每次不超过 5000 行。'+(staff?'只读取姓名、工号、部门、岗位和可选证件号。':''))+
    `<a href="/assets/${kind}.xlsx" class="link" download="${title}模板.xlsx">${icon('Download',17)}下载${title}模板</a><input name="file" type="file" required accept=".xlsx,.csv"><div id="read"></div>`+
    agree('已确认资料来源和使用授权，文件不含无关个人信息'),'确认导入',async b=>{
      if(!rows)throw Error('请先选择有效文件并等待读取完成')
      const r=await latest(staff?'staff':'import',{rows,agree:b.agree})
      toast('成功导入 '+r.count+' 条'+(r.duplicate?'，跳过重复 '+r.duplicate+' 条':''))
    })
  let rows,job=0
  $('[name=file]',d).onchange=async e=>{
    const f=e.target.files[0],ticket=++job
    rows=null
    $('#read',d).textContent='读取中…'
    try{
      if(!f||f.size>5242880)throw Error('请选择 5 MB 以内的文件')
      const bytes=await f.arrayBuffer()
      let raw=/\.xlsx$/i.test(f.name)?await parseXlsx(bytes):parseCSV(bytes)
      if(ticket!==job)return
      raw=raw.filter(r=>r?.some(x=>String(x||'').trim()))
      if(raw.length<2)throw Error('表格中未找到资料')
      if(staff){
        const ix=['工号','姓名','部门','岗位','身份证号'].map(k=>raw[0].indexOf(k))
        if(ix.slice(0,4).includes(-1))throw Error('请按花名册模板填写表头')
        rows=raw.slice(1).map(r=>Object.fromEntries(['no','name','dept','job','card'].map((k,j)=>[k,r[ix[j]]||''])))
      }else rows=raw
      $('#read',d).textContent='已读取 '+(raw.length-1)+' 行，请核对来源后导入。'
    }catch(err){if(ticket===job)$('#read',d).textContent=err.message}
  }
}
actions.export=()=>confirmAction('导出核验摘要','仅导出筛选范围内的脱敏姓名、部门、时间和办理状态。请妥善保管文件。','导出 CSV',()=>{
  const rows=[['姓名','部门','核验时间','核验情况','状态'],...filteredRecords().map(r=>[r.name[0]+'*',r.dept,r.time,summary(r),r.state])]
  const csv=rows.map(row=>row.map(v=>'"'+v.replace(/^[\s]*[=+@-]/,"'$&").replaceAll('"','""')+'"').join(',')).join('\r\n')
  const url=URL.createObjectURL(new Blob(['\uFEFF'+csv],{type:'text/csv'}))
  download(url,'核验摘要.csv');setTimeout(()=>URL.revokeObjectURL(url),5000);closeAll()
})
actions.printGuide=()=>{
  const el=document.createElement('section')
  el.id='print'
  el.innerHTML='<h1>员工个人征信自查指引</h1>'+steps+'<p>中国人民银行征信中心 · www.pbccrc.org.cn</p><img src="/assets/guide.png" width="220" alt="">'
  document.body.append(el)
  window.print();el.remove()
}
