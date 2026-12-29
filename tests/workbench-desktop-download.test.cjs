const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')

const read = file => fs.readFileSync(file, 'utf8')

test('培训工作台同步包会复制到桌面', () => {
  const server = read('workbench/server.cjs')
  const app = read('workbench/public/app.js')
  assert.match(server, /YMF_WORKBENCH_DESKTOP_DIR/)
  assert.match(server, /易码付工作台-培训更新包\.zip/)
  assert.match(server, /mirrorPackageToDesktop/)
  assert.match(app, /desktopPath/)
})

test('桌面客户端打包后会复制三端压缩包到桌面', () => {
  const packager = read('desktop/package-clients.cjs')
  assert.match(packager, /YMF_DESKTOP_DOWNLOAD_DIR/)
  assert.match(packager, /fs\.copyFileSync\(archive,desktopArchive\)/)
})
