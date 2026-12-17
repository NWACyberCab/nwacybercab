import * as T from 'three'
import { car } from './tools/showroom/model.js'
import { studio } from './tools/showroom/studio.js'

const $ = (key) => document.getElementById('cab-' + key)
const canvas = $('canvas'),
  stage = $('stage'),
  loading = stage.querySelector('.cab-loading')
const smallMotion = matchMedia('(prefers-reduced-motion: reduce)')
const names = { left: 'left door', right: 'right door', trunk: 'trunk' }
if (matchMedia('(pointer:coarse)').matches) stage.querySelector('.tap').textContent = 'Tap'
function fallback() {
  canvas.hidden = true
  for (const el of stage.querySelectorAll('button,.cab-hint')) el.hidden = true
  stage.style.background = 'center / contain no-repeat url("image/hero-cybercab-960.jpg") #0a0806'
  loading.hidden = false
  loading.style.cssText =
    'top:auto;bottom:1rem;transform:translateX(-50%);background:#090807bf;border-radius:1rem;padding:.5rem;font-size:14px'
  loading.textContent =
    'The interactive showroom needs WebGL 2. Try another browser or turn on hardware acceleration.'
}
try {
  init()
} catch (error) {
  console.error(error)
  fallback()
}
function init() {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  })
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.04
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(30, 1, 0.1, 40)
  studio(scene, renderer)
  const model = car(scene)
  const daylight = new T.DirectionalLight(0xffe3c4, 0)
  daylight.position.set(-1.6, 2.4, 1.25)
  scene.add(daylight)
  // Render this exact car into the touchscreen once. Copy the small
  // viewport before the first normal frame, while the WebGL buffer is live.
  const displayCamera = new T.PerspectiveCamera(15, 1.8, 0.1, 32)
  displayCamera.position.set(-8, 2.24, 4.7)
  displayCamera.lookAt(0, 0.717, 0)
  renderer.setSize(540, 300, false)
  renderer.render(scene, displayCamera)
  const screen = model.screen.image
  screen.getContext('2d').drawImage(canvas, 259, 69, 532, 296)
  model.screen.needsUpdate = true
  const caster = new T.Raycaster(),
    mouse = new T.Vector2()
  const ids = Object.keys(names)
  const pins = {},
    goal = { left: 0, right: 0, trunk: 0 },
    progress = { ...goal },
    pose = { ...goal }
  const home = -0.795
  let yaw = home,
    pitch = 0.207,
    zoom = 1,
    aimYaw = yaw,
    aimPitch = pitch,
    aimZoom = zoom,
    velocity = 0
  let w = 0,
    h = 0,
    frame = 0,
    last = 0,
    drag = false
  const clamp = (x, a, b) => Math.max(a, Math.min(x, b))
  const delta = (x) => Math.atan2(Math.sin(x), Math.cos(x))
  const pointers = new Map()
  const handledPresses = new Map()
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(render)
  }
  function setView(y, p = 0.207, z = 1) {
    velocity = 0
    aimYaw = yaw + delta(y - yaw)
    aimPitch = p
    aimZoom = z
    schedule()
  }
  function update(id, value) {
    goal[id] = value
    const title = (value ? 'Close ' : 'Open ') + names[id]
    $(id).setAttribute('aria-pressed', !!value)
    $(id).title = title
    pins[id].setAttribute('aria-pressed', !!value)
    pins[id].setAttribute('aria-label', title)
    pins[id].title = title
  }
  let inside = false,
    exterior
  const hint = stage.querySelector('.cab-hint>span')
  const controls = $('left').parentElement
  function changeRoom(next) {
    if (next === inside) return
    inside = next
    model.glass.opacity = next ? 0.19 : 0.86
    daylight.intensity = next ? 0.84 : 0
    scene.environmentIntensity = next ? 0.64 : 1
    if (next) {
      exterior = { yaw, pitch, zoom }
      yaw = aimYaw = Math.PI / 2
      pitch = aimPitch = 0.29
      zoom = aimZoom = 1
    } else {
      yaw = aimYaw = exterior.yaw
      pitch = aimPitch = exterior.pitch
      zoom = aimZoom = exterior.zoom
    }
    velocity = 0
    stage.classList.toggle('inside', next)
    controls.hidden = next
    $('interior').hidden = !next
    hint.textContent = next ? 'Drag to look around' : 'Drag to rotate'
    $('status').textContent = next ? 'Cabin view. Drag to look around.' : 'Exterior view.'
    canvas.focus({ preventScroll: true })
    canvas.style.cursor = 'grab'
    schedule()
  }
  $('inside').onclick = () => changeRoom(true)
  $('outside').onclick = () => changeRoom(false)
  $('dash').onclick = () => setView(Math.PI / 2, 0.29)
  $('seats').onclick = () => setView(-Math.PI / 2, 0.182)
  function tilt(angle) {
    return inside ? clamp(angle, -0.22, 0.69) : clamp(angle, 0.041, 1.1)
  }
  function toggle(id, focus = false) {
    update(id, 1 - goal[id])
    $('status').textContent = names[id] + (goal[id] ? ' open' : ' closed')
    if (focus && goal[id]) {
      if (id === 'trunk' && Math.sin(yaw) < 0.75) setView(1.18, 0.26)
      else if (id !== 'trunk' && Math.cos(yaw) * (id === 'left' ? 1 : -1) < 0.56)
        setView(id === 'left' ? -0.32 : Math.PI + 0.32, 0.2)
      else if (id !== 'trunk' && Math.sin(yaw) < -0.37) setView(id === 'left' ? 0.21 : Math.PI - 0.21, 0.185)
      else aimZoom = 1
    }
    schedule()
  }
  for (const id of ids) {
    const pin = document.createElement('button')
    pin.className = 'cab-pin'
    pin.hidden = true
    pin.type = 'button'
    stage.appendChild(pin)
    pins[id] = pin
    update(id, 0)
    pin.dataset.panel = id
    pin.onclick = (e) => {
      // Touch browsers may send a delayed click after pointerup, or none
      // at all. Ignore only the follow-up to a gesture we already handled.
      const released = handledPresses.get(id)
      handledPresses.delete(id)
      if (e.detail && released !== undefined && e.timeStamp - released < 750) return
      toggle(id)
    }
    $(id).onclick = () => toggle(id, true)
  }
  function reset() {
    changeRoom(false)
    for (const id of ids) update(id, 0)
    setView(home)
    $('status').textContent = 'View reset. All panels closed.'
  }
  $('reset').onclick = reset
  function magnify(factor) {
    aimZoom = clamp(aimZoom * factor, 0.74, 2.05)
    schedule()
  }
  $('in').onclick = () => magnify(1.2)
  $('out').onclick = () => magnify(1 / 1.2)
  function expanded() {
    const title =
      document.fullscreenElement || stage.classList.contains('expanded') ? 'Exit full screen' : 'Full screen'
    $('expand').title = title
    $('expand').setAttribute('aria-label', title)
    $('expand')
      .querySelector('path')
      .setAttribute(
        'd',
        title[0] === 'E' ? 'M4 9h5V4m11 5h-5V4m0 16v-5h5M9 20v-5H4' : 'M9 4H4v5m11-5h5v5m0 6v5h-5M4 15v5h5',
      )
    schedule()
  }
  $('expand').onclick = async () => {
    if (document.fullscreenElement) await document.exitFullscreen()
    else if (!stage.classList.contains('expanded') && stage.requestFullscreen) {
      try {
        await stage.requestFullscreen()
      } catch {
        stage.classList.add('expanded')
      }
    } else stage.classList.toggle('expanded')
    expanded()
  }
  document.addEventListener('fullscreenchange', expanded)
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && inside) {
      changeRoom(false)
      return
    }
    if (e.key === 'Escape' && stage.classList.contains('expanded')) {
      stage.classList.remove('expanded')
      expanded()
    }
  })
  canvas.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
      aimYaw += (e.key === 'ArrowLeft' ? -0.24 : 0.24) * (inside ? -1 : 1)
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown')
      aimPitch = tilt(aimPitch + (e.key === 'ArrowUp' ? 0.12 : -0.12) * (inside ? -1 : 1))
    else if (['+', '=', '-'].includes(e.key)) magnify(e.key === '-' ? 1 / 1.15 : 1.15)
    else if (e.key === 'Home') reset()
    else return
    e.preventDefault()
    velocity = 0
    schedule()
  })
  function hit(x, y) {
    if (inside) return
    const r = canvas.getBoundingClientRect()
    mouse.set(((x - r.left) / w) * 2 - 1, 1 - ((y - r.top) / h) * 2)
    caster.setFromCamera(mouse, camera)
    let node = caster.intersectObject(model.root, true)[0]?.object
    while (node) {
      if (node.userData.part) return node.userData.part
      node = node.parent
    }
  }
  const dist = () => {
    const [a, b] = [...pointers.values()]
    return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))
  }
  stage.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || (e.target !== canvas && !e.target.dataset.panel)) return
    const panel = e.target.dataset.panel
    handledPresses.delete(panel)
    // Keep the press and release on the same element, including on touch.
    // Capturing a button's pointer on the canvas can steal its native click.
    if (e.isTrusted && e.target.setPointerCapture && !e.target.hasPointerCapture(e.pointerId))
      e.target.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, {
      x: e.clientX,
      y: e.clientY,
      time: e.timeStamp,
      panel,
      threshold: e.pointerType === 'touch' ? 12 : 6,
    })
    drag = pointers.size > 1
    aimYaw = yaw
    aimPitch = pitch
    velocity = 0
    canvas.style.cursor = 'grabbing'
  })
  stage.addEventListener('pointermove', (e) => {
    const prev = pointers.get(e.pointerId)
    if (!prev) {
      if (e.target === canvas && e.pointerType === 'mouse' && !pointers.size)
        canvas.style.cursor = hit(e.clientX, e.clientY) ? 'pointer' : 'grab'
      return
    }
    const dx = e.clientX - prev.x,
      dy = e.clientY - prev.y
    if (!drag && Math.hypot(dx, dy) < prev.threshold) return
    drag = true
    const before = pointers.size === 2 ? dist() : 0
    Object.assign(prev, { x: e.clientX, y: e.clientY, time: e.timeStamp })
    if (before) {
      magnify(dist() / before)
      velocity = 0
      return
    }
    const angle = (dx * (inside ? 3.25 : -5.45)) / Math.min(w, 1050)
    velocity = clamp(angle / Math.max(12, e.timeStamp - prev.time), -0.005, 0.005)
    yaw = aimYaw += angle
    pitch = aimPitch = tilt(pitch + (dy * (inside ? -1.4 : 2.25)) / h)
    schedule()
  })
  function finish(e) {
    const prev = pointers.get(e.pointerId)
    if (!prev) return
    pointers.delete(e.pointerId)
    const tap =
      !drag && e.type === 'pointerup' && Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < prev.threshold
    // Mouse buttons use their native click. Taps are handled on release
    // even if the browser suppresses click after a swipe.
    const handlePin = prev.panel && (e.pointerType !== 'mouse' || !tap)
    if (handlePin) handledPresses.set(prev.panel, e.timeStamp)
    if (pointers.size) return
    canvas.style.cursor = 'grab'
    if (tap && (handlePin || !prev.panel)) {
      const id = prev.panel || hit(e.clientX, e.clientY)
      if (id) toggle(id)
    }
    if (smallMotion.matches || e.timeStamp - prev.time > 60 || e.type !== 'pointerup') velocity = 0
    drag = false
    schedule()
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
    stage.addEventListener(type, finish)
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey && ((e.deltaY > 0 && aimZoom <= 0.74) || (e.deltaY < 0 && aimZoom >= 2.05))) return
      e.preventDefault()
      magnify(Math.exp(-clamp(e.deltaY, -150, 150) * (e.ctrlKey ? 0.008 : 0.0016)))
    },
    { passive: false },
  )
  function render(now) {
    frame = 0
    const dt = Math.min(50, now - last)
    last = now
    if (w !== canvas.clientWidth || h !== canvas.clientHeight) {
      w = canvas.clientWidth
      h = canvas.clientHeight
      if (!w || !h) return
      renderer.setPixelRatio(Math.min(2, devicePixelRatio, Math.sqrt(3300000 / w / h)))
      renderer.setSize(w, h, false)
      camera.aspect = w / h
    }
    if (!pointers.size && Math.abs(velocity) > 0.00003) {
      yaw = aimYaw += velocity * dt
      velocity *= Math.exp(-dt / 126)
      schedule()
    }
    function approach(v, end) {
      if (smallMotion.matches || Math.abs(end - v) < 0.0005) return end
      schedule()
      return v + (end - v) * (1 - Math.exp(-dt / 135))
    }
    yaw = approach(yaw, aimYaw)
    pitch = approach(pitch, aimPitch)
    zoom = approach(zoom, aimZoom)
    $('in').disabled = aimZoom >= 2.05
    $('out').disabled = aimZoom <= 0.74
    for (const id of ids) {
      const amount = goal[id] - progress[id]
      if (amount) {
        const step = dt / (id === 'trunk' ? 1160 : 1090)
        progress[id] =
          smallMotion.matches || Math.abs(amount) <= step ? goal[id] : progress[id] + Math.sign(amount) * step
        schedule()
      }
      pose[id] = progress[id] ** 2 * (3 - 2 * progress[id])
    }
    model.pose(pose)
    const doors = Math.max(pose.left, pose.right),
      open = Math.max(doors, pose.trunk)
    const mobile = w <= 760 && h > w
    const scale =
      (Math.min(w * (mobile ? 0.193 : 0.155), h * (mobile ? 0.189 : 0.237)) * zoom) /
      (1 + Math.max(0, pitch - 0.2) * 0.96 + open * (mobile ? 0.077 : 0.272))
    const radius = 8.65,
      center = 0.635 + 0.369 * open
    camera.fov = (2 * Math.atan(h / (2 * scale * radius)) * 180) / Math.PI
    const yOffset = mobile ? 0.031 : h < 340 ? -0.052 : -0.017
    const horizontal = 0.021 * Math.sin(yaw * 2) * Math.cos(pitch)
    camera.setViewOffset(w, h, w * horizontal, -h * yOffset, w, h)
    camera.position.set(
      Math.sin(yaw) * Math.cos(pitch) * radius,
      center + Math.sin(pitch) * radius,
      Math.cos(yaw) * Math.cos(pitch) * radius,
    )
    camera.lookAt(0, center, 0)
    if (inside) {
      // Move the viewpoint slightly across the footwell when turning
      // toward the seats so the camera stays clear of the upholstery.
      const front = Math.sin(yaw)
      const look = Math.cos(pitch)
      camera.clearViewOffset()
      camera.near = 0.018
      camera.fov = (2 * Math.atan((mobile ? 1.18 : 0.74) / zoom) * 180) / Math.PI
      camera.position.set(-0.186 + 0.427 * front, 1.09, 0)
      camera.lookAt(camera.position.x - front * look, 1.09 - Math.sin(pitch), -Math.cos(yaw) * look)
    } else camera.near = 0.1
    camera.updateProjectionMatrix()
    renderer.render(scene, camera)
    for (const id of ids) {
      const pin = pins[id]
      // Avoid detaching or moving a pressed button during a drag or pinch.
      // Hiding it with display:none would cancel pointer capture.
      pin.style.opacity = drag ? '0' : ''
      if ([...pointers.values()].some((pointer) => pointer.panel === id)) continue
      const p = model.markers[id].getWorldPosition(new T.Vector3()).project(camera)
      const x = ((p.x + 1) * w) / 2,
        y = ((1 - p.y) * h) / 2
      const facing = id === 'trunk' ? Math.sin(yaw) : (id === 'left' ? 1 : -1) * Math.cos(yaw)
      pin.hidden =
        inside ||
        facing < 0.42 ||
        drag ||
        x < 23 ||
        x > w - 23 ||
        y < h * 0.22 ||
        y > h * 0.795 ||
        (pose[id] > 0 && pose[id] < 1)
      pin.style.transform = 'translate(' + (x - 22) + 'px,' + (y - 22) + 'px)'
    }
    loading.hidden = true
  }
  new ResizeObserver(schedule).observe(canvas)
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    fallback()
  })
  canvas.addEventListener('webglcontextrestored', () => location.reload())
  schedule()
}
