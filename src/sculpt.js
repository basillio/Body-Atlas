// Distances on the reference skin are in mm. UV charts and pose axes stay
// attached to the rest surface, including on the hidden side of each hand.
import { MathUtils } from 'three'
import data from './sculpt.json' with { type: 'json' }
const { lerp, clamp, smoothstep: smooth } = MathUtils
const bell = (x, w) => Math.exp(-((x / w) ** 2))
const tau = Math.PI * 2

function unpack(str, signed) {
  const binary = atob(str)
  const a = signed
    ? new Int16Array(binary.length / 2)
    : new Uint16Array(binary.length / 2)
  for (let i = 0; i < a.length; i++)
    a[i] = binary.charCodeAt(2 * i) + 256 * binary.charCodeAt(2 * i + 1)
  return a
}
function decode({ xyz, triangles, seam }) {
  return { xyz: unpack(xyz, true), triangles: unpack(triangles, false), seam }
}
const skull = decode(data.head),
  hand = decode(data.hand)

// Connect two closed loops in angular order, sharing the very same indices
// at the border. This avoids floating parts when the underlying bones flex.
function bridge(a, b, indices) {
  let i = 0,
    j = 0
  while (i < a.length || j < b.length) {
    const u = a[i % a.length],
      v = b[j % b.length]
    const next = (r, k) =>
      k === r.length
        ? Infinity
        : k + 1 === r.length
          ? r[0].angle + tau
          : r[k + 1].angle
    if (next(a, i) < next(b, j)) indices.push(u.id, v.id, a[++i % a.length].id)
    else indices.push(u.id, v.id, b[++j % b.length].id)
  }
}

function attach(mesh, ring, shape, emit, indices, reflect = false) {
  const { xyz, triangles, seam } = mesh
  const pts = []
  let start
  for (let i = 0; i < xyz.length; i += 3) {
    const p = shape(xyz[i] / 100, xyz[i + 1] / 100, xyz[i + 2] / 100)
    const id = emit(p)
    if (i === 0) start = id
    pts.push(reflect ? -p.angle : p.angle)
  }
  for (let i = 0; i < triangles.length; i += 3) {
    indices.push(
      start + triangles[i],
      start + triangles[i + (reflect ? 2 : 1)],
      start + triangles[i + (reflect ? 1 : 2)],
    )
  }
  const cut = seam
    .map((i) => ({ id: start + i, angle: (pts[i] + tau) % tau }))
    .sort((a, b) => a.angle - b.angle)
  const body = Array.from({ length: ring.count }, (_, i) => ({
    id: ring.start + i,
    angle: (tau * i) / ring.count,
  }))
  if (mesh === skull) bridge(cut, body, indices)
  else bridge(body, cut, indices)
}

// q, front portrait row (male/female), side portrait row (male/female).
// Eyes, nostrils, mouth and chin are registered independently of the hair.
const levels = [
  [0, 50, 146, 56, 110],
  [40, 206, 258, 149, 184],
  [70, 303, 352, 222, 249],
  [90, 385, 429, 275, 299],
  [101, 423, 475, 303, 334],
  [105.5, 441, 495, 315, 348],
  [110, 459, 512, 329, 362],
  [137, 551, 608, 390, 422],
  [144, 566, 628, 409, 446],
  [150, 590, 646, 424, 458],
  [166.8, 665, 716, 481, 514],
  [178, 706, 752, 515, 541],
  [193, 770, 805, 560, 578],
  [209, 819, 849, 595, 608],
  [227, 897, 917, 663, 681],
]
function coord(q, j) {
  let k = 1
  while (k < levels.length - 1 && q > levels[k][0]) k++
  const a = levels[k - 1],
    b = levels[k]
  return lerp(a[j], b[j], (q - a[0]) / (b[0] - a[0]))
}

export function addHead(f, ring, emit, indices) {
  const shape = (X, q, Z) => {
    const ax = Math.abs(X)
    const eye = bell(q - 105, 13) * bell(ax - 29, 23)
    const mouth = bell(q - 165, 28) * bell(ax, 32)
    const jaw = smooth(q, 131, 185) * (1 - smooth(q, 194, 217))
    const front = smooth(Z, 12, 57)
    const brow = bell(q - 91, 8) * bell(ax - 27, 28)
    const chin = bell(q - 195, 17) * bell(ax, 33)
    const hair = 1 - smooth(q, 21, 75)
    const angle = Math.atan2(X / 51, (Z + 26) / 46)
    const collar = smooth(q, 173, 227) * (1 - smooth(Z, 19, 49))
    let x = X * ((f ? 0.843 : 0.875) + (f ? 0.018 : 0.104) * jaw + 0.04 * hair)
    const y =
      (f ? 58 : 33) +
      q * (f ? 0.857 : 0.888) -
      4.8 * bell(q - 208, 11) * bell(Z - 39, 20) -
      1.9 * bell(q - 171, 6) * bell(ax, 25) * front
    let z =
      Z * (f ? 0.825 : 0.844) +
      5 +
      front *
        ((f ? 1 : 3) * brow +
          (f ? 1 : 3) * bell(q - 135, 23) * bell(ax, 10) -
          (f ? 5 : 5.5) * mouth +
          (f ? 3 : 6.5) * chin) +
      hair * (f ? 1 : 5)
    // Blend below the jaw towards the oval cross section of the neck.
    x = lerp(x, (f ? 40 : 49) * Math.sin(angle), collar)
    z = lerp(z, (f ? -6 : -8) + (f ? 48 : 52) * Math.cos(angle), collar)
    const faceWidth =
      (f ? 3.26 : 3.47) +
      (f ? 0.17 : 0.12) * eye +
      0.24 * mouth +
      (f ? 0.03 : 0.28) * jaw
    const portraitX = (f ? 1145 : 409) + X * faceWidth
    const portraitY = coord(q, f ? 2 : 1)
    const ear = smooth(ax, 62, 74) * bell(q - 127, 38)
    x -=
      Math.sign(X) *
      ear *
      (1.5 + 3.1 * bell(q - 104, 9) + 2.9 * bell(q - 150, 9))
    const napeCurve = smooth(q, 89, 175) * (1 - smooth(Z, -50, -27))
    const u =
      (f ? 937 : 271) +
      Z * (f ? 2.93 : 3.02) +
      14 * napeCurve +
      ear * (f ? 0 : 3) +
      ear * 5 * (ax - 76) * 0.34
    const v = coord(q, f ? 4 : 3)
    const frontal = smooth(Z, 24, 57) * (1 - smooth(ax, 43 + eye * 4, 63))
    const rear = 1 - smooth(Z, -76, -29)
    const backX = clamp(X * 0.73 + Z * 0.04 * Math.sign(X), -48, 48)
    const nape = smooth(q, 155, 218)
    const neckFade = smooth(q, 185, 227) * (1 - smooth(Z, 22, 58))
    const under = smooth(q, 198, 209) * (1 - smooth(Z, 31, 72))
    const edge = smooth(q, 0, 30)
    const sideMix =
      (1 - rear) *
      edge *
      (1 - neckFade) *
      lerp(1, smooth(u, f ? 761 : 137, f ? 808 : 178), smooth(q, 115, 175))
    const frontEar =
      smooth(ax, 66, 74) *
      smooth(Z, -17, -4) *
      smooth(q, 97, 110) *
      (1 - smooth(q, 139, 158))
    const earX =
      (f ? 1145 : 405) +
      Math.sign(X) * ((f ? 223 : 240) + clamp(ax - 69, 0, 12) * 2.38)
    const earY = (f ? 516 : 480) + clamp(q - 106, 0, 46) * 3
    const faceMix = Math.max(
      frontEar * 0.87,
      frontal * (1 - under) * (1 - neckFade) * smooth(q, 1, 29),
    )
    return {
      x,
      y,
      z,
      angle,
      tx: lerp(x * 0.66, x * 0.814, neckFade),
      ty: lerp(Math.max(y, f ? 85 + 0.2 * Z : 53 + 0.18 * Z), y + 14, neckFade),
      bx: lerp(backX * (1 - 0.38 * nape), x * 0.816, neckFade),
      by: Math.max(y, f ? 82 - 0.16 * Z : 56 - 0.25 * Z) + nape * 18,
      u,
      v,
      mix: sideMix,
      portraitX: lerp(portraitX, earX, smooth(ax, 60, 69)),
      portraitY: lerp(portraitY, earY, smooth(ax, 60, 69)),
      faceMix,
      digit: -1,
      bias: under * 0.21 + 0.38 * bell(q - 166.8, 1.7) * bell(ax, 22) * front,
      t:
        smooth(Z, -43, -22) *
        smooth(q, 153, 160) *
        (1 - smooth(q, 174, 184)) *
        (1 - smooth(ax, 21, 32)) *
        (1 - smooth(Z, 67, 78)),
      facing: lerp(Z / 75, Math.cos(angle), neckFade),
      neck: collar > 0.46 || under > 0.85,
    }
  }
  attach(skull, ring, shape, emit, indices)
  // Shallow convex corneas sit inside the eyelids. They share the surrounding
  // portrait UV field so the gaze stays fixed as the camera rotates.
  for (const side of [-1, 1]) {
    const cols = 32,
      rows = 18
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= cols; i++) {
        const a = (i / cols) * 2 - 1,
          b = (j / rows) * 2 - 1
        const id = emit(
          shape(
            side * 29 + 17 * a,
            105.4 + 9 * b,
            70.8 - 5.5 * a * a - 2.5 * b * b - side * 1.9 * a,
          ),
        )
        if (i && j)
          indices.push(
            id - cols - 2,
            id - 1,
            id - cols - 1,
            id - cols - 1,
            id - 1,
            id,
          )
      }
  }
}

// Index to little finger, followed by the opposing thumb. Tip height,
// dorsal axis and flexion are specified per digit.
const fingers = [
  [680, 19.8, 215.3, 0.4],
  [670, -9.7, 214.6, 0.51],
  [678, -31, 216.6, 0.63],
  [708, -48.5, 213.8, 0.74],
  [728, 36.7, 202.2, 0.12],
]
export function addHand(f, side, ring, emit, indices) {
  const h = f ? 703 : 693,
    w = f ? 205 : 217,
    depth = f ? 21 : 29
  const scale = f ? 0.787 : 0.879
  const shape = (X, q, Z) => {
    const angle = Math.atan2((X - 215) / 18, (Z + 18) / 22)
    const wrist = 1 - smooth(q, 0, 35)
    const twist = 0.125 * smooth(q, 5, 73)
    const x0 = X - 216,
      z0 = Z + 17
    const thumbWeight =
      smooth(Z - 0.84 * (X - 208), 17, 28) *
      smooth(q, 53, 103) *
      (1 - smooth(q, 138, 144))
    const index =
      Z < -38.5 ? 3 : Z < -18 ? 2 : Z < 5 ? 1 : thumbWeight > 0.5 ? 4 : 0
    const [end, axis, center, flex] = fingers[index]
    const thumb = index === 4
    const length = 865 - end
    const base = thumb ? 77 : index === 3 ? 108 : 105
    const t = clamp((q - base) / (length - base), 0, 1)
    // Bend in the sagittal plane around the knuckle and two interphalangeal
    // joints. Each distal segment rotates with the previous segment.
    const a = flex * t * (0.75 + 0.54 * smooth(t, 0.34, 0.73))
    const curl = (length - base) * flex * t * t * 0.52
    const radius = X - center
    const dx =
      x0 * Math.cos(twist) -
      z0 * Math.sin(twist) -
      curl +
      radius * (Math.cos(a) - 1)
    let dz =
      z0 * Math.cos(twist) +
      x0 * Math.sin(twist) +
      (6 + 0.2 * (Z - 36)) * thumbWeight +
      (Z - axis) * t * t * 0.054 -
      (index === 0 ? 2.1 : index === 3 ? -1 : 0) * t * t
    let py = q + radius * Math.sin(a) - curl * a * 0.34 + 2 * thumbWeight
    // Set the tip of the opposing thumb more upright, preserving its pad.
    if (thumb) {
      const angle = 0.26 * smooth(q, 102, 124) * thumbWeight
      const along = q - 116,
        offset = Z - 30
      dz += along * -Math.sin(angle) + offset * (Math.cos(angle) - 1)
      py += along * (Math.cos(angle) - 1) + offset * Math.sin(angle)
    }
    const x =
      side *
      (w +
        lerp(
          dx * scale * (f ? 1 : 1.08),
          (f ? 14.6 : 18.8) * Math.sin(angle),
          wrist,
        ))
    const z = depth + lerp(dz * scale, (f ? 20 : 24) * Math.cos(angle), wrist)
    const y = h + py * scale
    const across = thumb ? X - center : Z - axis
    const out = thumb ? Z - axis + (134 - q) * 0.22 : radius
    const v = 638 + (y - h) * 0.245
    const palm = smooth(q, 16, 85)
    const tx = side * ((f ? 194 : 209) + clamp(dx * 0.32, -8, 8))
    const bx = side * ((f ? 192 : 209) + clamp(dx * 0.37, -8, 8))
    // Separate projections per digit, in the uncurled local frame. The
    // change of chart ends above the webs so the background cannot leak in.
    const [rootU, tipU, padU, tipV] = [
      [321, 302, 1046, 925],
      [428, 412, 1159, 983],
      [519, 516, 1263, 946],
      [608, 618, 1368, 817],
      [189, 76, 822, 561],
    ][index]
    const fwdX = clamp(435 - 4.52 * (Z + 15), 285, 605) + (X - 215) * 0.6
    const padX = clamp(1202 - 4.65 * (Z + 15), 1028, 1360)
    const fwdY = 64 + 3.92 * q + Z * 0.36 + (X - 218) * 0.56
    const align = smooth(q, 88, 121)
    let du = lerp(
      fwdX,
      lerp(rootU, tipU, t) -
        clamp(across * (4.15 + 0.83 * smooth(t, 0.66, 0.88)), -33, 33),
      align,
    )
    let pu = lerp(padX, padU - clamp(across * 3.8, -30, 30), align)
    let dv = lerp(fwdY, 483 + (tipV - 488) * Math.pow(t, 0.97), align)
    let pv = lerp(fwdY, 506 + (tipV - 522) * t, align)
    if (thumb) {
      const along = clamp((q - 70) / 67, 0, 1)
      const acrossThumb = clamp((X - center - (1 - along) * 7) * 3.55, -27, 27)
      du = lerp(195, 86, along) + acrossThumb
      pu = lerp(927, 823, along) + acrossThumb
      dv = lerp(336, 540, along)
      pv = lerp(336, 529, along)
    }
    const dorsal = lerp(
      smooth(X, 211, 226),
      smooth(out, -0.6, 4.5),
      thumb ? thumbWeight : align,
    )
    const mask =
      smooth(q, 0, 48) *
      smooth(Math.abs(thumbWeight - 0.5), 0.32, 0.488) *
      (1 - 0.35 * bell(q - 116, 8))
    return {
      x,
      y,
      z,
      angle,
      tx,
      bx,
      ty: v,
      by: v,
      t: thumbWeight,
      digit: 1,
      outward: f ? 1 : 0,
      u: (du * 1254) / 1536,
      v: (dv * 1254) / 1024,
      mix: mask,
      portraitX: pu,
      portraitY: pv,
      faceMix: dorsal * smooth(q, 0, 14),
      facing: lerp(clamp(dz / 30, -1, 1), Math.cos(angle), wrist),
      bias:
        0.05 +
        palm *
          (0.045 * (1 - smooth(dx, -8, 9)) +
            0.08 * bell(q - 113, 10) * (1 - smooth(Math.abs(dx), 4, 13))),
    }
  }
  attach(hand, ring, shape, emit, indices, side < 0)
}
