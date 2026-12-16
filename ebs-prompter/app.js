(() => {
'use strict';
const $ = id => document.getElementById(id);
const editor = $('editor'), screen = $('screen'), script = $('script');
const settingIds = ['mode', 'speed', 'font', 'line', 'mirror', 'guide', 'light', 'loop'];
const STORE = 'ebs-prompter-voice-v1';
const example = 'Merhaba. EBS Prompter sesli takip özelliğine hoş geldiniz.\n\nBu uygulama konuşmanızı dinleyerek okuduğunuz kelimeleri takip eder. Siz durduğunuzda metin de durur. Yeniden konuştuğunuzda kaldığınız yerden devam eder.\n\nİyi yayınlar dileriz!';

const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const small = matchMedia('(max-width:760px)');

let running = false, offset = 0, target = 0, last = null, seconds = 0, raf = 0;
let rec = null, listening = false, retryTimer = 0, quickFails = 0, startedAt = 0, lastKey = '';
let matched = -1, words = [], drag = null, lastAdvance = 0, wakeLock = null;

const bound = (n, a, b) => Math.max(a, Math.min(b, n));
const isVoice = () => ['voice', 'offline'].includes($('mode').value);
let offlineReady = false;

// ---------- Yardımcılar ----------
function norm(s) {
  return s.toLocaleLowerCase('tr-TR').replace(/ı/g, 'i')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')   // ğ ş ç ö ü â î û -> düz harf
    .replace(/[^a-z0-9]/g, '');                         // kesme işareti, noktalama silinir
}
function status(s, error = false) { $('status').textContent = s; $('status').classList.toggle('error', error); }
function max() { return Math.max(0, script.offsetHeight + screen.clientHeight * .72); }
function pos(i) { return bound(words[i].node.offsetTop - screen.clientHeight * .04, 0, max()); }

function locate() {
  if (!screen.clientHeight) return;                      // mobilde gizliyken hesaplama yapma
  script.style.top = screen.clientHeight * .32 + 'px';
  script.style.transform = `translate3d(0,${-offset}px,0) ${$('mirror').checked ? 'scaleX(-1)' : ''}`;
  const p = bound(offset / Math.max(1, max()) * 100, 0, 100);
  $('progress').style.width = p + '%';
  $('percentage').textContent = '%' + Math.round(p);
  $('progress').setAttribute('aria-valuenow', String(Math.round(p)));
}

function build() {
  script.replaceChildren(); words = [];
  const parts = (editor.value.trim() || 'Metninizi ekleyin ve okumaya başlayın.').match(/\s+|\S+/g) || [];
  for (const part of parts) {
    if (/^\s+$/.test(part)) { script.append(document.createTextNode(part)); continue; }
    const span = document.createElement('span');
    span.textContent = part; script.append(span);
    const token = norm(part);
    if (token) words.push({ node: span, token });        // "-", "…" gibi tireler eşleşmeye girmez (takılma sebebiydi)
  }
  paint();
}
function paint() {
  for (let i = 0; i < words.length; i++) {
    words[i].node.classList.toggle('spoken', i < matched);
    words[i].node.classList.toggle('active-word', i === matched);
  }
}

function save() {
  try {
    localStorage.setItem(STORE, JSON.stringify({
      content: editor.value,
      settings: Object.fromEntries(settingIds.map(id => [id, $(id).type === 'checkbox' ? $(id).checked : $(id).value]))
    }));
  } catch {}
}
function restore() {
  try {
    const d = JSON.parse(localStorage.getItem(STORE) || localStorage.getItem('ebs-prompter-v1') || 'null');
    if (!d) return false;
    editor.value = d.content || '';
    for (const id of settingIds) {
      if (d.settings?.[id] === undefined) continue;
      if ($(id).type === 'checkbox') $(id).checked = !!d.settings[id]; else $(id).value = d.settings[id];
    }
    return true;
  } catch { return false; }
}

function render(rebuild = false) {
  if (rebuild) build();
  script.style.fontSize = $('font').value + 'px';
  script.style.lineHeight = $('line').value;
  $('fontNum').textContent = $('font').value + ' px';
  $('speedNum').textContent = $('speed').value + ' px/sn';
  $('lineNum').textContent = (+$('line').value).toFixed(1);
  $('count').textContent = (editor.value.trim().match(/\S+/g) || []).length + ' kelime';
  screen.classList.toggle('light', $('light').checked);
  screen.classList.toggle('noguide', !$('guide').checked);
  if (screen.clientHeight) offset = bound(offset, 0, max());   // gizliyken konumu sıfırlama
  locate(); save();
}
function clock() {
  $('timer').textContent = String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
}
function updateButtons() {
  $('play').textContent = running ? 'Ⅱ Duraklat' : '▶ Başlat';
  $('miniPlay').textContent = running ? 'Ⅱ' : '▶';
}

// ---------- Ekranın kapanmasını engelle ----------
async function keepAwake() {
  try {
    if ('wakeLock' in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    }
  } catch {}
}
function releaseAwake() { try { wakeLock?.release(); } catch {} wakeLock = null; }
document.addEventListener('visibilitychange', () => { if (!document.hidden && running) keepAwake(); });

// ---------- Başlat / durdur ----------
function stop() {
  running = false; listening = false; clearTimeout(retryTimer); quickFails = 0;
  if (rec) { const r = rec; rec = null; try { r.abort(); } catch {} }
  cancelAnimationFrame(raf); last = null; releaseAwake(); window.EBSVosk?.stop(); updateButtons();
}
function reset() {
  stop(); matched = -1; target = offset = seconds = 0;
  paint(); clock(); locate(); status('Baştan başlatmaya hazır.');
}
function tick(t) {
  if (!running) return;
  if (last !== null) {
    const dt = Math.min(.1, (t - last) / 1000);
    seconds += dt;
    if (isVoice()) {
      const d = target - offset;
      if (d > 0) offset += Math.min(d, Math.max(1, Math.min(900, d * 5)) * dt);
      if (Math.abs(target - offset) < 1) offset = target;
    } else {
      offset += Number($('speed').value) * dt;
      if (offset >= max()) {
        offset = max();
        if ($('loop').checked) { offset = 0; seconds = 0; } else { stop(); status('Metin tamamlandı.'); }
      }
    }
    clock(); locate();
  }
  last = t;
  if (running) raf = requestAnimationFrame(tick);
}

// ---------- Ses eşleştirme ----------
// Türkçe ek toleransı: deniz ~ denizde ~ denizi
function same(a, b) {
  if (a === b) return true;
  const s = Math.min(a.length, b.length);
  if (s < 4 || Math.abs(a.length - b.length) > 4) return false;
  let p = 0; while (p < s && a[p] === b[p]) p++;
  return p >= 4 && p >= s - 2;
}
// i. kelimede biten, duyulan son kelimelerle art arda kaç kelime örtüşüyor?
function run(heard, i) {
  let k = 0;
  while (k < heard.length && i - k >= 0 && same(heard[heard.length - 1 - k], words[i - k].token)) k++;
  return k;
}
function advanceTo(i) {
  matched = i; lastAdvance = performance.now(); paint();
  target = pos(i);
  $('voiceInfo').textContent = i === words.length - 1
    ? 'Metnin sonuna ulaşıldı. Okuma tamamlandı.'
    : `🎙 Takip: ${i + 1}/${words.length} · ${words[i].node.textContent}`;
}
function match(heard) {
  if (!heard.length || !words.length) return;
  const next = matched + 1, AHEAD = 6;
  let best = -1, bestRun = 0;
  // 1) Sadece mevcut konumun hemen ilerisine bak. Geri gitme yok, uzağa tek kelimeyle atlama yok.
  for (let i = next; i < Math.min(words.length, next + AHEAD + 1); i++) {
    const k = run(heard, i); if (!k) continue;
    const d = i - next;
    const ok = k >= 2 || d === 0 || (d <= 2 && words[i].token.length >= 4);
    if (ok && k > bestRun) { best = i; bestRun = k; }
  }
  if (best >= 0) { advanceTo(best); return; }
  // 2) Kaybolduysak (3 sn ilerleme yok): ancak 3+ kelimelik cümle eşleşirse ileri atla
  if (performance.now() - lastAdvance > 3000 && heard.length >= 3) {
    for (let i = next + AHEAD + 1; i < words.length; i++) if (run(heard, i) >= 3) { advanceTo(i); return; }
  }
}

function voiceSupport() {
  if ($('mode').value === 'offline') {
    if (!window.EBSVosk) return 'Çevrimdışı motor yükleniyor, birkaç saniye sonra tekrar deneyin.';
    if (!EBSVosk.supported()) return 'Bu tarayıcı çevrimdışı ses tanımayı desteklemiyor (HTTPS, WebAssembly ve mikrofon gerekir).';
    if (!offlineReady) return 'Önce "Modeli indir" düğmesine basın (bir kez, yaklaşık 35 MB).';
    return '';
  }
  if (!Speech) return 'Bu tarayıcı ses takibini desteklemiyor. Android’de Chrome, bilgisayarda Chrome/Edge kullanın.';
  if (isIOS && standalone) return 'iPhone/iPad’de ana ekrana eklenen uygulamada ses tanıma çalışmaz. Safari’de açın veya sabit hız modunu kullanın.';
  if (!isSecureContext) return 'Ses takibi için sayfa HTTPS ile açılmalı.';
  return '';
}
function fail(msg) {
  stop(); status(msg, true);
  $('voiceInfo').textContent = 'Sesli takip durdu. Başlat’a basarak tekrar deneyin veya sabit hız modunu kullanın.';
}
function startVoice() {
  if (!running || !listening) return;
  const r = new Speech(); rec = r; startedAt = Date.now(); lastKey = '';
  r.lang = 'tr-TR'; r.continuous = true; r.interimResults = true; r.maxAlternatives = 1;
  r.onresult = e => {
    if (!listening || rec !== r) return;
    clearTimeout(r.watch);
    const res = e.results[e.results.length - 1]; if (!res) return;
    // Sadece son sonucun kuyruğu: Android’deki tekrar eden sonuçlar eşleşmeyi bozmaz
    const heard = res[0].transcript.trim().split(/\s+/).map(norm).filter(Boolean).slice(-6);
    const key = heard.join(' ');
    if (!key || key === lastKey) return;               // aynı ara sonuç tekrar gelirse "çok çok" gibi kelimeleri çifte saymaz
    lastKey = key; match(heard);
  };
  r.onerror = e => {
    if (rec !== r) return;
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') fail('Mikrofon izni verilmedi. Tarayıcı ayarlarından bu site için mikrofona izin verin.');
    else if (e.error === 'audio-capture') fail('Mikrofon bulunamadı veya başka bir uygulama kullanıyor.');
    else if (e.error === 'network') $('voiceInfo').textContent = 'Ağ hatası: ses tanıma internet ister. Yeniden deneniyor…';
    else if (e.error !== 'no-speech' && e.error !== 'aborted') $('voiceInfo').textContent = 'Ses tanıma hatası: ' + e.error;
  };
  // Tanı: hangi aşamada takıldığını ekranda göster
  r.onaudiostart = () => { if (rec === r) $('voiceInfo').textContent = '🎙 Mikrofon açıldı, konuşun…'; };
  r.onspeechstart = () => {
    if (rec !== r) return;
    $('voiceInfo').textContent = '🎙 Ses algılandı, metne çevriliyor…';
    clearTimeout(r.watch);
    r.watch = setTimeout(() => {
      if (rec === r) $('voiceInfo').textContent = '⚠ Tarayıcı sesi alıyor ama metne çeviremiyor. Bu tarayıcıda/cihazda Google ses tanıma servisi olmayabilir. Okuma modundan "Çevrimdışı" seçeneğini deneyin.';
    }, 8000);
  };
  r.onend = () => {                                    // Android/Chrome sessizlikte kendiliğinden kapanır: yeniden başlat
    if (rec !== r) return; rec = null;
    if (!listening || !running) return;
    quickFails = Date.now() - startedAt < 1500 ? quickFails + 1 : 0;
    if (quickFails >= 6) { fail('Ses tanıma sürekli kapanıyor. İnterneti ve mikrofon iznini kontrol edin.'); return; }
    retryTimer = setTimeout(startVoice, Math.min(3000, 250 + quickFails * 400));
  };
  try { r.start(); $('voiceInfo').textContent = '🎙 Dinleniyor. Metninizi yüksek sesle okuyun.'; }
  catch (err) { fail('Ses tanıma başlatılamadı: ' + err.message); }
}

function startOffline() {
  lastKey = '';
  EBSVosk.start(text => {
    if (!listening) return;
    const heard = text.trim().split(/\s+/).map(norm).filter(Boolean).slice(-6);
    const key = heard.join(' ');
    if (!key || key === lastKey) return;
    lastKey = key; match(heard);
  }, msg => { if (listening) $('voiceInfo').textContent = msg; })
  .catch(err => { if (listening) fail('Çevrimdışı ses tanıma başlatılamadı: ' + (err.name === 'NotAllowedError' ? 'mikrofon izni verilmedi.' : err.message)); });
}

function play() {
  if (running) { stop(); status('Duraklatıldı.'); return; }
  if (!editor.value.trim()) { status('Önce metin ekleyin.', true); return; }
  const offline = $('mode').value === 'offline', voice = isVoice();
  if (voice) { const m = voiceSupport(); if (m) { status(m, true); return; } }
  if (offset >= max() - 1) { offset = target = 0; matched = -1; paint(); }
  running = true; last = null; updateButtons(); keepAwake();
  status(voice ? 'Sesli takip modu etkin.' : 'Sabit hızlı okuma başladı.');
  if (voice) { listening = true; lastAdvance = performance.now(); offline ? startOffline() : startVoice(); }
  if (running) raf = requestAnimationFrame(tick);
}

// ---------- Tam ekran ----------
function fullUI(on) { document.body.classList.toggle('fullscreen', on); requestAnimationFrame(locate); }
async function full() {
  if (document.body.classList.contains('fullscreen')) { exitFull(); return; }
  fullUI(true);
  try { if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen(); } catch {}
  requestAnimationFrame(locate);
}
function exitFull() { fullUI(false); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); }

// ---------- Mobil: Prompter / Metin ve Ayarlar görünümü ----------
const bar = document.createElement('div'); bar.className = 'panel-bar';
const back = document.createElement('button'); back.type = 'button'; back.className = 'primary'; back.id = 'backBtn'; back.textContent = '▶ Prompter’a dön';
bar.append(back); document.querySelector('.panel').append(bar);
const panelBtn = document.createElement('button'); panelBtn.type = 'button'; panelBtn.id = 'panelBtn'; panelBtn.textContent = '⚙ Metin ve ayarlar';
document.querySelector('.stage-controls').append(panelBtn);
function settingsView(on) {
  document.body.classList.toggle('show-settings', on);
  window.scrollTo(0, 0);
  requestAnimationFrame(() => requestAnimationFrame(() => render(false)));
}
panelBtn.onclick = () => {
  stop();
  if (small.matches) settingsView(true);
  else document.querySelector('.panel').scrollIntoView({ behavior: 'smooth' });
};
back.onclick = () => settingsView(false);

// ---------- Olaylar ----------
editor.addEventListener('input', () => { stop(); matched = -1; target = offset = seconds = 0; clock(); render(true); });
for (const id of settingIds) {
  $(id).addEventListener('input', () => {
    if (id === 'mode') {
      reset();
      const m = isVoice() ? voiceSupport() : '';
      $('voiceInfo').textContent = m || (isVoice() ? 'Başlat düğmesiyle mikrofonu açın.' : 'Sabit hızlı otomatik kaydırma seçildi.');
    }
    render(false);
  });
}
$('play').onclick = $('miniPlay').onclick = play;
$('reset').onclick = reset; $('full').onclick = full; $('exitFull').onclick = exitFull;
const load = text => { stop(); editor.value = text; matched = -1; target = offset = seconds = 0; render(true); clock(); };
$('example').onclick = () => load(example);
$('clear').onclick = () => { if (confirm('Metin temizlensin mi?')) load(''); };
$('download').onclick = () => {
  const a = document.createElement('a'), u = URL.createObjectURL(new Blob(['\ufeff' + editor.value], { type: 'text/plain;charset=utf-8' }));
  a.href = u; a.download = 'EBS-Prompter-Metin.txt'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000);
};
$('file').onchange = async e => {
  const file = e.target.files?.[0]; if (!file) return;
  try {
    if (file.size > 15 * 1024 * 1024) throw Error('Dosya 15 MB sınırını aşıyor');
    let content;
    if (/\.txt$/i.test(file.name)) content = await file.text();
    else if (/\.docx$/i.test(file.name)) {
      if (!window.mammoth) throw Error('Word okuyucu yüklenmedi; internet bağlantısını kontrol edin');
      content = (await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })).value;
    } else throw Error('Yalnızca .txt veya .docx yükleyin');
    if (!content.trim()) throw Error('Boş dosya');
    load(content.trim()); status(file.name + ' yüklendi.');
  } catch (err) { status(err.message, true); } finally { e.target.value = ''; }
};
window.addEventListener('keydown', e => {
  if (e.target.matches('input,textarea,select') || e.target.isContentEditable) return;
  if (e.code === 'Space' && e.target.closest('button')) return;   // odaklı düğmede çifte tetiklemeyi önle
  if (['Space', 'KeyF', 'KeyR', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
  if (e.code === 'Space') play();
  if (e.code === 'KeyR') reset();
  if (e.code === 'KeyF') full();
  if (e.code === 'Escape') exitFull();
  if (e.code === 'ArrowUp' || e.code === 'ArrowDown') { $('speed').value = bound(+$('speed').value + (e.code === 'ArrowUp' ? 5 : -5), 5, 150); render(); }
});
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) fullUI(false); });

let lastW = innerWidth, rt;
window.addEventListener('resize', () => {
  clearTimeout(rt);
  rt = setTimeout(() => {
    if (innerWidth !== lastW && screen.clientHeight) {          // satırlar yeniden dizildi: konumu kelimeye göre düzelt
      lastW = innerWidth;
      if (isVoice() && words.length) offset = target = pos(bound(matched + 1, 0, words.length - 1));
    }
    render(false);
  }, 120);
});

// Parmakla kaydır = duraklat ve konumu eşitle. Kısa dokunuş = o kelimeye atla.
function syncMatched() {
  let i = words.findIndex(w => w.node.offsetTop >= offset - 4);
  if (i < 0) i = words.length;
  matched = i - 1; paint();
}
screen.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, start: offset, moved: false }; try { screen.setPointerCapture(e.pointerId); } catch {} });
screen.addEventListener('pointermove', e => {
  if (!drag) return;
  const dy = drag.y - e.clientY;
  if (!drag.moved) { if (Math.abs(dy) < 8) return; drag.moved = true; if (running) { stop(); status('Duraklatıldı. Devam için Başlat’a basın.'); } }
  offset = bound(drag.start + dy, 0, max()); target = offset; locate();
});
screen.addEventListener('pointerup', e => {
  const d = drag; drag = null; if (!d) return;
  if (d.moved) { syncMatched(); return; }
  const el = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('#script span');
  const idx = words.findIndex(w => w.node === el);
  if (idx < 0) return;
  matched = idx - 1; paint(); offset = target = pos(idx); lastAdvance = performance.now(); locate();
  $('voiceInfo').textContent = `📍 Buradan devam: ${words[idx].node.textContent}`;
});
for (const name of ['pointercancel', 'lostpointercapture']) screen.addEventListener(name, () => { drag = null; });

// ---------- Açılış ----------
const offOpt = new Option('Sesimi takip et · Çevrimdışı (cihazda, Google gerekmez)', 'offline'); $('mode').add(offOpt);
const hadSaved = restore();
if (!hadSaved && innerWidth < 700) $('font').value = 34;         // küçük ekranda makul başlangıç yazı boyutu
const vm = voiceSupport();
if (vm) {
  $('mode').querySelector('option[value=voice]').disabled = true;
  if ($('mode').value === 'voice') $('mode').value = 'auto';
  $('voiceInfo').textContent = vm + ' Alternatif: okuma modundan "Çevrimdışı" seçeneği.';
}
render(true); clock();
if (!editor.value.trim() && small.matches) settingsView(true);   // ilk açılışta metin ekleme ekranı

// ---------- Çevrimdışı motor: yükleme ve arayüz ----------
function offlineUI() {
  const box = document.createElement('div'); box.className = 'offline-box';
  box.innerHTML = '<p class="help" id="offState"></p><progress id="offProg" max="100" hidden></progress>' +
    '<div class="controls"><button type="button" id="offDownload">⬇ Modeli indir (bir kez)</button><button type="button" id="offRemove" hidden>🗑 Modeli sil</button></div>';
  document.querySelector('.voicebox').append(box);
  const st = $('offState'), mb = n => (n / 1048576).toFixed(0);
  async function refresh() {
    offlineReady = await EBSVosk.isCached();
    st.textContent = offlineReady
      ? '✓ Çevrimdışı model bu cihazda kayıtlı. Bir daha indirilmez, internetsiz de çalışır.'
      : 'Google servisi olmayan telefonlar (Huawei vb.) için. Wi-Fi ile bir kez indirin, yaklaşık 35 MB.';
    $('offDownload').hidden = offlineReady; $('offRemove').hidden = !offlineReady;
  }
  $('offDownload').onclick = async () => {
    const b = $('offDownload'), pr = $('offProg'); b.disabled = true; pr.hidden = false; pr.removeAttribute('value');
    try {
      await EBSVosk.download((g, t) => {
        if (t) pr.value = g / t * 100;
        st.textContent = t ? `İndiriliyor… %${Math.round(g / t * 100)} (${mb(g)}/${mb(t)} MB)` : `İndiriliyor… ${mb(g)} MB`;
      }, msg => { st.textContent = msg; pr.removeAttribute('value'); });
      status('Çevrimdışı model indirildi ve bu cihaza kaydedildi.');
    } catch (e) { status('Model indirilemedi: ' + e.message, true); }
    finally { b.disabled = false; pr.hidden = true; await refresh(); }
  };
  $('offRemove').onclick = async () => {
    if (confirm('Çevrimdışı model silinsin mi? Tekrar kullanmak için yeniden indirmeniz gerekir.')) { stop(); await EBSVosk.remove(); await refresh(); }
  };
  refresh();
}
function offlineOff() { offOpt.disabled = true; if ($('mode').value === 'offline') { $('mode').value = 'auto'; render(false); } }
{
  const eng = document.createElement('script'); eng.src = 'vosk-engine.js';
  eng.onload = () => { if (window.EBSVosk && EBSVosk.supported()) offlineUI(); else offlineOff(); };
  eng.onerror = offlineOff;
  document.head.append(eng);
}

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  const had = !!navigator.serviceWorker.controller; let reloaded = false;
  navigator.serviceWorker.register('./sw.js').then(r => r.update()).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !reloaded && !running) { reloaded = true; location.reload(); } });
}
})();
