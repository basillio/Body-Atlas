import { Vector3 } from 'three'

// Landmarks are picked on actual mesh surfaces, in the illustrated pose.
// [catalogue group, column, height within the bounding box, lateral offset in mm]
const front = [
  ['frontalis', 1, 0.5, 0],
  ['neck_muscles', -1, 0.32, 32],
  ['deltoid', 1, 0.55, 195],
  ['chest_muscles', -1, 0.55, 75],
  ['upper_arm_muscles', 1, 0.47, 226],
  ['abdominal_muscles', -1, 0.56, 29],
  ['forearm_muscles', 1, 0.57, 280],
  ['hand_muscles', -1, 0.31, 365],
  ['adductors', 1, 0.72, 41],
  ['quadriceps', -1, 0.47, 105],
  ['patella', 1, 0.53, 87],
  ['shin_muscles', -1, 0.57, 108],
  ['calf', 1, 0.59, 30],
  ['foot_muscles', 1, 0.5, 95],
]
const back = [
  ['neck_muscles', -1, 0.36, 46],
  ['trapezius', 1, 0.6, 50],
  ['deltoid', -1, 0.58, 189],
  ['upper_arm_muscles', 1, 0.42, 237],
  ['back_muscles', -1, 0.39, 52],
  ['forearm_muscles', 1, 0.58, 282],
  ['hand_muscles', -1, 0.38, 353],
  ['gluteal', 1, 0.73, 84],
  ['hamstrings', -1, 0.6, 86],
  ['adductors', 1, 0.63, 40],
  ['calf', 1, 0.56, 98],
  ['foot_muscles', -1, 0.58, 106],
]
function anchor(mesh, x, frac, dir) {
  const { box } = mesh.userData
  const y = box.min.y + (box.max.y - box.min.y) * frac
  const p = mesh.geometry.attributes.position
  const v = new Vector3(),
    best = new Vector3()
  let min = Infinity
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld)
    const value = (v.x - x) ** 2 + (v.y - y) ** 2 - 0.04 * dir * v.z
    if (value < min) {
      min = value
      best.copy(v)
    }
  }
  return best
}
export function projectLabels(map, camera, deg) {
  const side = Math.abs(deg) > 64 && Math.abs(deg) < 116
  const rear = Math.abs(deg) > 105,
    dir = rear ? -1 : 1
  return (rear ? back : front).flatMap(([base, column, fraction, offset]) => {
    if (base === 'frontalis') {
      const top = map.get('skin').userData.box.max.y
      const v = new Vector3(
        0,
        top - (top > 1.7 ? 0.078 : 0.061),
        0.077,
      ).project(camera)
      if (Math.abs(v.x) > 0.99 || Math.abs(v.y) > 0.99 || side) return []
      return [{ id: 'frontalis', column, x: (1 + v.x) / 2, y: (1 - v.y) / 2 }]
    }
    const sign = side ? Math.sign(deg) : column * dir
    const id =
      base === 'abdominal_muscles' ? base : base + (sign < 0 ? '_r' : '_l')
    const obj = map.get(id)
    if (!obj?.visible) return []
    const tag = dir + ':' + column
    const points = (obj.userData.landmarks ??= {})
    points[tag] ??= anchor(obj, sign * offset * 0.001, fraction, dir)
    const m = points[tag].clone().project(camera)
    if (Math.abs(m.x) > 0.99 || Math.abs(m.y) > 0.998 || m.z > 1 || m.z < -1)
      return []
    return [{ id, column, x: (1 + m.x) / 2, y: (1 - m.y) / 2 }]
  })
}

// Keep the DOM buttons stable during orbit, both for focus and for performance.
export function drawLabels(box, marks, records, lang, current) {
  const w = box.clientWidth,
    h = box.clientHeight
  if (!w || !h) return
  const gap = w < 440 ? 34 : 40
  const colWidth = Math.min(204, w * 0.264)
  const elements = Array.from(box.children).slice(1)
  const svg = box.firstElementChild
  const title = (m) =>
    m.id === 'frontalis'
      ? ['Лобная мышца', 'Лобовий м’яз'][lang]
      : records.get(m.id)?.title[lang] || ''
  const nodes = []
  for (const dir of [-1, 1]) {
    let group = marks.filter((m) => m.column === dir).sort((a, b) => a.y - b.y)
    const cap = Math.max(1, Math.floor((h - 12) / gap))
    if (group.length > cap)
      group = group.filter(
        (_, i) =>
          Math.floor((i * cap) / group.length) !==
          Math.floor(((i - 1) * cap) / group.length),
      )
    let y = -gap / 2
    for (const m of group) {
      const desired = (m.y - 0.5) * 1.1 * h + h / 2
      m.row = Math.max(gap / 2, y + gap, desired)
      y = m.row
    }
    y = h + gap / 2
    for (let i = group.length - 1; i >= 0; i--) {
      const m = group[i]
      m.row = Math.min(y - gap, m.row)
      y = m.row
    }
    nodes.push(...group)
  }

  const ns = 'http://www.w3.org/2000/svg'
  for (const [i, m] of nodes.entries()) {
    let button = elements[i]
    if (!button) {
      button = document.createElement('button')
      box.append(button)
    }
    const left = m.column < 0,
      txt = title(m),
      isChosen = m.id === current
    const side = m.id.endsWith('_l')
      ? ['слева', 'ліворуч'][lang]
      : m.id.endsWith('_r')
        ? ['справа', 'праворуч'][lang]
        : ''
    if (button.textContent !== txt) button.textContent = txt
    button.dataset.annotation = m.id
    button.title = txt + (side ? ' · ' + side : '')
    button.setAttribute('aria-label', button.title)
    button.className = (left ? 'left' : 'right') + (isChosen ? ' on' : '')
    button.style.cssText = 'width:' + colWidth + 'px;top:' + m.row + 'px'
    const x = Math.round(m.x * w),
      y = Math.round(m.y * h)
    const start = left ? colWidth : w - colWidth
    const elbow = start + (left ? 1 : -1) * Math.min(18, w * 0.023)
    const stroke = isChosen ? '#ffd488' : '#93c7ee'
    let g = svg.children[i]
    if (!g) {
      g = document.createElementNS(ns, 'g')
      g.append(
        document.createElementNS(ns, 'path'),
        document.createElementNS(ns, 'circle'),
      )
      svg.append(g)
    }
    const [path, circle] = g.children
    path.setAttribute(
      'd',
      'M' + start + ' ' + m.row + ' H' + elbow + ' L' + x + ' ' + y,
    )
    path.setAttribute('stroke', stroke)
    circle.setAttribute('cx', x)
    circle.setAttribute('cy', y)
    circle.setAttribute('r', isChosen ? 3.6 : 2.5)
    circle.setAttribute('fill', stroke)
  }
  for (const e of elements.slice(nodes.length)) e.remove()
  while (svg.childElementCount > nodes.length) svg.lastElementChild.remove()
}
