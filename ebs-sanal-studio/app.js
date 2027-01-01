'use strict';
const $=id=>document.getElementById(id);
const program=$('program'),ctx=program.getContext('2d',{alpha:false}),video=$('cameraVideo');
const input=document.createElement('canvas'),inputCtx=input.getContext('2d',{willReadFrequently:true});
const cut=document.createElement('canvas'),cutCtx=cut.getContext('2d');
const sourceFrame=document.createElement('canvas'),sourceCtx=sourceFrame.getContext('2d');
const mask=document.createElement('canvas'),maskCtx=mask.getContext('2d');
const scenes=[
 {id:'red',name:'Kırmızı Haber Stüdyosu',category:'news',label:'Haber · Ana bülten',src:'assets/news-red.webp'},
 {id:'blue',name:'Mavi Haber Stüdyosu',category:'news',label:'Haber · Canlı bağlantı',src:'assets/news-blue.webp'},
 {id:'corporate',name:'Kurumsal Ofis',category:'other',label:'İş dünyası · Röportaj',src:'assets/corporate.webp'},
 {id:'education',name:'Eğitim & Podcast',category:'other',label:'Eğitim · İçerik üretimi',src:'assets/education.webp'}
];
let activeScene=scenes[0],background=null,filter='all',cameraStream=null,micStream=null,model=null,modelPromise=null,active=false,starting=false,runId=0,mirror=false,facing='user',bandColor='#bd2436',locked=null,missed=0,needReselect=false,maskReady=false,frames=0,frameStart=performance.now(),broadcastStream=null,outputWindow=null,sceneToken=0;
let selectedDevice='',lastRender=0;
const urls=[];
function error(message){$('errorBox').textContent=message;$('errorBox').classList.remove('hidden')}
function clearError(){$('errorBox').classList.add('hidden')}
function status(label,live=false){$('topState').textContent=label;$('topDot').style.background=live?'#41d5a5':'#7e8798';$('stageStatus').textContent=live?'CANLI':'ÖN İZLEME';$('stageDot').classList.toggle('live',live)}
function targetStatus(label,color='#818b9d'){$('targetStatus').textContent=label;$('targetDot').style.background=color}
function showBusy(show,text='Kamera hazırlanıyor…'){$('busyText').textContent=text;$('busy').classList.toggle('hidden',!show)}
function renderScenes(){
 const list=$('scenes');list.replaceChildren();
 for(const scene of scenes.filter(s=>filter==='all'||s.category===filter)){
   const b=document.createElement('button');b.className='scene'+(scene===activeScene?' active':'');b.setAttribute('aria-pressed',scene===activeScene);b.type='button';
   const img=document.createElement(scene.video?'video':'img');img.className='scene-image';img.src=scene.src;
   if(scene.video){img.muted=true;img.playsInline=true;img.preload='metadata'} else {img.alt='';img.loading='eager'}
   const info=document.createElement('div');info.className='scene-info';const txt=document.createElement('div');const title=document.createElement('strong');title.textContent=scene.name;const sub=document.createElement('small');sub.textContent=scene.label;txt.append(title,sub);const check=document.createElement('span');check.className='scene-check';check.textContent='✓';info.append(txt,check);b.append(img,info);b.onclick=()=>selectScene(scene);list.append(b);
 }
 $('sceneCount').textContent=scenes.length;
}
function selectScene(scene){
 const current=++sceneToken;
 activeScene=scene;
 $('activeScene').textContent=scene.name;renderScenes();
 const old=background;if(old instanceof HTMLVideoElement)old.pause();
 background=null;
 if(scene.video){
   const v=document.createElement('video');v.src=scene.src;v.loop=true;v.muted=true;v.playsInline=true;v.preload='auto';
   v.addEventListener('loadeddata',()=>{if(current!==sceneToken)return;background=v;v.play().catch(()=>{});});
   v.addEventListener('error',()=>{if(current===sceneToken)error('Video sahnesi açılamadı. Tarayıcınızın desteklediği bir MP4 veya WebM deneyin.')});
   v.play().catch(()=>{});
 }else{
   const i=new Image();i.onload=()=>{if(current===sceneToken)background=i};i.onerror=()=>{if(current===sceneToken)error('Sahne görseli açılamadı.')};i.src=scene.src;
 }
}
$('filters').addEventListener('click',e=>{const b=e.target.closest('button[data-filter]');if(!b)return;filter=b.dataset.filter;document.querySelectorAll('#filters button').forEach(x=>x.classList.toggle('active',x===b));renderScenes()});
$('uploadScene').onchange=e=>{
 const f=e.target.files[0];if(!f)return;
 if(!f.type.startsWith('image/')&&!f.type.startsWith('video/')){error('Lütfen bir görsel veya video dosyası seçin.');return}
 const src=URL.createObjectURL(f);urls.push(src);const s={id:'custom-'+Date.now(),name:f.name.replace(/\.[^.]+$/,''),category:'other',label:f.type.startsWith('video/')?'Özel video':'Özel görsel',src,video:f.type.startsWith('video/')};scenes.push(s);filter='all';document.querySelectorAll('#filters button').forEach(x=>x.classList.toggle('active',x.dataset.filter==='all'));clearError();selectScene(s);e.target.value='';
};
function cover(c,source,w,h){
 const sw=source.videoWidth||source.naturalWidth||source.width,sh=source.videoHeight||source.naturalHeight||source.height;
 if(!sw||!sh)return;
 const s=Math.max(w/sw,h/sh),dw=sw*s,dh=sh*s;c.drawImage(source,(w-dw)/2,(h-dh)/2,dw,dh);
}
function fitText(text,maxWidth,initial,min=16){let size=initial;do{ctx.font='700 '+size+'px system-ui,sans-serif';if(ctx.measureText(text).width<=maxWidth||size<=min)return size;size-=2}while(size>0);return min}
function drawBand(w,h){
 if(!$('lowerThird').checked)return;
 const name=$('personName').value.trim(),role=$('personRole').value.trim();if(!name&&!role)return;
 const x=Math.round(w*.05),y=Math.round(h*.80),bw=Math.round(w*.90),bh=Math.round(h*.135),stripe=Math.max(7,Math.round(w*.009));
 ctx.fillStyle='rgba(12,17,29,.91)';ctx.fillRect(x,y,bw,bh);
 ctx.fillStyle=bandColor;ctx.fillRect(x,y,stripe,bh);ctx.fillRect(x,y+bh-5,bw,5);
 ctx.fillStyle='#fff';ctx.textBaseline='middle';const nameH=Math.min(h*.045,w*.065),roleH=Math.min(h*.027,w*.041);const pad=Math.max(18,w*.025);
 if(name){fitText(name,bw-pad*2,nameH);ctx.fillText(name,x+pad,y+bh*(role ? .35 : .45),bw-pad*2)}
 if(role){ctx.font='500 '+roleH+'px system-ui,sans-serif';ctx.fillStyle='#e2e7f4';ctx.fillText(role,x+pad,y+bh*(name ? .73 : .45),bw-pad*2)}
}
function render(now){
 if(now-lastRender>28){
   lastRender=now;const w=program.width,h=program.height;
   ctx.fillStyle='#0e1729';ctx.fillRect(0,0,w,h);
   if(background){try{cover(ctx,background,w,h)}catch(_){}}
   else{const g=ctx.createLinearGradient(0,0,w,h);g.addColorStop(0,'#253759');g.addColorStop(1,'#0b1120');ctx.fillStyle=g;ctx.fillRect(0,0,w,h);}
   if(active&&maskReady&&cut.width>0){
     const scale=Number($('scale').value)/100;
     const s=Math.min(w/cut.width,h/cut.height)*scale;const dw=cut.width*s,dh=cut.height*s;
     const x=(w-dw)/2+w*Number($('posX').value)/100,y=h-dh+h*Number($('posY').value)/100;
     ctx.save(); if(mirror){ctx.translate(x+dw,y);ctx.scale(-1,1);ctx.drawImage(cut,0,0,dw,dh)}else ctx.drawImage(cut,x,y,dw,dh); ctx.restore();
   }
   drawBand(w,h);
 }
 requestAnimationFrame(render);
}
function loadScript(src){
 return new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=src;s.async=true;s.crossOrigin='anonymous';let timer=setTimeout(()=>{s.remove();reject(new Error('İndirme zaman aşımına uğradı'))},25000);s.onload=()=>{clearTimeout(timer);resolve()};s.onerror=()=>{clearTimeout(timer);s.remove();reject(new Error('Dosya indirilemedi'))};document.head.append(s)});
}
async function loadDependency(path,check){
 if(check())return;
 try{await loadScript(new URL(path,document.baseURI).href)}
 catch(e){throw new Error('Yerel yapay zekâ dosyası yüklenemedi: '+path+'. ZIP içindeki vendor klasörünün tamamını yükleyin.')}
 if(!check())throw new Error('Yapay zekâ kütüphanesi başlatılamadı: '+path+'. Tarayıcıyı güncelleyip tekrar deneyin.');
}
async function ensureModel(){
 if(model)return model;
 if(modelPromise)return modelPromise;
 modelPromise=(async()=>{
   await loadDependency('vendor/tf.min.js',()=>!!window.tf&&window.tf.version.tfjs.startsWith('4.'));
   await loadDependency('vendor/body-pix.min.umd.js',()=>typeof window['body-pix']?.load==='function');
   const api=window['body-pix'];
   await tf.ready();
   try{if(!await tf.setBackend('webgl'))throw Error('WebGL kullanılamıyor');await tf.ready()}
   catch(_){await tf.setBackend('cpu');await tf.ready()}
   const modelUrl=new URL('vendor/model/model-stride16.json',document.baseURI).href;
   try{model=await api.load({architecture:'MobileNetV1',outputStride:16,multiplier:.75,quantBytes:2,modelUrl});}
   catch(e){console.error('Model yükleme ayrıntısı:',e);throw new Error('Yerel model yüklenemedi. vendor/model klasöründe JSON ve BIN dosyalarının bulunduğunu ve sitenin HTTPS veya localhost üzerinden açıldığını kontrol edin.');}
   return model;
 })();
 try{return await modelPromise}catch(e){modelPromise=null;throw e}
}
function settingsForQuality(){
 const q=$('quality').value;
 return q==='fast'?{width:320,res:'low',refine:4}:q==='high'?{width:640,res:'high',refine:8}:{width:480,res:'medium',refine:5};
}
function clearTarget(){locked=null;missed=0;needReselect=false;maskReady=false;targetStatus(active?'Ana kişi aranıyor…':'Kamera bekleniyor')}
function bounds(seg){
 const w=seg.width,h=seg.height,d=seg.data;let l=w,r=0,t=h,b=0,area=0,sx=0,sy=0;
 for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i++)if(d[i]){if(x<l)l=x;if(x>r)r=x;if(y<t)t=y;if(y>b)b=y;area++;sx+=x;sy+=y}
 if(area<w*h*.005)return null;
 return {seg,l:l/w,r:(r+1)/w,t:t/h,b:(b+1)/h,cx:sx/(area*w),cy:sy/(area*h),size:area/(w*h)};
}
function iou(a,b){const x=Math.max(0,Math.min(a.r,b.r)-Math.max(a.l,b.l)),y=Math.max(0,Math.min(a.b,b.b)-Math.max(a.t,b.t));const inter=x*y;return inter/Math.max(.00001,(a.r-a.l)*(a.b-a.t)+(b.r-b.l)*(b.b-b.t)-inter)}
function similarity(a,b){const distance=Math.hypot(a.cx-b.cx,a.cy-b.cy);const ratio=Math.min(a.size,b.size)/Math.max(a.size,b.size);return iou(a,b)*.52+Math.max(0,1-distance/.32)*.30+ratio*.18}
function choosePerson(segments){
 const all=segments.map(bounds).filter(Boolean);if(needReselect)return null;
 if(!all.length){if(locked&&++missed>=5){needReselect=true;targetStatus('Kişi kayıp · yeniden seçin','#f9b56a')}return null}
 if(!locked){
   const ranked=all.map(p=>({p,score:1-Math.abs(p.cx-.5)*1.6+Math.min(.5,p.size)*.75})).sort((a,b)=>b.score-a.score);
   // Prefer the center person; if the first two are ambiguous, wait for clearer positioning.
   if(ranked.length>1&&ranked[0].score-ranked[1].score<.07){targetStatus('Ortada tek kişi konumlandırın','#f9b56a');return null}
   locked=ranked[0].p;missed=0;return locked.seg;
 }
 const ranked=all.map(p=>({p,score:similarity(p,locked)})).sort((a,b)=>b.score-a.score);
 const best=ranked[0];const close=ranked.length>1&&best.score-ranked[1].score<.10;
 const distance=Math.hypot(best.p.cx-locked.cx,best.p.cy-locked.cy);
 if(best.score<.47||distance>.22||close){
   if(++missed>=5){needReselect=true;targetStatus('Kişi belirsiz · yeniden seçin','#f9b56a')}
   else targetStatus('Kişi doğrulanıyor…','#f9b56a');
   return null;
 }
 locked=best.p;missed=0;return best.p.seg;
}
function composite(seg){
 const w=sourceFrame.width,h=sourceFrame.height;
 if(cut.width!==w||cut.height!==h){cut.width=w;cut.height=h}
 if(mask.width!==seg.width||mask.height!==seg.height){mask.width=seg.width;mask.height=seg.height}
 const id=maskCtx.createImageData(seg.width,seg.height);
 for(let i=0,j=0;i<seg.data.length;i++,j+=4){if(seg.data[i]){id.data[j]=255;id.data[j+1]=255;id.data[j+2]=255;id.data[j+3]=255}}
 maskCtx.putImageData(id,0,0);
 cutCtx.clearRect(0,0,w,h);cutCtx.globalCompositeOperation='source-over';cutCtx.drawImage(sourceFrame,0,0);
 cutCtx.globalCompositeOperation='destination-in';cutCtx.imageSmoothingEnabled=true;cutCtx.save();cutCtx.filter='blur(0.7px)';cutCtx.drawImage(mask,0,0,w,h);cutCtx.restore();cutCtx.globalCompositeOperation='source-over';maskReady=true;
}
async function inference(id){
 if(!active||id!==runId||!model)return;
 try{
   if(video.readyState>=2&&video.videoWidth&&video.videoHeight){
     const q=settingsForQuality();const ratio=video.videoWidth/video.videoHeight;
     const iw=ratio>=1?q.width:Math.round(q.width*ratio),ih=ratio>=1?Math.round(q.width/ratio):q.width;
     if(input.width!==iw||input.height!==ih){input.width=iw;input.height=ih}
     const captureScale=Math.min(1,1280/Math.max(video.videoWidth,video.videoHeight));
     const fw=Math.round(video.videoWidth*captureScale),fh=Math.round(video.videoHeight*captureScale);
     if(sourceFrame.width!==fw||sourceFrame.height!==fh){sourceFrame.width=fw;sourceFrame.height=fh}
     sourceCtx.drawImage(video,0,0,fw,fh);
     inputCtx.drawImage(sourceFrame,0,0,iw,ih);
     const people=await model.segmentMultiPerson(input,{flipHorizontal:false,internalResolution:q.res,segmentationThreshold:.66,maxDetections:6,scoreThreshold:.35,nmsRadius:20,minKeypointScore:.3,refineSteps:q.refine});
     if(!active||id!==runId)return;
     const seg=choosePerson(people);
     maskReady=false;
     if(seg){composite(seg);targetStatus('Ana kişi takipte · '+Math.max(0,people.length-1)+' kişi dışarıda','#41d5a5')}
     else if(!needReselect&&!locked&&people.length===0){targetStatus('Ana kişi aranıyor…')}
     frames++;const now=performance.now();if(now-frameStart>=1000){$('fps').textContent=Math.round(frames*1000/(now-frameStart))+' FPS';frames=0;frameStart=now}
   }
 }catch(e){
   console.error(e);maskReady=false;stopCamera();error('Kişi ayırma işlemi durdu. Daha düşük kaliteyi seçerek yeniden başlatın. Kamera görüntüsü yayına verilmedi.');return;
 }
 if(active&&id===runId)setTimeout(()=>inference(id),0);
}
async function listCameras(){
 try{
   const items=await navigator.mediaDevices.enumerateDevices(),s=$('cameraSelect'),prev=selectedDevice||cameraStream?.getVideoTracks()[0]?.getSettings().deviceId||'';
   s.replaceChildren(new Option('Varsayılan kamera',''));
   items.filter(x=>x.kind==='videoinput').forEach((d,i)=>s.append(new Option(d.label||'Kamera '+(i+1),d.deviceId)));
   if([...s.options].some(o=>o.value===prev))s.value=prev;
 }catch(_){}
}
function updateCameraUI(){
 $('welcome').classList.toggle('hidden',active||starting);
 $('toggleCamera').classList.toggle('active',active);
 $('cameraState').textContent=starting?'Hazırlanıyor':active?'Açık':'Kapalı';
 $('toggleCamera').disabled=starting;
 $('startCamera').disabled=starting;
 $('resetTarget').disabled=!active;
 $('switchCamera').disabled=starting;
 status(starting?'Hazırlanıyor':active?'Kamera aktif':'Kamera kapalı',active);
}
async function startCamera(){
 if(starting||active)return;
 clearError();starting=true;updateCameraUI();showBusy(true,'Kamera izni bekleniyor…');
 try{
   if(!navigator.mediaDevices?.getUserMedia)throw new Error('Kamera erişimi yalnızca HTTPS veya localhost üzerinden kullanılabilir. Sayfayı güvenli bağlantıda açın.');
   const constraints={width:{ideal:1280},height:{ideal:720},frameRate:{ideal:30,max:30}};
   if(selectedDevice)constraints.deviceId={exact:selectedDevice};else constraints.facingMode={ideal:facing};
   cameraStream=await navigator.mediaDevices.getUserMedia({video:constraints,audio:false});
   video.srcObject=cameraStream;await video.play();await listCameras();
   cameraStream.getVideoTracks()[0]?.addEventListener('ended',()=>{if(active){stopCamera();error('Kamera bağlantısı kesildi. Yeniden başlatın.')}});
   targetStatus('Yapay zekâ modeli yükleniyor…');showBusy(true,'Kişi ayırma modeli yükleniyor…');
   await ensureModel();
   clearTarget();active=true;starting=false;showBusy(false);updateCameraUI();targetStatus('Ana kişi aranıyor…');frames=0;frameStart=performance.now();const id=++runId;inference(id);
 }catch(e){
   console.error(e);stopCamera();const errors={NotAllowedError:'Kamera izni verilmedi. Tarayıcının kamera iznini açıp yeniden deneyin.',NotFoundError:'Kullanılabilir bir kamera bulunamadı.',NotReadableError:'Kamera başka bir uygulamada kullanılıyor olabilir.',OverconstrainedError:'Seçilen kamera bulunamadı. Varsayılan kamerayı deneyin.'};
   error(errors[e.name]||e.message||'Kamera başlatılamadı.');targetStatus('Kamera bekleniyor');
 }
}
function stopCamera(){
 ++runId;active=false;starting=false;maskReady=false;cameraStream?.getTracks().forEach(t=>t.stop());cameraStream=null;video.srcObject=null;clearTarget();showBusy(false);$('fps').textContent='— FPS';updateCameraUI();
}
$('startCamera').onclick=startCamera;$('toggleCamera').onclick=()=>active?stopCamera():startCamera();
$('switchCamera').onclick=async()=>{const wasActive=active;selectedDevice='';$('cameraSelect').value='';facing=facing==='user'?'environment':'user';if(wasActive){stopCamera();await startCamera()}else startCamera()};
$('cameraSelect').onchange=async e=>{selectedDevice=e.target.value;if(active){stopCamera();await startCamera()}};
$('resetTarget').onclick=clearTarget;
$('mirror').onclick=()=>{mirror=!mirror;$('mirror').classList.toggle('active',mirror);$('mirrorState').textContent=mirror?'Açık':'Kapalı'};
$('toggleMic').onclick=async()=>{
 if(micStream){micStream.getTracks().forEach(t=>t.stop());micStream=null}
 else try{if(!navigator.mediaDevices?.getUserMedia)throw new Error('Mikrofon için HTTPS gerekli.');micStream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:false})}catch(e){error('Mikrofon açılamadı: '+(e.name==='NotAllowedError'?'izin verilmedi':e.message));return}
 $('toggleMic').classList.toggle('active',!!micStream);$('micState').textContent=micStream?'Açık':'Kapalı';syncStream();
};
function updateRanges(){for(const id of ['scale','posX','posY'])$(id+'Value').textContent=$(id).value+(id==='scale'?'%':'')}
for(const id of ['scale','posX','posY'])$(id).addEventListener('input',updateRanges);
$('resetFrame').onclick=()=>{$('scale').value=100;$('posX').value=0;$('posY').value=0;updateRanges()};
$('aspect').onchange=()=>{
 const portrait=$('aspect').value==='portrait';program.width=portrait?720:1280;program.height=portrait?1280:720;$('stage').classList.toggle('portrait',portrait);$('formatLabel').textContent=portrait?'9:16 · 720 × 1280':'16:9 · 1280 × 720';
};
$('colors').onclick=e=>{const b=e.target.closest('button[data-color]');if(!b)return;bandColor=b.dataset.color;document.querySelectorAll('.swatch').forEach(x=>x.classList.toggle('selected',x===b))};
function getProgramStream(){
 if(!broadcastStream){
   if(!program.captureStream)throw new Error('Bu tarayıcı ayrı pencere çıkışını desteklemiyor. Tam ekran izlemeyi kullanın.');
   broadcastStream=program.captureStream(30);
 }
 syncStream();return broadcastStream;
}
function syncStream(){
 if(!broadcastStream)return;
 const desired=micStream?.getAudioTracks().filter(t=>t.readyState==='live')||[];
 broadcastStream.getAudioTracks().forEach(t=>{if(!desired.includes(t))broadcastStream.removeTrack(t)});
 desired.forEach(t=>{if(!broadcastStream.getAudioTracks().includes(t))broadcastStream.addTrack(t)});
}
window.getEBSProgramStream=getProgramStream;
$('openOutput').onclick=()=>{
 clearError();try{getProgramStream()}catch(e){error(e.message);return}
 if(outputWindow&&!outputWindow.closed){outputWindow.focus();return}
 outputWindow=window.open('output.html','ebsProgram','popup,width=1152,height=680');
 if(!outputWindow)error('Çıkış penceresi engellendi. Tarayıcıda açılır pencerelere izin verin veya tam ekran düğmesini kullanın.');
};
$('fullScreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else if($('stage').requestFullscreen)await $('stage').requestFullscreen();else error('Bu cihazda tam ekran desteklenmiyor. Temiz çıkışı açın.')}catch(e){error('Tam ekran açılamadı.')}};
window.addEventListener('pagehide',()=>{cameraStream?.getTracks().forEach(t=>t.stop());micStream?.getTracks().forEach(t=>t.stop());urls.forEach(u=>URL.revokeObjectURL(u))});
navigator.mediaDevices?.addEventListener?.('devicechange',listCameras);
renderScenes();selectScene(activeScene);listCameras();requestAnimationFrame(render);
