const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {once}=require('node:events')
const {createServer}=require('../server/start.cjs')
const photo='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='

test('王牌军相册按年份保存，员工可查看，管理角色可上传和删除',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'album-'))
  const server=createServer({demo:true,dir})
  server.listen(0,'127.0.0.1');await once(server,'listening')
  t.after(()=>{server.close();fs.rmSync(dir,{recursive:true,force:true})})
  const request=async(route,data={},token='',status=200)=>{
    const res=await fetch('http://127.0.0.1:'+server.address().port+'/api/'+route,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(data)})
    const body=await res.json();assert.equal(res.status,status,route+' '+(body.error||''));return body
  }
  const login=async(id)=>{const body=await request('session',{demoUser:id});return body.session}
  const admin=await login('admin'),member=await login('member')
  assert.deepEqual((await request('album/list',{},member)).years,[])
  assert.equal((await request('home',{},member)).catalog.some(x=>x.id==='album'),true)
  await request('album/upload',{year:'2026',kind:'团队活动',title:'第一次合影',caption:'团队活动现场',name:'team.png',file:photo},member,403)
  const uploaded=await request('album/upload',{year:'2024',kind:'团队活动',title:'第一次合影',caption:'团队活动现场',name:'team.png',file:photo},admin)
  assert.equal(uploaded.photo.year,'2024')
  assert.equal(uploaded.photo.kind,'团队活动')
  assert.deepEqual(uploaded.years,['2024'])
  const listed=await request('album/list',{},member)
  assert.equal(listed.photos.length,1)
  assert.equal(listed.photos[0].title,'第一次合影')
  assert.match(listed.photos[0].data,/^data:image\/png;base64/)
  await request('album/delete',{id:listed.photos[0].id},member,403)
  await request('album/delete',{id:listed.photos[0].id},admin)
  assert.equal((await request('album/list',{},member)).photos.length,0)
})
