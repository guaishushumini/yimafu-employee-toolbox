import {app,actions,$,pageHead,btn,icon,esc,notice,toast,dialog} from './ui.js'

const miniEntry='https://yg.payymf.com/?mini=1'
const clientVersion='1.3.3'
const nativeVersion='1.0.0'
const clients=[
  {id:'macAppleSilicon',name:'Mac · Apple Silicon',desc:'适用于 M1、M2、M3、M4 等芯片，双击后打开原生工作台。',meta:'macOS 原生版 · v'+clientVersion,file:'/assets/downloads/client-mac-apple-silicon-1.3.3.zip',icon:'Laptop',tone:'blue',action:'下载 Apple Silicon 版'},
  {id:'macIntel',name:'Mac · Intel',desc:'适用于 Intel 芯片，双击后用 Safari 打开工作台和小悟空陪伴页。',meta:'macOS 兼容版 · v'+clientVersion,file:'/assets/downloads/client-mac-intel-1.3.3.zip',icon:'Laptop',tone:'purple',action:'下载 Intel 版'},
  {id:'ios',name:'iPhone / iPad 版',desc:'用 Safari 打开工作台后添加到主屏幕，登录和网页端保持一致。',meta:'iOS 主屏幕版 · 无需安装包',icon:'Smartphone',tone:'rose',guide:true,action:'查看 iOS 使用方法'},
  {id:'windows',name:'Windows 版',desc:'轻量安装包约 2MB。已有 WebView2 的电脑可直接安装，缺少运行时时会从微软官方服务补齐。',meta:'Windows 轻量安装包 EXE · v1.5.0',file:'/assets/downloads/yimafu-workbench-windows-online-1.5.0.exe',icon:'Laptop',tone:'purple',action:'下载 Windows 轻量安装包',extra:'/assets/downloads/yimafu-workbench-windows-1.5.0.exe',extraLabel:'完整版离线安装包'},
  {id:'android',name:'Android 版',desc:'真正的 Android 安装包，下载后按系统提示安装到手机。',meta:'Android APK · v'+nativeVersion,file:'/assets/downloads/yimafu-workbench-android-1.0.0.apk',icon:'Smartphone',tone:'teal',action:'下载 Android APK'}
]
function detectedPlatform(){
  const ua=navigator.userAgent||''
  if(/Android/i.test(ua))return 'android'
  if(/iPhone|iPad|iPod/i.test(ua)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1))return 'ios'
  if(/Windows/i.test(ua))return 'windows'
  if(/Macintosh|Mac OS X/i.test(ua))return 'mac'
  return ''
}
const recommended=detectedPlatform()
const orderedClients=recommended?clients.slice().sort((a,b)=>Number((a.id==='macAppleSilicon'||a.id==='macIntel')&&recommended==='mac'||a.id===recommended)-Number((b.id==='macAppleSilicon'||b.id==='macIntel')&&recommended==='mac'||b.id===recommended)):clients
const recommendation=recommended==='mac'?'检测到 macOS，请在“关于本机”确认芯片后选择对应 Mac 包。':recommended==='windows'?'检测到 Windows，推荐下载自带 WebView2 Runtime 的 EXE，安装后直接使用独立桌面窗口。':recommended==='android'?'检测到 Android，推荐下载 APK 后安装。':recommended==='ios'?'检测到 iPhone / iPad，推荐用 Safari 添加到主屏幕。':'请选择与你设备匹配的版本。'
const clientCard=x=>`<article class="download-client-card ${x.tone}"><div class="download-client-icon">${icon(x.icon,29)}</div><div class="download-client-body"><span class="download-client-platform">${esc(x.meta)}</span><h2>${esc(x.name)}</h2><p>${esc(x.desc)}</p>${x.guide?btn(x.guideAction||'iosInstall',x.action,'Smartphone','btn primary download-client-link'): `<a class="btn primary download-client-link" href="${x.file}" download>${icon('Download',17)}${esc(x.action)}</a>`}${x.extra?`<a class="download-client-extra" href="${x.extra}" download>${esc(x.extraLabel||'旧版 ZIP 备用')}</a>`:''}</div></article>`
const miniCard=()=>`<article class="download-client-card download-mini-card teal"><div class="download-client-icon">${icon('Smartphone',29)}</div><div class="download-client-body"><span class="download-client-platform">WECHAT MINI PROGRAM</span><h2>微信小程序</h2><a class="download-qr-link" href="${esc(miniEntry)}" target="_blank" rel="noopener" aria-label="打开小程序登录入口"><div class="download-qr-wrap"><img src="/assets/wechat-mini-program-qr.png" alt="易码付百宝箱微信小程序码"></div></a><p>扫码打开易码付百宝箱小程序并登录。</p><a class="btn download-mini-open" href="${esc(miniEntry)}" target="_blank" rel="noopener">${icon('ExternalLink',16)}打开小程序登录</a><button class="btn download-mini-copy" data-act="downloadCopy" data-id="${esc(miniEntry)}">${icon('Copy',16)}复制入口地址</button></div></article>`

export function downloadCenterPage(){
  return `<div class="download-center-page">${pageHead('下载中心','把易码付工作台带到电脑和手机上。登录账号、权限和消息与网页端保持一致。',btn('nav','返回工作台','ArrowLeft','btn','work'))}
    <section class="download-hero"><div><span class="download-kicker">YIMAFU WORKBENCH · DOWNLOAD CENTER</span><h1>易码付工作台</h1><p>一个入口，管理员工百宝箱、吐槽大会、培训中心和后台业务。</p><div class="download-hero-actions"><a class="btn primary" href="/assets/downloads/client-mac-apple-silicon-1.3.3.zip" download>${icon('Download',17)}下载 Mac Apple Silicon 版</a><a class="btn light" href="/assets/downloads/yimafu-workbench-windows-online-1.5.0.exe" download>${icon('Download',17)}下载 Windows 轻量安装包</a><a class="btn light" href="/assets/downloads/yimafu-workbench-android-1.0.0.apk" download>${icon('Download',17)}下载 Android APK</a><button class="btn light" data-act="downloadCopy" data-id="${esc(miniEntry)}">${icon('Copy',17)}复制小程序入口</button></div></div><div class="download-hero-orbit" aria-hidden="true"><span>工作台</span><i></i><i></i></div></section>
    <div class="download-layout"><section class="download-resource-section"><div class="download-section-head"><div><span>DESKTOP CLIENTS · WECHAT MINI PROGRAM</span><h2>客户端与小程序入口</h2></div><small>入口卡片统一对齐</small></div><div class="download-detected">${icon('Laptop',17)}<span>${recommendation}</span></div><div class="download-client-grid">${orderedClients.map(clientCard).join('')}${miniCard()}</div><div class="download-note">${icon('ShieldCheck',18)}<span>客户端只负责打开工作台，账号登录和权限校验仍由正式后台完成。</span></div></section></div>
    <section class="download-help"><div class="download-help-icon">${icon('Info',23)}</div><div><b>安装提示</b><p>Mac 请先在“关于本机”确认芯片类型，再下载对应版本。Windows 轻量安装包内置微软官方 WebView2 Bootstrapper，已有运行时可直接安装，缺少运行时时会联网补齐。需要完全离线安装时，请下载卡片中的完整版离线安装包。Android 下载 APK 后按系统提示安装。</p></div></section>
  </div>`
}

export function mountDownloadQr(){}

actions.iosInstall=()=>dialog('iPhone / iPad 使用方法',`<ol class="steps"><li>用 iPhone 或 iPad 的 Safari 打开 <code>${esc(location.origin)}</code>。</li><li>点击底部或顶部的“分享”按钮。</li><li>选择“添加到主屏幕”，确认名称后点击“添加”。</li><li>从主屏幕打开“易码付工作台”，登录后即可使用。登录信息与网页端保持一致。</li></ol>${notice('iOS 主屏幕版直接使用正式网页和服务端，不需要下载 Windows、macOS 或 Android 压缩包。')}`,btn('close','知道了'))
actions.androidInstall=()=>dialog('Android 使用方法',`<ol class="steps"><li>用 Android 手机或平板的 Chrome 打开 <code>${esc(location.origin)}</code>。</li><li>登录后打开浏览器菜单。</li><li>选择“安装应用”或“添加到主屏幕”。</li><li>从桌面图标打开“易码付工作台”，即可使用。</li></ol>${notice('Android 版使用网页应用安装方式，不需要下载 ZIP 文件。')}`,btn('close','知道了'))

actions.downloadCopy=async value=>{
  try{await navigator.clipboard.writeText(value);toast('入口地址已复制')}catch{toast('复制失败，请手动选择地址')}
}
