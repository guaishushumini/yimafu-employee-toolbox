const {ensure,allow,field,find,uid,pick}=require('./common.cjs')
const {day,stamp,dateValue}=require('../modules/hr/matching.cjs')
const shift=(d,days)=>new Date(Date.parse(d)+days*86400000).toISOString().slice(0,10)
const diff=(a,b)=>(Date.parse(a)-Date.parse(b))/86400000
const format=n=>Math.round(n)/100
const key=r=>JSON.stringify([r.date,r.team,r.member])
function number(v,positive=false){
  ensure(['number','string'].includes(typeof v)&&/^\d{1,9}(\.\d{1,2})?$/.test(String(v).trim())&&(!positive||Number(v)>0),positive?'目标须为正数，最多两位小数':'请填写非负数字，最多两位小数，空项请填 0')
  return Math.round(Number(v)*100)/100
}
function label(v,len){
  const s=field(v,len)
  ensure(!/^[=+@-]|[\t\r\n]/.test(s),'名称不能以运算符开头或含有制表符、换行符')
  return s
}
const sum=values=>format(values.reduce((s,v)=>s+Math.round(v*100),0))
function config(b,old){
  const name=label(b.name,28),start=dateValue(String(b.start)),end=dateValue(String(b.end))
  ensure(start&&end&&start<=end&&diff(end,start)<366,'请设置有效战役周期，最长 366 天')
  ensure(Array.isArray(b.metrics)&&b.metrics.length>0&&b.metrics.length<=8,'每场可设置 1 至 8 个指标')
  const metrics=b.metrics.map(m=>({name:label(m?.name,12),unit:label(m?.unit,5)}))
  ensure(new Set(metrics.map(m=>m.name)).size===metrics.length&&!metrics.some(m=>['日期','战队','成员'].includes(m.name)),'指标名称请勿重复或使用日期、战队、成员')
  ensure(Array.isArray(b.teams)&&b.teams.length>0&&b.teams.length<=100,'请设置 1 至 100 支战队')
  const teams=b.teams.map(t=>{
    ensure(Array.isArray(t?.targets)&&t.targets.length===metrics.length,'请完善所有战队目标')
    return {name:label(t.name,18),targets:t.targets.map(x=>number(x,true))}
  })
  ensure(new Set(teams.map(t=>t.name)).size===teams.length,'战队名称不能重复')
  if(old?.rows.length){
    ensure(JSON.stringify(metrics)===JSON.stringify(old.metrics),'已有战报的指标不能更名或重排')
    const names=new Set(teams.map(t=>t.name))
    ensure(old.rows.every(r=>names.has(r.team)&&r.date>=start&&r.date<=end),'调整后的战队或周期未覆盖已有战报')
  }
  return {name,start,end,metrics,teams,primary:pick(b.primary,metrics.map((m,i)=>i)),rank:pick(b.rank,['amount','rate']),published:b.published===true}
}
function sample(today){
  const names=['太原先锋队','西安飞虎队','郑州星火队','成都远征队','武汉雄鹰队','杭州追光队','南京锐进队','长沙闪电队']
  const players='林晓涵 陈明远 贺小林 沈知夏 周景川 徐涛 叶宁 顾雪 许静怡 韩文杰 张清 王嘉华 苏晨 林一鸣 许悦 吴昊 秦雅 叶舟 杜泽 夏阳 沈月 韩青 江楠 邓云 罗浩 张明 高晴 方琪 杨松 李旭 胡芳 郑晓'.split(' ')
  const teams=names.map((name,i)=>({name,targets:[[610,550,580,570,540,530,510,470][i],850,220000,180]}))
  const rows=[]
  const start=shift(today,-13)
  for(let d=0;d<14;d++){
    const date=shift(start,d)
    const volume=[5,7,6,9,8,5,7,8,11,7,10,9,12,10][d]
    for(let i=0;i<32;i++){
      const t=Math.floor(i/4),v=Math.round(volume*(1.37-.087*t)*[1.38,1.06,.87,.69][i%4]+(i*3+d*7)%5-2)
      const count=Math.max(1,v)
      rows.push({date,member:players[i],team:names[t],values:[count,count+(d+i)%6,count*(164+(i*7+d*13)%160),Math.floor(count/3)],id:'sim'+rows.length})
    }
  }
  return {id:'preview',name:'王牌军 · 动销冲刺战',sample:true,published:false,start,end:shift(today,4),metrics:[{name:'动销达标',unit:'台'},{name:'新增装机',unit:'台'},{name:'有效交易',unit:'笔'},{name:'新增商户',unit:'家'}],primary:0,rank:'amount',rows:rows.reverse(),teams,version:0}
}
function summarize(campaign,today){
  const {rows,...c}=campaign
  const zero=()=>c.metrics.map(()=>0)
  const totals=zero(),added=zero(),byTeam=new Map(),byMember=new Map(),daily=new Map()
  for(const t of c.teams)byTeam.set(t.name,{...t,values:zero(),added:zero()})
  for(const r of rows){
    const k=JSON.stringify([r.team,r.member])
    if(!byMember.has(k))byMember.set(k,{team:r.team,member:r.member,values:zero(),added:zero()})
    const m=byMember.get(k),t=byTeam.get(r.team)
    if(!daily.has(r.date))daily.set(r.date,zero())
    r.values.forEach((v,i)=>{
      const n=Math.round(v*100)
      totals[i]+=n;t.values[i]+=n;m.values[i]+=n
      daily.get(r.date)[i]+=n
      if(r.date===today){added[i]+=n;t.added[i]+=n;m.added[i]+=n}
    })
  }
  const convert=items=>Array.from(items,r=>({...r,values:r.values.map(format),added:r.added.map(format)}))
  const trend=[]
  for(let d=c.start;d<=c.end&&d<=today;d=shift(d,1))trend.push({date:d,values:(daily.get(d)||zero()).map(format),reported:daily.has(d)})
  return {...c,teams:convert(byTeam.values()),members:convert(byMember.values()),trend,latest:rows.slice(0,20).map(({date,team,member,values})=>({date,team,member,values})),totals:totals.map(format),added:added.map(format),targets:c.metrics.map((m,i)=>sum(c.teams.map(t=>t.targets[i]))),rowCount:rows.length}
}
// A company display link includes a bearer token. Release it only on an
// authorized click, never in the home payload, static assets or audit log.
function companyScreen(state,user){
  return !user.agencyId&&user.role!=='agent'&&user.role!=='merchant'&&!!state.battleScreen
}
function battles(state,user,op,b,log){
  const today=day(),root=user.role==='admin',manager=root||user.grants?.battle===2
  if(op==='setScreen'){
    allow(root)
    ensure(b.agree===true,'请确认大屏的使用范围')
    const url=typeof b.url==='string'?b.url.trim():''
    ensure(b.reset===true&&!url||!b.reset&&/^https:\/\/admin\.payymf\.com\/n5-screen\/#[-_a-zA-Z0-9]{43}$/.test(url),
      '请粘贴完整的易码付 N5 大屏链接，包含 # 后的访问码')
    if(url)state.battleScreen=url
    else delete state.battleScreen
    log(url?'更新公司战役大屏链接':'恢复自定义战役大屏')
    return {configured:!!url}
  }
  if(op==='screen'){
    allow(companyScreen(state,user))
    return {url:state.battleScreen}
  }
  const all=(state.battles||[]).filter(c=>root||(c.agencyId||'')===(user.agencyId||''))
  const agencies=root?(state.agencies||[]).filter(a=>!a.disabled&&a.grants.battle).map(({id,name})=>({id,name})):[]
  if(op==='view'){
    const visible=all.filter(c=>c.published||manager)
    const selected=visible.find(c=>c.id===b.id)||visible.find(c=>c.published&&c.start<=today&&c.end>=today)||visible.find(c=>c.published)||visible[0]||sample(today)
    const list=visible.map(({id,name,published,agencyId})=>({id,name:root&&agencyId?((state.agencies||[]).find(a=>a.id===agencyId)?.name||'代理商')+' · '+name:name,published}))
    return {manager,today,list,agencies,board:summarize(selected,today)}
  }
  allow(manager)
  const c=b.id?find(all,b.id):null
  if(op==='save'){
    if(c)ensure(c.version===b.version,'战役已更新，请刷新后重试',409)
    const def=config(b,c)
    const agencyId=c?(c.agencyId||''):root?(b.agencyId||''):(user.agencyId||'')
    if(!c&&agencyId&&root)ensure(agencies.some(a=>a.id===agencyId),'所选代理商未开通战役')
    ensure(!all.some(r=>r!==c&&(r.agencyId||'')===agencyId&&r.name===def.name),'战役名称已存在')
    const target=c||{id:uid(),agencyId,version:0,rows:[]}
    Object.assign(target,def,{version:target.version+1,updated:stamp()})
    if(!c){state.battles??=[];state.battles.unshift(target)}
    log((c?'调整战役 · ':'创建战役 · ')+target.name,target.id)
    return {id:target.id}
  }
  ensure(c,'请选择战役')
  ensure(c.version===b.version,'战役数据已更新，请刷新后重试',409)
  if(op==='records')return {rows:c.rows}
  if(op==='remove'){
    const row=find(c.rows,b.rowId)
    c.rows.splice(c.rows.indexOf(row),1)
    log('撤销战报 · '+c.name,row.id)
  }else if(op==='report'){
    ensure(Array.isArray(b.rows)&&b.rows.length>0&&b.rows.length<=5000,'单次限 1 至 5000 条战报')
    const teams=new Set(c.teams.map(t=>t.name)),existing=new Map(c.rows.map(r=>[key(r),r])),now=new Map()
    let updated=0
    for(const [i,r] of b.rows.entries()){
      try{
        ensure(r&&typeof r==='object','请检查战报格式')
        const date=dateValue(String(r.date).trim()),team=label(r.team,18),member=label(r.member,20)
        ensure(date&&date>=c.start&&date<=c.end&&date<=today,'日期须在战役期间内且不晚于今天')
        ensure(teams.has(team),'战队不在当前战役中')
        ensure(Array.isArray(r.values)&&r.values.length===c.metrics.length,'指标数量与战役不一致')
        const row={date,team,member,values:r.values.map(v=>number(v))}
        const k=key(row),previous=existing.get(k)
        ensure(!now.has(k),'同一成员在同一天和同一战队中重复出现')
        if(previous)updated++
        now.set(k,{...row,id:previous?.id||uid()})
      }catch(err){ensure(false,'第 '+(i+1)+' 条 · '+err.message)}
    }
    ensure(!updated||b.replace===true,'已有 '+updated+' 条同日同队成员战报，如需替换请勾选覆盖')
    ensure(c.rows.length+now.size-updated<=50000,'单场战役最多 5 万条，请拆分战役')
    c.rows=[...now.values(),...c.rows.filter(r=>!now.has(key(r)))]
    log('更新战报 · '+c.name+' · '+now.size+' 条',c.id)
  }else ensure(false,'未知操作',404)
  c.updated=stamp()
  c.version++
  return {id:c.id}
}
module.exports={battles,companyScreen}
