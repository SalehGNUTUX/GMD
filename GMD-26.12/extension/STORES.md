<div dir="rtl">

# نشرُ الإضافةِ في المتاجر

الحسابُ والموافقةُ على الشروطِ لصاحبِ المشروعِ وحدَه. وما عداهما جاهزٌ هنا: الحزمُ من صفحةِ
الإصدار (أو `npm run build` ثمّ `extension/build/`)، والنصوصُ أدناه.

| المتجر | الملفّ | الرابط |
|---|---|---|
| موزيلا (فايرفوكس وما بُني عليه) | `gmd-firefox.xpi` | https://addons.mozilla.org/developers/ |
| كروم (وBrave وVivaldi وChromium) | `gmd-chrome-store.zip` | https://chrome.google.com/webstore/devconsole |
| إيدج | `gmd-chrome-store.zip` | https://partner.microsoft.com/dashboard/microsoftedge |
| أوبرا | `gmd-chrome-store.zip` | https://addons.opera.com/developer/ |

## بعدَ القبول

ضع في `extension/id.json` معرِّفَ الإضافةِ من المتجرِ في `storeIds`، ورابطَ صفحتِها في `storeLinks`
(المفتاحُ اسمُ المتصفّحِ كما في `electron/browsers.js` أو `chromium`/`firefox` للعائلةِ كلِّها).
**وبلا المعرِّفِ يرفضُ البرنامجُ اتّصالَ نسخةِ المتجر.**

والموقَّعةُ من موزيلا للتوزيعِ الذاتيّ (On your own) توضعُ في `extension/signed/gmd-firefox-signed.xpi`.

**الحالة:** فايرفوكس موقَّعةٌ للتوزيعِ الذاتيّ منذ 2026-12-18 (النسخة 26.12.2.1، حسابُ موزيلا لصاحبِ المشروع)، ولم
تُعرَض في المتجرِ بعد. كلُّ رفعٍ لرقمِ الإضافةِ في `id.json` يلزمُه توقيعٌ جديدٌ قبلَ الإصدار، وإلّا عادت مؤقّتة.

## تنبيه

الإضافةُ تطلبُ الوصولَ إلى كلِّ المواقعِ وتُنزِّلُ المقاطع، فالمراجعةُ قد تطولُ وقد تُرفَض في
متجرِ كروم خاصّة. والتثبيتُ بنقرةٍ من البرنامجِ لا يتوقّفُ على ذلك.

</div>

## Listing — English

**Name:** GMD — Media Downloader
**Summary:** Finds media and file links on a page and downloads them with the GMD app on your computer.
**Category:** Tools · **License:** GPL-3.0
**Homepage:** https://salehgnutux.github.io/GMD/ · **Privacy policy:** https://github.com/SalehGNUTUX/GMD/blob/work/PRIVACY.md

**Description**

GMD is a free and open-source media downloader for GNU/Linux. This extension connects your browser to it.

- Lists the media and file links found on the current page
- Keeps the original file, converts it to MP4, WEBM or MKV, or saves the audio only
- Filters links by type: documents, archives, images, packages and more
- Can hand the browser's own downloads to GMD (off by default)

The GMD desktop app is required: https://github.com/SalehGNUTUX/GMD. The extension talks only to the app on your computer and sends nothing to anyone else. Please download only what you have the right to.

**Single purpose:** Send media and file links from the current page to the GMD desktop app for download.

**Permission justifications**

- Host access (all sites): media and file links can be on any site; the extension reads the page's links and media response headers to list them.
- `webRequest`: reads response headers (type, size) to recognise media files. It never blocks or changes requests.
- `webNavigation`: clears the list when a tab moves to a new page.
- `tabs`: shows the list that belongs to the current tab, with its title.
- `scripting`: collects the links on the page when the popup is opened.
- `cookies`: passes the cookies of the chosen address to the local app, so downloads work where the user is signed in.
- `downloads`: hands a browser download to GMD when the user turns that option on.
- `contextMenus`: adds "Download with GMD" to the right-click menu.
- `storage`: keeps the extension's settings.
- `notifications`: tells the user when GMD is not running.
- `alarms`: checks once a minute whether GMD is running.

**Remote code:** none.

**Notes for reviewers:** start GMD first (AppImage or deb from the releases page), then open any page with a video or file links and click the icon. The extension calls `http://127.0.0.1:47815–47817` only. There is no build step for the scripts: they are plain, unminified JavaScript in `app/extension/src`.

<div dir="rtl">

## النصّ العربيّ

**الاسم:** GMD — منزّل الوسائط
**الملخّص:** يكشف المقاطع والروابط في الصفحة وينزّلها ببرنامج GMD على جهازك.

**الوصف:** GMD منزّل وسائط حرّ مفتوح المصدر لغنو/لينكس، وهذه الإضافة تصل متصفّحك به. تعرض مقاطع الصفحة وروابط ملفّاتها، وتنزّلها كما هي أو بصيغة MP4 أو WEBM أو MKV أو صوتاً فقط، وتفرز الروابط بنوعها. يلزمها برنامج GMD على الجهاز، ولا ترسل شيئاً إلى سواه. نزّل ما لك حقٌّ في تنزيله.

</div>
