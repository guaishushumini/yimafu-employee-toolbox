import {app,actions,$,pageHead,btn,icon,esc,notice,toast} from './ui.js'

const miniEntry='https://yg.payymf.com/?mini=1'
const clientVersion='1.0.0'
const clients=[
  {id:'mac',name:'macOS 版',desc:'双击即可打开易码付工作台，适配 MacBook、iMac 与 Apple 芯片设备。',meta:'轻量启动包 · v'+clientVersion,file:'/assets/downloads/client-mac-1.0.0.zip',icon:'Laptop',tone:'blue',action:'下载 Mac 版'},
  {id:'windows',name:'Windows 版',desc:'便携启动包，优先使用 Edge 应用窗口打开，也支持 Chrome。',meta:'便携启动包 · v'+clientVersion,file:'/assets/downloads/client-windows-1.0.0.zip',icon:'Laptop',tone:'purple',action:'下载 Windows 版'},
  {id:'android',name:'Android 版',desc:'安装到安卓手机或平板桌面，打开方式和独立应用一致。',meta:'网页应用安装包 · v'+clientVersion,file:'/assets/downloads/client-android-1.0.0.zip',icon:'Smartphone',tone:'teal',action:'下载 Android 版'}
]
const clientCard=x=>`<article class="download-client-card ${x.tone}"><div class="download-client-icon">${icon(x.icon,29)}</div><div class="download-client-body"><span class="download-client-platform">${esc(x.meta)}</span><h2>${esc(x.name)}</h2><p>${esc(x.desc)}</p><a class="btn primary download-client-link" href="${x.file}" download>${icon('Download',17)}${esc(x.action)}</a></div></article>`

export function downloadCenterPage(){
  return `<div class="download-center-page">${pageHead('下载中心','把易码付工作台带到电脑和手机上。登录账号、权限和消息与网页端保持一致。',btn('nav','返回工作台','ArrowLeft','btn','work'))}
    <section class="download-hero"><div><span class="download-kicker">YIMAFU WORKBENCH · DOWNLOAD CENTER</span><h1>易码付工作台</h1><p>一个入口，管理员工百宝箱、吐槽大会、培训中心和后台业务。</p><div class="download-hero-actions"><a class="btn primary" href="/assets/downloads/client-mac-1.0.0.zip" download>${icon('Download',17)}下载桌面客户端</a><button class="btn light" data-act="downloadCopy" data-id="${esc(miniEntry)}">${icon('Copy',17)}复制小程序入口</button></div></div><div class="download-hero-orbit" aria-hidden="true"><span>工作台</span><i></i><i></i><i></i></div></section>
    <div class="download-layout"><section><div class="download-section-head"><div><span>DESKTOP CLIENTS</span><h2>桌面客户端</h2></div><small>Mac 与 Windows 均支持独立窗口</small></div><div class="download-client-grid">${clients.map(clientCard).join('')}</div><div class="download-note">${icon('ShieldCheck',18)}<span>客户端只负责打开工作台，账号登录和权限校验仍由正式后台完成。</span></div></section>
    <aside class="download-mini-card"><div class="download-section-head"><div><span>WECHAT MINI PROGRAM</span><h2>微信小程序入口</h2></div></div><div class="download-qr-wrap"><canvas id="mini-download-qr" aria-label="微信小程序入口二维码"></canvas></div><b>用手机扫码打开体验入口</b><p>二维码当前指向易码付工作台的小程序体验入口。正式小程序码接入后，可在这里直接替换。</p><code>${esc(miniEntry)}</code><button class="btn" data-act="downloadCopy" data-id="${esc(miniEntry)}">${icon('Copy',16)}复制入口地址</button></aside></div>
    <section class="download-help"><div class="download-help-icon">${icon('Info',23)}</div><div><b>安装提示</b><p>Mac 解压后双击应用包。Windows 解压后双击启动文件。Android 使用 Chrome 打开安装说明，选择“安装应用”或“添加到主屏幕”。</p></div></section>
  </div>`
}

export async function mountDownloadQr(){
  const canvas=$('#mini-download-qr')
  if(!canvas)return
  try{
    if(!window.QRCode)await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='/assets/qrcode.js';script.onload=resolve;script.onerror=reject;document.head.append(script)})
    await window.QRCode.toCanvas(canvas,miniEntry,{width:224,margin:2})
  }catch{canvas.replaceWith(Object.assign(document.createElement('p'),{className:'download-qr-error',textContent:'二维码暂时无法加载，请复制入口地址'}))}
}

actions.downloadCopy=async value=>{
  try{await navigator.clipboard.writeText(value);toast('入口地址已复制')}catch{toast('复制失败，请手动选择地址')}
}
