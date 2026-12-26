import {clamp} from './utils.js';
import {FRAME_FORMATS,jpegPdf,convertStill} from './advanced-engine.js';
export function mediaURL(value,{allowPage=false}={}){
 let url;try{url=new URL(String(value).trim())}catch{throw Error('Geçerli HTTPS video adresi girin.')}
 if(url.protocol!=='https:'||url.username||url.password)throw Error('Yalnızca HTTPS bağlantıları desteklenir.');
 if(!allowPage&&/(^|\.)(youtube\.com|youtu\.be|instagram\.com|twitter\.com|x\.com|tiktok\.com|facebook\.com|fb\.watch)$/.test(url.hostname))throw Error('Bu bir sosyal medya sayfası. Yetkili doğrudan video dosyası bağlantısını kullanın veya kendi videonuzu platformdan indirip Dosya seç ile ekleyin.');
 return url;
}
function waitMedia(video,event,signal,trigger,timeout=45000){
 return new Promise((resolve,reject)=>{
  let timer;
  const clean=()=>{clearTimeout(timer);video.removeEventListener(event,done);video.removeEventListener('error',error);signal?.removeEventListener('abort',abort)};
  const done=()=>{clean();resolve()},error=()=>{clean();reject(Error('Video açılamadı. Bağlantı doğrudan dosya olmayabilir, tarayıcı biçimi desteklemiyor olabilir veya CORS izni yoktur.'))},abort=()=>{clean();reject(signal.reason||Error('İşlem durduruldu.'))};
  if(signal?.aborted){abort();return}video.addEventListener(event,done,{once:true});video.addEventListener('error',error,{once:true});signal?.addEventListener('abort',abort,{once:true});timer=setTimeout(()=>{clean();reject(Error('Video yanıt vermedi. Dosyayı indirip yerelden seçmeyi deneyin.'))},timeout);try{trigger?.()}catch(e){clean();reject(e)}
 });
}
const canvasBlob=(c,type,quality)=>new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('Kare oluşturulamadı.')),type,quality));
export async function quickRemoteFrame(url,at,format,{signal,report=()=>{},getEngine}={}){
 if(!FRAME_FORMATS.some(([f])=>f===format))throw Error('Geçersiz kare biçimi.');
 const address=mediaURL(url),v=document.createElement('video');
 v.crossOrigin='anonymous';v.preload='metadata';v.muted=true;v.playsInline=true;
 try{
  report(.05,'Bağlantının video bilgileri okunuyor…');await waitMedia(v,'loadedmetadata',signal,()=>{v.src=address.href;v.load()});
  if(!Number.isFinite(v.duration)||v.duration<=0||!v.videoWidth)throw Error('Bu bağlantı zaman koduyla kare alınabilen bir video dosyası değil.');
  if(v.videoWidth*v.videoHeight>33554432)throw Error('Kare boyutu tarayıcı bellek sınırını aşıyor.');
  const t=clamp(at,0,Math.max(0,v.duration-.04));report(.35,'Seçilen saniyeye gidiliyor…');
  if(t>.01)await waitMedia(v,'seeked',signal,()=>{v.currentTime=t});
  if(v.readyState<2)await waitMedia(v,'loadeddata',signal);
  signal?.throwIfAborted();const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;
  try{c.getContext('2d').drawImage(v,0,0,c.width,c.height);report(.7,'Kare oluşturuluyor…');
   let blob;const browserTypes={png:'image/png',jpg:'image/jpeg',webp:'image/webp',pdf:'image/jpeg'};
   if(browserTypes[format]){blob=await canvasBlob(c,browserTypes[format],.98);if(blob.type!==browserTypes[format]){const png=await canvasBlob(c,'image/png');return convertStill(await getEngine(),{name:'frame.png',blob:png},format)}if(format==='pdf')blob=await jpegPdf(blob,c.width,c.height)}
   else{const png=await canvasBlob(c,'image/png');return convertStill(await getEngine(),{name:'frame.png',blob:png},format)}
   signal?.throwIfAborted();return {blob,ext:format,duration:0,method:'Bağlantıdan hızlı kare · '+format.toUpperCase()};
  }catch(e){if(e.name==='SecurityError')throw Error('Video sunucusu kare okumaya izin vermiyor (CORS). Yetkili yerel dosyayı seçin.');throw e}
 }finally{v.pause();v.removeAttribute('src');v.load()}
}
