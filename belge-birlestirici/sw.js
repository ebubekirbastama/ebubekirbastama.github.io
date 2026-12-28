const SCOPE=self.registration.scope;
const CACHE="eb-merger-github-v2.0.0:"+SCOPE;
const FILES=["./","index.html","styles.css","app.js","presentation.js","legacy-formats.js","legacy-worker.js","vendor/legacy-word.js","manifest.webmanifest","assets/logo.webp","assets/logo-header.webp","assets/icon-192.png","assets/icon-512.png","vendor/xlsx.js","vendor/pdf-lib.js","vendor/jszip.js","vendor/docx.js","vendor/mammoth.js"];
self.addEventListener("install",event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES)));self.skipWaiting()});
self.addEventListener("activate",event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith("eb-merger-github-")&&k.endsWith(":"+SCOPE)&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener("fetch",event=>{
 const request=event.request,url=new URL(request.url);if(request.method!=="GET"||url.origin!==self.location.origin||url.pathname.includes("/api/"))return;
 if(!FILES.some(p=>new URL(p,self.registration.scope).pathname===url.pathname))return;
 event.respondWith(fetch(request).then(response=>{if(response.ok){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(request,copy))}return response}).catch(()=>caches.match(request).then(response=>response||(request.mode==="navigate"?caches.match("./"):Response.error()))))
});
