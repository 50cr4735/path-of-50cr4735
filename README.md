<p align="center"><img src="src-tauri/icons/128x128@2x.png" width="128" alt=""></p>

<h1 align="center">Path of 50cr4735</h1>

<p align="center">Sana göre hazırlanan dersler, adım adım tırmandığın bir yol.<br>
<a href="#english">English summary below</a></p>

![Yolculuk ekranı](docs/yol.jpg)

Ne öğrenmek istediğini, hangi düzeyden hangi düzeye çıkmak istediğini ve ne kadar zamanın olduğunu
söylersin. Seçtiğin yapay zeka modeli buna göre bir yol çizer. Yoldaki her basamakta sırasıyla:

1. **Ders videosu**: yapay zeka dersin anlatımını ve canlandırmasını o konuya özel yazar; konunun
   kendisini, insanları ve geçtiği yeri çizer. Video bilgisayarında oluşturulur.
2. **Ders notu**: aynı dersin görselli PDF'si: kapak çizimi, şemalar, grafikler, zaman çizgileri. Uygulamada okunur,
   dışarıda açılır ya da kaydedilir. Görselleri beğenmezsen yeniden çizdirebilirsin.
3. **Oyun**: o konuya özel yazılan, sahnedeki ayarlarla oynanan birkaç turluk bir oyun. Yazılamazsa üç hazır
   oyundan biri dersin bilgileriyle kurulur: Sinyal Avı, Bellek Matrisi ya da Şifre Çözücü.
4. **Quiz**: yedi soru türü, enerji hakkı ve puan.
5. **Görev**: öğrendiğini göstereceğin bir iş. Metin, fotoğraf ya da belge gönderirsin; model onay verirse
   basamak tamamlanır ve bir sonraki açılır.

Yol boyunca sana uygulamanın siber bilgesi **50cr4735** eşlik eder.

Arayüz ve dersler Türkçe, İngilizce, Almanca, Rusça ve Çince kullanılabilir.

| | |
|---|---|
| ![Basamak ekranı](docs/basamak.jpg) | ![Ders videosu](docs/video.jpg) |
| ![Derse özel oyun](docs/oyun.jpg) | ![Quiz](docs/quiz.jpg) |
| ![Görselli ders notu](docs/pdf.jpg) | ![Terim listesi](docs/terimler.jpg) |
| ![Kaynak seçeneği](docs/kaynak.jpg) | ![Açılış ekranı](docs/acilis.jpg) |

## Terim listesi

Her basamakta geçen yeni terimler, yabancı sözler, formüller, adlar ve tarihler yolculuğun **Terimler** listesinde
toplanır. Listede arama yapabilir, türe göre süzebilir ve kendini denemek için anlamları gizleyebilirsin. **Quiz oluştur**
düğmesi listeden quiz kurar: neyin sorulacağını ve kaç terim olacağını sen seçersin, en az bildiklerin önce gelir. Üç kez
doğru bilinen terim öğrenilmiş sayılır. Bu quiz yapay zeka kullanmaz.

## Tek bir konu için video, oyun ya da PDF

Yolculuk başlatmadan da bir konu hakkında tek bir parça yaptırabilirsin. Ana ekrandaki büyük düğmenin çevresinde
bunun için üç küçük düğme vardır. Konuyu, özel isteklerini, konuyu ne kadar bildiğini ve istersen belgelerini verirsin;
ayrıntıyı (sade, dengeli, derin) ve uzunluğu (kısa, orta, uzun) sen seçersin:

![Tek bir konu için video](docs/olustur.jpg)

| | Uzunluk | Türe özel seçim |
|---|---|---|
| **Video** | 1 dakika ya da daha az, yaklaşık 5 dakika, 10 dakika ya da daha fazla | ders gibi, hikâye gibi ya da soru cevapla anlatım |
| **Oyun** | 3-4, 5-6 ya da 7-8 tur | kolay, dengeli ya da zor |
| **PDF** | 2-3, 4-5 ya da 7-9 bölüm | konu anlatımı, özet ya da cevapları son sayfada olan çalışma kâğıdı |

Uzun videonun programı bölüm bölüm yazılır ve tek filmde birleştirilir. Bu yüzden daha çok yapay zeka kullanır; yalnızca
çizimi de yaklaşık videonun süresi kadar sürer.

Bunlar ana ekranda **Oluşturdukların** listesinde durur. Puan kazandırmaz, ders dosyasıyla paylaşılmaz; videoyu ve PDF'i
bilgisayarına kaydedebilirsin.

## Derse özel canlandırma ve oyun

Yapay zeka, videonun canlandırmasını ve oyunu küçük birer program olarak yazar. Çizim takımı uygulamayla birlikte
gelir, bu yüzden başka bir şey kurman gerekmez.

- Derinliğin önemli olduğu konularda (gezegenler, moleküller, geometrik cisimler, makineler) sahne üç boyutlu kurulur;
  kamera çevresinde dolaşır.
- Program, dosyalarına ve internete erişemeyen kilitli bir alanda çalışır.
- Önce baştan sona denenir. Hata çıkarsa yapay zekaya en çok iki kez düzelttirilir; yine olmazsa hazır sahneler ve
  hazır oyunlar kullanılır, ders yarım kalmaz.
- Sonucu beğenmezsen video ve oyun ekranlarındaki **Yeniden yap** düğmesiyle baştan yazdırabilirsin.
- Bu yöntem daha çok yapay zeka kullanır. Ayarlardaki **Her derse özel canlandırma ve oyun yazılsın** seçeneğini
  kapatırsan hazır sahneler ve oyunlar kullanılır. Ollama'da bu seçenek kapalı gelir.

## Öğrenci, öğretmen ve normal mod

Uygulama ilk açıldığında nasıl kullanılacağı sorulur. Seçim sonradan bilgiler ekranından ya da ayarlardan değiştirilebilir.

![Mod seçimi](docs/modlar.jpg)

| Mod | Ne sorulur | Ne yapılır |
|---|---|---|
| **Öğrenci** | Yalnızca ad ve soyad | Öğretmenin verdiği ders dosyası eklenir ve izlenir. Yapay zeka hesabı ve internet gerekmez. Görevin ölçütlerini öğrenci kendisi işaretler. |
| **Öğretmen** | Ad, soyad, branş; öğrencilerin düzeyi, yaş aralığı, sınıfı, ilgi alanları, dikkat edilecekler; model | Dersler sınıfa göre yazılır, bütün basamaklara istenen sırayla bakılır, hazır dersler dosya olarak paylaşılır. |
| **Normal** | Ad, soyad, yaş, eğitim, ilgi alanları; model | Kendi yolculuğunda ilerlersin. Dersler yine dışa ve içe aktarılabilir. |

### Ders dosyası (`.pos`)

Yolculuk kartındaki ya da haritadaki **Paylaş** düğmesi hazır dersleri tek dosyaya koyar. Eksik dersler aynı pencereden
sırayla hazırlatılabilir. Dosya iki boyda kaydedilir: videolar içinde (büyük, hemen izlenir) ya da küçük dosya (videoları
alan bilgisayar çizer).

- Alan kişi **Ders dosyası ekle** düğmesini kullanır, dosyayı ana ekrana sürükler ya da dosyaya çift tıklar.
- Aynı yolculuğun yeni dosyası eklenince dersler güncellenir, öğrencinin ilerlemesi durur.
- İlerlemen, hedefin, sınıf bilgilerin ve eklediğin belgeler dosyaya girmez.

## Kendi belgenle öğrenmek

Yolculuğu başlatırken PDF, Word, PowerPoint, Excel, metin ya da görsel ekleyebilirsin. Belge eklediğinde
derslerin ona ne kadar bağlı kalacağını da seçersin:

| Seçenek | Ne yapar |
|---|---|
| **Sadece kaynağa bağlı kal** | Yalnızca belgendeki bilgiler öğretilir ve hiçbiri atlanmaz. Yol belgeye göre bölünür; her ders notu kaynakla karşılaştırılır, eksik kalan eklenir, kaynakta olmayan çıkarılır. |
| **Kaynağı referans al** | Belgen temel alınır. Konuyla ilgili olup belgede bulunmayan bilgilere de yer verilebilir; bunlar seçtiğin modelin kendi bilgisinden gelir, uygulama internette arama yapmaz. |

## Kurulum

Windows 10 ya da 11 (64 bit) gerekir.

1. [Son sürüm](https://github.com/50cr4735/path-of-50cr4735/releases/latest) sayfasından
   `POS_<sürüm>_x64-setup.exe` dosyasını indir ve çalıştır. Yönetici izni istemez.
2. Windows "Kişisel bilgisayarınızı korudu" uyarısı verebilir: kurulum dosyası kendinden imzalı bir
   sertifikayla imzalanır, ücretli bir sertifika kuruluşuyla değil. **Ek bilgi → Yine de çalıştır** ile
   devam edilir. Dosyayı `SHA256SUMS.txt` ile karşılaştırarak denetleyebilirsin.
3. Yeni sürümler için açılış ekranındaki **Güncelle** düğmesi yeterlidir. İndirilen dosya, uygulamanın
   içindeki anahtarla doğrulanmadan çalıştırılmaz.

## Yapay zeka modeli

Model açılış ekranında seçilir, sonra ayarlardan değiştirilebilir. Üç yol vardır:

| Seçenek | Gerekli olan |
|---|---|
| **Kendi sohbetim** | Gemini, ChatGPT, Claude gibi bir yapay zekanın sohbet hesabı. Anahtar istemez, API ücreti çıkmaz. |
| **API ile kullanım** | Tıklayınca modeller açılır, aşağıdaki tablodan birini seçersin. |
| **Demo** | Hiçbir şey. Hep aynı örnek dersi gösterir, uygulamayı tanımak içindir. |

![Model seçimi](docs/model.jpg)

### API ile kullanım

| Model | Gerekli olan |
|---|---|
| Claude (Anthropic), GPT (OpenAI), Gemini (Google) | Kendi API anahtarın. Kullanım o hesaba yazılır. |
| Ollama | Bilgisayarında çalışan [Ollama](https://ollama.com). Ücretsizdir, güçlü bir ekran kartı ister. |
| Başka sunucu | LM Studio, OpenRouter gibi OpenAI ile uyumlu bir adres |

### Kendi sohbetinle, API'siz

1. **Metni kopyala** düğmesine basarsın.
2. Metni kullandığın yapay zekanın sohbetine yapıştırıp gönderirsin.
3. Cevabı kopyalar, uygulamaya döner ve **Cevabı yapıştır** düğmesine basarsın.

![Kendi sohbetinle çalışma](docs/sohbet.jpg)

Uygulama hiçbir yapay zeka sayfasını açmaz ve panonu kendiliğinden okumaz; cevap ancak sen yapıştırınca alınır.

- Yolun planı için bir, her basamak için bir gidiş geliş yeter: ders notu, derse özel film ve oyun, quiz ve görev tek
  cevapta gelir. Görevin incelenmesi ayrı bir kopyalamadır, çünkü önce görevi yapman gerekir.
- Tek başına istenen 10 dakikalık video iki seferde yazılır: sohbetine iki metin götürürsün.
- Basamağın metni uzundur. Sohbet kutusuna sığmazsa **Dosya olarak al** düğmesi onu `request.txt` dosyası olarak verir.
  Sohbet cevabı dosya olarak verdiyse dosyayı pencereye bırakabilirsin.
- Film ya da oyun çalışmazsa kısa bir düzeltme istenir; atlarsan hazır sahneler ve oyunlar kullanılır.
- Cevap eksik, yarım ya da bozuksa sağlam kısımlar kalır; uygulama yalnızca gerisi için aynı sohbete yapıştırılacak
  kısa bir metin hazırlar.
- **Sonra** dersen istek bekler. Uygulamayı kapatırsan basamağı açınca yeniden hazırlanır.
- Sadece kaynağa bağlı kalınan derslerde notu kaynakla ayrıca karşılaştıran ikinci denetim bu modda yapılmaz;
  sohbetten cevabı vermeden önce kendisinin karşılaştırması istenir.

### Ses

Türkçe dersleri uygulamayla gelen Yazgı sesleri okur; internet ve anahtar istemez. Dördü erkek, dördü kadın sekiz
ses vardır, ayarlardan dinleyip seçebilirsin. Öbür diller Windows'ta kurulu seslerle ya da Gemini anahtarın varsa
Gemini sesiyle seslendirilir. İkisi de yoksa video altyazılı ve müzikli hazırlanır; eksik Windows sesi ayarlardan
kurulabilir.

Dil derslerinde anlatım dersin diliyle, öğretilen dilin sözleri o dilin kendi sesiyle okunur: Türkçe anlatılan bir
İngilizce dersinde İngilizce cümleleri Windows'un İngilizce sesi söyler. O dilin sesi yoksa ses **Otomatik** seçiliyken
ve Gemini anahtarın varsa dersi baştan sona Gemini okur; değilse basamak ekranı eksik sesi kurmayı önerir.

## Verilerin

- Bilgilerin, yolculukların, videolar ve notlar yalnızca bilgisayarında durur
  (`%APPDATA%\com.pathof50cr4735.pos`). Uygulamanın kendi sunucusu yoktur, kullanım verisi toplamaz.
- API anahtarları dosyaya yazılmaz, Windows Kimlik Bilgileri Yöneticisi'nde saklanır.
- Dersleri hazırlamak için adın, yaşın, eğitimin, mesleğin, ilgi alanların, hedefin, eklediğin belgeler ve görev yanıtların
  seçtiğin modelin sağlayıcısına gönderilir. Ollama seçilirse bunlar da bilgisayarından çıkmaz.

## Geliştirme

Depo Git'in SHA-256 biçimini kullanır; klonlamak için Git 2.30 ya da üstü gerekir.

Gerekenler: Rust (MSVC), Visual Studio C++ derleme araçları ve Tauri komutu
(`cargo install tauri-cli --locked`). Node.js gerekmez; arayüz düz HTML, CSS ve JavaScript'tir.

```powershell
cargo tauri dev            # src-tauri klasöründe: geliştirme sürümünü açar
cargo test --lib           # testler
cargo clippy --all-targets # kod denetimi
```

`POS_DATA_DIR` ortam değişkeni verilirse kayıtlar o klasörde tutulur; denemeler gerçek yolculuklara karışmaz.

`tauri.conf.json` içindeki `additionalBrowserArgs`, yapay zekanın yazdığı hatalı bir programın belleği doldurmasını
1 GB'ta durdurur. Baştaki iki seçenek wry'nin varsayılanlarıdır; wry güncellenince onlar da karşılaştırılmalıdır.

```
src-tauri/src/      çekirdek (Rust)
  ai/               model sağlayıcıları, istekler ve demo dersi
  ai/studio/        film ve oyun yazdıran kılavuzlar ve örnekleri
  jobs.rs           yolculuğu ve basamakları hazırlayan işler
  rehearsal.rs      yazılan programın denenmesi
  pdf.rs, lesson.typ  ders notunun dizgisi (Typst)
  tts.rs, narration.rs, video.rs, mp4.rs  seslendirme ve video dosyası
  turkish.rs, reading.rs  uygulamayla gelen Türkçe sesler ve metnin okunuşu
  quiz.rs           soruların denetimi ve puanlama
  terms.rs          terim listesi ve listeden quiz
  pictures.rs       PDF görsellerinin denetimi ve çizime hazırlanması
  game.rs           oyun içeriğinin denetimi
  source.rs         kaynağa bağlı kalma: belgeyi bölme ve notu denetleme
src-tauri/demo/     demo derslerinin metinleri, filmleri ve oyunları
src-tauri/yazgi/    Yazgı seslerinin hesabı ve ses dosyaları
src-tauri/okur/     Okur'un metin bölümü: sayı, tarih ve kısaltmaların okunuşu
ui/js/screens/      ekranlar
ui/js/lab/          yapay zekanın yazdığı programları kilitli alanda çalıştıran çizim takımı
ui/js/vendor/       üç boyutlu sahneleri çizen Three.js; yalnızca onu kullanan programlara yüklenir
ui/js/games/        derse özel oyunun ekranı ve üç hazır oyun
ui/js/video/        hazır video sahneleri, müzik ve kodlama
ui/i18n/            beş dilin metinleri
scripts/            anahtar, imza ve yayın betikleri
```

Çekirdek Windows'a özgü parçaları (Windows sesleri, çökme sonrası toparlanma) ayrı tutar; Linux ve Android
sürümleri aynı koddan çıkarılacaktır.

### Yeni sürüm yayımlamak

İki imza vardır: biri kurulum dosyasını (Authenticode), öbürü güncellemeleri imzalar. Anahtarlar depoda değil,
geliştiricinin bilgisayarında `%USERPROFILE%\.tauri` klasöründedir ve `scripts\keys.ps1` ile bir kez oluşturulur.

1. `src-tauri\Cargo.toml` içindeki `version` değerini yükselt.
2. `powershell -ExecutionPolicy Bypass -File scripts\release.ps1 -Notes "Bu sürümde neler değişti"` komutuyla derle ve
   imzala. Dosyalar `dist\v<sürüm>` klasörüne konur.
3. Kurulum dosyasını dene, değişiklikleri kaydedip `main` dalına gönder.
4. `powershell -ExecutionPolicy Bypass -File scripts\publish.ps1` komutuyla yayımla. Etiketi ve imzalı dosyaları Git ile
   gönderir; sürümü [GitHub Actions](.github/workflows/release.yml) açar, elle dosya yüklemek gerekmez.

**Güncelle** düğmesi son sürümün `latest.json` dosyasını okur. Güncelleme anahtarı kaybolursa kurulu uygulamalara
bir daha güncelleme gönderilemez; yedeği alınmalıdır.

## Lisans

Kod [MIT lisansı](LICENSE) ile açıktır. Uygulama [Tauri](https://tauri.app) ve [Typst](https://typst.app) üzerine
kuruludur; [Libertinus](https://github.com/alerque/libertinus) yazı tipi kendi lisansıyla
([SIL Open Font License](ui/assets/fonts/LICENSE-Libertinus.txt)) dağıtılır. Üç boyutlu sahneleri
[Three.js](https://threejs.org) 0.188.0 çizer ([MIT](ui/js/vendor/three/LICENSE)); dosyaları değiştirilmeden durur.

Türkçe sesler [Yazgı-TTS-1](https://huggingface.co/erkamk/yazgi-tts-1)'dir, © 2026 Erkam Kavak,
[Apache 2.0](src-tauri/yazgi/LICENSE). Yapay seslerdir. Model PyTorch'tan Rust'a uyarlandı, ağırlıkları 8 bite
indirildi. Eğitildiği kayıtlar (Alania, YODAS2, Common Voice, MediaSpeech, FLEURS) ve lisansları
[NOTICE](src-tauri/yazgi/NOTICE) dosyasındadır; YODAS2 videolarının sahipleri modelin
[ATTRIBUTION.md](https://huggingface.co/erkamk/yazgi-tts-1/blob/main/ATTRIBUTION.md) listesindedir.

Sayıların ve tarihlerin okunuşu [Okur](https://huggingface.co/ahakan/okur-tts)'un metin bölümüyle bulunur, © 2026 Ahmet
Hakan Beşel, [Apache 2.0](src-tauri/okur/LICENSE). Okur'un sesi artık kullanılmaz.

---

## English

Path of 50cr4735 is a personal learning app for Windows, written in Rust with Tauri. Tell it what you want to
learn, your current and target level and how much time you have; the AI model you choose lays out a path of steps.
Every step has a lesson video, a PDF with the notes, a short game about the topic, a quiz, and a final task that the
model has to approve before the next step opens. The model writes the animation of the video and the game as small
programs made for that lesson; your computer tries them in a sandbox without access to your files or the internet and
draws the video itself. If a program cannot be repaired, built-in scenes and games take its place. Add your own documents and choose whether the
lessons teach only what is in them, and all of it, or use them as a reference and add related knowledge. The interface
and the lessons are available in English, Turkish, German, Russian and Chinese.

The PDF has drawings, diagrams and charts. New terms, foreign words, formulas and names of every step are collected in a
list, and you can make a quiz from that list without using the AI.

You can also ask for a single **video**, **game** or **PDF** about one topic without starting a path. The small buttons
around the main one let you choose its length (for a video: 1 minute or less, about 5 minutes, 10 minutes or more), its
level of detail and a style: lesson, story or questions for a video, the difficulty of a game, and notes, a summary or a
worksheet with answers for a PDF.

On first launch you choose how to use the app. **Student** asks only for a name and opens lesson files from a teacher,
without any AI account. **Teacher** asks about the class (level, ages, interests), writes the lessons for it and shares them.
**Personal** is your own learning path. **Share** puts finished lessons into one `.pos` file, with the videos or as a small
file whose videos are drawn on the receiving computer. Your progress, goal, class details and documents stay out of it.

Download the installer from the [latest release](https://github.com/50cr4735/path-of-50cr4735/releases/latest). It is
signed with a self-signed certificate, so Windows SmartScreen may warn you (**More info → Run anyway**).

There are three ways to choose the AI. **My own chat** works by copy and paste with a chat such as Gemini, ChatGPT or Claude,
without a key and without API costs: copy the text the app prepares, paste it into your chat, then copy the answer and press
the paste button. The app opens no AI website and never reads your clipboard by itself. **Use with an API** holds Claude,
OpenAI and Gemini with your own key, Ollama, and any OpenAI-compatible server. **Demo** shows a sample lesson without any AI.

Everything is stored on your computer; only what is needed to prepare your lessons is sent to the model provider
you select. Released under the [MIT License](LICENSE).
