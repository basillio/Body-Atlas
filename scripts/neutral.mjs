// One-time offline adaptation of Open Anatomy 3D 0.1.0 male GLB.
// Generate a neutral, non-anatomical region locator. Rebuild the affected
// meshopt streams and remove their original bytes from the shipping binary.
import fs from 'node:fs'
import { MeshoptEncoder as E, MeshoptDecoder as D } from 'meshoptimizer'
const [input, output] = process.argv.slice(2)
if (!input || !output || input === output)
  throw Error('Use node scripts/neutral.mjs source.glb output.glb')
await Promise.all([E.ready, D.ready])
const src = fs.readFileSync(input)
const end = 20 + src.readUInt32LE(12)
const doc = JSON.parse(src.subarray(20, end))
const bin = src.subarray(end + 8)
const pieces = [bin]
let size = bin.length
const ext = (id) => doc.bufferViews[id].extensions.EXT_meshopt_compression
function read(id) {
  const { byteOffset, byteLength, count, byteStride, mode } = ext(id)
  const data = new Uint8Array(count * byteStride)
  D.decodeGltfBuffer(
    data,
    count,
    byteStride,
    bin.subarray(byteOffset, byteOffset + byteLength),
    mode,
  )
  return data
}
function write(id, data) {
  const m = ext(id)
  bin.fill(0, m.byteOffset, m.byteOffset + m.byteLength)
  const coded = E.encodeGltfBuffer(data, m.count, m.byteStride, m.mode, 0)
  m.byteOffset = size
  m.byteLength = coded.length
  const pad = Buffer.alloc((4 - (coded.length % 4)) % 4)
  pieces.push(coded, pad)
  size += coded.length + pad.length
}
const find = (name) =>
  doc.nodes.find((n) => n.name === name && n.mesh !== undefined)
const prim = (node) => doc.meshes[node.mesh].primitives[0]
const marker = find('reproductive'),
  skin = find('skin')
const {
  attributes: { POSITION, NORMAL },
  indices,
} = prim(marker)
const acc = (id) => doc.accessors[id]
const idx = acc(indices),
  pos = acc(POSITION),
  norm = acc(NORMAL)
if (idx.count !== 3072 || pos.count !== 1322 || idx.componentType !== 5123)
  throw Error('Unexpected model')
const vertices = new Int16Array(pos.count * 4),
  normals = new Float32Array(pos.count * 4)
const indexData = read(idx.bufferView)
const triangles = new Uint16Array(indexData.buffer, idx.byteOffset, idx.count)
let n = 0
for (let j = 0; j <= 16; j++)
  for (let i = 0; i < 32; i++) {
    const a = (i * Math.PI) / 16,
      b = (j * Math.PI) / 16
    const point = [
      Math.sin(b) * Math.sin(a),
      Math.cos(b),
      Math.sin(b) * Math.cos(a),
    ]
    const k = j * 32 + i
    for (let d = 0; d < 3; d++) {
      vertices[4 * k + d] = Math.round(point[d] * 32767)
      normals[4 * k + d] = point[d]
    }
    if (j < 16) {
      const l = j * 32 + ((i + 1) % 32)
      triangles.set([k, k + 32, l, l, k + 32, l + 32], n)
      n += 6
    }
  }
for (let i = 544; i < pos.count; i++) normals[i * 4 + 1] = 1
pos.min = [-32767, -32767, -32767]
pos.max = [32767, 32767, 32767]
marker.translation = [0, 0.851, 0.036]
marker.scale = [0.028, 0.028, 0.028]
write(pos.bufferView, new Uint8Array(vertices.buffer))
write(norm.bufferView, E.encodeFilterOct(normals, norm.count, 4, 8))
write(idx.bufferView, indexData)
// Smooth the exterior under the neutral sportswear, preserving vertex order.
const surface = acc(prim(skin).attributes.POSITION)
const bytes = read(surface.bufferView)
const v = new Int16Array(bytes.buffer)
for (let i = 0; i < surface.count; i++) {
  const [x, y, z] = [0, 1, 2].map(
    (j) => (v[4 * i + j] * skin.scale[j]) / 32767 + skin.translation[j],
  )
  if (y < 0.73 || y > 0.99 || Math.abs(x) > 0.09 || z < 0.012) continue
  const weight = Math.min(
    1,
    Math.max(0, (0.09 - Math.abs(x)) / 0.035),
    Math.max(0, (0.99 - y) / 0.08),
    Math.max(0, (y - 0.73) / 0.03),
  )
  const target = 0.038 + 0.4 * Math.abs(x) + Math.max(0, y - 0.842) * 0.37
  v[4 * i + 2] = Math.round(
    ((z + (Math.min(target, z) - z) * weight - skin.translation[2]) * 32767) /
      skin.scale[2],
  )
}
write(surface.bufferView, bytes)
doc.asset.generator = 'Body Atlas 4.0 / neutral marker · Open Anatomy 3D'
doc.buffers[0].byteLength = size
const raw = JSON.stringify(doc)
const json = Buffer.from(
  raw + ' '.repeat((4 - (Buffer.byteLength(raw) % 4)) % 4),
)
const header = Buffer.from(src.subarray(0, 20))
header.writeUInt32LE(28 + json.length + size, 8)
header.writeUInt32LE(json.length, 12)
const chunk = Buffer.from(src.subarray(end, end + 8))
chunk.writeUInt32LE(size, 0)
fs.writeFileSync(output, Buffer.concat([header, json, chunk, ...pieces]))
