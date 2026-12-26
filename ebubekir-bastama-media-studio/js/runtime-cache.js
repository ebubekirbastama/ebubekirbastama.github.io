// Only version-pinned, byte-for-byte verified runtime binaries use the CDN.
// The small JS workers stay on the site's origin so module workers work on Pages.
export const RUNTIME_CACHE='media-studio-runtime-v1';
const cdn=(pkg,path)=>[
 'https://cdn.jsdelivr.net/npm/'+pkg+'/'+path,
 'https://unpkg.com/'+pkg+'/'+path,
];
export const RUNTIMES=Object.freeze({
 ffmpeg:Object.freeze({
  name:'FFmpeg motoru',size:32232419,sha256:'9f57947a5bd530d8f00c5b3f2cb2a3492faa7e5d823315342d6a8656d0a6b7b7',
  urls:Object.freeze(cdn('@ffmpeg/core@0.12.10','dist/umd/ffmpeg-core.wasm')),
 }),
 onnx:Object.freeze({
  name:'ONNX altyazı motoru',size:21596019,sha256:'c46655e8a94afc45338d4cb2b840475f88e5012d524509916e505079c00bfa39',
  urls:Object.freeze(cdn('@huggingface/transformers@3.8.1','dist/ort-wasm-simd-threaded.jsep.wasm')),
 }),
});
const abortCheck=signal=>signal?.throwIfAborted();
async function verify(blob,spec){
 if(blob.size!==spec.size)throw Error('Eksik veya hatalı motor dosyası.');
 if(!globalThis.crypto?.subtle)throw Error('Motor doğrulaması için HTTPS üzerinden açın.');
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');
 if(hash!==spec.sha256)throw Error('Motor dosyasının bütünlük kontrolü başarısız.');
}
async function fetchRuntime(url,spec,{signal,onProgress,fetcher,timeoutMs}){
 const controller=new AbortController(),forward=()=>controller.abort(signal?.reason);
 signal?.addEventListener('abort',forward,{once:true});
 if(signal?.aborted)forward();
 const timer=setTimeout(()=>controller.abort(Error('CDN bağlantı zaman aşımı.')),timeoutMs);
 try{
  const response=await fetcher(url,{signal:controller.signal,mode:'cors',credentials:'omit',referrerPolicy:'no-referrer'});
  if(!response.ok||response.status!==200||!response.body)throw Error('HTTP '+response.status);
  const reader=response.body.getReader(),chunks=[];let done=0,last=0;
  onProgress(0,spec.size,'download');
  try{
   while(true){
    abortCheck(controller.signal);
    const {value,done:end}=await reader.read();if(end)break;
    done+=value.byteLength;if(done>spec.size)throw Error('Motor dosyası beklenenden büyük.');
    chunks.push(value);
    const now=performance.now();if(now-last>=180){onProgress(done,spec.size,'download');last=now}
   }
  }catch(e){try{await reader.cancel()}catch{}throw e}
  finally{reader.releaseLock()}
  abortCheck(controller.signal);
  const blob=new Blob(chunks,{type:'application/wasm'});
  await verify(blob,spec);
  abortCheck(controller.signal);onProgress(spec.size,spec.size,'download');
  return blob;
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',forward)}
}
export async function loadRuntimeWasm(key,{signal,onProgress=()=>{},cache,fetcher=globalThis.fetch,spec=RUNTIMES[key],timeoutMs=150000}={}){
 if(!spec)throw Error('Bilinmeyen medya motoru.');
 abortCheck(signal);
 if(cache===undefined){try{cache=await globalThis.caches?.open(RUNTIME_CACHE)}catch{cache=null}}
 const cacheKey=spec.urls[0];
 if(cache){
  try{
   const saved=await cache.match(cacheKey);
   if(saved){const blob=new Blob([await saved.blob()],{type:'application/wasm'});await verify(blob,spec);abortCheck(signal);onProgress(spec.size,spec.size,'cache');return blob}
  }catch(e){abortCheck(signal);try{await cache.delete(cacheKey)}catch{}}
 }
 const errors=[];
 for(const url of spec.urls){
  abortCheck(signal);
  try{
   const blob=await fetchRuntime(url,spec,{signal,onProgress,fetcher,timeoutMs});
   abortCheck(signal);
   if(cache){try{await cache.put(cacheKey,new Response(blob,{headers:{'Content-Type':'application/wasm'}}))}catch{/* quota: runtime still works this session */}}
   abortCheck(signal);return blob;
  }catch(e){abortCheck(signal);errors.push(e?.message||String(e))}
 }
 throw Error(spec.name+' CDN üzerinden yüklenemedi. İnternet bağlantısını ve CDN erişimini kontrol edin. ('+errors.join(' / ')+')');
}
