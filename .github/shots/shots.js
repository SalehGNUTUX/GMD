// لقطاتُ الأقسامِ كلِّها للموقعِ والمقطعِ الترويجيّ: الواجهةُ الحقيقيّةُ بمادّةِ عرض، بـ1280×800 مضاعفةً 1.5.
// تُشغَّلُ عبرَ `test/run.sh` بـGMD_SCRIPT، ويكتبُ إلى GMD_SHOTS.
const http = require('http'), fs = require('fs'), path = require('path')
const OUT = process.env.GMD_SHOTS, DEMO = process.env.GMD_DEMO, DL = process.env.GMD_TEST_DOWNLOADS
const get = u => new Promise((res, rej) => http.get(u, r => { let d = ''; r.on('data', c => { d += c }); r.on('end', () => res(JSON.parse(d))) }).on('error', rej))
const sleep = ms => new Promise(r => setTimeout(r, ms))
;(async () => {
  let page
  for (let i = 0; i < 240 && !page; i++) { try { page = (await get('http://127.0.0.1:9222/json')).find(t => t.type === 'page' && !/devtools|mini=/.test(t.url)) } catch {} if (!page) await sleep(500) }
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r))
  let id = 0; const pend = new Map()
  ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (pend.has(m.id)) { pend.get(m.id)(m.result); pend.delete(m.id) } })
  const send = (method, params = {}) => new Promise(r => { pend.set(++id, r); ws.send(JSON.stringify({ id, method, params })) })
  const js = async expression => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) console.log('JS', expression.slice(0, 90), r.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.value }
  const until = async (e, ms = 15000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(150)) if (await js(e)) return true; console.log('TIMEOUT', e.slice(0, 120)); return false }
  const shot = async (name, wait = 900) => { await sleep(wait); const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(r.data, 'base64')); console.log('SHOT', name) }
  const go = async view => { await js(`document.querySelector('[data-side=${view}]').click()`); await sleep(1100) }
  const type = v => js(`(() => { const i = document.querySelector('main input[type=text], main textarea'); if (!i) return 'none'; Object.getOwnPropertyDescriptor(Object.getPrototypeOf(i), 'value').set.call(i, ${JSON.stringify(v)}); i.dispatchEvent(new Event('input', { bubbles: true })); return 'ok' })()`)
  const press = (...t) => js(`(() => { const b = [...document.querySelectorAll('main button')].find(b => ${JSON.stringify(t)}.some(x => b.textContent.trim() === x || b.title === x)); if (!b) return false; b.click(); return true })()`)
  const row = t => `[...document.querySelectorAll('main .glass-panel.cursor-pointer')].find(e => e.textContent.includes(${JSON.stringify(t)}))`
  const run = () => js(`[...document.querySelectorAll('main button.btn-primary:not([disabled])')].at(-1).click()`)
  const step = async (name, f) => { try { await f() } catch (e) { console.log('STEP FAILED', name, e.message) } }

  await send('Runtime.enable'); await send('Page.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1.5, mobile: false })
  await sleep(4000)
  const reload = async (lang, theme) => {
    await js(`localStorage.setItem('i18nextLng', '${lang}'); localStorage.setItem('gmd-theme', '${theme}')`)
    await send('Page.reload'); await sleep(3500); await until(`!!document.querySelector('[data-tasks-card]')`)
    if (await js(`document.documentElement.dataset.theme`) !== theme) { for (let i = 0; i < 3 && await js(`document.documentElement.dataset.theme`) !== theme; i++) { await js(`document.querySelector('[data-theme-toggle]').click()`); await sleep(400) } }
  }
  await js(`window.electronAPI.setPrefs?.({ mini: false })`)
  await reload('ar', 'dark')
  const dirs = await js(`window.electronAPI.listDirs()`)
  fs.mkdirSync(dirs.video.path, { recursive: true }); fs.mkdirSync(dirs.audio.path, { recursive: true })

  // ما يُنزَّلُ مباشرةً، ببطءٍ يُصوَّر
  const body = Buffer.alloc(24 * 1024 * 1024, 1)
  const site = http.createServer((q, s) => { const m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || ''), n = /big/.test(q.url) ? body.length : 3400000, a = m ? +m[1] : 0, b = m && m[2] ? +m[2] : n - 1
    s.writeHead(m ? 206 : 200, { ETag: '"1"', 'Content-Length': b - a + 1, ...(m ? { 'Content-Range': `bytes ${a}-${b}/${n}` } : {}) }); let p = a
    const t = () => { if (s.destroyed) return; const e = Math.min(p + 65536, b + 1); s.write(body.subarray(p, e)); p = e; p > b ? s.end() : setTimeout(t, /big/.test(q.url) ? 120 : 1) }; t() })
  await new Promise(r => site.listen(8099, '127.0.0.1', r))
  const file = f => js(`window.electronAPI.runCommand({ jobId: 'f-' + Math.random(), kind: 'files', title: '${f}', url: 'http://127.0.0.1:8099/${f}', jobs: [{ op: 'fetch', url: 'http://127.0.0.1:8099/${f}' }] }).then(r => r.success)`)

  await step('home', async () => { await shot('home'); await js(`document.querySelector('main .h-full, main > div').scrollTo(0, 9999)`); await shot('home2'); await js(`document.querySelector('main .h-full, main > div').scrollTo(0, 0)`) })
  await step('video', async () => {
    await go('video'); await shot('video-empty'); await type('https://example.org/watch?v=atlas&pace=90')
    await until(`document.querySelector('main').innerText.includes('قناة الطبيعة')`); await shot('video')
    await run(); await until(`!!document.querySelector('main [role=progressbar]')`)
    await js(`document.querySelector('main [data-job]').scrollIntoView({ block: 'center' })`)
    for (let i = 0; i < 9; i++) await shot('dl-' + i, 800)
    await until(`!!document.querySelector('main [data-status=done]')`, 30000); await shot('dl-9')
  })
  await step('playlist', async () => {
    await type('https://example.org/watch?list=trip&pace=45'); await until(`document.querySelector('main').innerText.includes('بحيرة الفجر')`); await js(`document.querySelector('main input').scrollIntoView({ block: 'center' })`); await sleep(400); await shot('playlist')
    await run()
    await sleep(6500); await go('tasks'); file('debian-13-big.iso'); await js(`window.electronAPI.runCommand({ jobId: 'a1', kind: 'audio', title: 'x', url: 'https://example.org/watch?v=evening', jobs: [{ bin: 'yt-dlp', url: 'https://example.org/watch?v=evening&pace=120', dest: ${JSON.stringify(dirs.audio.path)}, args: [] }] }); 0`)
    await shot('tasks', 2500); await until(`!document.querySelector('[data-job]:not([data-status=done]):not([data-status=failed])')`, 60000); await shot('tasks-done')
  })
  // بقيّةُ المادّة
  fs.cpSync(path.join(DEMO, 'video'), dirs.video.path, { recursive: true, force: false }); fs.cpSync(path.join(DEMO, 'audio'), dirs.audio.path, { recursive: true, force: false })
  await step('remove', async () => {
    await go('tasks'); await js(`document.querySelector('main [data-dismiss]').click()`); await shot('tasks-confirm')
    await js(`document.querySelector('[data-confirm-yes]').click()`); await shot('tasks-undo'); await js(`document.querySelector('[data-undo] .btn-primary').click()`)
  })
  await step('audio', async () => { await go('audio'); await type('https://example.org/watch?v=evening'); await until(`document.querySelector('main').innerText.includes('نسيم المساء')`); await shot('audio'); await run(); await sleep(1500); await until(`!!document.querySelector('main [data-status=done]')`, 20000); for (const f of fs.readdirSync(dirs.audio.path)) if (/\(1\)/.test(f)) fs.rmSync(path.join(dirs.audio.path, f)) })
  await step('smart', async () => { await go('smart'); await type('https://example.org/watch?v=atlas'); await shot('smart', 2000) })
  await step('extra', async () => { await go('extra'); await js(`document.querySelector('[data-extra=TEXT]').click()`); await type('https://example.org/watch?v=atlas'); await js(`document.querySelector('[data-run]').click()`); await until(`!!document.querySelector('[data-media-text]')`); await js(`document.querySelector('[data-media-text]').scrollIntoView({ block: 'end' })`); await shot('extra') })
  await step('files', async () => { for (const f of ['gnu-manifesto.pdf', 'wallpapers.zip', 'gmd-logo.png', 'notes.odt']) await file(f); await go('files'); await shot('files', 1500) })
  await step('gallery', async () => {
    for (const f of fs.readdirSync(dirs.audio.path)) if (/\(1\)/.test(f)) fs.rmSync(path.join(dirs.audio.path, f))
    await go('gallery'); await shot('gallery', 5000); await js(`${row('رحلة في الطبيعة')}.click()`); await shot('gallery-list', 3000)
    await js(`document.querySelectorAll('[data-row=play]')[1].click()`); await until(`document.querySelector('[data-watch] video')?.readyState >= 3`); await js(`document.querySelector('[data-watch] video').currentTime = 42`); await shot('watch', 1200)
    await js(`document.querySelector('[data-watch-close]').click()`); await js(`document.querySelector('main .btn-secondary.px-3').click()`); await sleep(600)
    await press('الصوتيّات'); await shot('gallery-audio', 3500); await js(`${row('نسيم المساء')}.click()`); await until(`!!document.querySelector('[data-player=playing]')`); await js(`(a => { a.currentTime = 64 })(document.querySelector('audio.hidden'))`); await shot('bar', 1500)
    await go('menu'); await shot('home-bar'); await js(`document.querySelector('[data-open-player]').click()`); await shot('player', 1800); await go('menu'); await js(`document.querySelector('[data-stop]').click()`)
  })
  await step('history', async () => { await go('history'); await shot('history') })
  await step('tools', async () => {
    for (const v of ['convert', 'shrink', 'settings']) { await go(v); await shot(v) }
    await go('info'); await type('https://example.org/watch?v=atlas'); await sleep(500); await js(`[...document.querySelectorAll('main button.btn-primary')][0].click()`); await shot('info', 3000)
    await go('gallery'); await press('المرئيّات'); await sleep(1500); await js(`${row('ليل الصحراء')}.querySelector('button').click()`); await sleep(400); await press('اقتصاص'); await js(`document.querySelector('main button .lucide-scissors').closest('button').click()`); await until(`document.querySelector('main video')?.readyState >= 2`); await shot('clip', 1200)
  })
  await js(`document.querySelector('[data-player] [data-stop]')?.click()`)
  await step('light', async () => { await reload('ar', 'light'); await shot('light-home'); await go('gallery'); await shot('light-gallery', 3500) })
  await step('english', async () => { await reload('en', 'dark'); await shot('en-home') })
  site.close(); process.exit(0)
})().catch(e => { console.log('FAILED', e); process.exit(1) })
