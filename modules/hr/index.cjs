const screen=require('./screening.cjs')
const {ensure,field,pick,find,allow,uid}=require('../../server/common.cjs')
const {day, stamp, dateValue, cleanName, cleanCard, goodName, maskCard, shortName, idError, matchRecords, recordFrom, prepareImport, kinds}=require('./matching.cjs')
const options={
  channels:['司法执行','裁判文书','法院公告','公共信用'],
  results:['待核实身份','已核对本人相关记录','本次检索未见相关记录','暂无法查询','已解除或已更正','已排除同名'],
  outcomes:['待复核','已复核','已排除同名'],
  findings:['已核实相关记录','已履行或解除','范围内未见记录','信息已更正'],
  scopes:['报告出具日期及本人身份','约定时段内的逾期记录','指定记录的异议或更正状态','其他约定事项'],
  methods:['征信中心官网','授权手机银行或网银','云闪付','线下网点或自助机'],
  creditResults:['仅核对报告身份和日期','约定范围内未见相关记录','约定范围内见相关记录'],
  kinds
}
const taskChannels=[...options.channels,'个人征信']
const taskChannel=t=>t.channel||'个人征信'
const status=r=>r.invalid?'需重新核验':screen.waiting(r.batch)?'查询中':r.review?.outcome||(r.batch?[r.batch.notice,r.batch.vendor].some(a=>['empty','list','data'].includes(a.status))||r.hits.length||r.manual.length?'待复核':'待补充资料':r.hits.length||r.manual.length?'待复核':r.scope?'未匹配':'待补充资料')
const taskState=t=>['已复核','已撤回','已取消'].includes(t.state)?t.state:t.expiry<day()?'授权已到期':t.state
const closed=t=>['已复核','已撤回','已取消','授权已到期'].includes(taskState(t))
const employeeTask=t=>({id:t.id,channel:taskChannel(t),scope:t.scope,purpose:t.purpose,start:t.start,expiry:t.expiry,state:taskState(t),time:t.time,by:t.by,version:t.version,feedback:t.feedback,reply:t.reply,recordId:t.recordId,autoCheck:!!t.autoCheck,autoArchive:t.autoArchive,attachments:(t.attachments||[]).map(({file,...x})=>({...x,attached:!!file})),closed:closed(t)})
const mine=(hr,user)=>hr.tasks.filter(t=>user.staffId && t.staffId===user.staffId).map(employeeTask)
const authorized=user=>['admin','hr'].includes(user.role)||user.role==='manager'&&user.grants?.hr===2
function dashboard(hr) {
  const lib=new Map(hr.lib.map(x=>[x.id,x]))
  const staff=hr.staff.map(({card,...s})=>({...s,masked:maskCard(card),hasCard:!!card}))
  const lookup=new Map(staff.map(s=>[s.id,s]))
  const subject=r=>({no:lookup.get(r.staffId)?.no||'',dept:lookup.get(r.staffId)?.dept||'临时核验'})
  const safe = ({card,...x})=>({...x,masked:maskCard(card)})
  return {today:day(),options,configured:false,mode:"free",staff,lib:hr.lib.map(safe),
    records:hr.records.map(r=>({...r,...subject(r),state:status(r),hits:r.hits.filter(h=>lib.has(h.key)).map(h=>({...h,row:safe(lib.get(h.key))})),manual:r.manual.map(({file,...m})=>({...m,attached:!!file}))})),
    tasks:hr.tasks.map(t=>({...t,...employeeTask(t),...subject(t),name:lookup.get(t.staffId)?.name||'已移除'}))}
}
function consent(b){ensure(b.agree===true,'请先确认授权和使用范围')}
function current(row,b){
  ensure(b.version===row.version,'内容已变更，请刷新后再操作',409)
  row.version++
}
function validDate(s,future=false){
  ensure(typeof s==='string' && !!s && dateValue(s)===s && (future||s<=day()),'请核对日期')
  return s
}
function getName(s) {
  const name=cleanName(s)
  ensure(goodName(name),'请填写完整姓名')
  return name
}
function getCard(value) {
  const card=cleanCard(value)
  ensure(!idError(card),idError(card))
  return card
}
function attach(value){
  if(!value) return null
  ensure(typeof value==='string' && value.length<=2800000,'附件限 2 MB')
  const [,type,content]=value.match(/^data:(application\/pdf|image\/png|image\/jpeg);base64,([A-Za-z0-9+/=]+)$/)||[]
  const head={'application/pdf':'255044462d','image/jpeg':'ffd8ff','image/png':'89504e470d0a1a0a'}
  ensure(type && Buffer.from(content,'base64').toString('hex',0,8).startsWith(head[type]),'请选择脱敏 PDF、PNG 或 JPG')
  return value
}
function handle(hr,user,op,b,log,ctx={}) {
  const by=user.name,time=stamp()
  if(op==='mine')return mine(hr,user)
  if(op==='respond'){
    const t=find(hr.tasks,b.id)
    allow(t.staffId && t.staffId===user.staffId)
    const challenge=b.state==='异议处理中'
    ensure(!closed(t)||(challenge&&t.state==='已复核'),'任务已结束，请联系人事')
    ensure(!challenge||t.state!=='异议处理中','异议已提交')
    current(t,b)
    if(b.state==='本人已办理') {
      ensure(['待本人办理','待补充材料'].includes(t.state),'任务状态已改变')
      ensure((t.attachments||[]).some(x=>x.channel===taskChannel(t)&&x.file),'请先上传'+taskChannel(t)+'材料')
      consent(b)
    }
    t.state=pick(b.state,['本人已办理','异议处理中','已撤回'])
    if(challenge)t.feedback=field(b.feedback,180)
    t.time=time
    log('员工反馈 · '+t.state,t.id)
    return employeeTask(t)
  }
  if(op==='taskAttachment'){
    const t=find(hr.tasks,b.id)
    allow(t.staffId===user.staffId||authorized(user))
    ensure(!closed(t),'任务已结束，无法上传材料')
    const channel=pick(b.channel,taskChannels)
    ensure(channel===taskChannel(t),'请上传当前任务对应的材料')
    const file=attach(b.file)
    const note=field(b.note,180,true)
    const item={id:uid(),channel,note,date:day(),time,by,file}
    t.attachments??=[]
    t.attachments.unshift(item)
    if(t.recordId){
      const r=find(hr.records,t.recordId)
      r.manual.unshift({id:item.id,channel,date:item.date,by,result:'待复核',note,file,time})
      r.review=null;r.version++
    }
    t.time=time
    log('上传核验材料 · '+channel,t.id)
    return employeeTask(t)
  }
  allow(authorized(user))
  if(op==='configure')return screen.configure(hr,user,b,log,ctx.demo)
  if(op==='dashboard')return dashboard(hr)
  if(op==='attachment'){
    const m=find(find(hr.records,b.id).manual,b.item)
    ensure(m.file,'未找到附件',404)
    log('查阅脱敏附件',b.id)
    return {file:m.file}
  }
  if(op==='staff'){
    consent(b)
    ensure(Array.isArray(b.rows)&&b.rows.length>0&&b.rows.length<=5000,'每次导入 1 至 5000 人')
    const nums=new Set(hr.staff.map(s=>s.no.toLowerCase())),cards=new Set(hr.staff.map(s=>s.card).filter(Boolean))
    const rows=b.rows.map((x,i)=>{
      try{
        const no=field(x.no,32),name=getName(x.name),card=x.card?getCard(x.card):''
        ensure(!nums.has(no.toLowerCase())&&!cards.has(card),'工号或证件号重复')
        nums.add(no.toLowerCase());if(card) cards.add(card)
        return {id:uid(),no,name,dept:field(x.dept,42),job:field(x.job,42),card}
      }catch(e){ensure(false,'第 '+(i+1)+' 条员工资料 · '+e.message)}
    })
    hr.staff.unshift(...rows)
    log('新增员工 '+rows.length+' 人')
    return {count:rows.length}
  }
  if(op==='import'){
    consent(b)
    ensure(Array.isArray(b.rows)&&b.rows.every(x=>Array.isArray(x)),'文件格式有误')
    let result
    try{result=prepareImport(b.rows,hr.lib)}catch(e){ensure(false,e.message)}
    const {valid,errors,duplicate}=result
    ensure(!errors.length,errors.slice(0,3).join('；'))
    ensure(valid.length,'未发现新资料，重复 '+duplicate+' 条')
    hr.lib.unshift(...valid.map(x=>({...x,id:uid()})))
    log('新增核验资料 '+valid.length+' 条')
    return {count:valid.length,duplicate}
  }
  if(op==='removeSource'){
    const row=find(hr.lib,b.id)
    for(const r of hr.records)if(r.hits.some(h=>h.key===row.id)){
      r.hits=r.hits.filter(h=>h.key!==row.id)
      r.invalid=true;r.review=null;r.version++
    }
    hr.lib.splice(hr.lib.indexOf(row),1)
    log('删除资料并标记关联核验',b.id)
    return {}
  }
  if(op==='check'){
    consent(b)
    const s=b.staffId?find(hr.staff,b.staffId):null
    const name=s?s.name:getName(b.name),card=getCard(s?.card||b.card)
    if(s&&b.name)ensure(getName(b.name)===name,'已选员工和姓名不符')
    if(s?.card&&b.card)ensure(cleanCard(b.card)===card,'已选员工和证件不符')
    const r={id:uid(),staffId:s?.id||'',name,masked:maskCard(card),time,scope:hr.lib.length,hits:matchRecords(hr.lib,name,card),manual:[],review:null,by,version:1}
    const batch=screen.prepare(hr,b,ctx.demo)
    if(batch){
      r.batch=batch
      if(screen.waiting(batch)){
        if(ctx.allowSearch)ctx.allowSearch()
        ctx.query={id:r.id}
      }
    }
    hr.records.unshift(r)
    log('发起核验 · '+shortName(name),r.id)
    return {id:r.id,state:status(r)}
  }
  if(op==='startTask') {
    consent(b)
    const s=find(hr.staff,b.staffId)
    if(b.recordId)ensure(find(hr.records,b.recordId).staffId===s.id,'请选择对应员工')
    const start=validDate(b.start),expiry=validDate(b.expiry,true)
    ensure(expiry>=day(),'授权已过期')
    const scope=pick(b.scope,[...options.scopes,'全部可查项'])
    const channel=pick(b.channel,taskChannels)
    ensure(!hr.tasks.some(t=>t.staffId===s.id&&!closed(t)&&taskChannel(t)===channel),'此员工已有进行中的'+channel+'任务')
    let recordId=b.recordId||''
    let autoArchive=''
    if(scope==='全部可查项'){
      const hits=matchRecords(hr.lib,s.name,s.card)
      const record={id:uid(),staffId:s.id,name:s.name,masked:maskCard(s.card),time,scope:hr.lib.length,hits,manual:[],review:null,by,version:1,autoCheck:true,autoArchive:'已回传员工档案',autoChannels:options.channels}
      hr.records.unshift(record)
      recordId=record.id
      autoArchive=record.autoArchive
      log('全量核验并回传员工档案',record.id)
    }
    const t={id:uid(),staffId:s.id,recordId,channel,scope,purpose:field(b.purpose),proof:field(b.proof,60),start,expiry,state:'待本人办理',time,by,version:1,autoCheck:scope==='全部可查项',autoArchive}
    hr.tasks.unshift(t)
    log('发起征信自查',t.id)
    return {id:t.id}
  }
  if(op==='updateTask'){
    const t=find(hr.tasks,b.id)
    current(t,b)
    ensure(!closed(t),'任务已关闭或授权已到期')
    const next=pick(b.state,['待补充材料','已出示待复核','已复核','已取消'])
    t.reply=field(b.reply,180,!['待补充材料','已取消'].includes(next)&&t.state!=='异议处理中')
    if(['已出示待复核','已复核'].includes(next)){
      ensure((t.attachments||[]).some(x=>x.channel===taskChannel(t)&&x.file),'请先确认员工已上传'+taskChannel(t)+'材料')
      consent(b)
      if(next==='已复核')ensure(t.state==='已出示待复核','请先核对本人出示的材料')
      ensure(t.state!=='异议处理中','请先回复异议并重新确认范围')
      t.method=pick(b.method,options.methods)
      t.date=validDate(b.date)
      t.result=pick(b.result,t.scope===options.scopes[0]?options.creditResults.slice(0,1):options.creditResults)
    }else {delete t.method;delete t.result;delete t.date}
    Object.assign(t,{by,time,state:next})
    log('征信自查 · '+next,t.id)
    return {id:t.id}
  }
  if(op==='removeTask'){
    const t=find(hr.tasks,b.id)
    ensure(closed(t),'请先结束任务')
    hr.tasks.splice(hr.tasks.indexOf(t),1)
    log('清理征信任务',b.id)
    return {}
  }
  const r=find(hr.records,b.id)
  ensure(!screen.waiting(r.batch),'请等待自动查询完成',409)
  current(r,b)
  if(op==='removeRecord'){
    ensure(!hr.tasks.some(t=>t.recordId===b.id&&!closed(t)),'请先结束关联征信任务')
    hr.records.splice(hr.records.indexOf(r),1)
    log('删除核验及附件',r.id)
    return {}
  }
  ensure(!r.invalid,'核验依据已变更，请重新核验')
  if(op==='official'){
    consent(b)
    const m={id:uid(),channel:pick(b.channel,options.channels),date:validDate(b.date),by,result:pick(b.result,options.results),note:field(b.note,180),ref:field(b.ref,70,true),file:attach(b.file),time}
    if(m.channel==='司法执行'&&(r.batch?.mode==='free'||b.execAreas!=null)){
      const selected=b.execAreas
      ensure(Array.isArray(selected)&&selected.length>=1&&selected.length<=3&&new Set(selected).size===selected.length,'请勾选此次实际核实的执行项目')
      m.execAreas=selected.map(k=>pick(k,['被执行人','失信被执行人','限制消费']))
    }
    r.manual.unshift(m)
    r.review=null
    log('登记官网结果 · '+m.channel,r.id)
  }else if(op==='review'){
    const outcome=pick(b.outcome,options.outcomes)
    if(outcome!=='待复核'&&!r.hits.length)ensure(r.manual.some(m=>!['暂无法查询','待核实身份'].includes(m.result)),'请先核实原始来源与身份')
    ensure(r.hits.length||r.manual.length,'请先登记核实依据')
    const note=field(b.note,180)
    if(outcome==='待复核'){r.review=null;r.followup=note}
    else{
      consent(b)
      const finding=outcome==='已复核'?pick(b.finding,options.findings):''
      if(finding==='范围内未见记录')ensure(r.manual.some(m=>m.result==='本次检索未见相关记录'),'请先登记成功的官网检索结果')
      if(finding==='已核实相关记录')ensure(r.manual.some(m=>m.result==='已核对本人相关记录')||r.hits.some(h=>h.kind==='姓名及证件一致'),'仅同名或号码不完整，请先核实身份并登记官网依据')
      r.review={outcome,finding,note,by,time}
      delete r.followup
    }
    log('人工复核 · '+outcome,r.id)
  }else ensure(false,'未知操作',404)
  return {id:r.id,state:status(r)}
}
module.exports={handle,authorized,mine,status,taskState,closed}
