// Local color-key processing for flat/near-uniform backgrounds. No network.
export function cornerColor(data,w,h){
 const pts=[0,(w-1)*4,(h-1)*w*4,(w*h-1)*4].map(i=>[data[i],data[i+1],data[i+2],data[i+3]]).filter(p=>p[3]>10);
 if(!pts.length)return '#ffffff';
 // Choose the most representative corner instead of averaging unrelated logo colors.
 const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
 const best=pts.reduce((a,b)=>pts.reduce((n,p)=>n+dist(b,p),0)<pts.reduce((n,p)=>n+dist(a,p),0)?b:a);
 return '#'+best.slice(0,3).map(v=>v.toString(16).padStart(2,'0')).join('');
}
export function hexColor(s){return /^#[0-9a-f]{6}$/i.test(s)?[1,3,5].map(i=>parseInt(s.slice(i,i+2),16)):[255,255,255]}
export function removeBackground(src,w,h,{color='#ffffff',tolerance=45,feather=22,edgeOnly=true}={}){
 const out=new Uint8ClampedArray(src),[r,g,b]=hexColor(color),n=w*h,threshold=Math.max(0,Math.min(442,Number(tolerance)||0)),soft=Math.max(0,Math.min(128,Number(feather)||0));
 const distance=i=>{const p=i*4;return Math.hypot(src[p]-r,src[p+1]-g,src[p+2]-b)};
 function fade(i){const d=distance(i),p=i*4+3;if(src[p]===0)return;if(d<=threshold)out[p]=0;else if(soft&&d<threshold+soft)out[p]=Math.round(src[p]*(d-threshold)/soft)}
 if(!edgeOnly){for(let i=0;i<n;i++)fade(i);return out}
 const visited=new Uint8Array(n),queue=new Int32Array(n);let head=0,tail=0;
 function add(i){if(visited[i])return;visited[i]=1;if(src[i*4+3]===0||distance(i)<=threshold+soft){queue[tail++]=i;fade(i)}}
 for(let x=0;x<w;x++){add(x);add((h-1)*w+x)}for(let y=0;y<h;y++){add(y*w);add(y*w+w-1)}
 while(head<tail){const i=queue[head++],x=i%w;if(x)add(i-1);if(x<w-1)add(i+1);if(i>=w)add(i-w);if(i<n-w)add(i+w)}
 return out;
}
