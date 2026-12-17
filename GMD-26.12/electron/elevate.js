/**
 * رفعُ الصلاحيّةِ وإعادةُ التشغيل.
 *
 * ‏`app.relaunch()` في إلكترون يُشغِّلُ النسخةَ الجديدةَ بعَلَمِ `no_new_privs`، فلا تستطيعُ
 * هي ولا ما تُشغِّلُه رفعَ الصلاحيّة، ويسقطُ `pkexec` برمزِ 127 قبلَ أن يسألَ عن كلمةِ السرّ.
 * فكانَ كلُّ تحديثٍ ثانٍ يفشل. ولذلك:
 *  - تُعادُ النسخةُ بـ`spawn` لا بـ`app.relaunch()`.
 *  - ومن وُلِدَ بالعَلَمِ (نسخةٌ أعادَها إصدارٌ قديم) لا يُزيلُه عن نفسِه، فيُطلَبُ العملُ من
 *    مديرِ جلسةِ المستخدم (`systemd-run --user`): عمليّتُه ليست من أبنائِنا فلا ترثُه.
 */
const { execFile, spawn } = require('child_process')
const fs = require('fs')

function noNewPrivs(status) {
  try { return /^NoNewPrivs:\s*1/m.test(status ?? fs.readFileSync('/proc/self/status', 'utf8')) } catch (e) { return false }
}

/**
 * الأمرُ كما هو، أو عبرَ مديرِ الجلسةِ إن كانت العمليّةُ مقيَّدة. و`systemd` يُبدِّلُ ‏`$اسم` في
 * الوسائطِ بقيمتِه، و`$$` عندَه هي `$` نفسُها.
 */
function viaSession(bin, args, restricted = noNewPrivs(), opts = []) {
  return restricted ? ['systemd-run', ['--user', '--collect', '--quiet', ...opts, '--', bin, ...args.map(a => String(a).replace(/\$/g, '$$$$'))]] : [bin, args]
}

/**
 * ‏`dismissed`: أغلقَ المستخدمُ نافذةَ كلمةِ السرِّ أو رُفِضَ تفويضُه، فلا يُعادُ السؤالُ بأداةٍ
 * أخرى كأنّه لم يُجِب. وكانَ 127 يُحسَبُ منها كلُّه، وهو أيضاً «لا يعملُ pkexec أصلاً».
 */
function readFailure(code, stderr) {
  const text = String(stderr || '').trim()
  const dismissed = code === 126 || /not authorized|dismissed/i.test(text)
  return { dismissed, reason: dismissed ? 'dismissed' : /setuid root/i.test(text) ? 'restricted' : 'failed' }
}

function elevate(bin, args, { timeout = 600000 } = {}) {
  return new Promise(resolve => {
    const [cmd, argv] = viaSession('pkexec', [bin, ...args], undefined, ['--wait', '--pipe'])
    execFile(cmd, argv, { timeout, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (!err) { resolve({ ok: true }); return }
      resolve({
        ok: false, ...readFailure(err.code, stderr), code: err.code,
        error: String(stderr || err.message).trim().slice(-2000), cmd: `sudo ${bin} ${args.join(' ')}`,
      })
    })
  })
}

// تنتظرُ النسخةُ الجديدةُ خروجَ القديمةِ (عشرَ ثوانٍ على الأكثر): قفلُ النسخةِ الواحدةِ
// وقاعدةُ إعداداتِ الواجهةِ لا يملكُهما اثنان
const WAIT = 'n=0; while kill -0 "$1" 2>/dev/null && [ $n -lt 50 ]; do sleep 0.2; n=$((n+1)); done; shift; exec "$@"'

/** يُشغِّلُ [exe] بعدَ خروجِ هذه العمليّة. */
function startAfterExit(exe, args, restricted = noNewPrivs()) {
  // مديرُ الجلسةِ يبدأُ ببيئتِه لا ببيئتِنا، فيُمَرَّرُ ما تحتاجُه النافذة
  const env = ['DISPLAY', 'WAYLAND_DISPLAY', 'XAUTHORITY', 'XDG_SESSION_TYPE', 'XDG_CURRENT_DESKTOP', 'LANG', 'LANGUAGE', 'PATH']
    .filter(k => process.env[k]).map(k => `--setenv=${k}=${process.env[k]}`)
  const [cmd, argv] = viaSession('sh', ['-c', WAIT, 'gmd-restart', String(process.pid), exe, ...args], restricted, env)
  const child = spawn(cmd, argv, { detached: true, stdio: 'ignore' })
  child.on('error', () => {})
  child.unref()
  return child
}

module.exports = { elevate, startAfterExit, noNewPrivs, _viaSession: viaSession, _readFailure: readFailure }
