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

const FRONT_Z = 1.36;
const REAR_Z = -1.46;
const FRONT_R = 0.325;
const REAR_R = 0.382;
const FRONT_TRACK = 0.76;
const REAR_TRACK = 0.58;

const DOOR_OPEN = 66 * Math.PI / 180;
const TRUNK_OPEN = 70 * Math.PI / 180;
const DOOR_TIME = 2.8;
const TRUNK_TIME = 3.2;

const NS = 120;
const NU = 32;
const DOOR = { s0: 0.44, s1: 0.66, u0: 0.22, u1: 0.56 };
const TRUNK = { s0: 0.05, s1: 0.30, u0: 0.60, u1: 0.99 };
const WIND = { s0: 0.645, s1: 0.73, u0: 0.66, u1: 0.99 };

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

/* Control-cage body, Catmull-Clark smoothed. Wheel arches, the door, and the
   trunk are holes in the cage, so subdivision rounds them instead of tearing a grid. */
const ZS = [-2.08, -1.88, -1.68, -1.50, -1.36, -1.18, -0.92, -0.48, 0.00, 0.42, 0.82, 1.08, 1.26, 1.42, 1.58, 1.76, 1.98, 2.18];

function sOf(z) { return (z - Z0) / LEN; }

function cagePoint(z, j, side) {
  const s = sOf(z);
  const hw = halfW(s);
  const roof = roofY(s);
  const belly = Math.min(bellyY(s), roof - 0.2);
  let belt = Math.min(roof - 0.08, Math.max(belly + 0.35, 0.78 + 0.16 * Math.sin(clamp(s, 0, 1) * Math.PI)));
  let rocker = belly + 0.06;
  for (const w of [{ z: -1.36, r: 0.46, cy: REAR_R }, { z: 1.42, r: 0.40, cy: FRONT_R }]) {
    const dz = z - w.z;
    if (Math.abs(dz) < w.r) rocker = Math.max(rocker, w.cy + Math.sqrt(w.r * w.r - dz * dz));
  }
  if (belt < rocker + 0.12) belt = rocker + 0.12;
  const xh = side === 0 ? 0 : hw;
  const rows = [
    [0, belly],
    [xh * 0.55, belly + 0.015],
    [xh * 0.96, rocker],
    [xh * 0.99, lerp(rocker, belt, 0.55)],
    [xh * 0.86, belt],
    [xh * 0.48, lerp(belt, roof, 0.78)],
    [0, roof]
  ];
  const [x, y] = rows[j];
  return new THREE.Vector3(side < 0 ? -Math.abs(x) : Math.abs(x), y, z);
}

function facePart(i, j, side) {
  const zm = (ZS[i] + ZS[i + 1]) / 2;
  const rockerHigh = cagePoint(zm, 2, 1).y > 0.55;
  if (j === 1 && rockerHigh) return null;
  if (zm > -0.42 && zm < 1.02 && j >= 2 && j <= 4 && side !== 0) {
    return (j >= 4 ? 'doorGlass' : 'door') + (side > 0 ? 'R' : 'L');
  }
  if (zm < -0.88 && zm > -1.95 && j >= 4) return 'trunk';
  if (zm > 1.18 && zm < 1.72 && j >= 5) return 'glass';
  return 'body';
}

function buildCage() {
  const verts = [];
  const key = (i, j, side) => {
    const sj = (j === 0 || j === 6) ? 0 : side;
    const id = i + ':' + j + ':' + sj;
    return id;
  };
  const index = new Map();
  function vid(i, j, side) {
    const id = key(i, j, side);
    if (!index.has(id)) {
      index.set(id, verts.length);
      verts.push(cagePoint(ZS[i], j, (j === 0 || j === 6) ? 0 : side));
    }
    return index.get(id);
  }
  const faces = [];
  for (let i = 0; i < ZS.length - 1; i++) {
    for (let j = 0; j < 6; j++) {
      for (const side of [1, -1]) {
        const part = facePart(i, j, side);
        if (!part) continue;
        const a = vid(i, j, side);
        const b = vid(i + 1, j, side);
        const c = vid(i + 1, j + 1, side);
        const d = vid(i, j + 1, side);
        const quad = side > 0 ? [a, d, c, b] : [a, b, c, d];
        faces.push({ q: quad, part });
      }
    }
  }
  return { verts, faces };
}

function subdivide(verts, faces) {
  const facePts = faces.map(f => {
    const p = new THREE.Vector3();
    f.q.forEach(i => p.add(verts[i]));
    return p.multiplyScalar(0.25);
  });
  const ekey = (a, b) => (a < b ? a + '_' + b : b + '_' + a);
  const edgeFaces = new Map();
  faces.forEach((f, fi) => {
    for (let k = 0; k < 4; k++) {
      const key = ekey(f.q[k], f.q[(k + 1) % 4]);
      if (!edgeFaces.has(key)) edgeFaces.set(key, []);
      edgeFaces.get(key).push(fi);
    }
  });
  const edgeIndex = new Map();
  const edgePt = [];
  for (const [key, fl] of edgeFaces) {
    const [a, b] = key.split('_').map(Number);
    const p = verts[a].clone().add(verts[b]);
    if (fl.length === 2) p.add(facePts[fl[0]]).add(facePts[fl[1]]).multiplyScalar(0.25);
    else p.multiplyScalar(0.5);
    edgeIndex.set(key, edgePt.length);
    edgePt.push(p);
  }
  const vFaces = verts.map(() => []);
  const vNeigh = verts.map(() => []);
  faces.forEach((f, fi) => f.q.forEach(i => vFaces[i].push(fi)));
  for (const [key, fl] of edgeFaces) {
    const [a, b] = key.split('_').map(Number);
    vNeigh[a].push({ n: b, boundary: fl.length < 2 });
    vNeigh[b].push({ n: a, boundary: fl.length < 2 });
  }
  const updated = verts.map((v, i) => {
    const boundary = vNeigh[i].filter(e => e.boundary);
    if (boundary.length === 2) {
      return v.clone().multiplyScalar(0.75)
        .add(verts[boundary[0].n].clone().multiplyScalar(0.125))
        .add(verts[boundary[1].n].clone().multiplyScalar(0.125));
    }
    const n = vFaces[i].length;
    if (!n) return v.clone();
    const F = new THREE.Vector3();
    vFaces[i].forEach(fi => F.add(facePts[fi]));
    F.multiplyScalar(1 / n);
    const R = new THREE.Vector3();
    vNeigh[i].forEach(e => R.add(verts[i].clone().add(verts[e.n]).multiplyScalar(0.5)));
    R.multiplyScalar(1 / vNeigh[i].length);
    return F.add(R.multiplyScalar(2)).add(v.clone().multiplyScalar(n - 2)).multiplyScalar(1 / n);
  });
  const base = updated.length;
  const all = updated.concat(facePts, edgePt);
  const next = [];
  faces.forEach((f, fi) => {
    const fp = base + fi;
    for (let k = 0; k < 4; k++) {
      const v = f.q[k];
      const vn = f.q[(k + 1) % 4];
      const vp = f.q[(k + 3) % 4];
      next.push({
        q: [fp, base + facePts.length + edgeIndex.get(ekey(vp, v)), v, base + facePts.length + edgeIndex.get(ekey(v, vn))],
        part: f.part
      });
    }
  });
  return { verts: all, faces: next };
}

function meshFrom(tris, material) {
  const arr = new Float32Array(tris.length * 3);
  for (let i = 0; i < tris.length; i++) {
    arr[i * 3] = tris[i].x;
    arr[i * 3 + 1] = tris[i].y;
    arr[i * 3 + 2] = tris[i].z;
  }
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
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

function meshFromQuads(verts, faces, material) {
  const tris = [];
  faces.forEach(f => {
    const a = verts[f.q[0]], b = verts[f.q[1]], c = verts[f.q[2]], d = verts[f.q[3]];
    tris.push(a, b, c, a, c, d);
  });
  return meshFrom(tris, material);
}

function splitParts(level) {
  const groups = {};
  level.faces.forEach(f => {
    (groups[f.part] || (groups[f.part] = [])).push(f);
  });
  return groups;
}

function partVerts(verts, faces) {
  const map = new Map();
  const outV = [];
  const outF = [];
  faces.forEach(f => {
    const q = f.q.map(i => {
      if (!map.has(i)) { map.set(i, outV.length); outV.push(verts[i].clone()); }
      return map.get(i);
    });
    outF.push({ q });
  });
  return { verts: outV, faces: outF };
}

function hingeFrom(verts, pick) {
  let best = null;
  verts.forEach(v => { if (!best || pick(v, best)) best = v.clone(); });
  return best || new THREE.Vector3();
}

function attachPart(pivot, verts, faces, material, hinge) {
  if (!faces.length) return;
  const local = verts.map(v => v.clone().sub(hinge));
  const m = meshFromQuads(local, faces.map(f => ({ q: f.q })), material);
  pivot.add(m);
}

function relax(verts, faces) {
  const boundary = new Set();
  const ef = new Map();
  const ekey = (a, b) => (a < b ? a + '_' + b : b + '_' + a);
  faces.forEach(f => {
    for (let k = 0; k < 4; k++) {
      const key = ekey(f.q[k], f.q[(k + 1) % 4]);
      ef.set(key, (ef.get(key) || 0) + 1);
    }
  });
  for (const [key, n] of ef) {
    if (n < 2) key.split('_').forEach(id => boundary.add(Number(id)));
  }
  let cur = verts.map(v => v.clone());
  for (let iter = 0; iter < 6; iter++) {
    const acc = cur.map(() => new THREE.Vector3());
    const cnt = cur.map(() => 0);
    faces.forEach(f => {
      for (let k = 0; k < 4; k++) {
        const a = f.q[k], b = f.q[(k + 1) % 4];
        acc[a].add(cur[b]); cnt[a]++;
        acc[b].add(cur[a]); cnt[b]++;
      }
    });
    cur = cur.map((v, i) => {
      if (boundary.has(i) || !cnt[i]) return v;
      return v.clone().lerp(acc[i].multiplyScalar(1 / cnt[i]), 0.5);
    });
  }
  return cur;
}

function buildCar(materials) {
  let level = buildCage();
  level = { verts: relax(level.verts, level.faces), faces: level.faces };
  const groups = splitParts(level);
  const car = new THREE.Group();

  function addFixed(part, mat) {
    const faces = groups[part] || [];
    if (!faces.length) return;
    car.add(meshFromQuads(level.verts, faces, mat));
  }
  addFixed('body', materials.gold);
  addFixed('glass', materials.glass);

  function makeDoor(side, partGold, partGlass) {
    const goldF = groups[partGold] || [];
    const glassF = groups[partGlass] || [];
    const gold = partVerts(level.verts, goldF);
    const win = partVerts(level.verts, glassF);
    const all = gold.verts.concat(win.verts);
    let hinge = new THREE.Vector3();
    let n = 0;
    all.forEach(v => {
      const front = side > 0 ? v.x : -v.x;
      if (v.z > 0.7 && v.y > 0.7 && front > 0.2) { hinge.add(v); n++; }
    });
    if (n) hinge.multiplyScalar(1 / n);
    else hinge = hingeFrom(all, (v, b) => v.z > b.z);
    const axis = new THREE.Vector3(side * 0.62, -0.45, 0.65).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), axis);
    const pivot = new THREE.Group();
    pivot.position.copy(hinge);
    pivot.userData.baseQ = q;
    setSwing(pivot, 0);
    const qInv = q.clone().invert();
    [gold, win].forEach((part, idx) => {
      if (!part.faces.length) return;
      const moved = part.verts.map(v => v.clone().sub(hinge).applyQuaternion(qInv));
      const m = meshFromQuads(moved, part.faces, idx ? materials.glass : materials.gold);
      m.castShadow = !idx;
      pivot.add(m);
    });
    car.add(pivot);
    return pivot;
  }

  const rightPivot = makeDoor(1, 'doorR', 'doorGlassR');
  const leftPivot = makeDoor(-1, 'doorL', 'doorGlassL');

  const trunkF = groups.trunk || [];
  const trunk = partVerts(level.verts, trunkF);
  let hingeT = new THREE.Vector3();
  const frontEdge = trunk.verts.filter(v => v.z > -1.05);
  const pool = frontEdge.length ? frontEdge : trunk.verts;
  pool.forEach(v => hingeT.add(v));
  if (pool.length) hingeT.multiplyScalar(1 / pool.length);
  hingeT.x = 0;
  const trunkPivot = new THREE.Group();
  trunkPivot.position.copy(hingeT);
  trunkPivot.userData.baseQ = new THREE.Quaternion();
  if (trunk.faces.length) {
    const moved = trunk.verts.map(v => v.clone().sub(hingeT));
    trunkPivot.add(meshFromQuads(moved, trunk.faces, materials.gold));
  }
  car.add(trunkPivot);
  return { car, leftPivot, rightPivot, trunkPivot, trunkHinge: hingeT };
}

function addWheels(car, materials) {
  [{ z: FRONT_Z, r: FRONT_R, track: FRONT_TRACK }, { z: REAR_Z, r: REAR_R, track: REAR_TRACK }].forEach(spec => {
    for (const side of [1, -1]) {
      const g = new THREE.Group();
      g.position.set(side * spec.track, spec.r, spec.z);
      const tire = new THREE.Mesh(new THREE.TorusGeometry(spec.r * 0.92, spec.r * 0.11, 16, 48), materials.rubber);
      tire.rotation.y = Math.PI / 2;
      const disc = new THREE.Mesh(new THREE.CircleGeometry(spec.r * 0.78, 48), materials.gold);
      disc.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      disc.position.x = side * spec.r * 0.12;
      const cap = new THREE.Mesh(new THREE.CircleGeometry(spec.r * 0.16, 24), materials.black);
      cap.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      cap.position.x = side * spec.r * 0.13;
      g.add(tire, disc, cap);
      car.add(g);
    }
  });
}

function addLights() {}

function addCabin(car, materials) {
  for (const x of [-0.28, 0.28]) {
    const cushion = new THREE.Mesh(new RoundedBoxGeometry(0.40, 0.1, 0.42, 3, 0.04), materials.seat);
    cushion.position.set(x, 0.50, 0.15);
    const back = new THREE.Mesh(new RoundedBoxGeometry(0.40, 0.38, 0.1, 3, 0.04), materials.seat);
    back.position.set(x, 0.72, -0.05);
    back.rotation.x = -0.35;
    car.add(cushion, back);
  }
  const wall = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.55, 0.04), materials.inner);
  wall.position.set(0, 0.72, -0.35);
  car.add(wall);
  const bay = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.04, 0.7), materials.bay);
  bay.position.set(0, 0.58, -1.45);
  const bayBack = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.42, 0.04), materials.inner);
  bayBack.position.set(0, 0.76, -1.78);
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
    color: 0xc6a45e, metalness: 0.72, roughness: 0.34, clearcoat: 0.55, clearcoatRoughness: 0.22, envMapIntensity: 1.05
  });
  const goldDeep = new THREE.MeshPhysicalMaterial({
    color: 0xa88b52, metalness: 0.7, roughness: 0.38, clearcoat: 0.5, clearcoatRoughness: 0.3
  });
  const black = new THREE.MeshStandardMaterial({ color: 0x12110f, metalness: 0.35, roughness: 0.62 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x141414, metalness: 0.05, roughness: 0.9 });
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x0c1216, metalness: 0.05, roughness: 0.06, transmission: 0.22, thickness: 0.02, transparent: true, opacity: 0.88, envMapIntensity: 1.2
  });
  const inner = new THREE.MeshStandardMaterial({ color: 0x1c1916, roughness: 0.86, metalness: 0.04, side: THREE.DoubleSide });
  const carpet = new THREE.MeshStandardMaterial({ color: 0x3a342c, roughness: 0.95, side: THREE.DoubleSide });
  const bay = new THREE.MeshStandardMaterial({ color: 0x8a7968, roughness: 0.9, side: THREE.DoubleSide });
  const seat = new THREE.MeshStandardMaterial({ color: 0x6e675f, roughness: 0.8, metalness: 0.02, side: THREE.DoubleSide });
  const seatDeep = new THREE.MeshStandardMaterial({ color: 0x5c564e, roughness: 0.78, side: THREE.DoubleSide });
  const screen = new THREE.MeshStandardMaterial({ color: 0x07080a, roughness: 0.25, metalness: 0.4, emissive: 0x101820, emissiveIntensity: 0.4 });
  const lamp = new THREE.MeshStandardMaterial({ color: 0xfff6e8, emissive: 0xfff3df, emissiveIntensity: 2.2, roughness: 0.35 });
  const tailGlow = new THREE.MeshStandardMaterial({ color: 0x2a0c0c, emissive: 0x9a1c1c, emissiveIntensity: 0.7, roughness: 0.45 });
  const brake = new THREE.MeshStandardMaterial({ color: 0x3a0808, emissive: 0xff2c2c, emissiveIntensity: 1.3, roughness: 0.4 });
  const plate = new THREE.MeshStandardMaterial({ color: 0xd9d4cc, roughness: 0.55, metalness: 0.05 });

  const materials = { gold, goldDeep, black, rubber, glass, inner, carpet, bay, seat, seatDeep, screen, lamp, tailGlow, brake, plate };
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
