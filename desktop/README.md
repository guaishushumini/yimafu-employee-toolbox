# 易码付工作台桌面端

桌面端名称为「易码付工作台」。macOS 客户端是独立工作台窗口，内置 WebKit，不依赖 Edge 或 Chrome，应用图标使用小悟空形象。客户端打开正式工作台后可使用全部网页功能，账号与权限仍由正式后台校验。工作台内置小悟空 AI 陪伴入口，可以聊天、听每日共鸣和获得工作鼓励。

- macOS 双击 `易码付工作台.app`
- Windows 双击 `易码付工作台.cmd`
- 默认地址为 `https://yg.payymf.com`
- 可通过环境变量 `YMF_WORKBENCH_URL` 指定测试地址

运行桌面客户端打包脚本后，最新的 Mac、Windows 和 Android 压缩包会同时写入网站下载目录和当前用户的桌面。可通过 `YMF_DESKTOP_DOWNLOAD_DIR` 指定其他桌面目录。培训工作台生成同步包后，会把 `易码付工作台-培训更新包.zip` 自动复制到桌面，也可通过 `YMF_WORKBENCH_DESKTOP_DIR` 指定目录。
