import {app,actions,$,pageHead,btn,icon,esc,notice,toast} from './ui.js'

const miniEntry='https://yg.payymf.com/?mini=1'
const clientVersion='1.3.1'
const clients=[
  {id:'mac',name:'macOS 版',desc:'独立工作台窗口，内置完整网页功能，不依赖 Edge 或 Chrome。',meta:'完整工作台客户端 · v'+clientVersion,file:'/assets/downloads/client-mac-1.3.1.zip',icon:'Laptop',tone:'blue',action:'下载 Mac 版'},
  {id:'windows',name:'Windows 版',desc:'纯 Windows 便携启动包，解压后双击 YimafuWorkbench.cmd。',meta:'Windows 工作台客户端 · v'+clientVersion,file:'/assets/downloads/client-windows-1.3.1.zip',icon:'Laptop',tone:'purple',action:'下载 Windows 版'},
  {id:'ios',name:'iPhone / iPad 版',desc:'用 Safari 打开工作台后添加到主屏幕，登录和网页端保持一致。',meta:'iOS 主屏幕版 · 无需安装包',icon:'Smartphone',tone:'rose',guide:true,action:'查看 iOS 使用方法'},
  {id:'android',name:'Android 版',desc:'手机或平板工作台入口，支持安装到桌面并使用全部功能。',meta:'工作台客户端 · v'+clientVersion,file:'/assets/downloads/client-android-1.3.1.zip',icon:'Smartphone',tone:'teal',action:'下载 Android 版'}
]
const clientCard=x=>`<article class="download-client-card ${x.tone}"><div class="download-client-icon">${icon(x.icon,29)}</div><div class="download-client-body"><span class="download-client-platform">${esc(x.meta)}</span><h2>${esc(x.name)}</h2><p>${esc(x.desc)}</p>${x.guide?btn('iosInstall',x.action,'Smartphone','btn primary download-client-link'): `<a class="btn primary download-client-link" href="${x.file}" download>${icon('Download',17)}${esc(x.action)}</a>`}</div></article>`
const miniCard=()=>`<article class="download-client-card download-mini-card teal"><div class="download-client-icon">${icon('Smartphone',29)}</div><div class="download-client-body"><span class="download-client-platform">WECHAT MINI PROGRAM</span><h2>微信小程序</h2><a class="download-qr-link" href="${esc(miniEntry)}" target="_blank" rel="noopener" aria-label="打开小程序登录入口"><div class="download-qr-wrap"><img src="/assets/wechat-mini-program-qr.png" alt="易码付百宝箱微信小程序码"></div></a><p>扫码打开易码付百宝箱小程序并登录。</p><a class="btn download-mini-open" href="${esc(miniEntry)}" target="_blank" rel="noopener">${icon('ExternalLink',16)}打开小程序登录</a><button class="btn download-mini-copy" data-act="downloadCopy" data-id="${esc(miniEntry)}">${icon('Copy',16)}复制入口地址</button></div></article>`

export function downloadCenterPage(){
  return `<div class="download-center-page">${pageHead('下载中心','把易码付工作台带到电脑和手机上。登录账号、权限和消息与网页端保持一致。',btn('nav','返回工作台','ArrowLeft','btn','work'))}
    <section class="download-hero"><div><span class="download-kicker">YIMAFU WORKBENCH · DOWNLOAD CENTER</span><h1>易码付工作台</h1><p>一个入口，管理员工百宝箱、吐槽大会、培训中心和后台业务。</p><div class="download-hero-actions"><a class="btn primary" href="/assets/downloads/client-mac-1.3.1.zip" download>${icon('Download',17)}下载桌面客户端</a><button class="btn light" data-act="downloadCopy" data-id="${esc(miniEntry)}">${icon('Copy',17)}复制小程序入口</button></div></div><div class="download-hero-orbit" aria-hidden="true"><span>工作台</span><i></i><i></i><i></i></div></section>
    <div class="download-layout"><section class="download-resource-section"><div class="download-section-head"><div><span>DESKTOP CLIENTS · WECHAT MINI PROGRAM</span><h2>客户端与小程序入口</h2></div><small>入口卡片统一对齐</small></div><div class="download-client-grid">${clients.map(clientCard).join('')}${miniCard()}</div><div class="download-note">${icon('ShieldCheck',18)}<span>客户端只负责打开工作台，账号登录和权限校验仍由正式后台完成。</span></div></section></div>
    <section class="download-help"><div class="download-help-icon">${icon('Info',23)}</div><div><b>安装提示</b><p>Mac 解压后双击应用包。Windows 解压后双击启动文件。Android 使用 Chrome 打开安装说明，选择“安装应用”或“添加到主屏幕”。</p></div></section>
  </div>`
}

export function mountDownloadQr(){}

actions.iosInstall=()=>dialog('iPhone / iPad 使用方法',`<ol class="steps"><li>用 iPhone 或 iPad 的 Safari 打开 <code>${esc(location.origin)}</code>。</li><li>点击底部或顶部的“分享”按钮。</li><li>选择“添加到主屏幕”，确认名称后点击“添加”。</li><li>从主屏幕打开“易码付工作台”，登录后即可使用。登录信息与网页端保持一致。</li></ol>${notice('iOS 主屏幕版直接使用正式网页和服务端，不需要下载 Windows、macOS 或 Android 压缩包。')}`,btn('close','知道了'))

actions.downloadCopy=async value=>{
  try{await navigator.clipboard.writeText(value);toast('入口地址已复制')}catch{toast('复制失败，请手动选择地址')}
}
