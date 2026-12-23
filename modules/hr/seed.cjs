const {day,stamp,maskCard,matchRecords}=require('./matching.cjs')
const shift=(days)=>day(new Date(Date.now()+days*86400000))
const iso=(minutes)=>stamp(new Date(Date.now()-minutes*60000))
function mockNumber(n) {
  const s='11999919940315'+String(n+100)
  return s+'10X98765432'[[7,9,10,5,8,4,2,1,6,3,7,9,10,5,8,4,2].reduce((v,w,i)=>v+w*Number(s[i]),0)%11]
}
module.exports=function seed(demo) {
  const hr={staff:[],lib:[],records:[],tasks:[]}
  if(!demo)return hr
  const names=['陈明远','林晓涵','周景川','许静怡','顾言舟','苏小雨','罗旭','唐知夏','李文轩','金晨曦','方泽','何星辰']
  const depts=['市场部','运营部','技术部','财务部','销售部','人事部']
  hr.staff=names.map((name,i)=>({id:'s'+i,no:'YM'+(1001+i),name,dept:depts[i%6],job:['客户经理','运营专员','研发工程师','出纳','销售顾问','人事专员'][i%6],card:mockNumber(i)}))
  for (const i of [0,2,3,5,7,9,11]){
    const type=['法院公告','裁判文书','司法执行','公共信用'][i%4]
    hr.lib.push({id:'l'+i,name:names[i],card:i%3===0?'':i%3===1?mockNumber(i):maskCard(mockNumber(i)),type,
      source:['人民法院公告网','中国裁判文书网','中国执行信息公开网','信用中国'][i%4],ref:'示例 '+(100+i),note:'虚构资料，仅用于演示比对流程。',date:shift(-5)})
  }
  hr.records=hr.staff.map((s,i)=>{
    const time=iso([9,38,107,183,410,702,1012,1600,2000,3100,3910,6200][i])
    const hits=matchRecords(hr.lib,s.name,s.card)
    const manual=[1,4,6,8,10].includes(i)?[{channel:'司法执行',date:time.slice(0,10),by:'林悦',result:'本次检索未见相关记录',note:'演示查询，未访问官网。',ref:'',time}]:[]
    const review=[1,2,4,7,8,9,10].includes(i)?{outcome:hits.length?'已排除同名':'已复核',finding:hits.length?'':'范围内未见记录',note:'示例意见，已比对身份及来源。',by:'林悦',time}:null
    return {id:'r'+i,staffId:s.id,name:s.name,masked:maskCard(s.card),time,scope:hr.lib.length,hits,manual,review,by:'林悦',version:1}
  })
  hr.tasks=[0,3,5,2].map((i,k)=>({id:'t'+i,staffId:'s'+i,recordId:'r'+i,scope:'报告出具日期及本人身份',purpose:'岗位资料核对（演示）',proof:'SQ-00'+i,start:shift(-1),expiry:shift(7+k),state:['待本人办理','本人已办理','待本人办理','已复核'][k],time:iso(25+k),by:'林悦',version:1}))
  return hr
}
