const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib')
const {execFileSync}=require('node:child_process')
const root=path.resolve(__dirname,'..'),out=path.join(root,'web/assets/downloads'),src=path.join(root,'desktop/clients')
fs.mkdirSync(out,{recursive:true})
const version='1.0.0'
for(const [name,folder] of [['易码付工作台-Mac',path.join(src,'mac')],['易码付工作台-Windows',path.join(src,'win')],['易码付工作台-Android',path.join(src,'android')]]){
  const stage=path.join(root,'desktop/release',name+'-'+version)
  fs.rmSync(stage,{recursive:true,force:true});fs.mkdirSync(stage,{recursive:true})
  fs.cpSync(folder,stage,{recursive:true})
  const archive=path.join(out,`${name}-${version}.zip`)
  fs.rmSync(archive,{force:true})
  execFileSync('/usr/bin/ditto',['-c','-k','--sequesterRsrc','--keepParent',stage,archive])
  fs.rmSync(stage,{recursive:true,force:true})
  console.log(archive)
}
