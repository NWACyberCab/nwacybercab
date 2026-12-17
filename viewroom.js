/* Cybercab viewroom.
   Studio mesh for nwaroboride.org. Not a Tesla model and not a scan.
   Rebuild the page bundle after editing:
   esbuild viewroom.js --bundle --minify --format=esm --outfile=vendor/viewroom.js
   Three.js is MIT licensed. https://github.com/mrdoob/three.js
*/
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* Published sizes, meters. Length is the Nov 2026 order-page figure (176.2 in).
   Width, height, clearance, and step-in are the rider-guide millimeters.
   Wheelbase, tracks, and tire outside diameters are not published. The values
   below are only there so the teardrop, the bigger inboard rear wheels, and
   the arches read correctly. */
const IN = 0.0254;
const LEN = 176.2 * IN;
const HALF_W = 1.754 / 2;
const ROOF = 1.408;
const CLEAR = 0.144;
const STEP = 0.414;
const Z0 = -LEN / 2;

const FRONT_Z = 1.38;
const REAR_Z = -1.48;
const FRONT_R = 0.325;
const REAR_R = 0.382;
const FRONT_TRACK = 0.70;
const REAR_TRACK = 0.55;

const DOOR_OPEN = 66 * Math.PI / 180;
const TRUNK_OPEN = 70 * Math.PI / 180;
const DOOR_TIME = 2.8;
const TRUNK_TIME = 3.2;

const NS = 260;
const NU = 40;

const canvas = document.getElementById('cab-canvas');
const stage = document.getElementById('cab-stage');

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function lerp(a, b, t) { return a + (b - a) * t; }
function smoother(t) { t = clamp(t, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); }

/* Piecewise-linear in s, so the silhouette cannot overshoot a knot. */
function sample(knots, s) {
  if (s <= knots[0][0]) return knots[0][1];
  const last = knots[knots.length - 1];
  if (s >= last[0]) return last[1];
  let i = 1;
  while (knots[i][0] < s) i++;
  const a = knots[i - 1], b = knots[i];
  return lerp(a[1], b[1], (s - a[0]) / (b[0] - a[0]));
}

/* s: 0 at the tail, 1 at the nose. */
const TOP = [[0, 0.46], [0.04, 0.62], [0.08, 0.92], [0.16, 1.12], [0.28, 1.30], [0.40, 1.39], [0.50, 1.408], [0.58, 1.32], [0.66, 1.02], [0.74, 0.86], [0.86, 0.74], [0.94, 0.62], [1, 0.48]];
const WID = [[0, 0.22], [0.05, 0.50], [0.16, 0.66], [0.34, 0.80], [0.55, 0.86], [0.78, HALF_W], [0.88, 0.70], [0.95, 0.36], [1, 0.06]];
const BELLY = [[0, 0.40], [0.07, 0.24], [0.16, CLEAR + 0.06], [0.80, CLEAR + 0.06], [0.93, 0.26], [1, 0.40]];

function roofY(s) { return clamp(sample(TOP, s), 0.36, ROOF); }
function halfW(s) { return clamp(sample(WID, s), 0.04, HALF_W); }
function bellyY(s) { return Math.max(CLEAR, sample(BELLY, s)); }

/* u: 0 at the belly center, 1 at the roof center, passing the outside of the body. */
function surface(s, u, side) {
  const hw = halfW(s);
  const yTop = roofY(s);
  const yBot = Math.min(bellyY(s), yTop - 0.08);
  const peak = 0.46;
  let x;
  let y;
  if (u <= peak) {
    const k = u / peak;
    const e = Math.sin(k * Math.PI / 2);
    x = hw * Math.pow(e, 0.72);
    y = lerp(yBot, lerp(yBot, yTop, 0.62), Math.pow(k, 0.9));
  } else {
    const k = (u - peak) / (1 - peak);
    const e = Math.sin(k * Math.PI / 2);
    const roofFrac = s > 0.68 ? lerp(0.62, 0.18, smoother((s - 0.68) / 0.28)) : 0.62;
    x = hw * lerp(1, roofFrac, e);
    y = lerp(lerp(yBot, yTop, 0.62), yTop, e);
  }
  if (u < 0.04) x *= u / 0.04;
  if (u > 0.96) x *= (1 - u) / 0.04;
  if (s > 0.74 && s < 0.95 && u > 0.72) {
    const k = Math.sin(Math.PI * (s - 0.74) / 0.21);
    y += 0.014 * k * Math.exp(-((x * x) / 0.03));
  }
  return new THREE.Vector3(side < 0 ? -x : x, y, Z0 + s * LEN);
}

const ARCHES = [
  { z: FRONT_Z, y: FRONT_R, r: FRONT_R + 0.045 },
  { z: REAR_Z, y: REAR_R, r: REAR_R + 0.04 }
];

/* Pull a point that falls inside a wheel opening out to the arch circle,
   so the cut follows the tire instead of the grid. */
function clipArch(p) {
  if (Math.abs(p.x) < 0.36) return { v: p, inside: false };
  for (let i = 0; i < ARCHES.length; i++) {
    const w = ARCHES[i];
    const dz = p.z - w.z;
    const dy = p.y - w.y;
    const dist = Math.hypot(dz, dy);
    if (dist < w.r && dist > 1e-4) {
      const scale = w.r / dist;
      return { v: new THREE.Vector3(p.x, w.y + dy * scale, w.z + dz * scale), inside: true };
    }
  }
  return { v: p, inside: false };
}

function region(s, u, x, y, z) {
  const ax = Math.abs(x);
  if (s > 0.63 && s < 0.735 && u > 0.64 && y > 0.90) return 'glass';
  if (s > 0.40 && s < 0.67 && u > 0.18 && u < 0.60 && ax > 0.34 && y > STEP - 0.02) {
    if (u > 0.44) return 'doorGlass';
    return 'door';
  }
  if (s > 0.20 && s < 0.40 && u > 0.40 && u < 0.64 && ax > 0.30 && y > 0.68) return 'sail';
  if (s < 0.36 && s > 0.045 && u > 0.52 && y > 0.60) return 'trunk';
  if (s < 0.09 && y < 0.56 && u < 0.72) return 'bumper';
  if (s > 0.92 && y < 0.50) return 'nose';
  if (s > 0.22 && s < 0.74 && y < 0.38 && y > 0.14 && ax > 0.46 && u > 0.12 && u < 0.48) return 'sill';
  return 'body';
}

function pullIn(p, amt) {
  const c = new THREE.Vector3(0, 0.72, p.z * 0.15);
  const d = c.sub(p);
  const len = d.length();
  if (len < 1e-5) return p.clone();
  return p.clone().addScaledVector(d, amt / len);
}

function trisToGeo(tris) {
  const arr = new Float32Array(tris.length * 3);
  for (let i = 0; i < tris.length; i++) {
    arr[i * 3] = tris[i].x;
    arr[i * 3 + 1] = tris[i].y;
    arr[i * 3 + 2] = tris[i].z;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  return g;
}

function ensureOutward(geo) {
  const p = geo.attributes.position;
  if (p.count < 3) return;
  const center = new THREE.Vector3(0, 0.7, 0);
  let score = 0;
  const stride = Math.max(3, Math.floor(p.count / 36) * 3);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i + 2 < p.count; i += stride) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1);
    c.fromBufferAttribute(p, i + 2);
    const n = b.sub(a).cross(c.sub(a));
    a.fromBufferAttribute(p, i);
    score += Math.sign(n.dot(a.sub(center)));
  }
  if (score < 0) {
    for (let i = 0; i + 2 < p.count; i += 3) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      p.setXYZ(i, p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2));
      p.setXYZ(i + 2, x, y, z);
    }
    p.needsUpdate = true;
  }
  geo.computeVertexNormals();
}

function meshFrom(tris, material) {
  let g = trisToGeo(tris);
  g = mergeVertices(g, 1e-4);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, material);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function setSwing(pivot, angle) {
  const swing = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), angle);
  pivot.quaternion.copy(pivot.userData.baseQ).multiply(swing);
}

function worldToLocal(mesh, hinge, qInv) {
  const p = mesh.geometry.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).sub(hinge).applyQuaternion(qInv);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  p.needsUpdate = true;
  mesh.geometry.computeVertexNormals();
}

function buildCar(materials) {
  const buckets = {};
  const push = (name, a, b, c) => {
    (buckets[name] || (buckets[name] = [])).push(a, b, c);
  };
  for (let si = 0; si < NS; si++) {
    for (let ui = 0; ui < NU; ui++) {
      for (const side of [1, -1]) {
        const s0 = si / NS, s1 = (si + 1) / NS;
        const u0 = ui / NU, u1 = (ui + 1) / NU;
        const c00 = clipArch(surface(s0, u0, side));
        const c10 = clipArch(surface(s1, u0, side));
        const c11 = clipArch(surface(s1, u1, side));
        const c01 = clipArch(surface(s0, u1, side));
        if (c00.inside && c10.inside && c11.inside && c01.inside) continue;
        let p00 = c00.v, p10 = c10.v, p11 = c11.v, p01 = c01.v;
        const mid = p00.clone().add(p10).add(p11).add(p01).multiplyScalar(0.25);
        const name = region((s0 + s1) / 2, (u0 + u1) / 2, mid.x, mid.y, mid.z);
        if (name === 'hole') continue;
        if (name === 'glass' || name === 'doorGlass') {
          p00 = pullIn(p00, 0.01);
          p10 = pullIn(p10, 0.01);
          p11 = pullIn(p11, 0.01);
          p01 = pullIn(p01, 0.01);
        }
        const key = (name === 'door' || name === 'doorGlass') ? name + ':' + side : name;
        if (side > 0) {
          push(key, p00, p01, p11);
          push(key, p00, p11, p10);
        } else {
          push(key, p00, p11, p01);
          push(key, p00, p10, p11);
        }
        if (name === 'door' || name === 'doorGlass') {
          const i00 = pullIn(p00, 0.032), i01 = pullIn(p01, 0.032), i11 = pullIn(p11, 0.032), i10 = pullIn(p10, 0.032);
          const ik = 'doorInner:' + side;
          if (side > 0) {
            push(ik, i00, i11, i01);
            push(ik, i00, i10, i11);
          } else {
            push(ik, i00, i01, i11);
            push(ik, i00, i11, i10);
          }
        }
      }
    }
  }

  const car = new THREE.Group();
  const addFixed = (key, mat) => {
    if (!buckets[key] || !buckets[key].length) return;
    car.add(meshFrom(buckets[key], mat, true));
  };
  addFixed('body', materials.gold);
  addFixed('sill', materials.black);
  addFixed('nose', materials.black);
  addFixed('bumper', materials.black);
  addFixed('sail', materials.black);
  addFixed('glass', materials.glass);

  function makeDoor(side) {
    const hinge = surface(0.665, 0.56, side);
    const axis = new THREE.Vector3(side * 0.75, -0.5, 0.25).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), axis);
    const qInv = q.clone().invert();
    const pivot = new THREE.Group();
    pivot.position.copy(hinge);
    pivot.userData.baseQ = q.clone();
    setSwing(pivot, 0);
    const parts = [
      ['door:' + side, materials.gold, true],
      ['doorGlass:' + side, materials.glass, true],
      ['doorInner:' + side, materials.inner, false]
    ];
    for (let i = 0; i < parts.length; i++) {
      const key = parts[i][0], mat = parts[i][1], outward = parts[i][2];
      if (!buckets[key] || !buckets[key].length) continue;
      const m = meshFrom(buckets[key], mat, outward);
      worldToLocal(m, hinge, qInv);
      m.castShadow = key.indexOf('Glass') < 0;
      pivot.add(m);
    }
    car.add(pivot);
    return pivot;
  }

  const rightPivot = makeDoor(1);
  const leftPivot = makeDoor(-1);

  const hingeT = surface(0.355, 0.90, 1);
  hingeT.x = 0;
  const trunkPivot = new THREE.Group();
  trunkPivot.position.copy(hingeT);
  trunkPivot.userData.baseQ = new THREE.Quaternion();
  if (buckets.trunk && buckets.trunk.length) {
    const m = meshFrom(buckets.trunk, materials.gold, true);
    worldToLocal(m, hingeT, new THREE.Quaternion());
    trunkPivot.add(m);
  }
  car.add(trunkPivot);

  return { car, leftPivot, rightPivot, trunkPivot, trunkHinge: hingeT };
}

function addWheels(car, materials) {
  const spec = [
    { side: 1, z: FRONT_Z, r: FRONT_R, w: 0.215, track: FRONT_TRACK },
    { side: -1, z: FRONT_Z, r: FRONT_R, w: 0.215, track: FRONT_TRACK },
    { side: 1, z: REAR_Z, r: REAR_R, w: 0.225, track: REAR_TRACK },
    { side: -1, z: REAR_Z, r: REAR_R, w: 0.225, track: REAR_TRACK }
  ];
  for (let i = 0; i < spec.length; i++) {
    const s = spec[i];
    const g = new THREE.Group();
    g.position.set(s.side * s.track, s.r, s.z);
    const tire = new THREE.Mesh(new THREE.TorusGeometry(s.r - 0.03, 0.042, 10, 36), materials.rubber);
    tire.rotation.y = Math.PI / 2;
    tire.castShadow = true;
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(s.r - 0.055, s.r - 0.055, 0.028, 36), materials.gold);
    disc.rotation.z = Math.PI / 2;
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(s.r * 0.22, s.r * 0.30, 0.02, 28), materials.goldDeep);
    dish.rotation.z = Math.PI / 2;
    dish.position.x = s.side * 0.012;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(s.r * 0.07, s.r * 0.07, 0.016, 16), materials.black);
    cap.rotation.z = Math.PI / 2;
    cap.position.x = s.side * 0.02;
    g.add(tire, disc, dish, cap);
    car.add(g);
  }
}

function barRibbon(points, up, mat) {
  const tris = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1];
    const a2 = a.clone().add(up), b2 = b.clone().add(up);
    tris.push(a, b, b2, a, b2, a2);
  }
  return meshFrom(tris, mat, false);
}

function addLights(car, trunkPivot, trunkHinge, materials) {
  for (let i = 0; i < 18; i++) {
    const t = (i + 0.5) / 18;
    const x = (t - 0.5) * 1.28;
    const wrap = Math.pow(Math.abs(t - 0.5) * 2, 2);
    const s = 0.972 - 0.04 * wrap;
    const bit = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.012, 0.02), materials.lamp);
    bit.position.set(x, 0.52 - 0.03 * wrap, Z0 + s * LEN);
    car.add(bit);
  }

  const intake = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.10, 0.04), materials.black);
  intake.position.set(0, 0.40, Z0 + 0.985 * LEN);
  car.add(intake);

  const plate = new THREE.Mesh(new RoundedBoxGeometry(0.36, 0.12, 0.012, 2, 0.02), materials.plate);
  plate.position.set(0, 0.36, Z0 + 0.992 * LEN);
  car.add(plate);

  /* Rear lamps live on the lid except the bumper lamps, which stay put. */
  const qInv = new THREE.Quaternion();
  function onLid(mesh) {
    worldToLocal(mesh, trunkHinge, qInv);
    trunkPivot.add(mesh);
  }
  const indirect = [];
  for (let i = 0; i <= 22; i++) {
    const t = i / 22;
    const x = (t - 0.5) * 1.15;
    const wrap = Math.pow(Math.abs(t - 0.5) * 2, 2);
    indirect.push(new THREE.Vector3(x, 0.78, Z0 + (0.045 + 0.015 * wrap) * LEN));
  }
  onLid(barRibbon(indirect, new THREE.Vector3(0, 0.012, 0), materials.tailGlow));

  for (const x of [-0.22, 0.22]) {
    const a = new THREE.Vector3(x - 0.08, 0.96, Z0 + 0.055 * LEN);
    const b = new THREE.Vector3(x + 0.08, 0.96, Z0 + 0.055 * LEN);
    onLid(barRibbon([a, b], new THREE.Vector3(0, 0.012, 0), materials.brake));
  }

  for (const x of [-0.48, 0.48]) {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.035, 0.02), materials.brake);
    lamp.position.set(x, 0.40, Z0 + 0.02 * LEN);
    car.add(lamp);
  }

  const port = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.012, 20), materials.goldDeep);
  port.rotation.x = Math.PI / 2;
  port.position.set(-0.28, 0.46, Z0 + 0.012 * LEN);
  car.add(port);

  for (const side of [1, -1]) {
    const cam = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.07, 4), materials.black);
    cam.rotation.z = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    cam.rotation.y = 0.4;
    const p = surface(0.74, 0.48, side);
    cam.position.copy(p);
    car.add(cam);
  }
}

function addCabin(car, materials) {
  const floor = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.04, 1.15), materials.carpet);
  floor.position.set(0, 0.38, 0.2);
  const partition = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.62, 0.04), materials.inner);
  partition.position.set(0, 0.68, -0.55);
  const dash = new THREE.Mesh(new RoundedBoxGeometry(1.30, 0.28, 0.08, 2, 0.04), materials.inner);
  dash.position.set(0, 0.62, 0.95);
  const screen = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.26, 0.02, 2, 0.015), materials.screen);
  screen.position.set(0, 0.78, 0.86);
  screen.rotation.x = -0.15;
  car.add(floor, partition, dash, screen);

  for (const x of [-0.34, 0.34]) {
    const cushion = new THREE.Mesh(new RoundedBoxGeometry(0.52, 0.12, 0.50, 3, 0.06), materials.seat);
    cushion.position.set(x, 0.46, 0.22);
    const back = new THREE.Mesh(new RoundedBoxGeometry(0.52, 0.42, 0.12, 3, 0.06), materials.seat);
    back.position.set(x, 0.72, -0.02);
    back.rotation.x = -0.28;
    const pad = new THREE.Mesh(new RoundedBoxGeometry(0.40, 0.015, 0.22, 2, 0.01), materials.seatDeep);
    pad.position.set(x, 0.53, 0.22);
    car.add(cushion, back, pad);
  }
  const arm = new THREE.Mesh(new RoundedBoxGeometry(0.16, 0.06, 0.28, 2, 0.03), materials.seatDeep);
  arm.position.set(0, 0.56, 0.18);
  car.add(arm);

  const bay = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.02, 0.85), materials.carpet);
  bay.position.set(0, 0.40, -1.15);
  const bayBack = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.45, 0.02), materials.inner);
  bayBack.position.set(0, 0.62, -1.55);
  car.add(bay, bayBack);
}

function shape(p) {
  const e = 0.12;
  const c = 1 / 0.88;
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  if (p < e) {
    const s = Math.sin(Math.PI * p / e);
    return 0.5 * c * (p - (e / Math.PI) * s);
  }
  if (p > 1 - e) return 1 - shape(1 - p);
  return c * (p - 0.5 * e);
}

function boot() {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  } catch (err) {
    stage.insertAdjacentHTML('beforeend', '<p class="cab-fallback">This browser could not start the 3D view. The doors and trunk controls need WebGL.</p>');
    return;
  }
  renderer.setClearColor(0x0a0806, 1);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a0806);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();

  const gold = new THREE.MeshPhysicalMaterial({
    color: 0xc4a15e, metalness: 0.82, roughness: 0.26, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 1.15
  });
  const goldDeep = new THREE.MeshPhysicalMaterial({
    color: 0xa88b52, metalness: 0.7, roughness: 0.38, clearcoat: 0.5, clearcoatRoughness: 0.3
  });
  const black = new THREE.MeshStandardMaterial({ color: 0x12110f, metalness: 0.35, roughness: 0.62 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x141414, metalness: 0.05, roughness: 0.9 });
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x0c1216, metalness: 0.05, roughness: 0.06, transmission: 0.22, thickness: 0.02, transparent: true, opacity: 0.88, envMapIntensity: 1.2
  });
  const inner = new THREE.MeshStandardMaterial({ color: 0x1a1814, roughness: 0.8, metalness: 0.05 });
  const carpet = new THREE.MeshStandardMaterial({ color: 0x2a2722, roughness: 0.95 });
  const seat = new THREE.MeshStandardMaterial({ color: 0xc8bfb2, roughness: 0.72, metalness: 0.02 });
  const seatDeep = new THREE.MeshStandardMaterial({ color: 0xb3aa9e, roughness: 0.7 });
  const screen = new THREE.MeshStandardMaterial({ color: 0x07080a, roughness: 0.25, metalness: 0.4, emissive: 0x101820, emissiveIntensity: 0.4 });
  const lamp = new THREE.MeshStandardMaterial({ color: 0xfff6e8, emissive: 0xfff3df, emissiveIntensity: 2.2, roughness: 0.35 });
  const tailGlow = new THREE.MeshStandardMaterial({ color: 0x2a0c0c, emissive: 0x9a1c1c, emissiveIntensity: 0.7, roughness: 0.45 });
  const brake = new THREE.MeshStandardMaterial({ color: 0x3a0808, emissive: 0xff2c2c, emissiveIntensity: 1.3, roughness: 0.4 });
  const plate = new THREE.MeshStandardMaterial({ color: 0xd9d4cc, roughness: 0.55, metalness: 0.05 });

  const materials = { gold, goldDeep, black, rubber, glass, inner, carpet, seat, seatDeep, screen, lamp, tailGlow, brake, plate };
  const built = buildCar(materials);
  addWheels(built.car, materials);
  addLights(built.car, built.trunkPivot, built.trunkHinge, materials);
  addCabin(built.car, materials);
  scene.add(built.car);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.ShadowMaterial({ opacity: 0.38 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0.002;
  ground.receiveShadow = true;
  scene.add(ground);

  scene.add(new THREE.HemisphereLight(0x3a342c, 0x0a0806, 0.45));
  const key = new THREE.DirectionalLight(0xfff4e4, 3.4);
  key.position.set(-3.2, 5.5, 4.2);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 20;
  key.shadow.camera.left = -4;
  key.shadow.camera.right = 4;
  key.shadow.camera.top = 4;
  key.shadow.camera.bottom = -4;
  key.shadow.bias = -0.0004;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xd5deea, 1.15);
  fill.position.set(4, 2.2, 2);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xe8b86a, 1.8);
  rim.position.set(0.5, 3.2, -4.5);
  scene.add(rim);

  const target = new THREE.Vector3(0, 0.64, 0.02);
  const camera = new THREE.PerspectiveCamera(28, 1, 0.08, 50);
  const DEFAULT_YAW = -35 * Math.PI / 180;
  const DEFAULT_POLAR = 1.15;
  const MIN_POLAR = 0.45;
  const MAX_POLAR = 1.35;
  const DEFAULT_DIST = (ROOF / 0.56) / (2 * Math.tan((28 * Math.PI / 180) / 2));
  let distance = DEFAULT_DIST;
  const MIN_DIST = DEFAULT_DIST * 0.62;
  const MAX_DIST = DEFAULT_DIST * 1.85;
  let yaw = DEFAULT_YAW;
  let polar = DEFAULT_POLAR;

  function placeCamera() {
    const sp = Math.sin(polar);
    camera.position.set(
      target.x + distance * Math.sin(yaw) * sp,
      target.y + distance * Math.cos(polar),
      target.z + distance * Math.cos(yaw) * sp
    );
    camera.lookAt(target);
  }

  function resize() {
    const w = canvas.clientWidth || stage.clientWidth || 1;
    const h = canvas.clientHeight || 420;
    if (canvas.width !== Math.floor(w * renderer.getPixelRatio()) || canvas.height !== Math.floor(h * renderer.getPixelRatio())) {
      renderer.setSize(w, h, false);
    }
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  const parts = {
    left: { phase: 0, target: 0, duration: DOOR_TIME, apply: (ph) => setSwing(built.leftPivot, -shape(ph) * DOOR_OPEN) },
    right: { phase: 0, target: 0, duration: DOOR_TIME, apply: (ph) => setSwing(built.rightPivot, shape(ph) * DOOR_OPEN) },
    trunk: { phase: 0, target: 0, duration: TRUNK_TIME, apply: (ph) => setSwing(built.trunkPivot, shape(ph) * TRUNK_OPEN) }
  };

  function snapParts() {
    for (const k in parts) {
      parts[k].phase = parts[k].target;
      parts[k].apply(parts[k].phase);
    }
  }

  const btnLeft = document.getElementById('cab-left');
  const btnRight = document.getElementById('cab-right');
  const btnTrunk = document.getElementById('cab-trunk');
  const btnReset = document.getElementById('cab-reset');

  function labelDoor(btn, open, side) {
    btn.setAttribute('aria-pressed', open ? 'true' : 'false');
    btn.textContent = (open ? 'Close ' : 'Open ') + side + ' door';
  }
  function labelTrunk(open) {
    btnTrunk.setAttribute('aria-pressed', open ? 'true' : 'false');
    btnTrunk.textContent = open ? 'Close trunk' : 'Open trunk';
  }
  function flip(part, btn, kind) {
    part.target = part.target === 1 ? 0 : 1;
    if (kind === 'trunk') labelTrunk(part.target === 1);
    else labelDoor(btn, part.target === 1, kind);
    if (reduced || document.hidden) snapParts();
  }

  const canvasIds = new Set();
  const downs = new Map();

  function watchButton(btn, onQualify) {
    btn.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      btn.setPointerCapture(e.pointerId);
      downs.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now(), btn });
    });
    btn.addEventListener('pointerup', (e) => {
      const d = downs.get(e.pointerId);
      downs.delete(e.pointerId);
      if (!d || d.btn !== btn) return;
      if (canvasIds.has(e.pointerId)) return;
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) return;
      if (performance.now() - d.t > 700) return;
      onQualify();
    });
    btn.addEventListener('pointercancel', (e) => { downs.delete(e.pointerId); });
  }
  watchButton(btnLeft, () => flip(parts.left, btnLeft, 'left'));
  watchButton(btnRight, () => flip(parts.right, btnRight, 'right'));
  watchButton(btnTrunk, () => flip(parts.trunk, btnTrunk, 'trunk'));

  const pointers = new Map();
  let orbitId = null;
  let pinching = false;
  let pinchA = null, pinchB = null, pinchDist = 0, pinchSpan = 1;
  let blockUntilClear = false;
  const suppress = new Set();
  let samples = [];
  let gestureRot = 0;
  let coast = null;
  let resetAnim = null;

  function endOrbitPointer(id, allowCoast) {
    if (orbitId === id) orbitId = null;
    if (allowCoast && !suppress.has(id) && !blockUntilClear && !pinching) beginCoast();
    suppress.delete(id);
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    canvasIds.add(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* pointer already gone */ }
    if (blockUntilClear) return;
    if (pointers.size === 1 && !pinching) {
      orbitId = e.pointerId;
      canvas.classList.add('is-grabbing');
      coast = null;
      samples = [{ t: performance.now(), yaw, polar }];
      gestureRot = 0;
      if (resetAnim && !suppress.has(e.pointerId)) resetAnim = null;
    } else if (pointers.size === 2 && !pinching) {
      pinching = true;
      orbitId = null;
      coast = null;
      const ids = Array.from(pointers.keys());
      pinchA = ids[0];
      pinchB = ids[1];
      const pa = pointers.get(pinchA), pb = pointers.get(pinchB);
      pinchSpan = Math.max(1, Math.hypot(pa.x - pb.x, pa.y - pb.y));
      pinchDist = distance;
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    const prev = pointers.get(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (suppress.has(e.pointerId) || blockUntilClear) return;
    if (pinching && (e.pointerId === pinchA || e.pointerId === pinchB)) {
      const pa = pointers.get(pinchA), pb = pointers.get(pinchB);
      if (!pa || !pb) return;
      const span = Math.max(1, Math.hypot(pa.x - pb.x, pa.y - pb.y));
      distance = clamp(pinchDist * (pinchSpan / span), MIN_DIST, MAX_DIST);
      return;
    }
    if (e.pointerId !== orbitId) return;
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    const dyaw = (dx / w) * Math.PI;
    const dpol = -(dy / h) * (MAX_POLAR - MIN_POLAR);
    yaw += dyaw;
    polar = clamp(polar + dpol, MIN_POLAR, MAX_POLAR);
    gestureRot += Math.abs(dyaw) + Math.abs(dpol);
    samples.push({ t: performance.now(), yaw, polar });
    if (samples.length > 8) samples.shift();
  });

  function beginCoast() {
    if (reduced) return;
    if (samples.length < 2) return;
    const last = samples[samples.length - 1];
    let prev = samples[0];
    for (let i = samples.length - 2; i >= 0; i--) {
      if (last.t - samples[i].t >= 40) { prev = samples[i]; break; }
    }
    const dt = Math.max(16, last.t - prev.t);
    if (dt > 140) return;
    const vy = (last.yaw - prev.yaw) / dt;
    const vp = (last.polar - prev.polar) / dt;
    if (Math.hypot(vy, vp) < 0.00001) return;
    let dyaw = vy * 160;
    let dpol = vp * 160;
    const cap = 0.08 * Math.max(gestureRot, 1e-6);
    const mag = Math.hypot(dyaw, dpol);
    if (mag > cap) { dyaw *= cap / mag; dpol *= cap / mag; }
    coast = { y0: yaw, p0: polar, dyaw, dpol, t0: performance.now() };
  }

  function releasePointer(e) {
    const wasOrbit = e.pointerId === orbitId;
    pointers.delete(e.pointerId);
    canvasIds.delete(e.pointerId);
    if (pinching && (e.pointerId === pinchA || e.pointerId === pinchB || pointers.size < 2)) {
      pinching = false;
      pinchA = pinchB = null;
      orbitId = null;
      blockUntilClear = pointers.size > 0;
      coast = null;
    } else if (wasOrbit) {
      endOrbitPointer(e.pointerId, true);
    }
    suppress.delete(e.pointerId);
    if (pointers.size === 0) {
      blockUntilClear = false;
      pinching = false;
      canvas.classList.remove('is-grabbing');
    }
  }
  canvas.addEventListener('pointerup', releasePointer);
  canvas.addEventListener('pointercancel', (e) => {
    coast = null;
    const id = e.pointerId;
    pointers.delete(id);
    canvasIds.delete(id);
    if (orbitId === id) orbitId = null;
    suppress.delete(id);
    pinching = false;
    if (pointers.size === 0) {
      blockUntilClear = false;
      canvas.classList.remove('is-grabbing');
    } else {
      blockUntilClear = true;
    }
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    let dy = e.deltaY;
    if (e.deltaMode === 1) dy *= 16;
    else if (e.deltaMode === 2) dy *= canvas.clientHeight || 1;
    distance = clamp(distance * Math.exp(dy * Math.log(1.08) / 100), MIN_DIST, MAX_DIST);
  }, { passive: false });

  for (const type of ['gesturestart', 'gesturechange']) {
    stage.addEventListener(type, (e) => e.preventDefault(), { passive: false });
  }

  function startReset() {
    coast = null;
    if (orbitId != null) suppress.add(orbitId);
    orbitId = null;
    pinching = false;
    if (reduced) {
      yaw = DEFAULT_YAW;
      polar = DEFAULT_POLAR;
      distance = DEFAULT_DIST;
      resetAnim = null;
      return;
    }
    let d = DEFAULT_YAW - yaw;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    resetAnim = {
      t0: performance.now(),
      y0: yaw,
      y1: yaw + d,
      p0: polar,
      d0: distance,
      d1: DEFAULT_DIST
    };
  }
  watchButton(btnReset, startReset);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) snapParts();
  });

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (document.hidden) snapParts();
    else if (reduced) snapParts();
    else {
      for (const k in parts) {
        const part = parts[k];
        const dir = Math.sign(part.target - part.phase);
        if (dir !== 0) {
          part.phase += dir * dt / part.duration;
          if ((dir > 0 && part.phase > part.target) || (dir < 0 && part.phase < part.target)) part.phase = part.target;
        }
        part.apply(part.phase);
      }
    }
    if (coast) {
      const u = clamp((now - coast.t0) / 400, 0, 1);
      const e = 1 - Math.pow(1 - u, 3);
      yaw = coast.y0 + coast.dyaw * e;
      polar = clamp(coast.p0 + coast.dpol * e, MIN_POLAR, MAX_POLAR);
      if (u >= 1) coast = null;
    }
    if (resetAnim) {
      const u = clamp((now - resetAnim.t0) / 700, 0, 1);
      const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
      yaw = lerp(resetAnim.y0, resetAnim.y1, e);
      polar = lerp(resetAnim.p0, DEFAULT_POLAR, e);
      distance = lerp(resetAnim.d0, resetAnim.d1, e);
      if (u >= 1) resetAnim = null;
    }
    placeCamera();
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  placeCamera();
  requestAnimationFrame(frame);
}

boot();
