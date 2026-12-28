"use strict";
const $=id=>document.getElementById(id);
const icon=name=>'<svg aria-hidden="true"><use href="#i-'+name+'"/></svg>';
const config={
 excel:{ext:"xlsx xls xlsm xlsb csv tsv ods",note:"Excel, CSV ve ODS dosyalarınızı yükleyin.",formats:[["xlsx","Excel (.xlsx)"],["csv","CSV (.csv)"],["ods","OpenDocument (.ods)"]],modes:[["rows","Satırları alt alta ekle"],["sheets","Her sayfayı ayrı tut"]],hint:"Satır birleştirme veri değerlerini kullanır. Ayrı sayfa modu temel formülleri taşıyabilir."},
 word:{ext:"doc docx docm dot dotx dotm odt rtf txt",note:"Word ve OpenDocument belgelerinizi yükleyin.",formats:[["docx","Word (.docx)"],["txt","Düz metin (.txt)"]],modes:[["pages","Her belge yeni sayfadan"],["continuous","Aralıksız birleştir"]],hint:"DOCX temel stilleri ve tabloları; DOC ve RTF yalnızca metinleri aktarır. Karmaşık düzen değişebilir."},
 pdf:{ext:"pdf",note:"Birleştirmek istediğiniz PDF belgelerini yükleyin.",formats:[["pdf","PDF (.pdf)"]],modes:[["ordered","Seçilen sırayla"]],hint:"Orijinal PDF sayfaları seçilen sırayla aktarılır."},
 presentation:{ext:"pptx",note:"Birleştirmek istediğiniz PowerPoint (.pptx) sunumlarını yükleyin.",formats:[["pptx","PowerPoint (.pptx)"]],modes:[["ordered","Sunum sırasına göre"]],hint:"Slaytlar düzenlenebilir PPTX olarak birleştirilir; ilk sunumun slayt boyutu kullanılır."},
 image:{ext:"jpg jpeg png webp gif bmp",note:"JPG, PNG, WEBP, GIF veya BMP görsellerinizi yükleyin.",formats:[["pdf","PDF (.pdf)"],["png","Görsel (.png)"]],modes:[["vertical","Alt alta birleştir"],["horizontal","Yan yana birleştir"]],hint:"PDF çıktısında her görsel sayfaya sığdırılır; animasyonların ilk karesi kullanılır."},
 other:{ext:"txt md html htm json xml log zip",note:"Metin, Markdown, HTML, JSON ve arşiv dosyalarınızı yükleyin.",formats:[["txt","Düz metin (.txt)"],["json","JSON (.json)"],["zip","ZIP arşivi (.zip)"]],modes:[["continuous","Kesintisiz"],["separator","Dosya adlarıyla ayır"]],hint:"ZIP seçeneği dosyaları tek bir arşivde toplar; mevcut ZIP içerikleri açılmaz."}
};
const MAX_TOTAL=100*1024*1024;
const MIME={xlsx:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",csv:"text/csv;charset=utf-8",ods:"application/vnd.oasis.opendocument.spreadsheet",docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",pdf:"application/pdf",png:"image/png",txt:"text/plain;charset=utf-8",json:"application/json;charset=utf-8",zip:"application/zip",pptx:"application/vnd.openxmlformats-officedocument.presentationml.presentation"};
let current="excel",files=[],result=null,working=false,dragIndex=-1,installPrompt=null;
const ext=f=>f.name.split(".").pop().toLowerCase();
const fmtSize=n=>n<1024?n+" B":n<1024*1024?(n/1024).toFixed(1)+" KB":(n/1024/1024).toFixed(1)+" MB";
const escapeHTML=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const setNotice=(message,kind="")=>{const el=$("notice");el.textContent=message;el.className="notice"+(kind?" "+kind:"");el.hidden=!message};
const setProgress=(n,label)=>{$("progress").hidden=false;$("progress").value=n;$("merge-hint").textContent=label};
function clearResult(){if(result){URL.revokeObjectURL(result.url);result=null}$("result").hidden=true;$("progress").hidden=true}
function setSelect(el,options){el.replaceChildren(...options.map(([v,l])=>new Option(l,v)))}
function updateOptions(){
 const c=config[current];$("file-input").accept=c.ext.split(" ").map(e=>"."+e).join(",");$("upload-note").textContent=c.note;
 setSelect($("output-format"),c.formats);setSelect($("merge-mode"),c.modes);
 updateMode();
}
function updateMode(){
 const out=$("output-format").value,mode=$("merge-mode").value;
 let hint=config[current].hint;
 $("option-row").hidden=!(current==="excel"&&mode==="rows");
 if(current==="excel"){if(out==="csv"&&mode==="sheets"){$("merge-mode").value="rows";$("option-row").hidden=false;hint="CSV yalnızca tek tablo destekler. Veriler satır olarak birleştirilecek."}else if(mode==="sheets")hint="Her çalışma sayfası ayrı bir sayfa olur. Karmaşık formül bağlantıları ve biçimler değişebilir."}
 if(current==="image"){$("merge-mode").disabled=out==="pdf";if(out==="png")hint="Görseller seçilen yönde tek PNG haline getirilir."}
 else $("merge-mode").disabled=["pdf","presentation"].includes(current)||current==="other"&&["json","zip"].includes(out);
 $("merge-hint").textContent=hint;
 $("option-row").style.display="";
}
function selectType(type){if(working||type===current)return;if(files.length&&!confirm("Dosya türünü değiştirirseniz seçilen dosyalar temizlenecek. Devam edilsin mi?"))return;files=[];clearResult();current=type;document.querySelectorAll(".category").forEach(b=>{const picked=b.dataset.type===current;b.classList.toggle("selected",picked);b.setAttribute("aria-pressed",String(picked))});setNotice("");updateOptions();renderFiles();}
function checkAccess(){return true}
function chooseFiles(){if(!working&&checkAccess())$("file-input").click()}
function addFiles(incoming){
 if(working||!checkAccess())return;
 const allowed=config[current].ext.split(" "),errors=[];
 let size=files.reduce((n,f)=>n+f.size,0);
 for(const f of incoming){if(!allowed.includes(ext(f))){errors.push(f.name+" — bu kategoride desteklenmiyor");continue}if(f.size===0){errors.push(f.name+" — boş dosya");continue}if(files.length>=100){errors.push("En fazla 100 dosya seçilebilir.");break}if(size+f.size>MAX_TOTAL){errors.push("Toplam sınır 100 MB; "+f.name+" eklenmedi.");continue}if(files.some(a=>a.name===f.name&&a.size===f.size&&a.lastModified===f.lastModified)){errors.push(f.name+" — zaten eklendi");continue}files.push(f);size+=f.size}
 clearResult();renderFiles();setNotice(errors.join(" • "),errors.length?"error":"");
}
function renderFiles(){
 $("file-panel").hidden=!files.length;$("file-count").textContent=files.length;$("file-total").textContent=files.length+" dosya · "+fmtSize(files.reduce((s,f)=>s+f.size,0));$("merge").disabled=working||files.length<2;
 $("file-list").replaceChildren();
 files.forEach((f,i)=>{const row=document.createElement("div");row.className="file-row";row.draggable=!working;row.innerHTML='<span class="file-icon">'+icon(current==="image"?"image":"file")+'</span><div class="file-info"><strong title="'+escapeHTML(f.name)+'">'+escapeHTML(f.name)+'</strong><small>'+fmtSize(f.size)+' · '+ext(f).toUpperCase()+'</small></div><div class="row-actions"><button class="icon-button" type="button" data-act="up" aria-label="'+escapeHTML(f.name)+' yukarı taşı" '+(i===0||working?"disabled":"")+'>'+icon("up")+'</button><button class="icon-button" type="button" data-act="down" aria-label="'+escapeHTML(f.name)+' aşağı taşı" '+(i===files.length-1||working?"disabled":"")+'>'+icon("down")+'</button><button class="icon-button danger" type="button" data-act="remove" aria-label="'+escapeHTML(f.name)+' kaldır" '+(working?"disabled":"")+'>'+icon("x")+'</button></div>';
 row.addEventListener("click",e=>{const a=e.target.closest("button")?.dataset.act;if(working||!a)return;if(a==="remove")files.splice(i,1);else {const j=i+(a==="up"?-1:1);[files[i],files[j]]=[files[j],files[i]]}clearResult();renderFiles();setNotice("")});
 row.addEventListener("dragstart",e=>{if(working)return e.preventDefault();dragIndex=i;e.dataTransfer.setData("text/plain",String(i));row.classList.add("dragging")});
 row.addEventListener("dragend",()=>{dragIndex=-1;row.classList.remove("dragging")});row.addEventListener("dragover",e=>{if(dragIndex>=0)e.preventDefault()});row.addEventListener("drop",e=>{if(dragIndex<0||working)return;e.preventDefault();const [f]=files.splice(dragIndex,1);files.splice(i,0,f);dragIndex=-1;clearResult();renderFiles()});
 $("file-list").append(row)})
}
const tick=()=>new Promise(r=>setTimeout(r,0));
function uniqueName(name,used,max=31){let clean=String(name).replace(/[\[\]:*?/\\]/g,"_").trim().slice(0,max)||"Sayfa",n=clean,k=2;while(used.has(n.toLowerCase())){const suffix="_"+k++;n=clean.slice(0,max-suffix.length)+suffix}used.add(n.toLowerCase());return n}
function equalHeader(a,b){return a&&b&&JSON.stringify(a.map(x=>String(x??"").trim().toLowerCase()))===JSON.stringify(b.map(x=>String(x??"").trim().toLowerCase()))}
async function mergeExcel(out,mode){
 const target=XLSX.utils.book_new(),all=[],used=new Set();let header=null;
 for(let i=0;i<files.length;i++){const f=files[i];setProgress(Math.round(i/files.length*80)+4,"Okunuyor: "+f.name);await tick();let wb;
 try{wb=["csv","tsv"].includes(ext(f))?XLSX.read(await f.text(),{type:"string",raw:true}):XLSX.read(await f.arrayBuffer(),{type:"array",cellDates:true,cellFormula:true});}catch{throw Error(f.name+" okunamadı. Dosya bozuk veya şifreli olabilir.")}
 for(const sheetName of wb.SheetNames){const sheet=wb.Sheets[sheetName];if(mode==="sheets"&&out!=="csv"){const name=uniqueName(sheetName,used);XLSX.utils.book_append_sheet(target,sheet,name)}else{let rows=XLSX.utils.sheet_to_json(sheet,{header:1,defval:null,blankrows:false,raw:true});if(!rows.length)continue;if(!header)header=rows[0];else if($("skip-header").checked&&equalHeader(header,rows[0]))rows=rows.slice(1);for(const row of rows)all.push(row);if(all.length>1048576)throw Error("Excel'in satır sınırı aşıldı. Ayrı sayfalar yöntemini seçin.")}}
 }
 if(mode!=="sheets"||out==="csv")XLSX.utils.book_append_sheet(target,XLSX.utils.aoa_to_sheet(all,{cellDates:true}),"Birleştirilmiş");
 if(!target.SheetNames.length)throw Error("Birleştirilecek çalışma sayfası bulunamadı.");
 if(out==="csv")return new Blob(["\uFEFF",XLSX.utils.sheet_to_csv(target.Sheets[target.SheetNames[0]])],{type:MIME.csv});
 return new Blob([XLSX.write(target,{bookType:out,type:"array"})],{type:MIME[out]});
}
async function mergePDF(){
 const {PDFDocument}=PDFLib,target=await PDFDocument.create();
 for(let i=0;i<files.length;i++){let f=files[i];setProgress(5+Math.round(i/files.length*85),"Sayfalar aktarılıyor: "+f.name);await tick();let doc;
 try{doc=await PDFDocument.load(await f.arrayBuffer())}catch(e){throw Error(f.name+" — "+"PDF okunamadı. Şifreli veya bozuk olabilir.")}
 const pages=await target.copyPages(doc,doc.getPageIndices());pages.forEach(p=>target.addPage(p));}
 return new Blob([await target.save()],{type:MIME.pdf})
}
function parseXML(xml){const dom=new DOMParser().parseFromString(xml,"application/xml");if(dom.querySelector("parsererror"))throw Error("Belge içeriği okunamadı.");return dom}
async function odtHTML(buffer){
 const zip=await JSZip.loadAsync(buffer),xml=await zip.file("content.xml")?.async("string");if(!xml)throw Error("ODT içeriği bulunamadı.");
 const dom=parseXML(xml);const content=Array.from(dom.getElementsByTagName("*")).find(e=>e.localName==="text"&&e.namespaceURI?.includes("office"));
 if(!content)throw Error("ODT metin içeriği bulunamadı.");
 const walk=n=>{if(n.nodeType===3)return escapeHTML(n.textContent);if(n.nodeType!==1)return "";const tag=n.localName,inner=Array.from(n.childNodes).map(walk).join("");if(tag==="h")return "<h2>"+inner+"</h2>";if(tag==="p")return "<p>"+inner+"</p>";if(tag==="line-break")return "<br>";if(tag==="tab")return " ";if(tag==="s")return " ";if(tag==="table")return "<table>"+inner+"</table>";if(tag==="table-row")return "<tr>"+inner+"</tr>";if(tag==="table-cell")return "<td>"+inner+"</td>";if(tag==="list")return "<ul>"+inner+"</ul>";if(tag==="list-item")return "<li>"+inner+"</li>";return inner};
 return walk(content)
}
function textToHTML(text){return text.split(/\r?\n/).map(line=>"<p>"+escapeHTML(line)+"</p>").join("")}
async function wordHTML(file){
 const e=ext(file);
 if(e==="txt")return textToHTML(await file.text());
 if(e==="odt")return odtHTML(await file.arrayBuffer());
 if(e==="rtf")return textToHTML(parseRTF(new Uint8Array(await file.arrayBuffer())));
 if(["doc","dot"].includes(e)){
  const bytes=new Uint8Array(await file.slice(0,6).arrayBuffer());
  if(String.fromCharCode(...bytes).startsWith("{\\rtf"))return textToHTML(parseRTF(new Uint8Array(await file.arrayBuffer())));
  return textToHTML(await extractLegacyDoc(file));
 }
 const converted=await mammoth.convertToHtml({arrayBuffer:await file.arrayBuffer()});
 return converted.value;
}
function dataImage(src){
 const match=/^data:image\/(png|jpeg|jpg|gif|bmp|webp);base64,(.+)$/i.exec(src||"");if(!match)return null;
 const bytes=Uint8Array.from(atob(match[2]),c=>c.charCodeAt(0));return {bytes,type:match[1].toLowerCase().replace("jpg","jpeg")}
}
function imgSize(url){return new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve({w:img.naturalWidth,h:img.naturalHeight,img});img.onerror=reject;img.src=url})}
async function makeImageRun(src){
 const data=dataImage(src);if(!data)return null;
 try{const {w,h,img}=await imgSize(src);let scale=Math.min(1,490/w,650/h),type=data.type,bytes=data.bytes;
 if(!["png","jpeg","gif","bmp"].includes(type)){const c=document.createElement("canvas");c.width=w;c.height=h;c.getContext("2d").drawImage(img,0,0);bytes=Uint8Array.from(atob(c.toDataURL("image/png").split(",")[1]),x=>x.charCodeAt(0));type="png"}
 return new docx.ImageRun({data:bytes,type:type==="jpeg"?"jpg":type,transformation:{width:Math.max(1,Math.round(w*scale)),height:Math.max(1,Math.round(h*scale))}})}catch{return null}
}
async function docxBlocks(html){
 const dom=new DOMParser().parseFromString(html,"text/html"),D=docx,blocks=[];
 async function runs(el,style={}){
  if(el.nodeType===3)return [new D.TextRun({...style,text:el.textContent})];
  if(el.nodeType!==1)return [];
  const tag=el.tagName.toLowerCase(),next={...style};
  if(["b","strong"].includes(tag))next.bold=true;if(["em","i"].includes(tag))next.italics=true;if(tag==="u")next.underline={};if(["s","strike","del"].includes(tag))next.strike=true;if(tag==="sup")next.superScript=true;if(tag==="sub")next.subScript=true;
  if(tag==="br")return [new D.TextRun({break:1})];if(tag==="img"){const im=await makeImageRun(el.getAttribute("src"));return im?[im]:[]}
  const all=[];for(const ch of el.childNodes)all.push(...await runs(ch,next));return all
 }
 async function visit(el,target=blocks){
  if(el.nodeType===3){if(el.textContent.trim())target.push(new D.Paragraph(el.textContent));return}if(el.nodeType!==1)return;
  const tag=el.tagName.toLowerCase();if(["script","style","iframe","object"].includes(tag))return;
  if(tag==="table"){
   const rows=[];for(const tr of el.querySelectorAll("tr")){const cells=[];for(const td of tr.children){if(!["TD","TH"].includes(td.tagName))continue;const sub=[];for(const child of td.childNodes){if(child.nodeType===1&&["P","UL","OL"].includes(child.tagName))await visit(child,sub);else if(child.textContent?.trim()||child.tagName==="IMG")sub.push(new D.Paragraph({children:await runs(child)}))}cells.push(new D.TableCell({children:sub.length?sub:[new D.Paragraph("")]}))}if(cells.length)rows.push(new D.TableRow({children:cells}))}
   if(rows.length)target.push(new D.Table({rows,width:{size:100,type:D.WidthType.PERCENTAGE}}));return
  }
  if(["ul","ol"].includes(tag)){let n=1;for(const li of el.children){target.push(new D.Paragraph({children:[new D.TextRun(tag==="ol"?n+++". ":"• "),...await runs(li)]}))}return}
  if(/^h[1-6]$/.test(tag)){target.push(new D.Paragraph({children:await runs(el),heading:D.HeadingLevel["HEADING_"+tag[1]]}));return}
  if(["p","blockquote","pre","img"].includes(tag)){target.push(new D.Paragraph({children:await runs(el),spacing:{after:140}}));return}
  for(const ch of el.childNodes)await visit(ch,target)
 }
 for(const el of dom.body.childNodes)await visit(el);return blocks
}
async function mergeWord(out,mode){
 const children=[],texts=[];
 for(let i=0;i<files.length;i++){const f=files[i];setProgress(5+Math.round(i/files.length*80),"Belge okunuyor: "+f.name);await tick();let html;
 try{html=await wordHTML(f)}catch(e){throw Error(f.name+" — "+e.message)}
 if(out==="txt"){const dom=new DOMParser().parseFromString(html,"text/html");texts.push(Array.from(dom.querySelectorAll("p,h1,h2,h3,h4,h5,h6,li,tr")).map(x=>x.textContent).join("\n")||dom.body.textContent);continue}
 if(i>0&&mode==="pages")children.push(new docx.Paragraph({children:[new docx.PageBreak()]}));else if(i>0)children.push(new docx.Paragraph(""));
 children.push(...await docxBlocks(html))
 }
 if(out==="txt")return new Blob([texts.join("\n\n")],{type:MIME.txt});
 const doc=new docx.Document({creator:"Ebubekir Bastama Dosya Birleştirici",sections:[{children:children.length?children:[new docx.Paragraph("")]}]});
 return docx.Packer.toBlob(doc)
}
async function loadImage(file){
 const url=URL.createObjectURL(file);try{const size=await imgSize(url);return {...size,url}}catch{URL.revokeObjectURL(url);throw Error(file.name+" görseli tarayıcı tarafından açılamadı.")}
}
async function mergeImages(out,mode){
 const images=[];try{
 for(let i=0;i<files.length;i++){setProgress(5+Math.round(i/files.length*65),"Görsel okunuyor: "+files[i].name);await tick();images.push(await loadImage(files[i]))}
 if(out==="pdf"){const pdf=await PDFLib.PDFDocument.create();for(const {w,h,img} of images){const max=2400,scale=Math.min(1,max/Math.max(w,h));const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));const ctx=canvas.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);const emb=await pdf.embedJpg(canvas.toDataURL("image/jpeg",.94));const pw=w>h?842:595,ph=w>h?595:842,page=pdf.addPage([pw,ph]),s=Math.min((pw-36)/emb.width,(ph-36)/emb.height),dw=emb.width*s,dh=emb.height*s;page.drawImage(emb,{x:(pw-dw)/2,y:(ph-dh)/2,width:dw,height:dh})}return new Blob([await pdf.save()],{type:MIME.pdf})}
 const vertical=mode!=="horizontal",width=vertical?Math.max(...images.map(x=>x.w)):images.reduce((s,x)=>s+x.w,0),height=vertical?images.reduce((s,x)=>s+x.h,0):Math.max(...images.map(x=>x.h));if(width*height>32000000||width>16384||height>16384)throw Error("Birleşik görsel çok büyük. PDF çıktısı seçin veya daha küçük görseller yükleyin.");
 const canvas=document.createElement("canvas");canvas.width=width;canvas.height=height;const ctx=canvas.getContext("2d");ctx.fillStyle="#ffffff";ctx.fillRect(0,0,width,height);let offset=0;
 for(const {w,h,img} of images){ctx.drawImage(img,vertical?(width-w)/2:offset,vertical?offset:(height-h)/2,w,h);offset+=vertical?h:w}return await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error("Görsel oluşturulamadı.")),"image/png"))
 }finally{images.forEach(im=>URL.revokeObjectURL(im.url))}
}
async function mergeOther(out,mode){
 if(out==="zip"){const zip=new JSZip(),names=new Set();for(let i=0;i<files.length;i++){const f=files[i];let name=f.name,k=2;while(names.has(name.toLowerCase())){const dot=f.name.lastIndexOf(".");name=(dot>0?f.name.slice(0,dot):f.name)+"_"+k+++(dot>0?f.name.slice(dot):"")}names.add(name.toLowerCase());zip.file(name,await f.arrayBuffer())}return zip.generateAsync({type:"blob",compression:"DEFLATE"},m=>setProgress(15+m.percent*.8,"ZIP arşivi oluşturuluyor..."))}
 const texts=[],items=[];for(let i=0;i<files.length;i++){let f=files[i];setProgress(5+Math.round(i/files.length*85),"Okunuyor: "+f.name);if(ext(f)==="zip")throw Error("ZIP dosyaları için ZIP arşivi çıktı biçimini seçin.");let text=await f.text();if(out==="json"){try{const val=JSON.parse(text);if(Array.isArray(val))items.push(...val);else items.push(val)}catch{throw Error(f.name+" geçerli JSON içermiyor.")}}else{if(["html","htm"].includes(ext(f))){const dom=new DOMParser().parseFromString(text,"text/html");dom.querySelectorAll("script,style").forEach(e=>e.remove());text=dom.body.textContent}texts.push(mode==="separator"?"--- "+f.name+" ---\n"+text:text)}}
 return new Blob([out==="json"?JSON.stringify(items,null,2):texts.join("\n\n")],{type:MIME[out]})
}
function saveResult(){if(!result)return;const a=document.createElement("a");a.href=result.url;a.download=result.name;document.body.append(a);a.click();a.remove()}
async function mergeFiles(){
 if(working||files.length<2||!checkAccess())return;working=true;clearResult();setNotice("");renderFiles();$("merge").innerHTML="Birleştiriliyor…";$("add-more").disabled=true;$("clear").disabled=true;$("choose").disabled=true;document.querySelectorAll(".category,.settings select,.settings input,#skip-header").forEach(el=>el.disabled=true);
 try{
  const out=$("output-format").value,mode=$("merge-mode").value;setProgress(3,"Dosyalar hazırlanıyor...");await tick();let blob;
  if(current==="excel")blob=await mergeExcel(out,mode);else if(current==="word")blob=await mergeWord(out,mode);else if(current==="pdf")blob=await mergePDF();else if(current==="presentation")blob=await mergePresentations(files,setProgress);else if(current==="image")blob=await mergeImages(out,mode);else blob=await mergeOther(out,mode);
  if(!blob||!blob.size)throw Error("Boş çıktı oluşturuldu.");const safe=$("output-name").value.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g,"-").replace(/\.+$/,"")||"birlestirilmis-dosyalar";const name=safe+"."+out;result={url:URL.createObjectURL(blob),name,size:blob.size};setProgress(100,"İşlem tamamlandı.");$("result-name").textContent=name+" · "+fmtSize(blob.size);$("result").hidden=false;setNotice("Dosyalar başarıyla birleştirildi.","success");$("result").scrollIntoView({block:"nearest",behavior:"smooth"});
 }catch(err){console.error(err);setNotice(err.message||"Birleştirme tamamlanamadı.","error");$("progress").hidden=true}
 finally{working=false;$("merge").innerHTML=icon("layers")+" Dosyaları Birleştir";$("add-more").disabled=false;$("clear").disabled=false;$("choose").disabled=false;document.querySelectorAll(".category,.settings select,.settings input,#skip-header").forEach(el=>el.disabled=false);updateMode();renderFiles()}
}
function installApplication(){
 if(installPrompt){
   const prompt=installPrompt;installPrompt=null;
   prompt.prompt().then(()=>prompt.userChoice).catch(()=>{});return;
 }
 $("install-dialog").showModal();
}
$("install-nav").addEventListener("click",installApplication);
$("close-install").addEventListener("click",()=>$("install-dialog").close());
$("install-dialog").addEventListener("click",e=>{if(e.target===$("install-dialog"))$("install-dialog").close()});
document.querySelectorAll(".category").forEach(b=>b.addEventListener("click",()=>selectType(b.dataset.type)));
$("choose").addEventListener("click",e=>{e.stopPropagation();chooseFiles()});$("dropzone").addEventListener("click",e=>{if(e.target!==$("file-input"))chooseFiles()});$("dropzone").addEventListener("keydown",e=>{if(e.target===$("dropzone")&&["Enter"," "].includes(e.key)){e.preventDefault();chooseFiles()}});
$("file-input").addEventListener("change",e=>{addFiles(Array.from(e.target.files));e.target.value=""});
["dragenter","dragover"].forEach(ev=>$("dropzone").addEventListener(ev,e=>{e.preventDefault();$("dropzone").classList.add("dragover")}));
["dragleave","drop"].forEach(ev=>$("dropzone").addEventListener(ev,e=>{e.preventDefault();$("dropzone").classList.remove("dragover")}));
$("dropzone").addEventListener("drop",e=>addFiles(Array.from(e.dataTransfer.files)));
$("add-more").addEventListener("click",chooseFiles);$("clear").addEventListener("click",()=>{if(working)return;files=[];clearResult();renderFiles();setNotice("")});
$("output-format").addEventListener("change",()=>{clearResult();updateMode()});$("merge-mode").addEventListener("change",()=>{clearResult();updateMode()});$("output-name").addEventListener("change",clearResult);$("skip-header").addEventListener("change",clearResult);
$("merge").addEventListener("click",mergeFiles);$("download").addEventListener("click",saveResult);
$("mobile-menu").addEventListener("click",()=>{const open=$("nav").classList.toggle("open");$("mobile-menu").setAttribute("aria-expanded",String(open))});
document.querySelectorAll("nav a").forEach(a=>a.addEventListener("click",()=>{document.querySelectorAll("nav a").forEach(b=>b.classList.toggle("active",a===b));$("nav").classList.remove("open");$("mobile-menu").setAttribute("aria-expanded","false")}));
window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();installPrompt=e;});
$("install-button").addEventListener("click",installApplication);
window.addEventListener("appinstalled",()=>{$("install-nav").querySelector("span").textContent="Uygulama yüklendi";$("install-button").hidden=true});
$("year").textContent=new Date().getFullYear();updateOptions();renderFiles();
if("serviceWorker" in navigator&&location.protocol!=="file:")window.addEventListener("load",()=>navigator.serviceWorker.register("sw.js").catch(console.warn));
