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

test('小程序相册只返回单图临时地址，整理权限、原图、缩略图、退出和删除均独立校验',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'album-mini-'))
  const server=createServer({demo:true,dir})
  server.listen(0,'127.0.0.1');await once(server,'listening')
  t.after(()=>{server.close();fs.rmSync(dir,{recursive:true,force:true})})
  const host='http://127.0.0.1:'+server.address().port
  async function request(route,body,session='',status=200){
    const res=await fetch(host+'/api/'+route,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session},body:JSON.stringify(body)})
    const data=await res.json()
    assert.equal(res.status,status,route+' '+(data.error||''))
    return data
  }
  const login=async demoUser=>(await request('session',{demoUser,client:'miniprogram'})).session
  const admin=await login('admin'),member=await login('member')
  const big=photo.split(',')[0]+','+Buffer.concat([Buffer.from(photo.split(',')[1],'base64'),Buffer.alloc(1024*1024)]).toString('base64')
  const upload={year:'2026',kind:'关键时刻',name:'123456789012345678.png',file:big,thumb:photo,uploadId:'mobile-photo-1'}
  const one=await request('album/upload',upload,admin)
  assert.deepEqual(Object.keys(one),['id'])
  assert.deepEqual(await request('album/upload',upload,admin),one)
  const two=await request('album/upload',{...upload,uploadId:'mobile-photo-2',year:'2025'},admin)
  const result=await request('album/list',{},member)
  assert.equal(result.canManage,false)
  assert.equal(result.photos.length,2)
  assert.ok(JSON.stringify(result).length<2000)
  assert.ok(!JSON.stringify(result).includes(member))
  assert.deepEqual(result.years,['2026','2025'])
  const first=result.photos[0]
  assert.equal(first.id,one.id)
  assert.notEqual(first.thumb,first.data)
  const small=await fetch(first.thumb,{headers:{Origin:'https://servicewechat.com'}})
  assert.equal(small.status,200)
  assert.equal(small.headers.get('content-type'),'image/png')
  assert.equal(small.headers.get('cache-control'),'no-store')
  assert.equal(Buffer.from(await small.arrayBuffer()).toString('base64'),photo.split(',')[1])
  const original=await fetch(first.data)
  assert.equal(original.status,200)
  assert.equal(Buffer.from(await original.arrayBuffer()).toString('base64'),big.split(',')[1])
  assert.equal((await fetch(host+'/api/album/media?access='+member)).status,401)
  const change={ids:[one.id,two.id],kind:'团队活动',year:'2024'}
  await request('album/organize',change,member,403)
  await request('album/organize',{...change,ids:[one.id,'missing']},admin,409)
  await request('album/organize',{...change,kind:'未知'},admin,400)
  assert.deepEqual((await request('album/list',{},admin)).years,['2026','2025'])
  assert.equal((await request('album/organize',change,admin)).updated,2)
  const after=await request('album/list',{},admin)
  assert.equal(after.canManage,true)
  assert.deepEqual(after.years,['2024'])
  assert.ok(after.photos.every(x=>x.kind==='团队活动'))
  assert.notEqual(after.photos.find(x=>x.id===one.id).data,first.data)
  await request('album/delete',{id:one.id},admin)
  assert.equal((await fetch(first.data)).status,404)
  await request('logout',{},member)
  assert.equal((await fetch(result.photos[1].data)).status,401)
  assert.equal((await fetch(after.photos.find(x=>x.id===two.id).thumb)).status,200)
})
