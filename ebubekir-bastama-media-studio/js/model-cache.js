import {modelSize,modelURL} from './model-catalog.js';

export const MODEL_CACHE='media-studio-whisper-models-v2';
const SIZE_HEADER='x-media-studio-size';
export function formatModelBytes(n){
 const value=Math.max(0,Number(n)||0), units=['B','KB','MB','GB','TB'];
 let index=0,x=value;
 while(x>=1000&&index<units.length-1){x/=1000;index++}
 return x.toLocaleString('tr-TR',{maximumFractionDigits:index===0?0:index===1?1:2})+' '+units[index];
}
export async function openModelCache(){
 try{
  if(!globalThis.caches)throw Error('Cache Storage yok.');
  return await caches.open(MODEL_CACHE);
 }catch{throw Error('Tarayıcı model önbelleğine izin vermiyor. HTTPS/localhost üzerinden normal bir tarayıcı sekmesinde açın. Gizli sekme veya depolama kısıtlamalarını kontrol edin.')}
}
async function isSaved(cache,model,file){
 const response=await cache.match(modelURL(model,file));
 if(!response)return false;
 const valid=response.status===200&&Number(response.headers.get(SIZE_HEADER))===file.size;
 // We only inspected metadata; release the unused body without reading the model.
 try{response.body?.cancel().catch(()=>{})}catch{}
 return valid;
}
export async function getModelStatus(model,cache=null){
 cache??=await openModelCache();
 const saved=[],missing=[];
 for(const f of model.files)(await isSaved(cache,model,f)?saved:missing).push(f);
 const stored=saved.reduce((sum,f)=>sum+f.size,0),total=modelSize(model);
 return {ready:missing.length===0,stored,total,saved,missing,remaining:total-stored};
}
async function withModelLock(model,signal,fn){
 if(globalThis.navigator?.locks?.request)return navigator.locks.request(MODEL_CACHE+':'+model.id,{...(signal?{signal}:{})},fn);
 return fn();
}
export async function removeModel(model,cache=null){
 return withModelLock(model,null,async()=>{
  cache??=await openModelCache();
  for(const f of model.files)await cache.delete(modelURL(model,f));
  return getModelStatus(model,cache);
 });
}
function abortCheck(signal){if(signal?.aborted)throw new DOMException('Model indirme iptal edildi.','AbortError')}
function errorText(e){if(e?.name==='QuotaExceededError')return 'Tarayıcı depolama kotası doldu. Yer açın veya daha küçük model seçin.';return e?.message||String(e)}
// Download each missing file directly into Cache Storage as a stream. Completed files
// are reusable after reload/cancellation; no giant ArrayBuffer or duplicate Blob in JS.
export async function downloadModel(model,{signal,onProgress=()=>{},cache=null,fetcher=globalThis.fetch,estimate=()=>globalThis.navigator?.storage?.estimate?.(),now=()=>performance.now(),lock=true}={}){
 const task=async()=>{
  abortCheck(signal);cache??=await openModelCache();
  const initial=await getModelStatus(model,cache);
  if(initial.ready){onProgress({...initial,loaded:initial.total,downloaded:0,elapsed:0,speed:0,eta:0,file:null,fileIndex:model.files.length,fileCount:model.files.length,phase:'ready'});return initial}
  let q=null;try{q=await estimate()}catch{}
  const reserve=16*1024**2;
  if(Number.isFinite(q?.quota)&&Number.isFinite(q?.usage)&&q.quota-q.usage<initial.remaining+reserve){
   throw Error('Model için yeterli tarayıcı depolama alanı yok. Gerekli: '+formatModelBytes(initial.remaining+reserve)+'; tahmini boş: '+formatModelBytes(q.quota-q.usage)+'. Daha küçük bir model seçin veya kayıtlı dosyaları temizleyin.');
  }
  let committed=initial.stored,downloaded=0,file=null,current=0,started=now(),lastEmit=-Infinity;
  const emit=(phase='download',force=false)=>{
   const t=now();if(!force&&t-lastEmit<220)return;lastEmit=t;
   const elapsed=Math.max(0,(t-started)/1000),loaded=committed+current,received=downloaded+current;
   const speed=elapsed>=.5?received/elapsed:0;
   onProgress({phase,loaded,total:initial.total,stored:committed,downloaded:received,elapsed,speed,eta:speed>0?Math.max(0,(initial.total-loaded)/speed):null,file:file?.path??null,fileIndex:file?model.files.indexOf(file)+1:model.files.length,fileCount:model.files.length});
  };
  const timer=setInterval(()=>emit('download',true),1000);
  try{
   for(const f of initial.missing){
    abortCheck(signal);file=f;current=0;emit('download',true);
    const url=modelURL(model,f);let response;
    try{response=await fetcher(url,{signal,cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'})}
    catch(e){abortCheck(signal);throw Error('Model dosyasına bağlanılamadı: '+f.path+'. İnternet bağlantısını ve Hugging Face erişimini kontrol edin. '+errorText(e))}
    if(!response.ok||response.status!==200||!response.body)throw Error('Model dosyası indirilemedi: '+f.path+' (HTTP '+response.status+').');
    const stream=response.body.pipeThrough(new TransformStream({
     transform(chunk,controller){abortCheck(signal);current+=chunk.byteLength;if(current>f.size)throw Error('Model dosyası beklenenden büyük: '+f.path);emit();controller.enqueue(chunk)},
     flush(){abortCheck(signal);if(current!==f.size)throw Error('Model dosyası eksik: '+f.path+' ('+formatModelBytes(current)+' / '+formatModelBytes(f.size)+').')}
    }));
    // The expected length is pinned to the model revision. Mark only a complete,
    // successfully committed response as installed.
    const headers=new Headers({'Content-Type':f.path.endsWith('.json')?'application/json':'application/octet-stream','Content-Length':String(f.size),[SIZE_HEADER]:String(f.size)});
    try{await cache.put(url,new Response(stream,{status:200,headers}));abortCheck(signal)}
    catch(e){if(current!==f.size){try{await cache.delete(url)}catch{}}abortCheck(signal);throw Error('Model dosyası önbelleğe yazılamadı: '+f.path+'. '+errorText(e))}
    committed+=f.size;downloaded+=f.size;current=0;emit('download',true);
   }
   abortCheck(signal);
   const final=await getModelStatus(model,cache);
   if(!final.ready)throw Error('Modelin tüm dosyaları saklanamadı. Depolama alanını kontrol edip tekrar deneyin.');
   file=null;emit('ready',true);return final;
  }finally{clearInterval(timer)}
 };
 return lock?withModelLock(model,signal,task):task();
}
