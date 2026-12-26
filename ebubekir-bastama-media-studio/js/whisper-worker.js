import {getModel,modelURL} from './model-catalog.js';
import {openModelCache,getModelStatus} from './model-cache.js';
import {loadRuntimeWasm} from './runtime-cache.js';
let transcriber=null,device=null,runtimeLoaded=false;
self.onmessage=async({data:m})=>{try{
 if(m.type==='load'){
  const model=getModel(m.model),cache=await openModelCache();
  const status=await getModelStatus(model,cache);
  if(!status.ready)throw Error('Model dosyaları eksik. Altyazı ekranından modeli indirin.');
  const {pipeline,env}=await import('../vendor/transformers/transformers.min.js');
  // The application owns the download. Inference only reads the pinned, verified
  // file set from Cache Storage; never silently fetch model weights again.
  env.allowRemoteModels=false;env.allowLocalModels=true;
  env.localModelPath=new URL('../__model_cache__/',import.meta.url).href;
  env.useBrowserCache=false;env.useCustomCache=true;
  env.customCache={match:async key=>{const exact=await cache.match(key);if(exact)return exact;const file=model.files.find(f=>String(key).endsWith('/'+model.id+'/'+f.path));return file?cache.match(modelURL(model,file)):undefined},put:async()=>{throw Error('Model indirme işlemi yalnızca model yöneticisi tarafından yapılır.')}};
  if(!runtimeLoaded){
   const wasm=await loadRuntimeWasm('onnx',{onProgress:(done,total,source)=>self.postMessage({type:'notice',message:source==='cache'?'Altyazı motoru önbellekten yükleniyor…':'Altyazı motoru CDN üzerinden yükleniyor · '+Math.round(done/total*100)+'%'})});
   env.backends.onnx.wasm.wasmBinary=new Uint8Array(await wasm.arrayBuffer());
  }
  env.backends.onnx.wasm.wasmPaths={mjs:new URL('../vendor/transformers/ort-wasm-simd-threaded.jsep.mjs',import.meta.url).href};
  env.backends.onnx.wasm.numThreads=1;env.backends.onnx.wasm.proxy=false;
  const options={dtype:model.dtype,revision:model.revision,local_files_only:true,progress_callback:p=>self.postMessage({type:'progress',status:p.status,file:p.file,progress:p.progress,loaded:p.loaded,total:p.total})};
  device=m.device==='webgpu'?'webgpu':'wasm';if(device==='webgpu'){if(!navigator.gpu)throw Error('WebGPU desteklenmiyor.');const adapter=await navigator.gpu.requestAdapter();if(!adapter)throw Error('WebGPU adaptörü bulunamadı.');}
  transcriber=await pipeline('automatic-speech-recognition',model.id,{...options,device,session_options:{enableCpuMemArena:false,enableMemPattern:false}});
  runtimeLoaded=true;env.backends.onnx.wasm.wasmBinary=undefined;
  self.postMessage({type:'ready',device});
 }else if(m.type==='audio'){
  if(!transcriber)throw Error('Model yüklenmedi.');
  const result=await transcriber(new Float32Array(m.buffer),{language:'turkish',task:'transcribe',return_timestamps:true,chunk_length_s:24,stride_length_s:2,num_beams:1});
  self.postMessage({type:'result',result});
 }
}catch(e){self.postMessage({type:'error',message:String(e?.message||e)})}};
