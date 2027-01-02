import { athlete } from './athlete'
import { landmark, faceZone } from './facial'
import { projectLabels } from './plate'
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { structuresFor, jointAnchor } from 'open-anatomy-3d'

import { material } from './render'
import { lightMaps, refine, pose, contour, pectorals } from './surface'
import { portrait, clipped } from './portrait'

const V = T.Vector3
export function viewer(canvas, select, hover, angle) {
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 30)
  camera.position.z = 4
  const controls = new OrbitControls(camera, canvas)
  controls.minZoom = 0.6
  controls.maxZoom = 24
  controls.enableDamping = false
  const scene = new T.Scene(),
    loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const ray = new T.Raycaster(),
    pointer = new T.Vector2(),
    ball = new T.SphereGeometry(1, 28, 18)
  let isolating = false,
    head,
    features = [],
    female = false,
    special = '',
    avatar,
    idleAllowed = !matchMedia('(prefers-reduced-motion: reduce)').matches,
    wakeTimer,
    lastInput = performance.now(),
    elapsed = 0,
    lastTick = 0,
    paused = false,
    autoFrame = true,
    ghost,
    map = new Map(),
    generation = 0,
    full,
    frame = 0,
    selection,
    mode = false,
    down = null,
    spin = false,
    prev = 0,
    lastPick
  let labState = {},
    demoTime = 0,
    demoTick = 0
  function activity() {
    lastInput = performance.now()
    lastTick = 0
    clearTimeout(wakeTimer)
    if (idleAllowed && special === 'avatar' && mode)
      wakeTimer = setTimeout(draw, 3650)
  }
  for (const event of [
    'pointerdown',
    'pointerup',
    'pointermove',
    'wheel',
    'keydown',
    'click',
  ])
    document.addEventListener(event, activity, { passive: true })
  document.addEventListener('visibilitychange', activity)
  new IntersectionObserver(([entry]) => {
    paused = !entry.isIntersecting
    if (!paused) activity()
  }).observe(canvas)
  function draw() {
    if (frame || !mode) return
    frame = requestAnimationFrame((now) => {
      frame = 0
      if (spin) {
        controls.autoRotate = true
        controls.autoRotateSpeed = 2
        controls.update(Math.min((now - prev) / 1000, 0.05))
        draw()
      }
      const animate =
        avatar?.mesh.visible &&
        special === 'avatar' &&
        idleAllowed &&
        !spin &&
        !down &&
        !paused &&
        !document.hidden &&
        camera.zoom < 1.48 &&
        !document.querySelector('dialog[open]')
      if (animate && now - lastInput > 3500) {
        // Keep the current pose when interrupted, so the ray hits what is on screen.
        elapsed += lastTick ? Math.min((now - lastTick) * 0.001, 0.065) : 0
        lastTick = now
        avatar.animate(elapsed, T.MathUtils.smoothstep(elapsed, 0, 1))
        clearTimeout(wakeTimer)
        wakeTimer = setTimeout(draw, 23)
      } else if (animate) {
        clearTimeout(wakeTimer)
        wakeTimer = setTimeout(draw, Math.max(50, 3550 - (now - lastInput)))
      }
      if (special === 'demo' && avatar) {
        const run =
          labState.playing &&
          !paused &&
          !document.hidden &&
          !document.querySelector('dialog[open]')
        if (run && demoTick)
          demoTime += Math.min(0.1, (now - demoTick) * 0.001) * labState.pace
        demoTick = run ? now : 0
        avatar.animate(0, 0, labState.demo, demoTime)
        if (labState.playing) {
          clearTimeout(wakeTimer)
          wakeTimer = setTimeout(draw, run ? 30 : 260)
        }
      }
      prev = now
      renderer.render(scene, camera)
      const obj = map.get(selection)
      const c = obj?.userData.center.clone().project(camera)
      // Hide the floating tag when the selected group is behind another tissue.
      let covered = false
      if (
        special === 'layers' &&
        c &&
        obj.visible &&
        obj.userData.system === 'muscles' &&
        !isolating
      ) {
        ray.setFromCamera(c, camera)
        const first = ray.intersectObjects(
          [...map.values()].filter(
            (o) =>
              o.visible &&
              !o.material.transparent &&
              o.userData.system !== 'joints',
          ),
          false,
        )[0]
        covered = first && first.object !== obj
      }
      const deg = Math.round((controls.getAzimuthalAngle() * 180) / Math.PI)
      angle(
        deg,
        obj?.visible && c && !covered ? [(1 + c.x) * 50, (1 - c.y) * 50] : null,
        special === 'plate' ? projectLabels(map, camera, deg) : [],
      )
    })
  }
  function size() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false)
    const dim = full?.getSize(new V()) || new V(0.7, 1.75, 0.4)
    const reach =
      special === 'plate'
        ? Math.max(0.53, w < 430 ? 0.865 : 0.81)
        : Math.max(dim.x * 0.6, 0.425)
    camera.top = Math.max(dim.y * 0.545, (reach * h) / w)
    if (special === 'portrait' && autoFrame)
      camera.zoom = Math.min(
        camera.top / (female ? 0.146 : 0.162),
        (camera.top * w) / h / (female ? 0.119 : 0.135),
      )
    camera.bottom = -camera.top
    camera.right = (camera.top * w) / h
    camera.left = -camera.right
    camera.updateProjectionMatrix()
    draw()
  }
  new ResizeObserver(size).observe(canvas)
  function rotate(deg) {
    const a = (deg * Math.PI) / 180
    camera.position
      .copy(controls.target)
      .add(new V(Math.sin(a) * 4, 0, Math.cos(a) * 4))
    controls.update()
    draw()
  }
  function zoom(z) {
    camera.zoom = T.MathUtils.clamp(z, 0.6, 24)
    camera.updateProjectionMatrix()
    draw()
  }
  function fit(id, reset = false) {
    autoFrame = id === 'portrait' || !id
    const avatarBox =
      special === 'avatar' && avatar?.mesh.visible && avatar.focusBounds(id)
    if (avatarBox) avatar.syncMark(null)
    const b = avatarBox || map.get(id)?.userData.box || full
    if (!b) return
    const d = b.getSize(new V()),
      center = b.getCenter(new V())
    if (id === 'portrait')
      center.set(0, full.max.y - (female ? 0.129 : 0.145), female ? 0 : -0.008)
    camera.position.sub(controls.target).add(center)
    controls.target.copy(center)
    zoom(
      id === 'portrait'
        ? Math.min(
            camera.top / (female ? 0.146 : 0.162),
            camera.right / (female ? 0.119 : 0.135),
          )
        : b === full
          ? 1
          : Math.min(
              14,
              (1.36 * camera.top) / d.y,
              (1.36 * camera.right) / Math.max(d.x, d.z),
            ),
    )
    if (reset) rotate(0)
    controls.update()
    draw()
  }
  function dispose(group) {
    group.traverse((o) => {
      if (o.isMesh) {
        if (o.geometry !== ball) o.geometry.dispose()
        o.material.dispose()
      }
    })
  }
  async function load(sex) {
    const tag = ++generation
    const lighting = lightMaps(sex).catch(() => new Map())
    const chest = pectorals(sex).catch(() => new Map())
    const packed = document.getElementById('glb-' + sex)
    const { scene: root } = packed
      ? await loader.parseAsync(
          Uint8Array.from(atob(packed.textContent), (ch) => ch.charCodeAt(0))
            .buffer,
          '',
        )
      : await loader.loadAsync('/models/anatomy-' + sex + '.glb')
    const [shade, groups] = await Promise.all([lighting, chest])
    if (tag !== generation) {
      dispose(root)
      return false
    }
    female = sex === 'female'
    const byName = new Map(),
      next = new Map()
    root.traverse((o) => {
      if (o.isMesh) byName.set(o.parent.name === 'skin' ? 'skin' : o.name, o)
    })
    for (const item of structuresFor(sex)) {
      let o = byName.get(item.key)
      if (item.system === 'joints') {
        o = new T.Mesh(ball)
        o.position.fromArray(jointAnchor(item, sex))
        o.scale.setScalar(/hip|knee|shoulder/.test(item.key) ? 0.031 : 0.023)
        root.add(o)
      }
      if (!o) throw Error('Missing mesh ' + item.key)
      // The source female warp pulls lateral thigh vertices towards the hands.
      // Apply a smooth, bounded correction only to the outer edge of affected meshes.
      if (
        sex === 'female' &&
        /^(quadriceps|gluteal|hamstrings|adductors)_/.test(item.key)
      ) {
        const pos = o.geometry.attributes.position
        for (let i = 0; i < pos.count; i++) {
          const y = pos.getY(i) * o.scale.y + o.position.y
          const x = pos.getX(i) * o.scale.x + o.position.x
          if (y < 0.48 || y > 0.98 || Math.abs(x) < 0.132) continue
          const cap = 0.158 + 0.009 * Math.exp(-Math.pow((y - 0.82) / 0.1, 2))
          const xNew =
            0.132 +
            (cap - 0.132) * Math.tanh((Math.abs(x) - 0.132) / (cap - 0.132))
          pos.setX(i, (Math.sign(x) * xNew - o.position.x) / o.scale.x)
        }
        o.geometry.computeBoundingBox()
        o.geometry.computeBoundingSphere()
        // Keep the source normals. Recomputing on quantized vertices produces dark seams.
      }
      // Place the left gland on the anatomical left. Both source centres are right of midline.
      if (item.key === 'breast_l' && o.position.x < 0) o.position.x = 0.059
      const data = shade.get(o.name)
      if (data && data.length === o.geometry.attributes.position.count) {
        o.geometry.setAttribute(
          'shade',
          new T.Uint8BufferAttribute(data, 1, true),
        )
      }
      if (groups.has(item.key)) {
        o.geometry.dispose()
        o.geometry = groups.get(item.key)
        o.scale.setScalar(1)
        o.position.setScalar(0)
      } else if (
        /^(brain$|cerebellum$|trapezius_|neck_muscles_|deltoid_|chest_muscles_|upper_arm_muscles_|quadriceps_|hamstrings_|gluteal_|abdominal_muscles$|calf_|shin_muscles_)/.test(
          item.key,
        )
      )
        refine(o, 1, item.key === 'brain' ? 0.87 : 0.46)
      if (item.system === 'muscles') contour(o, item.key, female)
      const box = new T.Box3().setFromObject(o)
      o.material = material(item, female, box, !!o.geometry.attributes.shade)
      o.userData = { ...item, box, center: box.getCenter(new V()) }
      next.set(item.key, o)
    }
    const model = await athlete(sex, next.get('skin').userData.box.max.y)
    if (tag !== generation) {
      model.release()
      dispose(model.mesh)
      dispose(root)
      return false
    }
    avatar?.release()
    avatar = model
    avatar.mesh.visible = false
    elapsed = 0
    scene.children.forEach(dispose)
    scene.clear()
    scene.add(root, avatar.mesh)
    full = next.get('skin').userData.box
    // Retain only the head surface in the composite muscular view.
    const skin = next.get('skin')
    ghost = skin.clone()
    ghost.material = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.FrontSide,
      vertexShader: `varying vec3 n;void main(){n=normalMatrix*normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 n;void main(){float e=1.-abs(normalize(n).z);gl_FragColor=vec4(.20,.48,1.,.055+.36*e*e);}`,
    })
    skin.parent.add(ghost)
    const portraitModel = portrait(skin, female)
    head = portraitModel.face
    features = portraitModel.parts
    map = next
    lastPick = null
    size()
    fit(null, true)
    return true
  }
  function show(
    enabled,
    key,
    only,
    chosen,
    preset = '',
    section = true,
    lab = {},
  ) {
    labState = lab
    if (preset !== 'demo') demoTick = 0

    const outer =
      preset === 'demo' ||
      preset === 'avatar' ||
      (enabled.has('skin') && (!only || key === 'skin'))
    if (avatar) {
      avatar.mesh.visible = outer
      avatar.syncMark(outer && chosen && preset !== 'demo' ? key : null)
      if (special !== preset || !idleAllowed) {
        elapsed = 0
        avatar.animate(0, 0)
      }
    }
    special = preset
    activity()
    const cut = special === 'portrait',
      plate = special === 'plate'
    const composite =
      (cut ||
        plate ||
        (!['skull', 'teeth', 'mandible'].includes(key) &&
          enabled.has('muscles') &&
          !['skin', 'organs', 'vessels', 'nerves'].some((i) =>
            enabled.has(i),
          ))) &&
      !only
    mode = chosen
    selection = key
    isolating = only
    if (head) {
      head.visible = composite && !outer
      head.material.uniforms.windowOpen.value = +(cut && section)
      head.material.uniforms.zone.value = faceZone(key)
      for (const o of features) {
        const external =
          enabled.has('skin') &&
          (!only || key === 'skin') &&
          (o.material.defines.IRIS || o.material.defines.PINNA)
        o.visible =
          !!external ||
          (composite && ((cut && section) || !o.userData.sectionOnly))
        o.material.uniforms.chosen.value =
          o.userData.key === key && key !== 'brain' ? 0.26 : 0
      }
    }
    const interior =
      !cut &&
      !plate &&
      ['organs', 'vessels', 'nerves'].some((i) => enabled.has(i))
    if (ghost)
      ghost.visible =
        !only &&
        !enabled.has('skin') &&
        !enabled.has('muscles') &&
        !enabled.has('skeleton')
    controls.enabled = chosen
    for (const [id, o] of map) {
      const sel = id === key,
        marker = o.userData.system === 'joints'
      pose(
        o,
        female,
        !only && enabled.has('muscles') && !interior && !enabled.has('skin'),
      )
      o.visible = only ? sel : enabled.has(o.userData.system)
      if (composite && ['skull', 'teeth', 'mandible'].includes(id))
        o.visible = false
      if (cut && section && /^(brain|brainstem|cerebellum)$/.test(id))
        o.visible = true
      o.material.uniforms.ambient.value = only ? 0.34 : 1
      o.material.uniforms.chosen.value =
        sel && !only && id !== 'skin'
          ? cut
            ? id === 'brain'
              ? 0
              : 0.34
            : plate
              ? 0.66
              : 1
          : 0
      const translucent =
        !only &&
        !sel &&
        interior &&
        ['muscles', 'skeleton'].includes(o.userData.system)
      o.material.uniforms.fade.value = translucent ? 0.2 : 1
      o.material.transparent = translucent
      o.material.depthWrite = !translucent
      // Never clear depth for a highlight. Occlusion and the first raycast hit
      // must agree. Joint markers alone are intentionally drawn over anatomy.
      o.renderOrder = marker ? (sel ? 5 : 4) : 0
      o.material.depthTest = !marker
      if (marker) o.material.depthWrite = false
    }
    if (preset === 'chain') {
      head.visible = ghost.visible = false
      for (const o of features) o.visible = false
      for (const [id, o] of map) {
        const member = lab.keys.has(id)
        o.visible =
          member ||
          (!lab.soloChain &&
            ['skeleton', 'muscles'].includes(o.userData.system))
        o.material.uniforms.chosen.value = member ? (id === key ? 1 : -1) : 0
        o.material.uniforms.fade.value = member
          ? 1
          : o.userData.system === 'skeleton'
            ? 0.13
            : 0.075
        o.material.transparent = !member
        o.material.depthWrite = member
        o.renderOrder = member ? 0 : 1
      }
    }
    if (outer) {
      for (const o of map.values()) o.visible = false
      for (const o of features) o.visible = false
      head.visible = ghost.visible = false
    }
    size()
    draw()
  }
  function hits(e, mark = false) {
    const b = canvas.getBoundingClientRect()
    pointer.set(
      ((e.clientX - b.left) / b.width) * 2 - 1,
      1 - ((e.clientY - b.top) / b.height) * 2,
    )
    // A click may arrive between a layer/view change and the next rendered frame.
    // Raycast in the current camera and mesh transforms even on slow renderers.
    camera.updateMatrixWorld()
    if (mark) scene.updateMatrixWorld()
    ray.setFromCamera(pointer, camera)
    if (special === 'demo') return []
    if (avatar?.mesh.visible) {
      const hit = ray.intersectObject(avatar.mesh, false)[0]
      if (!hit) return []
      const key = avatar.pick(hit)
      if (mark) avatar.mark(hit, key)
      return [key]
    }
    if (map.get('skin')?.visible && !isolating) {
      const body = ray.intersectObject(map.get('skin'), false)[0]
      if (!body) return []
      const beneath = ray.intersectObjects(
        [...map.values()].filter((m) =>
          ['muscles', 'skeleton'].includes(m.userData.system),
        ),
        false,
      )
      return [beneath[0]?.object.userData.key || 'skin']
    }
    const objects = ray
      .intersectObjects(
        [...map.values(), head, ...features].filter((m) => m?.visible),
        false,
      )
      .filter(
        (h) =>
          !h.object.material.defines.LINING &&
          (h.object !== head ||
            !clipped(h.point, female, head.material.uniforms.windowOpen.value)),
      )
      .map((h) =>
        h.object === head
          ? {
              material: head.material,
              userData: { system: 'muscles', key: landmark(h.point, female) },
            }
          : h.object,
      )
    const keys = [
      ...new Set(
        objects
          .sort(
            (a, b) =>
              Number(a.material.transparent) - Number(b.material.transparent) ||
              +(b.userData.system === 'joints') -
                +(a.userData.system === 'joints'),
          )
          .map((m) => m.userData.key),
      ),
    ]
    return special === 'chain' ? keys.filter((k) => labState.keys.has(k)) : keys
  }
  let hoverTimer
  canvas.addEventListener('pointerdown', (e) => {
    clearTimeout(hoverTimer)
    hover(null)
    if (down) {
      down.moved = true
      return
    }
    if (e.button === 0) down = { x: e.clientX, y: e.clientY, id: e.pointerId }
  })
  canvas.addEventListener('pointermove', (e) => {
    clearTimeout(hoverTimer)
    if (down) {
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5)
        down.moved = true
      return
    }
    if (e.pointerType === 'mouse')
      hoverTimer = setTimeout(() => hover(hits(e)[0], e), 65)
  })
  canvas.addEventListener('pointerleave', () => {
    clearTimeout(hoverTimer)
    hover(null)
  })
  canvas.addEventListener('pointercancel', () => (down = null))
  canvas.addEventListener('pointerup', (e) => {
    const d = down
    down = null
    if (
      !d ||
      d.id !== e.pointerId ||
      d.moved ||
      Math.hypot(d.x - e.clientX, d.y - e.clientY) > 5
    )
      return
    const keys = hits(e, true)
    if (!keys.length) return
    const same =
      lastPick &&
      Math.hypot(d.x - lastPick.x, d.y - lastPick.y) < 5 &&
      keys.includes(selection) &&
      performance.now() - lastPick.t < 1900
    lastPick = { ...d, t: performance.now() }
    select(keys[same ? (keys.indexOf(selection) + 1) % keys.length : 0])
  })
  controls.addEventListener('start', () => {
    autoFrame = false
  })
  controls.addEventListener('change', draw)
  return {
    load,
    show,
    fit,
    rotate,
    rewind: () => {
      demoTime = demoTick = 0
      draw()
    },
    idle: (on) => {
      idleAllowed = on
      if (!on && avatar) {
        elapsed = 0
        avatar.animate(0, 0)
      }
      activity()
      draw()
    },
    zoomBy: (f) => {
      autoFrame = false
      zoom(camera.zoom * f)
    },
    spin: (on) => {
      spin = on
      controls.autoRotate = on
      draw()
    },
    size,
  }
}
