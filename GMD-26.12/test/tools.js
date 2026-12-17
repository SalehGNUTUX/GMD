// رفعُ الصلاحيّةِ وإعادةُ التشغيلِ وتحديثُ الأدواتِ ومحوُ الحزمِ القديمة — بلا شبكةٍ ولا كلمةِ سرّ.
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto')
const { execFileSync } = require('child_process')
const Module = require('module')
const orig = Module._load
Module._load = function (req) {
  if (req === 'electron') return { app: { getVersion: () => '26.12.2', isPackaged: false }, shell: {} }
  return orig.apply(this, arguments)
}
const { _viaSession, _readFailure, noNewPrivs } = require('../electron/elevate')
const { createTools, _newer } = require('../electron/tools')
const { sweepCache } = require('../electron/updater')
let pass = 0, fail = 0
const check = (l, ok, extra = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${l}${extra ? '  — ' + extra : ''}`) }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gmd-tools-'))

;(async () => {
  // ── الصلاحيّة ──
  check('a restricted process is recognised', noNewPrivs('Name: x\nNoNewPrivs:\t1\n') && !noNewPrivs('NoNewPrivs:\t0\n'))
  check('a free process runs the command as it is', _viaSession('pkexec', ['a'], false)[0] === 'pkexec')
  const [bin, args] = _viaSession('pkexec', ['dpkg', '-i', '/x/$HOME.deb'], true, ['--wait'])
  check('a restricted one goes through the session manager', bin === 'systemd-run' && args.includes('--user') && args.includes('--wait'))
  check('and $ is not expanded on the way', args.at(-1) === '/x/$$HOME.deb', args.at(-1))
  check('closing the password window is a dismissal', _readFailure(126, '').dismissed)
  check('a refused authorisation is a dismissal', _readFailure(127, 'Error executing command as another user: Not authorized').dismissed)
  check('"must be setuid root" is not', !_readFailure(127, 'pkexec must be setuid root').dismissed && _readFailure(127, 'pkexec must be setuid root').reason === 'restricted')

  // ── محوُ الحزم ──
  const cache = path.join(tmp, 'cache'); fs.mkdirSync(cache)
  for (const n of ['GMD-26.12.1-amd64.deb', 'GMD-26.12.2-amd64.deb', 'GMD-26.12.2-beta.4-amd64.deb', 'GMD-26.12.2-x86_64.AppImage.part', 'GMD-26.12.3-amd64.deb', 'GMD-26.12.3-beta.1-x86_64.rpm', 'notes.txt']) fs.writeFileSync(path.join(cache, n), '')
  sweepCache('26.12.2', cache)
  check('only packages newer than this version stay', fs.readdirSync(cache).sort().join() === 'GMD-26.12.3-amd64.deb,GMD-26.12.3-beta.1-x86_64.rpm,notes.txt', fs.readdirSync(cache).join())

  // ── yt-dlp ──
  check('versions compare as numbers', _newer('2026.12.15', '2026.9.30') && _newer('2026.12.15.1', '2026.12.15') && !_newer('2026.12.15', '2026.12.15'))
  const zip = v => {
    const d = fs.mkdtempSync(path.join(tmp, 'z-')), f = path.join(d, 'a.zip')
    execFileSync('python3', ['-c', 'import sys,zipfile;zipfile.ZipFile(sys.argv[1],"w").writestr("__main__.py",sys.argv[2])', f, v.startsWith('!') ? 'raise SystemExit(3)' : `print("${v}")`])
    return Buffer.concat([Buffer.from('#!/usr/bin/env python3\n'), fs.readFileSync(f)])
  }
  const server = (version, body, { bad = false } = {}) => async (url, { head } = {}) => {
    if (head) return `https://github.com/yt-dlp/yt-dlp/releases/tag/${version}`
    if (url.endsWith('SHA2-256SUMS')) return Buffer.from(`${bad ? '0'.repeat(64) : crypto.createHash('sha256').update(body).digest('hex')}  yt-dlp\n`)
    return body
  }
  const file = path.join(tmp, 'yt-dlp'), log = []
  const put = b => { fs.rmSync(file, { force: true }); fs.writeFileSync(file, b, { mode: 0o755 }) }
  let busy = false
  const make = fetch => createTools({ file, busy: () => busy, log: m => log.push(m), fetch })
  const old = zip('2026.1.1'), fresh = zip('2026.12.15')

  put(old)
  check('a newer version is installed silently', await make(server('2026.12.15', fresh)).update() === 'updated' && fs.readFileSync(file).equals(fresh))
  check('the latest one is left alone', await make(server('2026.12.15', fresh)).update() === 'current')
  put(old)
  check('a wrong checksum changes nothing', await make(server('2026.12.15', fresh, { bad: true })).update() === 'failed' && fs.readFileSync(file).equals(old))
  check('a version that does not run here changes nothing', await make(server('2026.12.15', zip('!'))).update() === 'failed' && fs.readFileSync(file).equals(old) && !fs.existsSync(file + '.new'))
  busy = true
  const t = make(server('2026.12.15', fresh))
  check('nothing is swapped under a running download', await t.update() === 'waiting' && fs.readFileSync(file).equals(old))
  busy = false
  check('it is swapped when the download ends', t.apply() && fs.readFileSync(file).equals(fresh))
  fs.rmSync(file); fs.writeFileSync(file + '-pip', old); fs.symlinkSync(file + '-pip', file)
  check('a copy linked from pip or the distribution is not replaced', await make(server('2026.12.15', fresh)).update() === 'skipped' && fs.lstatSync(file).isSymbolicLink())
  check('being offline is quiet', await (put(old), make(async () => { throw new Error('ENOTFOUND') }).update()) === 'failed')

  fs.rmSync(tmp, { recursive: true })
  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.log('HARNESS ERROR:', e.stack); process.exit(2) })
