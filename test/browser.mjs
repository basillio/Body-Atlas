import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  channel: process.env.CHROME_PATH ? undefined : 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(msg.text())
})
page.on('requestfailed', (req) => errors.push(req.url()))
page.setDefaultTimeout(22000)
const click = (selector) => page.locator(selector).first().click()
const title = () => page.locator('#title').innerText()
const shot = async (tag) => {
  await page.waitForTimeout(400)
  if (process.env.SHOTS)
    await page.screenshot({ path: process.env.SHOTS + '/' + tag + '.png' })
}

const pick = async (key, q = key) => {
  await page.locator('#search').fill(q)
  await click('[data-pick="' + key + '"]')
  assert.ok((await page.locator('article p').first().innerText()).length > 35)
}
async function at(x, y) {
  // Let the browser apply the newly selected view before measuring its canvas.
  await page.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => done())),
      ),
  )
  const b = await page.locator('canvas').boundingBox()
  await page.mouse.click(b.x + b.width * x, b.y + b.height * y)
}
try {
  await page.goto(process.env.URL || 'http://localhost:3000')
  await page.waitForSelector('#loading[hidden]', { state: 'attached' })
  await shot('desktop')
  await click('[data-act="idle"]')
  await at(0.5, 0.4)
  assert.match(await title(), /живота/)
  await click('[data-tab="5"]')
  assert.equal(await page.locator('.care').count(), 1)
  await click('[data-mode="2d"]')
  assert.equal(await page.locator('[data-mark]').count(), 27)
  await click('[data-mode="3d"]')
  await click('button[data-study="layers"]')
  assert.match(await title(), /шеи/)
  await click('[data-view="0"]')
  await at(0.5, 0.43)
  console.log('click', await title())
  assert.doesNotMatch(await title(), /шеи/)
  const before = await title()
  const b = await page.locator('canvas').boundingBox()
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
  await page.mouse.down()
  await page.mouse.move(b.x + b.width / 2 + 70, b.y + b.height / 2, {
    steps: 5,
  })
  await page.mouse.up()
  assert.equal(await title(), before)
  await click('[data-solo="organs"]')
  await pick('heart', 'сердце')
  await shot('heart')
  await click('[data-act="only"]')
  await shot('only')
  await click('[data-act="only"]')
  await click('[data-sex="female"]')
  await page.waitForSelector('#loading[hidden]', { state: 'attached' })
  assert.match(await page.locator('#count').innerText(), /153/)
  await click('[data-preset]')
  await shot('female')
  await click('[data-solo="joints"]')
  await click('[data-view="0"]')
  await shot('joints')

  const anchor = (await import('open-anatomy-3d')).ANATOMY_BY_KEY.elbow_r
    .anchorFemale
  await at(
    0.5 - (anchor[0] * b.height) / (1.62 * 1.11 * b.width),
    0.5 - (anchor[1] - 0.81) / (1.62 * 1.11),
  )
  assert.match(await title(), /Локтевой сустав · слева/)
  await at(
    0.5 + (anchor[0] * b.height) / (1.62 * 1.11 * b.width),
    0.5 - (anchor[1] - 0.81) / (1.62 * 1.11),
  )
  console.log('female elbow', await title())
  assert.match(await title(), /Локтевой сустав · справа/)
  await click('[data-lang="1"]')
  assert.match(await title(), /Ліктьовий суглоб · праворуч/)
  for (let i = 1; i <= 4; i++) {
    await click('[data-tab="' + i + '"]')
    assert.ok((await page.locator('article p').innerText()).length > 20)
  }
  await click('[data-tab="0"]')
  await pick('uterus', 'матка')
  await click('[data-act="star"]')
  await click('[data-filter="saved"]')
  assert.equal(await page.locator('[data-pick="uterus"]').count(), 1)
  await click('[data-mode="2d"]')
  assert.equal(await page.locator('#map').getAttribute('data-sex'), 'female')
  await click('[data-mark="knee_l"]')
  assert.match(await title(), /Колінний суглоб · ліворуч/)
  await click('[data-view="180"]')
  await click('[data-mark="spine_lumbar"]')
  assert.match(await title(), /Поперек/)
  await shot('scheme')
  await click('[data-mode="3d"]')
  await click('[data-preset]')
  await page.setViewportSize({ width: 390, height: 844 })
  await shot('mobile')
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    390,
  )
  await click('[data-library]')
  await click('[data-close]')
  for (const key of [
    'muscles',
    'organs',
    'skeleton',
    'vessels',
    'nerves',
    'joints',
    'skin',
  ]) {
    await click('[data-solo="' + key + '"]')
    assert.equal(
      await page
        .locator('[data-toggle="' + key + '"][aria-checked=true]')
        .count(),
      1,
    )
  }
  await click('[data-solo="organs"]')
  await click('[data-sex="male"]')
  await page.waitForSelector('#loading[hidden]', { state: 'attached' })
  console.log(errors)
  assert.deepEqual(errors, [])
  console.log('Browser checks passed')
} finally {
  await browser.close()
}
