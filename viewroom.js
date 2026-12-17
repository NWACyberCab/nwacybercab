/* Cybercab viewroom.
   Subdivision-surface studio model, exported from Blender as glTF.
   Not a Tesla scan. Rebuild the page bundle after editing:
   esbuild viewroom.js --bundle --minify --format=esm --outfile=vendor/viewroom.js
   Three.js is MIT licensed. https://github.com/mrdoob/three.js
*/
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const DOOR_TIME = 2.8;
const TRUNK_TIME = 3.2;

const canvas = document.getElementById('cab-canvas');
const stage = document.getElementById('cab-stage');

const hinges = {};

function swing(name, phase) {
  const hinge = hinges[name];
  if (!hinge) return;
  const angle = shape(phase) * hinge.userData.openAngle;
  hinge.quaternion.setFromAxisAngle(hinge.userData.axis, angle);
}

function asGlass(mat) {
  const phys = new THREE.MeshPhysicalMaterial({
    name: (mat && mat.name) || 'Glass',
    color: new THREE.Color(0x1c2830),
    metalness: 0,
    roughness: 0.06,
    transmission: 0.55,
    thickness: 0.02,
    ior: 1.5,
    opacity: 0.52,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    envMapIntensity: 1.15
  });
  return phys;
}

function tuneMaterials(root) {
  root.traverse((obj) => {
    if (!obj.isMesh) return;
    const list = Array.isArray(obj.material) ? obj.material : [obj.material];
    let glass = false;
    const next = list.map((mat) => {
      if (!mat) return mat;
      const named = mat.name && /glass/i.test(mat.name);
      if (named || mat.transmission > 0) {
        glass = true;
        return asGlass(mat);
      }
      mat.envMapIntensity = 1.15;
      mat.side = THREE.DoubleSide;
      if (mat.name === 'Rubber' || (mat.roughness > 0.9 && mat.metalness === 0 && mat.color && mat.color.r < 0.05)) {
        mat.color.set(0x111111);
      }
      return mat;
    });
    obj.material = Array.isArray(obj.material) ? next : next[0];
    obj.castShadow = !glass;
    obj.receiveShadow = true;
  });
}

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function lerp(a, b, t) { return a + (b - a) * t; }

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
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a0806);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();

  const loader = new GLTFLoader();
  loader.load('models/cybercab.glb', (gltf) => {
    const root = gltf.scene;
    tuneMaterials(root);
    scene.add(root);
    for (const name of ['HingeDoorL', 'HingeDoorR', 'HingeTrunk']) {
      const hinge = root.getObjectByName(name);
      if (!hinge) continue;
      const ud = hinge.userData || {};
      if (ud.open_axis_x == null || ud.open_angle == null) continue;
      hinge.userData.axis = new THREE.Vector3(ud.open_axis_x, ud.open_axis_y, ud.open_axis_z).normalize();
      hinge.userData.openAngle = ud.open_angle;
      hinges[name] = hinge;
    }
  }, undefined, () => {
    stage.insertAdjacentHTML('beforeend', '<p class="cab-fallback">The studio model did not load. The doors and trunk need that file.</p>');
  });

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.ShadowMaterial({ opacity: 0.38 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0.002;
  ground.receiveShadow = true;
  scene.add(ground);

  scene.add(new THREE.HemisphereLight(0x3a342c, 0x0a0806, 0.45));
  const cabin = new THREE.PointLight(0xfff1e2, 5.5, 4.5, 2);
  cabin.position.set(0, 0.92, 0.2);
  scene.add(cabin);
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
  const DEFAULT_YAW = -58 * Math.PI / 180;
  const DEFAULT_POLAR = 1.04;
  const MIN_POLAR = 0.45;
  const MAX_POLAR = 1.35;
  const DEFAULT_DIST = 7.8;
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
    left: { phase: 0, target: 0, duration: DOOR_TIME, apply: (ph) => swing('HingeDoorL', ph) },
    right: { phase: 0, target: 0, duration: DOOR_TIME, apply: (ph) => swing('HingeDoorR', ph) },
    trunk: { phase: 0, target: 0, duration: TRUNK_TIME, apply: (ph) => swing('HingeTrunk', ph) }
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
    const dt = Math.min(4, (now - last) / 1000);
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
