import * as T from 'three'

// A high dynamic range studio with large diffusers and narrow rim lights.
export function studio(scene, renderer) {
  const w = 768,
    h = 384,
    data = new Float32Array(4 * w * h)
  const { abs, exp, cos, sin, PI } = Math
  for (let j = 0, k = 0; j < h; j++)
    for (let i = 0; i < w; i++, k += 4) {
      const a = (i / w - 0.5) * 2 * PI,
        b = (j / h - 0.5) * PI
      const panel = (x, y, sx, sy, p = 4) =>
        exp(-(abs(Math.atan2(sin(a - x), cos(a - x)) / sx) ** p) - abs((b - y) / sy) ** p)
      const floor = 0.04 + 0.19 * exp(-(((b + 0.45) / 0.3) ** 2))
      const overhead = 0.69 * exp(-(((b - 1.24) / 0.5) ** 2))
      const key =
        1.95 * panel(-0.45, 0.95, 1.12, 0.285) +
        2.3 * panel(2.79, 0.67, 0.74, 0.24) +
        2.9 * panel(1.31, 0.51, 0.89, 0.17)
      const strip =
        3.3 * panel(-1.98, 0.235, 1.24, 0.052) +
        4.3 * panel(0.32, 0.265, 1.1, 0.044) +
        3.1 * panel(2.55, 0.14, 0.56, 0.034)
      const bounce =
        0.67 * panel(-2.75, -0.12, 0.88, 0.16) +
        0.71 * panel(1.42, -0.18, 0.75, 0.19) +
        0.75 * panel(-0.22, -0.25, 0.77, 0.19)
      const side = 1.65 * panel(-1.23, 0.33, 0.177, 0.6) + 1.59 * panel(2.27, 0.35, 0.09, 0.58)
      const light =
        floor +
        overhead +
        key +
        strip +
        0.82 * bounce +
        2.65 * panel(1.84, 0.05, 0.76, 0.051) +
        1.9 * panel(-1.34, 0.09, 0.64, 0.07)
      data[k] = light + side * 0.82
      data[k + 1] = light + side * 0.92
      data[k + 2] = light * 1.13 + side * 1.15
      data[k + 3] = 1
    }
  const hdr = new T.DataTexture(data, w, h, T.RGBAFormat, T.FloatType)
  hdr.mapping = T.EquirectangularReflectionMapping
  hdr.needsUpdate = true
  const pm = new T.PMREMGenerator(renderer)
  scene.environment = pm.fromEquirectangular(hdr).texture
  pm.dispose()
  hdr.dispose()
  const key = new T.DirectionalLight(0xfff3e0, 0.86)
  key.position.set(-3, 6, 4)
  scene.add(key)
  const back = new T.DirectionalLight(0xfff6e7, 0.96)
  back.position.set(1, 3, -5)
  scene.add(back)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1536
  const c = canvas.getContext('2d')
  c.translate(768, 768)
  function haze(x, y, w, h, color, edge) {
    c.save()
    c.translate(x, y)
    c.scale(w, h)
    const grad = c.createRadialGradient(0, 0, 0, 0, 0, 1)
    grad.addColorStop(0, color)
    grad.addColorStop(0.55, edge)
    grad.addColorStop(1, '#0000')
    c.fillStyle = grad
    c.fillRect(-1, -1, 2, 2)
    c.restore()
  }
  haze(0, 0, 767, 767, '#a09382aa', '#80796f55')
  for (const [size, color, width] of [
    [529, '#eee0c526', 1],
    [512, '#edcc9066', 1.35],
    [507, '#faf2da19', 1],
  ]) {
    c.beginPath()
    c.arc(0, 0, size, 0, 2 * PI)
    c.lineWidth = width
    c.strokeStyle = color
    c.stroke()
  }
  for (let i = 0; i < 120; i++) {
    c.rotate(PI / 60)
    c.fillStyle = i % 10 === 0 ? '#f7d388aa' : '#fff7ea45'
    c.fillRect(516, -0.65, i % 10 === 0 ? 10 : 4, 1.3)
  }
  haze(0, 0, 488, 288, '#000', '#000b')
  haze(-16, 0, 427, 207, '#000', '#000e')
  for (const x of [-1.49, 1.38])
    for (const s of [-1, 1]) {
      haze(176 * x, 143 * s, 118, 57, '#000', '#0009')
      haze(176 * x, 143 * s, 46, 28, '#000', '#000e')
    }
  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy()
  const disc = new T.Mesh(
    new T.PlaneGeometry(8.72, 8.72),
    new T.MeshBasicMaterial({ map: tex, toneMapped: false, transparent: true, depthWrite: false }),
  )
  disc.rotation.x = -Math.PI / 2
  disc.renderOrder = -1
  scene.add(disc)
}
