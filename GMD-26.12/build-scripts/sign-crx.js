/**
 * يوقّعُ `extension/build/gmd-chromium.zip` حزمةَ CRX3 في `extension/signed/gmd-chromium.crx`.
 *
 *   node build-scripts/sign-crx.js /مسارُ/gmd-browser-extension.pem
 *
 * المفتاحُ عندَ صاحبِ المشروعِ وحدَه ولا يدخلُ المستودعَ ولا خادمَ البناء، فتُودَعُ الحزمةُ
 * موقَّعةً. ومن بدّلَ شيئاً في الإضافةِ أعادَ التوقيع، و`test/engine.js` يفشلُ إن نسيَ.
 */
const fs = require('fs'), path = require('path'), crypto = require('crypto')
const root = path.join(__dirname, '..', 'extension')
const key = crypto.createPrivateKey(fs.readFileSync(process.argv[2]))
const pub = crypto.createPublicKey(key).export({ type: 'spki', format: 'der' })
if (pub.toString('base64') !== require('../extension/id.json').key) { console.error('ليس مفتاحَ هذه الإضافة'); process.exit(1) }

const varint = n => { const b = []; while (n > 127) { b.push((n & 127) | 128); n >>>= 7 } b.push(n); return Buffer.from(b) }
const field = (no, data) => Buffer.concat([varint(no * 8 + 2), varint(data.length), data])
const u32 = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b }

const zip = fs.readFileSync(path.join(root, 'build', 'gmd-chromium.zip'))
const signed = field(1, crypto.createHash('sha256').update(pub).digest().subarray(0, 16))
const signature = crypto.sign('sha256', Buffer.concat([Buffer.from('CRX3 SignedData\0'), u32(signed.length), signed, zip]), key)
const header = Buffer.concat([field(2, Buffer.concat([field(1, pub), field(2, signature)])), field(10000, signed)])
const out = path.join(root, 'signed', 'gmd-chromium.crx')
fs.mkdirSync(path.dirname(out), { recursive: true })
fs.writeFileSync(out, Buffer.concat([Buffer.from('Cr24'), u32(3), u32(header.length), header, zip]))
console.log(out)
