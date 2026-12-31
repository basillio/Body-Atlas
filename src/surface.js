import * as T from 'three'

// Visibility samples from scripts/bake.mjs. Keep the values on the indexed vertices
// so the offline file and the hosted app render the same shading at any orbit angle.
export async function lightMaps(sex) {
  const embedded = document.getElementById('light-' + sex)
  const bytes = embedded
    ? Uint8Array.from(atob(embedded.textContent), (c) => c.charCodeAt(0))
    : new Uint8Array(
        await (await fetch('/models/light-' + sex + '.bin')).arrayBuffer(),
      )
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
  index = index.map((i) => remap[i])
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
    !/^(hand|hand_muscles|forearm|forearm_muscles|upper_arm_muscles|humerus|elbow|wrist)_[lr]$/.test(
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
  mesh.rotation.z = spread ? sign * (female ? 0.235 : 0.144) : 0
  mesh.position
    .copy(d.rest)
    .sub(joint)
    .applyQuaternion(mesh.quaternion)
    .add(joint)
  mesh.updateMatrixWorld()
  d.box.setFromObject(mesh)
  d.box.getCenter(d.center)
}
