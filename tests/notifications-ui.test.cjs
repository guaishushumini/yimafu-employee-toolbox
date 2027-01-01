const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')

const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8')

test('重要通知发布表单把字段和保存回调传给 formDialog',()=>{
  const source=read('web/notifications.js')
  assert.match(read('web/app.js'),/from '\.\/notifications\.js\?v=2\.1\.42-reads1'/)
  assert.match(source,/formDialog\('发布重要通知',[\s\S]*field\('标题',[\s\S]*\)\+field\('通知级别'/)
  assert.match(source,/\n  '发布',async b=>\{await api\('notifications\/publish',b\)/)
  assert.doesNotMatch(source,/field\('标题',[^\n]*\),field\('通知级别'/)
})

test('小程序登录后首页显示微信提醒入口并由用户点击授权',()=>{
  const js=read('miniprogram/pages/home/index.js'),wxml=read('miniprogram/pages/home/index.wxml')
  assert.match(js,/async enableNotify\(\)/)
  assert.match(read('miniprogram/subscribe.js'),/wx\.requestSubscribeMessage\(\{tmplIds:ids/)
  assert.match(wxml,/wx:if="\{\{notifyReady && !official\.quick\}\}" class="notify-entry card"/)
  assert.match(wxml,/official\.quick && !official\.bound.*pages\/messages\/index.*去绑定/)
  assert.match(wxml,/bindtap="enableNotify"/)
  assert.match(wxml,/reminder-link.*pages\/messages\/index.*微信提醒/)
  assert.match(read('miniprogram/pages/me/index.wxml'),/pages\/messages\/index.*微信订阅通知/)
  const messages=read('miniprogram/pages/messages/index.wxml')
  assert.match(messages,/再次订阅/)
  assert.match(messages,/open-type="openSetting"/)
  assert.doesNotMatch(messages,/wx:if="\{\{notifyReady/)
})
