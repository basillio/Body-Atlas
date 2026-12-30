import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { structuresFor, jointAnchor } from 'open-anatomy-3d'

const palettes = {
  skeleton: '#e8d2b8',
  skin: '#cda698',
  muscles: '#b3322c',
  nerves: '#ffcd44',
  joints: '#41e3ff',
  organs: '#be5858',
  vessels: '#ef3d58',
}
const colors = {
  heart: '#d63841',
  lung: '#ef8e98',
  liver: '#8d3544',
  kidney: '#ae3d47',
  stomach: '#f89476',
  colon: '#c76f4a',
  small_intestine: '#ed9b76',
  gallbladder: '#66ad7b',
  pancreas: '#f1bc76',
  spleen: '#9c456e',
  brain: '#edb3a5',
  trachea: '#88bcbe',
  bronchi: '#90beb2',
  bladder: '#edb483',
  eye: '#c1ddf4',
  teeth: '#fcf1d7',
  chest_muscles: '#e05a4d',
  abdominal_muscles: '#d9644e',
  deltoid: '#df5446',
  quadriceps: '#ca4843',
  neck_muscles: '#cc5946',
}
function material(item) {
  const base = item.key.replace(/_[lr]$/, '')
  const color =
    base.startsWith('vein') || base.startsWith('vena')
      ? '#3777e8'
      : colors[base] || palettes[item.system]
  // Positions are real model coordinates in metres. Fibres are a decorative surface treatment.
  const mat = new T.ShaderMaterial({
    uniforms: {
      fade: { value: 1 },
      absPanel: { value: +(base === 'abdominal_muscles') },
      pigment: { value: new T.Color(color) },
      chosen: { value: 0 },
      muscle: { value: +(item.system === 'muscles') },
      crosswise: { value: +/chest|intercostal|gluteal/.test(base) },
      joint: { value: +(item.system === 'joints') },
    },
    vertexShader: `varying vec3 n,p,v;
      void main(){p=(modelMatrix*vec4(position,1.)).xyz;n=normalMatrix*normal;vec4 mv=modelViewMatrix*vec4(position,1.);v=mv.xyz;gl_Position=projectionMatrix*mv;}`,
    fragmentShader: `varying vec3 n,p,v;
    uniform vec3 pigment;uniform float fade,absPanel,chosen,muscle,crosswise,joint;
    void main(){
      vec3 N=normalize(n);vec3 L=normalize(vec3(-.55,.84,.7));
      float diffuse=max(0.,dot(N,L)*.68+.32);
      float side=max(0.,dot(N,normalize(vec3(1.,.2,.42))));
      float rim=pow(1.-abs(N.z),2.4);
      float spec=pow(max(0.,dot(N,normalize(L+vec3(0.,0.,1.)))),26.);
      vec3 c=mix(pigment,vec3(1.,.384,.024),chosen);
      if(muscle>.5){
        float strand=mix(p.x+.36*p.z+.006*sin(34.*p.y+8.*p.x),p.y-.33*abs(p.x)+.25*p.z,crosswise);
        float f=strand*2150.;
        float detail=1.-smoothstep(1.,5.,fwidth(f));
        c*=1.+.14*sin(f)*detail+.056*sin(f*.41);
        if(absPanel>.5){
          float a=1.-smoothstep(.055,.092,abs(p.x));
          float bands=pow(.5+.5*cos((p.y+.14*abs(p.x))*96.),6.);
          c*=1.-.34*a*bands;
        }
        float tendon=smoothstep(.75,.98,abs(N.y));
        c=mix(c,vec3(.92,.65,.48),tendon*.36);
      }
      vec3 lit=c*(vec3(.18,.11,.12)+diffuse*vec3(.98,.9,.82)+side*vec3(.2,.22,.31));
      lit+=spec*vec3(.18,.13,.12)+rim*vec3(.17,.255,.58)+pow(max(0.,N.y),6.)*.085;
      lit+=chosen*vec3(.36,.088,.005)+joint*vec3(.04,.32,.42);
      gl_FragColor=vec4(lit,fade<.99?fade*(.42+rim*1.7):1.);
      #include <colorspace_fragment>
    }`,
  })
  return mat
}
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
      prev = now
      renderer.render(scene, camera)
      const obj = map.get(selection)
      const c = obj?.userData.center.clone().project(camera)
      angle(
        Math.round((controls.getAzimuthalAngle() * 180) / Math.PI),
        obj?.visible && c ? [(1 + c.x) * 50, (1 - c.y) * 50] : null,
      )
    })
  }
  function size() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false)
    const dim = full?.getSize(new V()) || new V(0.7, 1.75, 0.4)
    camera.top = Math.max(dim.y * 0.555, (dim.x * 0.6 * h) / w)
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
    const b = map.get(id)?.userData.box || full
    if (!b) return
    const d = b.getSize(new V()),
      center = b.getCenter(new V())
    camera.position.sub(controls.target).add(center)
    controls.target.copy(center)
    zoom(
      b === full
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
    const packed = document.getElementById('glb-' + sex)
    const { scene: root } = packed
      ? await loader.parseAsync(
          Uint8Array.from(atob(packed.textContent), (ch) => ch.charCodeAt(0))
            .buffer,
          '',
        )
      : await loader.loadAsync('/models/anatomy-' + sex + '.glb')
    if (tag !== generation) {
      dispose(root)
      return false
    }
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
      o.material = material(item)
      const box = new T.Box3().setFromObject(o)
      o.userData = { ...item, box, center: box.getCenter(new V()) }
      next.set(item.key, o)
    }
    scene.children.forEach(dispose)
    scene.clear()
    scene.add(root)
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
    head = skin.clone()
    head.geometry = skin.geometry.clone()
    const idx = head.geometry.index.array,
      take = [],
      pos = head.geometry.attributes.position
    for (let i = 0; i < idx.length; i += 3) {
      const y = pos.getY(idx[i]) * skin.scale.y + skin.position.y
      if (y > full.max.y * 0.864) take.push(idx[i], idx[i + 1], idx[i + 2])
    }
    head.geometry.setIndex(take)
    if (sex === 'female') {
      head.scale.multiplyScalar(1.035)
      head.position.y -= (full.max.y * 0.934 - skin.position.y) * 0.035
    }
    head.material = material({ system: 'muscles', key: 'face' })
    head.material.uniforms.pigment.value.set('#c96854')
    head.userData = { key: 'skull', system: 'skeleton' }
    skin.parent.add(head)
    map = next
    lastPick = null
    size()
    fit(null, true)
    return true
  }
  function show(enabled, key, only, chosen) {
    mode = chosen
    selection = key
    isolating = only
    if (head)
      head.visible =
        key !== 'skull' &&
        key !== 'teeth' &&
        key !== 'mandible' &&
        !only &&
        enabled.has('muscles') &&
        !enabled.has('skin') &&
        !enabled.has('organs') &&
        !enabled.has('nerves') &&
        !enabled.has('vessels')
    const interior = ['organs', 'vessels', 'nerves'].some((i) => enabled.has(i))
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
      o.visible = only ? sel : enabled.has(o.userData.system)
      o.material.uniforms.chosen.value = +(sel && !only && id !== 'skin')
      const translucent =
        !only &&
        !sel &&
        interior &&
        ['muscles', 'skeleton'].includes(o.userData.system)
      o.material.uniforms.fade.value = translucent ? 0.2 : 1
      o.material.transparent = translucent
      o.material.depthWrite = !translucent
      // Draw a selected object over occluding layers, preserving the object's own depth.
      o.renderOrder = sel ? 3 : marker ? 2 : 0
      o.onBeforeRender =
        sel && !id.startsWith('neck_muscles')
          ? () => renderer.clearDepth()
          : () => {}
      o.material.depthTest = !marker || sel
    }
    size()
    draw()
  }
  function hits(e) {
    const b = canvas.getBoundingClientRect()
    pointer.set(
      ((e.clientX - b.left) / b.width) * 2 - 1,
      1 - ((e.clientY - b.top) / b.height) * 2,
    )
    ray.setFromCamera(pointer, camera)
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
        [...map.values(), head].filter((m) => m?.visible),
        false,
      )
      .map((h) => h.object)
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
    return keys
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
    const keys = hits(e)
    if (!keys.length) return
    const same =
      lastPick &&
      Math.hypot(d.x - lastPick.x, d.y - lastPick.y) < 5 &&
      keys.includes(selection) &&
      performance.now() - lastPick.t < 1900
    lastPick = { ...d, t: performance.now() }
    select(keys[same ? (keys.indexOf(selection) + 1) % keys.length : 0])
  })
  controls.addEventListener('change', draw)
  return {
    load,
    show,
    fit,
    rotate,
    zoomBy: (f) => zoom(camera.zoom * f),
    spin: (on) => {
      spin = on
      controls.autoRotate = on
      draw()
    },
    size,
  }
}
