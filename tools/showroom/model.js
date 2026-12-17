import { cabin } from './cabin.js'
import { letteringOn, plate, doorTrim } from './details.js'
import { wheel } from './wheels.js'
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
const { sin, cos, PI, exp, max, min, pow } = Math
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
const gold = finish(0xe0b471, 0.785, 0.24)
const dark = finish(0x131417, 0.14, 0.52, { envMapIntensity: 0.44 }),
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
const charcoal = finish(0x262527, 0, 0.84, { envMapIntensity: 0.32 })
const wheels = [
  [-1.49, 0.384, 0.439],
  [1.38, 0.414, 0.466],
]

// x runs from the nose to the tail. The left half is mirrored in z.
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
const nose = (t) => [
  -2.208 + 0.046 * t * t + 0.142 * t ** 10,
  0.652 + 0.064 * pow(t, 6),
  width(-2.02, 0.716) * t,
]
const hoodEnd = (t) => [-1.107 + 0.107 * sq(t), 0.995 - 0.031 * sq(t), 0.813 * t]
function hood(u, t) {
  const p = mix(nose(t), hoodEnd(t), u)
  p[1] += sin(u * PI) * (0.053 + 0.043 * bump(t - 0.789, 0.136) + 0.057 * sq(t))
  return p
}
function front(g) {
  surface(g, gold, 64, 64, hood)
  line(g, seal, 0.002, (u) => hood(u, 0.79 + 0.148 * u))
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
      x + (0.021 * sq(1 - v) - 0.017 * sin(v * PI)) * (1 - t ** 4),
      Y,
      z + (width(-2.02, Y) - width(-2.02, y)) * t ** 3,
    ]
  }
  // Match the fender tangent where the curved fascia meets the side panel.
  const bumperSkin = surface(g, gold, 120, 32, face)
  const normals = bumperSkin.geometry.attributes.normal
  for (let v = 0; v <= 32; v++) {
    const [x, y] = face(1, v / 32)
    const dx = (width(x + 0.001, y) - width(x, y)) / 0.001
    const dy = (width(x, y + 0.001) - width(x, y)) / 0.001
    const seam = new T.Vector3(-dx, -dy, 1).normalize()
    for (let i = 0; i < 7; i++) {
      const index = v * 121 + 120 - i
      const n = new T.Vector3().fromBufferAttribute(normals, index)
      if (n.dot(seam) < 0) n.negate()
      n.lerp(seam, (1 - i / 7) ** 2).normalize()
      normals.setXYZ(index, n.x, n.y, n.z)
    }
  }
  // Continuous smoked lens, diffuser and projector pods wrap around the corners.
  function headlight(u, v, offset = 0) {
    if (u <= 1) {
      const depth = (0.034 + 0.027 * u ** 9) * (1 - v) + 0.002
      const [, y] = nose(u)
      const p = face(u, 1 - depth / (y - base(-2.02)))
      const angle = 1.08 * u ** 8
      p[0] -= Math.cos(angle) * offset
      p[2] += Math.sin(angle) * offset
      return p
    }
    const t = (u - 1) * 5
    const x = -2.02 + 0.196 * t + 0.036 * v * t * t
    const y = crease(x) - (0.061 - 0.012 * t) * (1 - v) - 0.002
    return [x - offset * 0.47 * (1 - t), y, width(x, y) + offset * (0.88 + 0.12 * t)]
  }
  const lightStrip = (material, y0, y1, z) => {
    surface(g, material, 120, 3, (u, v) => headlight(u * 1.2, lerp(y0, y1, v), z))
  }
  lightStrip(gloss, 0, 1, 0.003)
  lightStrip(chrome, 0.077, 0.13, 0.004)
  lightStrip(blue, 0.488, 0.827, 0.005)
  lightStrip(white, 0.552, 0.773, 0.0055)
  line(g, seal, 0.002, (u) => headlight(1.2 * u, 0.965, 0.004), 108)
  for (let j = 0; j < 8; j++) {
    const a = 0.963 + j * 0.029
    const lens = mesh(g, new T.SphereGeometry(0.01, 12, 8), chrome, ...headlight(a, 0.306, 0.004))
    lens.scale.y = 0.72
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

  for (let i = 0; i < 10; i++)
    line(
      g,
      dark,
      0.0035,
      (t) => {
        const p = valance(i * 0.071, t * 0.74)
        p[0] -= 0.024
        return p
      },
      10,
    )
  line(
    g,
    gloss,
    0.004,
    (u) => {
      const p = valance(u * 0.782, 0.014)
      p[0] -= 0.023
      return p
    },
    52,
  )
}

// Each rigid door includes the window, seal, outer skin and inner trim.
function side(g, d, sign) {
  for (const [x, r, a] of wheels) {
    wheel(g, x, r, a, { T, mesh, group, finish, line, surface, gold, black, width, base, lerp })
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
    p[2] += 0.006 * sin(v * PI)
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
      line(d, seal, 0.0025, a, 40)
    }
    surface(g, dark, 40, 1, (t, u) => mix(shell(edge, t), inner(edge, t), u))
    line(g, seal, 0.012, (t) => inner(edge, t), 40)
  }

  doorTrim(d, g, inner, shell, pane, {
    group,
    box,
    mesh,
    line,
    surface,
    finish,
    lit,
    seal,
    dark,
    chrome,
    gloss,
    mix,
    lerp,
    vec,
  })
  letteringOn(surface, d, (u, v) => {
    const x = -0.499 + (u - 0.5) * 0.773 * sign
    const y = base(x) + 0.205 + (v - 0.5) * 0.29
    return [x, y, width(x, y) + 0.0018]
  })
  for (const [lo, hi, parent, mat] of [
    [-0.83, 0.57, d, glass],
    [0.57, 1.11, g, gloss],
  ]) {
    const windowPane = (u, v) => pane(lerp(lo, hi, u), v)
    surface(parent, mat, 64, 12, windowPane)
    line(parent, gloss, 0.012, (u) => windowPane(u, 0))
    line(parent, parent === d ? glass : seal, parent === d ? 0.0025 : 0.008, (u) => windowPane(u, 1))
    line(parent, parent === d ? glass : seal, parent === d ? 0.0025 : 0.007, (v) => windowPane(1, v))
  }
  line(g, seal, 0.014, (u) => pane(lerp(-0.83, 0.57, u), 1))
  line(g, gloss, 0.014, (v) => pane(0.573, v))
  // Camera pod and door release
  const pod = (u, v) => {
    const x = lerp(-1.25, -1.103 - 0.056 * v, u),
      y = lerp(0.795, 0.844 - 0.087 * v, u)
    return [x, y, width(x, y) + 0.002 + 0.036 * u ** 1.2]
  }
  surface(g, gold, 12, 6, pod)
  for (const v of [0, 1])
    surface(g, gold, 14, 2, (u, t) => {
      const p = pod(u, v)
      p[2] -= 0.043 * t * u
      return p
    })
  surface(g, gloss, 10, 4, (u, v) => {
    const p = pod(1, u)
    p[2] -= 0.042 * v
    return p
  })
  const sensor = pod(1, 0.35)
  sensor[2] -= 0.018
  const housing = mesh(g, new T.CylinderGeometry(0.017, 0.018, 0.009, 20), dark, ...sensor)
  housing.rotation.z = 1.02
  mesh(g, new T.SphereGeometry(0.011, 16, 10), gloss, sensor[0] + 0.006, sensor[1], sensor[2])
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
  const pillar = (u, v) => {
    let p = mix(roofEdge(lerp(-1, 1.11, u)), pane(lerp(-0.83, 1.11, u), 1), v)
    p[1] += 0.012 * sin(PI * v)
    p[2] += 0.014 * sin(PI * v)
    return p
  }
  surface(g, gold, 96, 18, pillar)
  // Weather stripping and a dark headliner span both sides of the roof rail.
  const lining = (u, v) => {
    const p = pillar(u, v)
    p[1] -= 0.012 + 0.028 * (1 - v)
    p[2] -= 0.016 + 0.01 * (1 - v)
    return p
  }
  surface(g, charcoal, 80, 8, lining)
  for (const edge of [0, 1]) {
    surface(g, seal, 80, 2, (u, v) => mix(lining(u, edge), pillar(u, edge), v))
  }
  surface(g, charcoal, 36, 3, (u, v) => {
    const p = lining(0.687 + 0.272 * u, 1)
    const end = [0.576 + 0.214 * u, 0.827, 0.707]
    return mix(end, p, v)
  })
  surface(g, dark, 28, 2, (u, v) => mix(lining(0, u), [-0.894, 0.828, 0.756 + 0.011 * u], v))
  surface(g, dark, 40, 4, (u, v) => mix(hoodEnd(u), [-0.956, 0.932, 0.784 * u], v))
  // Close the shoulder under the rear quarter glass with a continuous
  // transverse profile that eases out into the trailing edge of the hatch.
  surface(g, gold, 72, 36, (u, v) => {
    const x = lerp(1.11, 2.13, u)
    const high = roofEdge(x),
      bottom = ridge(x)
    let p = mix(high, bottom, v)
    const end = v < 1 / 3 ? pillar(1, v * 3) : mix(sill(1.11), ridge(1.11), (v - 1 / 3) * 1.5)
    if (v >= 1 / 3) end[2] += 0.006 * sin(PI * (v - 1 / 3) * 1.5)
    const flat = mix(roofEdge(1.11), ridge(1.11), v)
    p = p.map((c, i) => c + (end[i] - flat[i]) * (1 - u) ** 3)
    p[2] += 0.033 * sin(PI * v) * (1 - u) * Math.sin(Math.PI * u)
    return p
  })
  line(hatch, seal, 0.003, (u) => roofEdge(lerp(0.88, 2.13, u)))
  surface(hatch, dark, 48, 3, (u, v) => {
    const p = roofEdge(lerp(0.88, 2.13, u))
    p[1] -= 0.046 * v
    p[2] *= 1 - 0.018 * v
    return p
  })
  // Mark the sloping liftgate once across the center seam.
  if (hatch.scale.z > 0)
    letteringOn(surface, hatch, (u, v) => {
      const z = (0.5 - u) * 1.03,
        x = 1.741 + (0.5 - v) * 0.402
      const p = roof(x, Math.abs(z) / roofEdge(x)[2])
      return [p[0] + 0.001, p[1] + 0.002, z]
    })
  const tail = (t, v) => {
    const p = roof(2.13, t)
    const q = low(2.13, base(2.13))
    const y = lerp(p[1], q[1], v)
    return [
      p[0] + (0.011 * sin(v * PI) - 0.046 * bump(v - 0.188, 0.049)) * (1 - t ** 6),
      y,
      t * width(2.13, y),
    ]
  }
  surface(hatch, gold, 64, 64, tail)

  // A dark upper blade shields the recessed red LED strip.
  for (const [a, b, mat, off] of [
    [0.002, 0.16, gloss, 0.006],
    [0.051, 0.124, dark, 0.008],
    [0.132, 0.169, red, 0.009],
    [0.149, 0.156, lit(0xff9778), 0.01],
  ]) {
    surface(hatch, mat, 64, 6, (u, v) => {
      const t = off > 0.008 ? u * 0.971 : u
      const p = tail(t, lerp(a, b, v))
      p[0] += off
      return p
    })
  }
  const halo = new T.MeshBasicMaterial({
    color: 0xe60501,
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide,
    toneMapped: false,
  })
  const grad = document.createElement('canvas')
  grad.width = 128
  grad.height = 128
  const ctx = grad.getContext('2d')
  const fade = ctx.createLinearGradient(0, 0, 0, 128)
  fade.addColorStop(0, '#fff0')
  fade.addColorStop(0.64, '#ffffff20')
  fade.addColorStop(0.95, '#fff9')
  fade.addColorStop(1, '#fff0')
  ctx.fillStyle = fade
  ctx.fillRect(0, 0, 128, 128)
  halo.map = new T.CanvasTexture(grad)
  surface(hatch, halo, 58, 12, (u, v) => {
    const p = tail(u * 0.975, 0.161 + v * 0.115)
    p[0] += 0.008
    return p
  })
  line(hatch, seal, 0.003, (u) => tail(1, u))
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
    return [p[0] + 0.029 * sin(PI * v) - 0.012 * v, p[1] - 0.208 * v, p[2] - 0.057 * t * v]
  }
  surface(g, dark, 56, 12, bumper)
  surface(g, gloss, 56, 2, (t, v) => bumper(t, v * 0.15))
  surface(g, red, 30, 2, (t, v) => {
    let p = bumper(0.56 + t * 0.41, 0.035 + v * 0.05)
    p[0] += 0.003
    return p
  })
  line(g, seal, 0.012, (t) => bumper(t, 1))
  line(g, gloss, 0.005, (t) => bumper(t, 0.927), 54)
  line(g, seal, 0.003, (t) => bumper(0.877, 0.18 + 0.612 * t))
  line(g, lit(0xa11a11), 0.013, (t) => {
    const p = low(1.875 + t * 0.255, base(1.875 + t * 0.255))
    p[2] += 0.002
    return p
  })
  // Cargo opening, inner wheel housings and weather stripping
  const sidewall = (u, v) => {
    const x = lerp(0.88, 2.13, u)
    const edge = roofEdge(x)
    edge[1] -= 0.048
    edge[2] -= 0.024
    const p = mix([x, 0.456, 0.614], edge, v)
    p[0] -= 0.071 * u ** 6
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

export function car(scene) {
  const root = group(scene),
    pivots = {},
    markers = {}
  const hinge = group(root, 0.88, 1.371, 0)
  const lid = group(hinge, -0.88, -1.371, 0)
  hinge.userData.part = 'trunk'
  pivots.trunk = hinge
  markers.trunk = group(lid, 1.308, 1.327, 0)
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
    side(sideGroup, door, s)
    canopy(sideGroup, lidSide)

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
    box(sideGroup, dark, [-0.895, 0.845, 0.805], [0.097, 0.084, 0.116], 0.022)
  }
  box(root, charcoal, [0, 0.236, 0], [4.082, 0.156, 1.329], 0.072)
  box(root, seal, [-1.595, 0.458, 0], [0.89, 0.425, 1.31], 0.097)
  box(root, charcoal, [1.514, 0.357, 0], [1.245, 0.178, 1.368], 0.046)
  box(root, charcoal, [0.845, 0.849, 0], [0.09, 1.019, 1.305], 0.041)
  for (let i = -10; i <= 10; i++) box(root, dark, [0.893, 0.86, i * 0.056], [0.014, 0.747, 0.041], 0.006)
  box(root, seal, [-2.215, 0.295, 0], [0.034, 0.042, 0.067])
  mesh(root, new T.SphereGeometry(0.014), gloss, -2.232, 0.296, 0)
  box(lid, gloss, [2.118, 0.493, 0], [0.139, 0.065, 0.106])
  plate(root, { box, mesh, gloss, dark, chrome })
  box(lid, seal, [2.2, 0.965, 0], [0.022, 0.033, 0.095], 0.007)
  mesh(lid, new T.SphereGeometry(0.012, 16, 10), gloss, 2.214, 0.965, 0)
  // Fluted inside finish and latch surround attached to the liftgate.
  box(lid, seal, [2.089, 0.599, 0], [0.029, 0.165, 0.579], 0.013)
  box(lid, dark, [2.07, 0.598, 0], [0.018, 0.119, 0.516], 0.008)
  box(lid, gloss, [2.053, 0.581, 0], [0.026, 0.039, 0.148], 0.009)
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
  // Short linkages remain attached to both ends while the dihedral panels travel.
  const links = ['left', 'right'].map((id) => {
    const pivot = pivots[id],
      frame = pivot.parent
    const socket = new T.Vector3(-0.906, 0.844, 0.833)
    const link = mesh(group(frame), new T.CylinderGeometry(0.024, 0.023, 1, 12), dark)
    const axle = new T.Vector3(0, 1, 0)
    mesh(frame, new T.SphereGeometry(0.039, 14, 10), gloss, ...socket.toArray())
    return () => {
      const point = new T.Vector3(0.049, 0.029, -0.053).applyQuaternion(pivot.quaternion).add(pivot.position)
      link.position.lerpVectors(socket, point, 0.5)
      link.scale.y = socket.distanceTo(point)
      link.quaternion.setFromUnitVectors(axle, point.sub(socket).normalize())
    }
  })
  const screen = cabin(root, {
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
  })
  batch(root)
  for (const adjust of [...supports, ...links]) adjust()
  return {
    root,
    markers,
    screen,
    glass,
    pose(values) {
      for (const id of ['left', 'right']) {
        const t = values[id],
          p = pivots[id]
        p.rotation.set(-0.35 * t, -0.889 * t, 1.188 * t, 'YZX')
        p.position.set(-0.848 - 0.068 * t, 0.852 + 0.06 * t, 0.881 + 0.165 * t + 0.091 * sin(t * PI))
      }
      hinge.rotation.z = 1.007 * values.trunk
      for (const adjust of supports) adjust()
      for (const adjust of links) adjust()
    },
  }
}
