const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {execFileSync}=require('node:child_process')
const root=path.resolve(__dirname,'..'),out=path.join(root,'web/assets/downloads'),src=path.join(root,'desktop/clients')
const desktopOut=process.env.YMF_DESKTOP_DOWNLOAD_DIR||path.join(os.homedir(),'Desktop')
fs.mkdirSync(out,{recursive:true})
fs.mkdirSync(desktopOut,{recursive:true})
const version='1.3.4'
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
function zipStage(stage,archive){
  const zipScript=`from pathlib import Path\nfrom zipfile import ZipFile, ZIP_DEFLATED\nstage=Path(${JSON.stringify(stage)})\nout=Path(${JSON.stringify(archive)})\nwith ZipFile(out,'w',ZIP_DEFLATED) as z:\n    for item in stage.rglob('*'):\n        if item.is_file(): z.write(item, arcname=Path(stage.name)/item.relative_to(stage))\n`
  execFileSync('python3',['-c',zipScript],{stdio:'ignore'})
}
function writeReadme(file,text){fs.writeFileSync(file,text,{encoding:'utf8'})}
function publishArchive(name,file,prepare){
  const stage=path.join(root,'desktop/release',name+'-'+version)
  fs.rmSync(stage,{recursive:true,force:true});fs.mkdirSync(stage,{recursive:true})
  prepare(stage)
  const archive=path.join(out,`${file}-${version}.zip`)
  fs.rmSync(archive,{force:true})
  zipStage(stage,archive)
  const desktopArchive=path.join(desktopOut,`${file}-${version}.zip`)
  fs.copyFileSync(archive,desktopArchive)
  fs.rmSync(stage,{recursive:true,force:true})
  console.log(`${archive}\n${desktopArchive}`)
}
function prepareNativeMac(stage){
  const app=path.join(stage,'YimafuWorkbench.app')
  fs.cpSync(macApp,app,{recursive:true})
  const executable=path.join(app,'Contents','MacOS','易码付工作台')
  fs.renameSync(executable,path.join(app,'Contents','MacOS','YimafuWorkbench'))
  execFileSync('/usr/bin/plutil',['-replace','CFBundleExecutable','-string','YimafuWorkbench',path.join(app,'Contents','Info.plist')])
  execFileSync('/usr/bin/codesign',['--force','--deep','--sign','-','--timestamp=none',app],{stdio:'ignore'})
  writeReadme(path.join(stage,'README.txt'),'易码付工作台 · Apple Silicon 版\n\n适用于 M1、M2、M3、M4 等 Apple Silicon 芯片的 Mac。双击 YimafuWorkbench.app 启动完整工作台。首次打开若提示无法验证开发者，请在系统设置的隐私与安全性中选择仍要打开。\n')
}
function prepareIntelMac(stage){
  const script=path.join(stage,'.launch.scpt')
  writeReadme(script,`set targetUrl to "https://yg.payymf.com"\ndo shell script "/usr/bin/open -a Safari " & quoted form of targetUrl\ndo shell script "/usr/bin/open -a Safari " & quoted form of (targetUrl & "/companion.html")\n`)
  const app=path.join(stage,'YimafuWorkbench.app')
  execFileSync('/usr/bin/osacompile',['-o',app,script],{stdio:'ignore'})
  fs.rmSync(script,{force:true})
  fs.copyFileSync(path.join(macResources,'AppIcon.icns'),path.join(app,'Contents','Resources','applet.icns'))
  execFileSync('/usr/bin/plutil',['-replace','CFBundleDisplayName','-string','易码付工作台',path.join(app,'Contents','Info.plist')])
  execFileSync('/usr/bin/plutil',['-replace','CFBundleName','-string','易码付工作台',path.join(app,'Contents','Info.plist')])
  execFileSync('/usr/bin/plutil',['-replace','CFBundleIdentifier','-string','com.payymf.workbench.intel',path.join(app,'Contents','Info.plist')])
  execFileSync('/usr/bin/codesign',['--force','--deep','--sign','-',app],{stdio:'ignore'})
  writeReadme(path.join(stage,'README.txt'),'易码付工作台 · Intel Mac 版\n\n适用于 Intel 芯片的 Mac。双击 YimafuWorkbench.app，系统会用 Safari 打开工作台和小悟空陪伴页。首次打开若提示无法验证开发者，请在系统设置的隐私与安全性中选择仍要打开。\n')
}
publishArchive('YimafuWorkbench-Mac-AppleSilicon','client-mac-apple-silicon',prepareNativeMac)
publishArchive('YimafuWorkbench-Mac-Intel','client-mac-intel',prepareIntelMac)
publishArchive('YimafuWorkbench-Windows','client-windows',stage=>{
  fs.copyFileSync(path.join(src,'win','YimafuWorkbench.cmd'),path.join(stage,'YimafuWorkbench.cmd'))
  fs.copyFileSync(path.join(src,'win','YimafuWorkbench.ps1'),path.join(stage,'YimafuWorkbench.ps1'))
  writeReadme(path.join(stage,'README.txt'),'易码付工作台 · Windows 版\n\n解压后双击 YimafuWorkbench.cmd。系统会优先使用 Microsoft Edge，其次使用 Google Chrome，并打开工作台和小悟空陪伴窗口。\n')
})
publishArchive('YimafuWorkbench-Android','client-android',stage=>{
  fs.copyFileSync(path.join(src,'android','易码付工作台-Android.url'),path.join(stage,'YimafuWorkbench.url'))
  writeReadme(path.join(stage,'README.txt'),'易码付工作台 · Android 版\n\n用 Android 手机的 Chrome 打开 YimafuWorkbench.url，然后选择“安装应用”或“添加到主屏幕”。\n')
})
