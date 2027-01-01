import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  channel: process.env.CHROME_PATH ? undefined : 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
const p = await browser.newPage({
  viewport: { width: 2170, height: 1120 },
  reducedMotion: 'reduce',
})
const errors = []
p.on('pageerror', (e) => errors.push(e.message))
p.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text().slice(0, 300))
})
const click = (sel) => p.locator(sel).first().click()
const shot = async (name) => {
  await p.waitForTimeout(350)
  if (process.env.SHOTS)
    await p.screenshot({ path: process.env.SHOTS + '/' + name + '.png' })
}
async function check(name) {
  await p.waitForSelector('button[data-annotation]')
  await shot(name)
  const result = await p.locator('#callouts').evaluate((el) => {
    const b = el.getBoundingClientRect(),
      tags = Array.from(el.querySelectorAll('button'))
    const r = tags.map((t) => t.getBoundingClientRect())
    const widths = Array.from(el.querySelectorAll('path')).map(
      (t) => t.getBBox().width,
    )
    return {
      labels: tags.length,
      longest: Math.round(Math.max(...widths)),
      height: b.height,
      width: b.width,
      overflow: r.some(
        (a) =>
          a.x < b.x - 1 ||
          a.right > b.right + 1 ||
          a.y < b.y - 1 ||
          a.bottom > b.bottom + 1,
      ),
      overlap: r.some((a, i) =>
        r
          .slice(i + 1)
          .some(
            (k) =>
              Math.min(a.right, k.right) - Math.max(a.x, k.x) > 1 &&
              Math.min(a.bottom, k.bottom) - Math.max(a.y, k.y) > 1,
          ),
      ),
    }
  })
  console.log(name, result)
  assert.ok(result.labels >= 6)
  assert.ok(result.longest < result.height * 0.4 + 40)
  assert.ok(!result.overlap && !result.overflow)
}
try {
  await p.goto(process.env.URL || 'http://localhost:3000')
  await p.waitForSelector('#loading[hidden]', {
    state: 'attached',
    timeout: 45000,
  })
  await click('button[data-study="plate"]')
  await click('[data-act="wide"]')
  await check('wide-front')
  await click('[data-annotation="chest_muscles_r"]')
  assert.match(await p.locator('#title').textContent(), /Грудн/)
  await click('[data-view="90"]')
  await check('wide-side')
  await click('[data-view="180"]')
  await check('wide-back')
  await click('[data-view="0"]')
  await click('[data-act="wide"]')
  await p.setViewportSize({ width: 1440, height: 900 })
  await check('medium-front')
  await click('[data-sex="female"]')
  await p.waitForSelector('#loading[hidden]', { state: 'attached' })
  await click('button[data-study="plate"]')
  await click('[data-lang="1"]')
  await check('ua-front')
  await p.setViewportSize({ width: 390, height: 844 })
  await check('mobile-front')
  await click('[data-view="180"]')
  await check('mobile-back')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
