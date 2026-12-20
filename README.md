<div dir="rtl">
<div align="center">

# GMD — منزّل وسائط غنو

![GMD](https://github.com/SalehGNUTUX/GMD/blob/main/gmd-icon.png)

**GNU Media Downloader** — واجهة رسومية حديثة لتنزيل وتحويل الوسائط على غنو/لينكس.  
مبنية بـ **Electron 45 + React 18 + Tailwind CSS 3** مع دعم كامل للعربية والإنجليزية.
</div>

<div align="center">

![الإصدار](https://img.shields.io/badge/إصدار-26.12.6-brightgreen)
![الترخيص](https://img.shields.io/badge/ترخيص-GPL%20v3-blue)
![المنصة](https://img.shields.io/badge/منصة-غنو%2Fلينكس-green)
![المطور](https://img.shields.io/badge/المطور-GNUTUX-orange)

</div>

---

## 📑 جدول المحتويات

- [📸 لقطات الشاشة](#-لقطات-الشاشة)
- [✨ المميزات](#-المميزات)
- [📦 متطلبات النظام](#-متطلبات-النظام)
- [🚀 التشغيل والتطوير](#-التشغيل-والتطوير)
- [🏗️ البناء والتحزيم](#️-البناء-والتحزيم)
- [📥 تنزيل الحزم الجاهزة](#-تنزيل-الحزم-الجاهزة)
- [🏛️ البنية التقنية](#️-البنية-التقنية)
- [⌨️ الاختصارات والتقنيات](#️-الاختصارات-والتقنيات)
- [📄 الترخيص](#-الترخيص)

> سجلُّ التغييرات الكامل في [CHANGELOG.md](CHANGELOG.md).

---

## 📸 لقطات الشاشة

### النسخة الحديثة (GMD 26.12 — React)

| القائمة الرئيسة | متابعة المهامّ |
|---------|---------|
| ![القائمة الرئيسة](https://raw.githubusercontent.com/SalehGNUTUX/GMD/main/screenshots/home.webp) | ![متابعة المهامّ](https://raw.githubusercontent.com/SalehGNUTUX/GMD/main/screenshots/tasks.webp) |
| **المعرض** | **In English** |
| ![المعرض](https://raw.githubusercontent.com/SalehGNUTUX/GMD/main/screenshots/gallery.webp) | ![English](https://raw.githubusercontent.com/SalehGNUTUX/GMD/main/screenshots/en-home.webp) |

بقيّة الأقسام ومقطع تعريفيّ بالنسختين في [موقع البرنامج](https://salehgnutux.github.io/GMD/#shots).

### النسخة القديمة (GMD v1.92 — Zenity)

| العربية | English |
|---------|---------|
| ![القائمة الرئيسية - عربي](https://github.com/SalehGNUTUX/GMD/blob/main/screenshot/gmd-gui-main-menu-ar.png) | ![Main Menu - English](https://github.com/SalehGNUTUX/GMD/blob/main/screenshot/gmd-gui-main-menu-en.png) |

---

## ✨ المميزات

### تنزيل الوسائط
| الميزة | التفاصيل |
|--------|-----------|
| 📹 **تنزيل فيديو** | اختيار الجودة: أفضل متاحة، 1080p، 720p، 480p |
| 🎵 **تنزيل صوت** | صيغ: MP3، M4A، OGG، OPUS، FLAC، WAV |
| 📺 **MP4 لكلّ الأجهزة** | ‏H.264 وAAC كي يعمل على التلفاز القديم، ويُحوَّل ما خالف وحده |
| 🗜️ **تقليص الحجم** | خفيف ومتوسّط وقويّ، أو حجم تحدّده أنت — مع التنزيل أو لملفّات الجهاز |
| 🚀 **تنزيل مقسَّم** | 8 أجزاء معاً لكلّ ملفّ (من 1 إلى 32)، مع استئناف ما انقطع |
| 🗂️ **مهامّ متوازية** | أكثر من تنزيل معاً، ولكلٍّ نافذة مصغَّرة ترتفع عند الاكتمال |
| 🧩 **إضافة المتصفّح** | لعائلتَي كروم وفايرفوكس: تكشف المقاطع والروابط وترسلها إلى GMD |
| 🧠 **تنزيل وتحويل** | تنزيل وتحويل مباشر إلى أي صيغة |
| ⚡ **خيارات إضافية** | العنوان ونصّ الوصف مع زرّ نسخ · قوائم تشغيل · قنوات · ترجمات · صور مصغرة · تنزيل شامل |
| ▶️ **المشغّل** | تقديم وترجيع 10 ثوانٍ، والسابق والتالي في القائمة، وملء الشاشة، وإكمال المشاهدة من حيث توقّفت |
| 🔗 **رابط مباشر** | أيّ ملفّ برابطه، ويُحفَظ في مجلَّد نوعه. وقسم «الملفّات» يعرضه مصنّفاً بالنوع والامتداد مع بحث وترتيب وتجميع |

### معالجة الملفات المحلية
| الميزة | التفاصيل |
|--------|-----------|
| 🔄 **تحويل ملفات** | فيديو · صوت · صور (JPG، PNG، WebP، GIF، BMP) — دفعة واحدة أو عدة ملفات |
| ✂️ **قص وسائط** | تقطيع دقيق من رابط أو ملف محلي مع معاينة فيديو/صوت ومؤقت تفاعلي |
| 📋 **معلومات الوسائط** | عرض تفاصيل الفيديو قبل التنزيل (العنوان، المدة، الجودة، الصيغة) |

### الإعدادات والتخصيص
- 🌐 تبديل اللغة: عربي (RTL) ↔ إنجليزي (LTR)، بزرّ في أعلى النافذة
- 🌗 السمة: داكنة أو فاتحة أو كالنظام، بزرّ في أعلى النافذة
- 🔤 اختيار الخط: **Noto Sans Arabic** أو **Ubuntu Arabic** مع معاينة فورية
- 📁 مجلّد لكلّ نوع داخل `GMD` في التنزيلات (فيديو، صوت، مستندات، أرشيفات، صور، حزم)
- 🧲 البقاء في شريط النظام عند إغلاق النافذة، والبدء مع النظام
- ⚙️ ترميزات متقدمة عند تحويل الملفات
- 🔧 إدارة الاعتماديات: تثبيت wget، تحديث yt-dlp تلقائيّاً في الخلفيّة مع عرض رقم الإصدار
- 🖥️ إصلاح أيقونة سطح المكتب، إلغاء التثبيت الكامل

### التحديث الذاتي
- 🔔 **تحقُّق تلقائي** عند كلّ فتح ثمّ كلّ ستّ ساعات، مع رسالة عند صدور إصدار جديد (يمكن تعطيله)
- ⬇️ **تنزيل داخل البرنامج** بشريط تقدُّم وسرعة، **قابل للاستئناف** إن انقطع الاتصال، ومُتحقَّق من حجمه
- 📦 **تثبيت يناسب طريقة التثبيت**: نسخة AppImage تستبدل نفسها، وحزم deb/rpm تُسلَّم لمدير حزم النظام عبر `pkexec`
- 🧪 خيار قبول **الإصدارات التجريبية** (beta) قبل استقرارها — معطَّل افتراضياً

### واجهة المستخدم
- 🎨 سمة داكنة وأخرى فاتحة مع تأثيرات زجاجية ورسوم متحركة سلسة (framer-motion)
- 🖱️ تحكم مخصص بنافذة التطبيق (Frame-less window)
- 📊 شريط تقدم مباشر أثناء التنزيل مع إمكانية الإلغاء

---

## 📦 متطلبات النظام

| المتطلب | الحد الأدنى | الملاحظة |
|---------|------------|---------|
| **Node.js** | 22+ | للتطوير والبناء |
| **yt-dlp** | آخر إصدار | `~/.local/bin/yt-dlp` — يُثبَّت من الإعدادات |
| **ffmpeg** | أي إصدار | مطلوب للتحويل والقص |
| **wget** | اختياري | لروابط ftp وخلف الوسيط (proxy) |

---

## 🧩 إضافة المتصفّح

يقترح GMD تثبيتها حين يُفتَح متصفّح ليست فيه، وهي في **الإعدادات ← المتصفّحات** كذلك.

- **كروم وما بُني عليه** (Brave وChromium وEdge وVivaldi وOpera…): انقر «ثبّت» في نافذة GMD، ثمّ أغلق المتصفّح كلّه وافتحه. وإن لم تظهر فالطريقة اليدويّة في النافذة نفسها.
- **فايرفوكس وما بُني عليه**: موقَّعةٌ من موزيلا، فتُثبَّتُ بنقرةٍ من البرنامج وتبقى بعدَ إغلاقِ المتصفّح. ويدويّاً: افتح `about:addons`، وانقر رمزَ الترس، ثمّ «تثبيت إضافة من ملف…» واختر `gmd-firefox-signed.xpi`.

تتّصل الإضافة بالبرنامج على الجهاز نفسه (`127.0.0.1`) ولا ترسل شيئاً إلى سواه.

---

## 🚀 التشغيل والتطوير

> جميع أوامر التطوير تُنفَّذ داخل مجلَّد `app/`.

```bash
cd app

# تثبيت التبعيات
npm install

# تشغيل وضع التطوير (Vite فقط)
npm run dev

# تشغيل مع Electron
npm run electron:dev

# بناء الإنتاج
npm run build
```

---

## 🏗️ البناء والتحزيم

### باستخدام npm

```bash
# بناء جميع الحزم (AppImage + DEB + RPM)
npm run electron:build

# الفحوص (تتطلّب ffmpeg)
npm test

# بناء هدف محدد
npx electron-builder --linux AppImage
npx electron-builder --linux deb
npx electron-builder --linux rpm
```

### باستخدام سكريبتات البناء

```bash
# بناء شامل (AppImage + DEB + RPM)
./build-scripts/build.sh

# بناء AppImage فقط
./build-scripts/build-appimage.sh

# بناء DEB فقط
./build-scripts/build-deb.sh

# بناء RPM (يتراجع لـ alien تلقائياً على Debian/Ubuntu)
./build-scripts/build-rpm.sh
```

> **ملاحظة RPM**: على أنظمة Debian/Ubuntu يلزم تثبيت `alien rpm` مسبقاً:
> ```bash
> sudo apt install alien rpm
> ```

### مخرجات البناء

الحزم تُوضع في مجلد `dist-electron/`:
```
app/dist-electron/
├── GMD-26.12.6-x86_64.AppImage
├── GMD-26.12.6-amd64.deb
└── GMD-26.12.6-x86_64.rpm
```

> أسماءُ الحزمِ تختلفُ باختلافِ المعماريّةِ والصيغة: لاحقةُ المعماريّةِ في
> AppImage‏ `x86_64`/`arm64`، وفي deb‏ `amd64`/`arm64`، وفي rpm‏ `x86_64`/`aarch64`.

---

## 📥 تنزيل الحزم الجاهزة

### الإصدار 26.12.6 (الأحدث · مستقرّ)

للحواسيبِ ذاتِ المعماريّةِ **x86_64**:

| الحزمة | الرابط | التحقّق |
|--------|--------|---------|
| 🐧 **AppImage** | [GMD-26.12.6-x86_64.AppImage](https://github.com/SalehGNUTUX/GMD/releases/download/v26.12.6/GMD-26.12.6-x86_64.AppImage) | [SHA256SUMS-x64.txt](https://github.com/SalehGNUTUX/GMD/releases/download/v26.12.6/SHA256SUMS-x64.txt) |
| 🐧 **DEB** | [GMD-26.12.6-amd64.deb](https://github.com/SalehGNUTUX/GMD/releases/download/v26.12.6/GMD-26.12.6-amd64.deb) | [SHA256SUMS-x64.txt](https://github.com/SalehGNUTUX/GMD/releases/download/v26.12.6/SHA256SUMS-x64.txt) |
| 🐧 **RPM** | [GMD-26.12.6-x86_64.rpm](https://github.com/SalehGNUTUX/GMD/releases/download/v26.12.6/GMD-26.12.6-x86_64.rpm) | [SHA256SUMS-x64.txt](https://github.com/SalehGNUTUX/GMD/releases/download/v26.12.6/SHA256SUMS-x64.txt) |

وللمعماريّةِ **arm64**:
[AppImage](https://github.com/SalehGNUTUX/GMD/releases/download/v26.12.6/GMD-26.12.6-arm64.AppImage) ·
[DEB](https://github.com/SalehGNUTUX/GMD/releases/download/v26.12.6/GMD-26.12.6-arm64.deb) ·
[RPM](https://github.com/SalehGNUTUX/GMD/releases/download/v26.12.6/GMD-26.12.6-aarch64.rpm) ·
[SHA256SUMS-arm64.txt](https://github.com/SalehGNUTUX/GMD/releases/download/v26.12.6/SHA256SUMS-arm64.txt)

> وأحدثُ إصدارٍ دائماً في [صفحة الإصدارات](https://github.com/SalehGNUTUX/GMD/releases/latest).

### الإصدار 26.05.0 (سابق)

| الحزمة | الرابط | الحجم | SHA256 |
|--------|--------|-------|--------|
| 🐧 **AppImage** | [GMD-26.5.0.AppImage](https://github.com/SalehGNUTUX/GMD/releases/download/GMD-26.05/GMD-26.5.0.AppImage) | 105 MB | `bfb8386cb3bca6a547a092c2d11de3bc6f5e8a526b59a52e0a83ff5f18b0cd2c` |
| 🐧 **DEB** | [GMD-26.5.0.deb](https://github.com/SalehGNUTUX/GMD/releases/download/GMD-26.05/GMD-26.5.0.deb) | 71.1 MB | `f0d586deac8257aba29badea1ada61de973cd53c4c65b0e3d1e7d91219a197ab` |
| 🐧 **RPM** | [GMD-26.5.0.rpm](https://github.com/SalehGNUTUX/GMD/releases/download/GMD-26.05/GMD-26.5.0.rpm) | 103 MB | `8c637b0848d427099188b60fc96fa0cc391f2aea96d8b514b203571c5c41a68d` |

### الإصدار 1.92 (النسخة القديمة — Zenity)

| الإصدار | الرابط |
|---------|--------|
| **GMD-GUI (النسخة الرسومية)** | [تحميل AppImage](https://github.com/SalehGNUTUX/GMD/releases/download/GMD_1.92_Media_Downloader/GMD-GUI_GNU_Media_Downloader-x86_64.AppImage) |
| **GMD-CLI (النسخة الطرفية)** | [تحميل AppImage](https://github.com/SalehGNUTUX/GMD/releases/download/GMD_1.92_Media_Downloader/GMD_CLI_Media_Downloader-x86_64.AppImage) |

#### طرق تثبيت وتشغيل النسخة القديمة (v1.92)

**الطريقة 1: استخدام AppImage (التشغيل المباشر)**

```bash
# للنسخة الرسومية (GUI)
wget https://github.com/SalehGNUTUX/GMD/releases/download/GMD_1.92_Media_Downloader/GMD-GUI_GNU_Media_Downloader-x86_64.AppImage
chmod +x GMD-GUI_GNU_Media_Downloader-x86_64.AppImage
./GMD-GUI_GNU_Media_Downloader-x86_64.AppImage

# للنسخة الطرفية (CLI)
wget https://github.com/SalehGNUTUX/GMD/releases/download/GMD_1.92_Media_Downloader/GMD_CLI_Media_Downloader-x86_64.AppImage
chmod +x GMD_CLI_Media_Downloader-x86_64.AppImage
./GMD_CLI_Media_Downloader-x86_64.AppImage
```

**الطريقة 2: إضافة GMD إلى قائمة التطبيقات باستخدام Gearlever**

```bash
# تثبيت Gearlever
flatpak install flathub it.mijorus.gearlever

# تشغيل Gearlever
flatpak run it.mijorus.gearlever
```
ثم اسحب ملف AppImage وأفلته في نافذة Gearlever واضغط "Integrate".

**الطريقة 3: التثبيت الكامل للنسخة الطرفية (CLI)**

```bash
bash <(curl -sL "https://raw.githubusercontent.com/SalehGNUTUX/GMD/main/gmd") --install-desktop
```

**الطريقة 4: تجربة مباشرة دون تثبيت**

```bash
# للنسخة الطرفية
bash <(curl -sL https://raw.githubusercontent.com/SalehGNUTUX/GMD/main/gmd)

# للنسخة الرسومية (يجب أن يكون Zenity مثبتاً)
bash <(curl -sL https://raw.githubusercontent.com/SalehGNUTUX/GMD/main/gmd-gui)
```

#### متى تستخدم أي نسخة قديمة؟

| استخدم GMD-GUI (الرسومية) إذا: | استخدم GMD-CLI (الطرفية) إذا: |
|-------------------------------|------------------------------|
| تفضل الواجهات الرسومية | أنت مطور أو مستخدم متقدم |
| لا تريد التعامل مع سطر الأوامر | تريد دمج البرنامج في سكريبتات |
| تفضل النوافذ والقوائم المنبثقة | تعمل على خوادم بدون واجهة رسومية |

---

## 🏛️ البنية التقنية

```
app/
├── electron/
│   ├── main.js          # العملية الرئيسية — كل عمليات النظام
│   ├── runner.js        # المهامّ: تنزيل وتحويل وطوابير وتقدُّم
│   ├── segments.js      # التنزيل المقسَّم والاستئناف
│   ├── media.js         # التوافق والتقليص (ffmpeg)
│   ├── windows.js       # النوافذ المصغَّرة وأيقونة الشريط
│   ├── bridge.js        # الوصل بإضافة المتصفّح
│   ├── elevate.js       # رفع الصلاحيّة وإعادة التشغيل
│   ├── tools.js         # تحديث yt-dlp في الخلفيّة
│   ├── updater.js       # التحقُّق من التحديثات وتنزيلها وتثبيتها
│   └── preload.js       # جسر IPC بين Electron وReact
├── src/
│   ├── App.jsx          # جذر التطبيق، التوجيه بين الشاشات
│   ├── components/
│   │   ├── MainMenu.jsx       # القائمة الرئيسية
│   │   ├── Sidebar.jsx        # القائمة الجانبيّة
│   │   ├── Tasks.jsx          # متابعة المهامّ
│   │   ├── DownloadVideo.jsx  # تنزيل فيديو
│   │   ├── DownloadAudio.jsx  # تنزيل صوت
│   │   ├── DownloadConvert.jsx # تنزيل وتحويل
│   │   ├── ConvertLocal.jsx   # تحويل ملفات محلية
│   │   ├── ExtraOptions.jsx   # خيارات إضافية
│   │   ├── ClipMedia.jsx      # قص وسائط
│   │   ├── MediaInfo.jsx      # معلومات الوسائط
│   │   ├── Settings.jsx       # الإعدادات
│   │   └── UpdateManager.jsx  # واجهة التحديث الذاتي
│   ├── locales/
│   │   ├── ar.json      # الترجمة العربية (الافتراضية)
│   │   └── en.json      # الترجمة الإنجليزية
│   └── index.css        # التنسيقات العامة والخطوط
├── extension/           # إضافة المتصفّح (كروم وفايرفوكس)
├── fonts/               # خطوط مدمجة
│   ├── NotoSansArabic-Regular.ttf
│   ├── NotoSansArabic.ttf
│   ├── Ubuntu Arabic Regular.otf
│   └── Ubuntu Arabic Bold.ttf
├── build-scripts/       # سكريبتات البناء
└── public/
    └── gmd-icon.png     # أيقونة التطبيق
```

### بروتوكولات مخصصة (في التطبيق المحزَّم)
- **`app://localhost/`** — يخدم ملفات `dist/` بديلاً عن `file://` المحظور في Electron v28
- **`media://`** — يخدم ملفات الوسائط المحلية للمعاينة داخل التطبيق

### تدفق البيانات
- **المهامّ** (yt-dlp, ffmpeg، والروابط المباشرة): `App.jsx` → IPC `run-command` → `runner.js` الذي يُشغِّلها بمصفوفة وسائط بلا صدفة، وتُبثّ الحالة عبر `job-state` إلى كلّ النوافذ
- **نوافذ الحوار**: تمر عبر `showDialog()` في `main.js` مع `moveTop()` + `focus()` لضمان ظهورها
- **الإعدادات**: محفوظة في `localStorage` تحت المفتاح `gmd-settings`

---

## ⌨️ الاختصارات والتقنيات

| التقنية | الاستخدام |
|---------|-----------|
| **Electron 45** | إطار التطبيق المكتبي |
| **React 18** | واجهة المستخدم |
| **Vite 5** | أداة البناء |
| **Tailwind CSS 3** | التنسيق |
| **framer-motion** | الرسوم المتحركة |
| **i18next** | الترجمة متعددة اللغات |
| **yt-dlp** | تنزيل الوسائط |
| **ffmpeg / ffprobe** | تحويل الوسائط والمعلومات |

---

## 📄 الترخيص

**GNU General Public License v3.0**

هذا البرنامج برنامج حر ومفتوح المصدر. يمكنك إعادة توزيعه و/أو تعديله وفق شروط رخصة GNU العمومية الإصدار الثالث أو أي إصدار لاحق.

---

<div align="center">

صُنع بـ ❤️ بواسطة **[GNUTUX](https://github.com/SalehGNUTUX)** · 2026  
[مستودع المشروع](https://github.com/SalehGNUTUX/GMD) · [الموقع الإلكتروني](https://salehgnutux.github.io/GMD)

</div>

</div>
```
