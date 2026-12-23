const kinds=['被执行人','失信被执行人','限制消费','司法执行','裁判文书','法院公告','公共信用','行政处罚','其他公开信息'];
const pad=n=>String(n).padStart(2,'0');
function day(d=new Date()){return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`}
function stamp(d=new Date()){return day(d)+' '+pad(d.getHours())+':'+pad(d.getMinutes())}
function dateValue(s){
  if(/^\d{5}$/.test(s)) s=new Date((Number(s)-25569)*86400000).toISOString().slice(0,10);
  let m=/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?(?:T00:00:00)?$/.exec(s);
  if(!m)return '';
  const v=m[1]+'-'+pad(m[2])+'-'+pad(m[3]),dt=new Date(v+'T00:00:00');
  return day(dt)===v && m[1]>='1900'?v:''
}
function uid(){return Array.from(crypto.getRandomValues(new Uint8Array(12)),b=>b.toString(16).padStart(2,'0')).join('')}
const cleanName=s=>String(s??'').normalize('NFKC').trim().replace(/\s+/g,' ').replace(/[•・]/g,'·');
const cleanCard=s=>String(s??'').normalize('NFKC').toUpperCase().replace(/\s+/g,'').replace(/^'/,'');
const goodName=s=>/^[\p{L}][\p{L} .·'-]{0,38}[\p{L}]$/u.test(s);
const maskCard=s=>s?s.slice(0,3)+'***********'+s.slice(-4):'未提供';
const shortName=s=>s.slice(0,1)+'*'+(s.length>2?s.slice(-1):'');
function idError(s){
  if(!/^\d{17}[\dX]$/.test(s))return '请输入 18 位居民身份证号，末位可为 X';
  if(!/^(1[1-5]|2[1-3]|3[1-7]|4[1-6]|5[0-4]|6[1-5]|71|8[12])/.test(s))return '身份证号的地址码有误，请核对';
  const birth=dateValue(s.slice(6,10)+'-'+s.slice(10,12)+'-'+s.slice(12,14));
  if(!birth||birth>day())return '身份证号的出生日期有误，请核对';
  const total=[7,9,10,5,8,4,2,1,6,3,7,9,10,5,8,4,2].reduce((a,w,i)=>a+w*Number(s[i]),0);
  return '10X98765432'[total%11]===s[17]?'':'身份证号校验位不正确，请核对原件'
}
function matchRecords(lib,name,card){
  const hits=[];
  for (let r of lib) {
    if(r.name!==name)continue;
    if(!r.card) hits.push({key:r.id,kind:'仅同名'});
    else if(r.card===card) hits.push({key:r.id,kind:'姓名及证件一致'});
    else if(r.card.includes('*')&&[...r.card].every((c,i)=>c==='*'||c===card[i]))hits.push({key:r.id,kind:'部分号码相符'});
  }
  return hits.sort((a,b)=>Number(b.kind==='姓名及证件一致')-Number(a.kind==='姓名及证件一致'))
}
const privateText=s=>/\d{15,}|\b\d{17}X\b/i.test(s.replace(/[\s-]/g,''));
const compact=s=>String(s??'').trim().replace(/\s+/g,' ');
function recordFrom(row){
  let [name,card,type,source,date,ref,note]=Array.from({length:7},(_,i)=>compact(row[i]));
  name=cleanName(name);card=cleanCard(card);date=dateValue(date);
  if(!goodName(name))throw Error('姓名格式有误');
  if(card){
    if(card.includes('*')){
      if(!/^[0-9*]{17}[0-9X*]$/.test(card))throw Error('脱敏号码应为 18 位，以 * 代表每一位未知数字。无法确认时请留空');
      if(/^\*+$/.test(card))card='';
    } else if(idError(card))throw Error('身份证号有误，请以文本格式保存并核对校验位');
  }
  if(!kinds.includes(type))throw Error('请选择模板中的公开信息类型');
  if(!source||source.length>60)throw Error('请输入信息来源，最多 60 字');
  if(!date||date>day())throw Error('核实日期无效或晚于今天');
  if(!ref&&!note)throw Error('案号或编号、摘要至少填写一项');
  if(ref.length>70||note.length>180)throw Error('编号最多 70 字，摘要最多 180 字');
  if([source,ref,note].some(privateText))throw Error('请移除来源、案号或摘要中的长号码');
  return {name,card,type,source,date,ref,note}
}
function fingerprint(r){return JSON.stringify([r.name,r.card,r.type,r.source,r.date,r.ref,r.note])}
function prepareImport(rows,lib){
  const groups=[['姓名','员工姓名'],['身份证号','身份证号码','证件号','公民身份号码'],['信息类型','类型'],['信息来源','来源'],['核实日期','查询日期','核验日期'],['案号或编号','案号','编号'],['摘要','备注','说明']];
  if(!rows.length)throw Error('文件中没有数据');
  let head=rows[0].map(compact);
  const cols=groups.map(g=>head.findIndex(h=>g.includes(h)));
  if(cols.some(x=>x<0))throw Error('表头缺少「'+groups.filter((_,i)=>cols[i]<0).map(g=>g[0]).join('、')+'」，请下载模板核对');
  const seen=new Set(lib.map(fingerprint)), valid=[],errors=[];
  let duplicate=0,total=0;
  rows.slice(1).forEach((row,i)=>{
    if(!row||!row.some(x=>compact(x)))return;
    if(++total>5000)throw Error('每次最多导入 5000 行，请拆分文件');
    try{
      const r=recordFrom(cols.map(c=>row[c]));
      const k=fingerprint(r);
      if(seen.has(k)){duplicate++;return}
      seen.add(k); valid.push(r)
    }catch(e){errors.push(`第 ${i+2} 行 · ${e.message}`)}
  });
  if(!total)throw Error('模板还没有填写资料，请先填写第一张表');
  if(lib.length+valid.length>20000)throw Error('本地库最多保留 2 万条记录，请清理后再试');
  return {valid,errors,duplicate,total}
}
module.exports = {kinds, day, stamp, dateValue, cleanName, cleanCard, goodName, maskCard, shortName, idError, matchRecords, privateText, compact, recordFrom, prepareImport};
