// GMD smoke test.
//
// Drives the real renderer over the Chrome DevTools protocol, so nothing
// test-only ever lands in src/. Run it with `npm test`, which starts the Vite
// dev server and Electron first (see test/run.sh).
//
// It guards the invariants the 26.9.0 release established:
//   - the version has exactly one source of truth (package.json)
//   - the IPC listeners are registered once, not once per operation
//   - success is decided by exit code and output file, never by grepping output
//   - a batch stops at its first failure and a missing binary is reported
//   - media:// serves only files the user picked
//   - مهامٌّ متوازيةٌ لكلٍّ معرِّفُها: لا يختلط خرجُها ولا يُلغي أحدُها الآخر
const http = require('http'), fs = require('fs'), path = require('path')

// The version lives in package.json only; tests read it rather than repeat it,
// so a release bump never means editing the test suite.
const PKG_VERSION = require(path.join(__dirname, '..', 'package.json')).version
const WS_TIMEOUT = 60000
const get = u => new Promise((res, rej) => http.get(u, r => { let d=''; r.on('data',c=>d+=c); r.on('end',()=>res(JSON.parse(d))) }).on('error', rej))

;(async () => {
  let targets = []
  // حتّى دقيقتَين: الإقلاعُ الأوّلُ بعدَ تغيُّرِ نسخةِ Electron يطولُ على جهازٍ بطيء
  for (let i = 0; i < 240 && !targets.length; i++) {
    try {
      targets = (await get('http://127.0.0.1:9222/json'))
        .filter(t => t.type === 'page' && t.webSocketDebuggerUrl && !/devtools:\/\//.test(t.url))
    } catch(e) {}
    if (!targets.length) await new Promise(r => setTimeout(r, 500))
  }
  if (!targets.length) { console.log('FAIL: no debuggable page'); process.exit(1) }

  // Node 22 ships a global WebSocket
  const ws = new WebSocket(targets[0].webSocketDebuggerUrl)
  let id = 0
  const pending = new Map()
  const consoleErrors = []
  await new Promise(r => ws.addEventListener('open', r))
  ws.addEventListener('message', ev => {
    const msg = JSON.parse(ev.data)
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id) }
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error')
      consoleErrors.push(msg.params.args.map(a => a.value || a.description || '').join(' '))
    if (msg.method === 'Runtime.exceptionThrown')
      consoleErrors.push('EXCEPTION: ' + (msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text))
  })
  const send = (method, params={}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({id:i, method, params})) })
  const evalJS = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })
    if (r.result?.exceptionDetails) return { error: r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text }
    return { value: r.result?.result?.value }
  }

  await send('Runtime.enable')
  await new Promise(r => setTimeout(r, 2500))

  let pass = 0, fail = 0
  const check = (label, ok, extra='') => { ok ? pass++ : fail++; console.log(`${ok?'PASS':'FAIL'}  ${label}${extra?'  — '+extra:''}`) }

  // يُنتظَرُ تركيبُ الواجهةِ قبلَ أيِّ فحص. وخادمُ Vite يردُّ على `/` قبلَ أن
  // ينتهيَ من تحسينِ الاعتماديّات، ثمّ **يُعيدُ تحميلَ الصفحة** حينَ ينتهي — فتُمحى
  // حالةُ React في منتصفِ الفحصِ وتسقطُ فحوصٌ لا عطبَ فيها. والانتظارُ هنا يجعلُ
  // الفحصَ يبدأُ على صفحةٍ مستقرّة.
  for (let i = 0; i < 60; i++) {
    const ready = await evalJS(`document.body.innerText.trim().length > 0`)
    if (ready.value === true) break
    await new Promise(r => setTimeout(r, 500))
  }
  await new Promise(r => setTimeout(r, 1000))

  // 1. app mounted and the version comes from package.json over IPC
  const title = await evalJS(`document.querySelector('h1,header h1,[class*="text-lg"]')?.textContent || document.body.innerText.slice(0,80)`)
  const ver = await evalJS(`window.electronAPI.getAppVersion()`)
  check('renderer mounted', !!title.value, JSON.stringify(String(title.value).slice(0,50)))
  check('version from package.json via IPC', ver.value === PKG_VERSION, 'got ' + JSON.stringify(ver.value))
  const shown = await evalJS(`document.body.innerText.includes(${JSON.stringify('v' + PKG_VERSION)})`)
  check('version rendered in the header', shown.value === true)

  // 2. exactly one listener pair, no matter how many operations ran
  const src = fs.readFileSync(path.join(process.env.SRC, 'src/App.jsx'), 'utf8')
  check('listeners registered once (mount effect only)',
        (src.match(/onCommandOutput\(/g)||[]).length === 1 && (src.match(/onCommandDone\(/g)||[]).length === 1)

  // 3. a REAL conversion through the real IPC, twice, with a hostile filename
  const dir = process.env.FFDIR
  // a real path carrying shell metacharacters and a space; with argv it is just a name
  const evil = dir + '/in put$(echo hi).mp4'
  if (!fs.existsSync(evil)) { console.log('FAIL: fixture missing'); process.exit(1) }

  const runJob = async (out, label) => {
    const r = await evalJS(`window.electronAPI.runCommand({ title: ${JSON.stringify(label)}, jobs: [
      { bin:'ffmpeg', args:['-i', ${JSON.stringify(evil)}, '-c:a','libmp3lame','-b:a','192k','-y', ${JSON.stringify(out)}], outFile: ${JSON.stringify(out)} }
    ]})`)
    return r.value
  }
  const r1 = await runJob(dir + '/ipc1.mp3', 'run one')
  check('IPC conversion succeeds', r1 && r1.success === true && fs.existsSync(dir + '/ipc1.mp3'), 'exit=' + (r1&&r1.code))
  check('a path with $( ) and a space round-trips to ffmpeg', r1 && r1.success === true)

  // 4. exit code, not the word "error", decides success
  const r2 = await evalJS(`window.electronAPI.runCommand({ title:'err', jobs:[{ bin:'sh', args:['-c','echo ERROR: this is only a warning; exit 0'] }] })`)
  check('output containing "ERROR" with exit 0 counts as success', r2.value?.success === true)
  const r3 = await evalJS(`window.electronAPI.runCommand({ title:'fail', jobs:[{ bin:'sh', args:['-c','echo all good; exit 3'] }] })`)
  check('non-zero exit counts as failure even with clean output', r3.value?.success === false && r3.value?.code === 3)
  const r4 = await evalJS(`window.electronAPI.runCommand({ title:'noout', jobs:[{ bin:'sh', args:['-c','exit 0'], outFile:'/tmp/gmd-never-made-this' }] })`)
  check('exit 0 with a missing output file counts as failure', r4.value?.success === false)

  // 5. a batch stops at the first failure and reports the job counter
  const r5 = await evalJS(`window.electronAPI.runCommand({ title:'batch', jobs:[
    { bin:'sh', args:['-c','echo one'] }, { bin:'sh', args:['-c','exit 4'] }, { bin:'sh', args:['-c','echo three'] } ]})`)
  check('batch stops at the first failing job', r5.value?.success === false && !String(r5.value?.output).includes('three'))

  // 6. a missing binary is reported, not swallowed
  const r6 = await evalJS(`window.electronAPI.runCommand({ title:'missing', jobs:[{ bin:'gmd-no-such-binary-xyz', args:[] }] })`)
  check('missing binary reported as failure', r6.value?.success === false && String(r6.value?.output).includes('[gmd]'))

  // 6.5 مهمّتان معاً: لكلٍّ معرِّفها، ولا يختلط خرجُهما ولا يقتل إلغاءُ إحداهما
  //     الأخرى — وهو ما كان يقع حين كان في العمليّة الرئيسة مقبضٌ واحدٌ لا خريطة
  const par = await evalJS(`(async () => {
    const a = window.electronAPI.runCommand({ jobId:'t-a', title:'A', jobs:[{ bin:'sh', args:['-c','sleep 1; echo AAA'] }] })
    const b = window.electronAPI.runCommand({ jobId:'t-b', title:'B', jobs:[{ bin:'sh', args:['-c','echo BBB'] }] })
    const [ra, rb] = await Promise.all([a, b])
    return { aOut: String(ra.output).trim(), bOut: String(rb.output).trim(),
             aId: ra.jobId, bId: rb.jobId, aOk: ra.success, bOk: rb.success }
  })()`)
  check('two jobs run at once without mixing their output',
    par.value?.aOut === 'AAA' && par.value?.bOut === 'BBB' &&
    par.value?.aOk === true && par.value?.bOk === true,
    JSON.stringify(par.value || par.error).slice(0, 120))
  check('each job reply carries its own id',
    par.value?.aId === 't-a' && par.value?.bId === 't-b')

  // 6.6 الإلغاء بمعرِّفٍ يقتل مهمّته وحدَها ويترك أختَها تُكمِل
  const sel = await evalJS(`(async () => {
    const keep = window.electronAPI.runCommand({ jobId:'t-keep', title:'K', jobs:[{ bin:'sh', args:['-c','sleep 2; echo KEPT'] }] })
    const doomed = window.electronAPI.runCommand({ jobId:'t-doomed', title:'D', jobs:[{ bin:'sh', args:['-c','sleep 30; echo NEVER'] }] })
    await new Promise(r => setTimeout(r, 400))
    await window.electronAPI.cancelCommand('t-doomed')
    const [k, d] = await Promise.all([keep, doomed])
    return { kept: k.success && String(k.output).includes('KEPT'), doomedCancelled: d.cancelled === true }
  })()`)
  check('cancelling one job leaves the other running',
    sel.value?.kept === true && sel.value?.doomedCancelled === true,
    JSON.stringify(sel.value || sel.error).slice(0, 120))

  // 6.7 معرِّفٌ مستعمَلٌ لا يدهس صاحبَه
  const dup = await evalJS(`(async () => {
    const first = window.electronAPI.runCommand({ jobId:'t-dup', title:'1', jobs:[{ bin:'sh', args:['-c','sleep 1; echo FIRST'] }] })
    await new Promise(r => setTimeout(r, 200))
    const second = await window.electronAPI.runCommand({ jobId:'t-dup', title:'2', jobs:[{ bin:'sh', args:['-c','echo SECOND'] }] })
    const f = await first
    return { firstKept: f.success && String(f.output).includes('FIRST'), secondRefused: second.success === false }
  })()`)
  check('a duplicate job id is refused, not allowed to hijack',
    dup.value?.firstKept === true && dup.value?.secondRefused === true,
    JSON.stringify(dup.value || dup.error).slice(0, 120))

  // 6.8 حالةُ القسمِ ترتفع إلى App فلا تضيع بالتنقُّل، ولكلِّ قسمٍ حالتُه
  // يُنقَرُ الزرُّ بنصِّه، وتُقبَلُ اللغتان: كاشفُ اللغةِ يقرأُ `localStorage` ثمّ
  // لغةَ المتصفّح، وملفُّ الاختبارِ يبدأُ بملفٍّ شخصيٍّ نظيفٍ لا لغةَ فيه — فكانت
  // الواجهةُ تظهرُ بالإنجليزيّةِ والاختبارُ يبحثُ عن نصٍّ عربيٍّ فلا يجدُه، فتسقطُ
  // أربعةُ فحوصٍ متتابعةٍ بلا عطبٍ في البرنامج.
  const nav = (...labels) => evalJS(`(() => {
    const wanted = ${JSON.stringify(labels)}
    const el = [...document.querySelectorAll('button')]
      .find(e => wanted.some(w => e.textContent.trim().startsWith(w)))
    if (!el) return 'missing:' + wanted.join('|')
    el.click(); return 'ok'
  })()`)
  const typeUrl = value => evalJS(`(() => {
    const input = document.querySelector('input[type=text]')
    if (!input) return 'no-input'
    // حقلُ React مضبوطٌ من الحالة، فلا يكفي إسنادُ القيمة: يلزم الضابطُ الأصليّ
    // ثمّ حدثُ input كي يصلَ التغييرُ إلى onChange
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    setter.call(input, ${JSON.stringify(value)})
    input.dispatchEvent(new Event('input', { bubbles: true }))
    return input.value
  })()`)
  const readUrl = () => evalJS(`(document.querySelector('input[type=text]') || {}).value ?? 'no-input'`)
  // الانتقالُ بينَ الشاشاتِ رسمٌ متحرّكٌ ينتظرُ `AnimatePresence` خروجَ سابقتِه
  // قبلَ تركيبِ اللاحقة، وذلك زمنٌ يطولُ على جهازٍ مشغول. وكانت المهلةُ 400ms
  // فتُقرَأُ الشاشةُ قبلَ أن تُركَّبَ فتسقطُ فحوصٌ لا عطبَ فيها.
  const pause = ms => new Promise(r => setTimeout(r, Math.max(ms, 1200)))

  // وانتظارُ الشاشةِ نفسِها لا مهلةٌ ثابتة: على جهازٍ استُنفِدت ذاكرتُه يطولُ انتقالٌ
  // واحدٌ ثوانيَ — قيسَ 17 ثانيةً — فتُقرَأُ الشاشةُ السابقةُ وتسقطُ الفحوص
  const waitFor = async (expr, ms = 45000) => {
    for (const end = Date.now() + ms; Date.now() < end; await new Promise(r => setTimeout(r, 250))) {
      if ((await evalJS(expr)).value === true) return true
    }
    return false
  }
  const onScreen = () => waitFor(`!!document.querySelector('input[type=text]')`)
  const onMenu = () => waitFor(`!!document.querySelector('h2') && !document.querySelector('input[type=text]')`)

  const MARK = 'https://example.com/watch?v=kept'
  const navVideo = await nav('تنزيل فيديو', 'Download Video'); await onScreen()
  check('the video screen opens from the menu', navVideo.value === 'ok',
    'nav = ' + JSON.stringify(navVideo.value || navVideo.error))
  await typeUrl(MARK);      await pause(300)
  await nav('رجوع', 'Back');        await onMenu()
  await nav('تنزيل صوت', 'Download Audio'); await onScreen()
  const audioUrl = await readUrl()
  check('each section keeps its own url', audioUrl.value === '',
    'audio field = ' + JSON.stringify(audioUrl.value))
  await nav('رجوع', 'Back');        await onMenu()
  await nav('تنزيل فيديو', 'Download Video'); await onScreen()
  const backUrl = await readUrl()
  check('a section keeps its state across navigation', backUrl.value === MARK,
    'video field = ' + JSON.stringify(backUrl.value))
  // الحاوية معروضةٌ في شاشة الفيديو: خيارٌ لم يكن موجوداً قبل هذه الدفعة
  const hasContainer = await evalJS(`document.body.innerText.includes('WEBM') && document.body.innerText.includes('MKV')`)
  check('the video screen offers container formats', hasContainer.value === true)
  await nav('رجوع', 'Back'); await onMenu()

  // 7. media:// only serves files the user picked
  const denied = await evalJS(`fetch('media:///etc/passwd').then(r=>'status:'+r.status).catch(e=>'blocked')`)
  check('media:// refuses an un-picked path', denied.value === 'blocked' || denied.error, String(denied.value||denied.error).slice(0,40))

  // 7.1 قسمُ الملفّات: ما جدَّ في مجلَّدِ الحفظِ بعدَ تنزيلٍ ناجحٍ يُسجَّل، ويُخدَمُ
  //     بـmedia:// بترويسةِ Range (التقديمُ في المشغّلِ يعتمدُ عليها)، ويُنسى بطلب.
  const fdir = path.join(process.env.FFDIR, 'files-section')
  fs.rmSync(fdir, { recursive: true, force: true })
  const token = await evalJS(`window.electronAPI.filesBegin(${JSON.stringify(fdir)})`)
  check('files-begin creates the folder and returns a token', typeof token.value === 'string' && fs.existsSync(fdir))
  const made = path.join(fdir, 'report #1 100%.pdf')
  fs.writeFileSync(path.join(fdir, 'pre-existing.txt'), 'old')
  const token2 = await evalJS(`window.electronAPI.filesBegin(${JSON.stringify(fdir)})`)
  fs.writeFileSync(made, 'abcdef')
  fs.writeFileSync(made + '.aria2', 'ctl')
  const fin = await evalJS(`window.electronAPI.filesFinish({ token: ${JSON.stringify(token2.value)}, url: 'https://example.org/r.pdf', success: true })`)
  check('an unfinished aria2c file is not registered', Array.isArray(fin.value) && fin.value.length === 0, JSON.stringify(fin.value))
  fs.unlinkSync(made + '.aria2')
  const token3 = await evalJS(`window.electronAPI.filesBegin(${JSON.stringify(fdir)})`)
  fs.appendFileSync(made, 'g')
  const fin2 = await evalJS(`window.electronAPI.filesFinish({ token: ${JSON.stringify(token3.value)}, url: 'https://example.org/r.pdf', success: true })`)
  check('only the file the download produced is registered', JSON.stringify(fin2.value) === JSON.stringify([made]), JSON.stringify(fin2.value))
  const listed = await evalJS(`window.electronAPI.filesList()`)
  check('files-list returns the registered file', (listed.value || []).some(e => e.path === made && e.size === 7))
  const ranged = await evalJS(`fetch('media://' + ${JSON.stringify(made)}.split('/').map(encodeURIComponent).join('/'), { headers: { Range: 'bytes=2-4' } }).then(async r => r.status + ':' + await r.text()).catch(e => 'error:' + e.message)`)
  check('media:// serves a name with # and % and honours Range', ranged.value === '206:cde', String(ranged.value))
  const failed = await evalJS(`window.electronAPI.filesFinish({ token: ${JSON.stringify(token.value)}, url: 'x', success: false })`)
  check('a failed download registers nothing', Array.isArray(failed.value) && failed.value.length === 0)
  await evalJS(`window.electronAPI.filesForget([${JSON.stringify(made)}])`)
  const after = await evalJS(`window.electronAPI.filesList()`)
  check('files-forget drops the entry and keeps the file', !(after.value || []).some(e => e.path === made) && fs.existsSync(made))

  // 7.2 حدودُ ما يُطلَبُ من main
  const refused = await evalJS(`window.electronAPI.runCommand({ title: 'x', jobs: [{ bin: 'bash', args: ['-c', 'echo pwned'] }] })`)
  check('run-command refuses a program outside the allowlist', refused.value?.success === false && /refused/.test(refused.value?.output || ''))
  const root = await evalJS(`window.electronAPI.galleryList(['/'])`)
  check('the gallery refuses the filesystem root', Array.isArray(root.value) && root.value.length === 0)
  const ext = await evalJS(`window.electronAPI.openExternal('file:///etc/passwd')`)
  check('open-external refuses non-web schemes', ext.value === false)
  const trav = await evalJS(`window.electronAPI.updateInstall('/etc/passwd')`)
  check('update-install refuses a path outside the update cache', trav.value?.ok === false)
  const dl = await evalJS(`window.electronAPI.updateDownload({ name: '../../evil', url: 'https://example.org/x', size: 1 })`)
  check('update-download refuses an asset it did not offer', dl.value?.ok === false && dl.value?.error === 'not-offered', JSON.stringify(dl.value))
  const uniq = await evalJS(`window.electronAPI.uniquePath(${JSON.stringify(made)})`)
  check('unique-path never returns an existing file', uniq.value === path.join(fdir, 'report #1 100% (1).pdf'), uniq.value)


  // 8. self-update: real check against the GitHub releases API
  const up = await evalJS(`window.electronAPI.updateCheck({ allowPrerelease: false })`)
  const u = up.value
  check('update check reaches the releases API', u && u.ok === true, u && (u.error || ''))
  if (u && u.ok) {
    check('update check reports a comparable version', /^\d+\.\d+\.\d+$/.test(u.version || ''), 'version=' + u.version)
    check('update check knows the current version', u.current === PKG_VERSION)
    check('a dev tree is reported as an uninstallable channel', u.channel === 'dev', 'channel=' + u.channel)
    // this build is ahead of anything published, so nothing should be offered
    check('a newer local build is not offered a downgrade', u.updateAvailable === false,
          'latest published = ' + u.version)
  }
  const pre = await evalJS(`window.electronAPI.updateCheck({ allowPrerelease: true })`)
  check('prerelease channel also resolves', pre.value?.ok === true)
  const ch = await evalJS(`window.electronAPI.updateChannel()`)
  check('packaging channel is detectable', typeof ch.value === 'string' && ch.value.length > 0, 'channel=' + ch.value)
  const cancelled = await evalJS(`window.electronAPI.updateCancel()`)
  check('cancelling with no download in flight is a no-op', cancelled.value === false)
  const badInstall = await evalJS(`window.electronAPI.updateInstall('/tmp/gmd-no-such-package.deb')`)
  check('installing a missing file fails cleanly', badInstall.value?.ok === false && badInstall.value?.error === 'file-missing')

  // 9. every user-visible string exists in both languages
  const ar = JSON.parse(fs.readFileSync(path.join(process.env.SRC, 'src/locales/ar.json'), 'utf8'))
  const en = JSON.parse(fs.readFileSync(path.join(process.env.SRC, 'src/locales/en.json'), 'utf8'))
  const flat = (o, p = '') => Object.entries(o).reduce((acc, [k, v]) =>
    Object.assign(acc, v && typeof v === 'object' ? flat(v, p + k + '.') : { [p + k]: v }), {})
  const ka = Object.keys(flat(ar)), ke = Object.keys(flat(en))
  const onlyAr = ka.filter(k => !ke.includes(k)), onlyEn = ke.filter(k => !ka.includes(k))
  check('ar/en translation keys are in parity', !onlyAr.length && !onlyEn.length,
        onlyAr.concat(onlyEn).slice(0, 5).join(', '))

  check('no console errors in the renderer', consoleErrors.length === 0, consoleErrors.slice(0,3).join(' | '))

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.log('HARNESS ERROR:', e.message); process.exit(2) })
