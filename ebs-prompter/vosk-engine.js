// EBS Prompter · Çevrimdışı ses tanıma (Vosk). Google servisi gerekmez.
// Model bir kez indirilir, Cache Storage'a kaydedilir; sonraki açılışlarda internet gerekmez.
(() => {
'use strict';
const MODEL_URL = 'models/vosk-model-small-tr-0.3.tar.gz';   // kendi sitenizde, ebs-prompter/models/ içinde
const LIB_URL = 'vendor/vosk.js';
const CACHE = 'ebs-vosk-model';                              // sw.js bu önbelleği silmez
const KEY = './__vosk-model-tr-small-0.3';
const AC = window.AudioContext || window.webkitAudioContext;

let sid = 0, model = null, ctx = null, stream = null, node = null, source = null, recognizer = null;

function supported() {
  return !!(AC && window.WebAssembly && window.Worker && window.caches && navigator.mediaDevices?.getUserMedia && isSecureContext);
}
async function isCached() {
  try { return !!(await (await caches.open(CACHE)).match(KEY)); } catch { return false; }
}
function loadLib() {
  return new Promise((res, rej) => {
    if (window.Vosk) return res();
    const s = document.createElement('script');
    s.src = LIB_URL; s.onload = res; s.onerror = () => rej(Error('Vosk kütüphanesi yüklenemedi (' + LIB_URL + ')'));
    document.head.append(s);
  });
}

// Tek seferlik indirme. onProgress(indirilenBayt, toplamBayt|0)
async function download(onProgress) {
  await loadLib();                                           // kütüphane de çevrimdışı için önbelleğe girer
  const res = await fetch(MODEL_URL, { cache: 'no-store' });
  if (!res.ok) throw Error('Model dosyası bulunamadı (' + res.status + '): ' + MODEL_URL);
  const total = +res.headers.get('content-length') || 0;
  const reader = res.body.getReader(), chunks = []; let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); got += value.length; onProgress?.(got, total);
  }
  const blob = new Blob(chunks, { type: 'application/gzip' });
  const head = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
  if (blob.size < 5e6 || head[0] !== 0x1f || head[1] !== 0x8b)
    throw Error('Dosya geçerli bir .tar.gz değil. Sunucu dosyayı farklı sıkıştırıyor veya yanlış dosya yüklenmiş olabilir.');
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

window.EBSVosk = { supported, isCached, download, remove, start, stop };
})();
