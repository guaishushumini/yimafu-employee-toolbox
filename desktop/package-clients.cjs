const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {execFileSync}=require('node:child_process')
const root=path.resolve(__dirname,'..'),out=path.join(root,'web/assets/downloads'),src=path.join(root,'desktop/clients')
const desktopOut=process.env.YMF_DESKTOP_DOWNLOAD_DIR||path.join(os.homedir(),'Desktop')
fs.mkdirSync(out,{recursive:true})
fs.mkdirSync(desktopOut,{recursive:true})
const version='1.3.1'
const macApp=path.join(src,'mac','易码付工作台.app')
const macExecutable=path.join(macApp,'Contents','MacOS','易码付工作台')
const macResources=path.join(macApp,'Contents','Resources')
fs.mkdirSync(path.dirname(macExecutable),{recursive:true})
fs.mkdirSync(macResources,{recursive:true})
execFileSync('/usr/bin/swiftc',['-O','-framework','Cocoa','-framework','WebKit',path.join(root,'desktop/src/YimafuWorkbench.swift'),'-o',macExecutable],{stdio:'inherit'})
const iconSource=path.join(root,'web/assets/Xiaowukong.png')
const iconset=path.join(root,'desktop','Yimafu.iconset')
fs.rmSync(iconset,{recursive:true,force:true});fs.mkdirSync(iconset,{recursive:true})
for(const size of [16,32,128,256,512]){
  execFileSync('/usr/bin/sips',['-z',String(size),String(size),iconSource,'--out',path.join(iconset,`icon_${size}x${size}.png`)],{stdio:'ignore'})
  execFileSync('/usr/bin/sips',['-z',String(size*2),String(size*2),iconSource,'--out',path.join(iconset,`icon_${size}x${size}@2x.png`)],{stdio:'ignore'})
}
execFileSync('/usr/bin/iconutil',['-c','icns',iconset,'-o',path.join(macResources,'AppIcon.icns')],{stdio:'ignore'})
fs.rmSync(iconset,{recursive:true,force:true})
for(const [name,folder,file] of [['易码付工作台-Mac',path.join(src,'mac'),'client-mac'],['YimafuWorkbench-Windows',path.join(src,'win'),'client-windows'],['易码付工作台-Android',path.join(src,'android'),'client-android']]){
  const stage=path.join(root,'desktop/release',name+'-'+version)
  fs.rmSync(stage,{recursive:true,force:true});fs.mkdirSync(stage,{recursive:true})
  fs.cpSync(folder,stage,{recursive:true})
  const archive=path.join(out,`${file}-${version}.zip`)
  fs.rmSync(archive,{force:true})
  if(file==='client-windows'){
    const zipScript=`from pathlib import Path\nfrom zipfile import ZipFile, ZIP_DEFLATED\nstage=Path(${JSON.stringify(stage)})\nout=Path(${JSON.stringify(archive)})\nwith ZipFile(out,'w',ZIP_DEFLATED) as z:\n    for item in stage.rglob('*'):\n        if item.is_file(): z.write(item, arcname=Path(stage.name)/item.relative_to(stage))\n`
    execFileSync('python3',['-c',zipScript],{stdio:'ignore'})
  }else execFileSync('/usr/bin/ditto',['-c','-k','--sequesterRsrc','--keepParent',stage,archive])
  const desktopArchive=path.join(desktopOut,`${file}-${version}.zip`)
  fs.copyFileSync(archive,desktopArchive)
  fs.rmSync(stage,{recursive:true,force:true})
  console.log(`${archive}\n${desktopArchive}`)
}
