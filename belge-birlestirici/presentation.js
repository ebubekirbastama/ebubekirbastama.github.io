"use strict";
/* Merge Open XML presentation packages entirely in the browser.
   Each imported part and its relationships are copied to an isolated package path. */
const PPT_REL="http://schemas.openxmlformats.org/package/2006/relationships";
const PPT_CT="http://schemas.openxmlformats.org/package/2006/content-types";
const PPT_NS="http://schemas.openxmlformats.org/presentationml/2006/main";
const PPT_R="http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const px=(node,name)=>Array.from(node.getElementsByTagNameNS("*",name));
const children=(node,name)=>Array.from(node.childNodes).filter(n=>n.nodeType===1&&n.localName===name);
const xmlParse=text=>{const d=new DOMParser().parseFromString(text,"application/xml");if(d.getElementsByTagName("parsererror").length)throw Error("Sunum XML içeriği geçersiz.");return d};
const xmlText=doc=>new XMLSerializer().serializeToString(doc);
const normalizePart=path=>{const items=[];for(const p of path.replace(/\\/g,"/").split("/")){if(!p||p===".")continue;if(p===".."){if(!items.length)throw Error("Geçersiz sunum parça yolu.");items.pop()}else items.push(p)}return items.join("/")};
const parentPart=part=>part.includes("/")?part.slice(0,part.lastIndexOf("/")):"";
const relPart=part=>(parentPart(part)?parentPart(part)+"/":"")+"_rels/"+part.split("/").pop()+".rels";
const targetPart=(part,target)=>{let t=target.split("#")[0];try{t=decodeURI(t)}catch{}return normalizePart(t.startsWith("/")?t.slice(1):(parentPart(part)?parentPart(part)+"/":"")+t)};
const pptId=node=>node.getAttributeNS(PPT_R,"id")||node.getAttribute("r:id");
async function readPPT(zip,path){const f=zip.file(path);if(!f)throw Error("Sunum parçası eksik: "+path);return xmlParse(await f.async("string"))}
async function mergePresentations(list,onProgress=()=>{}){
 if(list.length<2)throw Error("En az iki sunum seçin.");
 const base=await JSZip.loadAsync(await list[0].arrayBuffer()),main="ppt/presentation.xml",relsName=relPart(main);
 const baseDoc=await readPPT(base,main),baseRels=await readPPT(base,relsName),baseCT=await readPPT(base,"[Content_Types].xml");
 const root=baseDoc.documentElement;
 let slideList=children(root,"sldIdLst")[0];if(!slideList){slideList=baseDoc.createElementNS(PPT_NS,"p:sldIdLst");const anchor=children(root,"sldSz")[0]||children(root,"notesSz")[0]||root.firstChild;root.insertBefore(slideList,anchor)}
 let masterList=children(root,"sldMasterIdLst")[0];if(!masterList){masterList=baseDoc.createElementNS(PPT_NS,"p:sldMasterIdLst");root.insertBefore(masterList,root.firstChild)}
 const relationshipIDs=new Set(px(baseRels,"Relationship").map(x=>x.getAttribute("Id")));
 let rid=1,slideId=Math.max(255,...children(slideList,"sldId").map(n=>Number(n.getAttribute("id"))||255)),masterId=Math.max(2147483647,...children(masterList,"sldMasterId").map(n=>Number(n.getAttribute("id"))||2147483647));
 const addRelationship=(type,target)=>{let id;do{id="rId"+rid++}while(relationshipIDs.has(id));relationshipIDs.add(id);const r=baseRels.createElementNS(PPT_REL,"Relationship");r.setAttribute("Id",id);r.setAttribute("Type",type);r.setAttribute("Target",target);baseRels.documentElement.appendChild(r);return id};
 const addPresentationId=(parent,name,id,value)=>{const element=baseDoc.createElementNS(PPT_NS,"p:"+name);if(value!==null)element.setAttribute("id",String(value));element.setAttributeNS(PPT_R,"r:id",id);parent.appendChild(element)};
 const baseOverrides=new Set(px(baseCT,"Override").map(x=>x.getAttribute("PartName")));
 let nextLayoutId=2147483648;
 // Preserve uniqueness of slide layout IDs across imported masters.
 for(const entry of Object.keys(base.files).filter(x=>/^ppt\/slideMasters\/[^/]+\.xml$/.test(x))){const d=await readPPT(base,entry);for(const n of px(d,"sldLayoutId"))nextLayoutId=Math.max(nextLayoutId,(Number(n.getAttribute("id"))||0)+1)}
 for(let i=1;i<list.length;i++){
  onProgress(Math.round(i/list.length*78),"Sunum aktarılıyor: "+list[i].name);
  await new Promise(r=>setTimeout(r,0));
  const source=await JSZip.loadAsync(await list[i].arrayBuffer());
  const sourceDoc=await readPPT(source,main),sourceRels=await readPPT(source,relsName),sourceCT=await readPPT(source,"[Content_Types].xml");
  const sourceOverride=new Map(px(sourceCT,"Override").map(n=>[normalizePart(n.getAttribute("PartName")),n.getAttribute("ContentType")]));
  const sourceDefault=new Map(px(sourceCT,"Default").map(n=>[n.getAttribute("Extension").toLowerCase(),n.getAttribute("ContentType")]));
  const sourceRelations=new Map(px(sourceRels,"Relationship").map(n=>[n.getAttribute("Id"),n]));
  let prefix="ppt/eb-import-"+i+"/";while(Object.keys(base.files).some(n=>n.startsWith(prefix)))prefix=prefix.slice(0,-1)+"x/";
  const seen=new Set();
  function addContentType(part,type){
   if(!type)return;
   const name="/"+prefix+part;if(baseOverrides.has(name))return;baseOverrides.add(name);
   const n=baseCT.createElementNS(PPT_CT,"Override");n.setAttribute("PartName",name);n.setAttribute("ContentType",type);baseCT.documentElement.appendChild(n);
  }
  async function copyPart(part){
   if(seen.has(part))return;seen.add(part);
   if(seen.size>15000)throw Error("Sunum çok fazla iç parça içeriyor.");
   const file=source.file(part);if(!file)throw Error("Sunum bağlantısı eksik: "+part);
   const type=sourceOverride.get(part)||sourceDefault.get(part.split(".").pop().toLowerCase());addContentType(part,type);
   if(type?.includes("slideMaster+xml")){
    const doc=xmlParse(await file.async("string"));for(const node of px(doc,"sldLayoutId"))node.setAttribute("id",String(nextLayoutId++));base.file(prefix+part,xmlText(doc))
   }else base.file(prefix+part,await file.async("uint8array"));
   const rel=source.file(relPart(part));if(!rel)return;
   const doc=xmlParse(await rel.async("string"));
   for(const relation of px(doc,"Relationship")){
    if(relation.getAttribute("TargetMode")==="External")continue;
    const target=relation.getAttribute("Target");if(!target||target.startsWith("#"))continue;
    const resolved=targetPart(part,target);
    await copyPart(resolved);
    if(target.startsWith("/"))relation.setAttribute("Target","/"+prefix+resolved+(target.includes("#")?"#"+target.split("#")[1]:""));
   }
   base.file(prefix+relPart(part),xmlText(doc));
  }
  async function importList(listName,itemName,dest,kind){
   const sourceList=children(sourceDoc.documentElement,listName)[0];if(!sourceList)return;
   for(const node of children(sourceList,itemName)){
    const rel=sourceRelations.get(pptId(node));if(!rel)throw Error("Sunum ilişkisi bulunamadı.");
    const part=targetPart(main,rel.getAttribute("Target"));await copyPart(part);
    const id=addRelationship(rel.getAttribute("Type"),"../"+prefix+part);
    addPresentationId(dest,itemName,id,kind==="slide"?++slideId:++masterId);
   }
  }
  await importList("sldMasterIdLst","sldMasterId",masterList,"master");
  await importList("sldIdLst","sldId",slideList,"slide");
 }
 base.file(main,xmlText(baseDoc));base.file(relsName,xmlText(baseRels));base.file("[Content_Types].xml",xmlText(baseCT));
 return base.generateAsync({type:"blob",compression:"DEFLATE",mimeType:"application/vnd.openxmlformats-officedocument.presentationml.presentation"},m=>onProgress(80+m.percent*.19,"Sunum dosyası oluşturuluyor..."));
}
