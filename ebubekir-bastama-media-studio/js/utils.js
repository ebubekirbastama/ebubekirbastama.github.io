export const $=(id)=>document.getElementById(id);
export const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
export const id=()=>crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
export const outputName=(ext)=>'media-'+id().replaceAll('-','').slice(0,16)+'.'+ext;
export const bytes=n=>n>=1024**3?(n/1024**3).toFixed(2)+' GB':n>=1024**2?(n/1024**2).toFixed(1)+' MB':n>=1024?(n/1024).toFixed(1)+' KB':n+' B';
export function time(n){n=Math.max(0,Math.round((Number(n)||0)*1000));const ms=n%1000,s=Math.floor(n/1000)%60,m=Math.floor(n/60000)%60,h=Math.floor(n/3600000);return [h,m,s].map(x=>String(x).padStart(2,'0')).join(':')+'.'+String(ms).padStart(3,'0')}
export function parseTime(v){const s=String(v).trim().replace(',','.');if(!/^\d+(?::\d{1,2}){0,2}(?:\.\d+)?$/.test(s))return NaN;const parts=s.split(':').map(Number);return parts.reduce((a,b)=>a*60+b,0)}
export function mergeRanges(ranges,duration){const valid=ranges.map(r=>({start:clamp(r.start,0,duration),end:clamp(r.end,0,duration)})).filter(r=>r.end-r.start>=.001).sort((a,b)=>a.start-b.start);const out=[];for(const r of valid){if(out.length&&r.start<=out.at(-1).end)out.at(-1).end=Math.max(r.end,out.at(-1).end);else out.push({...r})}return out}
export function keepRanges(ranges,duration){let p=0;const out=[];for(const r of mergeRanges(ranges,duration)){if(r.start-p>=.001)out.push({start:p,end:r.start});p=r.end}if(duration-p>=.001)out.push({start:p,end:duration});return out}
export function validateRanges(items,duration){if(!Array.isArray(items)||!items.length)throw Error('En az bir zaman aralığı ekleyin.');if(items.length>1000)throw Error('Bir çalışmada en fazla 1000 aralık.');return items.map((r,i)=>{const start=parseTime(r.start??r.start_time??r.startTime??r.baslangic),end=parseTime(r.end??r.end_time??r.endTime??r.bitis);if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<=start||duration&&end>duration+.02)throw Error((i+1)+'. aralık geçersiz: başlangıç, bitiş ve medya süresini kontrol edin.');return {start,end:duration?Math.min(end,duration):end}})}
// Reconcile the browser timeline with the actual demuxed media duration.
export function reconcileCutRanges(items,actual,reference=0){
 const parsed=validateRanges(items,0);if(!Number.isFinite(actual)||actual<=0)return parsed;
 const ref=Number(reference)||0,tolerance=.15;
 return parsed.map((r,i)=>{
  // A selector dragged to the end is an endpoint, not an absolute duration.
  // Browser and FFprobe may report different stream/container end times.
  const atEnd=ref>0&&Math.abs(r.end-ref)<=.002;
  const end=atEnd?actual:r.end>actual&&r.end<=actual+tolerance?actual:r.end;
  if(r.start>=actual||end<=r.start||end>actual)throw Error((i+1)+'. aralık geçersiz: kaynak süresi '+time(actual)+'; başlangıç '+time(r.start)+', bitiş '+time(r.end)+'.');
  return {start:r.start,end};
 });
}
export function el(tag,attrs={},...children){const e=document.createElement(tag);for(const [key,v] of Object.entries(attrs)){if(v==null)continue;if(key==='class')e.className=v;else if(key==='text')e.textContent=v;else if(key.startsWith('on'))e.addEventListener(key.slice(2),v);else if(key==='checked')e.checked=!!v;else if(key==='disabled')e.disabled=!!v;else if(key==='value')e.value=v;else if(key==='hidden')e.hidden=!!v;else e.setAttribute(key,v)}for(const c of children.flat())if(c!=null)e.append(c instanceof Node?c:document.createTextNode(String(c)));return e}
export function icons(root=document){for(const e of root.querySelectorAll('[data-icon]')){if(e.querySelector('img.icon'))continue;const i=el('img',{class:'icon',src:'./assets/icons/'+e.dataset.icon+'.svg',alt:'','aria-hidden':'true'});e.prepend(i)}}
export function button(text,icon,action,cls='',attrs={}){return el('button',{type:'button',class:cls,onclick:action,...attrs},icon?el('span',{'data-icon':icon}):null,text)}
export function download(blob,name){const url=URL.createObjectURL(blob),a=el('a',{href:url,download:name});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)}
export function toast(message,error=false){const t=$('toast');t.textContent=String(message);t.className=error?'error':'';t.hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>t.hidden=true,error?9000:4500)}
export function parseSrt(text){const result=[];for(const block of text.replace(/^\uFEFF/,'').replace(/\r/g,'').trim().split(/\n\s*\n/)){const lines=block.split('\n'),i=lines.findIndex(l=>l.includes('-->'));if(i<0)continue;const [a,b]=lines[i].split('-->').map(s=>parseTime(s.trim().split(/\s/)[0]));if(Number.isFinite(a)&&Number.isFinite(b)&&b>a)result.push({start:a,end:b,text:lines.slice(i+1).join(' ').trim()})}return result}
export function toSrt(items){return items.map((s,i)=>(i+1)+'\n'+time(s.start).replace('.',',')+' --> '+time(s.end).replace('.',',')+'\n'+s.text).join('\n\n')+'\n'}
export function parseDictionary(text){const obj=JSON.parse(text);if(!obj||Array.isArray(obj)||typeof obj!=='object'||Object.keys(obj).length>3000)throw Error('Sözlük bir JSON nesnesi olmalı (en fazla 3000 kural).');const result={};for(const [k,v] of Object.entries(obj)){if(!k.trim()||typeof v!=='string'||!v.trim()||k.length>512||v.length>512)throw Error('Sözlükte boş veya geçersiz ifade var.');Object.defineProperty(result,k.trim(),{value:v.trim(),enumerable:true})}return result}
export function correctSegments(raw,rules){
 const pairs=Object.entries(rules).sort((a,b)=>b[0].length-a[0].length),corrections=[];
 if(!pairs.length||!raw.length)return {segments:raw.map(x=>({...x})),corrections};
 const escaped=pairs.map(([k])=>k.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/\s+/g,'\\s+').replace(/[iIİı]/g,'[iIİı]'));
 const re=new RegExp('(?<![\\p{L}\\p{N}_])(?:'+escaped.join('|')+')(?![\\p{L}\\p{N}_])','giu');
 const key=s=>s.toLocaleLowerCase('tr').replace(/ı/g,'i').replace(/\s+/g,' ');
 const map=new Map(pairs.map(([a,b])=>[key(a),b])),segments=[];
 // Correct across adjacent subtitle segments only when silence is at most one second.
 for(let i=0;i<raw.length;){
  let end=i;while(end<raw.length-1&&raw[end+1].start-raw[end].end<=1)end++;
  const block=raw.slice(i,end+1),starts=[];let cursor=0;
  for(const r of block){starts.push(cursor);cursor+=r.text.length+1}
  const joined=block.map(r=>r.text).join(' '),edits=[],links=new Set();
  const indexAt=p=>{let lo=0,hi=starts.length;while(lo+1<hi){const m=(lo+hi)>>1;if(starts[m]<=p)lo=m;else hi=m}return lo};
  for(const m of joined.matchAll(re)){const a=m.index,b=a+m[0].length,replacement=map.get(key(m[0]))??m[0];if(replacement===m[0])continue;const first=indexAt(a),last=indexAt(b-1);edits.push({a,b,replacement});for(let j=first;j<last;j++)links.add(j);corrections.push({start:block[first].start,end:block[last].end,wrong:m[0],correct:replacement})}
  let ei=0;for(let j=0;j<block.length;){let k=j;while(links.has(k))k++;const lo=starts[j],hi=starts[k]+block[k].text.length;let pos=lo,text='';while(ei<edits.length&&edits[ei].a<hi){const e=edits[ei++];text+=joined.slice(pos,e.a)+e.replacement;pos=e.b}text+=joined.slice(pos,hi);segments.push({start:block[j].start,end:block[k].end,text});j=k+1}
  i=end+1;
 }
 return {segments,corrections}
}
