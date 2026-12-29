const CACHE='ymf-workbench-shell-v4'
const SHELL=['/','/style.css?v=2.1.16','/mobile.css?v=2.1.16','/toolbox.css?v=2.1.16','/workbench.css?v=2.1.16','/app.js?v=2.1.16','/downloads.css?v=2.1.16','/downloads.js?v=2.1.16','/wukong-calls.js?v=2.1.16','/manifest.json','/assets/Xiaowukong.png','/assets/treasure.png','/wukong.css?v=2.1.16']
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL)).then(()=>self.skipWaiting())))
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('ymf-workbench-shell-')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim())))
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url)
  if(url.origin!==location.origin||event.request.method!=='GET'||url.pathname.startsWith('/api/')||url.pathname==='/version.json')return
  const refresh=event.request.mode==='navigate'||/\.(?:js|css|json)$/.test(url.pathname)
  event.respondWith((refresh?fetch(event.request).then(response=>{const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(event.request,copy));return response}).catch(()=>caches.match(event.request)):caches.match(event.request).then(cached=>cached||fetch(event.request).then(response=>{const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(event.request,copy));return response}).catch(()=>cached))))
})
