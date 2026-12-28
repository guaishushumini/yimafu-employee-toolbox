const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib')
const {execFileSync}=require('node:child_process')
const root=path.resolve(__dirname,'..'),out=path.join(root,'web/assets/downloads'),src=path.join(root,'desktop/clients')
fs.mkdirSync(out,{recursive:true})
const version='1.1.0'
const macApp=path.join(src,'mac','易码付工作台.app')
const macExecutable=path.join(macApp,'Contents','MacOS','易码付工作台')
fs.mkdirSync(path.dirname(macExecutable),{recursive:true})
execFileSync('/usr/bin/swiftc',['-O','-framework','Cocoa','-framework','WebKit',path.join(root,'desktop/src/YimafuWorkbench.swift'),'-o',macExecutable],{stdio:'inherit'})
for(const [name,folder,file] of [['易码付工作台-Mac',path.join(src,'mac'),'client-mac'],['易码付工作台-Windows',path.join(src,'win'),'client-windows'],['易码付工作台-Android',path.join(src,'android'),'client-android']]){
  const stage=path.join(root,'desktop/release',name+'-'+version)
  fs.rmSync(stage,{recursive:true,force:true});fs.mkdirSync(stage,{recursive:true})
  fs.cpSync(folder,stage,{recursive:true})
  const archive=path.join(out,`${file}-${version}.zip`)
  fs.rmSync(archive,{force:true})
  execFileSync('/usr/bin/ditto',['-c','-k','--sequesterRsrc','--keepParent',stage,archive])
  fs.rmSync(stage,{recursive:true,force:true})
  console.log(archive)
}
