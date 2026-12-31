const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')

const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8')

test('重要通知发布表单把字段和保存回调传给 formDialog',()=>{
  const source=read('web/notifications.js')
  assert.match(read('web/app.js'),/from '\.\/notifications\.js\?v=2\.1\.38-fix1'/)
  assert.match(source,/formDialog\('发布重要通知',[\s\S]*field\('标题',[\s\S]*\)\+field\('通知级别'/)
  assert.match(source,/\n  '发布',async b=>\{await api\('notifications\/publish',b\)/)
  assert.doesNotMatch(source,/field\('标题',[^\n]*\),field\('通知级别'/)
})
