import { chromium } from 'playwright-core'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/tmp/chromium',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
  })
  const errors = []
  p.on('pageerror', (e) => {
    console.log(e)
    errors.push(e.message)
  })
  p.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text().slice(0, 260))
  })
  p.setDefaultTimeout(65000)
  await p.route('**/*', async (route) => {
    const u = new URL(route.request().url())
    if (u.hostname !== 'appassets.androidplatform.net') {
      errors.push(u.href.slice(0, 80))
      return route.abort()
    }
    return route.fulfill({
      path: resolve(process.env.DIR || 'dist', '.' + u.pathname),
    })
  })
  await p.goto('https://appassets.androidplatform.net/index.html')
  await p.waitForSelector('#loading[hidden]', { state: 'attached' })
  const tap = (sel) => p.locator(sel).first().tap()
  const shot = async (n) => {
    await p.waitForTimeout(380)
    await p.screenshot({ path: '/tmp/atlas' + n + '.png' })
  }
  await tap('button[data-study=chain]')
  await shot('route')
  await p.selectOption('#chainSelect', '1')
  await tap('[data-flank=l]')
  await tap('[data-routeonly]')
  await shot('only')
  await p.setViewportSize({ width: 1366, height: 830 })
  await shot('desk')
  assert.match(await p.innerText('.trail'), /голени/)
  const click = (s) =>
    p
      .locator(s)
      .first()
      .evaluate((e) => e.click())
  await click('[data-node=quadriceps_l]')
  assert.match(await p.innerText('#title'), /бедра/)
  await click('[data-demo="1"]')
  await click('[data-play]')
  await shot('motion')
  await click('[data-pace]')
  await click('[data-rewind]')
  await click('#details [data-journal=add]')
  await click('#journal .moveTrack summary')
  await p.selectOption('#moveTask', '8')
  await p.selectOption('#moveL', '2')
  await p.selectOption('#moveR', '1')
  await click('[data-score="4"]')
  await p.fill('#jNote', 'Проба')
  await click('#journal [type=submit]')
  await p.waitForSelector('.jRecord')
  await click('.moveTrack summary')
  assert.match(await p.innerText('.compareRow'), /Немного труднее/)
  assert.equal(await p.innerText('.jNoteText'), 'Проба')
  assert.deepEqual(errors, [])
  console.log('3D and diary OK')
} finally {
  await browser.close()
}
