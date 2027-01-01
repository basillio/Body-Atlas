// Produce a local file that can be opened with file:// without HTTP or a CDN.
import { readFileSync, writeFileSync } from 'node:fs'
const read = (path) => readFileSync('dist' + path, 'utf8')
const b64 = (path) => readFileSync('dist' + path).toString('base64')
const output = process.argv[2] || 'Body-Atlas.html'
let html = read('/index.html')
let js = read(html.match(/src="(\/assets\/[^"]+\.js)"/)[1])
let css = read(html.match(/href="(\/assets\/[^"]+\.css)"/)[1])
css = css.replace(
  /url\(["']?(\/[^)"']+)["']?\)/g,
  (_, path) =>
    'url(data:' +
    (path.endsWith('woff2') ? 'font/woff2' : 'image/png') +
    ';base64,' +
    b64(path) +
    ')',
)
html = html
  .replace(/<script type="module"[^>]*><\/script>/, '')
  .replaceAll('/mark.svg', 'data:image/svg+xml;base64,' + b64('/mark.svg'))
  .replace(/<link rel="stylesheet"[^>]*>/, () => '<style>' + css + '</style>')
const models =
  '<script type="application/octet-stream" id="athlete-hands">data:image/png;base64,' +
  b64('/athlete-hands.png') +
  '</script>' +
  '<script type="application/octet-stream" id="athlete-faces">data:image/png;base64,' +
  b64('/athlete-faces.png') +
  '</script>' +
  '<script type="application/octet-stream" id="athlete-profile">data:image/png;base64,' +
  b64('/athlete-profile.png') +
  '</script>' +
  ['male', 'female']
    .map(
      (sex) =>
        '<script type="application/octet-stream" id="glb-' +
        sex +
        '">' +
        b64('/models/anatomy-' + sex + '.glb') +
        '</script><script type="application/octet-stream" id="light-' +
        sex +
        '">' +
        b64('/models/light-' + sex + '.bin') +
        '</script><script type="application/octet-stream" id="chest-' +
        sex +
        '">' +
        b64('/models/chest-' + sex + '.bin') +
        '</script>',
    )
    .join('')
const notices = read('/credits.txt')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
html = html.replace(
  '</body>',
  () =>
    '<pre hidden>' +
    notices +
    '</pre>' +
    models +
    '<script type="module">' +
    js.replaceAll('</script', '<\\/script') +
    '</script></body>',
)
writeFileSync(output, html)
