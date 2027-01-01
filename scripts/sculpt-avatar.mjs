// Extract a continuous reference surface from the bundled MakeHuman skin.
// Run from the project root with node scripts/sculpt-avatar.mjs. All units mm.
// The two avatars apply separate proportions, postures and UV charts at runtime.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { Vector3 } from 'three'
import fs from 'node:fs'
import assert from 'node:assert/strict'

const glb = fs.readFileSync('public/models/anatomy-female.glb')
const root = (
  await new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(
      glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength),
      '',
    )
).scene
root.updateMatrixWorld()
const m = root.getObjectByName('skin').children[0],
  g = m.geometry
const src = Array.from({ length: g.attributes.position.count }, (_, i) =>
  new Vector3()
    .fromBufferAttribute(g.attributes.position, i)
    .applyMatrix4(m.matrixWorld)
    .multiplyScalar(1000),
)
const raw = g.index.array

function cut(head) {
  const height = head ? 1393 : 865
  const points = [],
    triangles = [],
    weld = new Map()
  function add(p) {
    const k = p
      .toArray()
      .map((v) => Math.round(v * 1000))
      .join('/')
    if (!weld.has(k)) {
      weld.set(k, points.length)
      points.push(p)
    }
    return weld.get(k)
  }
  for (let i = 0; i < raw.length; i += 3) {
    const tr = [src[raw[i]], src[raw[i + 1]], src[raw[i + 2]]]
    if (!head && tr.some((p) => p.x < 190)) continue
    const poly = []
    for (let k = 0; k < 3; k++) {
      const a = tr[k],
        b = tr[(k + 1) % 3]
      if (head ? a.y >= height : a.y <= height) poly.push(add(a))
      if ((a.y - height) * (b.y - height) < 0)
        poly.push(add(a.clone().lerp(b, (height - a.y) / (b.y - a.y))))
    }
    for (let k = 2; k < poly.length; k++) {
      const t = [poly[0], poly[k - 1], poly[k]]
      if (new Set(t).size === 3) triangles.push(t)
    }
  }
  return { points, triangles }
}

// One Loop subdivision pass. Keep the only open edge loop on the cutting plane.
function refine({ points: p, triangles }) {
  const adj = p.map(() => new Set()),
    edge = new Map()
  function link(a, b, c) {
    adj[a].add(b)
    adj[b].add(a)
    const key = Math.min(a, b) * p.length + Math.max(a, b)
    if (!edge.has(key))
      edge.set(key, { a, b, j: p.length + edge.size, opp: [] })
    const entry = edge.get(key)
    entry.opp.push(c)
    return entry.j
  }
  const faces = []
  for (const [a, b, c] of triangles) {
    const d = link(a, b, c),
      e = link(b, c, a),
      f = link(c, a, b)
    faces.push([a, d, f], [d, b, e], [e, c, f], [d, e, f])
  }
  const points = [],
    rim = new Map()
  for (const { a, b, j, opp } of edge.values()) {
    assert(opp.length === 1 || opp.length === 2)
    const v = p[a].clone().lerp(p[b], 0.5)
    if (opp.length === 1) {
      rim.set(a, j)
      rim.set(j, b)
    } else
      v.multiplyScalar(0.75)
        .addScaledVector(p[opp[0]], 0.125)
        .addScaledVector(p[opp[1]], 0.125)
    points[j] = v
  }
  const prev = new Map([...rim].map(([a, b]) => [b, a]))
  p.forEach((v, i) => {
    const n = adj[i].size
    const beta = (0.625 - (0.375 + 0.25 * Math.cos((2 * Math.PI) / n)) ** 2) / n
    if (rim.has(i)) {
      points[i] = v
        .clone()
        .multiplyScalar(0.75)
        .addScaledVector(p[prev.get(prev.get(i))], 0.125)
        .addScaledVector(p[rim.get(rim.get(i))], 0.125)
    } else {
      points[i] = v.clone().multiplyScalar(1 - beta * n)
      for (const j of adj[i]) points[i].addScaledVector(p[j], beta)
    }
  })
  const seam = []
  let k = rim.keys().next().value
  do {
    seam.push(k)
    k = rim.get(k)
    assert(seam.length <= rim.size)
  } while (k !== seam[0])
  assert.equal(seam.length, rim.size)
  return { points, faces, seam }
}

function encode(nums) {
  const bytes = Buffer.alloc(nums.length * 2)
  nums.forEach((x, i) => bytes.writeUInt16LE(x & 65535, 2 * i))
  return bytes.toString('base64')
}
function bake(head) {
  const { points, faces, seam } = refine(cut(head))
  assert(points.length < 65536)
  const xyz = points.flatMap((p) =>
    [p.x, (head ? 1620 : 865) - p.y, p.z].map((v) => Math.round(v * 100)),
  )
  assert(xyz.every((x) => Math.abs(x) < 32768))
  console.log(
    head ? 'head' : 'hand',
    points.length,
    'vertices,',
    faces.length,
    'faces,',
    seam.length,
    'seam vertices',
  )
  return { xyz: encode(xyz), triangles: encode(faces.flat()), seam }
}
fs.writeFileSync(
  'src/sculpt.json',
  JSON.stringify({ head: bake(true), hand: bake(false) }) + '\n',
)
