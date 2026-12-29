const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')

const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8')

test('小程序吐槽大会使用标准表单提交反馈并校验内容',()=>{
  const js=read('miniprogram/modules/feedback/index/index.js')
  const wxml=read('miniprogram/modules/feedback/publish/index.wxml')
  assert.match(js,/navigateTo\(\{url:'\/modules\/feedback\/publish\/index'\}\)/)
  assert.match(wxml,/<form bindsubmit="submit">/)
  assert.match(wxml,/<textarea name="content"[^>]*bindinput="input"/)
  assert.match(wxml,/form-type="submit" disabled="\{\{busy\}\}"/)
  assert.match(wxml,/data-k="authorMode" data-v="anonymous"/)
  assert.match(js,/请先填写反馈内容/)
  assert.match(read('miniprogram/modules/feedback/publish/index.js'),/feedback\/create/)
})
