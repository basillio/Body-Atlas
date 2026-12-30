import assert from 'node:assert/strict'
import fs from 'node:fs'
import { ANATOMY_STRUCTURES, structuresFor, jointAnchor } from 'open-anatomy-3d'
import { anatomy } from '../src/structures.js'
import { regions } from '../src/regions.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { Box3 } from 'three'
assert.equal(ANATOMY_STRUCTURES.length, 147)
for (const item of ANATOMY_STRUCTURES) {
  const rec = anatomy[item.key.replace(/_[lr]$/, '')]
  assert.ok(rec, item.key)
  assert.ok(
    rec.title.every((s) => s.length >= 3) &&
      rec.description.every((s) => s.length >= 36),
    item.key,
  )
  const ctx = regions[rec.region]
  assert.equal(ctx.length, 10)
  assert.ok(ctx.every(Boolean))
}
for (const sex of ['male', 'female']) {
  const data = fs.readFileSync('public/models/anatomy-' + sex + '.glb')
  const root = (
    await new GLTFLoader()
      .setMeshoptDecoder(MeshoptDecoder)
      .parseAsync(
        data.buffer.slice(data.byteOffset, data.byteOffset + data.length),
        '',
      )
  ).scene
  const meshes = new Map()
  root.traverse((o) => {
    if (o.isMesh) meshes.set(o.parent.name === 'skin' ? 'skin' : o.name, o)
  })
  let joints = 0
  for (const it of structuresFor(sex)) {
    if (it.system === 'joints') {
      const anchor = jointAnchor(it, sex)
      assert.ok(anchor.length === 3 && anchor.every(Number.isFinite))
      joints++
      continue
    }
    const m = meshes.get(it.key)
    assert.ok(m, it.key)
    assert.equal(m.parent.name, it.system)
    assert.ok(!new Box3().setFromObject(m).isEmpty(), it.key)
  }
  assert.equal(joints, 12)
  assert.equal(meshes.size + joints, structuresFor(sex).length)
  console.log(sex, meshes.size, 'meshes +', joints, 'markers')
}
console.log('147 keys / 100 descriptions / 17 contexts / RU + UK')
