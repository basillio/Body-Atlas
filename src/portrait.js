import * as T from 'three'
import { material } from './render'
import ear from './auricle.json'
import { refine } from './surface'

// Mirrors the cut planes used in the head shader for pointer picking.
export function clipped(p, female, open) {
  const x = Math.abs(p.x) * 1000,
    z = p.z * 1000,
    y = (female ? 1620 : 1719) - p.y * 1000
  const t = T.MathUtils.smoothstep(y, 114, 175)
  if (
    y + (female ? 17 + 2 * t : 0) >
    Math.max(213, 237 + 0.22 * z - 0.31 * (x - 30))
  )
    return true
  const a = z + (female ? 9 : 22),
    b = y - (female ? 56 : 68) + 0.115 * a
  return (
    open &&
    x > 36 &&
    Math.hypot(a / (female ? 69 : 81), b / (female ? 41 : 52)) < 1
  )
}

export function portrait(skin, female) {
  const top = female ? 1.62 : 1.719,
    parent = skin.parent
  const parts = []
  const face = skin.clone()
  face.geometry = skin.geometry.clone()
  const idx = face.geometry.index.array,
    take = [],
    pos = face.geometry.attributes.position
  for (let i = 0; i < idx.length; i += 3) {
    const y = pos.getY(idx[i]) * skin.scale.y + skin.position.y
    if (y > top - 0.255) take.push(idx[i], idx[i + 1], idx[i + 2])
  }
  face.geometry.setIndex(take)
  refine(face, 2, 0.37)
  // The surface rolls in under the neck muscle sheets instead of ending
  // in a straight, free edge at the bottom of the jaw.
  const attr = face.geometry.attributes.position
  for (let i = 0; i < attr.count; i++) {
    const x = attr.getX(i),
      y = attr.getY(i),
      z = attr.getZ(i)
    const t = (top - y) * 1000 + (female ? 18 : 0)
    const roll = T.MathUtils.smoothstep(
      t,
      166 + Math.max(0, z * 770),
      222 + Math.max(0, z * 690),
    )
    attr.setXYZ(i, x * (1 - 0.4 * roll), y, z - (z + 0.021) * 0.36 * roll)
  }
  face.geometry.computeVertexNormals()
  face.material = material(
    { system: 'muscles', key: 'face' },
    female,
    null,
    true,
  )
  face.userData = { key: 'skull', system: 'skeleton' }
  parent.add(face)
  // Lining of the cranium folded inwards. Seen through both temporal openings.
  const lining = face.clone()
  lining.geometry = face.geometry.clone()
  lining.material = material({ key: 'skull', color: '#77322c' }, female)
  lining.material.defines.LINING = 1
  lining.material.side = T.DoubleSide
  lining.userData = { key: 'skull', sectionOnly: true }
  parent.add(lining)
  parts.push(lining)

  function add(g, color, key, sectionOnly = false, iris = false) {
    const o = new T.Mesh(
      g,
      material({ key: iris ? 'iris' : key, color }, female),
    )
    o.userData = {
      key,
      sectionOnly,
      system: key === 'skull' ? 'skeleton' : 'organs',
    }
    parent.add(o)
    parts.push(o)
    return o
  }
  function ellipsoid(
    x,
    y,
    z,
    a,
    b,
    c,
    color,
    key = 'skull',
    section = false,
    iris = false,
  ) {
    const o = add(new T.SphereGeometry(1, 48, 36), color, key, section, iris)
    o.position.set(x * 0.001, top - y * 0.001, z * 0.001)
    o.scale.set(a * 0.001, b * 0.001, c * 0.001)
    return o
  }
  function path(points, radius, color, key, section = false) {
    const spline = new T.CatmullRomCurve3(
      points.map(
        ([x, y, z]) => new T.Vector3(x * 0.001, top - y * 0.001, z * 0.001),
      ),
    )
    return add(
      new T.TubeGeometry(spline, 54, radius * 0.001, 12, false),
      color,
      key,
      section,
    )
  }
  // Smooth transitions beneath the neck muscles when the head shell ends.
  const core = ellipsoid(
    0,
    female ? 205 : 233,
    female ? -24 : -28,
    female ? 34 : 40,
    92,
    female ? 31 : 40,
    '#842d27',
    'neck_muscles_r',
  )
  core.raycast = () => {}
  const floor = ellipsoid(
    0,
    female ? 183 : 201,
    female ? 27 : 22,
    female ? 32 : 35,
    21,
    37,
    '#98352d',
    'mandible',
  )
  core.material.defines.BASEFILL = 1
  floor.material.defines.BASEFILL = 1
  floor.rotation.x = 0.28
  floor.raycast = () => {}
  // Deep surfaces prevent seeing through the opposite temporal window.
  ellipsoid(
    0,
    female ? 57 : 66,
    female ? -9 : -22,
    32,
    female ? 45 : 55,
    female ? 73 : 85,
    '#521f29',
    'brain',
    true,
  )
  ellipsoid(
    0,
    female ? 166 : 184,
    female ? 79 : 75,
    17,
    6,
    5,
    '#4b131a',
    'mandible',
  )
  for (const side of [-1, 1]) {
    const suffix = side < 0 ? '_r' : '_l'
    ellipsoid(
      side * 31,
      female ? 105 : 122,
      female ? 58.3 : 52.3,
      16,
      13,
      13.8,
      '#faf6ec',
      'eye' + suffix,
      false,
      true,
    )
    if (!female) {
      const geom = new T.BufferGeometry()
      geom.setAttribute(
        'position',
        new T.Float32BufferAttribute(
          ear.out.map((v, i) => (i % 3 === 1 ? top - v * 0.001 : v * 0.001)),
          3,
        ),
      )
      geom.setIndex(ear.index)
      geom.computeVertexNormals()
      const pinna = add(geom, '#db8d75', 'skull')
      pinna.scale.x = side
      pinna.material.defines.PINNA = 1
      pinna.material.side = T.DoubleSide
    }
    // Surface relief of the sternocleidomastoid over the source muscle group.
    const sx = female ? 0.88 : 1,
      sy = female ? 0.925 : 1
    const strapPaths = [
      [
        [50, 131, -24],
        [54, 172, -21],
        [51, 220, -10],
        [43, 252, 9],
        [27, 290, 35],
        [13, 310, 41],
      ],
      [
        [41, 129, -41],
        [49, 164, -43],
        [50, 208, -44],
        [52, 244, -42],
        [57, 276, -35],
        [72, 311, -34],
      ],
      [
        [34, 132, -66],
        [47, 165, -60],
        [43, 215, -64],
        [46, 251, -64],
        [67, 288, -72],
        [99, 318, -72],
      ],
      [
        [41, 133, -44],
        [48, 169, -36],
        [48, 214, -28],
        [52, 245, -18],
        [66, 283, -17],
        [81, 307, -16],
      ],
    ]
    for (const [lane, control] of strapPaths.entries()) {
      const strap = new T.CatmullRomCurve3(
        control.map(
          ([x, y, z]) =>
            new T.Vector3(
              x * side * sx * 0.001,
              top - y * sy * 0.001,
              (z + (female ? 5 : 0)) * 0.001,
            ),
        ),
      )
      const sheet = new T.TubeGeometry(
          strap,
          48,
          lane === 0 ? 0.011 : lane === 3 ? 0.007 : 0.012,
          20,
          false,
        ),
        points = sheet.attributes.position
      for (let j = 0; j <= 48; j++) {
        let u = j / 48
        const center = strap.getPointAt(u)
        for (let k = 0; k < 21; k++) {
          const i = j * 21 + k,
            q = new T.Vector3().fromBufferAttribute(points, i).sub(center)
          q.x *= lane ? 0.88 : 0.69
          q.z *= lane ? 1.2 : 1.4
          q.multiplyScalar(
            0.055 + 0.97 * Math.pow(Math.sin(Math.PI * u), 0.56),
          ).add(center)
          points.setXYZ(i, q.x, q.y, q.z)
        }
      }
      sheet.computeVertexNormals()
      const band = add(sheet, '#c03426', 'neck_muscles' + suffix)
      band.userData.system = 'muscles'
      band.material = material(
        band.userData,
        female,
        new T.Box3().setFromObject(band),
      )
      band.material.defines.STRAP = 1
    }
    // Stylised vascular branches for the exposed lateral view only.
    const vessel = (pts, r, col, key) =>
      path(
        pts.map(([x, y, z]) => [
          x * side * (female ? 0.94 : 1),
          y * (female ? 0.916 : 1),
          z + (female ? 7 : 0),
        ]),
        r,
        col,
        key,
        true,
      )
    vessel(
      [
        [9, 335, 21],
        [22, 292, 18],
        [39, 267, 11],
        [47, 233, 12],
        [53, 209, 7],
        [57, 183, 3],
        [63, 154, 2],
      ],
      2.7,
      '#bf1625',
      'carotid' + suffix,
    )
    const vein = vessel(
      [
        [13, 330, 13],
        [29, 287, 13],
        [42, 257, 9],
        [51, 231, 6],
        [54, 200, 1],
        [61, 161, -4],
      ],
      3.1,
      '#285392',
      'veins_thorax',
    )
    vein.raycast = () => {}
    const branch = vessel(
      [
        [39, 303, -15],
        [51, 269, -13],
        [56, 244, -12],
        [57, 229, -14],
        [57, 219, -19],
        [54, 194, -23],
        [52, 170, -27],
      ],
      1.25,
      '#e5ad49',
      'neck_muscles' + suffix,
    )
    branch.raycast = () => {}
    const twig = vessel(
      [
        [42, 250, -12],
        [54, 229, -17],
        [58, 207, -24],
        [58, 186, -28],
        [58, 173, -23],
        [56, 159, -18],
      ],
      0.85,
      '#ffc45d',
      'neck_muscles' + suffix,
    )
    twig.raycast = () => {}
    vessel(
      [
        [53, 182, 2],
        [61, 171, 5],
        [66, 154, 7],
        [69, 138, 6],
        [69, 120, 9],
        [57, 111, 12],
      ],
      1.1,
      '#c22228',
      'arteries_head',
    )
    vessel(
      [
        [68, 139, 6],
        [69, 134, 17],
        [66, 131, 29],
        [60, 126, 39],
      ],
      0.81,
      '#be3033',
      'arteries_head',
    )
  }
  return { face, parts }
}
