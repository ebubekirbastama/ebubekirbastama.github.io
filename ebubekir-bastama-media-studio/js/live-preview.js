import {transitionPlan} from './advanced-engine.js';
import {el,button,time,clamp} from './utils.js';
export function previewSchedule(records,transitions){
 if(!records.length)return {duration:0,boundaries:[],starts:[],lengths:[]};
 const lengths=records.map(r=>Math.max(.01,Number(r.duration)||1)),plan=transitionPlan(records,lengths.map(duration=>({duration})),transitions),starts=[0,...plan.boundaries.map(b=>b.offset)];
 return {...plan,starts,lengths};
}
export function previewAt(plan,t){
 if(!plan.starts.length)return {clips:[],effect:'none',ratio:0};
 t=clamp(t,0,Math.max(0,plan.duration-.001));let i=0;while(i+1<plan.starts.length&&t>=plan.starts[i+1])i++;
 const b=plan.boundaries[i-1],clip={index:i,time:clamp(t-plan.starts[i],0,Math.max(0,plan.lengths[i]-.001))};
 if(i>0&&b.duration&&t<b.offset+b.duration)return {clips:[{index:i-1,time:clamp(t-plan.starts[i-1],0,plan.lengths[i-1]-.001)},clip],effect:b.effect,ratio:clamp((t-b.offset)/b.duration,0,1)};
 return {clips:[clip],effect:'none',ratio:0};
}
export function effectAppearance(effect,p){
 const base={opacity:1,transform:'none',clipPath:'none'},a={...base},b={...base},both={a,b,background:'#080d15'};
 switch(effect){
 case 'fadeblack':case 'fadewhite':both.background=effect==='fadeblack'?'#000':'#fff';a.opacity=p<.5?1-p*2:0;b.opacity=p<.5?0:(p-.5)*2;break;
 case 'wipeleft':b.clipPath='inset(0 0 0 '+(100*(1-p))+'%)';break;
 case 'wiperight':b.clipPath='inset(0 '+(100*(1-p))+'% 0 0)';break;
 case 'slideleft':case 'smoothleft':{const q=effect==='smoothleft'?p*p*(3-2*p):p;a.transform='translateX('+(-q*100)+'%)';b.transform='translateX('+((1-q)*100)+'%)';break}
 case 'slideright':a.transform='translateX('+(p*100)+'%)';b.transform='translateX('+((p-1)*100)+'%)';break;
 case 'circleopen':b.clipPath='circle('+(p*75)+'% at 50% 50%)';break;
 case 'dissolve':case 'fade':b.opacity=p;break;
 default:b.opacity=p;
 }return both;
}
export function mountLivePreview(records,getTransitions){
 const stage=el('div',{class:'live-join-stage',role:'img','aria-label':'Anlık birleştirme önizlemesi'}),status=el('small',{},'Video eklediğinde burada anlık kurgu oynatılır.'),label=el('strong',{},'00:00:00.000'),seek=el('input',{type:'range',min:0,max:1,step:.01,value:0,title:'Birleştirilmiş zaman çizelgesinde gezin'});
 const slots=[0,1].map(()=>({v:el('video',{preload:'auto',playsinline:'',class:'live-join-video'}),index:-1,url:null,pending:false}));slots.forEach(s=>stage.append(s.v));
 let plan=previewSchedule(records,getTransitions()),clock=0,running=false,raf=0,last=0,disposed=false;
 function pauseSlot(s){s.v.pause();s.v.muted=true;}
 function load(s,i){if(s.index===i)return false;pauseSlot(s);if(s.url)URL.revokeObjectURL(s.url);s.index=i;s.url=URL.createObjectURL(records[i].blob);s.v.src=s.url;s.pending=false;s.v.load();return true;}
 function position(s,clip,play){const v=s.v,changed=load(s,clip.index),target=clip.time;v.hidden=false;const set=()=>{if(Number.isFinite(v.duration)&&Math.abs(v.currentTime-target)>(play?.22:.025))try{v.currentTime=Math.min(target,Math.max(0,v.duration-.001))}catch{}};
  if(changed&&v.readyState===0)v.addEventListener('loadedmetadata',()=>{if(s.index===clip.index)set()},{once:true});else set();
  if(play&&v.paused&&!s.pending){s.pending=true;try{Promise.resolve(v.play()).catch(()=>{}).finally(()=>s.pending=false)}catch{s.pending=false}}else if(!play)v.pause();
 }
 function paint(){if(disposed)return;const at=previewAt(plan,clock);seek.max=plan.duration||1;seek.value=clock;label.textContent=time(clock)+' / '+time(plan.duration);
  const active=new Set(at.clips.map(c=>c.index%2));for(const [i,s] of slots.entries())if(!active.has(i)){pauseSlot(s);s.v.hidden=true}
  const style=effectAppearance(at.effect,at.ratio);stage.style.background=style.background;
  for(const [n,c] of at.clips.entries()){const s=slots[c.index%2],v=s.v;position(s,c,running);Object.assign(v.style,at.clips.length===1?{opacity:1,transform:'none',clipPath:'none',zIndex:1}:{...(n?style.b:style.a),zIndex:n+1});v.muted=false;v.volume=at.clips.length===1?1:n?at.ratio:1-at.ratio}
  if(at.clips.length===1){const next=at.clips[0].index+1;if(next<records.length){const s=slots[next%2];if(s.index!==next)load(s,next);s.v.hidden=true;s.v.muted=true}}
  status.textContent=at.clips.length===2?'Geçiş: '+(at.effect==='none'?'Düz kesim':at.effect)+' · '+Math.round(at.ratio*100)+'%':at.clips.length?'Klip '+(at.clips[0].index+1)+' / '+records.length+' · '+records[at.clips[0].index].name:'Video seçin.';
 }
 function tick(now){if(!running||disposed)return;const at=previewAt(plan,clock),ready=at.clips.every(c=>{const v=slots[c.index%2].v;return v.readyState===undefined||v.readyState>=2&&!v.seeking});if(ready)clock=Math.min(plan.duration,clock+Math.min(.1,(now-last)/1000));last=now;paint();if(clock>=plan.duration)pause();else raf=requestAnimationFrame(tick)}
 function pause(reset=false){running=false;cancelAnimationFrame(raf);for(const s of slots)pauseSlot(s);if(reset)clock=0;paint()}
 function play(at){if(!plan.duration)return;if(Number.isFinite(at))clock=clamp(at,0,plan.duration);else if(clock>=plan.duration-.001)clock=0;cancelAnimationFrame(raf);running=true;last=performance.now();paint();raf=requestAnimationFrame(tick)}
 function refresh(){plan=previewSchedule(records,getTransitions());clock=clamp(clock,0,plan.duration);paint()}
 function previewBoundary(key){refresh();const i=records.slice(0,-1).findIndex((r,i)=>r.id+'>'+records[i+1].id===key);if(i>=0)play(Math.max(0,plan.boundaries[i].offset-.35))}
 seek.oninput=()=>{pause();clock=+seek.value;paint()};slots.forEach(s=>s.v.addEventListener('error',()=>{if(!disposed&&s.index>=0&&!s.v.hidden){pause();status.textContent='Tarayıcının oynatamadığı kaynak. İsteğe bağlı hızlı dosya önizlemesini kullanın.'}}));
 refresh();
 return {element:el('div',{class:'live-preview-block'},stage,label,seek,el('div',{class:'row'},button('Anlık oynat','play',()=>play(),'primary'),button('Duraklat',null,()=>pause(),'secondary'),button('Durdur',null,()=>pause(true),'secondary')),status),refresh,previewBoundary,pause,dispose(){disposed=true;running=false;cancelAnimationFrame(raf);for(const s of slots){pauseSlot(s);s.v.removeAttribute('src');s.v.load();if(s.url)URL.revokeObjectURL(s.url)}}};
}
