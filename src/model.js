/* Elementum in 3D, to turn 360° and pull floors out like drawers.
   The building is elementum.glb, built in Blender by tools/build_model.py (rerun it after changing the design).
   This file sets the scene round it: sky and light, the site and the MRT, and the interaction. */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const $ = s => document.querySelector(s);
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const SMALL = matchMedia('(max-width: 800px), (pointer: coarse)').matches;   // phones and tablets get a lighter forest and shadow map
const root = $('.m3d'), stage = $('.m3d-stage'), tag = $('.m3d-tag'), panel = $('.m3d .panel');
const { Vector2: V2, Vector3: V3 } = THREE, deg = Math.PI / 180;
const ease = t => t < .5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
const rand = (s => () => (s = s * 16807 % 2147483647) / 2147483647)(7);
const INSIDE = ['Floor', 'LobbyFloor', 'Core', 'Column', 'Bench', 'BenchTop', 'Shelf', 'Desk', 'Chair', 'Wood'];   // fit-out lit by the ceilings at night

/* ---------- moods ---------- */
const MOODS = {
  dusk: {   // blue hour, like the film's hero shot
    sky: [[90, '#050f27'], [45, '#0e2654'], [20, '#21477f'], [8, '#4c75a2'], [3, '#9496a6'], [.5, '#b9a399']],
    ground: [[.5, '#7f879a'], [-10, '#3a4252'], [-90, '#0b0f18']], sunAt: [-.9, .04, .35], halo: [255, 168, 112, .45, .12], cloud: 'rgba(196,150,160,.18)',
    sun: [0xffc9a0, .7], light: [-.9, .3, .4], hemi: [0x8fb0ff, 0x1a2030, .75],
    fog: '#7f879a', exposure: 1.1, ceiling: 4, inside: .5, windows: .8, train: 1.6, bloom: .7, next: 'Daylight',
  },
  day: {
    sky: [[90, '#1b4f9c'], [40, '#3c7cc6'], [15, '#83b3e2'], [4, '#c6dcef'], [.5, '#dfe9f1']],
    ground: [[.5, '#c4d4e3'], [-10, '#8d9a8c'], [-90, '#3b463b']], sunAt: [-.45, .7, .55], halo: [255, 247, 225, .9, .07], cloud: 'rgba(255,255,255,.6)',
    sun: [0xfff2df, 3], light: [-.45, .7, .55], hemi: [0xd6e6ff, 0x55604b, .8],
    fog: '#c4d4e3', exposure: 1, ceiling: .8, inside: 0, windows: 0, train: 0, bloom: 0, next: 'Dusk',
  },
};
function cv(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace;
  return [t, c.getContext('2d')];
}
// an equirectangular sky: canvas top = straight up, middle = the horizon
function skyTex(M) {
  const W = 2048, H = 1024, [t, x] = cv(W, H);
  t.mapping = THREE.EquirectangularReflectionMapping; t.wrapT = THREE.ClampToEdgeWrapping;
  const g = x.createLinearGradient(0, 0, 0, H);
  for (const [el, c] of [...M.sky, ...M.ground]) g.addColorStop(.5 - el / 180, c);
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  const s = new V3(...M.sunAt).normalize(), [cr, cg, cb, ca, cs] = M.halo;
  const u = (.5 + Math.atan2(s.z, s.x) / (2 * Math.PI)) * W, v = (.5 - Math.asin(s.y) / Math.PI) * H;
  for (const dx of [-W, 0, W]) {   // the sun's glow, drawn again across the seam
    const r = x.createRadialGradient(u + dx, v, 0, u + dx, v, H * cs);
    r.addColorStop(0, `rgba(${cr},${cg},${cb},${ca})`); r.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
    x.fillStyle = r; x.fillRect(0, 0, W, H);
  }
  x.fillStyle = M.cloud; x.filter = 'blur(6px)';
  for (let i = 0; i < 46; i++) { x.beginPath(); x.ellipse(rand() * W, H * (.5 - .015 - rand() * .14), 40 + rand() * 170, 3 + rand() * 9, 0, 0, 7); x.fill(); }
  return t;
}

/* ---------- the site round the building: x east, z south, metres ---------- */
const path = pts => new THREE.CatmullRomCurve3(pts.map(([x, z]) => new V3(x, 0, z)), false, 'centripetal');
const VIADUCT = path([[-90, 700], [-64, 300], [-57, 120], [-55, 30], [-47, -40], [-15, -84], [60, -106], [220, -132], [700, -240]]);
const ROAD = path([[-700, -40], [-200, -48], [-30, -56], [70, -62], [170, -36], [300, 80], [520, 340]]);
const TRAIL = path([[30, 700], [62, 330], [84, 150], [88, 60], [80, -20], [62, -80], [50, -200], [80, -600]]);
// one-north and the HDB estates round it: bearing° from north, distance, width, depth, height.
// All of them stand beyond the camera's furthest orbit, so none can ever block the view.
const TOWERS = [[-22, 340, 26, 26, 135], [8, 330, 60, 18, 48], [32, 350, 26, 26, 118], [52, 340, 40, 36, 80], [78, 360, 36, 36, 95],
  [110, 380, 50, 40, 60], [140, 430, 40, 30, 70], [180, 480, 60, 20, 45], [215, 430, 40, 40, 60], [248, 350, 18, 70, 50],
  [272, 340, 30, 30, 90], [298, 350, 26, 26, 140], [322, 340, 70, 18, 55], [344, 440, 26, 26, 120]]
  .map(([b, r, w, d, h]) => [Math.sin(b * deg) * r, -Math.cos(b * deg) * r, w, d, h, -b]);

// sweep cross-section segments [x1, y1, x2, y2] (across, up) along a ground curve; v = metres along
function sweep(c, segs, y0 = 0) {
  const len = c.getLength(), N = Math.ceil(len / 5), pos = [], uv = [], idx = [];
  for (const [x1, y1, x2, y2] of segs) {
    const base = pos.length / 3;
    for (let i = 0; i <= N; i++) {
      const p = c.getPointAt(i / N), t = c.getTangentAt(i / N), s = new V3(-t.z, 0, t.x).normalize();
      pos.push(p.x + s.x * x1, y0 + y1, p.z + s.z * x1, p.x + s.x * x2, y0 + y2, p.z + s.z * x2);
      uv.push(0, i / N * len, 1, i / N * len);
      if (i) { const a = base + 2 * i - 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const shadows = o => { o.castShadow = o.receiveShadow = true; return o; };
const mesh = (g, m) => shadows(new THREE.Mesh(g, m));
function inst(geo, mat, list) {
  const m = new THREE.InstancedMesh(geo, mat, list.length), o = new THREE.Object3D();
  list.forEach((it, i) => {
    o.position.copy(it.p); o.rotation.set(0, it.r || 0, 0); o.scale.copy(it.s); o.updateMatrix(); m.setMatrixAt(i, o.matrix);
    if (it.c) m.setColorAt(i, it.c);
  });
  return shadows(m);
}

let renderer, composer, bloom, scene, camera, controls, sun, hemi, raf = 0, last = 0, tween = null, ready = null, onLabs = () => {};
let LEVELS = [], roof, hover = null, opened = null, home = null, move = 0, mood = 'dusk', M = MOODS.dusk, train, towerMat, whole;
const targets = [], ceilings = [], inside = [];
const HERO = { target: new V3(4, 27, 22), dir: new V3(50, 9, 166).normalize() };   // front-on into the notch, like the film's hero shot
const fitAngle = () => { const v = camera.fov * deg / 2; return Math.min(v, Math.atan(Math.tan(v) * camera.aspect)); };   // half the narrower field of view
const heroCam = () => HERO.target.clone().addScaledVector(HERO.dir, 50 / Math.sin(fitAngle()));

/* ---------- materials from the model ---------- */
// clear glass that keeps its full reflection while letting the lit interior show through, more so face-on
function glass(m) {
  Object.assign(m, { transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.FrontSide });
  m.userData.glass = true;
  m.onBeforeCompile = s => {
    s.fragmentShader = s.fragmentShader
      .replace('#include <opaque_fragment>', 'float fres = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 4.0);\ngl_FragColor = vec4(outgoingLight, mix(opacity, 1.0, fres));')
      .replace('#include <premultiplied_alpha_fragment>', '');
  };
}
function prep(m) {
  if (m.name === 'Glass') glass(m);
  if (m.name === 'Leaf') Object.assign(m, { transparent: false, depthWrite: true, alphaTest: .35, side: THREE.DoubleSide });   // cut-out, not blended
  if (m.name === 'Ceiling' || m.name === 'LobbyCeiling') { m.emissive.set(0xffe4c4); ceilings.push(m); }
  if (INSIDE.includes(m.name)) {   // seen through glass, indoors reads darker than out by day; at night the ceilings light it
    m.emissive.copy(m.color).multiply(new THREE.Color(0xffd9b0));
    m.userData.out = m.color.clone(); m.userData.in = m.color.multiplyScalar(.5).clone(); inside.push(m);
  }
  m.userData.o = m.opacity;
  return m;
}
// a storey gets its own copies of its materials, so it can light up and fade on its own
function own(group) {
  const mats = new Map(), o = { group, y: group.position.y };
  group.traverse(c => {
    if (!c.isMesh) return;
    shadows(c); if (c.material.name === 'Glass') c.castShadow = false;   // sunlight reaches the interiors
    if (!mats.has(c.material)) mats.set(c.material, prep(c.material.clone()));
    c.material = mats.get(c.material);
  });
  o.mats = [...mats.values()];
  for (const k of ['Slab', 'Glass', 'Ceiling', 'LobbyCeiling']) o[k] = o.mats.find(m => m.name === k);
  return o;
}

async function build() {
  const draco = new DRACOLoader().setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/');
  const { scene: model } = await new GLTFLoader().setDRACOLoader(draco).loadAsync('elementum.glb');
  draco.dispose();

  renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  stage.append(renderer.domElement);

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(35, 1, 1, 5000);
  composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
  bloom = new UnrealBloomPass(new V2(1, 1), .5, .5, 1);   // only lights brighter than white glow
  composer.addPass(new RenderPass(scene, camera)); composer.addPass(bloom); composer.addPass(new OutputPass());

  controls = new OrbitControls(camera, renderer.domElement);
  Object.assign(controls, { enableDamping: true, minDistance: 45, maxDistance: 260, maxPolarAngle: Math.PI * .48, autoRotate: !RM, autoRotateSpeed: .45 });
  controls.target.copy(HERO.target);
  controls.addEventListener('start', () => { controls.autoRotate = false; });
  const lo = new V3(-220, 0, -220), hi = new V3(220, 80, 220);
  controls.addEventListener('change', () => controls.target.clamp(lo, hi));   // panning stays near the building

  hemi = new THREE.HemisphereLight();
  sun = new THREE.DirectionalLight();
  sun.castShadow = true; sun.shadow.mapSize.setScalar(SMALL ? 2048 : 4096);
  Object.assign(sun.shadow.camera, { left: -100, right: 100, top: 100, bottom: -100, near: 1, far: 900 });
  sun.shadow.bias = -.0002; sun.shadow.normalBias = .04;
  sun.target.position.set(4, 0, 20);
  scene.add(hemi, sun, sun.target);

  // the model: twelve storeys, the roof, the plaza, and two trees to plant round the site
  const protos = ['A', 'B'].map(k => ['CROWN', 'TRUNK'].map(p => model.getObjectByName(`PROTO_${p}_${k}`)));
  protos.flat().forEach(o => { o.removeFromParent(); prep(o.material); });
  LEVELS = Array.from({ length: 12 }, (_, i) => Object.assign(own(model.getObjectByName('L' + String(i + 1).padStart(2, '0'))), { n: i + 1 }));
  roof = own(model.getObjectByName('ROOF')); own(model.getObjectByName('SITE'));
  LEVELS.forEach(L => L.group.traverse(c => { if (c.isMesh && (c.material === L.Slab || c.material === L.Glass)) targets.push(c); }));
  scene.add(model);
  whole = new THREE.Box3().setFromObject(model.getObjectByName('L02'));   // the widest storey

  site(protos); makeTrain(); setMood(mood);

  addEventListener('resize', resize);
  let down = null;
  stage.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
  stage.addEventListener('pointermove', pointer);
  stage.addEventListener('pointerleave', () => { if (!opened) setHover(null); tag.classList.remove('on'); });
  stage.addEventListener('pointerup', e => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;   // a drag, not a click
    const L = pick(e); if (L && !opened) openFloor(L);
  });
  // the floor picker: the keyboard way in, and a quick way to jump between floors
  [...LEVELS].reverse().forEach(L => {
    const b = L.btn = document.createElement('button');
    b.type = 'button'; b.textContent = String(L.n).padStart(2, '0'); b.setAttribute('aria-label', `Level ${L.n}`);
    b.onpointerenter = b.onfocus = () => { if (!opened) setHover(L); };
    b.onpointerleave = b.onblur = () => { if (!opened) setHover(null); };
    b.onclick = () => openFloor(L);
    $('.m3d-levels').append(b);
  });
  $('.m3d-close').onclick = () => root.close();
  $('.m3d-back').onclick = closeFloor;
  $('.m3d-labs').onclick = () => { root.close(); onLabs(); };
  $('.m3d-mood').onclick = () => setMood(mood === 'dusk' ? 'day' : 'dusk');
  root.addEventListener('cancel', e => { if (opened) { e.preventDefault(); closeFloor(); } });   // Escape backs out of a floor first
  root.addEventListener('close', closed);
}

function resize() {
  if (!root.open) return;
  const a = camera.aspect = innerWidth / innerHeight;
  camera.fov = a < 1 ? Math.min(65, 2 * Math.atan(Math.tan(15 * deg) / a) / deg) : 35;   // portrait screens see wider, so the building still fits
  camera.updateProjectionMatrix();
  const pr = Math.min(devicePixelRatio, innerWidth < 800 ? 1.5 : 2);
  renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight);
  composer.setPixelRatio(pr); composer.setSize(innerWidth, innerHeight);
}

function setMood(name) {
  M = MOODS[mood = name]; const old = scene.background;
  scene.background = scene.environment = skyTex(M); old?.dispose();
  scene.fog = new THREE.Fog(M.fog, 260, 1900);
  sun.color.set(M.sun[0]); sun.intensity = M.sun[1];
  sun.position.set(...M.light).normalize().multiplyScalar(500).add(sun.target.position);
  hemi.color.set(M.hemi[0]); hemi.groundColor.set(M.hemi[1]); hemi.intensity = M.hemi[2];
  renderer.toneMappingExposure = M.exposure;
  ceilings.forEach(m => { m.emissiveIntensity = M.ceiling; }); inside.forEach(m => { m.emissiveIntensity = M.inside; });
  if (hover) light(hover, true);
  towerMat.emissiveIntensity = M.windows; train.win.emissiveIntensity = M.train;
  bloom.strength = M.bloom; bloom.enabled = M.bloom > 0;
  $('.m3d-mood').textContent = M.next;
}

function site([treeA, treeB]) {
  const [grass, gx] = cv(512, 512);
  gx.fillStyle = '#4b7037'; gx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 7000; i++) { gx.fillStyle = `hsla(${85 + rand() * 35},${28 + rand() * 25}%,${20 + rand() * 20}%,.35)`; gx.fillRect(rand() * 512, rand() * 512, 2 + rand() * 16, 2 + rand() * 16); }
  grass.repeat.set(120, 120);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(2400, 72).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: grass, roughness: 1 }));
  ground.receiveShadow = true;

  // North Buona Vista Link, the Rail Corridor trail, and the MRT viaduct on its piers
  const [lanes, lx] = cv(128, 256);
  lx.fillStyle = '#33373d'; lx.fillRect(0, 0, 128, 256);
  lx.fillStyle = '#d8d8d0'; lx.fillRect(6, 0, 3, 256); lx.fillRect(119, 0, 3, 256); lx.fillRect(62, 0, 3, 128);
  lanes.repeat.set(1, 1 / 14);
  const road = mesh(sweep(ROAD, [[8, .06, -8, .06]]), new THREE.MeshStandardMaterial({ map: lanes, roughness: .9 }));
  const trail = mesh(sweep(TRAIL, [[2.2, .07, -2.2, .07]]), new THREE.MeshStandardMaterial({ color: 0xa4543f, roughness: .95 }));
  const concrete = new THREE.MeshStandardMaterial({ color: 0xc9c7c1, roughness: .85, side: THREE.DoubleSide });
  const deck = mesh(sweep(VIADUCT, [[-5, 0, 5, 0], [5, 0, 5, 2.6], [5, 2.6, 4.4, 2.6], [4.4, 2.6, 4.4, 1.2], [4.4, 1.2, -4.4, 1.2], [-4.4, 1.2, -4.4, 2.6], [-4.4, 2.6, -5, 2.6], [-5, 2.6, -5, 0]], 9), concrete);
  const piers = [];
  for (let s = 0; s < VIADUCT.getLength(); s += 32) piers.push({ p: VIADUCT.getPointAt(s / VIADUCT.getLength()), s: new V3(4.4, 9, 4.4) });
  scene.add(ground, road, trail, deck, inst(new THREE.CylinderGeometry(.3, .34, 1, 16).translate(0, .5, 0), concrete, piers));

  // neighbouring blocks, with windows that light up at dusk
  const [map, a] = cv(256, 256), [lit, e] = cv(256, 256);
  a.fillStyle = '#d3d6da'; a.fillRect(0, 0, 256, 256); e.fillStyle = '#000'; e.fillRect(0, 0, 256, 256);
  for (let f = 0; f < 8; f++) for (let b = 0; b < 8; b++) {
    a.fillStyle = '#6b7682'; a.fillRect(b * 32 + 4, f * 32 + 8, 24, 17);
    if (rand() < .45) { e.fillStyle = `rgba(255,${200 + rand() * 45 | 0},150,${.4 + rand() * .6})`; e.fillRect(b * 32 + 4, f * 32 + 8, 24, 17); }
  }
  towerMat = new THREE.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: lit, roughness: .75 });
  const top = new THREE.MeshStandardMaterial({ color: 0xb3b8bf, roughness: .9 });
  for (const [x, z, w, d, h, r] of TOWERS) {
    const g = new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), uv = g.attributes.uv;
    for (let i = 0; i < 24; i++) if (i < 8 || i >= 16) uv.setXY(i, uv.getX(i) * (i < 8 ? d : w) / 28, uv.getY(i) * h / 25.6);   // one window per 3.5 m × 3.2 m
    const m = mesh(g, [towerMat, towerMat, top, top, towerMat, towerMat]);
    m.position.set(x, 0, z); m.rotation.y = r * deg; scene.add(m);
  }

  // the forest: thick along the Rail Corridor, then all round, kept off roads, rails, the plaza and the blocks
  const avoid = [[VIADUCT, 9], [ROAD, 14], [TRAIL, 5]].map(([c, r]) => [c.getSpacedPoints(Math.ceil(c.getLength() / 4)), r * r]);
  const ok = (x, z) => Math.hypot(x - 4, z - 22) > 74 && avoid.every(([pts, r2]) => pts.every(p => (p.x - x) ** 2 + (p.z - z) ** 2 > r2))
    && TOWERS.every(([tx, tz, w, d]) => Math.hypot(tx - x, tz - z) > Math.max(w, d) * .75 + 5);
  const spots = [], tp = avoid[2][0];
  for (let i = 0; spots.length < 380 && i < 6000; i++) { const p = tp[rand() * tp.length | 0], x = p.x + (rand() - .5) * 90, z = p.z + (rand() - .5) * 90; if (ok(x, z)) spots.push([x, z]); }
  for (let i = 0; spots.length < (SMALL ? 550 : 1000) && i < 30000; i++) { const t = rand() * 2 * Math.PI, r = 74 + rand() ** 1.5 * 720, x = Math.cos(t) * r, z = Math.sin(t) * r; if (ok(x, z)) spots.push([x, z]); }
  const TINTS = [0xffffff, 0xe6f2c8, 0xd2e6c0, 0xf4ecc4].map(c => new THREE.Color(c));
  [treeA, treeB].forEach(([crown, trunk], k) => {
    const list = spots.filter((_, i) => i % 2 === k).map(([x, z]) => {
      const s = .6 + rand() * .55;
      return { p: new V3(x, 0, z), s: new V3(s * (.85 + rand() * .3), s * (.85 + rand() * .3), s * (.85 + rand() * .3)), r: rand() * 6, c: TINTS[rand() * 4 | 0] };
    });
    scene.add(inst(crown.geometry, crown.material, list), inst(trunk.geometry, trunk.material, list.map(t => ({ ...t, c: null }))));
  });
}

/* ---------- the MRT train ---------- */
function makeTrain() {
  const body = new RoundedBoxGeometry(3.2, 3.7, 22.6, 2, .45), band = new THREE.BoxGeometry(3.26, 1, 20.5), stripe = new THREE.BoxGeometry(3.24, .28, 22.2);
  const white = new THREE.MeshStandardMaterial({ color: 0xe9ecef, roughness: .35, metalness: .3 });
  const win = new THREE.MeshStandardMaterial({ color: 0x1b2430, roughness: .1, metalness: .6, emissive: 0xffe2b8 });
  const red = new THREE.MeshStandardMaterial({ color: 0xc8202c, roughness: .4 });
  const cars = Array.from({ length: 6 }, () => {
    const c = new THREE.Group(), w = new THREE.Mesh(band, win), s = new THREE.Mesh(stripe, red);
    w.position.y = .55; s.position.y = -.75; c.add(mesh(body, white), w, s); scene.add(c);
    return c;
  });
  train = { cars, win, s: 520, len: VIADUCT.getLength() };
  runTrain(0);
}
function runTrain(dt) {
  train.s = (train.s + dt * 16) % train.len;
  train.cars.forEach((c, i) => {
    const u = ((train.s - i * 23.2) / train.len + 1) % 1, p = VIADUCT.getPointAt(u), t = VIADUCT.getTangentAt(u);
    c.position.set(p.x - t.z * 2.2, 12.45, p.z + t.x * 2.2);
    c.lookAt(c.position.x + t.x, 12.45, c.position.z + t.z);
  });
}

/* ---------- hover and pick ---------- */
const ray = new THREE.Raycaster(), ptr = new V2();
function pick(e) {
  const r = renderer.domElement.getBoundingClientRect();
  ptr.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
  ray.setFromCamera(ptr, camera);
  const hit = ray.intersectObjects(targets, false)[0];
  return hit ? LEVELS.find(L => L.group === hit.object.parent) : null;
}
function pointer(e) {
  if (opened) return;
  const L = pick(e); setHover(L); tag.classList.toggle('on', !!L);
  if (!L) return;
  tag.querySelector('b').textContent = `Level ${L.n}`;
  tag.style.setProperty('--x', Math.min(e.clientX + 18, innerWidth - tag.offsetWidth - 8) + 'px');
  tag.style.setProperty('--y', e.clientY + 18 + 'px');
}
// a highlighted storey: teal slab edges and its lights turned up
function light(L, on) {
  L.Slab.emissive.setHex(on ? 0x3cc4cf : 0); L.Slab.emissiveIntensity = .45;
  const c = L.Ceiling || L.LobbyCeiling; c.emissiveIntensity = on ? Math.max(3, M.ceiling * 1.5) : M.ceiling;
}
function setHover(L) {
  if (hover === L) return;
  if (hover) light(hover, false);
  hover = L; renderer.domElement.style.cursor = L ? 'pointer' : '';
  if (L) light(L, true);
}
const mark = L => LEVELS.forEach(x => x.btn.setAttribute('aria-current', x === L));

/* ---------- moves ---------- */
function animate(ms, step) {
  if (tween) tween(Infinity);   // land any move still running, so a floor never stops halfway
  return new Promise(r => {
    const t0 = performance.now();
    tween = now => { const p = RM ? 1 : Math.min(1, (now - t0) / ms); step(ease(p)); if (p >= 1) { tween = null; r(); } };
  });
}
// orbit the camera to a new spot, swinging round the target rather than cutting through the building
function fly(cam, target, ms, also) {
  const t0 = controls.target.clone(), s0 = new THREE.Spherical().setFromVector3(camera.position.clone().sub(t0));
  const s1 = new THREE.Spherical().setFromVector3(cam.clone().sub(target)), lerp = THREE.MathUtils.lerp;
  const turn = s1.theta - s0.theta - Math.round((s1.theta - s0.theta) / (2 * Math.PI)) * 2 * Math.PI;   // the short way round
  return animate(ms, k => {
    controls.target.lerpVectors(t0, target, k);
    camera.position.setFromSpherical(new THREE.Spherical(lerp(s0.radius, s1.radius, k), lerp(s0.phi, s1.phi, k), s0.theta + turn * k)).add(controls.target);
    also?.(k);
  });
}
// fade a storey (or the roof) to a ghost; glass simply goes, since a ghost of a reflection reads as noise
function fade(o, a) {
  for (const m of o.mats) {
    if (m.userData.glass) { m.visible = a > .6; continue; }
    const t = a < .999;
    if (m.transparent !== t) { m.transparent = t; m.needsUpdate = true; }
    m.opacity = a * m.userData.o;
  }
  o.group.visible = a > .02;
  o.group.traverse(c => { if (c.isMesh) c.castShadow = a > .5 && !c.material.userData.glass; });
}

// a storey pulled out into daylight shows its fit-out in true colour; back behind glass it dims again
const outside = (L, out) => L.mats.forEach(m => { if (m.userData.out) m.color.copy(m.userData[out ? 'out' : 'in']); });
const note = L => L.n === 1 ? 'The lobby, behind a colonnade of steel columns.'
  : 'Labs in the west wing, offices in the east.' + (L.n === 3 ? ' Opens onto a planted terrace at the podium edge.' : L.n === 4 ? ' Opens onto the podium sky garden.' : L.n > 4 ? ' Opens onto its own planted terrace.' : '');
async function openFloor(L) {
  if (opened === L) return;
  if (opened) await closeFloor();
  const id = ++move;
  opened = L; setHover(null); tag.classList.remove('on'); mark(L);
  controls.autoRotate = false; controls.enabled = false;
  home = { cam: camera.position.clone(), target: controls.target.clone() };
  // slide it out toward the viewer, just far enough to clear the building
  const dir = home.cam.clone().sub(home.target).setY(0).normalize(), box = new THREE.Box3().setFromObject(L.group);
  const along = b => [b.min.x, b.max.x].flatMap(x => [b.min.z, b.max.z].map(z => x * dir.x + z * dir.z));
  const reach = Math.max(...along(whole)) - Math.min(...along(box)) + 8, g0 = L.group.position.clone(), g1 = new V3(dir.x * reach, L.y, dir.z * reach);
  // then look down on it from just far enough to fit it, clear of the side panel (wide screens) or bottom sheet (phones)
  const { center, radius: r } = box.getBoundingSphere(new THREE.Sphere()), D = 1.05 * r / Math.sin(fitAngle());
  const shift = innerWidth > 720 ? new V3(dir.z, 0, -dir.x).multiplyScalar(r * .35) : dir.clone().multiplyScalar(r * .5);
  const target = center.setY(L.y + 1).add(g1.clone().setY(0)).add(shift);
  const cam = target.clone().addScaledVector(dir, D * Math.cos(58 * deg)).add(new V3(0, D * Math.sin(58 * deg), 0)), others = [...LEVELS, roof].filter(o => o !== L);
  L.Glass.visible = false; outside(L, true);
  await fly(cam, target, 1500, k => {
    L.group.position.lerpVectors(g0, g1, k);
    others.forEach(o => fade(o, 1 - .9 * k));
  });
  if (id !== move) return;
  $('.m3d-k').textContent = `Level ${L.n} · Illustrative`;
  $('.m3d-t').textContent = `Level ${L.n}`;
  $('.m3d-x').textContent = note(L);
  panel.classList.add('on'); controls.enabled = true;
}
async function closeFloor() {
  const L = opened; if (!L) return;
  const id = ++move; panel.classList.remove('on'); controls.enabled = false;
  const g0 = L.group.position.clone(), g1 = new V3(0, L.y, 0), others = [...LEVELS, roof].filter(o => o !== L);
  await fly(home.cam, home.target, 1300, k => {
    L.group.position.lerpVectors(g0, g1, k);
    others.forEach(o => fade(o, .1 + .9 * k));
  });
  if (id !== move) return;
  L.Glass.visible = true; outside(L, false); opened = null; mark(null); controls.enabled = true;
}

function loop(now) {
  raf = requestAnimationFrame(loop);
  const dt = last ? Math.min(.1, (now - last) / 1000) : 0; last = now;
  if (tween) tween(now);
  if (!RM) runTrain(dt);
  controls.update(); composer.render();
}

export async function open(goLabs) {
  onLabs = goLabs || onLabs;
  const first = !ready;
  await (ready ||= build().catch(e => { ready = null; throw e; }));   // load once; a failed load can be retried
  root.showModal(); resize();
  if (!raf) raf = requestAnimationFrame(loop);
  if (first) {   // arrive from above, like the film's aerial, then settle into the hero view and slowly turn
    camera.position.set(-30, 430, 70);
    fly(heroCam(), HERO.target, 2600);
  }
}
// the dialog closed, by its button or by Escape: put everything back and stop drawing
function closed() {
  ++move; if (tween) tween(Infinity);
  if (opened) {
    const L = opened;
    L.group.position.set(0, L.y, 0); L.Glass.visible = true; outside(L, false);
    [...LEVELS, roof].forEach(o => fade(o, 1));
    camera.position.copy(home.cam); controls.target.copy(home.target);
    opened = null; mark(null); panel.classList.remove('on'); controls.enabled = true;
  }
  setHover(null); tag.classList.remove('on');
  cancelAnimationFrame(raf); raf = 0; last = 0;
}
