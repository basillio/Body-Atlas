// Optional authoring step. Rebuild vertex light maps if the source GLBs change.
// Orthographic rasterization over a Fibonacci sphere, cosine-weighted visibility.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import * as T from 'three'
import fs from 'node:fs'
function bake(list, size, samples) {
  const count = list.reduce(
    (s, o) => s + o.geometry.attributes.position.count,
    0,
  )
  const array = () => new Float32Array(count)
  const x = array(),
    y = array(),
    z = array(),
    nx = array(),
    ny = array(),
    nz = array(),
    u = array(),
    v = array(),
    w = array(),
    light = array(),
    sum = array()
  const idx = [],
    box = new T.Box3()
  let i = 0
  for (const o of list) {
    let g = o.geometry,
      p = g.attributes.position,
      n = g.attributes.normal
    let N = new T.Matrix3().getNormalMatrix(o.matrixWorld)
    for (const j of g.index.array) idx.push(j + i)
    for (let j = 0; j < p.count; j++, i++) {
      let a = new T.Vector3()
        .fromBufferAttribute(p, j)
        .applyMatrix4(o.matrixWorld)
      box.expandByPoint(a)
      x[i] = a.x
      y[i] = a.y
      z[i] = a.z
      const b = new T.Vector3().fromBufferAttribute(n, j).applyNormalMatrix(N)
      nx[i] = b.x
      ny[i] = b.y
      nz[i] = b.z
    }
  }
  const center = box.getCenter(new T.Vector3()),
    scale = (size - 6) / box.getSize(new T.Vector3()).length()
  const depth = new Float32Array(size * size)
  for (i = 0; i < count; i++) {
    x[i] = (x[i] - center.x) * scale
    y[i] = (y[i] - center.y) * scale
    z[i] = (z[i] - center.z) * scale
  }
  for (let k = 0; k < samples; k++) {
    let cy = (2 * (k + 0.5)) / samples - 1,
      sy = Math.sqrt(1 - cy * cy),
      a = k * 2.39996322973,
      ca = Math.cos(a),
      sa = Math.sin(a)
    let dx = ca * sy,
      dy = cy,
      dz = sa * sy
    depth.fill(-1e7)
    for (i = 0; i < count; i++) {
      u[i] = size / 2 + sa * x[i] - ca * z[i]
      v[i] = size / 2 + sy * y[i] - cy * (ca * x[i] + sa * z[i])
      w[i] = dx * x[i] + dy * y[i] + dz * z[i]
    }
    for (let t = 0; t < idx.length; t += 3) {
      let A = idx[t],
        B = idx[t + 1],
        C = idx[t + 2],
        ax = u[A],
        ay = v[A],
        bx = u[B] - ax,
        by = v[B] - ay,
        cx = u[C] - ax,
        cc = v[C] - ay
      const det = bx * cc - by * cx
      if (Math.abs(det) < 0.00001) continue
      const l = Math.ceil(Math.min(ax, u[B], u[C])),
        r = Math.floor(Math.max(ax, u[B], u[C]))
      const Y = Math.ceil(Math.min(ay, v[B], v[C])),
        end = Math.floor(Math.max(ay, v[B], v[C]))
      for (let yy = Y; yy <= end; yy++)
        for (let xx = l; xx <= r; xx++) {
          let b = ((xx - ax) * cc - (yy - ay) * cx) / det,
            c = ((yy - ay) * bx - (xx - ax) * by) / det
          if (b >= 0 && c >= 0 && b + c <= 1) {
            let p = yy * size + xx
            depth[p] = Math.max(
              depth[p],
              w[A] + (w[B] - w[A]) * b + (w[C] - w[A]) * c,
            )
          }
        }
    }
    for (i = 0; i < count; i++) {
      const dot = nx[i] * dx + ny[i] * dy + nz[i] * dz
      if (dot <= 0) continue
      sum[i] += dot
      if (depth[Math.round(v[i]) * size + Math.round(u[i])] - w[i] < 0.85 / dot)
        light[i] += dot
    }
  }
  let offset = 0
  for (let o of list) {
    let len = o.geometry.attributes.position.count
    let b = Buffer.alloc(len)
    for (let j = 0; j < len; j++, offset++)
      b[j] = Math.round((255 * light[offset]) / (sum[offset] || 1))
    o.userData.occ = b
  }
}
for (let sex of ['male', 'female']) {
  const data = fs.readFileSync('public/models/anatomy-' + sex + '.glb')
  const root = (
    await new GLTFLoader()
      .setMeshoptDecoder(MeshoptDecoder)
      .parseAsync(
        data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
        '',
      )
  ).scene
  root.updateMatrixWorld(true)
  const mesh = []
  root.traverse((o) => {
    if (o.isMesh) mesh.push(o)
  })
  bake(
    mesh.filter((o) => /^(brain|cerebellum)$/.test(o.name)),
    768,
    138,
  )
  bake(
    mesh.filter((o) => o.parent.name === 'skin'),
    1300,
    64,
  )
  bake(
    mesh.filter((o) => o.parent.name === 'muscles'),
    1650,
    88,
  )
  bake(
    mesh.filter((o) => o.parent.name === 'skeleton'),
    1320,
    64,
  )
  const entries = mesh.filter((o) => o.userData.occ)
  const table = Object.fromEntries(
    entries.map((o) => [o.name, o.userData.occ.length]),
  )
  fs.writeFileSync(
    'public/models/light-' + sex + '.bin',
    Buffer.concat([
      Buffer.from(JSON.stringify(table) + '\n'),
      ...entries.map((o) => o.userData.occ),
    ]),
  )
  console.log(sex, 'done')
}
