// Consolidate overlapping pectoral bundles only in the illustrated group.
// The original GLB contains several closed but intersecting thin surfaces.
// Reconstruct a single outer envelope in a small, local, padded density grid.
import { Box3, Vector3, BufferGeometry, Float32BufferAttribute } from 'three'
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js'

function soften(a, tmp, n) {
  // Separable convolution. Leave two padding cells empty against every face.
  for (const stride of [1, n, n * n]) {
    for (let z = 2; z < n - 2; z++)
      for (let y = 2; y < n - 2; y++) {
        const end = (z * n + y + 1) * n - 2
        for (let i = end - n + 4; i < end; i++)
          tmp[i] =
            (a[i - 2 * stride] +
              a[i + 2 * stride] +
              4 * (a[i - stride] + a[i + stride]) +
              6 * a[i]) /
            16
      }
    a.set(tmp)
  }
}
export function pectoral(mesh) {
  const g = mesh.geometry,
    pos = g.attributes.position,
    light = g.attributes.shade
  const n = 76,
    plane = n * n,
    half = n / 2
  const box = new Box3().setFromBufferAttribute(pos),
    center = box.getCenter(new Vector3())
  const step = Math.max(...box.getSize(new Vector3())) / (n - 14)
  const coords = Array.from({ length: pos.count }, (_, i) =>
    new Vector3()
      .fromBufferAttribute(pos, i)
      .sub(center)
      .divideScalar(step)
      .addScalar(half),
  )
  const iso = new MarchingCubes(n, mesh.material, false, false, 46000)
  const field = iso.field,
    scratch = new Float32Array(field.length)
  const crossings = new Int16Array(field.length)
  const weight = new Float32Array(field.length),
    lum = new Float32Array(field.length)
  const ix = g.index.array
  const a = new Vector3(),
    b = new Vector3()
  const record = (x, y, z, l) => {
    const id = Math.round(x) + Math.round(y) * n + Math.round(z) * plane
    field[id] = 1
    weight[id]++
    lum[id] += l
  }
  for (let i = 0; i < ix.length; i += 3) {
    const ia = ix[i],
      ib = ix[i + 1],
      ic = ix[i + 2]
    const p = coords[ia],
      q = coords[ib],
      r = coords[ic]
    a.subVectors(q, p)
    b.subVectors(r, p)
    const count = Math.max(
      1,
      Math.ceil(Math.max(a.length(), b.length(), q.distanceTo(r)) * 1.45),
    )
    // Preserve narrow edges and transfer the baked ambient light to the shell.
    const l = light?.getX(ia) ?? 1,
      dl = (light?.getX(ib) ?? 1) - l,
      el = (light?.getX(ic) ?? 1) - l
    for (let j = 0; j <= count; j++)
      for (let k = 0; k <= count - j; k++) {
        const u = j / count,
          v = k / count
        record(
          p.x + u * a.x + v * b.x,
          p.y + u * a.y + v * b.y,
          p.z + u * a.z + v * b.z,
          l + u * dl + v * el,
        )
      }
    const det = a.x * b.y - a.y * b.x
    if (Math.abs(det) < 1e-8) continue
    const xmax = Math.floor(Math.max(p.x, q.x, r.x)),
      ymax = Math.floor(Math.max(p.y, q.y, r.y))
    for (let y = Math.ceil(Math.min(p.y, q.y, r.y)); y <= ymax; y++)
      for (let x = Math.ceil(Math.min(p.x, q.x, r.x)); x <= xmax; x++) {
        const u = ((x - p.x) * b.y - (y - p.y) * b.x) / det,
          v = ((y - p.y) * a.x - (x - p.x) * a.y) / det
        if (u < 0 || v < 0 || u + v > 1) continue
        crossings[x + y * n + Math.round(p.z + u * a.z + v * b.z) * plane] +=
          Math.sign(det)
      }
  }
  for (let i = 0; i < plane; i++) {
    let sum = 0
    for (let j = i; j < field.length; j += plane) sum += crossings[j]
    if (sum) continue
    for (let j = i; j < field.length; j += plane) {
      sum += crossings[j]
      if (sum) field[j] = 1
    }
  }
  for (let i = 0; i < weight.length; i++)
    if (weight[i]) {
      lum[i] /= weight[i]
      weight[i] = 1
    }
  soften(field, scratch, n)
  soften(field, scratch, n)
  soften(lum, scratch, n)
  soften(weight, scratch, n)
  // Near the clavicle, the two thin sheets can have small interstices.
  // Blend them while retaining the thinner, tapered lower attachment.
  for (let i = 0; i < field.length; i++) {
    const y = Math.floor(i / n) % n
    field[i] *= 1 + 0.88 * Math.max(0, Math.min(1, (y - 24) / 14))
  }
  iso.isolation = 0.43
  iso.update()
  if (!iso.count || iso.count > iso.positionArray.length / 3) {
    iso.geometry.dispose()
    throw Error('Pectoral mesh reconstruction failed')
  }
  const verts = [],
    shade = [],
    indices = [],
    lookup = new Map()
  for (let i = 0; i < iso.count; i++) {
    const x = iso.positionArray[i * 3] * half,
      y = iso.positionArray[i * 3 + 1] * half,
      z = iso.positionArray[i * 3 + 2] * half
    const id = x + ',' + y + ',' + z
    const kx = Math.round(x + half),
      ky = Math.round(y + half),
      kz = Math.round(z + half)
    const ix = kx + ky * n + kz * plane
    if (!lookup.has(id)) {
      lookup.set(id, shade.length)
      verts.push(center.x + x * step, center.y + y * step, center.z + z * step)
      shade.push(weight[ix] > 1e-6 ? lum[ix] / weight[ix] : 0.7)
    }
    indices.push(lookup.get(id))
  }
  iso.geometry.dispose()
  // Discard zero-area triangles at exact grid intersections and gently
  // relax the surface to remove visible cell boundaries in close-ups.
  const clean = []
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i], indices[i + 1], indices[i + 2]]
    if (a !== b && b !== c && c !== a) clean.push(a, b, c)
  }
  const sum = new Float64Array(verts.length),
    count = new Uint16Array(shade.length)
  for (let pass = 0; pass < 3; pass++) {
    sum.fill(0)
    count.fill(0)
    for (let i = 0; i < clean.length; i++) {
      const from = clean[i],
        to = clean[i % 3 === 2 ? i - 2 : i + 1]
      count[from]++
      for (let k = 0; k < 3; k++) sum[3 * from + k] += verts[3 * to + k]
    }
    for (let i = 0; i < verts.length; i++)
      if (count[Math.floor(i / 3)])
        verts[i] += 0.48 * (sum[i] / count[Math.floor(i / 3)] - verts[i])
  }
  const out = new BufferGeometry()
  out.setAttribute('position', new Float32BufferAttribute(verts, 3))
  out.setAttribute('shade', new Float32BufferAttribute(shade, 1))
  out.setIndex(clean)
  out.computeVertexNormals()
  g.dispose()
  mesh.geometry = out
}

// Run once after updating the original anatomy or its light maps.
// Baking keeps marching cubes and its transient grids off mobile devices.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { Uint8BufferAttribute } from 'three'
import { readFileSync, writeFileSync } from 'node:fs'
import { refine, decodeLighting } from '../src/surface.js'
import assert from 'node:assert/strict'
for (const sex of ['male', 'female']) {
  const input = readFileSync('public/models/anatomy-' + sex + '.glb')
  const root = (
    await new GLTFLoader()
      .setMeshoptDecoder(MeshoptDecoder)
      .parseAsync(
        input.buffer.slice(
          input.byteOffset,
          input.byteOffset + input.byteLength,
        ),
        '',
      )
  ).scene
  const light = decodeLighting(
    readFileSync('public/models/light-' + sex + '.bin'),
  )
  const buffers = []
  for (const key of ['chest_muscles_l', 'chest_muscles_r']) {
    const model = root.getObjectByName(key)
    const ao = light.get(model.name)
    assert.equal(ao.length, model.geometry.attributes.position.count)
    model.geometry.setAttribute('shade', new Uint8BufferAttribute(ao, 1, true))
    refine(model, 1, 0.46)
    pectoral(model)
    const g = model.geometry
    const indices = g.index.array,
      positions = g.attributes.position,
      shade = g.attributes.shade
    assert.ok(indices instanceof Uint16Array && indices.length % 2 === 0)
    buffers.push(
      Buffer.from(new Uint32Array([positions.count, indices.length]).buffer),
      Buffer.from(positions.array.buffer),
      Buffer.from(shade.array.buffer),
      Buffer.from(indices.buffer),
    )
  }
  writeFileSync('public/models/chest-' + sex + '.bin', Buffer.concat(buffers))
}
