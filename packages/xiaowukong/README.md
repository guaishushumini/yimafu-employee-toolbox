# 小悟空网站组件 1.0.0

拿到 ZIP 后先解压整个文件夹。双击 `index.html`，先用虚拟角色体验。打开「个性设置」改名字、配色或语录，再点「生成接入代码」。只想看最简单的接法，打开 `example.html`。

如果你拿到的是百宝箱仓库中的源码目录，先在仓库根目录运行 `node packages/xiaowukong/build.cjs --zip`，再打开生成的 `交付/小悟空网站组件`。

## 只接入陪伴和聊天

复制 `xiaowukong.js` 到网站根目录。在网页中加入这一行，路径可自行调整。

```html
<script defer src="/xiaowukong.js" data-auto></script>
```

脚本已经内嵌透明原图、样式和语录，支持本地打开，无需安装前端框架或连接原系统。使用经典 script 标签，勿加 type="module"。一个页面只加载一个版本。

| 选择 | 复制到网站的文件 | 适用情况 |
| --- | --- | --- |
| 单文件 | `xiaowukong.js` | 只复制一个文件。内容安全策略需允许图片来自 `data:` |
| 轻量 | `xiaowukong.light.js` 和同目录下的 `assets/Xiaowukong.png` | 脚本约 51 KB，原图约 1.7 MB 可独立缓存。按脚本 URL 寻找原图 |

轻量版用 `<script defer src="/assistant/xiaowukong.light.js" data-auto></script>`。使用 CSP 的网站可给脚本加网站产生的 nonce，组件会复制给内部 style。接入配置放到本站脚本中。不要把整个交付目录发布为静态资源，尤其不要公开数据库、服务端代码和演示程序。

## 业务接入

需要调用 API 时去掉 `data-auto`。等页面和脚本加载完成再创建实例。下面的 user、csrfToken、路由、服务路径由接入网站提供。此示例仅适用于已登录并具备员工权限的页面。

```js
// 与当前网站同源，使用网站自己的登录态。服务端直接返回下文所列的 JSON。
async function post(url, body, signal) {
  const r = await fetch(url, {
    method: 'POST', credentials: 'same-origin', signal,
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
    body: JSON.stringify(body)
  })
  if (!r.ok) throw Object.assign(new Error('接口请求失败'), { status: r.status })
  return r.json()
}
const assistant = XiaoWukong.mount({
  siteId: String(user.tenantId),
  userId: String(user.id),
  userName: user.name,
  request: (op, data, {signal}) => post('/assistant/calls/' + op, data, signal),
  getSummary: ({signal}) => post('/assistant/summary', {}, signal),
  onNavigate: key => location.assign({
    tasks: '/tasks', messages: '/inbox', feedback: '/feedback'
  }[key]),
  feedback: true,
  autoRead: false
})
// 退出登录、切换用户、切换组织或离开单页应用时执行 assistant.destroy()
```

- 只接工作提醒时，省去 `request`。可以由推送回调执行 `assistant.setSummary({tasks:2, messages:3})` 或 `assistant.notify('有新的待办')`，不必轮询。
- 汇总接口返回 `{tasks:2,messages:3}` 即可。也兼容 tasks 数组，计算未关闭事项。没有 messages 时合计 messageCount、notificationCount、announcementCount、trainingReportCount。首次获取建立基线，以后数量增加才提醒。
- 默认聊天使用本地话术和关键词，页面刷新即清空。若需模型回复，配置 `reply: async (text,{history,tone,signal}) => (await post('/assistant/chat',{text,history,tone},signal)).answer`。返回纯文本，history 最多 12 条，含本次输入。由网站自行处理授权、审计与数据保留，密钥只存服务端。
- 网页开着才能轮询。桌面通知仅在网站已获得浏览器许可、窗口失焦且显式设置 `desktopNotifications:true` 时触发。通知仅包含通用提示，消息详情回站查看。没有接入微信、短信、系统级常驻或离线推送。
- 麦克风只在点击「语音呼叫」后尝试使用。请用 HTTPS 或 localhost，并确保浏览器支持识别和中文语音。识别可能使用浏览器厂商的服务。语音留言传递文字，在接收端合成朗读，不上传录音文件。浏览器可能要求用户先点击才能播放，仍可查看文字、手动播放或改用手输。默认先确认对象，同名或匹配到多人不会自动发出。
- 服务端返回 401 或 403 时，应由宿主结束旧会话并销毁实例，重新取得授权后再挂载。不得直接把百宝箱员工账号、通讯录、令牌或生产接口复制到其他站点。

## 员工呼叫后端

包内 `server/adapter.cjs` 是可选的 Node.js + SQLite 实现，使用内置模块，在 Node.js 24 测试。整个 `server` 文件夹放在服务端私有目录。由宿主网站负责鉴权、同源校验、防跨站请求、访问控制和请求体限制。数据库放在静态目录外并限制读写权限，按组织政策做备份和清理。小型单机可直接使用，多实例站点应接共享数据库并保证事务一致性。

下面是接入已有 Express 应用的示例，requireLogin、checkCsrf、internalDirectory 由网站实现。不要把客户端传来的身份、角色、组织或通讯录作为身份依据。

```js
const {createService} = require('./server/adapter.cjs')
const service = createService(process.env.XWK_DB_PATH)
app.post('/assistant/calls/:op', requireLogin, checkCsrf,
  express.json({limit:'8kb'}), async (req,res,next) => {
    try {
      const tenantId = String(req.user.tenantId)
      const users = await internalDirectory(tenantId)
      const result = service.run({
        tenantId, userId:String(req.user.id), users
      }, req.params.op, req.body)
      res.set('Cache-Control','no-store').json(result)
    } catch(e) {
      if ([400,401,403,404,429].includes(e.status)) {
        return res.status(e.status).json({error:e.message})
      }
      next(e)
    }
  })
// 网站停止时调用 service.close()
```

通讯录每项形如 `{tenantId:'demo',id:'b',name:'小林',no:'B02',role:'employee',disabled:false,agencyId:null}`。使用稳定、非空的字符串 ID，不回收旧员工的 ID。仅允许当前组织内启用的 employee、manager、hr、admin，排除代理商。由宿主按自己的权限映射账号，公开访客页省略 request 和 userId。

| 操作 | 请求体 | 返回 |
| --- | --- | --- |
| people | `{}` | 排除自己的可呼叫成员，字段 id、name、no、role |
| call | `{targetUserId, action, mode, content}` | 新呼叫记录 |
| pending | `{}` | `{next,count}`，最早未确认记录或 null |
| read | `{id}` | `{readAt}`，仅接收人可确认，重复调用保留首次时间 |
| list | `{}` | 本人收发记录，按新到旧最多 100 条 |

action 可选「请到我这里来」「请马上联系我」「请处理一项工作」「请回个电话」。mode 为 strong 或 voice。content 可空，最多 240 字，拦截连续 15 位及以上长号码。每人每分钟至多 10 次。每组织最多保留 10,000 条，超限从最早记录开始移除。记录含 id、callerId、callerName、targetUserId、targetName、action、mode、content、createdAt、sentAt、readAt。时间文字按服务器本地时区，sentAt 是毫秒时间戳。数据库以明文保存呼叫内容，请勿传递敏感信息。

## 视觉和交互

- 素材为 `assets/Xiaowukong.png`，1254 × 1254 透明原图，红金铠甲、胸前红色「易」、金箍棒和祥云。缩放时保持完整比例，不另盖徽章。
- 暖白面板、朱红按钮、金杏色问候区、浅粉情话卡。悬浮按钮在桌面为 64 × 66 像素，手机为 52 × 54 像素。面板最大宽 382 像素，内容在内部滚动。使用 Shadow DOM 隔离宿主样式，手机避开底部安全区域，支持系统减少动态效果。
- 点击进入陪伴面板。员工长按 650 毫秒或聚焦后按 Shift+Enter 打开呼叫。按姓名或工号搜索，可点选或输入唯一全名或工号。来电支持一分钟后再提醒、确认回执、切换自动朗读。聊天按 Enter 发送，Shift+Enter 换行，Esc 收起普通面板。
- 浮动语录按五分钟时间段切换。共鸣语录 1,008 条，问候 8 条，鼓励 8 条，情话 12 条，气泡 84 条。`assets/语录.json` 是供编辑和选用的完整导出。直接修改此 JSON 不会改变成品脚本，可把对应数组传给 mount，或修改 `src/content.mjs` 后重建。

| 配置 | 内容 |
| --- | --- |
| id、siteId | 默认实例名 main。同名重新挂载会清理上一个实例。siteId 区分组织的本地朗读偏好 |
| enabled、chat、bubble、calls | 默认开启，缺少 request 或 userId 时隐藏呼叫和记录 |
| name、color、tone | 小悟空、六位十六进制主题色、温柔关怀 / 元气打气 / 轻松幽默 |
| right、bottom、mobileBottom、zIndex | 桌面右侧和底部各 22 像素，手机下方 74 像素加安全区。可调整层级 |
| refreshHour | 本地每日换句时刻，默认 9 点，可选 0 到 23 |
| care、quotes、love、boost、floating | 数组或分行文本，分别覆盖问候、共鸣、情话、打气、气泡。留空用内置库。JSON 的 resonance 对应 quotes |
| autoRead、autoSendVoice、readSummary | 语音来电默认自动朗读，可在来电界面改偏好。语音识别后直接发送、朗读新增工作摘要默认关闭 |
| speak、onAttention | 可替换朗读函数 `speak(text,{signal})`，或用 `onAttention('call')` 通知自己的桌面容器 |
| pollMs、summaryMs | 呼叫默认 5 秒、工作摘要默认 15 秒，最短分别为 3 秒、10 秒 |

实例方法包括 `open('home')`、`open('talk')`、`open('call')`、`open('history')`、`close()`、`refresh()`、`setSummary(data)`、`notify(text,{read:true})`、`getState()`、`hide()`、`show()`、`destroy()`。隐藏时暂停轮询。组件只把朗读开关和最近自动播放的呼叫标识存在当前网站本地存储，聊天内容保留在内存。可用 `dedupeAudio:false` 停用最近播放标识。

## 修改、验证和交付

压缩包内含独立源码。使用 Node.js 24，在解压目录执行下面的命令，无需 npm 安装。

```sh
node build.cjs
node --test test/widget.test.cjs
```

`node build.cjs --zip` 会执行测试，并在上一级目录重建同名 ZIP，需要 python3。SHA256SUMS.txt 为文件校验清单。原项目开发者在仓库根目录运行 `node packages/xiaowukong/build.cjs --zip`，会从当前的网页素材、语录和呼叫模块生成独立目录。

验收建议用两个专用测试账号，在同一组织下发送并确认。切换到不同组织检查记录隔离。再在目标手机和电脑上验证登录退出、消息跳转、麦克风权限、语音播放，以及底部导航的安全间距。

用浏览器打开 `test/browser.html` 可运行本地界面自检，覆盖固定尺寸、换句、聊天纯文本、工作提醒、重复挂载、旧账号迟到的响应、隐藏与恢复、权限撤销及退出清理。此页只使用本地模拟数据。
