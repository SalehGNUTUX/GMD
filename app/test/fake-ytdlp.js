#!/usr/bin/env node
// بديلٌ عن yt-dlp لقائمةٍ من 4 عناصر. و`FAKE_PLAN` يقولُ ما يقعُ لكلٍّ: slow أو fail أو plain (يفشلُ مجزَّأً).
const fs = require('fs'), path = require('path')
const a = process.argv.slice(2), val = k => a[a.indexOf(k) + 1]
const work = val('-P'), archive = val('--download-archive')
const plan = JSON.parse(fs.readFileSync(process.env.FAKE_PLAN, 'utf8'))
const have = fs.readFileSync(archive, 'utf8').split('\n')
;(async () => {
  let bad = 0
  for (let i = 1; i <= 4; i++) {
    console.log(`[download] Downloading item ${i} of 4`)
    if (have.includes(`site v${i}`)) { console.log(`[download] v${i}: has already been recorded in the archive`); continue }
    const file = path.join(work, 'قائمة', `${i}.mp4`)
    fs.appendFileSync(process.env.FAKE_CALLS, i + '\n')
    console.log(`GMDN|${file}`)
    console.log(`GMDI|null|3|عنصر ${i}`)
    if (plan[i] === 'slow') await new Promise(r => setTimeout(r, 60000))
    if (plan[i] === 'fail' || (plan[i] === 'plain' && a.includes('youtube:formats=dashy'))) { console.error(`ERROR: v${i}: HTTP Error 403`); bad = 1; continue }
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, 'abc')
    fs.appendFileSync(archive, `site v${i}\n`)
    console.log(`GMDK|Site|v${i}`)
    console.log(`GMDF|${file}`)
  }
  process.exit(bad)
})()
