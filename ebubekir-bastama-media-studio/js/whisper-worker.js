import {getModel} from './model-catalog.js';
import {openModelCache,getModelStatus} from './model-cache.js';
let transcriber=null,device=null;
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
  env.customCache={match:key=>cache.match(key),put:async()=>{throw Error('Model indirme işlemi yalnızca model yöneticisi tarafından yapılır.')}};
  env.backends.onnx.wasm.wasmPaths=new URL('../vendor/transformers/',import.meta.url).href;
  env.backends.onnx.wasm.numThreads=1;env.backends.onnx.wasm.proxy=false;
  const options={dtype:model.dtype,revision:model.revision,local_files_only:true,progress_callback:p=>self.postMessage({type:'progress',status:p.status,file:p.file,progress:p.progress,loaded:p.loaded,total:p.total})};
  device=m.device==='webgpu'&&navigator.gpu?'webgpu':'wasm';
  try{transcriber=await pipeline('automatic-speech-recognition',model.id,{...options,device})}catch(e){if(device!=='webgpu')throw e;self.postMessage({type:'notice',message:'WebGPU kullanılamadı; CPU/WASM ile deneniyor.'});device='wasm';transcriber=await pipeline('automatic-speech-recognition',model.id,{...options,device})}
  self.postMessage({type:'ready',device});
 }else if(m.type==='audio'){
  if(!transcriber)throw Error('Model yüklenmedi.');
  const result=await transcriber(new Float32Array(m.buffer),{language:'turkish',task:'transcribe',return_timestamps:true,chunk_length_s:25,stride_length_s:4});
  self.postMessage({type:'result',result});
 }
}catch(e){self.postMessage({type:'error',message:String(e?.message||e)})}};
