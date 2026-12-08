import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import fs from 'fs'

// Plugin: serve fonts/ dir in dev + copy to dist/fonts/ on build
const fontsPlugin = () => ({
  name: 'fonts',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      if (!req.url?.startsWith('/fonts/')) return next()
      const base = path.join(__dirname, 'fonts')
      let fontPath
      try { fontPath = path.resolve(base, decodeURIComponent(req.url.slice('/fonts/'.length).split('?')[0])) }
      catch { return next() }
      // خادمُ التطويرِ لا يخدمُ إلّا ما في fonts/ — `..%2F` كانَ يخرجُ منه
      if (!fontPath.startsWith(base + path.sep) || !fs.existsSync(fontPath)) return next()
      const ext = path.extname(fontPath).toLowerCase()
      res.setHeader('Content-Type', ext === '.otf' ? 'font/otf' : 'font/ttf')
      res.end(fs.readFileSync(fontPath))
    })
  },
  closeBundle() {
    const src  = path.join(__dirname, 'fonts')
    const dest = path.join(__dirname, 'dist', 'fonts')
    if (!fs.existsSync(dest)) fs.mkdirSync(dest, { recursive: true })
    for (const f of fs.readdirSync(src)) {
      fs.copyFileSync(path.join(src, f), path.join(dest, f))
    }
  },
})

/**
 * سياسةُ أمنِ المحتوى للحزمةِ المبنيّةِ وحدَها.
 *
 * الواجهةُ لا تجلبُ من الشبكةِ شيئاً — كلُّ ما تحتاجُه يمرُّ بـIPC — فلا يُسمَحُ لها
 * إلّا بملفّاتِها وبـ`media:` للمشغّلِ وبصورِ `data:` للمصغّرات. فإن وصلَ إليها نصٌّ
 * غريب — عنوانُ مقطعٍ أو اسمُ ملفٍّ حُقِنَ في موضعٍ ما — لم يجد ما يُحمِّلُه.
 * ولا تُطبَّقُ في خادمِ التطوير: إضافةُ React تحقنُ فيه نصّاً مضمَّناً للتحديثِ الحيّ.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: media:",
  "media-src 'self' media:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ')

const cspPlugin = () => ({
  name: 'csp',
  apply: 'build',
  transformIndexHtml: html => html.replace(
    '<meta charset="UTF-8" />',
    `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`,
  ),
})

export default defineConfig({
  plugins: [react(), fontsPlugin(), cspPlugin()],
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
})