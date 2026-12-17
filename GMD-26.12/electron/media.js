/**
 * توافقُ الفيديو وتقليصُه.
 *
 * «MP4» حاويةٌ لا ترميز: يوتيوب يضعُ فيها AV1 بستّينَ إطاراً، والحاسوبُ يفكُّه
 * بالمعالجِ والتلفازُ القديمُ لا فكَّ عندَه فيرفضُ الملفّ. وما تقبلُه الأجهزةُ كلُّها هو
 * H.264 ‏(High حتّى 4.1، ‏8 بت 4:2:0) مع AAC-LC مجسَّماً، وفهرسُ الملفِّ في أوّلِه.
 *
 * فيُطلَبُ هذا من الموقعِ أوّلاً (`src/quality.js`)، ثمّ **يُفحَصُ ما نزلَ فعلاً**: ما طابقَ
 * تُرِكَ كما هو، وما خالفَ أُعيدَ ترميزُ المخالفِ وحدَه — صورةً أو صوتاً — ونُسِخَ الباقي.
 */
const path = require('path')
const { execFile } = require('child_process')

const AUDIO_ONLY = new Set(['mp3', 'm4a', 'm4b', 'opus', 'flac', 'wav', 'ogg', 'oga', 'aac', 'wma', 'weba', 'mka'])

const ratio = s => { const [a, b] = String(s || '0').split('/').map(Number); return b ? a / b : (a || 0) }

function probe(file) {
  return new Promise(resolve => {
    execFile('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file],
      { timeout: 30000, maxBuffer: 16 * 1024 * 1024 }, (error, stdout) => {
        if (error) return resolve(null)
        try { resolve(summarize(JSON.parse(stdout))) } catch { resolve(null) }
      })
  })
}

function summarize(data) {
  const f = data.format || {}
  const v = (data.streams || []).find(s => s.codec_type === 'video' && !(s.disposition || {}).attached_pic)
  const a = (data.streams || []).find(s => s.codec_type === 'audio')
  return {
    format: f.format_name || '',
    duration: parseFloat(f.duration) || 0,
    size: +f.size || 0,
    bitrate: +f.bit_rate || 0,
    video: v ? {
      codec: v.codec_name, profile: v.profile || '', level: +v.level || 0, pix: v.pix_fmt || '',
      width: +v.width || 0, height: +v.height || 0,
      fps: ratio(v.avg_frame_rate) || ratio(v.r_frame_rate),
      interlaced: !!v.field_order && !['progressive', 'unknown'].includes(v.field_order),
    } : null,
    audio: a ? {
      codec: a.codec_name, profile: a.profile || '', rate: +a.sample_rate || 0, channels: +a.channels || 0,
      bitrate: +a.bit_rate || 0,
    } : null,
  }
}

const shortSide = v => Math.min(v.width, v.height)
const longSide = v => Math.max(v.width, v.height)

function videoOk(v) {
  return v.codec === 'h264' && /^(Constrained Baseline|Baseline|Main|High)$/.test(v.profile) &&
    v.pix === 'yuv420p' && v.level <= 41 && !v.interlaced &&
    shortSide(v) <= 1088 && longSide(v) <= 1920 &&
    (v.fps <= 30.5 || (v.fps <= 60.5 && shortSide(v) <= 720))
}
const audioOk = a => !a || (a.codec === 'aac' && (a.profile === 'LC' || !a.profile) && a.rate <= 48000 && a.channels <= 2)

/** أيعملُ الملفُّ على كلِّ جهاز؟ (الفهرسُ في أوّلِه يضمنُه yt-dlp و`+faststart` عندنا) */
const isUniversal = p => !!p && /mp4/.test(p.format) && (!p.video || videoOk(p.video)) && audioOk(p.audio)

const SHRINK = {
  light:  { crf: 25, side: 1080, audio: 128 },
  medium: { crf: 27, side: 720,  audio: 96 },
  strong: { crf: 30, side: 480,  audio: 64 },
}

/** مرشِّحُ الصورة: تصغيرٌ لا يُكبِّر، وأبعادٌ زوجيّةٌ، وسقفُ الإطارات. */
function filters(v, side, maxFps) {
  const list = []
  if (v.interlaced) list.push('yadif')
  if (shortSide(v) > side) list.push(v.width >= v.height ? `scale=-2:${side}` : `scale=${side}:-2`)
  else if (v.width % 2 || v.height % 2) list.push('scale=trunc(iw/2)*2:trunc(ih/2)*2')
  if (maxFps && v.fps > maxFps + 0.5) list.push(`fps=${maxFps}`)
  list.push('format=yuv420p')
  return list.join(',')
}

function h264Args(v, side, crf, preset) {
  const out = Math.min(shortSide(v), side)
  // 720 فما دونَه يحتملُ ستّينَ إطاراً في كلِّ جهازٍ يفكُّ المستوى 4.1، و1080 لا
  const maxFps = out <= 720 ? 60 : 30
  const level = out <= 720 && v.fps <= 30.5 ? '3.1' : '4.1'
  const rate = out <= 480 ? [4, 8] : out <= 720 ? [8, 16] : [16, 32]
  return ['-vf', filters(v, side, maxFps), '-c:v', 'libx264', '-preset', preset, '-crf', String(crf),
    '-profile:v', 'high', '-level:v', level, '-maxrate', rate[0] + 'M', '-bufsize', rate[1] + 'M']
}

const aacArgs = k => ['-c:a', 'aac', '-profile:a', 'aac_low', '-b:a', k + 'k', '-ac', '2', '-ar', '44100']

/** أصغرُ بعدٍ يبقى معه الفيديو مقبولاً في هذا المعدَّل؛ كثرةُ البكسلاتِ بمعدَّلٍ شحيحٍ مربّعات. */
function sideForBitrate(v, bps) {
  const fps = Math.min(v.fps || 25, 30)
  const aspect = longSide(v) / Math.max(1, shortSide(v))
  for (const side of [1080, 720, 480, 360, 240]) {
    if (side > shortSide(v) && side !== 240) continue
    if (bps / (side * side * aspect * fps) >= 0.045) return side
  }
  return 240
}

/**
 * خطّةُ إنهاءِ الملفّ: `null` إن لم يلزمه شيء، وإلّا `{ ext, passes, kind, encodes, guard }`.
 *
 * [want]: ‏`{ compat, container, shrink: { level, sizeMB, codec }, trim: { from, to }, audio }`.
 * و[guard] يعني أنّ الناتجَ يُرفَضُ إن لم يصغُر عن الأصل.
 */
function plan(file, info, want = {}, passlog = '') {
  if (!info) return null
  const srcExt = path.extname(file).slice(1).toLowerCase()
  const trim = want.trim && want.trim.to > (want.trim.from || 0) ? want.trim : null
  const seek = trim ? ['-ss', String(trim.from || 0), '-to', String(trim.to)] : []
  const duration = trim ? Math.min(trim.to, info.duration || trim.to) - (trim.from || 0) : info.duration
  const s = want.shrink && (SHRINK[want.shrink.level] || +want.shrink.sizeMB > 0) ? want.shrink : null
  const head = [...seek, '-i', file]
  const mp4Tail = ['-sn', '-dn', '-map_metadata', '0', '-movflags', '+faststart', '-f', 'mp4']

  // ── استخراجُ صوت، أو ملفٌّ صوتيٌّ أصلاً ────────────────────────────────────
  const isAudio = !info.video || AUDIO_ONLY.has(srcExt)
  if (want.audio || isAudio) {
    if (!info.audio) return want.audio ? { error: 'no-audio' } : null
    const fmt = want.audio || (s ? (srcExt === 'mp3' ? 'mp3' : 'm4a') : srcExt)
    if (!want.audio && !s && !trim) return null
    let k = 192
    if (s) {
      k = s.sizeMB > 0 ? Math.floor(s.sizeMB * 1048576 * 8 * 0.97 / duration / 1000) : SHRINK[s.level].audio
      if (k < 24) return { error: 'target-too-small' }
      k = Math.min(k, 320)
      if (!want.audio && info.bitrate && info.bitrate / 1000 <= k * 1.05) return { skip: 'already-small' }
    }
    // الترميزُ المطلوبُ هو ما في المصدر: نسخٌ في ثوانٍ بلا خسارة
    const same = { mp3: 'mp3', m4a: 'aac', ogg: 'vorbis', opus: 'opus', flac: 'flac' }[fmt] === info.audio.codec
    const copy = !s && (same || (trim && !want.audio))
    if (copy && !trim && fmt === srcExt && !info.video) return null
    const rate = (q, c) => (s ? ['-b:a', c + 'k'] : q)
    const codec = {
      mp3: ['-c:a', 'libmp3lame', ...rate(['-q:a', '0'], k)], m4a: ['-c:a', 'aac', ...rate(['-b:a', '192k'], k)],
      ogg: ['-c:a', 'libvorbis', ...rate(['-q:a', '6'], k)], opus: ['-c:a', 'libopus', ...rate(['-b:a', '160k'], Math.min(k, 256))],
      flac: ['-c:a', 'flac'], wav: ['-c:a', 'pcm_s16le'],
    }[fmt]
    return {
      ext: fmt, duration, kind: s ? 'shrinking' : copy ? 'finalizing' : 'converting', encodes: !copy, guard: !!s && !want.audio,
      passes: [[...head, '-map', '0:a:0', ...(copy || !codec ? ['-c', 'copy'] : codec), '-map_metadata', '0',
        ...(fmt === 'm4a' ? ['-movflags', '+faststart'] : [])]],
    }
  }

  const v = info.video
  const maps = ['-map', '0:V:0', '-map', '0:a:0?']

  // ── تقليص ─────────────────────────────────────────────────────────────────
  if (s) {
    const hevc = s.codec === 'hevc'
    if (s.sizeMB > 0) {
      const total = s.sizeMB * 1048576 * 8 * 0.965 / Math.max(duration, 1)
      const ak = info.audio ? Math.max(32, Math.min(128, Math.round(total * 0.12 / 1000))) : 0
      const vbps = Math.floor(total - ak * 1000)
      if (vbps < 40000) return { error: 'target-too-small' }
      if (!trim && info.size && info.size <= s.sizeMB * 1048576) return { skip: 'already-small' }
      const side = sideForBitrate(v, hevc ? vbps * 1.5 : vbps)
      const enc = [...(hevc
        ? ['-vf', filters(v, side, 30), '-c:v', 'libx265', '-preset', 'medium', '-tag:v', 'hvc1']
        : ['-vf', filters(v, side, 30), '-c:v', 'libx264', '-preset', 'medium', '-profile:v', 'high', '-level:v', side <= 720 ? '3.1' : '4.1']),
        '-b:v', String(vbps)]
      const passArgs = n => hevc
        ? ['-x265-params', `pass=${n}:stats='${passlog}':log-level=error`]
        : ['-pass', String(n), '-passlogfile', passlog]
      return {
        ext: 'mp4', duration, kind: 'shrinking', encodes: true, guard: !trim,
        passes: [
          [...head, '-map', '0:V:0', ...enc, ...passArgs(1), '-an', '-f', 'null'],
          [...head, ...maps, ...enc, ...passArgs(2), ...(info.audio ? aacArgs(ak) : []), ...mp4Tail],
        ],
      }
    }
    const lv = SHRINK[s.level]
    const enc = hevc
      ? ['-vf', filters(v, lv.side, 30), '-c:v', 'libx265', '-preset', 'medium', '-crf', String(lv.crf + 2),
         '-tag:v', 'hvc1', '-x265-params', 'log-level=error']
      : h264Args(v, lv.side, lv.crf, 'medium')
    const ak = info.audio && info.audio.bitrate ? Math.min(lv.audio, Math.ceil(info.audio.bitrate / 1000)) : lv.audio
    return {
      ext: 'mp4', duration, kind: 'shrinking', encodes: true, guard: !trim,
      passes: [[...head, ...maps, ...enc, ...(info.audio ? aacArgs(Math.max(32, ak)) : []), ...mp4Tail]],
    }
  }

  // ── توافق ─────────────────────────────────────────────────────────────────
  if (want.compat) {
    const vOk = videoOk(v), aOk = audioOk(info.audio)
    if (vOk && aOk && /mp4/.test(info.format) && srcExt === 'mp4' && !trim) return null
    return {
      ext: 'mp4', duration, kind: vOk ? 'finalizing' : 'converting', encodes: !vOk,
      passes: [[...head, ...maps,
        ...(vOk ? ['-c:v', 'copy', '-tag:v', 'avc1'] : h264Args(v, 1080, 20, 'veryfast')),
        ...(info.audio ? (aOk ? ['-c:a', 'copy'] : aacArgs(160)) : []),
        ...(trim ? ['-avoid_negative_ts', 'make_zero'] : []), ...mp4Tail]],
    }
  }

  // ── حاويةٌ أخرى ───────────────────────────────────────────────────────────
  const ext = want.container && want.container !== 'best' ? want.container : srcExt
  if (ext === srcExt && !trim) return null
  if (ext === 'webm') {
    const vOk = ['vp8', 'vp9', 'av1'].includes(v.codec)
    const aOk = !info.audio || ['opus', 'vorbis'].includes(info.audio.codec)
    return {
      ext, duration, kind: vOk && aOk ? 'finalizing' : 'converting', encodes: !vOk,
      passes: [[...head, ...maps,
        ...(vOk ? ['-c:v', 'copy'] : ['-c:v', 'libvpx-vp9', '-crf', '32', '-b:v', '0', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '4', '-pix_fmt', 'yuv420p']),
        ...(info.audio ? (aOk ? ['-c:a', 'copy'] : ['-c:a', 'libopus', '-b:a', '128k']) : []), '-f', 'webm']],
    }
  }
  return {
    ext, duration, kind: 'finalizing', encodes: false,
    passes: [[...head, ...(ext === 'mkv' ? ['-map', '0:V:0', '-map', '0:a?', '-map', '0:s?'] : maps), '-c', 'copy',
      ...(ext === 'mp4' ? ['-movflags', '+faststart'] : [])]],
  }
}

module.exports = { probe, plan, isUniversal, summarize, SHRINK, AUDIO_ONLY }
