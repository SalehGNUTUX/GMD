// كلُّ مفتاحِ ترجمةٍ حرفيٍّ في الشيفرة — `t('a.b')` — موجودٌ في ملفَّي اللغتَين.
//
// فحصُ التطابقِ بينَ ar.json وen.json لا يرى مفتاحاً غائباً عنهما معاً، وهو ما
// أظهرَ `about.copy` و`convert.files` نصّاً خاماً في الواجهة. والمفاتيحُ المركَّبةُ
// وقتَ التشغيل (`t(\`phase.${x}\`)`) لا تُرى هنا، فتُراجَعُ بالعين.
const fs = require('fs')
const path = require('path')

const root = path.join(__dirname, '..', 'src')
const flat = (o, p = '') => Object.entries(o).reduce((a, [k, v]) =>
  Object.assign(a, v && typeof v === 'object' ? flat(v, p + k + '.') : { [p + k]: v }), {})
const known = new Set(Object.keys(flat(JSON.parse(fs.readFileSync(path.join(root, 'locales', 'ar.json'))))))

const files = []
const walk = d => fs.readdirSync(d, { withFileTypes: true }).forEach(e => {
  const p = path.join(d, e.name)
  if (e.isDirectory()) { if (e.name !== 'locales') walk(p) }
  else if (/\.(jsx?|tsx?)$/.test(e.name)) files.push(p)
})
walk(root)

const missing = []
const re = /\bt\(\s*['"]([a-zA-Z0-9_]+\.[a-zA-Z0-9_.]+)['"]/g
// المفاتيحُ في جداولِ القيمِ (`label: 'menu.x'`) تُترجَمُ بـ`t(opt.label)`
const tableRe = /\b(?:label|desc|title)\s*:\s*['"]([a-zA-Z]+\.[a-zA-Z0-9_]+)['"]/g
for (const f of files) {
  const src = fs.readFileSync(f, 'utf8')
  for (const r of [re, tableRe]) {
    let m
    while ((m = r.exec(src))) {
      if (!known.has(m[1])) missing.push(`${path.relative(root, f)}: ${m[1]}`)
    }
  }
}
if (missing.length) {
  console.error('مفاتيحُ ترجمةٍ مستعمَلةٌ وغائبةٌ عن ملفَّي اللغة:\n  ' + missing.join('\n  '))
  process.exit(1)
}
console.log(`كلُّ مفاتيحِ الترجمةِ المستعمَلةِ موجودة (${files.length} ملفّاً)`)
