// Passenger module. Cabin coordinates use metres, with +x toward the cargo bay.
export function cabin(root, helpers) {
  const {
    T,
    group,
    mesh,
    box,
    line,
    surface,
    finish,
    lit,
    dark,
    charcoal,
    gloss,
    chrome,
    seal,
    black,
    lerp,
  } = helpers
  const { sin, cos, PI, abs, exp, max, min, sqrt } = Math
  const bump = (x, r) => exp(-((x / r) ** 2))
  const clamp = (u) => max(0, min(1, u))
  const coat = (hex, roughness = 0.54, metal = 0.05, extra = {}) =>
    finish(hex, metal, roughness, { envMapIntensity: 0.42, ...extra })
  // A small repeating grain prevents the leather reading like smooth plastic.
  const grain = new Uint8Array(128 * 128)
  let seed = 43
  for (let i = 0; i < grain.length; i++) {
    seed = Math.imul(1664525, seed) + 1013904223
    grain[i] = seed >>> 24
  }
  const texture = new T.DataTexture(grain, 128, 128, T.RedFormat)
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.repeat.set(3, 3)
  texture.generateMipmaps = true
  texture.minFilter = T.LinearMipmapLinearFilter
  texture.magFilter = T.LinearFilter
  texture.needsUpdate = true
  const upholstery = coat(0x696560, 0.56, 0.035, { vertexColors: true, bumpMap: texture, bumpScale: 0.038 })
  const thread = coat(0x77716c, 0.66)
  const bolster = coat(0x535050, 0.58)
  const carpet = coat(0x383636, 0.97, 0, { vertexColors: true, bumpMap: texture, bumpScale: 0.08 })
  const trim = coat(0x585453, 0.34, 0.48)
  const matte = coat(0x2e2c2d, 0.56)
  const headliner = coat(0x8a8884, 0.84)
  const satin = coat(0x9b9287, 0.32, 0.68)
  const glow = lit(0xffd79b)
  const buckle = coat(0x940a05, 0.47)
  const colors = (obj, shade) => {
    const pos = obj.geometry.getAttribute('position')
    const uv = obj.geometry.getAttribute('uv')
    const tint = new Float32Array(pos.count * 3)
    for (let i = 0; i < pos.count; i++) {
      const k = shade(uv.getX(i), uv.getY(i), pos.getX(i), pos.getY(i), pos.getZ(i))
      tint.fill(max(0.1, k), i * 3, i * 3 + 3)
    }
    obj.geometry.setAttribute('color', new T.BufferAttribute(tint, 3))
    return obj
  }
  // Sweep a softly rolled cushion profile. Thin transverse channels follow
  // the shape of the upholstery and roll into the rounded outside edges.
  function cushion(g, start, length, halfWidth, depth, seams, back = false, head = false) {
    const widthAt = (v) => halfWidth * (1 - (back ? 0.075 : 0) * v ** 3 - 0.052 * (2 * v - 1) ** 10)
    const groove = (u, v, i) => v - seams[i] - 0.056 * (u * u - 0.35) * (i % 2 ? -1 : 1)
    const cover = (u, v) => {
      const x = 2 * u - 1,
        end = 2 * v - 1
      const edge = abs(x) ** 10
      const roll = 1 - sqrt(max(0, 1 - edge))
      const nose = 1 - sqrt(max(0, 1 - end ** 12))
      const loft = sin(v * PI)
      let h = depth * (0.96 - 0.42 * roll - 0.4 * nose)
      if (!head) {
        h += 0.026 * loft * (bump(abs(x) - 0.82, 0.205) - 0.64)
        h += back ? 0.014 * bump(v - 0.19, 0.13) - 0.007 * bump(v - 0.56, 0.22) : 0.017 - 0.049 * v
      }
      for (let i = 0; i < seams.length; i++) {
        const d = groove(x, v, i)
        h -= (0.0072 * bump(d, 0.018) + 0.008 * bump(d, 0.052)) * (1 - 0.87 * edge)
      }
      const t = start + v * length
      const z = x * widthAt(v)
      return back ? [-h, t, z] : [t, h, z]
    }
    const face = surface(g, upholstery, 32, head ? 12 : 56, cover)
    colors(face, (u, v) => {
      const x = 2 * u - 1
      let shade = 0.98 - 0.32 * x ** 6 - 0.19 * (v * 2 - 1) ** 8 + 0.094 * x + 0.06 * v
      if (!head) shade *= back ? 0.75 + 0.24 * v : 0.84 + 0.13 * Math.cos(v * PI)
      if (!head) shade -= 0.31 * (back ? (1 - v) ** 8 : v ** 8)
      for (let i = 0; i < seams.length; i++) shade -= 0.33 * bump(groove(x, v, i), 0.028)
      return max(0.22, shade)
    })
    // The rolled edge and its piping continue around all four sides.
    for (let k = 0; k < 4; k++) {
      const border = (t) => (k < 2 ? cover(k, t) : cover(t, k - 2))
      const wall = surface(g, upholstery, k < 2 ? 56 : 32, 6, (u, v) => {
        const p = border(u)
        const a = back ? 0 : 1
        p[a] = lerp(p[a], back ? 0.046 : -0.044, v)
        p[2] *= 1 + 0.012 * sin(PI * v) - 0.066 * v * v
        return p
      })
      colors(wall, (u, v) => 0.64 - 0.47 * v)
      line(g, thread, 0.00135, border, 26)
    }
    for (let i = 0; i < seams.length; i++) {
      line(
        g,
        bolster,
        0.00155,
        (u) => {
          const p = cover(u, seams[i] + 0.056 * ((2 * u - 1) ** 2 - 0.35) * (i % 2 ? -1 : 1))
          p[back ? 0 : 1] += back ? -0.002 : 0.002
          return p
        },
        28,
      )
    }
  }
  for (const s of [-1, 1]) {
    const z = 0.357 * s
    // Rails, recessed plinth, seat side shields and tilting back.
    for (const track of [-0.189, 0.189]) {
      box(root, seal, [0.072, 0.338, z + track], [0.661, 0.036, 0.042], 0.008)
      box(root, trim, [0.069, 0.355, z + track], [0.543, 0.017, 0.023], 0.004)
    }
    box(root, dark, [0.082, 0.395, z], [0.546, 0.09, 0.516], 0.039)
    box(root, matte, [0.055, 0.43, z], [0.591, 0.066, 0.575], 0.032)
    const base = group(root, 0, 0.461, z)
    cushion(base, -0.233, 0.58, 0.286, 0.088, [0.248, 0.681])
    const back = group(root, 0.354, 0.494, z)
    back.rotation.z = -0.26
    box(back, dark, [0.061, 0.281, 0], [0.107, 0.638, 0.524], 0.05)
    cushion(back, 0.009, 0.561, 0.285, 0.091, [0.295, 0.645], true)
    const head = group(back, 0.021, 0.592, 0)
    head.rotation.z = 0.12
    for (const k of [-1, 1]) line(back, chrome, 0.008, (t) => [0.031, 0.536 + 0.099 * t, 0.093 * k], 5)
    box(head, matte, [0.029, 0.098, 0], [0.102, 0.186, 0.316], 0.047)
    cushion(head, 0, 0.191, 0.168, 0.072, [], true, true)
    // Belt webbing, upper loop, sliding latch plate and the red release.
    const strap = (u, v) => [
      0.31 + 0.217 * v + 0.042 * (u - 0.5) - 0.019 * sin(PI * v),
      0.396 + 0.741 * v,
      (0.666 + 0.023 * v - 0.015 * (u - 0.5)) * s,
    ]
    surface(root, seal, 3, 18, strap)
    for (const u of [0.05, 0.95]) line(root, matte, 0.001, (t) => strap(u, t), 14)
    box(root, dark, [0.546, 1.125, 0.691 * s], [0.093, 0.066, 0.043], 0.016).rotation.z = -0.22
    box(root, trim, [0.435, 0.851, 0.685 * s], [0.059, 0.022, 0.019], 0.005).rotation.z = -0.25
    box(root, satin, [0.447, 0.826, 0.686 * s], [0.022, 0.046, 0.009], 0.003)
    box(root, gloss, [0.218, 0.52, 0.069 * s], [0.079, 0.099, 0.034], 0.012).rotation.z = 0.26
    box(root, buckle, [0.202, 0.562, 0.069 * s], [0.048, 0.015, 0.027], 0.005).rotation.z = 0.26
    // Inner quarter panel and lower wheel well cover.
    box(root, charcoal, [0.585, 0.753, 0.709 * s], [0.144, 0.714, 0.104], 0.048).rotation.z = -0.295
    box(root, dark, [0.456, 0.486, 0.693 * s], [0.216, 0.237, 0.097], 0.036).rotation.z = -0.28
    box(root, charcoal, [-0.858, 0.542, 0.742 * s], [0.184, 0.428, 0.101], 0.044).rotation.z = -0.127
    box(root, matte, [-0.84, 0.802, 0.746 * s], [0.22, 0.238, 0.102], 0.028)
    // The leading edge of the floor rises into the toe board under the dashboard.
    surface(root, dark, 16, 1, (u, v) => {
      const x = lerp(-0.902, -0.552, u)
      return [x, 0.31 + (0.013 + 0.25 * clamp((-x - 0.576) / 0.324) ** 1.76) * v, 0.751 * s]
    })
    // Headliner, sun shade and cabin camera surround.
    box(root, headliner, [-0.053, 1.406, 0.339 * s], [0.174, 0.034, 0.43], 0.015).rotation.z = 0.094
  }
  // Liner over the forward sensor package and the two seat-belt pillars.
  for (const s of [-1, 1]) {
    box(root, matte, [0.509, 0.768, 0.738 * s], [0.249, 0.79, 0.082], 0.032).rotation.z = -0.302
    box(root, matte, [-0.804, 0.853, 0.768 * s], [0.23, 0.129, 0.064], 0.018).rotation.z = -0.06
  }
  // Headliner pod, camera and twin dome lenses with the central stop button.
  const pod = group(root, -0.105, 1.386, 0)
  pod.rotation.z = 0.103
  box(pod, headliner, [0, 0.023, 0], [0.338, 0.071, 0.218], 0.034)
  box(pod, dark, [0.018, -0.012, 0], [0.187, 0.016, 0.169], 0.008)
  box(pod, headliner, [0.018, -0.017, 0], [0.181, 0.013, 0.164], 0.006)
  box(pod, seal, [0.025, -0.023, 0], [0.047, 0.009, 0.137], 0.004)
  for (const s of [-1, 1]) {
    box(pod, glow, [0.025, -0.028, 0.045 * s], [0.035, 0.006, 0.036], 0.003)
    for (let i = 0; i < 6; i++)
      box(pod, seal, [-0.016, -0.024, s * (0.018 + 0.007 * i)], [0.012, 0.001, 0.002], 0)
  }
  box(pod, gloss, [0.025, -0.029, 0], [0.032, 0.008, 0.047], 0.004)
  const label = document.createElement('canvas')
  label.width = 128
  label.height = 48
  const print = label.getContext('2d')
  print.fillStyle = '#ff5e54'
  print.font = 'bold 42px Arial'
  print.textAlign = 'center'
  print.fillText('STOP', 64, 40)
  const lettering = new T.CanvasTexture(label)
  lettering.colorSpace = T.SRGBColorSpace
  // Local up on the underside points toward the back of the vehicle.
  mesh(
    pod,
    new T.PlaneGeometry(0.032, 0.012),
    new T.MeshBasicMaterial({ map: lettering, transparent: true, toneMapped: false }),
    0.025,
    -0.0332,
    0,
  ).rotation.set(PI / 2, PI / 2, 0, 'YXZ')
  const camera = group(pod, -0.111, -0.014, 0)
  camera.rotation.z = 0.59
  box(camera, dark, [0, 0.005, 0], [0.075, 0.041, 0.108], 0.019)
  box(camera, gloss, [0, -0.015, 0], [0.041, 0.006, 0.072], 0.003)
  mesh(camera, new T.CylinderGeometry(0.014, 0.014, 0.003, 32), trim, 0, -0.019, 0)
  mesh(camera, new T.CylinderGeometry(0.012, 0.012, 0.003, 32), black, 0, -0.021, 0)
  mesh(camera, new T.SphereGeometry(0.009, 20, 10), gloss, 0, -0.022, 0).scale.y = 0.3
  mesh(camera, new T.SphereGeometry(0.0012, 8, 6), satin, -0.003, -0.024, 0.003)
  // Shared console with a shallow padded lid and recessed cup holders.
  box(root, dark, [0.071, 0.458, 0], [0.566, 0.177, 0.147], 0.039)
  box(root, gloss, [-0.109, 0.543, 0], [0.204, 0.025, 0.125], 0.012)
  for (const x of [-0.158, -0.063]) {
    mesh(root, new T.CylinderGeometry(0.044, 0.043, 0.005, 32), black, x, 0.557, 0)
    mesh(root, new T.TorusGeometry(0.044, 0.002, 6, 32), trim, x, 0.559, 0).rotation.x = PI / 2
  }
  box(root, matte, [0.187, 0.596, 0], [0.358, 0.123, 0.126], 0.027)
  box(root, bolster, [0.185, 0.659, 0], [0.368, 0.054, 0.138], 0.024)
  for (const s of [-1, 1]) line(root, thread, 0.001, (t) => [0.03 + 0.307 * t, 0.679, 0.06 * s], 8)
  // Continuous broad footwell, shaded underneath the seats and toe board.
  colors(
    surface(root, carpet, 44, 36, (u, v) => {
      const x = lerp(-0.904, 0.68, u)
      return [x, 0.319 + 0.25 * clamp((-x - 0.576) / 0.324) ** 1.76, (2 * v - 1) * 0.752]
    }),
    (u, v, x, y, z) =>
      0.72 - 0.46 * bump(x - 0.093, 0.434) - 0.33 * (2 * v - 1) ** 6 - 0.52 * bump(x + 0.851, 0.169),
  )
  // Continuous moulded floor mat with a bound edge across the footwell.
  const mat = (u, v) => {
    const x = lerp(-0.796, -0.135, u)
    const edge = (2 * u - 1) ** 12
    const z = (2 * v - 1) * (0.639 - 0.038 * edge)
    const rise = 0.25 * clamp((-x - 0.576) / 0.324) ** 1.76
    return [x, 0.325 + rise + 0.007 * (2 * v - 1) ** 10, z]
  }
  const felt = texture.clone()
  felt.repeat.set(5, 10)
  const insert = coat(0x494748, 0.95, 0, { bumpMap: felt, bumpScale: 0.14, vertexColors: true })
  colors(
    surface(root, insert, 40, 36, mat),
    (u, v) => (0.39 + 0.49 * sin(PI * u)) * (1 - 0.55 * (2 * v - 1) ** 4) * (0.43 + 0.57 * clamp(u * 3)),
  )
  for (const edge of [0, 1]) {
    line(root, matte, 0.0036, (u) => mat(u, edge))
    line(root, matte, 0.0036, (v) => mat(edge, v))
  }
  colors(
    surface(root, carpet, 24, 10, (u, v) => [-0.867 + 0.035 * v, 0.484 + 0.322 * v, (2 * u - 1) * 0.73]),
    (u, v) => (0.4 - 0.23 * (2 * u - 1) ** 6) * (1 - v),
  )

  // Sweep the padded brow, recessed vent, brushed reveal and kick panel along the cabin.
  const pad = coat(0x272626, 0.73, 0.07, { bumpMap: texture, bumpScale: 0.035, vertexColors: true })
  const reveal = coat(0x887c6e, 0.38, 0.54, { vertexColors: true })
  const lower = coat(0x302e2d, 0.62, 0.08, { vertexColors: true })
  function section(mat, profile, span = 0.782, shade) {
    const path = new T.CatmullRomCurve3(profile.map(([x, y]) => new T.Vector3(x, y, 0)))
    const count = profile.length * 3
    const points = path.getPoints(count)
    const panel = surface(root, mat, 72, count, (u, v) => {
      const p = points[Math.round(v * count)]
      const z = (2 * u - 1) * span
      const side = z / 0.782
      return [p.x - 0.021 * side ** 2 + 0.034 * side ** 6, p.y - 0.008 * side ** 2, z]
    })
    if (shade)
      colors(panel, (u, v, x, y, z) => shade(v) * (0.99 - 0.27 * (2 * u - 1) ** 10 - 0.29 * bump(z, 0.206)))
  }
  section(
    pad,
    [
      [-1.061, 0.942],
      [-0.913, 0.943],
      [-0.786, 0.933],
      [-0.703, 0.92],
      [-0.696, 0.914],
      [-0.697, 0.903],
      [-0.703, 0.9],
      [-0.749, 0.899],
    ],
    0.782,
    (v) => 0.54 + 0.42 * sin(PI * v),
  )
  section(black, [
    [-0.749, 0.901],
    [-0.742, 0.896],
    [-0.739, 0.866],
    [-0.72, 0.852],
  ])
  section(
    reveal,
    [
      [-0.736, 0.866],
      [-0.713, 0.85],
      [-0.688, 0.838],
      [-0.677, 0.833],
      [-0.674, 0.83],
      [-0.678, 0.825],
      [-0.695, 0.823],
    ],
    0.783,
    (v) => 0.64 + 0.33 * sin(PI * v),
  )
  section(
    lower,
    [
      [-0.694, 0.824],
      [-0.678, 0.821],
      [-0.676, 0.814],
      [-0.681, 0.781],
      [-0.685, 0.775],
      [-0.698, 0.771],
      [-0.702, 0.761],
      [-0.738, 0.709],
      [-0.764, 0.69],
      [-0.91, 0.677],
    ],
    0.782,
    (v) => 1 - 0.81 * v,
  )
  section(seal, [
    [-0.685, 0.778],
    [-0.687, 0.771],
    [-0.705, 0.765],
  ])
  section(
    satin,
    [
      [-0.735, 0.871],
      [-0.731, 0.867],
      [-0.726, 0.864],
    ],
    0.717,
  )
  section(
    glow,
    [
      [-0.735, 0.879],
      [-0.734, 0.877],
      [-0.733, 0.875],
    ],
    0.707,
  )
  for (const s of [-1, 1]) {
    box(root, matte, [-0.777, 0.833, 0.769 * s], [0.174, 0.137, 0.064], 0.012)
    box(root, trim, [-0.735, 0.871, 0.723 * s], [0.041, 0.056, 0.029], 0.008).rotation.x = -0.57 * s
  }
  // Acoustic grille at the base of the windshield.
  box(root, dark, [-0.998, 0.942, 0], [0.11, 0.044, 1.288], 0.022)
  for (let n = 0; n < 7; n++)
    line(root, seal, 0.0022, (u) => [-1.02 + n * 0.008, 0.9635, (u - 0.5) * 1.238], 4)
  box(root, dark, [-0.714, 0.832, 0], [0.313, 0.131, 0.149], 0.027)
  // Active screen diagonal is 21 inches. The 16:10 ratio is estimated
  // from the front elevation in Tesla's responder guide.
  const unit = (21 * 0.0254) / Math.hypot(16, 10)
  const sw = 16 * unit,
    sh = 10 * unit
  const mount = group(root, -0.571, 0.867, 0)
  mount.rotation.z = 0.119
  box(mount, trim, [0, 0, 0], [0.024, sh + 0.016, sw + 0.016], 0.009)
  box(mount, gloss, [0.009, 0, 0], [0.013, sh + 0.014, sw + 0.014], 0.006)
  const tex = new T.CanvasTexture(display())
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  mesh(
    mount,
    new T.PlaneGeometry(sw, sh),
    new T.MeshBasicMaterial({ map: tex, toneMapped: false }),
    0.0157,
    0,
    0,
  ).rotation.y = PI / 2
  // Recessed window switches with mirrored, backlit window symbols.
  const rocker = group(mount, 0.004, -sh / 2 - 0.017, 0)
  const legend = lit(0xe4e5e4)
  box(rocker, seal, [-0.019, 0.003, 0], [0.059, 0.03, 0.133], 0.009)
  box(rocker, black, [0.009, 0, 0], [0.008, 0.023, 0.119], 0.003)
  for (const s of [-1, 1]) {
    const button = group(rocker, 0.013, 0, s * 0.029)
    button.name = s > 0 ? 'windowLeft' : 'windowRight'
    button.scale.z = s
    box(button, matte, [0, 0, 0], [0.012, 0.021, 0.056], 0.002)
    box(button, matte, [0.006, -0.004, 0], [0.007, 0.012, 0.055], 0.002)
    const icon = (z, y) => [0.0097, -0.004 + y, z]
    line(button, legend, 0.00055, (t) => icon(0.008 - 0.016 * t, 0.0027 - 0.0054 * t ** 3), 14)
    line(button, legend, 0.00055, (t) => icon(0.008 - 0.016 * t, -0.0027), 4)
    line(button, legend, 0.00055, (t) => icon(0.008, 0.0027 - 0.0054 * t), 4)
  }
  // Tie-down recesses, rear threshold, latch striker and channels in the liner.
  box(root, dark, [2.076, 0.462, 0], [0.092, 0.027, 1.168], 0.012)
  box(root, matte, [2.078, 0.474, 0], [0.061, 0.008, 1.074], 0.004)
  box(root, black, [2.077, 0.477, 0], [0.063, 0.008, 0.134], 0.004)
  line(root, satin, 0.004, (t) => [2.076, 0.477 + 0.024 * sin(PI * t), 0.028 * cos(PI * t)], 16)
  for (const s of [-1, 1]) {
    for (const x of [1.014, 1.929]) {
      box(root, seal, [x, 0.469, 0.507 * s], [0.092, 0.009, 0.08], 0.004)
      line(root, trim, 0.003, (t) => [x + 0.032 * sin(t * PI), 0.475, 0.507 * s + 0.024 * cos(t * PI)], 14)
    }
    for (let k = 0; k < 5; k++)
      box(root, seal, [2.073, 0.479, (0.154 + k * 0.07) * s], [0.039, 0.003, 0.023], 0.001)
    line(root, seal, 0.009, (t) => [0.913 + 1.156 * t, 0.466, 0.594 * s], 8)
    line(root, seal, 0.009, (t) => [0.916, 0.48 + 0.724 * t, 0.446 * s], 8)
  }
  box(root, seal, [0.907, 1.226, 0], [0.025, 0.062, 0.19], 0.012)
  mesh(root, new T.SphereGeometry(0.013, 12, 8), gloss, 0.92, 1.215, 0)
  return tex
}

// Original passenger display. viewroom.js renders the current model into
// the right panel at (259,69), with an area of 532 by 296 pixels.
function display() {
  const canvas = document.createElement('canvas')
  canvas.width = 800
  canvas.height = 500
  const c = canvas.getContext('2d')
  c.lineCap = 'round'
  c.lineJoin = 'round'
  function round(x, y, w, h, r, color) {
    c.fillStyle = color
    c.beginPath()
    c.roundRect(x, y, w, h, r)
    c.fill()
  }
  function dot(x, y, r, color) {
    c.fillStyle = color
    c.beginPath()
    c.arc(x, y, r, 0, Math.PI * 2)
    c.fill()
  }
  function stroke(path, color, width = 2) {
    c.strokeStyle = color
    c.lineWidth = width
    c.stroke(new Path2D(path))
  }
  function text(str, x, y, px, color = '#f6f6fa', weight = 500) {
    c.font = weight + ' ' + px + 'px Arial,sans-serif'
    c.fillStyle = color
    c.fillText(str, x, y)
  }
  function gradient(...items) {
    const grad = c.createLinearGradient(0, 0, 0, 450)
    items.forEach(([v, color]) => grad.addColorStop(v, color))
    return grad
  }
  c.fillStyle = gradient(
    [0, '#2c292b'],
    [0.22, '#615450'],
    [0.655, '#b59e8a'],
    [0.67, '#d9c2aa'],
    [1, '#353033'],
  )
  c.fillRect(0, 0, 800, 500)
  const glow = c.createRadialGradient(503, 255, 0, 503, 255, 350)
  glow.addColorStop(0, '#fff3dc70')
  glow.addColorStop(1, '#fff3dc00')
  c.fillStyle = glow
  c.fillRect(0, 0, 800, 450)
  text('RoboRide', 20, 43, 30, '#fff', 600)
  text('NORTHWEST ARKANSAS', 21, 62, 10, '#efebe6')
  stroke('M688 24h19v13h-19zm4 0v-4a5.5 5.5 0 0 1 11 0v4 M720 24h16v12h-16zm16 4 6-4v12l-6-4', '#dfdcda', 1.7)
  text('70°', 756, 38, 19)
  // Street grid, parks, route and pickup marker.
  c.save()
  round(18, 78, 230, 247, 11, '#24262c')
  c.clip()
  c.save()
  c.translate(128, 212)
  c.rotate(-0.48)
  for (let i = -6; i <= 6; i++) {
    for (let j = -9; j <= 9; j++) {
      const x = i * 32,
        y = j * 22
      round(x, y, 29, 19, 2, (i * 3 + j) % 7 === 3 ? '#2f4840' : '#32353a')
      if ((i * 5 + j) % 7 !== 2) round(x + 3, y + 4, 16 + 4 * Math.sin(j), 9, 1, '#41444a')
    }
  }
  c.restore()
  stroke('M19 260Q176 220 201 118Q243 30 295 114 M75 78L170 281', '#626571', 5)
  const route = 'M64 242 L144 200 L124 161 L178 132 L165 108'
  stroke(route, '#17345b', 10)
  stroke(route, '#4d9afa', 6)
  dot(64, 242, 10, '#fff')
  dot(64, 242, 6, '#4d9afa')
  dot(165, 108, 8, '#f76864')
  dot(165, 108, 3, '#fff')
  c.fillStyle = gradient([0, '#15171b00'], [0.52, '#15171b00'], [0.63, '#15171bec'], [1, '#15171b'])
  c.fillRect(18, 196, 230, 132)
  text('Bentonville', 32, 289, 19, 'white', 600)
  text('Northwest Arkansas', 32, 309, 13, '#bbbfc9')
  c.restore()
  round(18, 333, 230, 101, 11, '#151518de')
  text('Welcome aboard', 33, 372, 21, 'white', 600)
  text('Two seats  ·  All electric', 34, 400, 15, '#cfcbca')
  // An original climate and media dock based on the passenger display layout.
  round(0, 450, 800, 50, 0, '#111216')
  for (let i = 0; i < 2; i++) {
    c.save()
    c.translate(i ? 701 : 99, 474)
    c.scale(i ? -1 : 1, 1)
    dot(-7, -8, 3, '#ecebf0')
    stroke('M-12 -4l5 12H7m-14-10 4 6h8l3 6M-1-5l6-5m-6 5v-5m0 5h5', '#ecebf0', 2)
    c.restore()
  }
  text('Left', 23, 481, 16)
  text('Right', 733, 481, 16)
  round(147, 462, 26, 26, 7, '#193550')
  text('A', 152, 481, 17, '#76d8f1', 600)
  dot(204, 475, 13, '#29b779')
  stroke('M199 480v-11l11-2v11', '#112c27', 2)
  dot(196, 480, 3, '#112c27')
  dot(207, 478, 3, '#112c27')
  round(234, 466, 27, 19, 6, '#d84643')
  c.fillStyle = '#fff'
  c.fill(new Path2D('M245 470v11l8-5z'))
  round(279, 462, 26, 26, 6, '#424657')
  stroke('M285 475h8m-4-4v8', '#fff', 2)
  dot(299, 475, 2, '#ef7f81')
  stroke('M367 471l-4 4 4 4m60-8 4 4-4 4', '#a9aab0')
  text('70°', 380, 483, 22)
  round(480, 462, 26, 26, 6, '#b6d2de')
  dot(493, 475, 7, '#37627e')
  c.fillStyle = '#eee'
  c.fill(new Path2D('M544 468v14l11-7zM584 468v14l10-7zM626 472h5l6-5v16l-6-5h-5z'))
  stroke('M595 468v14m46-11q4 4 0 8m4-11q6 7 0 14', '#eee')
  return canvas
}
