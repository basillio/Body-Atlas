// Check the actual skinned geometry without opening a WebGL context.
import assert from 'node:assert/strict'
import { Texture, Raycaster, Vector3 } from 'three'
import { createAthlete } from '../src/athlete.js'
import sculpt from '../src/sculpt.json' with { type: 'json' }

for (const sex of ['male', 'female']) {
  const f = sex === 'female',
    height = f ? 1.62 : 1.719,
    bottom = f ? 1447 : 1427,
    unit = height / (bottom - 32)
  const model = createAthlete(
    sex,
    height,
    Array.from({ length: 4 }, () => new Texture()),
  )
  const { mesh } = model,
    g = mesh.geometry,
    attr = g.attributes
  const count = attr.position.count
  for (const [k, a] of Object.entries(attr)) {
    assert.equal(a.count, count, k)
    assert(a.array.every(Number.isFinite), k)
  }
  const index = g.index.array
  const hands = [[], []],
    neck = [],
    seams = new Map(),
    neighbors = new Map()
  const region = (i) => attr.detail.getX(i)
  const point = (i) => new Vector3().fromBufferAttribute(attr.position, i)
  for (let i = 0; i < count; i++) {
    assert(
      Math.abs(attr.skinWeight.getX(i) + attr.skinWeight.getY(i) - 1) < 1e-6,
    )
    if (region(i) === 1) hands[Number(attr.position.getX(i) > 0)].push(i)
    if (region(i) === -1) neck.push(i)
  }
  const headStart = neck[0],
    headEnd = headStart + atob(sculpt.head.xyz).length / 6
  const surface = (i) => region(i) === 1 || (i >= headStart && i < headEnd)
  let maxSeam = 0,
    transitions = 0
  for (let i = 0; i < index.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = index[i + j],
        b = index[i + ((j + 1) % 3)]
      if (!surface(a) && !surface(b)) continue
      const key = Math.min(a, b) * count + Math.max(a, b)
      const [n, w] = seams.get(key) || [0, 0]
      seams.set(key, [n + 1, w + (a < b ? 1 : -1)])
      if (!surface(a) || !surface(b)) {
        maxSeam = Math.max(maxSeam, point(a).distanceTo(point(b)))
        transitions++
      }
      if (region(a) === 1 && region(b) === 1) {
        if (!neighbors.has(a)) neighbors.set(a, [])
        neighbors.get(a).push(b)
      }
    }
  }
  for (const [n, w] of seams.values()) {
    assert.equal(n, 2, 'Open edge or duplicate face')
    assert.equal(w, 0, 'Inconsistent winding')
  }
  assert(
    transitions > 0 && maxSeam < 0.023,
    'Unexpected span at a neck or wrist seam: ' + maxSeam,
  )
  const mm = (i) => bottom - attr.position.getY(i) / unit
  const tips = []
  for (const [side, hand] of hands.entries()) {
    assert.equal(hand.length, atob(sculpt.hand.xyz).length / 6)
    // The section below the finger webs must split into five components.
    const cut = (f ? 703 : 693) + (f ? 0.787 : 0.879) * 126
    const rest = new Set(hand.filter((i) => mm(i) > cut))
    let n = 0
    while (rest.size) {
      const [seed] = rest
      rest.delete(seed)
      const stack = [seed],
        component = []
      while (stack.length) {
        const i = stack.pop()
        component.push(i)
        for (const j of neighbors.get(i)) if (rest.delete(j)) stack.push(j)
      }
      assert(component.length > 30, 'Sliver in finger section')
      const tip = component.reduce((a, b) => (mm(a) > mm(b) ? a : b))
      const isThumb = attr.detail.getZ(tip) > 0.5
      for (const i of component)
        assert.equal(
          attr.detail.getZ(i) > 0.5,
          isThumb,
          'Thumb UV leaked to another finger',
        )
      tips.push(tip)
      assert.equal(model.pick({ face: { a: tip } }), side ? 'hand_l' : 'hand_r')
      n++
    }
    assert.equal(n, 5)
  }
  assert.equal(tips.filter((i) => attr.detail.getZ(i) > 0.5).length, 2)
  const cast = (x, y, z, dx, dy, dz) => {
    const r = new Raycaster(new Vector3(x, y, z), new Vector3(dx, dy, dz))
    const [hit] = r.intersectObject(mesh, false)
    assert(hit, 'No visible surface')
    const key = model.pick(hit)
    model.mark(hit, key)
    assert(
      mesh.material.uniforms.targetPoint.value.distanceTo(point(hit.face.a)) <
        0.025,
    )
    model.syncMark(null)
    return key
  }
  model.animate(0, 0)
  for (const s of [-1, 1]) {
    assert.equal(
      cast(
        s,
        (bottom - (f ? 777 : 774)) * unit,
        (f ? 21 : 29) * unit,
        -s,
        0,
        0,
      ),
      s === 1 ? 'hand_l' : 'hand_r',
    )
    assert.equal(
      cast(s, (bottom - (f ? 150 : 126)) * unit, 0.025, -s, 0, 0),
      'skull',
    )
  }
  assert.equal(cast(0, (bottom - (f ? 151 : 126)) * unit, 1, 0, 0, -1), 'skull')
  assert.equal(
    cast(0, (bottom - (f ? 223 : 207)) * unit, 1, 0, 0, -1),
    'mandible',
  )
  let motion = 0
  for (const time of [1.5, 4, 7, 10, 12, 16]) {
    model.animate(time, 1)
    for (const i of tips) {
      const v = mesh.getVertexPosition(i, new Vector3())
      assert(v.toArray().every(Number.isFinite))
      assert(Math.sign(v.x) === Math.sign(point(i).x))
      motion = Math.max(motion, v.distanceTo(point(i)))
    }
  }
  assert(motion > 0.001)
  console.log(
    sex,
    count,
    'vertices, 10 fingers, connected wrists and neck, clicks and motion OK. Longest seam edge',
    Math.round(maxSeam * 1000),
    'mm',
  )
  for (const [id, d] of [
    ['hand_r', -1],
    ['hand_l', 1],
  ]) {
    const box = model.focusBounds(id)
    assert.equal(Math.sign(box.getCenter(new Vector3()).x), d)
    assert(box.getSize(new Vector3()).y > 0.145)
    for (const i of tips.filter((i) => Math.sign(point(i).x) === d))
      assert(box.containsPoint(mesh.getVertexPosition(i, new Vector3())))
  }
  assert(model.focusBounds('skull').equals(model.focusBounds('mandible')))
  assert.equal(model.focusBounds('pelvis'), null)
  for (let i = 0; i < 6; i++) {
    const pose = (t) => {
      model.animate(0, 0, i, t)
      return mesh.skeleton.bones.flatMap((b) => b.matrixWorld.toArray())
    }
    const rest = pose(0),
      moved = pose(2)
    assert(moved.every(Number.isFinite))
    assert.notDeepEqual(moved, rest)
    assert.deepEqual(pose(0), rest)
  }
  model.release()
  g.dispose()
  mesh.material.dispose()
}
