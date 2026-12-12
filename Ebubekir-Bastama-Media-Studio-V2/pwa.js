let installEvent; const installButton=document.getElementById('installApp'), pwaStatus=document.getElementById('pwaStatus');
const standalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
if(standalone())installButton.hidden=true;
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvent=e;});
installButton.addEventListener('click',async()=>{if(installEvent){const e=installEvent;installEvent=null;try{await e.prompt();await e.userChoice;}catch(err){pwaStatus.textContent=err.message;}}else{alert('Android/Chrome veya Edge: tarayıcı menüsünden Uygulamayı yükle seçeneğini kullanın. iPhone/iPad: Safari > Paylaş > Ana Ekrana Ekle. Tarayıcı desteği ve HTTPS gerekir.');}});
window.addEventListener('appinstalled',()=>{installButton.hidden=true;installEvent=null;pwaStatus.textContent='Uygulama yüklendi.';});
if('serviceWorker' in navigator){navigator.serviceWorker.register('./sw.js').then(()=>navigator.serviceWorker.ready).then(()=>{pwaStatus.textContent='Çevrim dışı arayüz hazır. FFmpeg motorunun çevrim dışı kullanılabilmesi için önce çevrim içi yüklenmesi ve önbellekte kalması gerekir.';}).catch(()=>{pwaStatus.textContent='Çevrim dışı mod etkinleştirilemedi.';});}
