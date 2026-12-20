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

  // 2. كلُّ اشتراكٍ يعودُ بدالّةِ فكِّه، فلا تتراكمُ المستمعاتُ مع كلِّ مهمّة
  const preload = fs.readFileSync(path.join(process.env.SRC, 'electron/preload.js'), 'utf8')
  check('every subscription can be undone', (preload.match(/ipcRenderer\.on\(/g) || []).length === (preload.match(/ipcRenderer\.removeListener\(/g) || []).length && !/removeAllListeners/.test(preload))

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

  // لقطاتٌ للمراجعةِ بالعين: GMD_SHOTS=مجلَّد
  const shot = async name => { if (!process.env.GMD_SHOTS) return
    await pause(700); const r = await send('Page.captureScreenshot', { format: 'png' })
    fs.writeFileSync(path.join(process.env.GMD_SHOTS, name + '.png'), Buffer.from((r.result || r).data, 'base64')) }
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

  // 6.9 كلُّ شاشةٍ تُرسَمُ بلا خطأ
  for (const [view, ...labels] of [['tasks', 'متابعة المهامّ', 'Task monitor'], ['smart', 'تنزيل وتحويل', 'Download & Convert'], ['extra', 'خيارات إضافية', 'Extra options'], ['files', 'رابط مباشر', 'Direct link'],
    ['convert', 'تحويل ملفّ', 'Convert a file'], ['shrink', 'تقليص الحجم', 'Shrink files'], ['clip', 'قصّ مقطع', 'Trim a clip'], ['gallery', 'المعرض', 'Gallery'], ['settings', 'الإعدادات', 'Settings']]) {
    const before = consoleErrors.length
    // يُنتظَرُ الزرُّ ثمّ تبدّلُ العنوان: مهلةٌ ثابتةٌ تسقطُ حينَ ينشغلُ القرص
    await waitFor(`[...document.querySelectorAll('button')].some(e => ${JSON.stringify(labels)}.some(w => e.textContent.trim().startsWith(w)))`)
    const title = `(document.querySelector('main h2')?.textContent || '')`
    const old = (await evalJS(title)).value
    const r = await nav(...labels)
    await waitFor(`${title} && ${title} !== ${JSON.stringify(old)}`); await pause(400)
    const heading = await evalJS(title)
    check(`the ${view} screen renders`, r.value === 'ok' && !!heading.value && heading.value !== old && consoleErrors.length === before, heading.value)
    await evalJS(`document.querySelector('[data-back]')?.click()`); await pause(1200)
  }

  // 6.92 القائمةُ الجانبيّة: أقسامُ البطاقاتِ نفسُها، وتبقى ظاهرةً عندَ فتحِ قسم
  await waitFor(`!!document.querySelector('[data-sidebar]') && !!document.querySelector('[data-tasks-card]')`)
  await shot('home')
  const missing = await evalJS(`(() => { const side = document.querySelector('[data-sidebar]').innerText
    return JSON.stringify([...document.querySelectorAll('main h3')].map(h => h.textContent.trim()).filter(x => !side.includes(x))) })()`)
  check('the sidebar lists every section of the cards', missing.value === '[]', missing.value)
  await evalJS(`document.querySelector('[data-side=shrink]').click()`)
  const opened = await waitFor(`document.querySelector('main h2')?.textContent.trim() === document.querySelector('[data-side=shrink]')?.textContent.trim()`)
  await shot('section')
  check('a section opens beside it and it stays', opened && (await evalJS(`document.querySelector('[data-side=shrink]').getAttribute('aria-current')`)).value === 'page')
  await evalJS(`document.querySelector('[data-sidebar-toggle]').click()`)
  check('it can be hidden', await waitFor(`!document.querySelector('[data-sidebar]')`, 5000))
  await evalJS(`document.querySelector('[data-sidebar-toggle]').click()`)
  check('and shown again', await waitFor(`!!document.querySelector('[data-sidebar]')`, 5000))
  await evalJS(`document.querySelector('[data-side=menu]').click()`)

  // 6.95 بطاقةُ المهامِّ في القائمة، وتصنيفُها إلى جاريةٍ ومنجزةٍ ومتوقّفة
  await waitFor(`!!document.querySelector('[data-tasks-card]')`)
  await evalJS(`(() => { for (const [id, sh] of [['tk-ok', 'exit 0'], ['tk-bad', 'exit 3'], ['tk-live', 'sleep 6']])
    window.electronAPI.runCommand({ jobId: id, kind: 'local', title: id, jobs: [{ bin: 'sh', args: ['-c', sh] }] }) })()`)
  await waitFor(`/\\D1\\D/.test((document.querySelector('[data-tasks-card]')?.innerText || '') + ' ')`)
  await evalJS(`document.querySelector('[data-tasks-card]').click()`)
  const grouped = await waitFor(`['tk-live', 'tk-ok', 'tk-bad'].every(i => document.querySelector('[data-job=' + i + ']'))`)
  await shot('tasks')
  check('running, finished and stopped tasks are all listed', grouped)
  await evalJS(`document.querySelector('[data-group=stopped]').click()`); await pause(300)
  const onlyStopped = await evalJS(`JSON.stringify([...document.querySelectorAll('[data-job]')].map(e => e.dataset.status).filter(s => s === 'running' || s === 'done'))`)
  check('the stopped filter shows stopped tasks only', onlyStopped.value === '[]', onlyStopped.value)
  await evalJS(`window.electronAPI.cancelCommand('tk-live')`)
  // التحديدُ المتعدِّدُ وحذفُ المحدَّدِ وحدَه
  await evalJS(`document.querySelector('[data-group=all]').click()`); await pause(500)
  await evalJS(`document.querySelector('[data-select]').click()`); await pause(300)
  await evalJS(`['tk-ok', 'tk-bad'].forEach(i => document.querySelector('[data-job=' + i + ']').closest('[role=checkbox]').click())`); await pause(300)
  await shot('select')
  await evalJS(`document.querySelector('[data-remove]').click()`)
  const asked = await waitFor(`!!document.querySelector('[data-confirm]')`, 3000)
  check('removing asks first and removes nothing yet', asked && (await evalJS(`!!document.querySelector('[data-job=tk-ok]')`)).value === true)
  await shot('confirm')
  await evalJS(`document.querySelector('[data-confirm-no]').click()`); await pause(300)
  check('cancelling keeps the tasks', (await evalJS(`!document.querySelector('[data-confirm]') && !!document.querySelector('[data-job=tk-ok]') && !document.querySelector('[data-undo]')`)).value === true)
  await evalJS(`document.querySelector('[data-remove]').click()`)
  await waitFor(`!!document.querySelector('[data-confirm-yes]')`, 3000); await evalJS(`document.querySelector('[data-confirm-yes]').click()`)
  const left = await waitFor(`!document.querySelector('[data-job=tk-ok]') && !document.querySelector('[data-job=tk-bad]') && !!document.querySelector('[data-job=tk-live]')`)
  check('selected tasks are removed and the others stay', left)
  check('removing offers an undo', await waitFor(`!!document.querySelector('[data-undo]')`, 3000))
  await shot('undo')
  await evalJS(`document.querySelector('[data-undo] .btn-primary').click()`)
  check('and undo brings them all back', await waitFor(`!!document.querySelector('[data-job=tk-ok]') && !!document.querySelector('[data-job=tk-bad]') && !document.querySelector('[data-undo]')`, 5000))
  await evalJS(`document.querySelector('[data-job=tk-bad] [data-dismiss]').click()`)
  await waitFor(`!!document.querySelector('[data-confirm-yes]')`, 3000); await evalJS(`document.querySelector('[data-confirm-yes]').click()`)
  check('one task removed by its own button can be undone too', await waitFor(`!document.querySelector('[data-job=tk-bad]') && !!document.querySelector('[data-undo]')`, 5000))
  await evalJS(`document.querySelector('[data-undo] [aria-label]').click()`)
  check('what was removed can be restored after the notice closes', await waitFor(`!document.querySelector('[data-undo]') && !!document.querySelector('[data-restore]')`, 3000))
  await shot('restore')
  await evalJS(`document.querySelector('[data-restore]').click()`)
  check('and it returns', await waitFor(`!!document.querySelector('[data-job=tk-bad]')`, 5000))
  await evalJS(`window.electronAPI.jobsClear('tk-ok'); window.electronAPI.jobsClear('tk-bad')`); await pause(300)
  await evalJS(`document.querySelector('[data-back]')?.click()`); await pause(800)

  // 6.96 السمةُ واللغةُ من أعلى النافذة
  const lum = `(() => { const c = getComputedStyle(document.querySelector('header')).backgroundColor.match(/[\\d.]+/g).map(Number); return (c[0] + c[1] + c[2]) / 3 })()`
  await evalJS(`document.querySelector('[data-theme-toggle]').click()`); await pause(600)
  check('the light theme is one click away', (await evalJS(`document.documentElement.dataset.theme`)).value === 'light' && (await evalJS(lum)).value > 200)
  for (const view of ['menu', 'video', 'extra', 'settings', 'tasks', 'files']) {
    await evalJS(`document.querySelector('[data-side=${view}]')?.click()`); await pause(900); await shot('light-' + view)
  }
  const langNow = (await evalJS(`document.documentElement.lang`)).value
  await evalJS(`document.querySelector('[data-lang-toggle]').click()`); await pause(500)
  const langThen = (await evalJS(`document.documentElement.lang`)).value
  check('the language is one click away', langNow !== langThen && ['ar', 'en'].includes(langThen), `${langNow} → ${langThen}`)
  await evalJS(`document.querySelector('[data-lang-toggle]').click()`)
  await evalJS(`document.querySelector('[data-theme-toggle]').click()`); await pause(200)
  await evalJS(`document.querySelector('[data-theme-toggle]').click()`); await pause(400)
  check('and back to dark', (await evalJS(`document.documentElement.dataset.theme`)).value === 'dark' && (await evalJS(lum)).value < 60)

  // 6.97 العنوانُ والوصف: في «خيارات إضافيّة» بلا مجلَّدِ حفظ
  await evalJS(`document.querySelector('[data-side=extra]').click()`); await pause(900)
  await evalJS(`document.querySelector('[data-extra=TEXT]').click()`); await pause(300)
  check('title and description is an extra option', (await evalJS(`/جلب|Fetch/.test(document.querySelector('[data-run]').innerText)`)).value === true)
  const noText = await evalJS(`window.electronAPI.getMediaText('file:///etc/passwd')`)
  check('it refuses what is not a web link', noText.value?.ok === false)
  if (process.env.GMD_TEST_LIVE) {
    await typeUrl(process.env.GMD_TEST_LIVE); await pause(300)
    await evalJS(`document.querySelector('[data-run]').click()`)
    for (let i = 0; i < 20 && !(await waitFor(`!!document.querySelector('[data-media-text]')`, 5000)); i++);
    await evalJS(`document.querySelector('[data-media-text]')?.scrollIntoView()`); await pause(300); await shot('text')
    const live = await evalJS(`document.querySelector('[data-media-text]')?.innerText`)
    check('a real link returns its title and description', (live.value || '').length > 60, String(live.value).slice(0, 80))
  }
  await evalJS(`document.querySelector('[data-side=menu]').click()`); await pause(800)

  // 7. media:// only serves files the user picked
  const denied = await evalJS(`fetch('media:///etc/passwd').then(r=>'status:'+r.status).catch(e=>'blocked')`)
  check('media:// refuses an un-picked path', denied.value === 'blocked' || denied.error, String(denied.value||denied.error).slice(0,40))

  // 7.1 رابطٌ مباشر: يُفرَزُ في مجلَّدِ نوعِه ويُسجَّلُ ويُخدَمُ بـmedia:// بترويسةِ Range
  const DL = process.env.GMD_TEST_DOWNLOADS
  const body = Buffer.alloc(3 * 1024 * 1024, 'abcdefg')
  const site = http.createServer((req, res) => {
    const slow = req.url.startsWith('/slow')
    const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '')
    const a = m ? +m[1] : 0, b = m && m[2] ? +m[2] : body.length - 1
    res.writeHead(m ? 206 : 200, { ETag: '"1"', 'Content-Length': b - a + 1, ...(m ? { 'Content-Range': `bytes ${a}-${b}/${body.length}` } : {}) })
    if (!slow) return res.end(body.subarray(a, b + 1))
    let pos = a
    const step = () => { if (res.destroyed) return; const n = Math.min(pos + 16384, b + 1); res.write(body.subarray(pos, n)); pos = n; pos > b ? res.end() : setTimeout(step, 60) }
    step()
  })
  await new Promise(r => site.listen(0, '127.0.0.1', r))
  const origin = `http://127.0.0.1:${site.address().port}`
  const fetchJob = (file, id, extra = '') => evalJS(`window.electronAPI.runCommand({ jobId: '${id}', kind: 'files', title: '${id}', url: '${origin}${file}', ${extra} jobs: [{ op: 'fetch', url: '${origin}${file}' }] })`)
  const got = await fetchJob('/report%20%231%20100%25.pdf', 't-doc')
  const made = path.join(DL, 'GMD', 'Documents', 'report #1 100%.pdf')
  check('a document lands in the documents folder', got.value?.success === true && got.value.files[0] === made && fs.existsSync(made), JSON.stringify(got.value?.files || got.value || got.error))
  const listed = await evalJS(`window.electronAPI.filesList()`)
  check('files-list returns the downloaded file', (listed.value || []).some(e => e.path === made && e.size === body.length))
  const ranged = await evalJS(`fetch('media://' + ${JSON.stringify(made)}.split('/').map(encodeURIComponent).join('/'), { headers: { Range: 'bytes=2-4' } }).then(async r => r.status + ':' + await r.text()).catch(e => 'error:' + e.message)`)
  check('media:// serves a name with # and % and honours Range', ranged.value === '206:cde', String(ranged.value))
  const bad = await evalJS(`window.electronAPI.runCommand({ jobId: 't-bad', title: 'b', jobs: [{ op: 'fetch', url: 'http://127.0.0.1:1/x.zip' }] })`)
  const now = await evalJS(`window.electronAPI.filesList()`)
  check('a failed download registers nothing', bad.value?.success === false && now.value.length === listed.value.length)

  // 7.1ب النوافذُ المصغَّرة: واحدةٌ لكلِّ تنزيل، وإغلاقُها لا يوقفُه، وتُعادُ
  const pages = async () => (await get('http://127.0.0.1:9222/json')).filter(t => t.type === 'page' && /[?]mini=/.test(t.url))
  const until = async (fn, ms = 30000) => { for (const end = Date.now() + ms; Date.now() < end; await new Promise(r => setTimeout(r, 200))) { const v = await fn(); if (v) return v } return null }
  evalJS(`window.__slow = [1, 2].map(n => window.electronAPI.runCommand({ jobId: 't-slow' + n, kind: 'files', mini: true, title: 'slow' + n, jobs: [{ op: 'fetch', url: '${origin}/slow' + n + '.zip' }] })); 0`)
  const two = await until(async () => { const l = await pages(); return l.length === 2 && l })
  check('each download opens its own window', !!two)
  const state = await evalJS(`window.electronAPI.jobsList().then(l => l.filter(j => /^t-slow/.test(j.jobId)).map(j => [j.status, j.percent]))`)
  check('two downloads of one section run at once', state.value?.length === 2 && state.value.every(x => x[0] === 'running'), JSON.stringify(state.value))
  const first = two?.find(p => /t-slow1/.test(p.url))
  if (first) {
    const w = new WebSocket(first.webSocketDebuggerUrl)
    await new Promise(r => w.addEventListener('open', r))
    const run = expression => new Promise(r => { w.addEventListener('message', function h(e) { const m = JSON.parse(e.data); if (m.id === 1) { w.removeEventListener('message', h); r(m.result?.result?.value) } }); w.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true } })) })
    const text = () => run(`document.querySelector('[role=progressbar]') ? document.body.innerText : ''`)
    // السرعةُ تظهرُ بعدَ قياسَينِ لا مع أوّلِ رسم
    const bar = await until(async () => { const v = await text(); return /\/s/.test(v || '') && v }, 10000) || await text()
    check('the window shows size and speed', /MB/.test(bar || '') && /\/s/.test(bar || ''), JSON.stringify(String(bar).slice(0, 120)))
    run('window.electronAPI.close(); 0')
  }
  check('closing a window removes it', !!(await until(async () => (await pages()).length === 1)))
  const alive = await evalJS(`window.electronAPI.jobsList().then(l => l.find(j => j.jobId === 't-slow1').status)`)
  check('and the download goes on', alive.value === 'running', alive.value)
  await evalJS(`window.electronAPI.openMini('t-slow1')`)
  check('it can be reopened', !!(await until(async () => (await pages()).length === 2)))
  const both = await evalJS(`Promise.all(window.__slow).then(l => l.map(r => r.success && r.files[0]))`)
  check('both finish in the archives folder', both.value?.every(f => f && f.startsWith(path.join(DL, 'GMD', 'Archives'))), JSON.stringify(both.value || both.error))
  // معلوماتُ كلِّ مهمّةٍ وأزرارُها في «متابعة المهامّ»
  await evalJS(`document.querySelector('[data-side=tasks]')?.click()`)
  const told = await waitFor(`[...document.querySelectorAll('[data-job]')].some(e => e.innerText.includes('slow1.zip') && e.querySelector('[data-details]')
    && e.innerText.includes('3.00 MB') && e.innerText.includes('ZIP') && e.querySelectorAll('button').length >= 5)`, 8000)
  check('a finished download shows its details and actions', told)
  await evalJS(`[...document.querySelectorAll('[data-job]')].find(e => e.innerText.includes('slow1.zip'))?.scrollIntoView()`)
  await shot('details')
  await evalJS(`document.querySelector('[data-type=archives]')?.click()`)
  const zips = await waitFor(`(() => { const l = [...document.querySelectorAll('[data-job]')].map(e => e.innerText)
    return l.length === 2 && l.every(x => x.includes('.zip')) && document.querySelector('[data-type=archives]').innerText.includes('2') })()`, 5000)
  check('tasks are filtered by file type', zips)
  await evalJS(`document.querySelector('[data-type]')?.scrollIntoView({ block: 'center' })`)
  await shot('types')
  await evalJS(`document.querySelector('[data-type=all]')?.click()`)
  await evalJS(`document.querySelector('[data-side=menu]')?.click()`)
  check('the finished window offers preview-time actions', !!(await until(async () => {
    const p = (await pages()).find(x => /t-slow2/.test(x.url)); if (!p) return false
    const w = new WebSocket(p.webSocketDebuggerUrl); await new Promise(r => w.addEventListener('open', r))
    const n = await new Promise(r => { w.addEventListener('message', e => r(JSON.parse(e.data).result?.result?.value)); w.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: `document.querySelector('[data-status=done]')?.querySelectorAll('button').length || 0` } })) })
    w.close(); return n >= 3 })))

  // 7.1ب2 المشغّلُ في المهمّة: تقديمٌ وترجيعٌ، وتنقُّلٌ بينَ ملفّاتِها
  const videoDir = (await evalJS(`window.electronAPI.listDirs().then(d => d.video.path)`)).value
  fs.mkdirSync(videoDir, { recursive: true })
  const clips = [1, 2].map(n => path.join(videoDir, `clip${n}.mp4`))
  const pv = await evalJS(`window.electronAPI.runCommand({ jobId: 't-preview', kind: 'video', title: 'two clips', jobs: ${JSON.stringify(clips)}.map(outFile =>
    ({ bin: 'ffmpeg', outFile, args: ['-f', 'lavfi', '-i', 'testsrc=duration=40:size=320x240:rate=5', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-y', outFile] })) }).then(r => r.files.length)`)
  await evalJS(`document.querySelector('[data-side=tasks]')?.click()`)
  const card = `document.querySelector('[data-job=t-preview]')`
  await waitFor(`!!${card}`, 8000)
  await evalJS(`[...${card}.querySelectorAll('button')].find(b => b.querySelector('.lucide-play')).click()`)
  const ready = await waitFor(`${card}.querySelector('video')?.readyState >= 2`, 15000)
  check('a task with several files opens the first in the player', pv.value === 2 && ready)
  const clock = async () => (await evalJS(`${card}.querySelector('video').currentTime`)).value
  await evalJS(`${card}.querySelector('video').pause(); ${card}.querySelector('[data-forward]').click()`)
  const fwd = await clock()
  await evalJS(`${card}.querySelector('[data-forward]').click(); ${card}.querySelector('[data-back]').click()`)
  const back = await clock()
  check('forward and back move ten seconds', fwd >= 10 && fwd < 20 && Math.abs(back - fwd) < 1, `${fwd} ${back}`)
  await evalJS(`${card}.querySelector('video').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }))`)
  check('the left arrow goes back too', (await clock()) < 5)
  const name = `${card}.querySelector('[data-name]').dataset.name`
  check('the title shows on interaction then fades', (await evalJS(name)).value === 'on' && await waitFor(`${name} === 'off'`, 6000))
  await evalJS(`${card}.querySelector('[data-forward]').click()`)
  check('and shows again on the next one', await waitFor(`${name} === 'on'`, 2000))
  check('there is no previous before the first', (await evalJS(`${card}.querySelector('[data-prev]').disabled`)).value === true)
  await shot('preview')
  await evalJS(`${card}.querySelector('[data-next]').click()`)
  check('next opens the second file', await waitFor(`${card}.querySelector('[data-preview="1"] video')?.src.endsWith('clip2.mp4') && ${card}.querySelector('[data-next]').disabled`, 5000))
  await evalJS(`${card}.querySelector('[data-prev]').click()`)
  await waitFor(`${card}.querySelector('[data-preview="0"] video')?.readyState >= 2`, 8000)
  // إكمالُ المشاهدة: يُغلَقُ المشغّلُ عندَ الثانيةِ 20 فيعودُ إليها، وإلى الملفِّ نفسِه
  const openClose = `[...${card}.querySelectorAll('button')].find(b => b.className.includes('bg-gmd-600') && !b.closest('[data-preview]')).click()`
  await evalJS(`(v => { v.pause(); v.currentTime = 20 })(${card}.querySelector('video'))`)
  await pause(500); await evalJS(openClose)
  await waitFor(`!${card}.querySelector('video')`, 3000)
  await evalJS(openClose)
  await waitFor(`${card}.querySelector('video')?.readyState >= 2 && !!${card}.querySelector('[data-resumed]')`, 8000)
  const kept = await clock()
  check('reopening the player resumes where it stopped', kept >= 19 && kept < 30, String(kept))
  await shot('resumed')
  await evalJS(`${card}.querySelector('[data-resumed] button').click()`)
  check('and can start over', (await clock()) < 5)
  await evalJS(`${card}.querySelector('[data-next]').click()`)
  await waitFor(`${card}.querySelector('[data-preview="1"] video')?.readyState >= 2`, 8000)
  await evalJS(openClose); await waitFor(`!${card}.querySelector('video')`, 3000); await evalJS(openClose)
  check('a playlist reopens at the file being watched', await waitFor(`!!${card}.querySelector('[data-preview="1"] video')`, 5000))
  await evalJS(`${card}.querySelector('[data-prev]').click()`)
  await waitFor(`${card}.querySelector('[data-preview="0"] video')?.readyState >= 2`, 8000)
  await evalJS(`(v => { v.currentTime = 39.5; v.play() })(${card}.querySelector('video'))`)
  check('when one ends the next starts', await waitFor(`!!${card}.querySelector('[data-preview="1"]')`, 10000))
  // النقرُ على ملفٍّ في قائمةِ المهمّةِ يُشغِّلُه هنا
  if (!(await evalJS(`!!${card}.querySelector('[data-item]')`)).value) {
    await evalJS(`[...${card}.querySelectorAll('button')].find(b => b.querySelector('.lucide-info')).click()`)
    await waitFor(`!!${card}.querySelector('[data-item]')`, 3000)
  }
  await evalJS(`${card}.querySelectorAll('[data-item]')[0].click()`)
  check('clicking a file of the task plays it inside', await waitFor(`${card}.querySelector('[data-preview="0"] video')?.src.endsWith('clip1.mp4')`, 5000))
  await shot('item')
  // الخروجُ من القسمِ يُوقِفُ الفيديو، والعودةُ تجدُه في مكانِه واقفاً
  await waitFor(`${card}.querySelector('video')?.readyState >= 2`, 8000)
  await evalJS(`(v => { v.currentTime = 7.5 })(${card}.querySelector('video'))`); await pause(400)
  await evalJS(`document.querySelector('[data-side=settings]').click()`)
  await waitFor(`!document.querySelector('[data-job=t-preview]')`, 8000)
  await evalJS(`document.querySelector('[data-side=tasks]').click()`)
  const still = await waitFor(`${card}?.querySelector('video')?.readyState >= 2 && ${card}.querySelector('video').currentTime > 7`, 10000)
  check('a video left open waits paused where it stopped', still && (await evalJS(`${card}.querySelector('video').paused`)).value === true, JSON.stringify((await evalJS(`[${card}?.querySelector('video')?.currentTime, ${card}?.querySelector('video')?.paused]`)).value))
  // ملءُ الشاشةِ وضعان، ولا يُطلَبُ إلّا بنقرةِ مستخدم
  const byUser = expression => send('Runtime.evaluate', { expression, userGesture: true, awaitPromise: true })
  const filled = `document.fullscreenElement?.tagName`
  await byUser(`${card}.querySelector('[data-full=keys]').click()`)
  check('full screen with our buttons', await waitFor(`${filled} === 'DIV' && !!document.fullscreenElement.querySelector('[data-forward]')`, 5000))
  await shot('full-keys')
  await byUser(`document.querySelector('[data-full=clip]').click()`)
  check('full screen for the clip alone', await waitFor(`${filled} === 'VIDEO'`, 5000))
  await shot('full-clip')
  await evalJS(`document.exitFullscreen()`); await pause(500)
  await evalJS(`document.fullscreenElement && document.exitFullscreen()`)
  check('and leaving both returns to the window', await waitFor(`!document.fullscreenElement`, 5000))
  // فيديو المعرضِ في المشغّلِ نفسِه
  await evalJS(`document.querySelector('[data-side=gallery]')?.click()`)
  await waitFor(`[...document.querySelectorAll('.glass-panel.cursor-pointer')].some(e => e.textContent.includes('clip1.mp4'))`, 8000)
  await evalJS(`[...document.querySelectorAll('.glass-panel.cursor-pointer')].find(e => e.textContent.includes('clip1.mp4'))?.click()`)
  check('a gallery video opens in the built-in player', await waitFor(`document.querySelector('[data-watch] video')?.src.endsWith('clip1.mp4')`, 5000))
  await shot('gallery-watch')
  await evalJS(`document.querySelector('[data-side=settings]').click()`)
  await waitFor(`!document.querySelector('[data-watch]')`, 8000)
  await evalJS(`document.querySelector('[data-side=gallery]').click()`)
  check('it is still there after visiting another section, paused', await waitFor(`document.querySelector('[data-watch] video')?.src.endsWith('clip1.mp4') && document.querySelector('[data-watch] video').paused`, 8000))
  await evalJS(`document.querySelector('[data-watch-close]')?.click()`)
  check('and closes', await waitFor(`!document.querySelector('[data-watch]')`, 3000))
  // مجلَّدُ قائمةٍ في المعرضِ يُشغَّلُ كلُّه بزرٍّ واحد
  fs.mkdirSync(path.join(videoDir, 'serial'), { recursive: true })
  clips.forEach(c => fs.copyFileSync(c, path.join(videoDir, 'serial', path.basename(c))))
  await evalJS(`document.querySelector('[data-side=menu]')?.click()`); await pause(500)
  await evalJS(`document.querySelector('[data-side=gallery]')?.click()`)
  await waitFor(`!!document.querySelector('[data-play-all]')`, 8000)
  await evalJS(`document.querySelector('[data-play-all]')?.click()`)
  check('a playlist folder plays whole from the gallery', await waitFor(`document.querySelector('[data-watch] video')?.src.endsWith('serial/clip1.mp4') && !document.querySelector('[data-watch] [data-next]').disabled`, 5000))
  await evalJS(`document.querySelector('[data-watch-close]')?.click()`)
  // داخلَ القائمة: تشغيلُها كلِّها، ولكلِّ مقطعٍ تشغيلٌ ومشاركة
  await evalJS(`document.querySelector('[data-play-all]').closest('.glass-panel').click()`)
  await waitFor(`document.querySelectorAll('[data-row=play]').length === 2 && !!document.querySelector('[data-start-all]')`, 5000)
  await shot('gallery-list')
  await evalJS(`document.querySelectorAll('[data-row=play]')[1].click()`)
  check('a row of the playlist has its own play button', await waitFor(`document.querySelector('[data-watch] video')?.src.endsWith('serial/clip2.mp4')`, 5000))
  await evalJS(`document.querySelector('[data-watch-close]')?.click()`)
  await evalJS(`document.querySelectorAll('[data-row=share]')[0].click()`)
  check('and its own share panel', await waitFor(`document.querySelectorAll('[data-sharing] button').length > 1`, 5000))
  await shot('gallery-share')
  await evalJS(`document.querySelector('[data-sharing]')?.click()`)
  await evalJS(`document.querySelector('[data-start-all]').click()`)
  check('the open playlist plays whole', await waitFor(`!!document.querySelector('[data-watch] video') && !!document.querySelector('[data-watch] [data-next]')`, 5000))
  await evalJS(`document.querySelector('[data-watch-close]')?.click()`)
  await evalJS(`window.electronAPI.jobsClear('t-preview')`)

  // 7.1ب3 الصوتُ في أسفلِ البرنامج: يبقى في كلِّ قسمٍ حتّى يُغلِقَه صاحبُه
  const audioDir = (await evalJS(`window.electronAPI.listDirs().then(d => d.audio.path)`)).value
  fs.mkdirSync(audioDir, { recursive: true })
  const songs = [1, 2].map(n => path.join(audioDir, `song${n}.mp3`))
  await evalJS(`window.electronAPI.runCommand({ jobId: 't-songs', kind: 'audio', title: 'two songs', jobs: ${JSON.stringify(songs)}.map(outFile =>
    ({ bin: 'ffmpeg', outFile, args: ['-f', 'lavfi', '-i', 'sine=frequency=330:duration=60', '-c:a', 'libmp3lame', '-y', outFile] })) })`)
  await evalJS(`document.querySelector('[data-side=tasks]')?.click()`)
  await waitFor(`!!document.querySelector('[data-job=t-songs] [data-listen]')`, 8000)
  await evalJS(`document.querySelector('[data-job=t-songs] [data-listen]').click()`)
  const bar = `document.querySelector('[data-player=playing]')`, sound = `document.querySelector('audio.hidden')`
  check('audio of a task plays in the bottom player', await waitFor(`!!${bar} && ${bar}.innerText.includes('song1.mp3') && !${sound}.paused && ${sound}.currentTime > 0`, 10000))
  await shot('bar')
  for (const view of ['settings', 'gallery', 'menu']) {
    const was = (await evalJS(`${sound}.currentTime`)).value
    await evalJS(`document.querySelector('[data-side=${view}]').click()`); await pause(1500)
    const then = (await evalJS(`!!${bar} && !${sound}.paused && ${sound}.currentTime`)).value
    check(`it keeps playing in ${view}`, then > was, `${was} → ${then}`)
  }
  await evalJS(`document.querySelector('[data-side=tasks]').click()`)
  await waitFor(`document.querySelectorAll('[data-job=t-songs] [data-item]').length === 2`, 8000)
  await evalJS(`document.querySelectorAll('[data-job=t-songs] [data-item]')[1].click()`)
  check('clicking another file of the task plays it there', await waitFor(`${bar}?.innerText.includes('song2.mp3') && !${sound}.paused`, 8000))
  // فيديو يبدأُ فيسكتُ الصوت
  await evalJS(`document.querySelector('[data-side=gallery]').click()`)
  check('the gallery reopens at the folder left open', await waitFor(`!!document.querySelector('[data-start-all]') && document.querySelectorAll('[data-row=play]').length === 2`, 8000))
  await evalJS(`document.querySelector('[data-start-all]').click()`)
  check('a video that starts pauses the audio', await waitFor(`!!document.querySelector('[data-player=paused]') && document.querySelector('[data-watch] video')?.paused === false`, 8000))
  await evalJS(`document.querySelector('[data-watch-close]').click()`)
  await evalJS(`document.querySelector('[data-player] [data-toggle]').click()`)
  check('and it resumes on request', await waitFor(`!!${bar} && !${sound}.paused`, 5000))
  await evalJS(`document.querySelector('[data-player] [data-stop]').click()`)
  check('only closing it removes it', await waitFor(`!document.querySelector('[data-player]') && ${sound}.paused`, 5000))
  await evalJS(`window.electronAPI.jobsClear('t-songs')`)
  await evalJS(`document.querySelector('[data-side=menu]')?.click()`)

  // 7.1ج الجسرُ مع المتصفّح
  const bridge = (origin, p, b = {}) => new Promise(resolve => {
    const r = http.request({ host: '127.0.0.1', port: +process.env.GMD_BRIDGE_PORT, path: p, method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' } },
      res => { let d = ''; res.on('data', c => { d += c }); res.on('end', () => resolve([res.statusCode, d])) })
    r.on('error', e => resolve([0, e.message])); r.end(JSON.stringify(b))
  })
  const ours = 'chrome-extension://' + require(path.join(process.env.SRC, 'extension/id.json')).chrome
  check('a web page cannot reach the bridge', (await bridge('https://evil.example', '/hello'))[0] === 403)
  check('another extension cannot either', (await bridge('chrome-extension://' + 'a'.repeat(32), '/hello'))[0] === 403)
  check('our extension is answered', /"app":"gmd"/.test((await bridge(ours, '/hello'))[1]))
  check('a non-web link is refused', (await bridge(ours, '/add', { url: 'file:///etc/passwd' }))[0] === 400)
  await bridge(ours, '/add', { url: origin + '/from-browser.deb', kind: 'file' })
  check('a link from the browser is downloaded and sorted', !!(await until(() => fs.existsSync(path.join(DL, 'GMD', 'Packages', 'from-browser.deb')))))
  const hist = await until(async () => (await evalJS(`JSON.parse(localStorage.getItem('gmd-history') || '[]').find(e => e.url.endsWith('from-browser.deb'))?.status`)).value === 'ok')
  check('and it is in the history', !!hist)

  // 7.1د المجلَّدُ لا يُثبَّتُ إلّا ممّا اختارَه المستخدم
  const pin = await evalJS(`window.electronAPI.setDir('images', '/etc').then(d => d.images.path)`)
  check('a folder the user did not pick cannot become a default', pin.value === path.join(DL, 'GMD', 'Images'), pin.value)

  await evalJS(`window.electronAPI.filesForget([${JSON.stringify(made)}])`)
  const after = await evalJS(`window.electronAPI.filesList()`)
  check('files-forget drops the entry and keeps the file', !(after.value || []).some(e => e.path === made) && fs.existsSync(made))
  site.close(); site.closeAllConnections()

  // 7.2 حدودُ ما يُطلَبُ من main
  const refused = await evalJS(`window.electronAPI.runCommand({ title: 'x', jobs: [{ bin: 'bash', args: ['-c', 'echo pwned'] }] })`)
  check('run-command refuses a program outside the allowlist', refused.value?.success === false && /refused/.test(refused.value?.output || ''))
  const root = await evalJS(`window.electronAPI.galleryList(['/'])`)
  check('the gallery refuses the filesystem root', Array.isArray(root.value) && root.value.every(e => e.path.startsWith(path.dirname(videoDir) + path.sep)), `${root.value?.length}`)
  const ext = await evalJS(`window.electronAPI.openExternal('file:///etc/passwd')`)
  check('open-external refuses non-web schemes', ext.value === false)
  const trav = await evalJS(`window.electronAPI.updateInstall('/etc/passwd')`)
  check('update-install refuses a path outside the update cache', trav.value?.ok === false)
  const dl = await evalJS(`window.electronAPI.updateDownload({ name: '../../evil', url: 'https://example.org/x', size: 1 })`)
  check('update-download refuses an asset it did not offer', dl.value?.ok === false && dl.value?.error === 'not-offered', JSON.stringify(dl.value))
  const uniq = await evalJS(`window.electronAPI.uniquePath(${JSON.stringify(made)})`)
  check('unique-path never returns an existing file', uniq.value === path.join(path.dirname(made), 'report #1 100% (1).pdf'), uniq.value)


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
