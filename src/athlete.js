// Sports avatars. Independent articulated 3D surfaces in anatomical coordinates.
// Section rows: height from crown in texture units, lateral centre, transverse
// and sagittal radii, depth offset. The texture is static in the rest pose.
import * as T from 'three'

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
  const f = sex === 'female'
  // Direct background URLs also support multi-megabyte embedded offline images.
  const map = document.getElementById('map')
  map.dataset.sex = sex
  const url = getComputedStyle(map).backgroundImage
    .trim()
    .replace(/^url\(["']?|["']?\)$/g, '')
  const tex = await new T.TextureLoader().loadAsync(url)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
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
        const v = world(point.x, point.y, point.z)
        positions.push(v.x, v.y, v.z)
        texCoords.push(
          (cx + point.tx) / 1024,
          1 - point.ty / 1536,
          (rx - point.bx) / 1024,
          1 - point.by / 1536,
        )
        mixSide.push(c)
        parts.push([kind, side, point.y, point.x, c])
        weights(chain, point.y)
        if (i === 0) continue
        const A = start + (i - 1) * segments + j,
          B = start + (i - 1) * segments + ((j + 1) % segments)
        index.push(A, A + segments, B, B, A + segments, B + segments)
      }
    }
  }

  const bodyChain = [[neck], [chest, 272, 51], [spine, 476, 97], [hip, 603, 76]]
  const trunk = f
    ? [
        [166, 0, 28, 37, -6],
        [216, 0, 39, 47, -7],
        [256, 0, 43, 50, -6],
        [278, 0, 70, 57, -7],
        [301, 0, 126, 65, -6],
        [340, 0, 128, 82, -1],
        [387, 0, 114, 105, 9],
        [422, 0, 108, 111, 12],
        [461, 0, 96, 89, 1],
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
        [145, 0, 30, 46, -5],
        [199, 0, 48, 51, -9],
        [237, 0, 52, 53, -8],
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
  loft('core', 0, trunk, bodyChain, 138, 88, (p, c, s) => {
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
    p.tx *= 0.971 - 0.15 * taper
    p.bx *= 0.96 - 0.14 * taper
    const edge = 1 - smooth(y, 286, 342)
    p.ty += edge * 14
    p.by += edge * 18
    p.tx *= 1 - 0.1 * edge
    p.bx *= 1 - 0.12 * edge
  })

  const skull = f
    ? [
        [59, 0, 2, 3, -12],
        [68, 0, 33, 47, -14],
        [89, 0, 54, 67, -11],
        [120, 0, 62, 78, -6],
        [150, 0, 60, 80, -4],
        [180, 0, 54, 72, -1],
        [204, 0, 48, 58, 10],
        [223, 0, 34, 35, 29],
        [236, 0, 14, 18, 43],
        [238, 0, 1, 1, 43],
      ]
    : [
        [34, 0, 1, 2, -12],
        [45, 0, 38, 46, -11],
        [68, 0, 56, 71, -9],
        [94, 0, 61, 80, -6],
        [128, 0, 57, 82, -5],
        [153, 0, 56, 76, -1],
        [183, 0, 50, 61, 9],
        [200, 0, 43, 45, 25],
        [215, 0, 20, 24, 42],
        [219, 0, 1, 1, 46],
      ]
  loft('head', 0, skull, [[head]], 92, 112, (p, c, s) => {
    const x = Math.abs(p.x),
      y = p.y - (f ? 25 : 0)
    const face = Math.max(0, c)
    // Nasal bridge, orbital hollows, brow, chin and cheekbones.
    const relief =
      19 * bell(x, 10) * bell(y - 150, 13) +
      11 * bell(x, 7) * bell(y - 134, 22) -
      7 * bell(x - 25, 17) * bell(y - 126, 8) +
      6 * bell(x - 24, 21) * bell(y - 113, 8) +
      6 * bell(x - 32, 13) * bell(y - 145, 12) +
      6 * bell(x, 22) * bell(y - 177, 8) +
      6 * bell(x, 24) * bell(y - 204, 11)
    p.z += face * relief * 0.8 + 7 * smooth(y, 65, 145) + 4 * bell(y - 191, 21)
    p.tx *= 0.976
    p.bx *= 0.97
    p.ty = Math.max(p.ty, 39)
    p.by = Math.max(p.by, 40)
  })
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
      20,
      36,
      (p, c, s) => {
        p.tx = s * 18
        p.bx = s * 22
        p.ty = Math.max(40, p.y)
        p.by = Math.max(39, p.y)
      },
    )
  for (const side of [-1, 1]) {
    const e = f ? 173 : 155
    loft(
      'head',
      side,
      [
        [e - 23, 57, 1, 1, -4],
        [e - 17, 59, 8, 11, -7],
        [e - 3, 60, 8, 14, -6],
        [e + 14, 57, 8, 11, -3],
        [e + 22, 54, 1, 1, 0],
      ],
      [[head]],
      18,
      22,
      (p, c, s) => {
        p.tx = side * (56 + s * 3)
        p.bx = side * (53 + s * 3)
        p.ty = e + (p.y - e) * 0.61
        p.by = p.ty
      },
    )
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
    const hand = bone(elbow, 'wrist ' + side, side * (f ? 204 : 219), 695, 15)
    const thigh = bone(hip, 'thigh ' + side, side * 71, 705, -5)
    const knee = bone(thigh, 'lower leg ' + side, side * 100, 1000, 4)
    const foot = bone(knee, 'foot ' + side, side * 114, 1314, -23)
    limbs.push({ side, shoulder, elbow, hand, thigh, knee, foot })
    const armChain = [
      [chest],
      [shoulder, 338, 57],
      [elbow, 526, 36],
      [hand, 705, 20],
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
          [696, 205, 14, 21, 19],
          [721, 206, 16, 23, 23],
          [734, 206, 1, 1, 23],
        ]
      : [
          [283, 136, 1, 1, -5],
          [298, 143, 28, 42, -3],
          [325, 151, 40, 61, -2],
          [370, 155, 42, 63, -3],
          [399, 157, 37, 56, 1],
          [439, 169, 42, 57, 2],
          [475, 175, 36, 50, -4],
          [511, 181, 30, 39, -11],
          [531, 188, 36, 40, -8],
          [572, 194, 37, 44, 2],
          [614, 205, 30, 35, 12],
          [682, 216, 19, 27, 26],
          [706, 217, 20, 25, 31],
          [731, 217, 1, 1, 31],
        ]
    loft('arm', side, upper, armChain, 95, 48, (p, c, s, d, u, r) => {
      p.tx = d * u + s * r * 0.84
      p.bx = d * (u - (f ? 3 : 1)) + s * r * 0.73
      p.ty += 25 * (1 - smooth(p.y, 296, 341))
      p.by += 30 * (1 - smooth(p.y, 296, 347))
      p.z += c * 4 * bell(p.y - 435, 35) * bell(s, 0.4)
    })
    const w = f ? 206 : 217,
      h = f ? 703 : 693
    loft(
      'palm',
      side,
      [
        [h - 14, w, 3, 7, 22],
        [h, w, 15, 22, 23],
        [h + 28, w, 21, 31, 23],
        [h + 62, w, 19, 34, 23],
        [h + 84, w - 1, 3, 11, 19],
      ],
      [[hand]],
      23,
      30,
      (p, c, s, d) => {
        p.tx = d * w + s * 12
        p.bx = d * w + s * 11
      },
    )
    for (let i = 0; i < 5; i++) {
      const thumb = i === 4,
        a = thumb ? w - 12 : w + 10 - i * 4,
        z = thumb ? 46 : i * 15
      const start = h + (thumb ? 29 : 56),
        end = h + [127, 143, 154, 144, 107][i]
      const r = thumb ? 8 : 7.15
      loft(
        'palm',
        side,
        [
          [start, a, 3, 3, z],
          [start + 13, a, r, r + 1, z],
          [end - 39, a - (thumb ? 12 : 3), r, r, z + 3],
          [end - 9, a - (thumb ? 16 : 8), r * 0.78, r * 0.83, z + 8],
          [end, a - (thumb ? 17 : 9), 0.5, 0.5, z + 9],
        ],
        [[hand]],
        19,
        14,
        (p, c, s, d) => {
          p.tx = d * (w + 1 + s * 4)
          p.bx = d * (w - 1 + s * 4)
          p.ty = h + 24 + Math.min(23, (p.ty - start) * 0.28)
          p.by = p.ty
        },
      )
    }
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
          [1356, 117, 21, 30, -23],
          [1371, 117, 1, 1, -22],
        ]
      : [
          [619, 53, 1, 2, 0],
          [656, 60, 57, 62, -3],
          [702, 65, 69, 92, -4],
          [752, 73, 76, 97, -6],
          [803, 78, 73, 94, 4],
          [871, 85, 66, 84, 10],
          [930, 86, 56, 69, 10],
          [974, 88, 45, 54, 7],
          [1008, 90, 42, 50, 10],
          [1050, 98, 38, 44, 0],
          [1102, 106, 48, 58, -19],
          [1151, 111, 47, 56, -28],
          [1224, 113, 34, 42, -32],
          [1293, 113, 22, 33, -29],
          [1341, 113, 25, 32, -19],
          [1365, 113, 1, 1, -17],
        ]
    loft('leg', side, leg, legChain, 144, 60, (p, c, s, d, u, r) => {
      const cap = smooth(p.y, 650, 751)
      p.tx = d * u + s * r * (0.7 + cap * 0.17)
      p.bx = d * u + s * r * (0.71 + cap * 0.11)
      p.by = p.y + (f ? 8 : 0)
      p.z +=
        Math.max(c, 0) *
        (8 * bell(p.y - 990, 30) * bell(s, 0.55) +
          5 * bell(p.y - 835, 80) * bell(s, 0.63))
    })
    const shoe = f ? 117 : 114
    loft(
      'shoe',
      side,
      [
        [bottom - 110, shoe, 2, 1, -14],
        [bottom - 95, shoe, 24, 29, -20],
        [bottom - 81, shoe, 31, 49, -24],
        [bottom - 61, shoe, 33, 65, -13],
        [bottom - 42, shoe + 3, 39, 97, 17],
        [bottom - 30, shoe + 5, 43, 108, 23],
        [bottom - 11, shoe + 5, 43, 111, 23],
        [bottom - 3, shoe + 5, 41, 107, 23],
        [bottom, shoe + 5, 0.1, 0.1, 20],
      ],
      [[foot]],
      39,
      44,
      (p, c, s, d, u, r) => {
        p.x += d * c * 9
        p.tx = d * u + s * r * 0.71
        p.bx = d * shoe + s * r * 0.64
        p.ty = Math.min(p.ty, bottom - 8)
        p.by = Math.min(p.by, bottom - 10)
      },
    )
  }

  const geometry = new T.BufferGeometry()
  geometry.setIndex(index)
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('atlasUV', new T.Float32BufferAttribute(texCoords, 4))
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
      targetPoint: { value: new T.Vector3(0, -3, 0) },
    },
    vertexShader: `
     #include <common>
     #include <skinning_pars_vertex>
     attribute vec4 atlasUV; attribute float facing;
     varying vec4 coords; varying float side; varying vec3 norm; varying vec3 rest;
     void main(){
       vec3 objectNormal=normal;
       vec3 transformed=position;
       #include <skinbase_vertex>
       #include <skinnormal_vertex>
       #include <skinning_vertex>
       norm=normalMatrix*objectNormal;
       coords=atlasUV;side=facing;rest=position;
       gl_Position=projectionMatrix*modelViewMatrix*vec4(transformed,1.);
     }`,
    fragmentShader: `
     uniform sampler2D art; uniform vec3 targetPoint;
     varying vec4 coords; varying float side; varying vec3 norm; varying vec3 rest;
     void main(){
       vec3 n=normalize(norm);
       vec3 a=texture2D(art,coords.xy).rgb,b=texture2D(art,coords.zw).rgb;
       vec3 col=mix(b,a,smoothstep(-.28,.28,side));
       float light=.76+.30*max(0.,dot(n,normalize(vec3(-.4,.61,.74))));
       float rim=pow(1.-clamp(n.z,0.,1.),3.);
       col=col*light+rim*vec3(.071,.13,.24)+.024*pow(max(0.,n.y),8.);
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
  function animate(t, a) {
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
    for (const { side, shoulder, elbow, hand, thigh, knee, foot } of limbs) {
      shoulder.rotation.set(
        0.028 * side * shift + 0.019 * breath,
        0,
        side * 0.018 * breath - 0.024 * shift,
      )
      elbow.rotation.x = -0.026 * breath - 0.025 * side * shift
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
    if (kind === 'head') return y > 180 && c > 0 ? 'mandible' : 'skull'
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
    syncMark,
    mark,
    release() {
      tex.dispose()
      skeleton.dispose()
    },
  }
}
