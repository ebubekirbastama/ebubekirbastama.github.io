/* Runs legacy Word extraction off the main UI thread. */
importScripts("vendor/legacy-word.js");
self.onmessage=async ({data})=>{
 try{const text=await extractLegacyWord(data);self.postMessage({ok:true,text})}
 catch(e){self.postMessage({ok:false,error:e?.message||"Klasik Word içeriği okunamadı."})}
};
