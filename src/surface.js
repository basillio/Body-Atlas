import * as T from 'three'

// Visibility samples from scripts/bake.mjs. Keep the values on the indexed vertices
// so the offline file and the hosted app render the same shading at any orbit angle.
async function binary(key) {
  const embedded = document.getElementById(key)
  return embedded
    ? Uint8Array.from(atob(embedded.textContent), (c) => c.charCodeAt(0))
    : new Uint8Array(
        await (await fetch('/models/' + key + '.bin')).arrayBuffer(),
      )
}
export async function lightMaps(sex) {
  return decodeLighting(await binary('light-' + sex))
}
export function decodeLighting(bytes) {
  let offset = bytes.indexOf(10) + 1
  const maps = new Map()
  for (const [name, count] of Object.entries(
    JSON.parse(new TextDecoder().decode(bytes.subarray(0, offset - 1))),
  )) {
    maps.set(name, bytes.subarray(offset, offset + count))
    offset += count
  }
  return maps
}

// One pass of shared-edge subdivision and relaxed surface smoothing, in world space.
// Interpolate vertex visibility, preserving narrow grooves in the cortex.
export function refine(mesh, steps = 1, amount = 0.34) {
  const g = mesh.geometry,
    a = g.attributes.position,
    shade = g.attributes.shade
  const v = new T.Vector3()
  let pos = [],
    lum = [],
    index = Array.from(g.index.array)
  for (let i = 0; i < a.count; i++) {
    v.fromBufferAttribute(a, i).multiply(mesh.scale).add(mesh.position)
    pos.push(v.x, v.y, v.z)
    lum.push(shade?.getX(i) ?? 1)
  }
  // Weld shared borders before relaxing the decimated tissue patches.
  const welded = new Map(),
    remap = new Uint32Array(lum.length)
  for (let i = 0; i < lum.length; i++) {
    const id =
      (Math.round(pos[3 * i] * 100000) * 200000 +
        Math.round(pos[3 * i + 1] * 100000)) *
        50000 +
      Math.round(pos[3 * i + 2] * 100000)
    if (!welded.has(id)) welded.set(id, i)
    remap[i] = welded.get(id)
  }
  const raw = index
  index = []
  for (let i = 0; i < raw.length; i += 3) {
    const a = remap[raw[i]],
      b = remap[raw[i + 1]],
      c = remap[raw[i + 2]]
    if (a !== b && b !== c && a !== c) index.push(a, b, c)
  }
  for (let k = 0; k < steps; k++) {
    const edges = new Map(),
      triangles = [],
      count = lum.length
    const mid = (a, b) => {
      const id = Math.min(a, b) * count + Math.max(a, b)
      if (edges.has(id)) return edges.get(id)
      const i = lum.length
      edges.set(id, i)
      for (let j = 0; j < 3; j++)
        pos.push((pos[a * 3 + j] + pos[b * 3 + j]) * 0.5)
      lum.push((lum[a] + lum[b]) * 0.5)
      return i
    }
    for (let j = 0; j < index.length; j += 3) {
      const a = index[j],
        b = index[j + 1],
        c = index[j + 2]
      const x = mid(a, b),
        y = mid(b, c),
        z = mid(c, a)
      triangles.push(a, x, z, b, y, x, c, z, y, x, y, z)
    }
    index = triangles
    const sum = new Float32Array(pos.length),
      num = new Uint16Array(lum.length)
    for (let j = 0; j < index.length; j++) {
      const from = index[j],
        to = index[j % 3 === 2 ? j - 2 : j + 1]
      num[from]++
      for (let i = 0; i < 3; i++) sum[3 * from + i] += pos[3 * to + i]
    }
    for (let j = 0; j < pos.length; j++) {
      const i = Math.floor(j / 3)
      if (num[i] > 2)
        pos[j] +=
          (sum[j] / num[i] - pos[j]) * (i < count ? amount : amount * 0.62)
    }
  }
  const smooth = new T.BufferGeometry()
  smooth.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  smooth.setAttribute('shade', new T.Float32BufferAttribute(lum, 1))
  smooth.setIndex(index)
  smooth.computeVertexNormals()
  mesh.scale.setScalar(1)
  mesh.position.setScalar(0)
  mesh.geometry = smooth
  g.dispose()
}

// Give the hands clearance from the hips for the illustrated muscle view.
// The same rigid transformation is used for bones, muscle groups and markers.
export function pose(mesh, female, spread) {
  const id = mesh.userData.key
  if (
    !/^(deltoid|hand|hand_muscles|forearm|forearm_muscles|upper_arm_muscles|humerus|elbow|wrist)_[lr]$/.test(
      id,
    )
  )
    return
  const d = mesh.userData,
    sign = id.endsWith('_l') ? 1 : -1
  if (!d.rest) d.rest = mesh.position.clone()
  if (!!d.spread === spread) return
  d.spread = spread
  const joint = new T.Vector3(
    sign * (female ? 0.16 : 0.17),
    female ? 1.287 : 1.38,
    -0.02,
  )
  const angle = spread ? sign * (female ? 0.235 : 0.144) : 0
  // The deltoid's origin stays at the shoulder, its insertion travels
  // with the humerus. Always start from the same positions on toggles.
  if (id.startsWith('deltoid_')) {
    const g = mesh.geometry,
      p = g.attributes.position
    d.atRest ??= p.clone()
    const v = new T.Vector3(),
      z = new T.Vector3(0, 0, 1)
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(d.atRest, i)
      const t = T.MathUtils.smoothstep(joint.y - v.y, -0.01, 0.082)
      if (spread)
        v.sub(joint)
          .applyAxisAngle(z, angle * t)
          .add(joint)
      p.setXYZ(i, v.x, v.y, v.z)
    }
    p.needsUpdate = true
    g.computeBoundingBox()
    g.computeBoundingSphere()
    g.computeVertexNormals()
    delete d.outline
    delete d.landmarks
  } else mesh.rotation.z = angle
  mesh.position
    .copy(d.rest)
    .sub(joint)
    .applyQuaternion(mesh.quaternion)
    .add(joint)
  mesh.updateMatrixWorld()
  d.box.setFromObject(mesh)
  d.box.getCenter(d.center)
}

// A gentle outward arch across the body of each muscle, in millimetres.
// Use a continuous displacement field rather than offsetting adjacent faces
// along opposing normals. Shared edges remain closed, including thin insertions.
export function contour(mesh, key, female) {
  const group = key.replace(/_[lr]$/, '')
  const amount = {
    chest_muscles: 7.5,
    deltoid: 4.5,
    upper_arm_muscles: 2.5,
    quadriceps: 3.5,
    calf: 3,
    gluteal: 3,
  }[group]
  if (!amount) return
  const g = mesh.geometry,
    a = g.attributes.position
  g.computeBoundingBox()
  const b = g.boundingBox,
    size = b.getSize(new T.Vector3()),
    center = b.getCenter(new T.Vector3())
  const bulge = amount * (female ? 0.86 : 1) * 0.001
  for (let i = 0; i < a.count; i++) {
    const x = a.getX(i),
      y = a.getY(i),
      z = a.getZ(i)
    const u = ((x - center.x) * 2) / size.x,
      v = ((y - center.y) * 2) / size.y,
      w = ((z - center.z) * 2) / size.z
    const weight = bulge * Math.max(0, 1 - v * v) ** 2
    if (group === 'chest_muscles') {
      a.setZ(
        i,
        z +
          weight * (1 - u * u) * T.MathUtils.smoothstep(w, -0.45, 0.72) -
          0.006 * T.MathUtils.smoothstep(-v, 0.49, 0.87),
      )
    } else if (group === 'gluteal' || group === 'calf') {
      a.setZ(i, z - weight * (1 - u * u) * T.MathUtils.smoothstep(-w, 0, 0.75))
    } else {
      a.setX(i, x + weight * u)
      a.setZ(i, z + weight * w)
    }
  }
  g.computeBoundingBox()
  g.computeBoundingSphere()
  g.computeVertexNormals()
}

export async function pectorals(sex) {
  return decodePectorals(await binary('chest-' + sex))
}
// Blocks in anatomical left/right order, each with counts, XYZ, AO and indices.
export function decodePectorals(bytes) {
  const models = new Map()
  const { buffer, byteOffset } = bytes
  let offset = byteOffset
  for (const id of ['chest_muscles_l', 'chest_muscles_r']) {
    const [n, len] = new Uint32Array(buffer, offset, 2)
    offset += 8
    const g = new T.BufferGeometry()
    g.setAttribute(
      'position',
      new T.BufferAttribute(new Float32Array(buffer, offset, 3 * n), 3),
    )
    offset += 12 * n
    g.setAttribute(
      'shade',
      new T.BufferAttribute(new Float32Array(buffer, offset, n), 1),
    )
    offset += 4 * n
    g.setIndex(new T.BufferAttribute(new Uint16Array(buffer, offset, len), 1))
    offset += 2 * len
    models.set(id, g)
  }
  if (offset !== byteOffset + bytes.length)
    throw Error('Invalid muscle geometry')
  return models
}
