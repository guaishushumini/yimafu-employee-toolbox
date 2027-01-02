'use strict'
const fs=require('node:fs')
const path=require('node:path')
const {createHash}=require('node:crypto')
const {execFileSync}=require('node:child_process')
const {pathToFileURL}=require('node:url')
const repo=path.resolve(__dirname,'../..')
const standalone=fs.existsSync(path.join(__dirname,'src/content.mjs'))
const title='小悟空网站组件-1.0.0'
const out=standalone?__dirname:path.join(repo,'交付/小悟空网站组件',title)
const bytes=p=>fs.readFileSync(p)
const read=p=>bytes(p).toString('utf8')
const target=f=>path.join(out,f)
const files=[]
function write(f,data){
  const dest=target(f)
  fs.mkdirSync(path.dirname(dest),{recursive:true})
  if(fs.existsSync(dest)&&fs.lstatSync(dest).isSymbolicLink())throw Error('拒绝写入符号链接 '+f)
  fs.writeFileSync(dest,data)
  files.push(f)
}
function take(f,p){
  if(standalone){fs.accessSync(target(f));files.push(f)}
  else write(f,bytes(p))
}
async function main(){
  for(const f of ['build.cjs','src/widget.js','src/widget.css','server/adapter.cjs','index.html','demo.css','demo.js','example.html','README.md','test/widget.test.cjs','test/browser.html','test/browser.js']){
    take(f,path.join(__dirname,f))
  }
  take('assets/Xiaowukong.png',path.join(repo,'web/assets/Xiaowukong.png'))
  take('src/content.mjs',path.join(repo,'web/xiaowukong-content.js'))
  if(!standalone){
    const common=read(path.join(repo,'server/common.cjs')).split('function find(')[0]
    const hr=read(path.join(repo,'modules/hr/matching.cjs'))
    const time=hr.slice(hr.indexOf('const pad='),hr.indexOf('function dateValue('))
    if(!time.includes('function stamp(')||time.length>600||common.length>1200)throw Error('请复核工具函数范围')
    write('server/support.cjs',common+time+"function allow(ok){ensure(ok,'无权访问此功能',403)}\nmodule.exports={allow,ensure,field,pick,uid:randomUUID,stamp}\n")
    const calls=read(path.join(repo,'modules/wukong/index.cjs')).replace('../../server/common.cjs','./support.cjs').replace('../hr/matching.cjs','./support.cjs')
    if(calls.includes('../'))throw Error('呼叫模块仍引用外部依赖')
    write('server/calls.cjs',calls)
  }else files.push('server/support.cjs','server/calls.cjs')
  const content=read(target('src/content.mjs')).replace(/^export \{.*\}\s*$/m,'')
  const lib=await import(pathToFileURL(target('src/content.mjs')).href)
  const keys=['resonance','care','love','boost','floating']
  write('assets/语录.json',JSON.stringify(Object.fromEntries(keys.map(k=>[k,lib[k]])),null,2)+'\n')
  const css=read(target('src/widget.css'))
  const code=read(target('src/widget.js')).replace('/*@LIB*/',()=>content).replace("/*@STYLE*/''",()=>JSON.stringify(css))
  if(!code.includes("/*@IMAGE*/''")||code.includes('/*@LIB*/')||code.includes('/*@STYLE*/'))throw Error('缺少构建标识')
  const data=JSON.stringify('data:image/png;base64,'+bytes(target('assets/Xiaowukong.png')).toString('base64'))
  write('xiaowukong.js',code.replace("/*@IMAGE*/''",()=>data))
  write('xiaowukong.light.js',code.replace("/*@IMAGE*/''",()=>"new URL('assets/Xiaowukong.png',document.currentScript.src).href"))
  // 演示专用。在浏览器内运行同一套呼叫逻辑，不提供任何网络接口。
  const calls=read(target('server/calls.cjs'))
  const mock=read(target('server/support.cjs')).replace("const {randomUUID} = require('node:crypto')","let seq=0;const uid=()=> 'sample-'+(++seq)").replace(/^module.exports=.*$/m,'')
  if(!calls.startsWith('const {allow,ensure,field,pick,uid}')||!calls.includes('const internal='))throw Error('请复核演示模块')
  write('demo-calls.js',"(function(){\n'use strict'\n"+mock+'\n'+calls.slice(calls.indexOf('const internal=')).replace('module.exports={handle}','window.demoWukongCalls=handle')+'\n})()\n')
  write('SHA256SUMS.txt',files.slice().sort().map(f=>createHash('sha256').update(bytes(target(f))).digest('hex')+'  '+f).join('\n')+'\n')
  if(process.argv.includes('--zip')){
    execFileSync(process.execPath,['--test','test/widget.test.cjs'],{cwd:out,stdio:'inherit'})
    const archive=path.join(path.dirname(out),title+'.zip')
    execFileSync('python3',['-c',`import sys, pathlib, zipfile
dest,*names=sys.argv[1:]
with zipfile.ZipFile(dest,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
    for name in names:
        p=pathlib.Path(name)
        if p.is_symlink() or not p.is_file(): raise ValueError(name)
        z.write(p, "小悟空网站组件-1.0.0/"+name)`,archive,...files],{cwd:out})
    console.log(archive)
  }
  console.log(out)
}
main().catch(err=>{console.error(err);process.exitCode=1})
