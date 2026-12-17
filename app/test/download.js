// تنزيلٌ حقيقيٌّ من يوتيوب عبرَ المحرّك — يلزمُه شبكةٌ وyt-dlp، ولذلك خارجَ `npm test`.
const fs = require('fs'), os = require('os'), path = require('path')
const { pathToFileURL } = require('url')
const { createRunner } = require('../electron/runner')
const { createDirs } = require('../electron/dirs')
const media = require('../electron/media')
const YT = path.join(os.homedir(), '.local/bin/yt-dlp')
const SHORT = 'https://www.youtube.com/watch?v=jNQXAC9IVRw'      // 19 ثانية
const LONG = 'https://www.youtube.com/watch?v=aqz-KE-bpKQ'       // 1080p60 ولا H.264 بغيرِ ستّين

let pass = 0, fail = 0
const check = (l, ok, x = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${l}${x ? '  — ' + x : ''}`) }
;(async () => {
  const src = fs.mkdtempSync(path.join(__dirname, 'fixtures', 'mod-'))
  // وحداتُ الواجهةِ ESM بلا لاحقة، فتُنسَخُ بلاحقةِ mjs لتُجرَّبَ كما هي
  for (const f of ['requests', 'quality']) fs.writeFileSync(path.join(src, f + '.mjs'), fs.readFileSync(path.join(__dirname, '../src', f + '.js'), 'utf8').replace("'./quality'", "'./quality.mjs'"))
  const { videoStep, audioStep } = await import(pathToFileURL(path.join(src, 'requests.mjs')))
  const tmp = fs.mkdtempSync(path.join(__dirname, 'fixtures', 'dl-'))
  const seen = {}
  const runner = createRunner({ ytdlp: YT, allowed: new Set([YT, 'ffmpeg']), settings: () => ({ segments: 8, parallel: 3 }),
    dirs: createDirs({ dbFile: path.join(tmp, 'd.json'), downloads: tmp }), workDb: path.join(tmp, 'w.json'), canRead: () => true,
    emit: (c, s) => { if (c === 'job-state') (seen[s.jobId] = seen[s.jobId] || []).push({ ph: s.phase, p: s.percent }) } })
  const go = async (id, step) => {
    const t = Date.now()
    const r = await runner.run({ jobId: id, title: id, jobs: [{ ...step, bin: YT }] })
    const info = r.files[0] && await media.probe(r.files[0])
    console.log(`      ${id}: ${((Date.now() - t) / 1000).toFixed(0)}s  ${[...new Set((seen[id] || []).map(x => x.ph))].join('→')}  ${r.files.map(f => path.relative(tmp, f)).join(' | ')}`)
    if (!r.success) console.log(r.output.split('\n').slice(-6).join('\n'))
    return { r, info }
  }
  const drops = id => ['downloading', 'converting', 'shrinking'].flatMap(ph => { const l = seen[id].filter(x => x.ph === ph && x.p !== null).map(x => x.p); return l.flatMap((x, i) => (i && x < l[i - 1] ? [`${id}/${ph}: ${l[i - 1]}→${x}`] : [])) })
  const steady = id => ['downloading', 'converting', 'shrinking'].every(ph => { const l = seen[id].filter(x => x.ph === ph && x.p !== null).map(x => x.p); return l.every((x, i) => !i || x >= l[i - 1]) })

  const dest = path.join(tmp, 'v')
  const [a, b, c] = await Promise.all([
    go('video', videoStep({ url: SHORT, dest, quality: '1080p', container: 'mp4' })),
    go('mp3', audioStep({ url: SHORT, dest, format: 'mp3' })),
    go('m4a', audioStep({ url: SHORT, dest, format: 'm4a' })),
  ])
  check('a YouTube video plays on every device', media.isUniversal(a.info), JSON.stringify(a.info?.video))
  check('mp3 and m4a are audio', b.info?.audio.codec === 'mp3' && c.info?.audio.codec === 'aac' && !c.info.video)
  const clip = await go('clip', videoStep({ url: LONG, dest, quality: '1080p', container: 'mp4', clip: { from: 60, to: 72 } }))
  check('a 1080p60 clip becomes 30 fps, trimmed and universal', media.isUniversal(clip.info) && Math.abs(clip.info.duration - 12) < 2.5, JSON.stringify(clip.info?.video) + ' ' + clip.info?.duration)
  if (process.env.FAST) { /* بلا التقليصِ الطويل */ } else {
  const small = await go('small', videoStep({ url: LONG, dest, quality: '720p', container: 'mp4', shrink: { sizeMB: 25 } }))
  check('a download shrinks to the requested size', small.info?.size > 0 && small.info.size <= 25 * 1048576 * 1.02, String(small.info?.size))
  }
  const webm = await go('webm', videoStep({ url: SHORT, dest, quality: '480p', container: 'webm' }))
  check('webm stays webm', /webm/.test(webm.info?.format || ''), webm.info?.video?.codec)
  check('percentages never go backwards within a phase', Object.keys(seen).every(steady), Object.keys(seen).flatMap(drops).slice(0, 8).join(' · '))
  check('no work folders are left', !fs.readdirSync(dest).some(n => n.startsWith('.gmd-')), fs.readdirSync(dest).join(' | '))
  const bad = await go('bad', videoStep({ url: 'https://www.youtube.com/watch?v=aaaaaaaaaaa', dest, quality: '720p', container: 'mp4' }))
  check('an unavailable video fails with its reason', !bad.r.success && /ERROR:/.test(bad.r.output))
  if (!process.env.KEEP) fs.rmSync(tmp, { recursive: true, force: true })
  fs.rmSync(src, { recursive: true, force: true })
  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.log(e.stack); process.exit(2) })
