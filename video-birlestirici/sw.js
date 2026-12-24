// Cache keys include the GitHub Pages project scope so other PWAs on the same
// github.io origin are never removed or confused with this application.
const PREFIX='video-birlestirici:'+self.registration.scope+':';
const SHELL=PREFIX+'shell-v6-seo', ENGINE=PREFIX+'ffmpeg-0.12.15-core-0.12.10';
const FILES=['./','./index.html','./style.css','./app.js','./pwa.js','./ffmpeg-worker.js','./ffmpeg-worker-fallback.js','./manifest.webmanifest','./og-image.png','./icons/icon-192.png','./icons/icon-512.png'];
self.addEventListener('install',e=>e.waitUntil((async()=>{const c=await caches.open(SHELL);await c.addAll(FILES.map(p=>new Request(new URL(p,self.registration.scope),{cache:'reload'})));await self.skipWaiting()})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith(PREFIX)&&k!==SHELL&&k!==ENGINE)await caches.delete(k);await self.clients.claim()})()));
self.addEventListener('fetch',e=>{
 const r=e.request,u=new URL(r.url);if(r.method!=='GET')return;
 if(u.origin===location.origin&&u.href.startsWith(self.registration.scope)){
  const root=new URL(self.registration.scope);
  const isShell=r.mode==='navigate'||FILES.some(p=>new URL(p,root).pathname===u.pathname);
  if(!isShell)return;
  e.respondWith((async()=>{const c=await caches.open(SHELL);try{const res=await fetch(r,{cache:'no-cache'});if(!res.ok)throw Error('network');if(!u.search)await c.put(r,res.clone()).catch(()=>{});return res}catch{const saved=await c.match(r,{ignoreSearch:true});return saved||(r.mode==='navigate'?await c.match(new URL('./index.html',root)):null)||Response.error()}})());return;
 }
 if(['cdn.jsdelivr.net','unpkg.com'].includes(u.hostname)&&/^\/(npm\/)?@ffmpeg\/(ffmpeg@0\.12\.15|core@0\.12\.10)\//.test(u.pathname)){
  e.respondWith((async()=>{const c=await caches.open(ENGINE);const old=await c.match(r);if(old)return old;const res=await fetch(r);if(res.ok||res.type==='opaque')await c.put(r,res.clone()).catch(()=>{});return res})());
 }
});
