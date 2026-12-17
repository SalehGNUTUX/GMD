/**
 * يبني إضافةَ المتصفّحِ من `extension/src` إلى `extension/build`:
 *   chromium/            مجلَّدٌ يُحمَّلُ «غيرَ محزَّم»، ومعه zip للمتجر
 *   firefox/             ومعه `gmd-firefox.xpi`
 *   gmd-chrome-store.zip لمتاجرِ كروم وإيدج وأوبرا: بلا `key` لأنّها تضعُ مفتاحَها
 *   gmd-chromium.crx     الموقَّعةُ بمفتاحِنا (`sign-crx.js`)، وهي ما يُثبَّتُ بنقرةٍ من البرنامج
 *   gmd-firefox-signed.xpi  إن وُضِعَت نسخةٌ وقّعَتها موزيلا في `extension/signed/`
 *
 * كروم على MV3، وفايرفوكس على MV2 عمداً: في MV3 عندَه لا تُمنَحُ صلاحيّةُ المواقعِ عندَ
 * التثبيت، فلا تُكشَفُ المقاطعُ حتّى يبحثَ المستخدمُ عن الصلاحيّةِ بنفسِه.
 */
const fs = require('fs'), path = require('path'), zlib = require('zlib')
const root = path.join(__dirname, '..')
const src = path.join(root, 'extension', 'src'), out = path.join(root, 'extension', 'build')
const id = require('../extension/id.json')
// للإضافةِ رقمُها: تتبدّلُ حينَ تتبدّلُ هي لا مع كلِّ إصدارٍ للبرنامج، فتبقى حزمُها الموقَّعةُ صالحة
const version = id.version

const common = {
  name: '__MSG_extName__', description: '__MSG_extDesc__', version, default_locale: 'ar',
  homepage_url: 'https://salehgnutux.github.io/GMD/',
  icons: { 16: 'icons/16.png', 32: 'icons/32.png', 48: 'icons/48.png', 128: 'icons/128.png' },
}
const perms = ['webRequest', 'webNavigation', 'tabs', 'storage', 'cookies', 'contextMenus', 'downloads', 'notifications', 'alarms']
const hosts = ['http://*/*', 'https://*/*']
const button = { default_popup: 'popup.html', default_title: 'GMD', default_icon: common.icons }
const manifests = {
  chromium: { manifest_version: 3, ...common, key: id.key, minimum_chrome_version: '116',
    permissions: [...perms, 'scripting'], host_permissions: hosts,
    background: { service_worker: 'background.js' }, action: button },
  firefox: { manifest_version: 2, ...common, permissions: [...perms, ...hosts],
    background: { scripts: ['background.js'], persistent: true }, browser_action: button,
    browser_specific_settings: { gecko: { id: 'gmd@gnutux.org', strict_min_version: '115.0',
      // ما يخرجُ من المتصفّحِ ولو إلى برنامجٍ على الجهازِ نفسِه يُصرَّحُ به: الرابطُ وكوكيزُ موقعِه
      data_collection_permissions: { required: ['browsingActivity', 'authenticationInfo'] } } } },
}

const CRC = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n })
const crc32 = b => { let c = ~0; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0 }
/** zip بتاريخٍ ثابت: الشيفرةُ نفسُها تُخرِجُ البايتاتِ نفسَها. */
function zip(dir, file) {
  const names = []
  const walk = (d, p) => fs.readdirSync(d).sort().forEach(n => { const f = path.join(d, n); fs.statSync(f).isDirectory() ? walk(f, p + n + '/') : names.push(p + n) })
  walk(dir, '')
  const parts = [], central = []
  let at = 0
  for (const name of names) {
    const raw = fs.readFileSync(path.join(dir, name)), data = zlib.deflateRawSync(raw, { level: 9 }), n = Buffer.from(name)
    const meta = Buffer.alloc(26)
    meta.writeUInt16LE(20, 0); meta.writeUInt16LE(0x800, 2); meta.writeUInt16LE(8, 4); meta.writeUInt16LE(0, 6); meta.writeUInt16LE(0x5c21, 8)
    meta.writeUInt32LE(crc32(raw), 10); meta.writeUInt32LE(data.length, 14); meta.writeUInt32LE(raw.length, 18); meta.writeUInt16LE(n.length, 22)
    const tail = Buffer.alloc(14); tail.writeUInt32LE(at, 10)
    parts.push(Buffer.from('PK\x03\x04', 'latin1'), meta, n, data)
    central.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), meta, tail, n)
    at += 30 + n.length + data.length
  }
  const c = Buffer.concat(central), end = Buffer.alloc(22)
  end.write('PK\x05\x06', 0, 'latin1'); end.writeUInt16LE(names.length, 8); end.writeUInt16LE(names.length, 10); end.writeUInt32LE(c.length, 12); end.writeUInt32LE(at, 16)
  fs.writeFileSync(file, Buffer.concat([...parts, c, end]))
}

fs.rmSync(out, { recursive: true, force: true })
const kinds = `const GMD_KINDS = ${JSON.stringify(require('../electron/fileKinds.json'))}\n`
for (const [name, manifest] of Object.entries(manifests)) {
  const dir = path.join(out, name)
  fs.cpSync(src, dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'kinds.js'), kinds)
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2))
  zip(dir, path.join(out, name === 'firefox' ? 'gmd-firefox.xpi' : 'gmd-chromium.zip'))
}
// نسخةُ المتاجر: المجلَّدُ نفسُه ببيانٍ لا مفتاحَ فيه
const store = path.join(out, 'store')
fs.cpSync(path.join(out, 'chromium'), store, { recursive: true })
const { key, ...plain } = manifests.chromium
fs.writeFileSync(path.join(store, 'manifest.json'), JSON.stringify(plain, null, 2))
zip(store, path.join(out, 'gmd-chrome-store.zip'))
fs.rmSync(store, { recursive: true })

for (const name of ['gmd-firefox-signed.xpi', 'gmd-chromium.crx']) {
  const signed = path.join(root, 'extension', 'signed', name)
  if (fs.existsSync(signed)) fs.copyFileSync(signed, path.join(out, name))
}
console.log(`browser extension ${version} → extension/build`)
