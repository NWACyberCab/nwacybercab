import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Share draw calls across fixed surfaces. Keep glass, hinges and the mirrored
// halves separate so each rigid assembly can still move and be picked.
function batch(parent) {
  const sets = new Map()
  for (const child of parent.children) {
    if (child.isGroup) {
      batch(child)
      continue
    }
    if (!child.isMesh || child.material.transparent) continue
    const key = child.material.uuid + !!child.geometry.index
    if (!sets.has(key)) sets.set(key, [])
    sets.get(key).push(child)
  }
  for (const siblings of sets.values()) {
    if (siblings.length < 2) continue
    const merged = mergeGeometries(
      siblings.map((m) => {
        m.updateMatrix()
        return m.geometry.applyMatrix4(m.matrix)
      }),
    )
    if (!merged) throw new Error('Incompatible showroom surfaces')
    parent.remove(...siblings)
    mesh(parent, merged, siblings[0].material)
    for (const item of siblings) item.geometry.dispose()
  }
}
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
const { sin, cos, PI, sqrt, abs, exp, max, min, pow } = Math
const lerp = (a, b, t) => a + (b - a) * t,
  mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], t))
const clamp = (t) => min(1, max(0, t)),
  sq = (t) => t * t,
  bump = (x, w) => exp(-sq(x / w))
function curve(keys, x) {
  let i = 0
  while (i < keys.length - 2 && keys[i + 1][0] < x) i++
  const [a, y] = keys[i],
    [b, z] = keys[i + 1],
    [p, u] = keys[max(0, i - 1)],
    [q, v] = keys[min(keys.length - 1, i + 2)]
  const t = clamp((x - a) / (b - a))
  return (
    lerp(y, z, t * t * (3 - 2 * t)) +
    (b - a) * t * (1 - t) * (((z - u) / (b - p)) * (1 - t) - ((v - y) / (q - a)) * t)
  )
}
const vec = (p) => new T.Vector3(...p)
function group(parent, x = 0, y = 0, z = 0) {
  const g = new T.Group()
  g.position.set(x, y, z)
  parent.add(g)
  return g
}
function mesh(g, geometry, material, x = 0, y = 0, z = 0) {
  const m = new T.Mesh(geometry, material)
  m.position.set(x, y, z)
  g.add(m)
  return m
}
function surface(g, mat, n, m, fn) {
  const pos = [],
    uv = [],
    idx = []
  for (let j = 0; j <= m; j++)
    for (let i = 0; i <= n; i++) {
      const u = i / n,
        v = j / m,
        k = j * (n + 1) + i
      pos.push(...fn(u, v))
      uv.push(u, v)
      if (i < n && j < m) idx.push(k, k + 1, k + n + 1, k + n + 1, k + 1, k + n + 2)
    }
  const geom = new T.BufferGeometry()
  geom.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geom.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geom.setIndex(idx)
  geom.computeVertexNormals()
  return mesh(g, geom, mat)
}
function line(g, mat, r, fn, n = 32) {
  const pts = Array.from({ length: n + 1 }, (_, i) => vec(fn(i / n)))
  return mesh(g, new T.TubeGeometry(new T.CatmullRomCurve3(pts), n, r, 8, false), mat)
}
function box(g, mat, p, size, r = 0.012) {
  return mesh(g, r ? new RoundedBoxGeometry(...size, 3, r) : new T.BoxGeometry(...size), mat, ...p)
}
const finish = (color, metalness = 0.1, roughness = 0.45, opts = {}) =>
  new T.MeshStandardMaterial({ color, metalness, roughness, side: T.DoubleSide, ...opts })
const lit = (color) => new T.MeshBasicMaterial({ color, side: T.DoubleSide, toneMapped: false })
const gold = finish(0xe0b471, 0.785, 0.24),
  rim = finish(0xe5bd79, 0.62, 0.33),
  silk = finish(0xd8b173, 0.77, 0.305)
const rubber = finish(0x171719, 0.05, 0.76),
  dark = finish(0x131417, 0.14, 0.52, { envMapIntensity: 0.44 }),
  seal = finish(0x08080a, 0.1, 0.63)
const gloss = finish(0x090a0c, 0.38, 0.18),
  black = lit(0x090809),
  chrome = finish(0xa5a6ac, 0.93, 0.18)
const glass = finish(0x0a0f16, 0.39, 0.115, {
  envMapIntensity: 0.44,
  transparent: true,
  opacity: 0.86,
  depthWrite: false,
})
glass.forceSinglePass = true
const white = lit(0xf3fbff),
  blue = lit(0xa6daff),
  red = lit(0xff3330),
  orange = lit(0xe99132)
const leather = finish(0x504c46, 0, 0.7, { envMapIntensity: 0.49 }),
  piping = finish(0x82796a, 0, 0.55),
  charcoal = finish(0x262527, 0, 0.84, { envMapIntensity: 0.32 })
const wheels = [
  [-1.49, 0.384, 0.439],
  [1.38, 0.414, 0.466],
]

// x runs from the nose to the tail. The left half is mirrored in z.
function wheel(g, x, r, a) {
  const hub = group(g, x, r - 0.003, 0.804)
  function lathe(mat, profile, steps = 112) {
    const geo = new T.LatheGeometry(
      profile.map(([s, d]) => new T.Vector2(s * r, d)),
      steps,
    )
    mesh(hub, geo, mat).rotation.x = PI / 2
  }
  lathe(rubber, [
    [0.6, -0.1],
    [0.82, -0.12],
    [0.93, -0.117],
    [0.987, -0.087],
    [1, -0.055],
    [1, 0.058],
    [0.99, 0.08],
    [0.965, 0.102],
    [0.91, 0.115],
    [0.82, 0.122],
    [0.77, 0.11],
    [0.6, -0.1],
  ])
  for (let d of [-0.055, -0.02, 0.02, 0.055])
    lathe(black, [
      [1.001, d - 0.003],
      [1.001, d + 0.003],
    ])
  for (let j = 0; j < 72; j++) {
    const t = (2 * PI * j) / 72
    const block = box(hub, rubber, [r * 0.989 * cos(t), r * 0.989 * sin(t), 0.069], [0.006, 0.021, 0.06], 0)
    block.rotation.z = t
  }
  lathe(gloss, [
    [0, 0.115],
    [0.825, 0.115],
    [0.824, 0.124],
    [0.81, 0.131],
    [0.65, 0.13],
  ])
  lathe(rim, [
    [0.62, 0.136],
    [0.64, 0.138],
    [0.778, 0.136],
    [0.805, 0.132],
    [0.811, 0.129],
    [0.81, 0.125],
    [0.79, 0.12],
  ])
  lathe(silk, [
    [0, 0.113],
    [0.033, 0.114],
    [0.062, 0.124],
    [0.087, 0.125],
    [0.22, 0.126],
    [0.4, 0.129],
    [0.61, 0.135],
    [0.633, 0.136],
    [0.64, 0.135],
  ])
  lathe(gold, [
    [0.63, 0.136],
    [0.637, 0.138],
    [0.642, 0.139],
    [0.648, 0.138],
  ])
  lathe(rubber, [
    [0.876, 0.119],
    [0.88, 0.12],
    [0.884, 0.119],
  ])
  // Wheel well with a rolled return and a dark backing.
  surface(g, black, 96, 1, (u, v) => [x + a * cos(PI * u) * v, r + a * sin(PI * u) * v, 0.656])
  surface(g, seal, 96, 1, (u, v) => {
    const X = x + a * cos(PI * u),
      Y = r + a * sin(PI * u)
    return [X, Y, lerp(0.65, width(X, Y), v)]
  })
  for (const e of [-1, 1]) {
    const X = x + e * a
    surface(g, black, 1, 1, (u, v) => [X, lerp(base(X) - 0.102, r, v), lerp(0.65, width(X, r), u)])
  }
  line(
    g,
    gold,
    0.005,
    (u) => {
      const X = x + a * cos(PI * u),
        Y = r + a * sin(PI * u)
      return [X, Y, width(X, Y)]
    },
    80,
  )
}

const base = (x) => 0.321 + 0.02 * (x + 1) + 0.08 * clamp((x - 1) / 1.13)
const crease = (x) =>
  curve(
    [
      [-2.02, 0.716],
      [-1.49, 0.875],
      [-0.84, 0.884],
      [0.58, 0.989],
      [1.38, 1.024],
      [2.13, 0.978],
    ],
    x,
  )
function width(x, y) {
  const f = clamp((y - base(x)) / (crease(x) - base(x)))
  return (
    0.939 +
    0.025 * bump(x + 1.49, 0.48) +
    0.035 * bump(x - 1.38, 0.58) -
    0.108 * sq(clamp((-1.55 - x) / 0.47)) -
    0.03 * sq(clamp((x - 1.73) / 0.4)) -
    0.061 * sq(1 - f) +
    0.018 * sin(PI * f)
  )
}
const low = (x, y) => [x, y, width(x, y)]
const ridge = (x) => low(x, crease(x))
const belt = (x) => 0.969 + 0.096 * (x + 0.83) + 0.076 * pow(clamp((x - 0.55) / 0.56), 3)
const sill = (x) => [x, belt(x), 0.895 - 0.036 * (x + 0.83) - 0.037 * sq(clamp((x - 0.55) / 0.56))]
const rail = (x) =>
  curve(
    [
      [-0.83, 0.969],
      [-0.46, 1.258],
      [-0.18, 1.381],
      [0.11, 1.411],
      [0.48, 1.39],
      [0.88, 1.31],
      [1.11, 1.23124],
    ],
    x,
  )
const pane = (x, t) => [
  x,
  lerp(belt(x), rail(x), t),
  sill(x)[2] - (rail(x) - belt(x)) * (0.395 * t + 0.103 * t * t),
]
const roofEdge = (x) => [
  x,
  curve(
    [
      [-1, 0.964],
      [-0.56, 1.28],
      [-0.25, 1.42],
      [0.08, 1.477],
      [0.5, 1.45],
      [0.88, 1.38],
      [1.3, 1.26],
      [2.13, 0.978],
    ],
    x,
  ),
  curve(
    [
      [-1, 0.813],
      [-0.56, 0.724],
      [-0.16, 0.655],
      [0.34, 0.644],
      [0.88, 0.656],
      [1.5, 0.72],
      [2.13, width(2.13, 0.978)],
    ],
    x,
  ),
]
const nose = (t) => [-2.208 + 0.188 * pow(t, 4), 0.652 + 0.064 * pow(t, 4), width(-2.02, 0.716) * t]
const hoodEnd = (t) => [-1.107 + 0.107 * sq(t), 0.995 - 0.031 * sq(t), 0.813 * t]
function hood(u, t) {
  const p = mix(nose(t), hoodEnd(t), u)
  p[1] += sin(u * PI) * (0.068 + 0.051 * bump(t - 0.808, 0.109) + 0.045 * sq(t))
  return p
}
function front(g) {
  surface(g, gold, 64, 64, hood)
  line(g, seal, 0.0032, (u) => hood(u, 0.866))
  const corner = (u) => mix(hoodEnd(1), sill(-0.83), u)
  surface(g, gold, 64, 16, (u, v) => {
    const p = mix(hood(u, 1), ridge(lerp(-2.02, -0.83, u)), v)
    const a = v < 0.5 ? corner(v * 2) : mix(sill(-0.83), ridge(-0.83), 2 * v - 1)
    const b = mix(hoodEnd(1), ridge(-0.83), v)
    return p.map((c, i) => c + u ** 3 * (a[i] - b[i]))
  })
  // The narrow light bar wraps around into projector housings.
  function face(t, v) {
    let [x, y, z] = nose(t)
    const Y = lerp(base(-2.02), y, v)
    return [
      x + (0.016 * sq(1 - v) - 0.016 * sin(v * PI)) * (1 - t ** 4),
      Y,
      z + (width(-2.02, Y) - width(-2.02, y)) * t ** 3,
    ]
  }
  surface(g, gold, 64, 32, face)
  const strip = (mat, y, h, d) =>
    surface(g, mat, 72, 1, (u, v) => {
      const [x, Y, z] = nose(u)
      return [x - d, Y + y + h * v * (1 + 0.8 * u ** 6), z]
    })
  strip(gloss, -0.035, 0.025, 0.007)
  strip(chrome, -0.032, 0.008, 0.009)
  strip(blue, -0.021, 0.014, 0.01)
  strip(white, -0.017, 0.009, 0.011)
  function lamp(u, v) {
    let x = -2.02 + 0.185 * u,
      y = crease(x) - (0.052 - 0.017 * u) * (1 - v)
    return [x, y, width(x, y) + 0.004]
  }
  surface(g, gloss, 30, 5, lamp)
  surface(g, white, 30, 1, (u, v) => {
    let p = lamp(u, 0.78 + 0.14 * v)
    p[2] += 0.002
    return p
  })
  for (let j = 0; j < 6; j++) {
    let p = lamp(0.07 + j * 0.15, 0.45)
    mesh(g, new T.SphereGeometry(0.009, 12, 8), chrome, ...p)
  }
  const valance = (u, v) => {
    let [x, y, z] = face(u, 0)
    return [
      x + (-0.025 * v + 0.032 * sin(PI * v)) * (1 - u ** 4),
      lerp(y, 0.174 + 0.008 * u ** 4, v),
      z - 0.045 * v + 0.018 * sin(PI * v),
    ]
  }
  surface(g, dark, 64, 10, valance)
  line(g, gloss, 0.012, (u) => valance(u, 1))
  surface(g, black, 40, 2, (u, v) => {
    const p = valance(u * (0.78 + 0.08 * v), v * 0.76)
    p[0] -= 0.02
    return p
  })
  for (let k = 0; k < 4; k++)
    line(g, dark, 0.0035, (u) => {
      const p = valance(u * 0.77, 0.08 + k * 0.2)
      p[0] -= 0.023
      return p
    })
  for (let i = 0; i < 9; i++)
    box(g, dark, [-2.197 + 0.18 * (i * 0.088) ** 4, 0.251, 0.073 * i], [0.012, 0.074, 0.006], 0)
}

// Each rigid door includes the window, seal, outer skin and inner trim.
function side(g, d) {
  for (const [x, r, a] of wheels) {
    wheel(g, x, r, a)
    surface(g, gold, 100, 16, (u, v) => {
      const X = x - a * cos(u * PI),
        Y = r + a * sin(u * PI)
      return low(X, lerp(Y, crease(X), v))
    })
  }
  const A = (t) => -1.018 + 0.188 * t ** 1.7,
    B = (t) => 0.301 + 0.269 * t
  const panel = (u, t) => {
    const x = lerp(A(t), B(t), u)
    return low(x, lerp(base(x), crease(x), t))
  }
  // Vertical patches at either side of the arch radii.
  for (const [l, h] of [
    [() => -2.02, () => -1.929],
    [() => -1.051, A],
    [B, () => 0.914],
    [() => 1.846, () => 2.13],
  ]) {
    surface(g, gold, 28, 32, (u, t) => {
      const x = lerp(l(t), h(t), u)
      return low(x, lerp(base(x), crease(x), t))
    })
    surface(g, dark, 22, 8, (u, v) => {
      const x = lerp(l(0), h(0), u)
      return [
        x,
        lerp(base(x), 0.182 + 0.08 * max(0, x - 1), v),
        width(x, base(x)) - 0.045 * v + 0.018 * sin(v * PI),
      ]
    })
  }
  surface(g, dark, 50, 10, (u, v) => {
    const x = lerp(A(0), B(0), u)
    return [x, lerp(base(x), 0.182, v), width(x, base(x)) - 0.045 * v + 0.018 * sin(v * PI)]
  })
  line(g, gloss, 0.009, (u) => panel(u, 0))
  surface(d, gold, 40, 24, panel)
  const top = (x, v) => {
    const p = mix(ridge(x), sill(x), v)
    p[2] += 0.008 * sin(v * PI)
    return p
  }
  surface(d, gold, 48, 8, (u, v) => top(lerp(-0.83, 0.57, u), v))
  surface(g, gold, 28, 8, (u, v) => top(lerp(0.57, 1.11, u), v))
  const shell = (u, t) => (t < 0.8 ? panel(u, t / 0.8) : top(lerp(-0.83, 0.57, u), (t - 0.8) * 5))
  const inner = (u, t) => {
    const p = shell(u, t)
    p[2] -= 0.105 + 0.039 * sin(t * PI)
    return p
  }
  surface(d, charcoal, 28, 25, inner)
  for (const edge of [0, 1]) {
    for (const [a, b] of [
      [(t) => shell(edge, t), (t) => inner(edge, t)],
      [(u) => shell(u, edge), (u) => inner(u, edge)],
    ]) {
      surface(d, dark, 40, 3, (u, v) => mix(a(u), b(u), v))
      line(d, seal, 0.0036, a, 40)
    }
    surface(g, dark, 40, 1, (t, u) => mix(shell(edge, t), inner(edge, t), u))
    line(g, seal, 0.012, (t) => inner(edge, t), 40)
  }
  const arm = box(d, leather, [-0.16, 0.672, 0.775], [0.984, 0.064, 0.118], 0.031)
  arm.rotation.z = 0.094
  arm.rotation.y = 0.025
  line(d, piping, 0.004, (u) => inner(u, 0.69))
  line(d, white, 0.002, (u) => inner(u, 0.915))
  box(d, gloss, [0.1, 0.705, 0.743], [0.135, 0.018, 0.036], 0.007).rotation.z = 0.09
  box(d, dark, [-0.16, 0.467, 0.786], [0.93, 0.127, 0.077], 0.03)
  for (const [lo, hi, parent, mat] of [
    [-0.83, 0.57, d, glass],
    [0.57, 1.11, g, gloss],
  ]) {
    const windowPane = (u, v) => pane(lerp(lo, hi, u), v)
    surface(parent, mat, 64, 12, windowPane)
    line(parent, gloss, 0.012, (u) => windowPane(u, 0))
    line(parent, seal, 0.012, (u) => windowPane(u, 1))
    line(parent, seal, 0.011, (v) => windowPane(1, v))
  }
  line(g, seal, 0.016, (u) => pane(lerp(-0.83, 0.57, u), 1))
  // Camera pod and door release
  const pod = [
    [-1.297, 0.815, 0.975],
    [-1.166, 0.838, 0.978],
    [-1.222, 0.773, 0.972],
  ]
  surface(g, gold, 2, 2, (u, v) => mix(mix(pod[0], pod[1], u), pod[2], v))
  line(g, gloss, 0.014, (u) => mix(pod[1], pod[2], u))
  mesh(g, new T.SphereGeometry(0.016), gloss, -1.182, 0.82, 0.967)
  line(g, chrome, 0.004, (u) => pane(0.609 + u * 0.067, 0.057))
  line(g, orange, 0.004, (u) => low(-1.935, 0.32 + u * 0.169))
}
function canopy(g, hatch) {
  const windshield = (u, t) => {
    const x = lerp(-1, -0.16, u)
    const edge = roofEdge(x)
    return [x - lerp(0.107, 0.056, u) * (1 - t * t), edge[1] + 0.031 * (1 - t * t), edge[2] * t]
  }
  surface(g, glass, 56, 48, windshield)
  const trim = (u, v) => {
    let p = windshield(u, v)
    p[0] -= 0.003
    p[1] += 0.003
    return p
  }
  surface(g, gloss, 4, 44, (u, v) => trim(u * 0.06, v))
  surface(g, gloss, 4, 44, (u, v) => trim(1 - u * 0.049, v))
  surface(g, gloss, 48, 4, (u, v) => trim(u, 1 - v * 0.045))
  const roof = (x, t) => {
    const p = roofEdge(x)
    const k = clamp((2.13 - x) / 1.1)
    return [
      x - 0.056 * (1 - t * t) * clamp((0.88 - x) / 1.04) + 0.062 * (1 - t * t) * (1 - k),
      p[1] + (0.031 + 0.012 * (1 - k)) * (1 - t * t),
      p[2] * t,
    ]
  }
  for (const [start, end, parent] of [
    [-0.16, 0.88, g],
    [0.88, 2.13, hatch],
  ]) {
    surface(parent, gold, 56, 40, (u, v) => roof(lerp(start, end, u), v))
    surface(parent, dark, 36, 24, (u, v) => {
      const p = roof(lerp(start, end, u), v)
      p[1] -= 0.046
      p[2] *= 0.982
      return p
    })
  }
  line(hatch, seal, 0.003, (t) => roof(0.88, t))
  surface(g, gold, 88, 12, (u, v) => {
    let p = mix(roofEdge(lerp(-1, 1.11, u)), pane(lerp(-0.83, 1.11, u), 1), v)
    p[1] += 0.012 * sin(PI * v)
    p[2] += 0.014 * sin(PI * v)
    return p
  })
  surface(g, gold, 56, 16, (u, v) => mix(roofEdge(lerp(1.11, 2.13, u)), mix(sill(1.11), ridge(2.13), u), v))
  surface(g, gold, 44, 12, (u, v) => mix(mix(sill(1.11), ridge(2.13), u), ridge(lerp(1.11, 2.13, u)), v))
  line(hatch, seal, 0.003, (u) => roofEdge(lerp(0.88, 2.13, u)))
  surface(hatch, dark, 48, 3, (u, v) => {
    const p = roofEdge(lerp(0.88, 2.13, u))
    p[1] -= 0.046 * v
    p[2] *= 1 - 0.018 * v
    return p
  })
  const tail = (t, v) => {
    const p = roof(2.13, t)
    const q = low(2.13, base(2.13))
    const y = lerp(p[1], q[1], v)
    return [
      p[0] + (0.018 * sin(v * PI) - 0.016 * bump(v - 0.212, 0.069)) * (1 - t ** 6),
      y,
      t * width(2.13, y),
    ]
  }
  surface(hatch, gold, 56, 32, tail)
  for (const [a, b, mat] of [
    [0, 0.167, gloss],
    [0.047, 0.094, red],
    [0.065, 0.074, lit(0xffb194)],
  ]) {
    surface(hatch, mat, 56, 4, (u, v) => {
      const p = tail(u, lerp(a, b, v))
      p[0] += 0.008 + a * 0.08
      return p
    })
  }
  surface(hatch, dark, 52, 16, (u, v) => {
    const p = tail(u, v)
    p[0] -= 0.055
    p[2] *= 0.975
    return p
  })
  surface(hatch, dark, 52, 3, (u, v) => {
    let p = tail(u, 1)
    p[0] -= 0.055 * v
    p[2] *= 1 - 0.025 * v
    return p
  })
  surface(hatch, dark, 30, 3, (u, v) => {
    let p = tail(1, u)
    p[0] -= 0.055 * v
    p[2] *= 1 - 0.025 * v
    return p
  })
  const bumper = (t, v) => {
    const p = tail(t, 1)
    return [p[0] + 0.035 * sin(PI * v) - 0.018 * v, p[1] - 0.208 * v, p[2] - 0.057 * t * v]
  }
  surface(g, dark, 56, 12, bumper)
  surface(g, gloss, 56, 2, (t, v) => bumper(t, v * 0.15))
  surface(g, red, 30, 2, (t, v) => {
    let p = bumper(0.56 + t * 0.41, 0.035 + v * 0.05)
    p[0] += 0.003
    return p
  })
  line(g, seal, 0.015, (t) => bumper(t, 1))
  // Cargo opening, inner wheel housings and weather stripping
  const sidewall = (u, v) => {
    const x = lerp(0.88, 2.13, u)
    const edge = roofEdge(x)
    edge[1] -= 0.048
    edge[2] -= 0.024
    const p = mix([x, 0.456, 0.614], edge, v)
    p[2] -= 0.102 * sin(PI * v) * bump(x - 1.38, 0.48)
    return p
  }
  surface(g, charcoal, 48, 10, sidewall)
  line(g, seal, 0.014, (u) => sidewall(u, 1))
  surface(g, dark, 48, 1, (u, v) => mix(sidewall(u, 1), roofEdge(lerp(0.88, 2.13, u)), v))
  line(g, seal, 0.013, (v) => sidewall(1, v))
  line(g, seal, 0.018, (t) => [2.13, 0.456, 0.614 * t])
  surface(g, dark, 12, 8, (u, v) => {
    const p = mix(sidewall(1, u), tail(1, 1 - u), v)
    p[0] -= 0.041
    return p
  })
  // Molded cargo trim with recessed task lights.
  box(g, dark, [1.592, 0.756, 0.574], [0.222, 0.074, 0.029], 0.014).rotation.y = -0.17
  box(g, white, [1.592, 0.747, 0.559], [0.147, 0.013, 0.009], 0.004).rotation.y = -0.17
  for (let i = 0; i < 10; i++) box(g, dark, [1.45, 0.46, 0.026 + i * 0.061], [1.29, 0.012, 0.051], 0.005)
}

function interior(g, s) {
  const z = 0.364 * s
  box(g, dark, [0.117, 0.371, z], [0.56, 0.139, 0.493], 0.05)
  box(g, leather, [0.095, 0.483, z], [0.59, 0.147, 0.529], 0.068).rotation.z = -0.081
  for (let k of [-1, 1]) {
    box(g, leather, [0.071, 0.521, z + k * 0.211], [0.53, 0.129, 0.118], 0.055).rotation.z = -0.1
    line(g, piping, 0.0028, (u) => [-0.16 + 0.46 * u, 0.588 - 0.046 * u, z + k * 0.192])
  }
  const seat = group(g, 0.364, 0.548, z)
  seat.rotation.z = -0.264
  box(seat, charcoal, [0.046, 0.28, 0], [0.134, 0.665, 0.507], 0.065)
  for (let i = 0; i < 3; i++) box(seat, leather, [-0.027, 0.104 + i * 0.16, 0], [0.113, 0.181, 0.413], 0.049)
  for (let k of [-1, 1]) {
    box(seat, leather, [-0.031, 0.281, 0.212 * k], [0.155, 0.538, 0.106], 0.05)
    line(seat, piping, 0.003, (u) => [-0.103, 0.061 + u * 0.43, 0.205 * k])
  }
  box(seat, leather, [0.018, 0.642, 0], [0.143, 0.202, 0.326], 0.063)
  box(g, charcoal, [0.61, 0.78, s * 0.714], [0.107, 0.608, 0.093], 0.045).rotation.z = -0.27
  line(g, seal, 0.017, (u) => [0.504 - 0.2 * u, 1.107 - 0.64 * u, s * 0.672])
  box(g, gloss, [0.22, 0.511, s * 0.078], [0.071, 0.092, 0.041])
  box(g, red, [0.219, 0.553, s * 0.078], [0.049, 0.014, 0.03])
}
function screen(g) {
  const canvas = document.createElement('canvas')
  canvas.width = 640
  canvas.height = 360
  const c = canvas.getContext('2d')
  c.fillStyle = '#181c23'
  c.fillRect(0, 0, 640, 360)
  c.strokeStyle = '#383f45'
  c.lineWidth = 5
  for (let i = 0; i < 20; i++) {
    c.beginPath()
    c.moveTo(250, 25 * i)
    c.lineTo(640, 25 * i - 130)
    c.stroke()
    c.beginPath()
    c.moveTo(230 + i * 41, 0)
    c.lineTo(360 + i * 41, 360)
    c.stroke()
  }
  c.strokeStyle = '#e8b74e'
  c.lineWidth = 7
  c.beginPath()
  c.moveTo(342, 256)
  c.lineTo(471, 213)
  c.lineTo(433, 109)
  c.lineTo(567, 65)
  c.stroke()
  c.fillStyle = 'white'
  c.font = 'bold 33px sans-serif'
  c.fillText('RoboRide', 24, 66)
  c.font = '21px sans-serif'
  c.fillText('Welcome aboard', 24, 111)
  c.fillStyle = '#0d1013'
  c.fillRect(0, 307, 640, 53)
  for (let i = 0; i < 9; i++) {
    c.fillStyle = i === 4 ? '#e8b74e' : '#ceced1'
    c.beginPath()
    c.arc(93 + i * 57, 333, 9, 0, PI * 2)
    c.fill()
  }
  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  const mount = group(g, -0.68, 0.841, 0)
  mount.rotation.z = 0.107
  box(mount, gloss, [0, 0, 0], [0.029, 0.235, 0.413], 0.014)
  mesh(
    mount,
    new T.PlaneGeometry(0.391, 0.215),
    new T.MeshBasicMaterial({ map: tex, toneMapped: false }),
    0.015,
    0,
    0,
  ).rotation.y = PI / 2
}
export function car(scene) {
  const root = group(scene),
    pivots = {},
    markers = {}
  const hinge = group(root, 0.88, 1.371, 0)
  const lid = group(hinge, -0.88, -1.371, 0)
  hinge.userData.part = 'trunk'
  pivots.trunk = hinge
  markers.trunk = group(lid, 1.94, 1.14, 0)
  for (const s of [1, -1]) {
    const sideGroup = group(root)
    sideGroup.scale.z = s
    const lidSide = group(lid)
    lidSide.scale.z = s
    const pivot = group(sideGroup, -0.848, 0.852, 0.881)
    const door = group(pivot, 0.848, -0.852, -0.881)
    const id = s === 1 ? 'left' : 'right'
    pivot.userData.part = id
    pivots[id] = pivot
    markers[id] = group(door, 0.036, 0.792, 0.977)
    front(sideGroup)
    side(sideGroup, door)
    canopy(sideGroup, lidSide)
    interior(root, s)
    box(sideGroup, dark, [-0.074, 0.272, 0.775], [1.92, 0.127, 0.223], 0.032)
    line(sideGroup, chrome, 0.007, (u) => [-0.864 + u * 1.24, 0.342, 0.829])
    box(sideGroup, dark, [-1.057, 0.592, 0.342], [0.373, 0.593, 0.797], 0.056)
    box(sideGroup, charcoal, [0.697, 0.717, 0.671], [0.29, 0.684, 0.189], 0.073).rotation.z = -0.26
    box(sideGroup, dark, [0.891, 0.858, 0.574], [0.101, 0.935, 0.24], 0.043)
    line(sideGroup, seal, 0.014, (u) => {
      const p = roofEdge(lerp(-0.99, 0.82, u))
      p[1] -= 0.022
      return p
    })
    line(sideGroup, gloss, 0.008, (u) => mix(hoodEnd(1), sill(-0.83), u))
    line(sideGroup, dark, 0.02, (u) => [-0.91 + 0.119 * u, 0.858 + 0.025 * u, 0.839])
  }
  box(root, charcoal, [0, 0.236, 0], [4.082, 0.156, 1.329], 0.072)
  box(root, seal, [-1.595, 0.458, 0], [0.89, 0.425, 1.31], 0.097)
  box(root, charcoal, [1.514, 0.357, 0], [1.245, 0.178, 1.368], 0.046)
  box(root, charcoal, [0.845, 0.849, 0], [0.09, 1.019, 1.305], 0.041)
  for (let i = -10; i <= 10; i++) box(root, dark, [0.893, 0.86, i * 0.056], [0.014, 0.747, 0.041], 0.006)
  box(root, dark, [-0.924, 0.782, 0], [0.476, 0.215, 1.647], 0.076)
  box(root, leather, [-0.827, 0.888, 0], [0.375, 0.087, 1.684], 0.042)
  line(root, white, 0.0024, (u) => [-0.683 - 0.035 * sq(2 * u - 1), 0.863, (u - 0.5) * 1.601])
  box(root, gloss, [-0.27, 1.377, 0], [0.14, 0.052, 0.171], 0.024)
  box(root, seal, [-2.215, 0.295, 0], [0.034, 0.042, 0.067])
  mesh(root, new T.SphereGeometry(0.014), gloss, -2.232, 0.296, 0)
  box(lid, gloss, [2.118, 0.493, 0], [0.139, 0.065, 0.106])
  // Electric lift supports are anchored to the wheel housings and lid.
  const supports = [1, -1].map((s) => {
    const lower = new T.Vector3(1.317, 0.953, s * 0.589)
    const strut = mesh(group(root), new T.CylinderGeometry(0.018, 0.018, 1, 14), seal)
    const rod = mesh(group(root), new T.CylinderGeometry(0.009, 0.009, 1, 14), chrome)
    const up = new T.Vector3(0, 1, 0)
    function span(obj, a, b) {
      obj.position.lerpVectors(a, b, 0.5)
      obj.scale.y = a.distanceTo(b)
      obj.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize())
    }
    return () => {
      const upper = new T.Vector3(1.753, 1.058, s * 0.61)
        .sub(hinge.position)
        .applyQuaternion(hinge.quaternion)
        .add(hinge.position)
      const mid = lower.clone().lerp(upper, 0.324 / lower.distanceTo(upper))
      span(strut, lower, mid)
      span(rod, mid, upper)
    }
  })
  screen(root)
  batch(root)
  return {
    root,
    markers,
    pose(values) {
      for (const id of ['left', 'right']) {
        const t = values[id],
          p = pivots[id]
        p.rotation.set(-0.35 * t, -0.889 * t, 1.188 * t, 'YZX')
        p.position.set(-0.848 - 0.068 * t, 0.852 + 0.06 * t, 0.881 + 0.165 * t + 0.091 * sin(t * PI))
      }
      hinge.rotation.z = 1.007 * values.trunk
      for (const adjust of supports) adjust()
    },
  }
}
