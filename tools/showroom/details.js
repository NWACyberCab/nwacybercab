import * as T from 'three'

// Painted lettering follows the curvature of the body panels. The same
// artwork is scaled down for the rear display plate.
function lettering() {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 384
  const c = canvas.getContext('2d')
  c.setTransform(1.27, 0, 0, 1.27, -168, -392)
  c.strokeStyle = 'white'
  c.lineCap = 'round'
  c.lineJoin = 'round'
  function ink(points, thickness) {
    c.beginPath()
    for (let i = 0; i < points.length; i += 2) c.lineTo(points[i], points[i + 1])
    c.lineWidth = thickness
    c.stroke()
  }
  ink([278, 424, 258, 427, 155, 501, 286, 494], 13)
  ink([261, 426, 288, 437, 329, 488, 365, 431], 14)
  ink([329, 487, 268, 596], 9)
  ink([426, 376, 347, 515, 452, 461, 375, 450], 13)
  ink([494, 421, 450, 497, 544, 476], 13)
  ink([478, 467, 548, 446, 491, 420], 12)
  ink([568, 406, 548, 498], 12)
  ink([564, 409, 666, 421, 553, 454, 660, 545], 12)
  ink([654, 539, 706, 589], 8)
  ink([699, 434, 689, 412, 608, 493, 750, 453], 12)
  ink([710, 496, 755, 405, 795, 546], 10)
  ink([727, 461, 912, 423, 804, 504, 875, 318], 10)
  ink([760, 404, 769, 432], 11)
  const map = new T.CanvasTexture(canvas)
  map.anisotropy = 4
  return map
}
const ink = lettering()
const script = new T.MeshStandardMaterial({
  map: ink,
  color: 0x17181c,
  roughness: 0.38,
  metalness: 0.07,
  side: T.DoubleSide,
  transparent: true,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -1,
  polygonOffsetUnits: -1,
})
export function letteringOn(surface, g, fn) {
  const decal = surface(g, script, 52, 18, fn)
  decal.renderOrder = 1
}
export function plate(g, { box, mesh, gloss, dark, chrome }) {
  box(g, gloss, [2.212, 0.339, 0], [0.028, 0.171, 0.335], 0.013)
  box(g, dark, [2.227, 0.339, 0], [0.006, 0.159, 0.321], 0.003)
  const face = script.clone()
  face.color.set(0xfad899)
  face.emissive.set(0x392615)
  mesh(g, new T.PlaneGeometry(0.271, 0.101), face, 2.231, 0.339, 0).rotation.y = Math.PI / 2
  for (const s of [-1, 1])
    for (const t of [-1, 1]) {
      mesh(g, new T.SphereGeometry(0.004, 8, 6), chrome, 2.231, 0.339 + 0.064 * t, 0.103 * s)
    }
}

export function doorTrim(
  d,
  g,
  inner,
  shell,
  pane,
  { group, box, mesh, line, surface, finish, lit, seal, dark, chrome, gloss, mix, lerp, vec },
) {
  const band = finish(0x353131, 0.08, 0.63, { envMapIntensity: 0.44 })
  const alloy = finish(0x72675e, 0.51, 0.39)
  const amber = lit(0xffd79b)
  const contour = (u, v, depth = 0) => {
    const p = inner(u, v)
    p[2] -= depth
    return p
  }
  // Padded upper rail, aluminum accent and a slender continuous light pipe.
  surface(d, band, 60, 12, (u, v) => contour(u, 0.701 + 0.295 * v, 0.007 + 0.007 * Math.sin(Math.PI * v)))
  line(d, seal, 0.009, (u) => contour(u, 0.703, 0.012))
  line(d, alloy, 0.004, (u) => contour(u, 0.707, 0.021))
  line(d, amber, 0.0026, (u) => contour(0.042 + 0.919 * u, 0.716, 0.023))
  for (const edge of [0, 1]) {
    line(d, seal, 0.006, (t) => mix(inner(edge, t), shell(edge, t), 0.36), 48)
    line(d, seal, 0.005, (u) => mix(inner(u, edge), shell(u, edge), 0.36))
  }
  // Sweep an armrest/handhold from the upper door strip down into the lower bin.
  const center = (u) => contour(0.134 + 0.782 * u, 0.495 + 0.232 * Math.exp(-Math.pow(u / 0.126, 2)), 0.064)
  const rail = (u, v) => {
    const p = center(u)
    const end = Math.max(0.06, Math.min(1, Math.sqrt(u * 28), Math.sqrt((1 - u) * 18)))
    const a = Math.PI * 2 * v,
      rounded = (x) => Math.sign(x) * Math.pow(Math.abs(x), 0.47)
    p[1] += 0.034 * rounded(Math.cos(a)) * end
    p[2] += 0.086 * rounded(Math.sin(a)) * end
    return p
  }
  surface(d, alloy, 62, 24, rail)
  line(d, chrome, 0.002, (u) => rail(0.025 + 0.935 * u, 0.86), 64)
  surface(d, band, 58, 14, (u, v) => {
    const p = rail(0.218 + 0.706 * u, 0.89 + v * 0.22)
    p[1] += 0.002
    return p
  })
  const bin = (u, v) => {
    const p = contour(
      0.091 + 0.81 * u,
      0.097 + v * (0.22 + 0.051 * u),
      0.072 * Math.sin(Math.PI * u) ** 0.38 * (0.3 + 0.7 * v),
    )
    return p
  }
  surface(d, dark, 48, 9, bin)
  line(d, seal, 0.008, (u) => bin(u, 1))
  surface(d, seal, 42, 2, (u, v) => mix(bin(u, 1), contour(0.091 + 0.81 * u, 0.317 + 0.051 * u), v))
  const controls = group(d, ...center(0.575))
  controls.rotation.z = 0.059
  box(controls, gloss, [0, 0.032, -0.014], [0.165, 0.012, 0.06], 0.006)
  box(controls, seal, [0.042, 0.039, -0.013], [0.059, 0.008, 0.04], 0.004)
  box(controls, chrome, [0.065, 0.043, -0.013], [0.003, 0.003, 0.031], 0.001)
  box(controls, alloy, [-0.04, 0.04, -0.013], [0.043, 0.005, 0.034], 0.002)
  box(controls, amber, [-0.04, 0.044, -0.013], [0.016, 0.002, 0.003], 0)
  // Two nested seals follow the rounded corners of the aperture.
  const path = []
  for (let i = 0; i <= 20; i++) path.push(inner(0, 1 - (0.83 * i) / 20))
  for (let i = 0; i < 9; i++) {
    const a = (i * Math.PI) / 18
    path.push(inner(0.096 * (1 - Math.cos(a)), 0.17 * (1 - Math.sin(a))))
  }
  for (let i = 0; i <= 24; i++) path.push(inner(0.096 + (0.788 * i) / 24, 0))
  for (let i = 0; i <= 9; i++) {
    const a = (i * Math.PI) / 18
    path.push(inner(0.884 + 0.116 * Math.sin(a), 0.22 * (1 - Math.cos(a))))
  }
  for (let i = 1; i <= 24; i++) path.push(inner(1, 0.22 + (0.78 * i) / 24))
  const c = new T.CatmullRomCurve3(path.map(vec))
  for (const [z, r, mat] of [
    [0, 0.017, seal],
    [0.037, 0.009, gloss],
    [0.063, 0.006, dark],
  ]) {
    mesh(g, new T.TubeGeometry(c, 96, r, 8, false), mat, 0, 0, z)
  }
  // Painted jamb returns and flush latch.
  const jamb = (t) => c.getPoint(t).toArray()
  surface(g, dark, 96, 1, (u, v) => {
    const p = jamb(u)
    p[2] += 0.074 * v
    return p
  })
  const anchor = inner(1, 0.56)
  const lock = group(g, anchor[0] - 0.009, anchor[1], anchor[2] + 0.046)
  lock.rotation.z = -0.35
  box(lock, seal, [0, 0, 0], [0.015, 0.092, 0.058])
  box(lock, chrome, [-0.012, 0, 0], [0.012, 0.046, 0.022], 0.005)
  const ledge = [-0.324, 0.341, 0.816]
  box(g, dark, ledge, [1.043, 0.024, 0.096], 0.012).rotation.z = 0.019
  box(g, alloy, [-0.324, 0.354, 0.81], [0.86, 0.008, 0.054], 0.004).rotation.z = 0.019
  line(g, amber, 0.0018, (u) => [-0.641 + u * 0.597, 0.351 + u * 0.012, 0.833])
  // Rear release switch recessed in the fixed black quarter trim.
  surface(g, seal, 16, 3, (u, v) => {
    const p = pane(0.591 + 0.103 * u, 0.015 + 0.131 * v)
    p[2] += 0.004
    return p
  })
  line(g, lit(0xc7c3b8), 0.0035, (u) => {
    const p = pane(0.618 + u * 0.05, 0.077)
    p[2] += 0.008
    return p
  })
}
