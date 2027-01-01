/* Reels Studio V5.2 tracking logic. No network or user media leaves the page. */
(function(root){
'use strict';
const time=n=>Math.round(Math.max(0,Number(n)||0)*1000)/1000;
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
const manual=p=>p?.origin!=='auto';
const inside=(r,t)=>t>=r.start-1e-7&&(r.end==null||t<r.end-1e-7);
function clean(raw={},duration=Infinity){
 if(!raw||typeof raw!=='object')raw={};const max=Number.isFinite(duration)?Math.max(0,duration):Infinity;
 const finite=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=max;
 const ranges=(arr,allowOpen)=>Array.isArray(arr)?arr.slice(0,20000).flatMap(r=>{
  if(!r||!finite(r.start))return[];const start=time(r.start);
  if(r.end!=null&&!finite(r.end))return[];const end=r.end==null?null:time(r.end);
  return end==null&&!allowOpen||end!=null&&end<=start?[]:[{start,end}];
 }).sort((a,b)=>a.start-b.start):[];
 const resumes=Array.isArray(raw.resumes)?[...new Set(raw.resumes.filter(finite).map(time))].sort((a,b)=>a-b).slice(0,20000):[];
 const targets=Array.isArray(raw.targets)?raw.targets.slice(0,2000).flatMap(p=>p&&finite(p.time)&&Number.isFinite(p.x)&&Number.isFinite(p.y)?[{time:time(p.time),x:clamp(p.x,0,1),y:clamp(p.y,0,1)}]:[]).sort((a,b)=>a.time-b.time):[];
 return {holds:ranges(raw.holds,true),ranges:ranges(raw.ranges,false),resumes,targets,manualBase:raw.manualBase===true};
}
function pointMeta(p){return {origin:manual(p)?'manual':'auto',...(p?.locked===true?{locked:true}:{}),...(p?.sceneCut===true?{sceneCut:true}:{}),...(['face','body','center','boundary'].includes(p?.detector)?{detector:p.detector}:{})}}
function hold(state,t){
 t=time(t);const s=clean(state),end=s.resumes.find(x=>x>t)??null;
 // Keep one hold per manual anchor. Overlapping holds are valid and resume closes all active ones.
 s.holds=s.holds.filter(r=>Math.abs(r.start-t)>.0005);s.holds.push({start:t,end});s.holds.sort((a,b)=>a.start-b.start);return s;
}
function resume(state,t){
 t=time(t);const s=clean(state);s.resumes=[...new Set([...s.resumes,t])].sort((a,b)=>a-b);
 s.holds=s.holds.flatMap(r=>inside(r,t)?t>r.start?[{start:r.start,end:t}]:[]:[r]);return s;
}
function moveHold(state,from,to){
 const s=clean(state),has=s.holds.some(r=>Math.abs(r.start-from)<.0005);
 s.holds=s.holds.filter(r=>Math.abs(r.start-from)>.0005);return has?hold(s,to):s;
}
function removeHold(state,t){const s=clean(state);s.holds=s.holds.filter(r=>Math.abs(r.start-t)>.0005);return s}
function suppress(p,state){return !manual(p)&&!p.locked&&state.holds.some(r=>inside(r,p.time))}
function protect(p,state){return manual(p)||p.locked||state.ranges.some(r=>inside(r,p.time))||state.holds.some(r=>inside(r,p.time))}
function effective(points,state,base,duration=Infinity){
 const s=clean(state,duration),out=points.filter(p=>!suppress(p,s)).map(p=>({...p})).sort((a,b)=>a.time-b.time);
 const close=[...new Set(s.holds.filter(r=>r.end!=null&&r.end<=duration).map(r=>r.end))].sort((a,b)=>a-b);
 // Guard the end of a hold: the next smooth automatic keyframe must not start interpolating before resume.
 for(const end of close){
  if(s.holds.some(r=>inside(r,end)))continue;const t=time(end-.001);
  if(out.some(p=>Math.abs(p.time-t)<.0005))continue;
  const previous=out.filter(p=>p.time<=t).at(-1)||base;
  if(previous)out.push({time:t,mx:previous.mx,my:previous.my,ms:previous.ms,transition:'step',origin:'auto',detector:'boundary',virtual:true});
  out.sort((a,b)=>a.time-b.time);
 }
 return out;
}
function merge(old,generated,state,from=0,duration=Infinity){
 const s=clean(state,duration),preserved=old.filter(p=>p.time<from-1e-7||p.time>=duration||protect(p,s));
 const byTime=new Map(preserved.map(p=>[time(p.time),{...p}]));
 for(const p of generated){
  const t=time(p.time);
  if(t<from-1e-7||t>=duration||byTime.has(t)||s.manualBase&&t===0||s.holds.some(r=>inside(r,t))||s.ranges.some(r=>inside(r,t)))continue;
  byTime.set(t,{...p,time:t,origin:'auto',locked:false});
 }
 return [...byTime.values()].sort((a,b)=>a.time-b.time)
}
function signature(data){
 // Downsampled RGB values + 4-bin RGB histograms. No identifying/biometric embeddings.
 const n=data.length/4,px=new Float32Array(n*3),hist=new Float32Array(12);
 for(let i=0,c=0;i<data.length;i+=4){for(let k=0;k<3;k++){const v=data[i+k]/255;px[c++]=v;hist[k*4+Math.min(3,Math.floor(v*4))]+=1/(n*3)}}
 return {px,hist}
}
function sceneScore(a,b){
 if(!a||!b||a.px.length!==b.px.length)return 0;let pixel=0,h=0;
 for(let i=0;i<a.px.length;i++)pixel+=Math.abs(a.px[i]-b.px[i]);
 for(let i=0;i<a.hist.length;i++)h+=Math.abs(a.hist[i]-b.hist[i]);
 return .72*pixel/a.px.length+.28*h/2;
}
function choose(candidates,previous,target,forceTarget=false){
 if(!candidates.length)return null;const anchor=target||previous;
 if(anchor){
  const d=p=>Math.hypot(p.x-anchor.x,p.y-anchor.y)+(!forceTarget&&p.detector==='body'?.025:0);
  const sorted=[...candidates].sort((a,b)=>d(a)-d(b));return sorted[0];
 }
 // On a new camera reset to prominent centrally located subject; no identity inference.
 return [...candidates].sort((a,b)=>(Math.sqrt(b.w*b.h)-.1*Math.abs(b.x-.5))-(Math.sqrt(a.w*a.h)-.1*Math.abs(a.x-.5)))[0]
}
function poseCandidate(landmarks){
 if(!Array.isArray(landmarks)||landmarks.length<13)return null;
 const valid=(p,min=.35)=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&(p.visibility==null||p.visibility>=min)&&(p.presence==null||p.presence>=min)&&p.x>=-.08&&p.x<=1.08&&p.y>=-.08&&p.y<=1.08;
 const avg=arr=>({x:arr.reduce((n,p)=>n+p.x,0)/arr.length,y:arr.reduce((n,p)=>n+p.y,0)/arr.length});
 const shoulder=[landmarks[11],landmarks[12]].filter(p=>valid(p));
 const head=[0,2,5,7,8].map(i=>landmarks[i]).filter(p=>valid(p,.40));
 const body=[11,12,23,24].map(i=>landmarks[i]).filter(p=>valid(p));
 if(!shoulder.length&&!head.length)return null;
 const area=body.length>=2?body:shoulder.length?shoulder:head;
 const xs=area.map(p=>p.x),ys=area.map(p=>p.y),w=Math.max(.05,Math.max(...xs)-Math.min(...xs)),h=Math.max(.05,Math.max(...ys)-Math.min(...ys));
 const p=head.length?avg(head):avg(shoulder);
 // If head isn't visible, aim slightly above shoulder line, not at legs.
 return {x:clamp(p.x,0,1),y:clamp(p.y-(head.length?0:Math.max(.035,w*.42)),0,1),w:Math.min(1,w),h:Math.min(1,Math.max(h,w*.7)),detector:'body'}
}
const core={time,clean,manual,inside,pointMeta,hold,resume,moveHold,removeHold,suppress,protect,effective,merge,signature,sceneScore,choose,poseCandidate};
if(typeof module!=='undefined'&&module.exports)module.exports=core;else root.ReelsTrackingCore=core;
})(typeof globalThis!=='undefined'?globalThis:this);
