// الإضافةُ في متصفّحٍ حقيقيٍّ من كلِّ عائلة، بملفٍّ شخصيٍّ مؤقّت لا يمسُّ متصفّحَ المستخدم.
//   node test/extension.js            يُشغِّلُ ما وجدَه من Brave/Chromium وFirefox
const http = require('http'), net = require('net'), fs = require('fs'), path = require('path'), os = require('os')
const { spawn, execFileSync } = require('child_process')
const { createBridge } = require('../electron/bridge')
const ids = require('../extension/id.json')
const ROOT = path.join(__dirname, '..'), BUILD = path.join(ROOT, 'extension', 'build')

let pass = 0, fail = 0
const check = (l, ok, x = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${l}${x ? '  — ' + x : ''}`) }
const sleep = ms => new Promise(r => setTimeout(r, ms))
const until = async (fn, ms = 30000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(250)) { try { const v = await fn(); if (v) return v } catch {} } return null }
const which = (...l) => l.find(b => { try { execFileSync('which', [b]); return true } catch { return false } })
const tmp = fs.mkdtempSync(path.join(__dirname, 'fixtures', 'ext-'))
const kids = []
const run = (bin, args) => { const c = spawn(bin, args, { detached: true, stdio: 'ignore', env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' } }); kids.push(c); return c }
const killAll = () => kids.splice(0).forEach(c => { try { process.kill(-c.pid, 'SIGKILL') } catch {} })

;(async () => {
  const clip = path.join(tmp, 'clip.mp4')
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=d=8:s=640x360:r=25', '-c:v', 'libvpx-vp9', '-b:v', '800k', '-deadline', 'realtime', '-f', 'webm', clip])
  const media = fs.readFileSync(clip)
  const site = http.createServer((req, res) => {
    if (req.url === '/') { res.writeHead(200, { 'Content-Type': 'text/html', 'Set-Cookie': 'sid=42; Path=/' }); return res.end('<title>Test page</title><video src="/movie.webm" autoplay muted></video><a href="/tool.deb">tool</a><a href="/other.html">x</a><a href="/book.pdf">book</a>') }
    if (req.url !== '/movie.webm') { res.writeHead(404); return res.end() }
    const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range || ''), a = m ? +m[1] : 0, b = m && m[2] ? +m[2] : media.length - 1
    res.writeHead(m ? 206 : 200, { 'Content-Type': 'video/webm', 'Accept-Ranges': 'bytes', 'Content-Length': b - a + 1, ...(m ? { 'Content-Range': `bytes ${a}-${b}/${media.length}` } : {}) })
    res.end(media.subarray(a, b + 1))
  })
  await new Promise(r => site.listen(0, '127.0.0.1', r))
  const page = `http://127.0.0.1:${site.address().port}/`
  const added = []
  let hellos = 0
  const bridge = createBridge({ chromeIds: [ids.chrome], version: 'test', onAdd: r => added.push(r), onHello: () => hellos++, onInfo: async () => ({ title: 'Known title', duration: '1:00', uploader: 'U' }) })
  const port = await bridge.start()
  if (!port) { console.log('GMD is running and holds the ports — quit it first'); process.exit(2) }

  /** [popup] يُشغِّلُ نصّاً في صفحةِ النافذةِ المنبثقةِ ولسانُها هو صفحةُ الاختبار. */
  const exercise = async (name, popup) => {
    check(`${name}: the extension says hello`, !!(await until(() => hellos)))
    const text = await until(async () => { const x = await popup('document.body.innerText'); return /movie\.webm/.test(x) && x })
    check(`${name}: the playing clip is detected`, !!text)
    check(`${name}: the app is shown as connected`, await popup(`document.getElementById('state').className`) === 'on')
    check(`${name}: the page title comes from GMD`, !!(await until(async () => (await popup('document.body.innerText')).includes('Known title'))))
    check(`${name}: only file links are listed`, await popup(`[...document.querySelectorAll('.link span')].map(e => e.textContent).sort().join()`) === 'book.pdf,tool.deb,movie.webm'.split(',').sort().join(), await popup(`[...document.querySelectorAll('.link span')].map(e => e.textContent).join()`))
    added.length = 0
    await popup(`(() => { const c = [...document.querySelectorAll('.card')].find(c => c.textContent.includes('movie.webm')); [...c.querySelectorAll('.seg button')].at(-1).click(); c.querySelector('button.main').click(); return 1 })()`)
    const a = await until(() => added[0])
    check(`${name}: a clip is sent as audio with its page and cookies`, a?.kind === 'audio' && a.direct && a.format === 'mp3' && a.headers.Referer === page && a.cookies.some(c => c.name === 'sid'), JSON.stringify(a))
    added.length = 0
    await popup(`(() => { const x = [...document.querySelectorAll('.link')].find(e => e.textContent.includes('tool.deb')).querySelector('input'); x.click(); document.getElementById('getLinks').click(); return 1 })()`)
    check(`${name}: a chosen link is sent as a file`, (await until(() => added[0]))?.url === page + 'tool.deb')
  }

  // ── عائلةُ كروم عبرَ CDP ──
  const chrome = which('brave-browser', 'chromium', 'chromium-browser', 'google-chrome')
  if (chrome) {
    run(chrome, ['--headless=new', '--remote-debugging-port=9333', `--user-data-dir=${tmp}/chrome`, '--no-first-run', '--disable-features=DisableLoadExtensionCommandLineSwitch',
      '--autoplay-policy=no-user-gesture-required', `--load-extension=${BUILD}/chromium`, 'about:blank'])
    const json = (p, method = 'GET') => new Promise((res, rej) => { const r = http.request({ host: '127.0.0.1', port: 9333, path: p, method }, x => { let d = ''; x.on('data', c => { d += c }); x.on('end', () => { try { res(JSON.parse(d)) } catch (e) { rej(e) } }) }); r.on('error', rej); r.end() })
    const cdp = async t => {
      const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r))
      let n = 0; const wait = new Map()
      ws.addEventListener('message', e => { const m = JSON.parse(e.data); wait.get(m.id)?.(m.result) })
      const send = (method, params = {}) => new Promise(r => { wait.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })) })
      return { send, eval: async e => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }))?.result?.value }
    }
    const worker = await until(async () => (await json('/json')).find(t => t.url.startsWith(`chrome-extension://${ids.chrome}/background`)), 90000)
    check('Chromium: the extension loads under its fixed id', !!worker)
    if (worker) {
      await json('/json/new?' + encodeURIComponent(page), 'PUT'); await sleep(3000)
      const sw = await cdp(worker)
      const tabId = await sw.eval(`chrome.tabs.query({}).then(l => l.find(t => t.url === ${JSON.stringify(page)}).id)`)
      const pop = await cdp(await json('/json/new?about:blank', 'PUT'))
      await pop.send('Page.enable')
      await pop.send('Page.addScriptToEvaluateOnNewDocument', { source: `if (globalThis.chrome?.tabs) chrome.tabs.query = async () => [await chrome.tabs.get(${tabId})]` })
      await pop.send('Page.navigate', { url: `chrome-extension://${ids.chrome}/popup.html` })
      await sleep(2500)        // تقييمٌ يُدرِكُه التنقُّلُ لا يعودُ أبداً
      // الانتقالُ إلى عمليّةٍ أخرى قد يسبقُ الحقنَ، فترى النافذةُ نفسَها لساناً نشطاً
      for (let i = 0; i < 5 && !(await pop.eval(`String(chrome.tabs.query).includes('${tabId}')`)); i++) { await pop.send('Page.reload'); await sleep(2000) }
      await exercise('Chromium', pop.eval)
    }
    killAll()

    // ── التثبيتُ بنقرة: GMD يُسجِّلُ الحزمةَ والمتصفّحُ يُثبِّتُها عندَ بدئِه ──
    const key = { 'brave-browser': 'brave', chromium: 'chromium', 'chromium-browser': 'chromium', 'google-chrome': 'chrome' }[chrome]
    process.env.XDG_CONFIG_HOME = path.join(tmp, 'conf')
    const { createBrowsers } = require('../electron/browsers')
    const root = path.join(tmp, 'conf', { brave: 'BraveSoftware/Brave-Browser', chromium: 'chromium', chrome: 'google-chrome' }[key])
    const bs = createBrowsers({ crx: path.join(BUILD, 'gmd-chromium.crx') })
    check('nothing is registered for a browser that was never opened', bs.register(key) === false)
    fs.mkdirSync(root, { recursive: true })
    check('one click registers the signed package', bs.register(key) === true)
    const launch = async () => { run(chrome, ['--headless=new', '--remote-debugging-port=9335', `--user-data-dir=${root}`, '--no-first-run', 'about:blank']); await sleep(1000) }
    const state = () => bs.list().find(b => b.key === key)
    await launch()
    check(`${chrome}: it is installed when the browser starts`, !!(await until(() => state()?.installed, 90000)), JSON.stringify(state()))
    killAll(); await sleep(2000)
    bs.unregister(key)
    await launch()
    check(`${chrome}: and removed after unregistering`, !!(await until(() => !state()?.installed, 60000)))
    killAll()
  } else console.log('SKIP  no Chromium-family browser')

  // ── عائلةُ فايرفوكس عبرَ Marionette ──
  hellos = 0
  const fox = which('firefox', 'firefox-esr', 'librewolf')
  if (fox) {
    const prof = path.join(tmp, 'fox'); fs.mkdirSync(prof)
    const uuid = '11111111-2222-4333-8444-555555555555'
    fs.writeFileSync(path.join(prof, 'user.js'), `user_pref("marionette.port", 9334);\nuser_pref("extensions.webextensions.uuids", ${JSON.stringify(JSON.stringify({ 'gmd@gnutux.org': uuid }))});\nuser_pref("media.autoplay.default", 0);\nuser_pref("datareporting.policy.dataSubmissionEnabled", false);\n`)
    run(fox, ['--headless', '--marionette', '--remote-allow-system-access', '--no-remote', '--profile', prof])
    const sock = await until(() => new Promise((r, j) => { const s = net.connect(9334, '127.0.0.1', () => r(s)); s.on('error', j) }), 60000)
    if (!sock) check('Firefox starts', false)
    else {
      let buf = Buffer.alloc(0), n = 0; const wait = new Map()
      sock.on('data', d => { buf = Buffer.concat([buf, d]); for (;;) { const i = buf.indexOf(58); if (i < 0) return; const len = +buf.subarray(0, i); if (buf.length < i + 1 + len) return; const m = JSON.parse(buf.subarray(i + 1, i + 1 + len)); buf = buf.subarray(i + 1 + len); if (Array.isArray(m)) wait.get(m[1])?.(m) } })
      const cmd = (name, params = {}) => new Promise((r, j) => { const id = ++n; wait.set(id, m => (m[2] ? j(new Error(m[2].message)) : r(m[3]))); const b = JSON.stringify([0, id, name, params]); sock.write(`${Buffer.byteLength(b)}:${b}`) })
      await cmd('WebDriver:NewSession', { capabilities: { alwaysMatch: { acceptInsecureCerts: true } } })
      const inst = await cmd('Addon:Install', { path: path.join(BUILD, 'gmd-firefox.xpi'), temporary: true }).catch(e => e)
      check('Firefox: the add-on installs', inst?.value === 'gmd@gnutux.org', String(inst?.message || inst?.value))
      await cmd('WebDriver:Navigate', { url: page }); await sleep(3000)
      // صفحةُ الإضافةِ لا تُفتَحُ بالتنقُّلِ العاديّ، فتُفتَحُ لوحةً جانبيّةً من سياقِ المتصفّح
      // ولسانُ الاختبارِ يبقى هو النشط، كما تراه النافذةُ المنبثقةُ حقيقةً
      await cmd('Marionette:SetContext', { value: 'chrome' })
      const evalIn = async (e, boot = false) => (await cmd('WebDriver:ExecuteAsyncScript', { args: [e, boot], script: `
        const [code, boot, done] = arguments
        ;(async () => {
          const ext = WebExtensionPolicy.getByID('gmd@gnutux.org').extension
          if (boot) {
            const win = Services.wm.getMostRecentWindow('navigator:browser')
            const button = win.document.getElementById('gmd_gnutux_org-browser-action') || win.document.getElementById('gmd_gnutux_org-BAP')
            const { ExtensionParent } = ChromeUtils.importESModule('resource://gre/modules/ExtensionParent.sys.mjs')
            await ExtensionParent.apiManager.global.browserActionFor(ext).openPopup(win, true)
            return 1
          }
          const view = [...ext.views].find(v => v.viewType === 'popup')
          return view.xulBrowser.browsingContext.currentWindowGlobal.getActor ? await new Promise((r, j) => {
            const mm = view.xulBrowser.messageManager, id = 'gmd' + Math.random()
            mm.addMessageListener(id, m => r(m.data))
            mm.loadFrameScript('data:,' + encodeURIComponent('(async()=>{let v;try{v=await Cu.evalInSandbox(' + JSON.stringify(code) + ',Cu.Sandbox(content,{sandboxPrototype:content,wantXrays:false}))}catch(e){v="ERR "+e}sendAsyncMessage(' + JSON.stringify(id) + ',v)})()'), false)
          }) : null
        })().then(done, e => done('ERR ' + e))` })).value
      const opened = await evalIn('', true)
      if (opened !== 1) console.log('   ', opened)
      await sleep(2000)
      await exercise('Firefox', evalIn)
      sock.destroy()
    }
    killAll()
  } else console.log('SKIP  no Firefox-family browser')

  bridge.stop(); site.close(); site.closeAllConnections()
  await sleep(500)
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.log('HARNESS ERROR:', e.stack); killAll(); process.exit(2) })
process.on('exit', killAll)
