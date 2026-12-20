// إضافةُ المتصفّحِ ونوافذُ التنزيلِ المصغَّرةُ للمقطعِ الترويجيّ: كروميومُ حقيقيٌّ بإضافتِنا يُرسِلُ إلى GMD حقيقيّ،
// فتُصوَّرُ نافذةُ كلِّ تنزيلٍ وهو يتقدّم. يلزمُه nature.example في /etc/hosts، والمنفذُ 80، وGMD_BRIDGE_PORT=47815.
const http = require('http'), fs = require('fs'), path = require('path'), { spawn, execFileSync } = require('child_process')
const OUT = process.env.GMD_SHOTS, DEMO = process.env.GMD_DEMO, ROOT = process.env.SRC, ID = require(path.join(ROOT, 'extension/id.json')).chrome
const sleep = ms => new Promise(r => setTimeout(r, ms))
const until = async (what, fn, ms = 60000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(150)) { try { const v = await fn(); if (v) return v } catch {} } throw new Error('TIMEOUT ' + what) }
const json = (port, p, method = 'GET') => fetch(`http://127.0.0.1:${port}${p}`, { method }).then(r => r.json())
async function cdp(t) {
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r))
  let n = 0; const wait = new Map(); ws.addEventListener('message', e => { const m = JSON.parse(e.data); wait.get(m.id)?.(m); wait.delete(m.id) })
  const send = (method, params = {}) => new Promise(r => { wait.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })) })
  const js = async e => { const m = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (m.result?.exceptionDetails) console.log('JS', e.slice(0, 80), m.result.exceptionDetails.exception?.description); return m.result?.result?.value }
  const size = (width, height, deviceScaleFactor) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile: false })
  const shot = async name => { const m = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(m.result.data, 'base64')); console.log('SHOT', name) }
  return { send, js, size, shot }
}
let kid
;(async () => {
  const app = await cdp(await until('GMD', async () => (await json(9222, '/json')).find(t => t.type === 'page' && !/devtools|mini=/.test(t.url))))
  await until('menu', () => app.js(`!!document.querySelector('[data-tasks-card]')`))
  await app.js(`localStorage.setItem('i18nextLng', 'ar'); localStorage.setItem('gmd-theme', 'dark'); window.electronAPI.setPrefs({ mini: true })`)
  await app.send('Page.reload'); await sleep(1500); await until('menu', () => app.js(`!!document.querySelector('[data-tasks-card]')`))

  // الموقع
  const clip = path.join(DEMO, 'atlas-sunset.webm')
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', '20', '-t', '8', '-i', path.join(DEMO, 'video', 'غروب على جبال الأطلس.mp4'), '-an', '-c:v', 'libvpx-vp9', '-b:v', '3M', '-deadline', 'realtime', '-cpu-used', '6', clip])
  const media = fs.readFileSync(clip), page = fs.readFileSync(path.join(__dirname, 'page.html'))
  const MB = 1048576, FILES = { 'debian-13-live.iso': [48 * MB, 400], 'nature-sounds.mp3': [0, 130] }
  const mp3 = fs.readFileSync(path.join(DEMO, 'audio', 'نسيم المساء.mp3'))
  const site = http.createServer((q, s) => {
    const u = new URL(q.url, 'http://x'), name = u.pathname.split('/').pop()
    if (u.pathname === '/watch') { s.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return s.end(page) }
    const body = name === 'atlas-sunset.webm' ? media : name === 'nature-sounds.mp3' ? mp3 : FILES[name] ? Buffer.alloc(FILES[name][0], 1) : null
    if (!body) { s.writeHead(404); return s.end() }
    const m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || ''), a = m ? +m[1] : 0, b = m && m[2] ? +m[2] : body.length - 1, pace = FILES[name]?.[1] || 0
    s.writeHead(m ? 206 : 200, { ETag: '"1"', 'Accept-Ranges': 'bytes', 'Content-Type': /webm/.test(name) ? 'video/webm' : /mp3/.test(name) ? 'audio/mpeg' : 'application/octet-stream', 'Content-Length': b - a + 1, ...(m ? { 'Content-Range': `bytes ${a}-${b}/${body.length}` } : {}) })
    if (!pace) return s.end(body.subarray(a, b + 1))
    const step = name.endsWith('mp3') ? 8192 : 131072; let p = a
    const t = () => { if (s.destroyed) return; const e = Math.min(p + step, b + 1); s.write(body.subarray(p, e)); p = e; p > b ? s.end() : setTimeout(t, pace) }; t()
  })
  await new Promise((r, j) => { site.on('error', j); site.listen(80, r) })
  const url = 'http://nature.example/watch?v=atlas&pace=150'

  // المتصفّح
  const bin = ['chromium', 'chromium-browser', 'google-chrome'].find(b => { try { execFileSync('which', [b]); return true } catch { return false } })
  console.log('BROWSER', bin, execFileSync(bin, ['--version']).toString().trim())
  kid = spawn(bin, ['--headless=new', '--remote-debugging-port=9333', `--user-data-dir=${fs.mkdtempSync('/tmp/wins-')}`, '--no-first-run', '--lang=ar', '--disable-features=DisableLoadExtensionCommandLineSwitch',
    '--autoplay-policy=no-user-gesture-required', `--load-extension=${ROOT}/extension/build/chromium`, 'about:blank'], { stdio: 'ignore', env: { ...process.env, LANGUAGE: 'ar', LANG: 'ar_MA.UTF-8' } })
  const worker = await cdp(await until('extension', async () => (await json(9333, '/json')).find(t => t.url.startsWith(`chrome-extension://${ID}/background`)), 90000))
  const tab = await cdp(await json(9333, '/json/new?' + encodeURIComponent(url), 'PUT'))
  await tab.send('Page.bringToFront'); await tab.size(1280, 733, 1.5)
  await until('clip', () => tab.js(`document.querySelector('video').currentTime > 1`)); await tab.js(`document.fonts.ready.then(() => 1)`); await tab.shot('web-page')
  const tabId = await worker.js(`chrome.tabs.query({}).then(l => l.find(t => t.url === ${JSON.stringify(url)}).id)`)
  const pop = await cdp(await json(9333, '/json/new?about:blank', 'PUT'))
  await pop.send('Page.enable')
  await pop.send('Page.addScriptToEvaluateOnNewDocument', { source: `if (globalThis.chrome?.tabs) chrome.tabs.query = async () => [await chrome.tabs.get(${tabId})]` })
  await pop.send('Page.navigate', { url: `chrome-extension://${ID}/popup.html` }); await sleep(2500)
  for (let i = 0; i < 5 && !(await pop.js(`String(chrome.tabs.query).includes('${tabId}')`)); i++) { await pop.send('Page.reload'); await sleep(2000) }
  await until('popup', () => pop.js(`document.body.innerText.includes('قناة الطبيعة') && document.body.innerText.includes('atlas-sunset')`))
  await pop.send('Page.bringToFront')
  const snap = async name => { await pop.size(400, 520, 2.2); await sleep(250); const h = await pop.js(`Math.ceil(document.querySelector('footer').getBoundingClientRect().bottom)`); await pop.size(400, h, 2.2); await sleep(250); await pop.shot(name) }
  await snap('ext-media')
  await pop.js(`document.querySelector('[data-tab=links]').click()`); await snap('ext-links')
  await pop.js(`[...document.querySelectorAll('.link')].filter(e => /iso|mp3/.test(e.textContent)).forEach(e => e.querySelector('input').click())`); await snap('ext-picked')
  await pop.js(`document.querySelector('[data-tab=media]').click()`)
  await pop.js(`document.querySelector('.card button.main').click()`); await until('sent', () => pop.js(`document.querySelector('.card button.main').textContent.includes('أُرسل')`)).catch(e => console.log(e.message)); await snap('ext-sent')
  await pop.js(`document.getElementById('getLinks').click()`)

  // نافذةٌ لكلِّ تنزيل
  const minis = await until('three windows', async () => { const l = (await json(9222, '/json')).filter(t => /mini=/.test(t.url)); return l.length >= 3 && l })
  const wins = []
  for (const t of minis) { const w = await cdp(t); await until('card', () => w.js(`!!document.querySelector('[data-job]')`)); const text = await w.js('document.body.innerText')
    w.name = /debian/.test(text) ? 'iso' : /nature-sounds/.test(text) ? 'mp3' : 'mp4'; await w.size(460, 250, 2.5); wins.push(w); console.log('WIN', w.name, await w.js('innerWidth + "x" + innerHeight')) }
  const status = w => w.js(`document.querySelector('[data-job]').dataset.status`)
  for (let i = 0; i < 12; i++) { await Promise.all(wins.map(async w => { if (!w.done) { w.done = (await status(w)) === 'done'; if (!w.done) await w.shot(`win-${w.name}-${String(i).padStart(2, '0')}`) } })); await sleep(900) }
  for (const w of wins) { await until('done ' + w.name, async () => ['done', 'failed'].includes(await status(w)), 90000); await sleep(600); console.log('END', w.name, await status(w)); await w.shot(`win-${w.name}-done`) }
  kid.kill(); site.close(); process.exit(0)
})().catch(e => { console.log('FAILED', e); kid?.kill(); process.exit(1) })
