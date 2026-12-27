// Offline initialization for a fresh store. Never overwrite an existing account.
const fs=require('node:fs')
const {createStore}=require('../server/store.cjs')
const {providerProfile,entryFor}=require('../server/provider.cjs')
const {passwords}=require('../server/passwords.cjs')
const {ensure}=require('../server/common.cjs')
async function initAdmin(dir,user,input){
  ensure(dir&&user?.role==='admin'&&user.id,'请指定管理员和数据目录')
  const store=createStore(dir,false),state=store.get()
  ensure(!entryFor(state,user.id),'该管理员已设置账号')
  const profile=providerProfile(state,user,input)
  const entry=await passwords({}).prepare(profile,input.password)
  ;(state.passwords??=[]).push({...entry,id:user.id})
  store.save(state)
  return profile.username
}
if(require.main===module){
  async function main(){
    const config=JSON.parse(fs.readFileSync(process.env.TOOLBOX_CONFIG,'utf8'))
    const input=JSON.parse(fs.readFileSync(0,'utf8'))
    const user=config.users.find(u=>u.id===input.id)
    await initAdmin(config.dataDir,user,input)
    console.log('管理员账号已初始化')
  }
  main().catch(e=>{console.error(e.status?e.message:'请检查配置和输入');process.exitCode=1})
}
module.exports={initAdmin}
