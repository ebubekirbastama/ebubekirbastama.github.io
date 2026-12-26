import {codec,mime} from './engine.js';
import {clamp,bytes} from './utils.js';
export const EFFECTS=[['none','Düz kesim'],['fade','Yumuşak geçiş'],['fadeblack','Siyaha geçiş'],['fadewhite','Beyaza geçiş'],['wipeleft','Sola silme'],['wiperight','Sağa silme'],['slideleft','Sola kaydır'],['slideright','Sağa kaydır'],['circleopen','Dairesel açılış'],['dissolve','Çözülme'],['smoothleft','Akıcı kaydırma']];
export const THEMES=[{id:'clean',name:'Sade',color:'101724',gap:0,border:0},{id:'news',name:'Haber · Turkuaz',color:'19ACBD',gap:8,border:8},{id:'paper',name:'Açık stüdyo',color:'E8E9ED',gap:12,border:12},{id:'cinema',name:'Sinema',color:'101010',gap:24,border:24},{id:'violet',name:'Mor stüdyo',color:'6652A3',gap:12,border:12}];
const sec=x=>Number(x).toFixed(4),even=x=>Math.max(2,Math.floor(x/2)*2);
function guard(width,height,duration,settings={}){const estimate=duration*(width*height>=1920*1080?950000:420000);if(!settings.largeOverride&&estimate>Math.min(1.25*1024**3,(globalThis.navigator?.deviceMemory||4)*160*1024**2))throw Error('Tahmini çıktı bellek sınırına yakın ('+bytes(estimate)+'). Daha düşük çözünürlük veya kısa video seçin.')}
const vid=(i,w,h,d,fit='contain')=>`[${i}:V:0]scale=${w}:${h}:force_original_aspect_ratio=${fit==='cover'?'increase':'decrease'}:force_divisible_by=2,${fit==='cover'?`crop=${w}:${h}`:`pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2`},setsar=1,fps=30,format=yuv420p,tpad=stop_mode=clone:stop_duration=${sec(d)},trim=duration=${sec(d)},settb=AVTB,setpts=PTS-STARTPTS`;
const aud=(i,m,d)=>m.audio?`[${i}:a:0]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,apad,atrim=duration=${sec(d)},asetpts=PTS-STARTPTS`:`anullsrc=r=48000:cl=stereo,atrim=duration=${sec(d)},asetpts=PTS-STARTPTS`;
export function transitionPlan(records,metas,transitions={}){
 let duration=metas[0].duration;const boundaries=[];
 for(let i=1;i<records.length;i++){const key=records[i-1].id+'>'+records[i].id;const t=transitions[key]||{};const effect=EFFECTS.some(([id])=>id===t.effect)?t.effect:'none';const max=Math.max(0,Math.min(metas[i-1].duration,metas[i].duration)/2-.02);const d=effect==='none'||max<.05?0:Math.min(max,Math.max(.05,Number(t.duration)||.5));boundaries.push({effect:d?effect:'none',duration:d,offset:duration-d});duration+=metas[i].duration-d}
 return {duration,boundaries};
}
export async function joinStudio(engine,records,opts,settings={}){
 if(records.length<2)throw Error('En az iki video seçin.');if(records.length>30)throw Error('Bellek güvenliği için bir kurguda en fazla 30 video.');
 return engine.mount(records,async paths=>{
 const metas=[];for(const p of paths)metas.push(await engine.probe(p));if(metas.some(m=>!m.video))throw Error('Birleştirilecek tüm dosyalar video olmalı.');
 const height=[360,480,720,1080].includes(+opts.height)?+opts.height:720,width=even(height*16/9),{duration,boundaries}=transitionPlan(records,metas,opts.transitions);guard(width,height,duration,settings);
 const g=[];metas.forEach((m,i)=>{g.push(vid(i,width,height,m.duration)+'[v'+i+']',aud(i,m,m.duration)+'[a'+i+']')});
 let v='v0',a='a0';for(let i=1;i<metas.length;i++){const t=boundaries[i-1],nv='vv'+i,na='aa'+i;if(t.effect==='none'){g.push(`[${v}][${a}][v${i}][a${i}]concat=n=2:v=1:a=1[cv${i}][${na}]`,`[cv${i}]fps=30,format=yuv420p,settb=AVTB,setpts=PTS-STARTPTS[${nv}]`)}else{g.push(`[${v}][v${i}]xfade=transition=${t.effect}:duration=${sec(t.duration)}:offset=${sec(t.offset)}[xf${i}]`,`[xf${i}]format=yuv420p,settb=AVTB[${nv}]`,`[${a}][a${i}]acrossfade=d=${sec(t.duration)}:c1=tri:c2=tri[${na}]`)}v=nv;a=na}
 await engine.exec([...paths.flatMap(p=>['-i',p]),'-filter_complex_threads','1','-filter_complex',g.join(';'),'-map','['+v+']','-map','['+a+']','-t',sec(duration),...codec('mp4',opts.mode),'joined.mp4'],{duration,label:'Klipler ve geçişler işleniyor…'});
 return {blob:await engine.take('joined.mp4','video/mp4'),ext:'mp4',duration,method:'Zaman çizelgesi · '+boundaries.filter(t=>t.duration).length+' geçiş',meta:{width,height}};
 });
}
export function reactionGeometry(opts){
 const h=opts.vertical?([720,1080,1920].includes(+opts.height)?+opts.height:1280):([480,720,1080].includes(+opts.height)?+opts.height:720),w=even(opts.vertical?h*9/16:h*16/9),height=even(h),theme=THEMES.find(t=>t.id===opts.theme)||THEMES[0];
 const scale=(opts.vertical?w:height)/720,margin=even(theme.border*scale),gap=even(theme.gap*scale),b=theme.border?margin:0,g=theme.gap?gap:0;
 const cellW=opts.vertical?w-2*b:even((w-2*b-g)/2),cellH=opts.vertical?even((height-2*b-g)/2):height-2*b;
 return {w,h:height,cellW,cellH,b,g,theme};
}
export function reactionDuration(own,target,policy='longest'){
 return policy==='shortest'?Math.min(own,target):policy==='own'?own:policy==='target'?target:Math.max(own,target);
}
export function reactionPlayback(opts,targetDuration){
 const mode=['hold','loop','stop'].includes(opts.targetEnd)?opts.targetEnd:'hold';
 const freeze=opts.freezeEnabled?clamp(Number(opts.freezeAt)||0,0,Math.max(0,targetDuration-1/30)):null;
 const mute=opts.muteEnabled?Math.max(0,Number(opts.muteAt)||0):null;
 return {mode,freeze,mute};
}
export function reactionPosition(t,targetDuration,opts={}){
 const {mode,freeze,mute}=reactionPlayback(opts,targetDuration),elapsed=Math.max(0,t),frozen=freeze!==null&&elapsed>=freeze;
 const ended=elapsed>=targetDuration,blank=!frozen&&mode==='stop'&&ended;
 const at=frozen?freeze:mode==='loop'&&targetDuration>0?elapsed%targetDuration:Math.min(elapsed,Math.max(0,targetDuration-1/30));
 return {time:at,play:!frozen&&!blank&&!(ended&&mode!=='loop'),blank,muted:frozen||blank||(mute!==null&&elapsed>=mute)||(ended&&mode!=='loop')};
}
function targetVideo(w,h,d,opts,m){
 const {mode,freeze}=reactionPlayback(opts,m.duration);
 const fit=opts.fit==='cover',norm=`[1:V:0]scale=${w}:${h}:force_original_aspect_ratio=${fit?'increase':'decrease'}:force_divisible_by=2,${fit?`crop=${w}:${h}`:`pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2`},setsar=1,fps=30,format=yuv420p`;
 // Stop presents a black cell; freeze or hold repeats the last decoded picture.
 const before=freeze!==null?`,trim=duration=${sec(freeze+1/30)}`:'';
 const pad=freeze===null&&mode==='stop'?'add:color=black':'clone';
 return norm+before+`,tpad=stop_mode=${pad==='clone'?'clone':'add'}:stop_duration=${sec(d)}${pad==='clone'?'':':color=black'},trim=duration=${sec(d)},settb=AVTB,setpts=PTS-STARTPTS`;
}
function targetAudio(m,d,opts){
 const {freeze,mute}=reactionPlayback(opts,m.duration),cut=Math.min(d,freeze??d,mute??d);
 if(!m.audio||cut<=0)return `anullsrc=r=48000:cl=stereo,atrim=duration=${sec(d)},asetpts=PTS-STARTPTS`;
 return `[1:a:0]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=duration=${sec(cut)},apad,atrim=duration=${sec(d)},asetpts=PTS-STARTPTS`;
}
export async function renderReaction(engine,records,opts,settings={}){
 if(records.length!==2)throw Error('İki ayrı video seçin.');
 return engine.mount(records,async paths=>{
 const ms=[await engine.probe(paths[0]),await engine.probe(paths[1])];if(ms.some(m=>!m.video))throw Error('İki kaynak da video olmalı.');
 const duration=reactionDuration(ms[0].duration,ms[1].duration,opts.durationPolicy);
 const {w,h,cellW,cellH,b,g,theme}=reactionGeometry(opts);guard(w,h,duration,settings);
 const playback=reactionPlayback(opts,ms[1].duration);
 const order=opts.swap?[1,0]:[0,1],x1=b,y1=b,x2=opts.vertical?b:b+cellW+g,y2=opts.vertical?b+cellH+g:b;
 const graph=[vid(0,cellW,cellH,duration,opts.fit)+'[v0]',targetVideo(cellW,cellH,duration,opts,ms[1])+'[v1]',`color=c=0x${theme.color}:s=${w}x${h}:r=30:d=${sec(duration)}[bg]`,`[bg][v${order[0]}]overlay=${x1}:${y1}:shortest=1[mid]`,`[mid][v${order[1]}]overlay=${x2}:${y2}:shortest=1[v]`];
 if(opts.audio==='both'){graph.push(aud(0,ms[0],duration)+'[a0]',targetAudio(ms[1],duration,opts)+'[a1]','[a0][a1]amix=inputs=2:duration=longest:normalize=1[a]')}else if(opts.audio!=='mute'){graph.push((opts.audio==='target'?targetAudio(ms[1],duration,opts):aud(0,ms[0],duration))+'[a]')}
 const maps=['-map','[v]',...(opts.audio==='mute'?['-an']:['-map','[a]'])];
 const inputs=['-i',paths[0],...(playback.mode==='loop'&&playback.freeze===null?['-stream_loop','-1']:[]),'-i',paths[1]];
 await engine.exec([...inputs,'-filter_complex_threads','1','-filter_complex',graph.join(';'),...maps,'-t',sec(duration),...codec('mp4',opts.mode),'reaction.mp4'],{duration,label:'İki videolu stüdyo kompozisyonu işleniyor…'});
 return {blob:await engine.take('reaction.mp4','video/mp4'),ext:'mp4',duration,method:(opts.vertical?'Dikey · 9:16':'Yatay · 16:9')+' · '+(playback.freeze!==null?'Dondur':playback.mode==='loop'?'Döngü':playback.mode==='stop'?'Bitince dur':'Son kareyi tut')+(playback.mute!==null?' · '+playback.mute+' sn sonra sessiz':''),meta:{width:w,height:h}};
 });
}
export async function optimizeLossless(engine,source,settings={}){
 const ext=source.name.split('.').pop().toLowerCase();if(!/^(mp4|mov|mkv|webm|avi|m4v|ts|mpg|mpeg|wmv|flv|3gp)$/.test(ext))throw Error('Bu kapsayıcıda kayıpsız boyut optimizasyonu desteklenmiyor.');
 if(source.blob.size>Math.min(1.2*1024**3,(globalThis.navigator?.deviceMemory||4)*160*1024**2)&&!settings.largeOverride)throw Error('Dosya kayıpsız optimizasyon için bellek sınırına yakın.');
 return engine.mount([source],async([path])=>{const m=await engine.probe(path),out='optimized.'+ext;try{await engine.exec(['-i',path,'-map','0','-c','copy',...(['mp4','mov','m4v'].includes(ext)?['-movflags','+faststart']:[]),out],{duration:m.duration,label:'Kapsayıcı kayıpsız düzenleniyor…'});const blob=await engine.take(out,mime(ext));const smaller=blob.size<source.blob.size;return {blob:smaller?blob:source.blob,ext,duration:m.duration,method:smaller?'Kayıpsız akış kopyası · '+bytes(source.blob.size-blob.size)+' daha küçük':'Kayıpsız mod · daha küçük sonuç oluşmadı, orijinal korundu'}}catch(e){engine.check();return {blob:source.blob,ext,duration:m.duration,method:'Kapsayıcı uyumsuz · orijinal korundu (kayıp yok)'}}});
}
export const FRAME_FORMATS=[['png','PNG · kayıpsız'],['jpg','JPEG'],['webp','WebP'],['bmp','BMP'],['tiff','TIFF'],['gif','GIF'],['tga','TGA'],['ppm','PPM'],['pgm','PGM'],['pbm','PBM'],['pam','PAM'],['jp2','JPEG 2000'],['qoi','QOI'],['pcx','PCX'],['apng','APNG'],['ico','ICO · 256 px'],['pdf','PDF · tek sayfa']];
export async function jpegPdf(blob,width,height){
 const encoder=new TextEncoder(),pieces=[],offsets=[0];let pos=0;const push=s=>{const a=typeof s==='string'?encoder.encode(s):s;pieces.push(a);pos+=a.byteLength};const object=(n,body)=>{offsets[n]=pos;push(n+' 0 obj\n');for(const b of body)push(b);push('\nendobj\n')};
 const jpeg=new Uint8Array(await blob.arrayBuffer()),w=Math.min(width,1440),h=w*height/width,content=`q ${w.toFixed(3)} 0 0 ${h.toFixed(3)} 0 0 cm /Im0 Do Q\n`;
 push('%PDF-1.4\n');object(1,['<< /Type /Catalog /Pages 2 0 R >>']);object(2,['<< /Type /Pages /Kids [3 0 R] /Count 1 >>']);object(3,[`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w.toFixed(3)} ${h.toFixed(3)}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`]);object(4,[`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,jpeg,'\nendstream']);object(5,[`<< /Length ${encoder.encode(content).length} >>\nstream\n`,content,'endstream']);const xref=pos;push('xref\n0 6\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');return new Blob(pieces,{type:'application/pdf'});
}
export async function captureFrame(engine,source,opts){return engine.mount([source],async([path])=>{const m=await engine.probe(path);if(!m.video)throw Error('Video seçin.');const ext=opts.frame.format;if(!FRAME_FORMATS.some(([e])=>e===ext))throw Error('Desteklenmeyen kare biçimi.');const actual=ext==='pdf'?'jpg':ext,out='frame.'+actual;await engine.exec(['-ss',sec(clamp(opts.frame.at,0,Math.max(0,m.duration-.05))),'-i',path,'-map','0:V:0','-frames:v','1',...(actual==='jpg'?['-q:v','2']:actual==='webp'?['-lossless','1']:actual==='ico'?['-vf','scale=256:256:force_original_aspect_ratio=decrease,pad=256:256:(ow-iw)/2:(oh-ih)/2','-c:v','png','-pix_fmt','rgba']:[]),out],{label:'Kare yakalanıyor…'});let blob=await engine.take(out,mime(actual));if(ext==='pdf')blob=await jpegPdf(blob,m.width,m.height);return {blob,ext,duration:0,method:'Kare yakalama · '+ext.toUpperCase()}})}

export async function convertStill(engine,source,format){
 if(!FRAME_FORMATS.some(([f])=>f===format)||format==='pdf')throw Error('Bu kare dönüşümü desteklenmiyor.');
 const out='snapshot.'+format;return engine.mount([source],async([path])=>{
 await engine.exec(['-i',path,'-frames:v','1',...(format==='jpg'?['-q:v','2']:format==='webp'?['-lossless','1']:format==='ico'?['-vf','scale=256:256:force_original_aspect_ratio=decrease,pad=256:256:(ow-iw)/2:(oh-ih)/2','-c:v','png','-pix_fmt','rgba']:[]),out],{label:'Kare çıktı biçimine dönüştürülüyor…'});
 return {blob:await engine.take(out,mime(format)),ext:format,duration:0,method:'Bağlantıdan kare · '+format.toUpperCase()};
 });
}
