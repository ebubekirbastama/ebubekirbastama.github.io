"use strict";
function extractLegacyDoc(file) {
 return file.arrayBuffer().then(buffer=>new Promise((resolve,reject)=>{
  const worker=new Worker("legacy-worker.js");
  const finish=(callback,value)=>{clearTimeout(timer);worker.terminate();callback(value)};
  const timer=setTimeout(()=>finish(reject,new Error("Eski Word dosyası okunurken zaman aşımı yaşandı.")),20000);
  worker.onmessage=({data})=>data.ok?finish(resolve,data.text):finish(reject,new Error(data.error));
  worker.onerror=()=>finish(reject,new Error("Eski Word okuma motoru çalıştırılamadı."));
  worker.postMessage(buffer,[buffer]);
 }));
}
function parseRTF(input){
 // RTF control groups, Unicode escapes, codepage escapes and common paragraph controls.
 const text=new TextDecoder("windows-1252").decode(input);
 if(!text.trimStart().startsWith("{\\rtf"))throw Error("Geçerli bir RTF belgesi değil.");
 const destinations=new Set(["fonttbl","colortbl","stylesheet","info","pict","object","objdata","datastore","filetbl","listtable","listoverridetable","rsidtbl","generator","header","headerl","headerr","headerf","footer","footerl","footerr","footerf","footnote","annotation","fldinst","themedata","colorschememapping","xmlnstbl","nonshppict","shp","shpinst","shprslt"]);
 const stack=[];let state={skip:false,uc:1,cp:"windows-1252"},fallback=0,result="";
 const append=s=>{if(state.skip)return;if(fallback){fallback--;return}result+=s};
 const decodeBytes=bytes=>{try{return new TextDecoder(state.cp).decode(Uint8Array.from(bytes))}catch{return new TextDecoder("windows-1252").decode(Uint8Array.from(bytes))}};
 for(let i=0;i<text.length;){
  const c=text[i++];
  if(c==="{"){stack.push({...state});continue}
  if(c==="}"){state=stack.pop()||state;fallback=0;continue}
  if(c==="\r"||c==="\n")continue;
  if(c!=="\\"){const code=c.charCodeAt(0);append(code>=128?decodeBytes([input[i-1]]):c);continue}
  if(i>=text.length)break;let n=text[i++];
  if(n==="*" ){state.skip=true;continue}
  if(["\\","{","}"].includes(n)){append(n);continue}
  if(n==="~"){append("\u00a0");continue}if(n==="_"){append("‑");continue}if(n==="-")continue;
  if(n==="'"){const hex=text.slice(i,i+2);i+=2;if(/^[a-f0-9]{2}$/i.test(hex))append(decodeBytes([parseInt(hex,16)]));continue}
  if(!/[a-z]/i.test(n))continue;
  let word=n;while(i<text.length&&/[a-z]/i.test(text[i]))word+=text[i++];
  let num="";if(text[i]==="-")num+=text[i++];while(i<text.length&&/[0-9]/.test(text[i]))num+=text[i++];
  if(text[i]===" ")i++;
  const value=num&&num!=="-"?Number(num):null;
  if(destinations.has(word)){state.skip=true;continue}
  if(word==="bin"&&value>=0){i+=value;continue}
  if(word==="uc"&&value!==null){state.uc=Math.max(0,Math.min(16,value));continue}
  if(word==="ansicpg"&&value!==null){state.cp=value===65001?"utf-8":value===1254?"windows-1254":value===1250?"windows-1250":value===1251?"windows-1251":"windows-1252";continue}
  if(word==="u"&&value!==null){if(!state.skip)result+=String.fromCharCode((value+65536)%65536);fallback=state.uc;continue}
  const symbols={par:"\n",line:"\n",tab:"\t",page:"\n\n",emdash:"—",endash:"–",bullet:"•",lquote:"‘",rquote:"’",ldblquote:"“",rdblquote:"”"};
  if(Object.hasOwn(symbols,word))append(symbols[word]);
 }
 return result.replace(/\u0000/g,"").trim();
}
