function parseCSV(buf){
  let str;
  try{str=new TextDecoder('utf-8',{fatal:true}).decode(buf)}
  catch{str=new TextDecoder('gb18030',{fatal:true}).decode(buf)}
  str=str.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
  if(!str.endsWith('\n'))str+='\n';
  const sep=str.split('\n',1)[0].includes('\t')?'\t':',';
  let rows=[],row=[],value='',open=false;
  for(let i=0;i<str.length;i++){
    let c=str[i];
    if(open){
      if(c==='"'&&str[i+1]==='"'){value+='"';i++}
      else if(c==='"')open=false;
      else value+=c;
    }else if(c==='"'&&value==='')open=true;
    else if(c===sep||c==='\n'){
      row.push(value);value='';
      if(row.length>120)throw Error('列数过多，请使用模板');
      if(c==='\n'){rows.push(row);row=[];if(rows.length>10000)throw Error('文件行数过多，请拆分')}
    } else value+=c;
  }
  if(open)throw Error('CSV 引号没有闭合');
  return rows
}
// Read only spreadsheet XML. Macros, external links and cell formulas are never evaluated.
async function parseXlsx(buf){
  const u=new Uint8Array(buf),dv=new DataView(buf),u16=i=>dv.getUint16(i,true),u32=i=>dv.getUint32(i,true),td=new TextDecoder();
  let end=u.length-22;
  while(end>=0&&end>u.length-65558&&u32(end)!==0x06054b50)end--;
  if(end<0||u32(end)!==0x06054b50)throw Error('无法读取工作簿，请使用未加密的 .xlsx 文件');
  let files=new Map(),offset=u32(end+16);
  for(let i=0;i<u16(end+10);i++){
    if(i>1500||u32(offset)!==0x02014b50)throw Error('工作簿格式异常');
    let n=u16(offset+28),path=td.decode(u.slice(offset+46,offset+46+n));
    files.set(path,{method:u16(offset+10),size:u32(offset+20),len:u32(offset+24),at:u32(offset+42)});
    offset+=46+n+u16(offset+30)+u16(offset+32)
  }
  const max=12*1024*1024;
  async function xml(path){
    const f=files.get(path);
    if(!f||f.len>max||![0,8].includes(f.method))throw Error('表格缺失或过大，请按模板另存为 .xlsx 或 CSV');
    let p=f.at+30+u16(f.at+26)+u16(f.at+28);
    let bytes=u.slice(p,p+f.size);
    if(f.method===8){
      if(typeof DecompressionStream==='undefined')throw Error('请换用新版 Chrome 或导入 CSV');
      let reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      let out=new Uint8Array(f.len),used=0;
      while(true){
        let {value,done}=await reader.read();if(done)break;
        if(used+value.length>out.length){await reader.cancel();throw Error('文件解压异常')}
        out.set(value,used);used+=value.length
      }
      bytes=out
    }
    const txt=td.decode(bytes);
    if(/<!DOCTYPE|<!ENTITY/i.test(txt))throw Error('不支持该 XML 格式');
    let doc=new DOMParser().parseFromString(txt,'application/xml');
    if(doc.querySelector('parsererror'))throw Error('工作表格式有误');
    return doc
  }
  const book=await xml('xl/workbook.xml'),rels=await xml('xl/_rels/workbook.xml.rels');
  const rid=book.querySelector('sheet')?.getAttribute('r:id');
  const target=[...rels.querySelectorAll('Relationship')].find(x=>x.getAttribute('Id')===rid)?.getAttribute('Target')||'worksheets/sheet1.xml';
  const sheet=await xml(target.startsWith('/')?target.slice(1):'xl/'+target);
  const rich=node=>[...node.querySelectorAll('t')].map(t=>t.textContent).join('');
  let ss=files.has('xl/sharedStrings.xml')?[...(await xml('xl/sharedStrings.xml')).querySelectorAll('si')].map(rich):[];
  let rows=[];
  for(let r of sheet.querySelectorAll('sheetData row')){
    const index=Number(r.getAttribute('r')||rows.length+1)-1,row=[];
    if(index>10000)throw Error('请清理工作表多余的空行并拆分文件');
    for(let c of r.querySelectorAll('c')){
      const letter=(c.getAttribute('r')||'').match(/^[A-Z]+/)?.[0];
      const pos=letter?[...letter].reduce((a,x)=>a*26+x.charCodeAt(0)-64,0)-1:row.length;
      if(pos>120)continue;
      if(c.querySelector('f'))throw Error('工作表含公式，请粘贴为值后重新导入');
      const type=c.getAttribute('t'),v=c.querySelector('v')?.textContent||'';
      row[pos]=type==='s'?ss[Number(v)]:type==='inlineStr'?rich(c):v;
      if((!type||type==='n')&&/^\d{16,}$/.test(v))throw Error(`第 ${index+1} 行含长数字，可能丢失精度，请从原始资料重新粘贴至文本格式的列`)
    }
    rows[index]=row
  }
  if(!rows[0])throw Error('请将列名放在第一行');
  return rows
}
export {parseXlsx, parseCSV}
