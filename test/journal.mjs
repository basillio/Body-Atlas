import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  channel: process.env.CHROME_PATH ? undefined : 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
const url = process.env.URL || 'http://localhost:3000'
const file = url.startsWith('file:')
const prefix = file ? 'html' : 'web'
try {
  const p = await browser.newPage({
    viewport: { width: 1400, height: 900 },
    reducedMotion: 'reduce',
  })
  const errors = []
  p.setDefaultTimeout(20000)
  p.on('pageerror', (e) => {
    errors.push(e.message)
    console.log(e.message)
  })
  const click = (selector) => p.locator(selector).first().click()
  const wait = (selector) => p.waitForSelector(selector)
  const loaded = () =>
    p.waitForSelector('#loading[hidden]', { state: 'attached' })
  const shot = async (tag, selector) => {
    if (process.env.SHOTS) {
      await p.waitForTimeout(220)
      await (selector ? p.locator(selector) : p).screenshot({
        path: process.env.SHOTS + '/' + prefix + '-j-' + tag + '.png',
      })
    }
  }
  await p.goto(url)
  await loaded()
  await shot('home')
  await click('[data-mode="2d"]')
  await click('[data-mark=knee_l]')
  await click('#details [data-journal=add]')
  assert.match(await p.innerText('#jLocation'), /Коленный сустав · слева/)
  await p.fill('#jDay', '2025-10-04')
  await p.fill('#jTime', '09:15')
  await p.selectOption('#jKind', 'ache')
  await click('[data-score="4"]')
  const text = 'После прогулки\nПрошло через 20 минут.'
  await p.fill('#jNote', text)
  await shot('form', '#journal')
  await click('#journal [type=submit]')
  await wait('.jNotice')
  assert.equal(await p.innerText('.jNoteText'), text)
  assert.equal(await p.innerText('.jBadge'), '4 / 10')
  await shot('list', '#journal')
  console.log(prefix, 'saved')
  await p.reload()
  await loaded()
  await click('[data-lang="1"]')
  await click('[data-journal="list"]')
  await wait('.jRecord')
  assert.match(
    await p.innerText('.jRecord strong'),
    /Колінний суглоб · ліворуч/,
  )
  await click('[data-j=map]')
  assert.match(await p.innerText('#title'), /Колінний суглоб · ліворуч/)
  await p.setViewportSize({ width: 390, height: 844 })
  await click('#details [data-journal=add]')
  await p.selectOption('#jKey', 'spine_lumbar')
  await p.selectOption('#jSide', 'r')
  await shot('small')
  await click('#journal [type=submit]')
  await wait('.jNotice')
  assert.equal(await p.locator('.jRecord').count(), 2)
  await shot('small-list')
  await click('[data-j=here]')
  await p.waitForFunction(
    () => document.querySelectorAll('.jRecord').length === 1,
  )
  assert.equal(await p.innerText('.jNoteText'), text)
  await click('[data-j=edit]')
  await click('[data-score="0"]')
  await p.fill('#jNote', '<b>Тест</b> & 1')
  await click('#journal [type=submit]')
  await wait('.jNotice')
  assert.equal(await p.innerText('.jNoteText'), '<b>Тест</b> & 1')
  assert.equal(await p.innerText('.jBadge'), '0 / 10')
  await p.fill('#jFilterDay', '2025-10-04')
  await p.waitForFunction(
    () => document.querySelectorAll('.jRecord').length === 1,
  )
  await click('[data-j=remove]')
  await click('[data-j=confirm]')
  await wait('.jNotice')
  assert.equal(await p.locator('.jRecord').count(), 0)
  await click('[data-j=reset]')
  await wait('.jRecord')
  assert.match(await p.innerText('.jRecord strong'), /праворуч/)
  for (const width of [320, 390, 430, 760, 1024, 1144, 1300]) {
    await p.setViewportSize({ width, height: 785 })
    assert.ok(
      await p.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          document.getElementById('journal').scrollWidth <=
            document.getElementById('journal').clientWidth,
      ),
      'overflow at ' + width,
    )
  }
  await click('[data-j=close]')
  console.log(prefix, 'read, edit, map, filter, delete & mobile')
  if (!file) {
    await click('#profileButton')
    await click('[data-op=register]')
    await p.fill('[name=login]', 'atlas' + Date.now())
    await p.fill('[name=password]', randomUUID())
    await click('#localForm .primary')
    await click('[data-op=journal]')
    await wait('.jEmpty')
    await click('[data-j=new]')
    await p.fill('#jNote', 'Запись профиля')
    await click('#journal [type=submit]')
    await wait('.jNotice')
    assert.equal(await p.innerText('.jNoteText'), 'Запись профиля')
    await click('[data-j=close]')
    await click('#profileButton')
    await click('[data-op=logout]')
    await wait('#profileButton:not(.signed)')
    await click('[data-journal=list]')
    await wait('.jRecord')
    assert.equal(await p.locator('.jNoteText').count(), 0)
    await click('[data-j=close]')
    console.log('local profile and local browser journals are separate')
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
