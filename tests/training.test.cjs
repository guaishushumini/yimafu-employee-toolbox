const test=require('node:test')
const assert=require('node:assert/strict')
const path=require('node:path')
const fs=require('node:fs')
const os=require('node:os')
const {once}=require('node:events')
const {createServer}=require('../server/start.cjs')
test('PC 培训按登录会话提供视频，分别保存学员答卷和评阅结果',async t=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'training-'))
  const media=path.join(tmp,'training')
  fs.mkdirSync(media)
  const questions=Array(17).fill(['模拟题'])
  const key=[...Array(10).fill('B'),...Array(5).fill('对')]
  fs.writeFileSync(path.join(media,'catalog.json'),JSON.stringify({courses:[{n:1,sec:50,title:'视频一'}],exams:[{title:'示例',rows:questions}]}))
  fs.writeFileSync(path.join(media,'grading.json'),JSON.stringify([{key,criteria:[['得分点']]}]))
  fs.writeFileSync(path.join(media,'01.mp4'),'0123456789')
  const server=createServer({dir:path.join(tmp,'data')})
  server.listen(0,'127.0.0.1');await once(server,'listening')
  t.after(()=>{server.close();fs.rmSync(tmp,{recursive:true,force:true})})
  const base='http://127.0.0.1:'+server.address().port
  async function client(demoUser){
    const login=await fetch(base+'/api/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({demoUser})})
    const {session}=await login.json()
    let cookie=''
    const action=async(op,b={},status=200)=>{
      const res=await fetch(base+(op==='logout'?'/api/logout':'/api/training/'+op),{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session},body:JSON.stringify(b)})
      assert.equal(res.status,status)
      if(op==='catalog')cookie=res.headers.get('set-cookie').split(';')[0]
      return res.json()
    }
    const load=file=>fetch(base+'/study/'+file,{headers:{cookie,range:'bytes=2-4'}})
    return {action,load}
  }
  const a=await client('member'),b=await client('member2'),teacher=await client('hr')
  assert.equal((await a.load('01.mp4')).status,403)
  const catalog=await a.action('catalog')
  assert(!catalog.attempts&&!catalog.people&&!catalog.grading)
  assert.equal(catalog.courses[0].availability,'published')
  assert.equal(catalog.me.progressPercent,0)
  assert.equal(catalog.me.lastTitle,'视频一')
  const res=await a.load('01.mp4')
  assert.equal(res.status,206);assert.equal(await res.text(),'234')
  assert.equal((await a.load('grading.json')).status,404)
  await a.action('watch',{n:1,seconds:33})
  assert.equal((await a.action('catalog')).me.positions[1],33)
  assert.equal((await a.action('catalog')).me.lastTitle,'视频一')
  assert.deepEqual((await b.action('catalog')).me.positions,{})
  const answers=[...key,'演示一','演示二']
  await a.action('draft',{exam:0,answers})
  assert.equal((await a.action('catalog')).me.drafts[0][16],'演示二')
  const r=await a.action('submit',{exam:0,answers})
  assert.equal(r.score,60)
  await a.action('submit',{exam:0,answers},409)
  await b.action('paper',{id:r.id},403)
  assert.equal((await a.action('paper',{id:r.id})).criteria,null)
  const marks=[true,true,true,false,true,true,false,true]
  await a.action('grade',{id:r.id,marks},403)
  assert.deepEqual((await teacher.action('paper',{id:r.id})).criteria,[['得分点']])
  await teacher.action('grade',{id:r.id,marks,comment:'已评阅'})
  await teacher.action('grade',{id:r.id,marks},409)
  assert.equal((await a.action('paper',{id:r.id})).total,90)
  await a.action('logout')
  assert.equal((await a.load('01.mp4')).status,403)
})
