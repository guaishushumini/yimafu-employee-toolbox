const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const os=require('node:os')
const path=require('node:path')
const {once}=require('node:events')
const {createServer}=require('../server/start.cjs')

test('小程序员工入口显示培训中心并可加载课程目录',async t=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'training-mini-'))
  const media=path.join(tmp,'training')
  fs.mkdirSync(media)
  for(const name of ['catalog.json','grading.json','01.mp4'])fs.copyFileSync(path.join(__dirname,'../.private/training',name),path.join(media,name))
  const server=createServer({demo:true,dir:path.join(tmp,'data')})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.close();fs.rmSync(tmp,{recursive:true,force:true})})
  const base='http://127.0.0.1:'+server.address().port+'/api/'
  const request=async(route,data={},token='')=>{
    const response=await fetch(base+route,{method:'POST',headers:{'Content-Type':'application/json',Authorization:token},body:JSON.stringify(data)})
    const body=await response.json()
    assert.equal(response.status,200,route+' '+(body.error||''))
    return body
  }
  const login=await request('session',{demoUser:'member'})
  const home=await request('home',{},login.session)
  const training=home.catalog.find(item=>item.id==='training')
  assert.deepEqual(training?.route,'/modules/training/index/index')
  assert.equal(training?.name,'培训中心')
  const catalog=await request('training/catalog',{},login.session)
  assert.ok(catalog.courses.length>0)
  assert.equal(catalog.me.progressPercent,0)
})
