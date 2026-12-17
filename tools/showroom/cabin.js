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
  const upholstery = coat(0x766e66, 0.56, 0.035, { vertexColors: true, bumpMap: texture, bumpScale: 0.028 })
  const thread = coat(0x77716c, 0.66)
  const bolster = coat(0x535050, 0.58)
  const carpet = coat(0x383636, 0.97, 0, { vertexColors: true, bumpMap: texture, bumpScale: 0.08 })
  const trim = coat(0x585453, 0.34, 0.48)
  const matte = coat(0x2e2c2d, 0.56)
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
    box(root, matte, [-0.84, 0.798, 0.746 * s], [0.226, 0.265, 0.102], 0.042)
    // The leading edge of the floor rises into the toe board under the dashboard.
    surface(root, dark, 16, 1, (u, v) => {
      const x = lerp(-0.902, -0.552, u)
      return [x, 0.31 + (0.013 + 0.25 * clamp((-x - 0.576) / 0.324) ** 1.76) * v, 0.751 * s]
    })
    // Headliner, sun shade and cabin camera surround.
    box(root, matte, [-0.053, 1.406, 0.339 * s], [0.174, 0.034, 0.43], 0.015).rotation.z = 0.094
  }
  // Liner over the forward sensor package and the two seat-belt pillars.
  for (const s of [-1, 1]) {
    box(root, matte, [0.509, 0.768, 0.738 * s], [0.249, 0.79, 0.082], 0.032).rotation.z = -0.302
    box(root, matte, [-0.804, 0.87, 0.768 * s], [0.265, 0.17, 0.064], 0.03).rotation.z = 0.16
  }
  box(root, dark, [-0.134, 1.395, 0], [0.314, 0.054, 0.222], 0.026).rotation.z = 0.135
  box(root, matte, [-0.093, 1.374, 0], [0.176, 0.031, 0.148], 0.014)
  box(root, gloss, [-0.197, 1.365, 0], [0.074, 0.024, 0.118], 0.012)
  mesh(root, new T.SphereGeometry(0.013, 12, 8), gloss, -0.164, 1.356, 0)
  box(root, glow, [-0.071, 1.356, 0], [0.019, 0.007, 0.083], 0.003)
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
  surface(root, matte, 12, 2, (u, v) => [-0.867 + 0.035 * v, 0.484 + 0.322 * v, (2 * u - 1) * 0.73])

  // Narrow continuous air outlet, recessed amber accent and instrument shelf.
  const strip = (mat, x, y, w, h, d, round = 0.009) => {
    const m = box(root, mat, [x, y, 0], [d, h, w], round)
    const p = m.geometry.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i) / 0.8
      p.setX(i, p.getX(i) - 0.044 * z ** 2 + 0.072 * z ** 6)
    }
    m.geometry.computeVertexNormals()
    return m
  }
  strip(dark, -0.893, 0.745, 1.524, 0.171, 0.359, 0.051)
  strip(matte, -0.88, 0.811, 1.545, 0.08, 0.364, 0.032)
  strip(trim, -0.842, 0.834, 1.545, 0.031, 0.303, 0.013)
  strip(black, -0.878, 0.871, 1.488, 0.052, 0.329, 0.014)
  strip(glow, -0.706, 0.866, 1.446, 0.011, 0.008, 0.003)
  strip(satin, -0.705, 0.856, 1.456, 0.005, 0.01, 0.002)
  strip(matte, -0.875, 0.91, 1.587, 0.051, 0.389, 0.023)
  strip(matte, -0.975, 0.938, 1.314, 0.033, 0.105, 0.014)
  strip(seal, -0.982, 0.952, 1.279, 0.007, 0.055, 0.003)
  box(root, dark, [-0.752, 0.801, 0], [0.252, 0.146, 0.139], 0.027)
  const mount = group(root, -0.615, 0.846, 0)
  mount.rotation.z = 0.102
  box(mount, trim, [0, 0, 0], [0.026, 0.276, 0.477], 0.011)
  box(mount, gloss, [0.009, 0, 0], [0.016, 0.273, 0.475], 0.007)
  const tex = new T.CanvasTexture(display())
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  mesh(
    mount,
    new T.PlaneGeometry(0.459, 0.258),
    new T.MeshBasicMaterial({ map: tex, toneMapped: false }),
    0.0178,
    0,
    0,
  ).rotation.y = PI / 2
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

// Original route illustration. The renderer adds the car to the right pane.
function display() {
  const canvas = document.createElement('canvas')
  canvas.width = 800
  canvas.height = 450
  const c = canvas.getContext('2d')

  function dot(x, y, r, col) {
    c.fillStyle = col
    c.beginPath()
    c.arc(x, y, r, 0, Math.PI * 2)
    c.fill()
  }
  function paint(y, h, stops) {
    const g = c.createLinearGradient(0, y, 0, y + h)
    stops.forEach(([t, color]) => g.addColorStop(t, color))
    return g
  }
  c.fillStyle = paint(0, 450, [
    [0, '#2d2b2d'],
    [0.64, '#9d9186'],
    [0.65, '#c6b6a6'],
    [0.93, '#29272a'],
  ])
  c.fillRect(0, 0, 800, 450)
  c.fillStyle = '#fff'
  c.font = 'bold 33px sans-serif'
  c.fillText('RoboRide', 22, 48)
  c.fillStyle = '#181a1f'
  c.fillRect(20, 77, 229, 223)
  c.save()
  c.beginPath()
  c.rect(20, 77, 229, 223)
  c.clip()
  c.strokeStyle = '#393b42'
  c.lineWidth = 6
  for (let i = 0; i < 15; i++) {
    c.beginPath()
    c.moveTo(i * 32 - 140, 0)
    c.lineTo(i * 32 + 65, 324)
    c.stroke()
    c.beginPath()
    c.moveTo(0, i * 32)
    c.lineTo(270, i * 32 - 176)
    c.stroke()
  }
  c.strokeStyle = '#4295ef'
  c.lineWidth = 8
  c.stroke(new Path2D('M64 249 L147 196 L113 142 L181 99'))
  dot(64, 249, 11, '#fff')
  dot(181, 99, 10, '#e15151')
  c.restore()
  c.fillStyle = '#28262b'
  c.fillRect(20, 316, 229, 79)
  c.fillStyle = '#fff'
  c.font = '24px sans-serif'
  c.fillText('Welcome aboard', 39, 365)
  c.fillStyle = '#f1f0e9'
  c.font = 'bold 18px sans-serif'
  c.textAlign = 'right'
  c.fillText('20°', 774, 39)
  c.textAlign = 'left'
  c.fillStyle = '#17171a'
  c.fillRect(0, 410, 800, 40)
  for (let i = 0; i < 9; i++)
    dot(
      170 + 58 * i,
      430,
      8,
      ['#888', '#c5bb9c', '#6ebe80', '#bd4d3d', '#d5d6db', '#4067a8', '#dedee6', '#888', '#999'][i],
    )
  return canvas
}
