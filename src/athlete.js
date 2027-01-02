// Sports avatars. Independent articulated 3D surfaces in anatomical coordinates.
// Section rows: height from crown in texture units, lateral centre, transverse
// and sagittal radii, depth offset. The texture is static in the rest pose.
import * as T from 'three'
import { addHand, addHead } from './sculpt.js'

const smooth = T.MathUtils.smoothstep
const bell = (x, w) => Math.exp(-((x / w) ** 2))
function section(rows, y) {
  let i = 0
  while (i < rows.length - 2 && rows[i + 1][0] < y) i++
  const a = rows[i],
    b = rows[i + 1],
    p = rows[Math.max(0, i - 1)],
    q = rows[Math.min(i + 2, rows.length - 1)]
  const span = b[0] - a[0],
    t = (y - a[0]) / span
  return a.map((v, j) => {
    const l = ((b[j] - p[j]) * span) / (b[0] - p[0]),
      r = ((q[j] - v) * span) / (q[0] - a[0])
    return (
      (2 * t ** 3 - 3 * t * t + 1) * v +
      (t ** 3 - 2 * t * t + t) * l +
      (-2 * t ** 3 + 3 * t * t) * b[j] +
      (t ** 3 - t * t) * r
    )
  })
}

export async function athlete(sex, top) {
  // Direct background URLs also support multi-megabyte embedded offline images.
  const map = document.getElementById('map')
  map.dataset.sex = sex
  const url = getComputedStyle(map)
    .backgroundImage.trim()
    .replace(/^url\(["']?|["']?\)$/g, '')
  const loader = new T.TextureLoader()
  const textures = await Promise.all([
    loader.loadAsync(url),
    loader.loadAsync(
      document.getElementById('athlete-profile')?.textContent ||
        '/athlete-profile.png',
    ),
    loader.loadAsync(
      document.getElementById('athlete-faces')?.textContent ||
        '/athlete-faces.png',
    ),
    loader.loadAsync(
      document.getElementById('athlete-hands')?.textContent ||
        '/athlete-hands.png',
    ),
  ])
  return createAthlete(sex, top, textures)
}

export function createAthlete(sex, top, textures) {
  const f = sex === 'female'
  const [tex, profile, faces, hands] = textures
  for (const texture of textures) {
    texture.colorSpace = T.SRGBColorSpace
    texture.anisotropy = 4
  }
  const bottom = f ? 1447 : 1427,
    unit = top / (bottom - 32)
  const world = (x, y, z = 0) =>
    new T.Vector3(x * unit, (bottom - y) * unit, z * unit)
  const bones = []
  function bone(parent, name, x, y, z = 0) {
    const b = new T.Bone()
    b.name = name
    b.userData.index = bones.length
    b.userData.point = world(x, y, z)
    b.position.copy(b.userData.point)
    if (parent) {
      b.position.sub(parent.userData.point)
      parent.add(b)
    }
    b.userData.rest = b.position.clone()
    bones.push(b)
    return b
  }
  const hip = bone(null, 'hips', 0, 688),
    spine = bone(hip, 'spine', 0, 549),
    chest = bone(spine, 'ribs', 0, 411)
  const neck = bone(chest, 'neck', 0, 269),
    head = bone(neck, 'head', 0, 196)
  const positions = [],
    index = [],
    skinIndex = [],
    skinWeight = [],
    texCoords = [],
    profileCoords = [],
    faceCoords = [],
    details = [],
    mixSide = [],
    parts = []
  const limbs = []
  const cx = f ? 272 : 263,
    rx = f ? 755 : 763
  function weights(chain, y) {
    let a = chain[0][0],
      b = a,
      w = 0
    for (let i = 1; i < chain.length; i++) {
      const [next, center, width] = chain[i]
      if (y < center - width) break
      a = chain[i - 1][0]
      b = next
      w = smooth(y, center - width, center + width)
    }
    skinIndex.push(a.userData.index, b.userData.index, 0, 0)
    skinWeight.push(1 - w, w, 0, 0)
  }
  function vertex(kind, side, point, c, chain) {
    const v = world(point.x, point.y, point.z)
    positions.push(v.x, v.y, v.z)
    texCoords.push(
      (cx + point.tx) / 1024,
      1 - point.ty / 1536,
      (rx - point.bx) / 1024,
      1 - point.by / 1536,
    )
    profileCoords.push(
      (point.u ?? 0) / 1254,
      1 - (point.v ?? 0) / 1254,
      point.mix ?? 0,
    )
    faceCoords.push(
      (point.portraitX ?? 0) / 1536,
      1 - (point.portraitY ?? 0) / 1024,
      point.faceMix ?? 0,
    )
    details.push(
      point.digit ?? 0,
      point.outward ?? 0,
      point.t ?? 0,
      point.bias ?? 0,
    )
    mixSide.push(point.facing ?? c)
    parts.push([kind, side, point.y, point.x, c])
    weights(chain, point.y)
    return parts.length - 1
  }
  // Each loft is closed in the radial direction. Evaluate front/back UVs at
  // every ring, preserving the resting texture as the skeleton moves.
  function loft(kind, side, rows, chain, steps, segments = 48, detail = null) {
    const start = positions.length / 3
    for (let i = 0; i <= steps; i++) {
      const y = T.MathUtils.lerp(rows[0][0], rows.at(-1)[0], i / steps)
      const [, center, radius, depth, z0] = section(rows, y)
      for (let j = 0; j < segments; j++) {
        const a = (j / segments) * Math.PI * 2,
          s = Math.sin(a),
          c = Math.cos(a)
        const x = (side || 1) * center + radius * s
        const point = { x, y, z: z0 + depth * c, tx: x, ty: y, bx: x, by: y }
        if (detail) detail(point, c, s, side, center, radius)
        vertex(kind, side, point, c, chain)
        if (i === 0) continue
        const A = start + (i - 1) * segments + j,
          B = start + (i - 1) * segments + ((j + 1) % segments)
        index.push(A, A + segments, B, B, A + segments, B + segments)
      }
    }
    return { start, count: segments, last: start + steps * segments }
  }

  const bodyChain = [[neck], [chest, 272, 51], [spine, 476, 97], [hip, 603, 76]]
  const trunk = f
    ? [
        [258, 0, 44, 51, -6],
        [278, 0, 70, 57, -7],
        [301, 0, 126, 65, -6],
        [340, 0, 128, 82, -1],
        [387, 0, 114, 105, 9],
        [417, 0, 108, 108, 9],
        [459, 0, 96, 92, 2],
        [491, 0, 89, 81, -2],
        [530, 0, 83, 75, -3],
        [568, 0, 97, 80, 0],
        [620, 0, 116, 90, -4],
        [667, 0, 130, 104, -8],
        [710, 0, 134, 102, -10],
        [744, 0, 101, 86, -12],
        [761, 0, 22, 56, -10],
        [765, 0, 1, 1, -8],
      ]
    : [
        [240, 0, 53, 54, -8],
        [260, 0, 82, 65, -7],
        [288, 0, 138, 79, -5],
        [322, 0, 149, 95, -3],
        [377, 0, 143, 106, 4],
        [404, 0, 132, 107, 4],
        [438, 0, 126, 102, 2],
        [479, 0, 115, 94, -3],
        [523, 0, 106, 84, -3],
        [571, 0, 112, 87, 2],
        [620, 0, 110, 86, 0],
        [662, 0, 124, 93, -3],
        [708, 0, 133, 100, -7],
        [741, 0, 124, 96, -10],
        [775, 0, 48, 72, -12],
        [786, 0, 1, 1, -7],
      ]
  const collarRing = loft('core', 0, trunk, bodyChain, 138, 88, (p, c, s) => {
    const x = Math.abs(p.x),
      y = p.y
    const pec =
      bell(x - (f ? 51 : 66), f ? 39 : 53) * bell(y - (f ? 410 : 399), 48)
    const abs =
      bell(x - 37, 30) *
      bell(y - 509, 90) *
      (0.68 + 0.32 * Math.cos((y - 463) * 0.119))
    p.z +=
      Math.max(0, c) *
      ((f ? 20 : 10) * pec +
        abs * (f ? 3 : 8) -
        bell(x, 13) * bell(y - 410, 65) * 10)
    p.z += Math.min(0, c) * 8 * bell(x - 60, 50) * bell(y - 361, 75)
    const taper = smooth(y, 610, 740)
    p.tx *= 0.951 - 0.14 * taper - 0.06 * bell(y - 567, 62)
    p.bx *= 0.931 - 0.14 * taper - 0.055 * bell(y - 564, 62)
    const edge = 1 - smooth(y, 286, 342)
    p.ty += edge * 14
    p.by += edge * 18
    const under = 1 - smooth(y, f ? 226 : 185, f ? 263 : 228)
    p.ty = Math.max(p.ty, f ? 242 : 222)
    p.by = Math.max(p.by, f ? 205 : 176)
    p.tx *= 1 - 0.3 * under
    p.bx *= 1 - 0.29 * under
    p.tx *= 1 - 0.1 * edge
    p.bx *= 1 - 0.12 * edge
  })

  const headChain = [[head], [neck, f ? 235 : 216, 28], [chest, 272, 51]]
  addHead(
    f,
    collarRing,
    (p) => vertex(p.neck ? 'core' : 'head', 0, p, p.facing, headChain),
    index,
  )
  if (f)
    loft(
      'head',
      0,
      [
        [32, 0, 1, 1, -45],
        [38, 0, 25, 26, -45],
        [54, 0, 38, 37, -46],
        [78, 0, 34, 32, -52],
        [99, 0, 1, 1, -50],
      ],
      [[head]],
      32,
      48,
      (p, c, s) => {
        p.tx = s * 18
        p.bx = s * 22
        p.ty = Math.max(43, p.y)
        p.by = Math.max(43, p.y)
        p.u = 750 + 2.5 * (p.z + 46)
        p.v = 36 + (p.y - 32) * 2.2
        p.mix = smooth(Math.abs(s), 0.26, 0.75)
      },
    )
  for (const side of [-1, 1]) {
    const shoulder = bone(
      chest,
      'upper arm ' + side,
      side * (f ? 131 : 145),
      338,
      -1,
    )
    const elbow = bone(
      shoulder,
      'forearm ' + side,
      side * (f ? 166 : 184),
      525,
      -10,
    )
    const hand = bone(
      elbow,
      'wrist ' + side,
      side * (f ? 205 : 217),
      f ? 703 : 693,
      f ? 21 : 29,
    )
    const thigh = bone(hip, 'thigh ' + side, side * 71, 705, -5)
    const knee = bone(thigh, 'lower leg ' + side, side * 100, 1000, 4)
    const foot = bone(knee, 'foot ' + side, side * 114, 1314, -23)
    limbs.push({ side, shoulder, elbow, hand, thigh, knee, foot })
    const armChain = [
      [chest],
      [shoulder, 338, 57],
      [elbow, 526, 36],
      [hand, f ? 703 : 693, 20],
    ]
    const upper = f
      ? [
          [292, 116, 2, 2, -2],
          [303, 126, 22, 35, 0],
          [335, 133, 34, 56, 2],
          [377, 135, 34, 54, 0],
          [409, 139, 31, 48, 0],
          [456, 151, 28, 44, -3],
          [495, 154, 25, 38, -8],
          [522, 161, 25, 33, -11],
          [547, 168, 31, 38, -8],
          [582, 177, 29, 37, -3],
          [631, 191, 21, 29, 7],
        ]
      : [
          [284, 119, 1, 1, -5],
          [300, 142, 31, 46, -3],
          [325, 151, 40, 61, -2],
          [370, 155, 42, 63, -3],
          [399, 157, 37, 56, 1],
          [439, 169, 42, 57, 2],
          [475, 175, 36, 50, -4],
          [511, 181, 30, 39, -11],
          [531, 188, 36, 40, -8],
          [572, 194, 37, 44, 2],
          [614, 205, 30, 35, 12],
        ]
    const w = f ? 205 : 217,
      h = f ? 703 : 693,
      zHand = f ? 21 : 29
    upper.push([h - 6, w, f ? 14.5 : 19, f ? 20 : 24, zHand])
    const cuff = loft(
      'arm',
      side,
      upper,
      armChain,
      154,
      64,
      (p, c, s, d, u, r) => {
        const shoulder = 1 - smooth(p.y, 311, 423)
        const hand = smooth(p.y, h - 78, h + 8)
        // Keep projections inside the lit skin, away from the silhouette in
        // the reference plates. Both hands share the same wrist skin sample.
        const sample = u - shoulder * (f ? 5 : 4)
        p.tx =
          d * sample +
          s * r * (0.65 - shoulder * 0.21 - 0.18 * bell(p.y - 481, 60))
        p.bx =
          d * (sample - 5 + 2 * bell(p.y - 478, 55)) +
          s * r * (0.46 - shoulder * 0.08)
        p.ty += 35 * (1 - smooth(p.y, 296, 392))
        p.by += 42 * (1 - smooth(p.y, 296, 414))
        p.z += c * 4 * bell(p.y - 435, 35) * bell(s, 0.4)
        if (hand) {
          p.tx = T.MathUtils.lerp(p.tx, d * (f ? 194 : 209) + s * 6, hand)
          p.bx = T.MathUtils.lerp(p.bx, d * (f ? 192 : 209) + s * 7, hand)
          p.ty = T.MathUtils.lerp(p.ty, 638 + (p.y - h) * 0.245, hand)
          p.by = p.ty
          p.bias = 0.05 * hand
        }
      },
    )
    addHand(
      f,
      side,
      { start: cuff.last, count: cuff.count },
      (p) => vertex('palm', side, p, p.facing, armChain),
      index,
    )
    const legChain = [
      [hip],
      [thigh, 733, 65],
      [knee, 995, 50],
      [foot, 1314, 25],
    ]
    const leg = f
      ? [
          [604, 54, 2, 2, -1],
          [637, 59, 53, 62, -4],
          [680, 65, 68, 92, -7],
          [729, 68, 76, 101, -9],
          [776, 75, 74, 94, 0],
          [822, 78, 70, 83, 7],
          [903, 82, 56, 66, 10],
          [970, 85, 46, 50, 4],
          [1008, 86, 44, 48, 6],
          [1052, 94, 36, 43, -1],
          [1113, 104, 43, 56, -16],
          [1157, 108, 43, 54, -26],
          [1223, 111, 32, 42, -30],
          [1303, 116, 22, 32, -25],
          [1356, 117, 23, 31, -23],
          [1379, 117, 23, 33, -20],
          [1402, 117, 1, 1, -22],
        ]
      : [
          [619, 53, 1, 2, 0],
          [656, 60, 57, 62, -3],
          [702, 65, 69, 92, -4],
          [752, 73, 76, 97, -6],
          [803, 78, 73, 94, 4],
          [871, 85, 66, 84, 10],
          [930, 86, 56, 69, 10],
          [970, 88, 47, 57, 8],
          [1003, 91, 43, 52, 10],
          [1039, 97, 40, 47, 4],
          [1090, 105, 47, 55, -10],
          [1147, 110, 47, 56, -22],
          [1224, 113, 34, 42, -28],
          [1293, 113, 24, 32, -28],
          [1328, 113, 26, 34, -23],
          [1352, 114, 26, 36, -20],
          [1382, 114, 1, 1, -17],
        ]
    loft('leg', side, leg, legChain, 144, 60, (p, c, s, d, u, r) => {
      const cap = smooth(p.y, 650, 751)
      p.tx = d * u + s * r * (0.69 + cap * 0.1 - 0.18 * bell(p.y - 1015, 72))
      p.bx = d * u + s * r * (0.69 + cap * 0.07 - 0.17 * bell(p.y - 1015, 75))
      p.by = p.y + (f ? 8 : 0)
      const ankle = smooth(p.y, 1190, 1290)
      p.bx = T.MathUtils.lerp(p.bx, d * (f ? 116 : 111) + s * 12, ankle)
      p.tx = T.MathUtils.lerp(p.tx, d * (f ? 116 : 113) + s * 13, ankle)
      p.ty = p.y - Math.max(0, p.y - (f ? 1326 : 1260)) * 0.67
      p.by = p.by - Math.max(0, p.by - (f ? 1339 : 1280)) * 0.69
      p.z += bell(p.y - 1123, 67) * Math.min(0, c) * (4 + 5 * d * s)
      p.x += d * 2.5 * bell(p.y - 1321, 12) * s * s
      p.bias = 0.2 * smooth(p.y, bottom - 100, bottom - 74)
      p.z +=
        Math.max(c, 0) *
        (5 * bell(p.y - 996, 31) * bell(s, 0.55) +
          5 * bell(p.y - 835, 80) * bell(s, 0.63))
    })
    // Longitudinal sections follow the shoe from heel to toe. The outsole
    // sweeps up at both ends. Cross-sections are flatter than the ankle.
    const shoe = f ? 117 : 114
    // z, width, top height, bottom height, top pixel, bottom pixel
    const sections = [
      [-84, 0.4, 19, 18, 1120, 1122],
      [-81, 16, 45, 9, 1035, 1170],
      [-76, 25, 67, 4, 953, 1186],
      [-67, 31, 85, 1, 873, 1198],
      [-58, 33, 87, 0, 863, 1201],
      [-47, 34, 78, 0, 897, 1202],
      [-33, 34, 69, 0, 933, 1200],
      [-17, 34, 71, 0, 926, 1200],
      [-7, 34, 83, 0, 887, 1200],
      [2, 35, 97, 0, 812, 1200],
      [9, 36, 100, 0, 795, 1200],
      [25, 37, 88, 0, 841, 1201],
      [45, 39, 76, 0, 888, 1201],
      [64, 43, 63, 0, 951, 1200],
      [79, 44, 54, 1, 987, 1192],
      [99, 43, 51, 4, 1003, 1176],
      [119, 39, 48, 8, 1009, 1144],
      [132, 27, 43, 15, 1021, 1110],
      [138, 14, 38, 22, 1034, 1093],
      [140, 0.4, 30, 29, 1055, 1059],
    ]
    const shoeRows = sections.map(([z, r, top, low]) => [
      z,
      shoe,
      r,
      (top - low) / 2,
      (top + low) / 2,
    ])
    const flat = (x) => Math.sign(x) * Math.pow(Math.abs(x), 0.64)
    loft('shoe', side, shoeRows, [[foot]], 106, 64, (p, c, s, d, u, r) => {
      const z = p.y
      const [, , high, low, topPixel, basePixel] = section(sections, z)
      const v = 0.5 + 0.5 * flat(c)
      const height = low + v * (high - low)
      p.y = bottom - height
      p.z = z
      const toe = smooth(z, -42, 125)
      p.x = (shoe + toe * 13) * d + r * flat(s)
      p.u = T.MathUtils.clamp(157 + (z + 84) * 4.2, 184, 1090)
      p.v = T.MathUtils.lerp(basePixel, topPixel, v)
      p.facing = z < -40 ? -1 : 1
      p.tx = (f ? 130 : 129) * d + s * r * 0.71
      p.bx = (f ? 117 : 114) * d + s * r * 0.66
      p.ty = bottom - (25 + 62 * (1 - toe)) * v - 18
      p.by = bottom - 22 - v * 41
      // Frontal lace detail on the upper. The sole and side panel share
      // a single lateral chart with no front/back fade at the ankle.
      p.mix =
        1 -
        (1 - smooth(0.28, 0.89, Math.abs(s))) *
          smooth(0.4, 0.87, c) *
          smooth(-8, 38, z) *
          0.97
      p.mix *= 1 - 0.98 * (1 - smooth(-84, -68, z)) * smooth(13, 23, height)
      if (f) p.bias = 0.77 * (1 - smooth(12, 25, height))
    })
  }

  const geometry = new T.BufferGeometry()
  geometry.setIndex(index)
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('atlasUV', new T.Float32BufferAttribute(texCoords, 4))
  geometry.setAttribute(
    'profileUV',
    new T.Float32BufferAttribute(profileCoords, 3),
  )
  geometry.setAttribute('faceUV', new T.Float32BufferAttribute(faceCoords, 3))
  geometry.setAttribute('detail', new T.Float32BufferAttribute(details, 4))
  geometry.setAttribute('facing', new T.Float32BufferAttribute(mixSide, 1))
  geometry.setAttribute('skinIndex', new T.Uint16BufferAttribute(skinIndex, 4))
  geometry.setAttribute(
    'skinWeight',
    new T.Float32BufferAttribute(skinWeight, 4),
  )
  geometry.computeVertexNormals()
  const material = new T.ShaderMaterial({
    uniforms: {
      art: { value: tex },
      profile: { value: profile },
      portrait: { value: faces },
      hands: { value: hands },
      targetPoint: { value: new T.Vector3(0, -3, 0) },
    },
    vertexShader: `
     #include <common>
     #include <skinning_pars_vertex>
     attribute vec3 faceUV; attribute vec3 profileUV; attribute vec4 detail; attribute vec4 atlasUV; attribute float facing;
     varying vec3 uvFace; varying vec3 uvProfile; varying vec4 surface; varying vec4 coords; varying float side; varying vec3 norm; varying vec3 rest;
     void main(){
       vec3 objectNormal=normal;
       vec3 transformed=position;
       #include <skinbase_vertex>
       #include <skinnormal_vertex>
       #include <skinning_vertex>
       norm=normalMatrix*objectNormal;
       uvFace=faceUV;uvProfile=profileUV;surface=detail;coords=atlasUV;side=facing;rest=position;
       gl_Position=projectionMatrix*modelViewMatrix*vec4(transformed,1.);
     }`,
    fragmentShader: `
     uniform sampler2D hands; uniform sampler2D portrait; uniform sampler2D profile; uniform sampler2D art; uniform vec3 targetPoint;
     varying vec3 uvFace; varying vec3 uvProfile; varying vec4 surface; varying vec4 coords; varying float side; varying vec3 norm; varying vec3 rest;
     void main(){
       vec3 n=normalize(norm);
       vec3 a=texture2D(art,coords.xy).rgb,b=texture2D(art,coords.zw).rgb;
       vec3 col=mix(b,a,smoothstep(-.28,.28,side));
       vec3 original=col;
       vec3 flank=texture2D(profile,uvProfile.xy).rgb;
       col=mix(col,flank,uvProfile.z);
       col=mix(col,texture2D(portrait,uvFace.xy).rgb,uvFace.z);
       float light=.68+.38*max(0.,dot(n,normalize(vec3(-.4,.61,.74))));
       if(surface.x>.5){
         vec3 dorsal=texture2D(hands,uvProfile.xy).rgb;
         vec3 palm=texture2D(hands,uvFace.xy).rgb;
         vec3 skin=mix(palm*vec3(.92,.87,.81),dorsal*vec3(1.21,1.35,1.51),uvFace.z);
         float bleed=smoothstep(.73,.87,skin.g/max(.001,skin.r))*smoothstep(.38,.54,skin.b);
         skin=mix(skin,original,bleed);
         skin*=mix(1.,1.12,surface.y);
         float web=smoothstep(.18,.47,abs(surface.z-.5));
         col=mix(original,skin,.83*uvProfile.z*web);
         light=mix(light,.59+.49*max(0.,dot(n,normalize(vec3(-.46,.43,.77)))),uvProfile.z);
       }
       if(surface.x<-.5) col=mix(col,vec3(.052,.009,.007),surface.z);
       col*=1.-surface.w;
       float rim=pow(1.-clamp(n.z,0.,1.),3.);
       float edge=surface.x<-.5?.26:1.;
       col=col*light+edge*(rim*vec3(.071,.13,.24)+.024*pow(max(0.,n.y),8.));
       float d=distance(rest,targetPoint);
       vec3 gold=mix(vec3(1.,.47,.018),vec3(1.,.95,.74),smoothstep(.012,.016,d));
       col=mix(col,vec3(1.,.33,.015),.24*(1.-smoothstep(.019,.046,d)));
       col=mix(col,gold,1.-smoothstep(.018,.022,d));
       gl_FragColor=vec4(col,1.);
       #include <colorspace_fragment>
     }`,
  })
  const mesh = new T.SkinnedMesh(geometry, material)
  mesh.add(hip)
  const skeleton = new T.Skeleton(bones)
  mesh.bind(skeleton)
  mesh.frustumCulled = false
  function animate(t, a, exercise = -1, seconds = 0) {
    // Left and right ankle anchors are fixed. A small shift of the pelvis
    // is balanced by hip/knee rotations and a counter-rotation in the chest.
    const shift =
      a * (0.74 * Math.sin(0.59 * t) + 0.26 * Math.sin(0.92 * t + 1.6))
    const breath = a * Math.sin(1.42 * t)
    const glance =
      a * Math.sin(0.67 * t + 0.9) * (0.45 + 0.55 * Math.sin(0.37 * t))
    hip.position.copy(hip.userData.rest)
    hip.position.x += 0.028 * shift
    hip.position.y -= 0.0013 * shift * shift
    hip.rotation.z = 0.012 * shift
    spine.rotation.z = 0.032 * shift
    chest.rotation.set(-0.009 * breath, 0.055 * shift, -0.033 * shift)
    chest.scale.set(1 + 0.01 * breath, 1 + 0.008 * breath, 1 + 0.023 * breath)
    neck.rotation.y = 0.044 * glance
    head.rotation.set(
      0.037 * glance - 0.018 * breath,
      0.18 * glance,
      -0.032 * shift,
    )
    const phase = 0.5 - 0.5 * Math.cos((seconds * Math.PI) / 3)
    if (exercise === 2)
      head.rotation.y = 0.52 * Math.sin((seconds * Math.PI) / 4)
    if (exercise === 3)
      chest.scale.set(1 + 0.035 * phase, 1 + 0.012 * phase, 1 + 0.09 * phase)
    for (const { side, shoulder, elbow, hand, thigh, knee, foot } of limbs) {
      shoulder.rotation.set(
        0.028 * side * shift + 0.019 * breath,
        0,
        side * 0.018 * breath - 0.024 * shift,
      )
      elbow.rotation.x = -0.026 * breath - 0.025 * side * shift
      if (exercise === 0 || exercise === 4)
        elbow.rotation.x = -(exercise === 4 ? 1.67 : 1.35) * phase
      if (exercise === 1) shoulder.rotation.z = side * 0.98 * phase
      if (exercise === 5) {
        shoulder.rotation.z = side * 0.28 * phase
        shoulder.rotation.x = 0.36 * phase
      }
      hand.rotation.z = 0.029 * side * glance
      const angle = (-0.028 * shift) / (unit * (1314 - 705))
      thigh.rotation.z = angle - hip.rotation.z
      knee.rotation.z = 0
      foot.rotation.z = -angle
      hip.updateMatrixWorld(true)
      const delta = foot.userData.point
        .clone()
        .sub(foot.getWorldPosition(new T.Vector3()))
      foot.position.add(
        delta.applyQuaternion(
          knee.getWorldQuaternion(new T.Quaternion()).invert(),
        ),
      )
    }
    mesh.updateMatrixWorld(true)
    mesh.boundingSphere = null
  }
  // Focus the posed avatar itself. The anatomical layer uses a different
  // resting hand pose and its bounding boxes do not track idle motion.
  function focusBounds(key) {
    const head = key === 'skull' || key === 'mandible'
    const side = key === 'hand_l' ? 1 : key === 'hand_r' ? -1 : 0
    if (!head && !side) return null
    const box = new T.Box3(),
      v = new T.Vector3()
    mesh.updateMatrixWorld(true)
    for (let i = 0; i < parts.length; i++) {
      const [kind, d] = parts[i]
      if (head ? kind === 'head' : kind === 'palm' && d === side) {
        box.expandByPoint(
          mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld),
        )
      }
    }
    return box.isEmpty() ? null : box
  }
  let markedKey
  function syncMark(key) {
    if (key !== markedKey) {
      markedKey = null
      material.uniforms.targetPoint.value.set(0, -3, 0)
    }
  }
  function mark(hit, key) {
    markedKey = key
    const p = material.uniforms.targetPoint.value.set(0, 0, 0)
    // Interpolate in the bind pose so the point follows the surface during movement.
    for (const [i, index] of [hit.face.a, hit.face.b, hit.face.c].entries())
      p.addScaledVector(
        new T.Vector3().fromBufferAttribute(
          geometry.attributes.position,
          index,
        ),
        hit.barycoord.getComponent(i),
      )
  }
  function pick(hit) {
    const [kind, d, y, x, c] = parts[hit.face.a]
    const suf = (d || x) < 0 ? '_r' : '_l'
    if (kind === 'head')
      return y > (f ? 202 : 182) && c > 0.19 ? 'mandible' : 'skull'
    if (kind === 'arm' && y > (f ? 703 : 693)) return 'hand' + suf
    if (kind === 'arm')
      return (
        (y < 388
          ? 'deltoid'
          : y < 497
            ? 'upper_arm_muscles'
            : y < 550
              ? 'elbow'
              : y < 670
                ? 'forearm_muscles'
                : 'wrist') + suf
      )
    if (kind === 'palm') return 'hand' + suf
    if (kind === 'shoe') return 'foot' + suf
    if (kind === 'leg')
      return (
        (y < 763
          ? c < 0
            ? 'gluteal'
            : 'hip'
          : y < 948
            ? c < 0
              ? 'hamstrings'
              : 'quadriceps'
            : y < 1036
              ? 'knee'
              : y < 1270
                ? c < 0
                  ? 'calf'
                  : 'shin_muscles'
                : 'ankle') + suf
      )
    if (y < 279) return 'neck_muscles' + suf
    if (y < 458) return (c < 0 ? 'trapezius' : 'chest_muscles') + suf
    if (y < 622) return c < 0 ? 'spine_lumbar' : 'abdominal_muscles'
    return 'pelvis'
  }
  return {
    mesh,
    animate,
    pick,
    focusBounds,
    syncMark,
    mark,
    release() {
      tex.dispose()
      profile.dispose()
      faces.dispose()
      hands.dispose()
      skeleton.dispose()
    },
  }
}
