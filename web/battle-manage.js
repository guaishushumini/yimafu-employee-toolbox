import {$,actions,esc,btn,primary,link,dialog,closeAll,toast,table,empty,select,notice,formDialog,confirmAction,download,input,field,date,head,badge} from './ui.js'
import {parseCSV,parseXlsx} from './hr/sheet.js'

const box='board-modal'
const endAfter=start=>new Date(Date.parse(start)+13*86400000).toISOString().slice(0,10)
const overwrite=()=>'<label class="agree"><input type="checkbox" name="replace">允许替换已有的同日、同队、同成员战报</label>'
const valInput=(label,v='')=>input('value',label,12,String(v),'type="number" min="0" step="0.01" required')
const teamSelect=(c,team)=>select('team',c.teams.map(t=>t.name),team)
const fields=c=>['日期','战队','成员',...c.metrics.map(m=>m.name)]
function csv(name,rows){
 const cell=v=>'"'+String(v).replaceAll('"','""').replace(/^\s*[=+@-]/,"'$&")+'"'
 const content=rows.map(r=>r.map(cell).join(',')).join('\r\n')
 const url=URL.createObjectURL(new Blob(['\uFEFF'+content],{type:'text/csv;charset=utf-8'}))
 download(url,name+'.csv');setTimeout(()=>URL.revokeObjectURL(url),5000)
}
export function installManager({call,getPage,refresh}){
 const save=async(op,b,msg,reset=false)=>{
   const result=await call(op,b)
   closeAll()
   await refresh(result.id,reset)
   toast(msg)
 }
 actions.bmanage=()=>{
   const {board:c,info}=getPage()
   const desc=c.sample?notice('当前是示例大屏。新建战役后从零开始，示例业绩不会写入正式数据。'):
    `<div class="bman"><div class="row"><h2>${esc(c.name)}</h2>${badge(c.published?'已发布':'仅管理员可见')}</div>
    <small>${c.start} 至 ${c.end}　·　${c.teams.length} 支战队　·　${c.metrics.length} 个指标　·　${c.rowCount} 条战报</small>
    <div class="actions wrap">${primary('breport','录入战报')+btn('bimport','批量导入','Upload')+btn('brecords','战报明细','Files')+btn('bedit','设置目标与发布','Settings2')}</div></div>`
   dialog('战役管理',desc+notice('完成量按每天各成员上报的新增值相加，目标为各战队目标之和。同队同名人员请用不同的显示名。')+
    (info.list.length>1?head('切换战役')+info.list.map(v=>btn('bselect',esc(v.name)+(v.published?'':' · 未发布'),'','btn',v.id)).join(''):''),
    btn('close','返回大屏')+primary('bcreate','新建战役'),'board-modal')
 }
 actions.bselect=async id=>{closeAll();await refresh(id,true);actions.bmanage()}
 actions.bcreate=()=>editor(null)
 actions.bedit=()=>editor(getPage().board)
 function editor(c){
   const {today,board,agencies}=getPage().info
   const options=Array.from(new Map([['新增装机','台'],['动销达标','台'],['交易金额','元'],['新增商户','家'],['有效交易','笔'],...board.metrics.map(m=>[m.name,m.unit])]))
   const locked=!!c?.rowCount
   let metrics=c?c.metrics.map(x=>({...x})):[{name:'',unit:''}],teams=c?c.teams.map(x=>({name:x.name,targets:x.targets.slice()})):[{name:'',targets:['']}]
   let chosen=c?.primary||0
   const body=(!c&&agencies.length?field('战役归属',select('agencyId',[['','公司内部'],...agencies.map(x=>[x.id,x.name])])):'')+field('战役名称',input('name','例如 春季百店冲刺战',28,c?.name))+
    '<div class="two">'+field('开始日期',date('start',c?.start||today,''))+field('结束日期',date('end',c?.end||endAfter(today),''))+'</div>'+
    head('指标与计量单位',!locked?link('addMetric','自定义指标','','Plus'):'')+
    (locked?'':'<div class="bpresets"><small>快速添加</small>'+options.map(([name,unit],i)=>btn('bpreset',esc(name),'Plus','btn',i)).join('')+'</div>')+
    '<div id="metricFields"></div>'+
    (locked?notice('本场已有战报，指标与原战队名已固定。可新增战队、修改目标或调整默认指标。'):'<small>设置 1–8 个可累加指标，选中一个默认展示。录入每日新增值，不能直接累加占比或累计快照。</small>')+
    head('各战队目标',link('addTeam','添加战队','','Plus'))+'<div class="bd-targets"></div>'+
    field('战队榜默认排序',select('rank',[['amount','按累计完成量'],['rate','按目标完成率']],c?.rank||'amount'))+
    `<label class="agree"><input type="checkbox" name="published" ${c?.published?'checked':''}>发布到大屏，同一组织内有权限的账号可看战队和成员成绩。取消勾选后仅管理员可看。</label>`
   const d=formDialog(c?'编辑战役':'新建战役',body,c?'保存设置':'创建战役',b=>save('save',{...b,id:c?.id,version:c?.version,teams,metrics,primary:chosen,published:b.published==='on'},'战役已保存',true),'',box)
   const metricsEl=$('#metricFields',d),targetsEl=$('.bd-targets',d)
   function paint(){
     metricsEl.innerHTML=metrics.map((m,i)=>`<div class="bmetric-form">
      ${input('m'+i,'指标名称，如新增装机',12,m.name,`required data-type="name" data-i="${i}" ${locked?'readonly':''}`)}
      ${input('u'+i,'单位，如台',5,m.unit,`required data-type="unit" data-i="${i}" ${locked?'readonly':''}`)}
      <label><input type="radio" name="primary" value="${i}" ${chosen===i?'checked':''}>默认</label>
      ${!locked&&metrics.length>1?btn('dropMetric','','X','ico',i):''}</div>`).join('')
     targetsEl.innerHTML=table(['战队名称',...metrics.map((m,i)=>esc(m.name||'指标 '+(i+1))),''],teams.map((t,i)=>[
       input('t'+i,'如 华东一队',18,t.name,`required data-row="${i}" ${locked&&i<c.teams.length?'readonly':''}`),
       ...t.targets.map((x,j)=>input('target','目标值',12,x,`type="number" min="0.01" max="999999999.99" step="0.01" required data-row="${i}" data-col="${j}"`)),
       teams.length>1&&(!locked||i>=c.teams.length)?btn('dropTeam','','X','ico',i):''
     ]))
   }
   paint()
   d.oninput=e=>{
    const el=e.target,{type,i,row,col}=el.dataset
    if(el.name==='primary')chosen=Number(el.value)
    if(type){metrics[i][type]=el.value;if(type==='name')targetsEl.querySelectorAll('th')[1+Number(i)].textContent=el.value||'指标 '+(1+Number(i))}
    if(row!==undefined){if(col===undefined)teams[row].name=el.value;else teams[row].targets[col]=el.value}
   }
   actions.bpreset=i=>{
     const [name,unit]=options[i]
     if(metrics.some(m=>m.name.trim()===name))return toast('已添加该指标')
     const slot=metrics.findIndex(m=>!m.name.trim()&&!m.unit.trim())
     if(slot<0&&metrics.length>=8)return toast('最多可以设置 8 个指标')
     if(slot<0){metrics.push({name,unit});teams.forEach(t=>t.targets.push(''))}
     else metrics[slot]={name,unit}
     paint()
   }
   actions.addMetric=()=>{
     if(metrics.length>=8)return toast('最多可以设置 8 个指标')
     metrics.push({name:'',unit:''});teams.forEach(t=>t.targets.push(''));paint()
     metricsEl.querySelectorAll('[data-type=name]')[metrics.length-1].focus()
   }
   actions.dropMetric=i=>{
     if(chosen===+i)chosen=0;else if(chosen>+i)chosen--
     metrics.splice(+i,1);teams.forEach(t=>t.targets.splice(+i,1));paint()
   }
   actions.addTeam=()=>{
     if(teams.length>=100)return toast('最多可以设置 100 支战队')
     teams.push({name:'',targets:metrics.map(()=>'')});paint()
     targetsEl.querySelector('input[data-row="'+(teams.length-1)+'"]').focus()
   }
   actions.dropTeam=i=>{teams.splice(+i,1);paint()}
 }
 actions.breport=()=>{
   const {board:c,info}=getPage()
   if(c.start>info.today)return toast('战役尚未开始，开始后可录入战报')
   formDialog('录入每日战报',notice('填写当天的新增量。数据按日期、战队和成员显示名汇总。')+
    field('战报日期',date('date',c.end<info.today?c.end:info.today,info.today))+
    field('战队',teamSelect(c))+field('成员显示名',input('member','如 先锋 01 或姓名',20))+
    '<div class="two">'+c.metrics.map(m=>field(esc(m.name)+'（'+esc(m.unit)+'）',valInput('当天新增'))).join('')+'</div>'+overwrite(),'保存战报',(b,f)=>{
     const values=new FormData(f).getAll('value')
     return save('report',{id:c.id,version:c.version,replace:b.replace==='on',rows:[{date:b.date,team:b.team,member:b.member,values}]},'战报已更新')
    })
 }
 actions.bimport=()=>{
  const {board:c}=getPage()
  const d=formDialog('批量导入日报',notice('支持 .xlsx 或 .csv，读取第一张工作表，最多 5000 行。每一行对应某天某战队一位成员的新增量，未产生的指标填 0。')+
   link('btemplate','下载本场战役模板','','Download')+
   `<small>表头　${fields(c).map(esc).join('、')}</small><input type="file" name="file" accept=".xlsx,.csv" required><div id="bpreview"></div>`+overwrite(),'确认导入',async b=>{
     if(!rows)throw Error('请选择文件并等待预览')
     await save('report',{id:c.id,version:c.version,replace:b.replace==='on',rows},'已保存 '+rows.length+' 条战报')
   },'',box)
  let rows,job=0
  const viewer=$('#bpreview',d)
  $('[name=file]',d).onchange=async e=>{
   const token=++job,file=e.target.files[0]
   rows=null;viewer.textContent='读取中…'
   try{
     if(!file||file.size>5242880)throw Error('请选择小于 5 MB 的文件')
     const buf=await file.arrayBuffer()
     let raw=/\.xlsx$/i.test(file.name)?await parseXlsx(buf):parseCSV(buf)
     if(job!==token)return
     raw=raw.filter(r=>r?.some(v=>String(v??'').trim()))
     const header=raw.shift()?.map(v=>String(v).trim())||[]
     const cols=fields(c).map(x=>header.indexOf(x))
     if(cols.includes(-1)||new Set(header).size!==header.length)throw Error('表头不匹配，请使用本场战役模板')
     if(raw.length<1||raw.length>5000)throw Error('请填写 1 到 5000 行数据')
     const values=raw.map(r=>cols.map(j=>r[j]??''))
     rows=values.map(([date,team,member,...values])=>({date,team,member,values}))
     viewer.innerHTML=head('共 '+rows.length+' 条，预览前 3 条')+table(fields(c).map(esc),values.slice(0,3).map(row=>row.map(esc)))
   }catch(err){if(token===job)viewer.textContent=err.message}
  }
 }
 actions.btemplate=()=>{const c=getPage().board;csv(c.name+'日报模板',[fields(c)])}
 actions.brecords=async()=>{
  const {board:c}=getPage(),{rows}=await call('records',{id:c.id,version:c.version})
  const d=dialog('战报明细 · '+esc(c.name),rows.length?'<input placeholder="搜索战队、成员或日期" name="battleQuery"><div class="records-body"></div>':empty('暂无战报'),btn('close','关闭')+btn('bcsv','导出全部','Download'),box)
  let page=0
  const draw=()=>{
   const q=$('input',d).value.trim()
   const filtered=rows.filter(r=>[r.date,r.team,r.member].join(' ').includes(q))
   $('.records-body',d).innerHTML=table([...fields(c).map(esc),'操作'],filtered.slice(page*20,page*20+20).map(r=>[r.date,esc(r.team),esc(r.member),...r.values,link('bundoreport','撤销',r.id)]))+
    `<div class="row pager">${btn('brecpage','上一页','','btn',-1,page?'':'disabled')}<small>共 ${filtered.length} 条 · 第 ${page+1} 页</small>${btn('brecpage','下一页','','btn',1,(page+1)*20<filtered.length?'':'disabled')}</div>`
  }
  if(rows.length){draw();$('input',d).oninput=()=>{page=0;draw()}}
  actions.brecpage=v=>{page+=+v;draw()}
  actions.bcsv=()=>csv(c.name+'战报',[fields(c),...rows.map(r=>[r.date,r.team,r.member,...r.values])])
  actions.bundoreport=id=>{
    const r=rows.find(x=>x.id===id)
    confirmAction('撤销战报',esc(r.date+' · '+r.team+' · '+r.member)+' 的本条战报将从全部指标中移除。','确认撤销',()=>save('remove',{id:c.id,version:c.version,rowId:id},'已撤销'))
  }
 }
}
