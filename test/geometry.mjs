import assert from 'node:assert/strict'
import fs from 'node:fs'
import * as T from 'three'
import { decodePectorals, contour } from '../src/surface.js'

for (const sex of ['male', 'female']) {
  const tissues = decodePectorals(
    fs.readFileSync('public/models/chest-' + sex + '.bin'),
  )
  for (const [key, g] of tissues) {
    contour({ geometry: g }, key, sex === 'female')
    const p = g.attributes.position,
      triangles = g.index.array,
      tri = new T.Triangle(),
      q = new T.Vector3()
    const edges = new Map()
    assert.equal(p.count, g.attributes.shade.count)
    assert.ok(
      g.attributes.shade.array.every(
        (x) => Number.isFinite(x) && x >= 0 && x <= 1.00001,
      ),
    )
    const center = g.boundingBox.getCenter(q)
    assert.equal(Math.sign(center.x), key.endsWith('_r') ? -1 : 1)
    let volume = 0
    for (let i = 0; i < triangles.length; i += 3) {
      tri.setFromAttributeAndIndices(
        p,
        triangles[i],
        triangles[i + 1],
        triangles[i + 2],
      )
      assert.ok(tri.getArea() > 0)
      volume += tri.a.dot(q.crossVectors(tri.b, tri.c)) / 6
      for (let j = 0; j < 3; j++) {
        const a = triangles[i + j],
          b = triangles[i + ((j + 1) % 3)]
        assert.ok(a !== b && a < p.count && b < p.count)
        const edge = Math.min(a, b) * p.count + Math.max(a, b)
        const entry = edges.get(edge) || { count: 0, balance: 0 }
        entry.count++
        entry.balance += a < b ? 1 : -1
        edges.set(edge, entry)
      }
    }
    const open = [...edges.values()].filter(
      (e) => e.count !== 2 || e.balance !== 0,
    )
    assert.equal(
      open.length,
      0,
      sex + ' ' + key + ' boundary or non-manifold edges',
    )
    assert.ok(volume > 0 && Number.isFinite(volume))
    assert.ok(g.attributes.normal.array.every(Number.isFinite))
    console.log(
      sex,
      key,
      triangles.length / 3,
      'triangles. Closed, oriented, positive volume.',
    )
  }
}
