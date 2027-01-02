import assert from 'node:assert/strict'
import { structuresFor } from 'open-anatomy-3d'
import { faceItems } from '../src/facial.js'
import { lines, route, linked, lab } from '../src/lab.js'
import { muscles, base } from '../src/muscleAtlas.js'
import { pack, unpack } from '../src/moveLog.js'
for (const sex of ['male', 'female']) {
  const groups = structuresFor(sex).filter((r) => r.system === 'muscles')
  const keys = new Set(groups.map((r) => r.key))
  for (const k of keys) assert(linked(k).length, k)
  for (const l of [0, 1]) {
    let count = 0
    for (const k of new Set(
      [...keys, ...faceItems.map((r) => r.key)].map(base),
    )) {
      const details = muscles(k, l)
      assert(details.length, k)
      for (const a of details) {
        assert.equal(a.length, 8, k)
        assert(a.every(Boolean))
        count++
      }
    }
    assert.equal(count, 40)
    for (const [line, path] of lines.entries())
      for (const side of ['', 'l', 'r']) {
        const ids = route(line, side)
        for (const id of ids) assert(keys.has(id), id)
        const html = lab(
          { key: [...ids][0] },
          l,
          (...v) => v[l],
          { study: 'chain', line, side },
          (k) => k,
        )
        assert(!html.includes('undefined'))
        assert(html.includes(path[4 + l]))
      }
  }
  console.log(
    sex,
    keys.size,
    'selectable muscle structures, 40 entries, 9 routes RU/UK',
  )
}
assert(route(5, 'r').has('gluteal_l'))
for (let task = 1; task <= 10; task++)
  for (let left = 0; left < 5; left++)
    for (let right = 0; right < 5; right++) {
      const text = 'А\nБ'
      assert.deepEqual(unpack(pack(text, task, left, right)), {
        text,
        task,
        left,
        right,
      })
    }
