'use strict';
(() => {
  const install=document.getElementById('install'), dialog=document.getElementById('installDialog');
  let deferred=null;
  const standalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
  function sync(){if(standalone()){install.textContent='✓ Uygulama yüklü';install.disabled=true;}else{install.textContent='↓ Masaüstüne yükle';install.disabled=false;}}
  window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferred=e;sync()});
  install.addEventListener('click',async()=>{if(deferred){try{await deferred.prompt();await deferred.userChoice;}catch{}finally{deferred=null;sync()}}else dialog.showModal()});
  document.getElementById('helpInstall').addEventListener('click',()=>dialog.showModal());
  window.addEventListener('appinstalled',()=>{deferred=null;install.textContent='✓ Masaüstüne yüklendi';install.disabled=true;});
  matchMedia('(display-mode: standalone)').addEventListener?.('change',sync);sync();
  if('serviceWorker' in navigator&&location.protocol!=='file:'){
    navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'}).then(reg=>reg.update().catch(()=>{})).catch(e=>console.warn('PWA service worker:',e));
  }
})();
