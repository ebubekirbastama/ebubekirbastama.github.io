// EBS Prompter · Çevrimdışı ses tanıma (Vosk). Google servisi gerekmez.
// Model internetten bir kez indirilir, Cache Storage'a kaydedilir; sonraki açılışlarda indirme ve internet gerekmez.
(() => {
'use strict';
const ZIP_URLS = [
  'https://huggingface.co/rhasspy/vosk-models/resolve/main/tr/vosk-model-small-tr-0.3.zip',
  'https://alphacephei.com/vosk/models/vosk-model-small-tr-0.3.zip'
];
const FFLATE_URL = 'https://cdn.jsdelivr.net/npm/fflate@0.8.2/umd/index.js';   // sadece indirme sırasında gerekir
const LIB_URLS = ['vendor/vosk.js', 'vosk.js'];                                  // hangisi varsa
const CACHE = 'ebs-vosk-model';                                                  // sw.js bu önbelleği silmez
const KEY = './__vosk-model-tr-small-0.3-v2';
const AC = window.AudioContext || window.webkitAudioContext;

let sid = 0, model = null, ctx = null, stream = null, node = null, source = null, recognizer = null;

function supported() {
  return !!(AC && window.WebAssembly && window.Worker && window.caches && navigator.mediaDevices?.getUserMedia && isSecureContext);
}
async function isCached() {
  try { return !!(await (await caches.open(CACHE)).match(KEY)); } catch { return false; }
}
function loadScript(urls) {
  return urls.reduce((p, u) => p.catch(() => new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = u; s.onload = res;
    s.onerror = () => { s.remove(); rej(Error('Yüklenemedi: ' + u)); };
    document.head.append(s);
  })), Promise.reject());
}
async function loadLib() { if (!window.Vosk) await loadScript(LIB_URLS); }
async function loadFflate() { if (!window.fflate) await loadScript([FFLATE_URL]); }

// Resmî model .zip olarak yayınlanıyor, vosk-browser ise .tar.gz istiyor: tarayıcıda dönüştürülür.
function zipToTarGz(zipBytes) {
  const files = fflate.unzipSync(zipBytes);
  const names = Object.keys(files).filter(n => !n.endsWith('/'));
  const root = names[0].split('/')[0] + '/';
  const strip = names.every(n => n.startsWith(root)) ? root.length : 0;
  const enc = new TextEncoder(), parts = [], dirs = new Set();
  const oct = (n, l) => n.toString(8).padStart(l - 1, '0') + '\0';
  const header = (name, size, type) => {
    const h = new Uint8Array(512), put = (s, o) => h.set(enc.encode(s), o);
    put(name, 0); put('0000755\0', 100); put('0000000\0', 108); put('0000000\0', 116);
    put(oct(size, 12), 124); put('00000000000\0', 136); put('        ', 148);
    h[156] = type.charCodeAt(0); put('ustar\0', 257); put('00', 263);
    let sum = 0; for (const b of h) sum += b;
    put(sum.toString(8).padStart(6, '0') + '\0 ', 148);
    return h;
  };
  const addDir = d => { if (!dirs.has(d)) { dirs.add(d); parts.push(header(d, 0, '5')); } };
  addDir('model/');
  for (const n of names) {
    const rel = n.slice(strip), segs = rel.split('/');
    for (let i = 1; i < segs.length; i++) addDir('model/' + segs.slice(0, i).join('/') + '/');
    const data = files[n];
    parts.push(header('model/' + rel, data.length, '0'), data);
    const pad = (512 - data.length % 512) % 512; if (pad) parts.push(new Uint8Array(pad));
  }
  parts.push(new Uint8Array(1024));
  let len = 0; for (const p of parts) len += p.length;
  const tar = new Uint8Array(len); let o = 0; for (const p of parts) { tar.set(p, o); o += p.length; }
  return fflate.gzipSync(tar, { level: 1 });
}

async function fetchZip(onProgress) {
  const errs = [];
  for (const url of ZIP_URLS) {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) throw Error('HTTP ' + res.status);
      const total = +res.headers.get('content-length') || 0;
      const reader = res.body.getReader(), chunks = []; let got = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value); got += value.length; onProgress?.(got, total);
      }
      const buf = new Uint8Array(got); let o = 0; for (const c of chunks) { buf.set(c, o); o += c.length; }
      if (got < 5e6 || buf[0] !== 0x50 || buf[1] !== 0x4b) throw Error('geçerli bir zip değil');
      return buf;
    } catch (e) { errs.push(new URL(url).hostname + ': ' + e.message); }
  }
  throw Error('Model indirilemedi (' + errs.join(' | ') + '). İnternet bağlantınızı kontrol edip tekrar deneyin.');
}

// Tek seferlik indirme. onProgress(indirilenBayt, toplamBayt|0), onPhase(mesaj)
async function download(onProgress, onPhase) {
  await loadLib(); await loadFflate();                       // kütüphane de çevrimdışı için önbelleğe girer
  const zip = await fetchZip(onProgress);
  onPhase?.('Model bu cihaz için hazırlanıyor (birkaç saniye sürer)…');
  await new Promise(r => setTimeout(r, 50));
  const blob = new Blob([zipToTarGz(zip)], { type: 'application/gzip' });
  if (blob.size < 5e6) throw Error('Model dönüştürülemedi.');
  await (await caches.open(CACHE)).put(KEY, new Response(blob, { headers: { 'content-type': 'application/gzip' } }));
  try { await navigator.storage?.persist?.(); } catch {}    // tarayıcının modeli kendiliğinden silmesini zorlaştırır
}
async function remove() { model?.terminate?.(); model = null; try { await caches.delete(CACHE); } catch {} }

// Mikrofonu açar. onText(metin) hem kısmi hem kesin sonuçlarda çağrılır. onState(mesaj) durum bildirir.
async function start(onText, onState) {
  const my = ++sid;
  ctx = new AC(); ctx.resume?.();                            // kullanıcı dokunuşu bitmeden oluştur (iOS/Android kuralı)
  const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
  if (my !== sid) { s.getTracks().forEach(t => t.stop()); return; }
  stream = s;
  if (!model) {
    onState?.('⏳ Çevrimdışı model yükleniyor (ilk seferde birkaç saniye sürer)…');
    await loadLib();
    const cached = await (await caches.open(CACHE)).match(KEY);
    if (!cached) throw Error('Model indirilmemiş. Önce "Modeli indir" düğmesine basın.');
    const url = URL.createObjectURL(await cached.blob());
    try { model = await Vosk.createModel(url); } finally { setTimeout(() => URL.revokeObjectURL(url), 60000); }
  }
  if (my !== sid) return;                                    // yükleme sırasında durdurulduysa
  recognizer = new model.KaldiRecognizer(ctx.sampleRate);
  recognizer.on('partialresult', m => onText(m.result.partial || ''));
  recognizer.on('result', m => onText(m.result.text || ''));
  source = ctx.createMediaStreamSource(stream);
  node = ctx.createScriptProcessor(4096, 1, 1);
  node.onaudioprocess = e => { try { recognizer.acceptWaveform(e.inputBuffer); } catch {} };
  source.connect(node); node.connect(ctx.destination);
  onState?.('🎙 Çevrimdışı dinleniyor. Metninizi yüksek sesle okuyun.');
}
function stop() {
  sid++;
  try { node && (node.onaudioprocess = null); source?.disconnect(); node?.disconnect(); } catch {}
  try { stream?.getTracks().forEach(t => t.stop()); } catch {}
  try { recognizer?.remove(); } catch {}
  try { ctx?.close(); } catch {}
  node = source = stream = recognizer = ctx = null;          // model bellekte kalır: duraklat/devam hızlı olsun
}

window.EBSVosk = { supported, isCached, download, remove, start, stop, _zipToTarGz: zipToTarGz };
})();
