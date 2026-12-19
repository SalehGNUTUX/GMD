// فحوصُ المحرّكِ بلا Electron: التنزيلُ المقسَّمُ والتوافقُ والتقليصُ والطابور.
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto')
const { execFileSync } = require('child_process')
const { fetchFile, sanitizeName, cookieHeader } = require('../electron/segments')
const media = require('../electron/media')
const { createRunner } = require('../electron/runner')
const { createDirs, typeOf } = require('../electron/dirs')
const { YtDlpProgress, FfmpegProgress } = require('../electron/progress')

let pass = 0, fail = 0
const check = (label, ok, extra = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${extra ? '  — ' + extra : ''}`) }
const fixtures = process.env.GMD_TEST_TMP || path.join(__dirname, 'fixtures')
fs.mkdirSync(fixtures, { recursive: true })
const tmp = fs.mkdtempSync(path.join(fixtures, 'engine-'))
const sha = b => crypto.createHash('sha1').update(b).digest('hex')
const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a])

;(async () => {
  const blob = crypto.randomBytes(24 * 1024 * 1024 + 777)
  const stats = { ranges: 0, live: 0, peak: 0, served: 0, cookie: null }
  let dropAfter = 0, refuseAbove = 0, hang = null
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x')
    if (u.pathname === '/redir') { res.writeHead(302, { Location: '/file.zip' }); return res.end() }
    if (u.pathname === '/evil') { res.writeHead(302, { Location: 'file:///etc/passwd' }); return res.end() }
    if (u.pathname === '/404') { res.writeHead(404); return res.end() }
    if (u.pathname === '/plain') { res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': 5000 }); return res.end(blob.subarray(0, 5000)) }
    stats.cookie = req.headers.cookie || null
    const name = Buffer.from('تقرير.zip').toString('latin1')
    const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '')
    const start = m ? +m[1] : 0, end = m && m[2] ? +m[2] : blob.length - 1
    if (refuseAbove && stats.live >= refuseAbove) { res.writeHead(503); return res.end() }
    stats.live++; stats.peak = Math.max(stats.peak, stats.live); stats.ranges++
    res.on('close', () => { stats.live-- })
    // الترويسةُ أوّلاً: Node يُعيدُ ترميزَها إن سبقَها الطول
    res.writeHead(m ? 206 : 200, [...(u.pathname === '/named' ? ['Content-Disposition', `attachment; filename="${name}"`] : []),
      'Content-Length', end - start + 1, 'ETag', '"v1"', 'Accept-Ranges', 'bytes',
      ...(m ? ['Content-Range', `bytes ${start}-${end}/${blob.length}`] : [])])
    let pos = start
    const step = () => {
      if (res.destroyed) return
      if (dropAfter && pos - start >= dropAfter) { dropAfter = 0; return res.destroy() }
      if (hang && pos - start > 1536 * 1024) { hang(); return }
      const next = Math.min(pos + 65536, end + 1)
      stats.served += next - pos
      res.write(blob.subarray(pos, next)); pos = next
      if (pos > end) return res.end()
      setTimeout(step, 8)
    }
    step()
  }).listen(0, '127.0.0.1')
  await new Promise(r => server.once('listening', r))
  const base = `http://127.0.0.1:${server.address().port}`
  const get = (p, o = {}) => fetchFile({ url: base + p, dir: path.join(tmp, o.d || 'a'), segments: 8, ...o })

  // ── حزمةُ الإضافةِ الموقَّعة: ما بداخلِها هو ما في المصدرِ الآن ──
  const build = path.join(__dirname, '..', 'extension', 'build')
  const crx = fs.readFileSync(path.join(build, 'gmd-chromium.crx'))
  check('the signed extension matches its source (run sign-crx.js)', crx.subarray(0, 4).toString() === 'Cr24'
    && crx.subarray(12 + crx.readUInt32LE(8)).equals(fs.readFileSync(path.join(build, 'gmd-chromium.zip'))))
  check('the store package carries no key', !fs.readFileSync(path.join(build, 'gmd-chrome-store.zip')).equals(fs.readFileSync(path.join(build, 'gmd-chromium.zip'))))

  // ── التنزيلُ المقسَّم ──
  const ticks = []
  const r = await get('/file.zip', { onProgress: x => ticks.push(x) })
  check('segmented download is byte-identical', sha(fs.readFileSync(r.path)) === sha(blob) && path.basename(r.path) === 'file.zip')
  check('eight connections at once', stats.peak === 8, 'peak=' + stats.peak)
  check('progress reaches the exact size and never goes back', ticks.at(-1).done === blob.length && ticks.every((t, i) => !i || t.done >= ticks[i - 1].done))
  dropAfter = 900000
  const d = await get('/named', { d: 'b' })
  check('a dropped connection resumes and the file is intact', sha(fs.readFileSync(d.path)) === sha(blob))
  check('a UTF-8 server file name is kept', path.basename(d.path) === 'تقرير.zip', path.basename(d.path))
  refuseAbove = 3
  const s = await get('/file.zip', { d: 'c' })
  refuseAbove = 0
  check('a server that refuses many connections still completes', sha(fs.readFileSync(s.path)) === sha(blob))
  const ac = new AbortController(); let hung = 0
  hang = () => { if (++hung === 8) ac.abort() }
  const cut = await get('/file.zip', { d: 'r', signal: ac.signal }).catch(e => e)
  hang = null
  check('cancelling stops the download', cut.code === 'cancelled', String(cut.code || cut))
  stats.served = 0
  const res2 = await get('/file.zip', { d: 'r' })
  check('an interrupted download resumes, not restarts', sha(fs.readFileSync(res2.path)) === sha(blob) && stats.served < blob.length - 3e6, `${stats.served} of ${blob.length}`)
  const p = await get('/plain', { d: 'p' })
  check('a server without ranges works, and the type names the file', fs.statSync(p.path).size === 5000 && path.basename(p.path) === 'plain.pdf')
  check('redirects are followed', path.basename((await get('/redir', { d: 'q' })).path) === 'file.zip')
  check('a redirect out of http is refused', (await get('/evil', { d: 'e' }).catch(e => e)).code === 'bad-url')
  check('HTTP errors are reported', /404/.test((await get('/404', { d: 'f' }).catch(e => e)).message))
  check('file names cannot escape the folder', sanitizeName('../../etc/pass:wd') === '_.._etc_pass_wd', sanitizeName('../../etc/pass:wd'))
  const jar = [{ name: 'a', value: '1', domain: '.site.org', path: '/' }, { name: 'b', value: '2', domain: 'other.org', path: '/' }, { name: 's', value: '3', domain: 'site.org', path: '/', secure: true }]
  check('cookies go only to their own host', cookieHeader(jar, 'http://dl.site.org/x') === 'a=1' && cookieHeader(jar, 'https://evil-site.org/') === '')

  // ── المجلَّدات ──
  const dl = path.join(tmp, 'Downloads'); fs.mkdirSync(path.join(dl, 'GMD', 'video'), { recursive: true })
  const dirs = createDirs({ dbFile: path.join(tmp, 'dirs.json'), downloads: dl })
  check('packages and archives are sorted by type', typeOf('a.deb') === 'packages' && typeOf('b.tar.zst') === 'archives' && typeOf('c.xyz') === 'other')
  check('an existing folder is reused whatever its case', dirs.get('video') === path.join(dl, 'GMD', 'video') && dirs.get('audio').endsWith('GMD/Audio'))
  dirs.set('images', '/home/x/pics')
  check('a pinned folder sticks, and unpinning returns the built-in', dirs.get('images') === '/home/x/pics' && dirs.set('images', null) && dirs.get('images').endsWith('GMD/Images'))

  // ── التقدُّم ──
  const y = new YtDlpProgress()
  y.feed('GMDI|[{"filesize": 900, "vcodec": "avc1"}, {"filesize": 100, "vcodec": "none"}]|1000|T|x')
  const a1 = y.feed('GMDP|downloading|450|900|NA|1|NA|NA'); y.feed('GMDP|finished|900|900|NA|1|NA|NA')
  const a2 = y.feed('GMDP|downloading|50|100|NA|1|NA|NA')
  check('video and audio share one percentage', a1.percent === 45 && a2.percent === 95, `${a1.percent} ${a2.percent}`)
  const fp = new FfmpegProgress(0, ['-ss', '10', '-to', '00:00:30', '-i', 'x']); fp.header('  Duration: 00:10:00.00, start'); fp.feed('out_time_us=10000000'); fp.feed('speed=2x')
  const f1 = fp.feed('progress=continue')
  check('a trim measures the requested span', f1.percent === 50 && f1.eta === 5, JSON.stringify(f1))

  // ── التوافقُ والتقليص ──
  const src = path.join(tmp, 'src'); fs.mkdirSync(src)
  const mk = (n, ...a) => { const o = path.join(src, n); ff('-f', 'lavfi', '-i', 'testsrc2=duration=4:size=1920x1080:rate=60', '-f', 'lavfi', '-i', 'anoisesrc=d=4:a=0.1', ...a, '-shortest', o); return o }
  const av1 = mk('av1.mp4', '-c:v', 'libsvtav1', '-preset', '12', '-c:a', 'libopus', '-strict', '-2')
  const good = path.join(src, 'good.mp4')
  ff('-f', 'lavfi', '-i', 'testsrc2=duration=4:size=1280x720:rate=25', '-f', 'lavfi', '-i', 'anoisesrc=d=4', '-c:v', 'libx264', '-preset', 'ultrafast', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ac', '2', '-shortest', good)
  check('a universal file is left alone', media.plan(good, await media.probe(good), { compat: true }) === null)
  check('AV1 in MP4 is not called universal', !media.isUniversal(await media.probe(av1)))

  const emitted = []
  const runner = createRunner({ ytdlp: '/nonexistent/yt-dlp', allowed: new Set(['ffmpeg', 'sh']), settings: () => ({ segments: 8, parallel: 2 }),
    dirs, emit: (c, v) => emitted.push([c, JSON.parse(JSON.stringify(v))]), canRead: () => true, workDb: path.join(tmp, 'work.json') })
  const c = await runner.run({ jobId: 'compat', title: 'c', jobs: [{ op: 'finish', file: av1, dest: path.join(tmp, 'out'), want: { compat: true } }] })
  const ci = c.files[0] && await media.probe(c.files[0])
  check('AV1 60fps becomes H.264 High ≤4.1 30fps + AAC', !!ci && media.isUniversal(ci) && Math.round(ci.video.fps) === 30, JSON.stringify(ci?.video))
  const atoms = fs.readFileSync(c.files[0]); check('the index is at the front (faststart)', atoms.indexOf('moov') < atoms.indexOf('mdat'))
  check('the original is untouched', fs.existsSync(av1))
  const pr = emitted.filter(([k, v]) => k === 'job-state' && v.jobId === 'compat' && v.phase === 'converting').map(([, v]) => v.percent).filter(x => x !== null)
  check('conversion reports a real percentage', pr.length > 0 && pr.every(x => x >= 0 && x <= 100), pr.slice(0, 5).join(','))

  const ab = runner.get('compat').about
  check('a finished task describes its file', ab.size === fs.statSync(c.files[0]).size && ab.vcodec === 'h264' && ab.acodec === 'aac' && ab.height > 0 && ab.duration > 0, JSON.stringify(ab))

  const big = mk('big.mp4', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '12', '-pix_fmt', 'yuv420p', '-c:a', 'aac')
  const m = await runner.run({ jobId: 's1', title: 's', jobs: [{ op: 'finish', file: big, dest: path.join(tmp, 'out'), suffix: '_small', want: { shrink: { level: 'medium' } } }] })
  const mi = m.files[0] && await media.probe(m.files[0])
  check('shrinking makes a smaller file that still plays everywhere', !!mi && mi.size < fs.statSync(big).size && media.isUniversal(mi) && mi.video.height === 720, `${fs.statSync(big).size} → ${mi?.size}`)
  const t = await runner.run({ jobId: 's2', title: 's', jobs: [{ op: 'finish', file: big, dest: path.join(tmp, 'out'), suffix: '_1mb', want: { shrink: { sizeMB: 1 } } }] })
  const tz = t.files[0] ? fs.statSync(t.files[0]).size : 0
  check('a target size is respected', tz > 0 && tz <= 1048576 * 1.03, String(tz))
  const n = await runner.run({ jobId: 's3', title: 's', jobs: [{ op: 'finish', file: t.files[0], dest: path.join(tmp, 'out'), want: { shrink: { sizeMB: 50 } } }] })
  check('an already small file is not inflated', n.success && n.files.length === 0 && n.note === 'already-small', n.note)

  // ── رابطٌ مباشرٌ عبرَ الطابور ──
  const j = ['x1', 'x2', 'x3'].map(id => runner.run({ jobId: id, title: id, jobs: [{ op: 'fetch', url: `${base}/${id}.deb` }] }))
  await new Promise(r => setTimeout(r, 60))
  check('two download at once and the third waits', runner.active().filter(x => x.status === 'waiting').length === 1, runner.active().map(x => x.status).join())
  const dupe = await runner.run({ jobId: 'dupe', title: 'd', jobs: [{ op: 'fetch', url: `${base}/x1.deb` }] })
  check('the same link twice at once is refused', !dupe.success && dupe.error === 'duplicate', dupe.error)
  const rs = await Promise.all(j)
  check('all three land in the packages folder', rs.every(x => x.success && x.files[0].startsWith(path.join(dl, 'GMD', 'Packages'))), rs.map(x => x.files[0] || x.output).join())
  const again = await runner.run({ jobId: 'x4', title: 'x', jobs: [{ op: 'fetch', url: `${base}/x1.deb` }] })
  check('a second copy never overwrites the first', path.basename(again.files[0]) === 'x1 (1).deb')
  const w = runner.run({ jobId: 'k', title: 'k', jobs: [{ op: 'fetch', url: `${base}/k.iso` }] })
  await new Promise(r => setTimeout(r, 40)); runner.kill('k')
  check('cancel leaves nothing behind', (await w).cancelled && !fs.readdirSync(path.join(dl, 'GMD')).some(x => x.startsWith('.gmd-')), fs.readdirSync(path.join(dl, 'GMD')).join())

  // ── إغلاقُ البرنامجِ في منتصفِ تنزيل: تبقى المهمّةُ في القائمةِ وتُكمَل ──
  const slow = http.createServer((req, res) => {
    const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '')
    const from = m ? +m[1] : 0, to = m && m[2] ? +m[2] : blob.length - 1
    res.writeHead(m ? 206 : 200, { 'Content-Length': to - from + 1, 'Accept-Ranges': 'bytes', ETag: '"s"',
      ...(m ? { 'Content-Range': `bytes ${from}-${to}/${blob.length}` } : {}) })
    let at = from
    const tick = setInterval(() => {
      const next = Math.min(to + 1, at + (slowly ? 65536 : 4 << 20))
      sent += next - at; res.write(blob.subarray(at, next)); at = next
      if (at > to) { clearInterval(tick); res.end() }
    }, 20)
    res.on('close', () => clearInterval(tick))
  })
  let slowly = true, sent = 0
  await new Promise(r => slow.listen(0, '127.0.0.1', r))
  const link = `http://127.0.0.1:${slow.address().port}/resume.bin`
  const tasksDb = path.join(tmp, 'tasks.json')
  const mkRunner = () => createRunner({ ytdlp: '/nonexistent/yt-dlp', allowed: new Set(['ffmpeg']), settings: () => ({ segments: 4, parallel: 2 }),
    dirs, emit: () => {}, canRead: () => true, workDb: path.join(tmp, 'work2.json'), tasksDb })
  const r1 = mkRunner()
  const half = r1.run({ jobId: 'half', title: 'half', kind: 'files', url: link, meta: { kind: 'files', url: link },
    jobs: [{ op: 'fetch', url: link, cookies: [{ name: 'sid', value: 'SECRET', domain: '127.0.0.1', path: '/' }], headers: { Referer: 'http://r/', Authorization: 'Bearer SECRET' } }] })
  await new Promise(r => setTimeout(r, 1500))
  r1.killAll(true); await half
  const stored = fs.readFileSync(tasksDb, 'utf8')
  check('login cookies and headers are not written to disk', !stored.includes('SECRET') && stored.includes('http://r/'))
  check('the task list is private to the user', (fs.statSync(tasksDb).mode & 0o77) === 0)
  const r2 = mkRunner(); r2.restore()
  const back = r2.get('half')
  check('an interrupted download is listed as stopped after a restart', back?.status === 'cancelled' && back.note === 'interrupted' && back.percent > 0, JSON.stringify([back?.status, back?.percent]))
  const before = sent; slowly = false
  const rq = r2.request('half'); r2.clear('half')
  const done = await r2.run({ ...rq, jobId: 'half2' })
  check('and resumes instead of starting over', done.success && sha(fs.readFileSync(done.files[0])) === sha(blob) && sent - before < blob.length, `${sent - before} of ${blob.length}`)
  const r3 = mkRunner(); const known = r3.restore()
  check('a finished task is still listed after a restart', r3.get('half2')?.status === 'done' && known.includes(done.files[0]))
  fs.unlinkSync(done.files[0])
  const r4 = mkRunner(); r4.restore()
  check('a finished task whose file is gone is dropped', !r4.get('half2'))
  slow.close(); slow.closeAllConnections?.()

  // ── قائمةُ تشغيل: كلُّ عنصرٍ في مجلَّدِها فورَ اكتمالِه، والإعادةُ للناقصِ وحدَه ──
  const fake = path.join(tmp, 'yt-dlp'), plan = path.join(tmp, 'plan.json'), calls = path.join(tmp, 'calls.txt')
  fs.copyFileSync(path.join(__dirname, 'fake-ytdlp.js'), fake); fs.chmodSync(fake, 0o755)
  const setPlan = p => fs.writeFileSync(plan, JSON.stringify(p))
  process.env.FAKE_PLAN = plan; process.env.FAKE_CALLS = calls
  const took = () => { let s = ''; try { s = fs.readFileSync(calls, 'utf8') } catch {} ; fs.rmSync(calls, { force: true }); return s.trim().split('\n').filter(Boolean).join() }
  const pl = path.join(tmp, 'pl'), folder = path.join(pl, 'قائمة')
  const seen = () => { try { return fs.readdirSync(folder).sort().join() } catch { return null } }
  const pr1 = createRunner({ ytdlp: fake, allowed: new Set([fake]), settings: () => ({ segments: 4, parallel: 2 }),
    dirs, emit: () => {}, canRead: () => true, workDb: path.join(tmp, 'work3.json') })
  const list = { bin: fake, url: 'http://x/list', dest: pl, out: 'x', args: [], playlist: true }
  const until = async f => { for (let i = 0; i < 200 && !f(); i++) await new Promise(r => setTimeout(r, 50)); return f() }

  setPlan({ 1: 'slow' })
  const p0 = pr1.run({ jobId: 'p0', title: 'p', jobs: [list] })
  check('the playlist folder exists before the first item ends', await until(() => seen() === '') && pr1.get('p0').folder === folder, String(seen()))
  pr1.kill('p0'); await p0
  check('cancelling before any item leaves no empty folder', seen() === null && !fs.readdirSync(pl).length, fs.readdirSync(pl).join()); took()

  setPlan({ 3: 'slow' })
  const p1 = pr1.run({ jobId: 'p1', title: 'p', jobs: [list] })
  check('each finished item is in the folder while the rest download', await until(() => seen() === '1.mp4,2.mp4') && await until(() => pr1.get('p1').ready === 2) && pr1.get('p1').status === 'running', String(seen()))
  pr1.kill('p1'); await p1
  check('cancelling keeps what finished', seen() === '1.mp4,2.mp4'); took()
  setPlan({ 4: 'fail' })
  const p2 = await pr1.run({ jobId: 'p2', title: 'p', jobs: [list] })
  check('a failing item does not hold back the others', p2.success && p2.note === 'partial' && seen() === '1.mp4,2.mp4,3.mp4', JSON.stringify([p2.note, seen()]))
  check('retrying skips what finished, and a failed item gets a second try', took() === '3,4,4')
  check('the result lists the items of both runs', p2.files.length === 3, String(p2.files.length))
  setPlan({})
  const p3 = await pr1.run({ jobId: 'p3', title: 'p', jobs: [list] })
  check('retrying a partial playlist fetches the missing item alone', p3.success && !p3.note && took() === '4' && seen() === '1.mp4,2.mp4,3.mp4,4.mp4' && p3.files.length === 4, String(seen()))
  check('nothing hidden is left after a complete playlist', fs.readdirSync(pl).join() === 'قائمة', fs.readdirSync(pl).join())
  fs.rmSync(pl, { recursive: true })
  setPlan({ 2: 'plain' })
  const p4 = await pr1.run({ jobId: 'p4', title: 'p', jobs: [list] })
  check('an item refused in fragments is fetched the ordinary way', p4.success && !p4.note && p4.files.length === 4, JSON.stringify([p4.note, p4.files.length])); took()
  fs.rmSync(pl, { recursive: true })
  setPlan({ 1: 'fail', 2: 'fail', 3: 'fail', 4: 'fail' })
  const p5 = await pr1.run({ jobId: 'p5', title: 'p', jobs: [list] })
  check('when every item fails the task fails and leaves no empty folder', !p5.success && seen() === null); took()

  server.close(); server.closeAllConnections?.()
  fs.rmSync(tmp, { recursive: true, force: true })
  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.log('HARNESS ERROR:', e.stack); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(2) })
