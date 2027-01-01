import assert from 'node:assert/strict'
import { movement } from '../src/movement.js'
import { regions } from '../src/regions.js'
for (const lang of [0, 1])
  for (const tab of [6, 7]) {
    const texts = regions.map((r, region) =>
      movement({ region }, lang, tab, r[lang]),
    )
    assert.equal(texts.length, 17)
    for (const html of texts) {
      assert(!html.includes('undefined'))
      assert.equal(html.match(/class="motionCard"/g).length, 4)
      assert.equal(html.match(/href="https:/g).length, 2)
    }
    assert.equal(
      new Set(texts.map((t) => t.match(/<p>(.*?)<\/p>/)[1])).size,
      17,
    )
  }
console.log('17 regions × 2 languages × 2 topics OK')
