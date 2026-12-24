'use strict';
const $=id=>document.getElementById(id), clips=[];
let selected=null, busy=false, cancelled=false, sequence=false, previewId=null, playSerial=0, dragId=null, output=null, engine=null, noticeTimer, viewMode='source', previewMuted=false, seekDragging=false, previewFailed=false;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>{if(!Number.isFinite(n))return '—';n=Math.max(0,Math.floor(n));return [Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(x=>String(x).padStart(2,'0')).join(':').replace(/^00:/,'')};
const size=n=>n>=1073741824?(n/1073741824).toFixed(2)+' GB':(n/1048576).toFixed(n>10485760?0:1)+' MB';
const dur=c=>Math.max(0,(c.end??c.duration??0)-c.start);
const get=id=>clips.find(c=>c.id===id);
const ident=()=>globalThis.crypto?.randomUUID?.()||String(Date.now())+Math.random();
const cleanName=s=>(s.trim().replace(/[^\p{L}\p{N}_. -]/gu,'_').replace(/^\.+/,'').replace(/\.mp4$/i,'')||'birlestirilmis-video')+'.mp4';
function toast(msg,error=false){$('notice').textContent=msg;$('notice').className=error?'error':'';$('notice').hidden=false;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('notice').hidden=true,6500)}
function setBusy(on){busy=on;document.body.classList.toggle('busy',on);for(const el of document.querySelectorAll('main input,main select,main button,#files,#addTop'))if(!['cancel','helpInstall'].includes(el.id))el.disabled=on;$('cancel').hidden=!on;renderList();updateControls()}
function updateControls(){const v=$('preview'),ready=!!previewId&&!previewFailed&&v.readyState>=1;
 $('render').disabled=busy||clips.length===0;$('clear').disabled=busy||!clips.length;$('playAll').disabled=busy||!clips.length;$('stopPreview').disabled=busy||!previewId;$('sortName').disabled=busy||clips.length<2;$('reverse').disabled=busy||clips.length<2;
 for(const id of ['playPause','seek','mutePreview','fullscreen','markStart','markEnd'])$(id).disabled=busy||!ready;
 $('resetTrim').disabled=busy||!get(previewId);$('trimbar').hidden=!get(previewId);$('sourceView').disabled=busy||!previewId||previewId==='result';$('outputView').disabled=busy||!previewId||previewId==='result';
 $('watchResult').disabled=busy||!output;
}
function renderList(){
 $('clips').innerHTML=clips.length?clips.map((c,i)=>`<article class="clip ${c.id===selected?'selected':''}" data-id="${c.id}" draggable="${!busy}">
  <div class="clipHeader"><span class="grip" title="Sürükle">⠿</span><span class="number">${i+1}</span><img class="clipThumb" src="${c.thumb||'icons/icon-192.png'}" alt=""><div class="clipTitle" title="${esc(c.file.name)}" data-action="preview"><strong>${esc(c.file.name)}</strong><small>${c.duration!=null?fmt(c.duration):'Süre render sırasında okunur'} · ${c.width?c.width+'×'+c.height:'Boyut otomatik'} · ${size(c.file.size)}</small></div><div class="clipBtns"><button title="Önizle" data-action="preview">▶</button><button title="Yukarı taşı" data-action="up" ${i===0?'disabled':''}>↑</button><button title="Aşağı taşı" data-action="down" ${i===clips.length-1?'disabled':''}>↓</button><button title="Kaldır" class="remove" data-action="remove">×</button></div></div>
  <div class="clipFields"><label>Başlangıç (sn)<input type="number" data-field="start" min="0" step="0.1" value="${c.start}" ${c.duration!=null?'max="'+c.duration+'"':''}></label><label>Bitiş (sn)<input type="number" data-field="end" min="0.01" step="0.1" value="${c.end??''}" placeholder="${c.duration!=null?c.duration.toFixed(2):'Video sonu'}" ${c.duration!=null?'max="'+c.duration+'"':''}></label><label>Ses (%)<input type="number" data-field="volume" min="0" max="200" step="5" value="${c.volume}"></label></div>
 </article>`).join(''):'<div class="placeholder">Henüz birleştirme listesi boş.</div>';
 if(busy)document.querySelectorAll('#clips button,#clips input').forEach(el=>el.disabled=true);
 renderTimeline();updateControls();refreshFrame();
}
function renderTimeline(){
 $('timeline').innerHTML=clips.length?clips.map((c,i)=>`<div class="piece ${c.id===selected?'active':''}" style="flex-grow:${Math.max(1,dur(c))}" data-id="${c.id}" title="${esc(c.file.name)}"><strong>${i+1}. ${esc(c.file.name)}</strong><span>${c.duration!=null||c.end!=null?fmt(dur(c)):'—'}</span></div>`).join(''):'<span>Videoların zaman çizelgesi burada görünecek.</span>';
 $('clipCount').textContent=clips.length;$('totalTime').textContent=fmt(clips.reduce((s,c)=>s+dur(c),0))+(clips.some(c=>c.duration==null&&c.end==null)?' + ?':'');$('totalSize').textContent=size(clips.reduce((s,c)=>s+c.file.size,0));
}
function loadMeta(c){
 const v=document.createElement('video');v.preload='metadata';v.muted=true;v.playsInline=true;v.src=c.url;
 const finish=()=>{v.removeAttribute('src');v.load()};
 const timeout=setTimeout(finish,12000);
 v.onerror=()=>{clearTimeout(timeout);finish()};
 v.onloadedmetadata=()=>{if(!get(c.id)){clearTimeout(timeout);finish();return}if(Number.isFinite(v.duration)&&v.duration>0){c.duration=v.duration;c.width=v.videoWidth;c.height=v.videoHeight;refreshFrame();if(!document.activeElement?.closest('#clips input'))renderList();else renderTimeline()}try{v.currentTime=Math.min(v.duration/2,.4)}catch{clearTimeout(timeout);finish()}};
 v.onseeked=()=>{try{if(v.videoWidth&&v.videoHeight&&get(c.id)){const canvas=document.createElement('canvas');canvas.width=160;canvas.height=Math.max(1,Math.round(160*v.videoHeight/v.videoWidth));canvas.getContext('2d').drawImage(v,0,0,canvas.width,canvas.height);c.thumb=canvas.toDataURL('image/jpeg',.72);if(!document.activeElement?.closest('#clips input'))renderList()}}catch{}finally{clearTimeout(timeout);finish()}};
}
function addFiles(files){
 if(busy)return;let added=0;
 for(const f of files){if(!f.type.startsWith('video/')&&!/\.(mp4|mov|mkv|webm|avi|mxf|mts|m2ts|ts|flv|wmv|m4v|mpg|mpeg|3gp|ogv)$/i.test(f.name))continue;const c={id:ident(),file:f,url:URL.createObjectURL(f),start:0,end:null,volume:100,duration:null,width:0,height:0};clips.push(c);loadMeta(c);added++}
 if(!added){toast('Geçerli bir video dosyası seç.',true);return}if(!selected){selected=clips[0].id;showClip(selected,false)}renderList();toast(added+' video eklendi.');
}
function setPreviewView(mode){viewMode=mode;$('sourceView').setAttribute('aria-pressed',String(mode==='source'));$('outputView').setAttribute('aria-pressed',String(mode==='output'));refreshFrame()}
function refreshFrame(){
 const stage=$('stage'),frame=$('previewFrame'),v=$('preview');
 if(!previewId||previewFailed){frame.hidden=true;$('frameBadge').textContent='—';return}
 frame.hidden=false;
 const c=get(previewId),source=[v.videoWidth||c?.width||0,v.videoHeight||c?.height||0];
 let dims=source,fit='contain';
 if(viewMode==='output'&&previewId!=='result'){const first=clips[0];const r=$('resolution').value;dims=r==='first'?[first?.width||source[0],first?.height||source[1]]:r.split('x').map(Number);fit=$('fit').value==='stretch'?'fill':$('fit').value}
 const w=dims[0]||16,h=dims[1]||9,ratio=w/h;
 const stageW=stage.clientWidth,stageH=stage.clientHeight;
 if(stageW&&stageH){const fw=Math.min(stageW,stageH*ratio);frame.style.width=fw+'px';frame.style.height=(fw/ratio)+'px'}
 v.style.objectFit=fit;
 $('frameBadge').textContent=dims[0]&&dims[1]?dims[0]+' × '+dims[1]+(Math.abs(ratio-9/16)<.01?' · 9:16':Math.abs(ratio-16/9)<.01?' · 16:9':Math.abs(ratio-1)<.01?' · 1:1':''):'—';
}
function previewSound(){const c=get(previewId),v=$('preview');v.volume=Math.min(1,(c?.volume??100)/100);v.muted=previewMuted||(previewId!=='result'&&($('audio').value==='mute'||c?.volume===0));$('mutePreview').textContent=v.muted?'🔇':'🔊'}
function syncTransport(){const v=$('preview'),c=get(previewId);$('previewTime').textContent=fmt(v.currentTime)+' / '+fmt(c?.duration??v.duration);if(!seekDragging){$('seek').max=Number.isFinite(v.duration)&&v.duration>0?v.duration:1;$('seek').value=Number.isFinite(v.currentTime)?v.currentTime:0}
 $('playPause').textContent=v.paused?'▶':'Ⅱ';$('playPause').ariaLabel=v.paused?'Oynat':'Duraklat';updateControls()}
function stopPlay(reset=false){sequence=false;playSerial++;const v=$('preview');v.pause();if(reset&&v.readyState>=1)try{v.currentTime=get(previewId)?.start??0}catch{}$('previewMode').textContent=previewId==='result'?'Sonuç':'Klip';syncTransport()}
function showClip(id,play=false,seq=false){
 const c=get(id);if(!c)return;
 if(!seq)stopPlay();selected=id;previewId=id;previewFailed=false;const v=$('preview');const serial=++playSerial;v.pause();v.hidden=false;$('empty').hidden=true;$('previewWarning').hidden=true;$('previewFrame').hidden=false;$('previewLabel').textContent=c.file.name;$('previewMode').textContent=seq?'Sıralı önizleme':'Klip';
 const ready=()=>{if(serial!==playSerial)return;try{v.currentTime=c.start;previewSound();refreshFrame();syncTransport();if(play)v.play().catch(()=>toast('Oynatmak için oynat düğmesine bas.'))}catch{}};
 if(v.getAttribute('src')!==c.url){v.addEventListener('loadedmetadata',ready,{once:true});v.src=c.url;v.load()}else if(v.readyState>=1)ready();else v.addEventListener('loadedmetadata',ready,{once:true});
 refreshFrame();renderList();
}
function advance(){if(!sequence)return;const idx=clips.findIndex(c=>c.id===previewId);if(idx>=0&&idx<clips.length-1)showClip(clips[idx+1].id,true,true);else stopPlay()}
$('preview').addEventListener('loadedmetadata',()=>{refreshFrame();syncTransport();previewSound()});
$('preview').addEventListener('resize',refreshFrame);
$('preview').addEventListener('timeupdate',()=>{const v=$('preview'),c=get(previewId);syncTransport();if(sequence&&c&&(c.end??c.duration)!=null&&v.currentTime>=(c.end??c.duration)-.04)advance()});
$('preview').addEventListener('ended',()=>{advance();syncTransport()});
for(const event of ['play','pause','volumechange'])$('preview').addEventListener(event,syncTransport);
$('preview').addEventListener('error',()=>{if(!previewId)return;previewFailed=true;$('previewWarning').hidden=false;refreshFrame();if(sequence){toast('Önizlenemeyen klip atlandı.');advance()}else stopPlay()});
$('playAll').onclick=()=>{if(clips.length){sequence=true;showClip(clips[0].id,true,true)}};
$('stopPreview').onclick=()=>stopPlay(true);
$('preview').addEventListener('click',()=>{if(!busy&&previewId&&!previewFailed)$('playPause').click()});
$('playPause').onclick=()=>{const v=$('preview');if(v.paused){v.play().catch(()=>toast('Video oynatılamadı.',true))}else v.pause()};
$('mutePreview').onclick=()=>{previewMuted=!previewMuted;previewSound()};
$('fullscreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else if($('stage').requestFullscreen)await $('stage').requestFullscreen();else if($('preview').webkitEnterFullscreen)$('preview').webkitEnterFullscreen();else toast('Tam ekran bu tarayıcıda desteklenmiyor.')}catch{toast('Tam ekran açılamadı.',true)}};
$('seek').addEventListener('input',()=>{seekDragging=true;const v=$('preview');if(v.readyState>=1)v.currentTime=Number($('seek').value);$('previewTime').textContent=fmt(Number($('seek').value))+' / '+fmt(v.duration)});
$('seek').addEventListener('change',()=>{seekDragging=false;syncTransport()});
$('sourceView').onclick=()=>setPreviewView('source');$('outputView').onclick=()=>setPreviewView('output');
$('resolution').addEventListener('change',refreshFrame);$('fit').addEventListener('change',refreshFrame);$('audio').addEventListener('change',previewSound);
window.addEventListener('resize',refreshFrame);document.addEventListener('fullscreenchange',refreshFrame);
if('ResizeObserver' in window)new ResizeObserver(refreshFrame).observe($('stage'));
function mark(field){const c=get(previewId),v=$('preview');if(!c||v.readyState<1)return;const t=Math.round(v.currentTime*100)/100;if(field==='start'){if(t>=(c.end??c.duration??v.duration)-.01)return toast('Başlangıç bitişten önce olmalı.',true);c.start=t}else{if(t<=c.start)return toast('Bitiş başlangıçtan sonra olmalı.',true);c.end=Math.min(c.duration??v.duration,t)}renderList()}
$('markStart').onclick=()=>mark('start');$('markEnd').onclick=()=>mark('end');$('resetTrim').onclick=()=>{const c=get(previewId);if(c){c.start=0;c.end=null;renderList()}};
function resetPreview(){stopPlay();previewId=null;previewFailed=false;$('preview').removeAttribute('src');$('preview').load();$('preview').hidden=true;$('previewFrame').hidden=true;$('previewWarning').hidden=true;$('empty').hidden=false;$('previewLabel').textContent='Henüz video eklenmedi';$('previewTime').textContent='00:00 / 00:00';$('frameBadge').textContent='—';$('seek').value=0}
function remove(id){const idx=clips.findIndex(c=>c.id===id);if(idx<0)return;const c=clips[idx];if(previewId===id)resetPreview();clips.splice(idx,1);URL.revokeObjectURL(c.url);if(selected===id){selected=clips[Math.min(idx,clips.length-1)]?.id??null;if(selected)showClip(selected)}renderList();refreshFrame()}
function move(id,delta){const i=clips.findIndex(c=>c.id===id),j=i+delta;if(i<0||j<0||j>=clips.length)return;[clips[i],clips[j]]=[clips[j],clips[i]];renderList()}
$('clips').onclick=e=>{const a=e.target.closest('[data-action]'),row=e.target.closest('.clip');if(busy||!a||!row)return;const id=row.dataset.id;switch(a.dataset.action){case'preview':showClip(id);break;case'up':move(id,-1);break;case'down':move(id,1);break;case'remove':remove(id);break}};
$('clips').addEventListener('change',e=>{const field=e.target.dataset.field,row=e.target.closest('.clip');if(!field||!row)return;const c=get(row.dataset.id);if(!c)return;let n=e.target.value===''?null:Number(e.target.value);if(n!==null&&!Number.isFinite(n)){renderList();return}if(field==='volume'){c.volume=Math.min(200,Math.max(0,n??100));if(c.id===previewId)previewSound()}if(field==='start')c.start=Math.max(0,Math.min(n??0,(c.end??c.duration??Infinity)-.01));if(field==='end')c.end=n===null?null:Math.min(c.duration??Infinity,Math.max(c.start+.01,n));renderList()});
$('clips').addEventListener('dragstart',e=>{if(busy||e.target.tagName==='INPUT')return;const row=e.target.closest('.clip');if(row){dragId=row.dataset.id;e.dataTransfer.setData('text/plain',dragId);e.dataTransfer.effectAllowed='move'}});
$('clips').addEventListener('dragover',e=>{if(dragId){e.preventDefault();e.target.closest('.clip')?.classList.add('drop')}});
$('clips').addEventListener('dragleave',e=>e.target.closest('.clip')?.classList.remove('drop'));
$('clips').addEventListener('drop',e=>{if(!dragId)return;e.preventDefault();const target=e.target.closest('.clip')?.dataset.id,from=clips.findIndex(c=>c.id===dragId),to=clips.findIndex(c=>c.id===target);if(from>=0&&to>=0&&from!==to)clips.splice(to,0,clips.splice(from,1)[0]);dragId=null;renderList()});
$('clips').addEventListener('dragend',()=>{dragId=null;document.querySelectorAll('.clip.drop').forEach(x=>x.classList.remove('drop'))});
$('timeline').onclick=e=>{const p=e.target.closest('.piece');if(!busy&&p)showClip(p.dataset.id)};
$('sortName').onclick=()=>{clips.sort((a,b)=>a.file.name.localeCompare(b.file.name,'tr',{numeric:true}));renderList()};
$('reverse').onclick=()=>{clips.reverse();renderList()};
$('clear').onclick=()=>{if(!busy&&confirm('Tüm videolar ve ayarlar listesini temizlemek istiyor musun?')){for(const c of [...clips])remove(c.id);clearResult();toast('Birleştirme listesi temizlendi.')}};
for(const id of ['addTop','addEmpty','addList'])$(id).onclick=()=>$('files').click();
$('files').onchange=e=>{addFiles(e.target.files);e.target.value=''};
document.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();$('stage').classList.add('dragover')}});
document.addEventListener('dragleave',e=>{if(!e.relatedTarget)$('stage').classList.remove('dragover')});
document.addEventListener('drop',e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();$('stage').classList.remove('dragover');addFiles(e.dataTransfer.files)}});
function config(){return {filename:cleanName($('filename').value),resolution:$('resolution').value,fit:$('fit').value,fps:Number($('fps').value),quality:Number($('quality').value),preset:$('preset').value,audio:$('audio').value,clips:clips.map(c=>({start:c.start,end:c.end,volume:c.volume,duration:c.duration,width:c.width,height:c.height}))}}
function updateProgress(p,stage,detail=''){const n=Math.round(Math.max(0,Math.min(100,p)));$('progress').value=n;$('percent').textContent=n+'%';$('status').textContent=stage;$('detail').textContent=detail}
function clearResult(){if(output){if(previewId==='result'){resetPreview();if(selected)showClip(selected)}URL.revokeObjectURL(output.url);output=null}$('download').removeAttribute('href');$('result').hidden=true}
function complete(url,filename,bytes){output={url,filename,bytes};$('download').href=url;$('download').download=filename;$('resultInfo').textContent=filename+(bytes?' · '+size(bytes):'');$('result').hidden=false;updateProgress(100,'Render tamamlandı','Video indirmeye hazır.');toast('Birleştirme tamamlandı.')}
$('watchResult').onclick=()=>{if(!output)return;stopPlay();previewId='result';previewFailed=false;setPreviewView('source');$('preview').src=output.url;$('preview').hidden=false;$('previewFrame').hidden=false;$('previewWarning').hidden=true;$('empty').hidden=true;$('previewLabel').textContent=output.filename;$('previewMode').textContent='Sonuç';$('preview').load();$('preview').play().catch(()=>{});updateControls()};
function ensure(){if(cancelled)throw Error('Render iptal edildi.')}
function filter(o,w,h){const sc=o.fit==='cover'?`scale=${w}:${h}:force_original_aspect_ratio=increase:force_divisible_by=2,crop=${w}:${h}`:o.fit==='stretch'?`scale=${w}:${h}`:`scale=${w}:${h}:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:black`;return 'scale=trunc(iw*if(gt(sar\\,0)\\,sar\\,1)/2)*2:ih,setsar=1,'+sc+',setsar=1,fps='+o.fps+',format=yuv420p'}
function dimensions(o,first){if(o.resolution!=='first')return o.resolution.split('x').map(Number);return [Math.max(2,Math.round(first.width/2)*2),Math.max(2,Math.round(first.height/2)*2)]}
const CDN=[
 {name:'jsdelivr',root:'https://cdn.jsdelivr.net/npm/'},
 {name:'unpkg',root:'https://unpkg.com/'}
];
async function browserEngine(){
 let last;
 for(const cdn of CDN){
  let timer,ff;
  try{
   ensure();const lib=cdn.root+'@ffmpeg/ffmpeg@0.12.15/dist/esm',core=cdn.root+'@ffmpeg/core@0.12.10/dist/esm';
   const {FFmpeg}=await Promise.race([import(lib+'/index.js'),new Promise((_,rej)=>timer=setTimeout(()=>rej(Error('Motor bağlantısı zaman aşımına uğradı.')),20000))]);clearTimeout(timer);ensure();
   ff=new FFmpeg();engine=ff;const worker=new URL(cdn.name==='unpkg'?'./ffmpeg-worker-fallback.js':'./ffmpeg-worker.js',document.baseURI);
   await Promise.race([ff.load({classWorkerURL:worker.href,coreURL:core+'/ffmpeg-core.js',wasmURL:core+'/ffmpeg-core.wasm'}),new Promise((_,rej)=>timer=setTimeout(()=>rej(Error('Motor yükleme zaman aşımına uğradı.')),90000))]);ensure();return ff;
  }catch(e){last=e;try{ff?.terminate()}catch{}engine=null;ensure();updateProgress(1,'Render motoru hazırlanıyor…','Alternatif motor bağlantısı deneniyor.')}
  finally{clearTimeout(timer)}
 }
 throw Error('FFmpeg yüklenemedi. İnternet bağlantısını kontrol et ve yeniden dene. '+(last?.message||''));
}
async function ffExec(ff,args,callback){let lines=[];const log=({message})=>{lines.push(message);if(lines.length>120)lines.shift()};const prog=({progress})=>{if(Number.isFinite(progress))callback?.(Math.max(0,Math.min(.99,progress)))};ff.on('log',log);ff.on('progress',prog);try{ensure();let code=await ff.exec(args);ensure();if(code!==0)throw Error('FFmpeg: '+lines.slice(-6).join(' ').slice(-650));return lines.join('\n')}finally{ff.off('log',log);ff.off('progress',prog)}}
async function probe(ff,path){const name='/probe.json';try{await ff.deleteFile(name)}catch{};await ff.ffprobe(['-v','error','-show_streams','-show_format','-of','json','-o',name,path]);ensure();let data;try{data=JSON.parse(await ff.readFile(name,'utf8'));await ff.deleteFile(name)}catch{throw Error('Video bilgileri okunamadı.')}const video=data.streams?.find(x=>x.codec_type==='video'&&!x.disposition?.attached_pic);if(!video)throw Error('Geçerli video akışı bulunamadı.');let width=Number(video.width),height=Number(video.height);let sar=String(video.sample_aspect_ratio||'1:1').split(':').map(Number);if(sar[0]>0&&sar[1]>0)width*=sar[0]/sar[1];const rotation=Number(video.side_data_list?.find(x=>x.rotation!=null)?.rotation??video.tags?.rotate??0);if(Math.abs(Math.round(rotation))%180===90)[width,height]=[height,width];const vd=Number(video.duration),fd=Number(data.format?.duration),d=Number.isFinite(vd)&&vd>0?vd:fd;return {width,height,duration:Number.isFinite(d)&&d>0?d:null,audio:data.streams.some(x=>x.codec_type==='audio')}}
async function prepareInput(ff,c,i){
 const filename='input_'+i+(c.file.name.match(/\.[a-zA-Z0-9]{1,8}$/)?.[0]||'.video');
 // WORKERFS avoids copying the source video into the WASM heap where available.
 try{await ff.createDir('/input');const mounted=await ff.mount('WORKERFS',{blobs:[{name:filename,data:c.file}]},'/input');if(!mounted)throw Error('WorkerFS unavailable');return {path:'/input/'+filename,mounted:true}}catch{try{await ff.unmount('/input')}catch{}try{await ff.deleteDir('/input')}catch{}}
 await ff.writeFile('/'+filename,new Uint8Array(await c.file.arrayBuffer()));return {path:'/'+filename,mounted:false}
}
async function releaseInput(ff,input){if(input.mounted){await ff.unmount('/input');await ff.deleteDir('/input')}else await ff.deleteFile(input.path)}
async function browserRender(o){
 updateProgress(1,'FFmpeg motoru hazırlanıyor…','İlk kullanımda FFmpeg motorunun indirilmesi biraz sürebilir.');
 if(clips.some(c=>c.file.size>1900*1024*1024))throw Error('Tek bir video 1,9 GB üzerinde. Tarayıcı bellek sınırı nedeniyle daha küçük kaynaklar kullan.');
 const ff=await browserEngine();let dims,parts=[];
 for(let i=0;i<clips.length;i++){
  ensure();const c=clips[i],out='/part_'+i+'.mp4';updateProgress(4+90*i/clips.length,'Klip '+(i+1)+' / '+clips.length,'Dosya hazırlanıyor: '+c.file.name);
  const input=await prepareInput(ff,c,i);ensure();
  try{
   const probed=await probe(ff,input.path);if(!dims)dims=dimensions(o,probed);
   if(!dims.every(x=>Number.isFinite(x)&&x>0))throw Error('Geçersiz çıktı çözünürlüğü.');
   const maxEnd=probed.duration??c.duration;const end=c.end==null?maxEnd:Math.min(c.end,maxEnd??c.end);
   const duration=end!=null?end-c.start:null;
   if(duration!=null&&duration<=0)throw Error(c.file.name+': geçersiz kesim aralığı.');
   const keep=o.audio!=='mute',hasAudio=probed.audio&&c.volume>0;
   const args=['-hide_banner','-y','-ss',String(c.start),'-i',input.path];
   if(keep&&!hasAudio)args.push('-f','lavfi','-i','anullsrc=r=48000:cl=stereo');
   // Without an explicit end, preserve the full source video rather than
   // clipping to rounded browser-reported duration.
   if(c.end!=null&&duration!=null)args.push('-t',String(duration));
   args.push('-map','0:V:0','-vf',filter(o,...dims),'-c:v','libx264','-preset',o.preset,'-crf',String(o.quality),'-pix_fmt','yuv420p','-threads','1','-video_track_timescale','60000');
   if(keep){args.push('-map',hasAudio?'0:a:0':'1:a:0','-af',hasAudio?'aresample=48000,volume='+c.volume/100+',apad':'anull','-c:a','aac','-ar','48000','-ac','2','-b:a','192k','-shortest')}else args.push('-an');
   args.push('-map_metadata','-1','-map_chapters','-1',out);
   await ffExec(ff,args,x=>updateProgress(4+90*(i+x)/clips.length,'Klip '+(i+1)+' / '+clips.length,'Render: '+c.file.name));
   const normalized=await probe(ff,out);parts.push({out,duration:normalized.duration});
  }finally{if(!cancelled)await releaseInput(ff,input).catch(()=>{})}
 }
 ensure();updateProgress(95,'Klipler birleştiriliyor…','MP4 dosyası hazırlanıyor.');
 await ff.writeFile('/concat.txt',new TextEncoder().encode(parts.map(p=>"file '"+p.out+"'"+(p.duration?"\nduration "+p.duration.toFixed(9):"")).join('\n')+'\n'));
 await ffExec(ff,['-hide_banner','-y','-f','concat','-safe','0','-i','/concat.txt','-c','copy','-movflags','+faststart','/output.mp4']);ensure();
 for(const p of parts)await ff.deleteFile(p.out).catch(()=>{});
 const result=await ff.readFile('/output.mp4');if(!result.byteLength)throw Error('Boş çıktı oluştu.');const blob=new Blob([result],{type:'video/mp4'});complete(URL.createObjectURL(blob),o.filename,blob.size)
}
$('render').onclick=async()=>{if(busy||!clips.length)return;stopPlay();clearResult();cancelled=false;setBusy(true);$('progressBox').hidden=false;try{await browserRender(config())}catch(e){const msg=cancelled?'Render iptal edildi.':e.message||String(e);updateProgress(0,cancelled?'İptal edildi':'Render başarısız',msg);toast(msg,!cancelled)}finally{try{engine?.terminate()}catch{}engine=null;setBusy(false)}};
$('cancel').onclick=()=>{cancelled=true;try{engine?.terminate()}catch{}updateProgress(0,'İptal ediliyor…')};
window.addEventListener('beforeunload',e=>{if(busy){e.preventDefault();e.returnValue=''}});
renderList();
