const fs=require('node:fs')
const path=require('node:path')
const crypto=require('node:crypto')
const {initial}=require('./platform.cjs')
// Single local process. Write a new authenticated snapshot before replacing the current one.
function createEncryptedStore(dir,makeInitial){
  fs.mkdirSync(dir,{recursive:true,mode:0o700})
  const keyfile=path.join(dir,'key'),file=path.join(dir,'workspace.bin')
  if(!fs.existsSync(keyfile)&&!fs.existsSync(file))fs.writeFileSync(keyfile,crypto.randomBytes(32),{flag:'wx',mode:0o600})
  const key=fs.readFileSync(keyfile)
  function read(){
    if(!fs.existsSync(file))return makeInitial()
    const buf=fs.readFileSync(file)
    const c=crypto.createDecipheriv('aes-256-gcm',key,buf.subarray(0,12))
    c.setAuthTag(buf.subarray(12,28))
    return JSON.parse(Buffer.concat([c.update(buf.subarray(28)),c.final()]).toString())
  }
  let data=read()
  function save(next){
    const iv=crypto.randomBytes(12)
    const c=crypto.createCipheriv('aes-256-gcm',key,iv)
    const bytes=Buffer.concat([c.update(JSON.stringify(next)),c.final()])
    const tmp=file+'.tmp'
    fs.writeFileSync(tmp,Buffer.concat([iv,c.getAuthTag(),bytes]),{mode:0o600,flush:true})
    fs.renameSync(tmp,file)
    data=next
  }
  if(!fs.existsSync(file))save(data)
  return {get:()=>data,save}
}
function createStore(dir,demo){return createEncryptedStore(dir,()=>initial(demo))}
function createOfficialStore(dir){return createEncryptedStore(path.join(dir,'wechat-service'),()=>({}))}
// Keep authentication state outside the release directory so a deployment can
// replace the application code without invalidating users who are already
// working. The file is private to the service account and written atomically.
function createSessionStore(dir){
  fs.mkdirSync(dir,{recursive:true,mode:0o700})
  const file=path.join(dir,'sessions.json')
  function read(){
    if(!fs.existsSync(file))return []
    try{
      const value=JSON.parse(fs.readFileSync(file,'utf8'))
      return Array.isArray(value)?value:[]
    }catch{return []}
  }
  function save(value){
    const tmp=file+'.tmp'
    fs.writeFileSync(tmp,JSON.stringify(value),{mode:0o600})
    fs.chmodSync(tmp,0o600)
    fs.renameSync(tmp,file)
  }
  return {read,save}
}
module.exports={createStore,createSessionStore,createOfficialStore}
