const DB='media-studio-v5';let promise;
function db(){return promise??=new Promise((resolve,reject)=>{if(!indexedDB){reject(Error('IndexedDB desteklenmiyor.'));return}const req=indexedDB.open(DB,1);req.onupgradeneeded=()=>{for(const name of ['files','results','config'])if(!req.result.objectStoreNames.contains(name))req.result.createObjectStore(name,{keyPath:'id'})};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}
async function run(store,mode,fn){const d=await db();return new Promise((resolve,reject)=>{const tx=d.transaction(store,mode);let req;try{req=fn(tx.objectStore(store))}catch(e){reject(e);return}tx.oncomplete=()=>resolve(req.result);tx.onerror=()=>reject(tx.error||req.error);tx.onabort=()=>reject(tx.error||Error('Depolama işlemi iptal edildi.'))})}
export const all=store=>run(store,'readonly',s=>s.getAll());
export const get=(store,id)=>run(store,'readonly',s=>s.get(id));
export const put=(store,value)=>run(store,'readwrite',s=>s.put(value));
export const remove=(store,id)=>run(store,'readwrite',s=>s.delete(id));
export const clear=store=>run(store,'readwrite',s=>s.clear());
export async function space(){try{return await navigator.storage.estimate()}catch{return {}}}
