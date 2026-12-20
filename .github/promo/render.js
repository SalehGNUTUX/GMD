// يصوّرُ المقطعَ إطاراً إطاراً: node render.js <مجلَّد الصفحة> <الخرج> [جزء/أجزاء] | [--stills 1,5,9]
const { spawn } = require('child_process'), fs = require('fs'), path = require('path'), http = require('http'), os = require('os')
const [dir, out, part = '0/1', list] = process.argv.slice(2), FPS = 30, CHROME = process.env.CHROME || 'google-chrome'
const type = { '.html': 'text/html', '.webp': 'image/webp', '.png': 'image/png' }
let ch
const sleep = ms => new Promise(r => setTimeout(r, ms))
;(async () => {
  fs.mkdirSync(out, { recursive: true })
  const srv = http.createServer((q, s) => { const f = path.join(dir, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, b) => { if (e) { console.error('404', f); s.writeHead(404); return s.end() } s.writeHead(200, { 'Content-Type': type[path.extname(f)] || 'application/octet-stream' }); s.end(b) }) })
  await new Promise(r => srv.listen(0, '127.0.0.1', r))
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'promo-'))
  ch = spawn(CHROME, ['--headless=new', '--no-sandbox', '--hide-scrollbars', '--remote-debugging-port=0', `--user-data-dir=${prof}`, '--window-size=1920,1080', 'about:blank'], { stdio: 'ignore' })
  let port; while (!port) { try { port = fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch { await sleep(100) } }
  const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page')
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r))
  let id = 0; const pend = new Map(); ws.addEventListener('message', e => { const m = JSON.parse(e.data); pend.get(m.id)?.(m); pend.delete(m.id) })
  const send = (method, params = {}) => new Promise(r => { pend.set(++id, r); ws.send(JSON.stringify({ id, method, params })) })
  const js = async expression => { const m = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (m.result?.exceptionDetails) throw new Error(m.result.exceptionDetails.exception?.description || 'js'); return m.result.result.value }
  await send('Page.enable'); await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: `http://127.0.0.1:${srv.address().port}/promo.html${process.env.PROMO_LANG === 'en' ? '?en' : ''}` })
  while (!await js('!!window.ready').catch(() => false)) await sleep(100)
  const dur = await js('window.ready'), [k, n] = part.split('/').map(Number)
  const frames = part === '--stills' ? list.split(',').map(x => Math.round(x * FPS)) : Array.from({ length: dur * FPS }, (_, i) => i).filter(i => i % n === k)
  for (const f of frames) {
    await js(`seek(${f / FPS}); new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))`)
    const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 95 })
    fs.writeFileSync(path.join(out, `f${String(f).padStart(5, '0')}.jpg`), Buffer.from(r.result.data, 'base64'))
  }
  ch.kill(); srv.close(); ws.close(); await sleep(500); fs.rmSync(prof, { recursive: true, force: true }); process.exit(0)
})().catch(e => { console.error(e); ch?.kill(); process.exit(1) })
