// Reels Studio 5.1: client-side Whisper inference, no inference API.
// External requests are model/library assets only. User audio arrives in postMessage.
let library=null, current=null, currentKey='', busy=false;
const CDN='https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';
const LANG={tr:'turkish',en:'english',ar:'arabic'};
const allowed=new Set(['tiny','base','small']);
const notify=(id,kind,data={})=>self.postMessage({id,kind,...data});
async function runtime(){
  if(!library){
    library=await import(CDN);
    library.env.allowLocalModels=false;
    library.env.allowRemoteModels=true;
    library.env.useBrowserCache=true;
    // GitHub Pages does not require cross-origin isolation.
    if(library.env.backends?.onnx?.wasm){
      library.env.backends.onnx.wasm.numThreads=self.crossOriginIsolated?Math.min(4,navigator.hardwareConcurrency||1):1;
      library.env.backends.onnx.wasm.proxy=false;
    }
  }
  return library;
}
async function model(id,name,device) {
  const key=name+'|'+device;
  if(current&&currentKey===key)return current;
  if(current){try{await current.dispose()}catch(e){}current=null;currentKey=''}
  const {pipeline}=await runtime();
  let last=0;
  const progress_callback=p=>{
    const now=Date.now();if(now-last<180&&p.status==='progress')return;last=now;
    notify(id,'progress',{phase:p.status==='progress'?'download':p.status==='ready'?'ready':'load',file:String(p.file||p.name||'').split('/').pop(),percent:Number.isFinite(p.progress)?Math.max(0,Math.min(100,p.progress)):null});
  };
  // Xenova repositories contain multilingual ONNX models, not .en variants.
  current=await pipeline('automatic-speech-recognition','Xenova/whisper-'+name,{device,dtype:'q8',progress_callback});
  currentKey=key;
  return current;
}
const clip=(x,a,b)=>Math.min(b,Math.max(a,x));
function toCaptions(result,duration,wordMode){
  const rows=Array.isArray(result?.chunks)?result.chunks:[];
  const cues=[];
  const emit=(start,end,text)=>{
    start=clip(Number(start)||0,0,duration);end=clip(Number(end)||0,0,duration);
    text=String(text||'').trim();if(text&&end>start)cues.push({start:+start.toFixed(3),end:+end.toFixed(3),text});
  };
  if(wordMode&&rows.length){
    let g=[],prevEnd=0;
    const flush=()=>{if(!g.length)return;emit(g[0].start,g.at(-1).end,g.map(x=>x.text).join(' ').replace(/\s+([,.!?;:])/g,'$1'));g=[]};
    for(let i=0;i<rows.length;i++){
      const item=rows[i],ts=item.timestamp||[],text=String(item.text||'').trim();
      if(!text)continue;
      const start=Number.isFinite(ts[0])?clip(ts[0],0,duration):prevEnd;
      const next=rows[i+1]?.timestamp?.[0],end=Number.isFinite(ts[1])?clip(ts[1],start,duration):Number.isFinite(next)?clip(next,start,duration):Math.min(duration,start+.65);
      if(end<=start)continue;
      if(g.length&&(start-g.at(-1).end>.8||end-g[0].start>4||g.map(x=>x.text).join(' ').length+text.length>64))flush();
      g.push({start,end,text});prevEnd=end;
      if(/[.!?]$/.test(text)&&g.length>=2)flush();
    }flush();
  }else{
    // Segment timestamps are genuine; splitting a long segment distributes
    // its words approximately within that interval rather than claiming word alignment.
    const list=rows.length?rows:[{timestamp:[0,duration],text:result?.text||''}];
    for(let i=0;i<list.length;i++){
      const ts=list[i].timestamp||[],start=Number.isFinite(ts[0])?clip(ts[0],0,duration):0;
      const next=list[i+1]?.timestamp?.[0],end=Number.isFinite(ts[1])?clip(ts[1],start,duration):Number.isFinite(next)?clip(next,start,duration):duration;
      const words=String(list[i].text||'').trim().split(/\s+/).filter(Boolean);
      if(!words.length||end<=start)continue;
      let begin=0,buf=[];
      for(let k=0;k<words.length;k++){
        buf.push(words[k]);
        const elapsed=(end-start)*(k+1-begin)/words.length;
        if(buf.join(' ').length>=54||elapsed>=3.8||k===words.length-1){
          emit(start+(end-start)*begin/words.length,start+(end-start)*(k+1)/words.length,buf.join(' '));buf=[];begin=k+1;
        }
      }
    }
  }
  return cues.sort((a,b)=>a.start-b.start);
}
self.onmessage=async e=>{
  const m=e.data||{},id=m.id;
  if(m.kind!=='transcribe')return;
  if(busy){notify(id,'error',{message:'Altyazı motoru meşgul.'});return}
  busy=true;
  try{
    if(!allowed.has(m.model)||!(m.samples instanceof Float32Array)||!m.samples.length)throw Error('Geçersiz ses veya model.');
    let device=m.device==='webgpu'?'webgpu':'wasm';
    let engine;
    try{notify(id,'progress',{phase:'load',device});engine=await model(id,m.model,device)}
    catch(err){if(device!=='webgpu')throw err;notify(id,'progress',{phase:'fallback',message:'WebGPU başlatılamadı; CPU ile deneniyor.'});device='wasm';engine=await model(id,m.model,device)}
    const options={task:'transcribe',chunk_length_s:25,stride_length_s:4,return_timestamps:'word',...(LANG[m.language]?{language:LANG[m.language]}:{})};
    const duration=m.samples.length/16000;
    function signalProgress(){notify(id,'progress',{phase:'infer',device})}
    signalProgress();
    let result,wordMode=true;
    try{result=await engine(m.samples,options)}
    catch(err){
      // Retry on CPU when an unsupported WebGPU operator fails during inference.
      if(device==='webgpu'){device='wasm';notify(id,'progress',{phase:'fallback',message:'WebGPU çözümleme hatası; CPU ile devam ediliyor.'});engine=await model(id,m.model,device);signalProgress();try{result=await engine(m.samples,options)}catch(e){wordMode=false;result=await engine(m.samples,{...options,return_timestamps:true})}}
      else{wordMode=false;result=await engine(m.samples,{...options,return_timestamps:true})}
    }
    const captions=toCaptions(result,duration,wordMode);
    if(result?.text?.trim()&&!captions.length)throw Error('Metin bulundu fakat zaman kodu alınamadı.');
    notify(id,'done',{captions,device,timestampMode:wordMode?'word':'segment'});
  }catch(err){notify(id,'error',{message:String(err?.message||err)})}
  finally{busy=false}
};
