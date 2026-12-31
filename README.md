<p align="center"><img src="src-tauri/icons/128x128@2x.png" width="128" alt=""></p>

<h1 align="center">Path of 50cr4735</h1>

<p align="center">Sana göre hazırlanan dersler, adım adım tırmandığın bir yol.<br>
<a href="#english">English summary below</a></p>

![Yolculuk ekranı](docs/yol.jpg)

Ne öğrenmek istediğini, hangi düzeyden hangi düzeye çıkmak istediğini ve ne kadar zamanın olduğunu
söylersin. Seçtiğin yapay zeka modeli buna göre bir yol çizer. Yoldaki her basamakta sırasıyla:

1. **Ders videosu**: sahneleri, çizimleri ve anlatımı o ders için üretilir, video bilgisayarında çizilir.
2. **Ders notu**: aynı dersin PDF'si. Uygulamada okunur, dışarıda açılır ya da kaydedilir.
3. **Quiz**: yedi soru türü, can hakkı ve puan.
4. **Görev**: öğrendiğini göstereceğin bir iş. Metin, fotoğraf ya da belge gönderirsin; model onay verirse
   basamak tamamlanır ve bir sonraki açılır.

Arayüz ve dersler Türkçe, İngilizce, Almanca, Rusça ve Çince kullanılabilir.

| | |
|---|---|
| ![Basamak ekranı](docs/basamak.jpg) | ![Ders videosu](docs/video.jpg) |
| ![Quiz](docs/quiz.jpg) | ![Açılış ekranı](docs/acilis.jpg) |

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

Model açılış ekranında seçilir, sonra ayarlardan değiştirilebilir.

| Seçenek | Gerekli olan |
|---|---|
| Claude (Anthropic), GPT (OpenAI), Gemini (Google) | Kendi API anahtarın. Kullanım o hesaba yazılır. |
| Ollama | Bilgisayarında çalışan [Ollama](https://ollama.com). Ücretsizdir, güçlü bir ekran kartı ister. |
| Başka sunucu | LM Studio, OpenRouter gibi OpenAI ile uyumlu bir adres |
| Demo | Hiçbir şey. Hep aynı örnek dersi gösterir, uygulamayı tanımak içindir. |

Videolar Windows'ta kurulu seslerle ya da Gemini anahtarın varsa Gemini sesiyle seslendirilir. İkisi de
yoksa altyazılı ve müzikli hazırlanır; eksik Windows sesi ayarlardan kurulabilir.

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

```
src-tauri/src/      çekirdek (Rust)
  ai/               model sağlayıcıları, istekler ve demo dersi
  jobs.rs           yolculuğu ve basamakları hazırlayan işler
  pdf.rs, lesson.typ  ders notunun dizgisi (Typst)
  tts.rs, video.rs, mp4.rs  seslendirme ve video dosyası
  quiz.rs           soruların denetimi ve puanlama
src-tauri/demo/     demo derslerinin metinleri
ui/js/screens/      ekranlar
ui/js/video/        video sahneleri, müzik ve kodlama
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
([SIL Open Font License](ui/assets/fonts/LICENSE-Libertinus.txt)) dağıtılır.

---

## English

Path of 50cr4735 is a personal learning app for Windows, written in Rust with Tauri. Tell it what you want to
learn, your current and target level and how much time you have; the AI model you choose lays out a path of steps.
Every step has a lesson video generated for you, a PDF with the notes, a quiz, and a final task that the model has to
approve before the next step opens. The interface and the lessons are available in English, Turkish, German, Russian
and Chinese.

Download the installer from the [latest release](https://github.com/50cr4735/path-of-50cr4735/releases/latest). It is
signed with a self-signed certificate, so Windows SmartScreen may warn you (**More info → Run anyway**). Bring your own API
key for Claude, OpenAI or Gemini, connect Ollama or any OpenAI-compatible server, or try the built-in demo without one.
Everything is stored on your computer; only what is needed to prepare your lessons is sent to the model provider
you select. Released under the [MIT License](LICENSE).
