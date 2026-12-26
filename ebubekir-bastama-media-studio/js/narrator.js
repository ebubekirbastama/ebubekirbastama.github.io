// Local browser speech synthesis. Text remains available if speech is unsupported.
const guides={
 cut:'Video kes: Silme seçicisi kırmızı bölümleri kaldırır. Klip seçicisi renkli aralıkları ayrı dosyalara çıkarır. I ve O ile başlangıç ve bitiş işaretle. En alttaki Kesimi başlat düğmesi gerçek çıktıyı oluşturur.',
 join:'Video birleştir: Kaynak klipleri sırala. Geçiş seçince iki klip arasındaki efekti render beklemeden izle. Tam çözünürlükte kaydet.',
 crop:'Kadraj: Oran, yakınlaştırma ve konum ayarlarıyla görüntüyü yeniden çerçevele.',
 audio:'Ses çıkar: MP3 küçük dosya, WAV ise sıkıştırılmamış ses üretir.',
 compress:'Video sıkıştır: Varsayılan kayıpsız mod akışları değiştirmeden kapsayıcıyı düzenler. Daha küçük dosya oluşmazsa kaynak korunur.',
 frame:'Kare yakala: Zamanı ve çıktı biçimini seç. Doğrudan HTTPS medya bağlantısı da kullanılabilir.',
 logo:'Logo: Görseli seç, videonun üzerinde sürükle. Köşedeki tutamaçla boyutlandır. Arka planı kaldırmak için renk, tolerans ve yumuşatma ayarlarını kullan.',
 subtitle:'Deşifre: Modeli seç, önbelleğe indir ve CPU veya GPU ile konuşmayı Türkçe metne dönüştür.',
 batch:'Toplu işlem: Tüm kaynaklara aynı ayarları uygula.',
 json:'JSON ile kes: Zaman aralıklarını gir. Ayrı klipler çıkar veya aralıkları silip kalanları birleştir.',
 history:'İşlem geçmişi: Hazır sonuçları izle, indir veya ZIP arşivi oluştur.',
 settings:'Ayarlar: Kaynak saklama, render ve proje depolama seçeneklerini yönet.',
 'react-short':'Dikey tepki videosu: Kendi videonu ve yorumlanan videoyu üst üste yerleştir, tema ve ses seç.',
 'react-wide':'Yatay tepki videosu: İki videoyu yan yana yerleştir, tema ve ses seç.',
 home:'Ana sayfa: Kullanmak istediğin medya aracını seç.'
};
const special={pick:'Yerel video veya ses dosyası seçer.',viewSource:'Orijinal kaynak videoyu gösterir.',viewEdit:'Silme aralıklarının atlandığı kurguyu gösterir.',cutRun:'Seçilen işlemi uygular ve yeni dosyayı geçmişe kaydeder.',cutExportOperation:'Kırmızı aralıkları silmek, renkli klipleri ayrı çıkarmak veya tüm aralıkları silmek arasından seçim yapar.',cancelJob:'Devam eden işçiyi veya indirmeyi durdurur. Tamamlanmış çıktılar korunur.','cancel-job':'Devam eden işlemi durdurur. Tamamlanmış çıktılar korunur.',montageTrack:'Kırmızı aralıklar çıkarıldıktan sonra kalan videonun zaman çizelgesi.',start:'Seçili aralığın kaynak videodaki başlangıç zamanı. Saate, dakikaya, saniyeye ve milisaniyeye göre düzenle.',end:'Seçili aralığın kaynak videodaki bitiş zamanı.',captureIn:'Oynatma konumunu başlangıç olarak işaretler. Klavyede I tuşu.',captureOut:'Oynatma konumunu bitiş olarak işaretler ve seçiciyi tamamlar. Klavyede O tuşu.',addRange:'Renkli bir klip seçicisi ekler. Seçili aralık ayrı video olarak çıkarılabilir.',addCut:'Kırmızı silme seçicisi ekler. Bu bölüm düzenlenmiş videodan çıkarılır.',undoCut:'Son kesim değişikliğini geri alır.',restoreAllCuts:'Kırmızı silme işaretlerinin tümünü kaldırır; kaynak içerik geri gelir.',track:'Kaynak videonun tüm zaman çizelgesi. Seçicinin uçlarını sürükleyerek zamanlarını değiştir.',cutExportMode:'Hassas mod yeniden kodlar. Hızlı kopya uygun tek MP4 aralığında anahtar karelerden keser.',cutCombineCrop:'Seçili kadraj ayarını kesimle aynı render içinde uygular.',cutExportFormat:'Hazır dosyanın video veya ses biçimini belirler.',cutExportScope:'Sadece aktif dosyayı veya tüm kaynakları işler.',setStart:'Oynatıcıdaki mevcut zamanı seçili aralığın başlangıcı yapar.',setEnd:'Oynatıcıdaki mevcut zamanı seçili aralığın bitişi yapar.',previewRange:'Seçili zaman aralığını oynatır.',fullscreen:'Önizlemeyi tam ekran gösterir.'};
export function initNarrator(getPage){
 const toggle=document.getElementById('narrator-toggle'),panel=document.getElementById('narrator-panel');let enabled=false,timer,last='';
 function say(text){if(!enabled||!text)return;panel.textContent=text;if(text===last)return;last=text;try{if('speechSynthesis'in window){speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(text);u.lang='tr-TR';const voice=speechSynthesis.getVoices().find(v=>v.lang.startsWith('tr'));if(voice)u.voice=voice;u.rate=.95;speechSynthesis.speak(u)}}catch{}}
 toggle.onclick=()=>{enabled=!enabled;toggle.setAttribute('aria-pressed',String(enabled));toggle.querySelector('span:last-child').textContent=enabled?'Anlatıcıyı kapat':'Anlatıcıyı aktifleştir';panel.hidden=!enabled;clearTimeout(timer);last='';if(enabled)say('Anlatıcı açık. Fareyi bir düğmenin, alanın veya zaman çizelgesinin üzerine getir. Ne işe yaradığını anlatayım. '+(guides[getPage()]||''));else if('speechSynthesis'in window)speechSynthesis.cancel()};
 function onTarget(e){if(!enabled||!e.target?.closest)return;const node=e.target.closest('[data-help],button,a,input,select,textarea,[role=slider],[role=button],label');if(!node||node===toggle||toggle.contains(node))return;const label=node.closest('label')?.childNodes[0]?.textContent?.trim();const name=(node.getAttribute('aria-label')||node.title||label||node.innerText||node.getAttribute('placeholder')||'').trim();const words=[
 [/^Çıktı (formatı|biçimi|çözünürlüğü)/i,'Kaydedilecek dosyanın biçimini veya piksel boyutunu belirler.'],
 [/^İnd[iı]r|Videoyu indir|Sesi indir/i,'Hazır çıktıyı cihazına indirir.'],
 [/^Önizle/i,'Sonucun görünümünü veya sesini açar; kaynak dosyayı değiştirmez.'],
 [/^ZIP64|Büyük ZIP/i,'Hazır dosyaları ZIP64 arşivinde bir araya getirir.'],
 [/^Model$/i,'Whisper konuşma tanıma modelini seçer. Büyük modeller daha fazla bellek gerektirir.'],
 [/^Donanım/i,'Deşifre için CPU veya WebGPU modunu seçer.'],
 [/^Kayıpsız|Sıkıştırma modu/i,'Kayıpsız mod akışları değiştirmez; yeniden kodlama modu kalite ayarıyla daha küçük dosya üretmeye çalışır.'],
 [/^Zaman kodu/i,'Kareyi alacağın video zamanını saniye veya saat, dakika, saniye şeklinde gir.'],
 [/^Geçiş [0-9]/i,'Birleştirme zaman çizelgesindeki bu iki klip arasına efekt seçer.'],
 [/^Logo görseli/i,'Videonun üstüne yerleştirilecek görsel dosyasını seçer.'],
 [/^Kendi videon/i,'Tepki videosunda seni gösteren kaynak videoyu seçer.'],
 [/^Yorumlanan video/i,'Yorumlamak istediğin ikinci videoyu seçer.'],
 [/^Ses kaynağı/i,'Sadece kendi sesini, diğer sesi, ikisini birlikte veya sessiz çıktıyı seçer.'],
 [/^Video süresi/i,'İki kaynağın kısa ya da uzun olanına göre çıktı bitişini belirler.'],
 [/^JSON işlemi/i,'Her zaman aralığını ayrı klip olarak çıkarır veya aralıkları silip kalan bölümleri birleştirir.']
 ];const desc=node.dataset.help||special[node.id]||words.find(([re])=>re.test(name))?.[1]|| (name?(node.matches('input,select,textarea')?name+' alanı. Değeri değiştirerek işlem ayarını belirle.':name+'. Bu kontrol, '+(guides[getPage()]||'mevcut araçta ilgili işlemi gerçekleştirir.')):guides[getPage()]);clearTimeout(timer);timer=setTimeout(()=>say(desc),350)}
 document.addEventListener('pointerover',onTarget);document.addEventListener('focusin',onTarget);window.addEventListener('hashchange',()=>{if(enabled){last='';say(guides[getPage()])}});
}
