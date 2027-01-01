/* EBS Video Studio V5.3, per-repository static cache. AI model cache is untouched. */
const PREFIX='reels-studio:'+self.registration.scope+':';
const CACHE=PREFIX+'v5.3-pages';
const FILES=['./','index.html','ai-whisper-worker.js','tracking-core.js','manifest.webmanifest','icons/ebs-logo.png','icons/icon-192.png','icons/icon-512.png','icons/icon-maskable-512.png','icons/apple-touch-icon.png'];
const absolute=f=>new URL(f,self.registration.scope).href;
const staticURLs=new Set(FILES.map(absolute));
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll([...staticURLs])).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(PREFIX)&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
 const request=event.request, url=new URL(request.url);
 if(request.method!=='GET'||url.origin!==self.location.origin||!url.href.startsWith(self.registration.scope))return;
 if(request.mode==='navigate'){
  event.respondWith(fetch(request).then(async response=>{if(response.ok){const copy=response.clone();try{const cache=await caches.open(CACHE);await cache.put(absolute('index.html'),copy)}catch(e){}}return response}).catch(async()=>{const cache=await caches.open(CACHE);return await cache.match(absolute('index.html'))||Response.error()}));return;
 }
 if(!staticURLs.has(url.href))return;
 // Network-first so new worker code matches a newly deployed index.
 event.respondWith(fetch(request).then(async response=>{if(response.ok){const copy=response.clone();try{const cache=await caches.open(CACHE);await cache.put(request,copy)}catch(e){}}return response}).catch(async()=>{const cache=await caches.open(CACHE);return await cache.match(request)||Response.error()}));
});
