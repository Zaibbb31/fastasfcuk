/* Scorpio Rush — arcade racer. Requires global THREE. */
(() => {
'use strict';
const T = THREE;

// ============================================================ utils
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
function mulberry(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const rand = mulberry(20261216);
const rr = (a, b) => a + rand() * (b - a);
function angDiff(a, b) { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; }
function fmtTime(t) { if (t == null || !isFinite(t)) return '--:--.---'; const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(3); }
const $ = (id) => document.getElementById(id);

// ============================================================ renderer / scene
const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
renderer.outputColorSpace = T.SRGBColorSpace;
$('app').appendChild(renderer.domElement);
const MAX_ANISO = renderer.capabilities.getMaxAnisotropy();

const scene = new T.Scene();
const FOG_COL = new T.Color(0xd6e4ef);
scene.fog = new T.Fog(FOG_COL, 320, 2700);
const camera = new T.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 4000);

// Morning sun: low in the east, warm-white
const SUN_DIR = new T.Vector3(0.62, 0.42, -0.66).normalize();

// sky dome
const skyMat = new T.ShaderMaterial({
  side: T.BackSide, depthWrite: false, fog: false,
  uniforms: { sunDir: { value: SUN_DIR } },
  vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }',
  fragmentShader: `uniform vec3 sunDir; varying vec3 vDir;
    void main(){
      vec3 d = normalize(vDir);
      float h = clamp(d.y, 0.0, 1.0);
      vec3 zenith = vec3(0.32, 0.56, 0.90);
      vec3 horizon = vec3(0.84, 0.90, 0.95);
      vec3 warm = vec3(1.0, 0.85, 0.66);
      float s = max(dot(d, sunDir), 0.0);
      vec3 col = mix(horizon, zenith, pow(h, 0.5));
      col = mix(col, warm, pow(s, 5.0) * 0.5 * (1.0 - h));
      col += vec3(1.0, 0.96, 0.85) * smoothstep(0.9993, 0.9997, s) * 1.5;
      col += vec3(1.0, 0.9, 0.7) * pow(s, 80.0) * 0.35;
      if (d.y < 0.0) col = horizon;
      gl_FragColor = vec4(pow(col, vec3(2.2)), 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
});
const sky = new T.Mesh(new T.SphereGeometry(3000, 32, 16), skyMat);
sky.renderOrder = -1;
scene.add(sky);

scene.add(new T.HemisphereLight(0xcfe2ff, 0x7d8f5a, 1.15));
const sun = new T.DirectionalLight(0xfff0d8, 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
const SC = sun.shadow.camera; SC.left = -70; SC.right = 70; SC.top = 70; SC.bottom = -70; SC.near = 10; SC.far = 500;
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);

// ============================================================ textures
function canvasTex(w, h, draw, repeat = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace; t.anisotropy = MAX_ANISO;
  if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping;
  return t;
}
function noise(ctx, w, h, base, amt, n) {
  ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) {
    const v = (Math.random() - 0.5) * amt;
    ctx.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`;
    ctx.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
}
const ROAD_TEX_LEN = 12; // metres of road per texture repeat
const roadTex = canvasTex(512, 512, (c, w, h) => {
  noise(c, w, h, '#45484d', 0.22, 26000);
  c.fillStyle = '#f3f3f0'; c.fillRect(10, 0, 9, h); c.fillRect(w - 19, 0, 9, h);           // edge lines
  c.fillStyle = '#f3f3f0'; c.fillRect(w / 3 - 3, 0, 6, h * 0.38); c.fillRect(2 * w / 3 - 3, 0, 6, h * 0.38); // lane dashes
});
const grassTex = canvasTex(256, 256, (c, w, h) => {
  noise(c, w, h, '#6f9a45', 0.25, 9000);
  for (let i = 0; i < 400; i++) { c.fillStyle = `rgba(${90 + Math.random() * 40},${130 + Math.random() * 40},50,0.35)`; c.fillRect(Math.random() * w, Math.random() * h, 2, 5); }
});
grassTex.repeat.set(500, 500);
const kerbTex = canvasTex(64, 128, (c, w, h) => { c.fillStyle = '#d4202a'; c.fillRect(0, 0, w, h); c.fillStyle = '#f5f5f5'; c.fillRect(0, 0, w, h / 2); });
function chevronTex(dir) {
  return canvasTex(256, 128, (c, w, h) => {
    c.fillStyle = '#d81f26'; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#fff'; c.lineWidth = 6; c.strokeRect(3, 3, w - 6, h - 6);
    c.fillStyle = '#fff';
    for (let k = 0; k < 3; k++) {
      const x0 = 46 + k * 62; c.beginPath();
      if (dir > 0) { c.moveTo(x0, 20); c.lineTo(x0 + 28, 20); c.lineTo(x0 + 62, 64); c.lineTo(x0 + 28, 108); c.lineTo(x0, 108); c.lineTo(x0 + 34, 64); }
      else { c.moveTo(x0 + 62, 20); c.lineTo(x0 + 34, 20); c.lineTo(x0, 64); c.lineTo(x0 + 34, 108); c.lineTo(x0 + 62, 108); c.lineTo(x0 + 28, 64); }
      c.closePath(); c.fill();
    }
  }, false);
}
const chevR = chevronTex(1), chevL = chevronTex(-1);
const checkerTex = canvasTex(256, 32, (c, w, h) => { for (let x = 0; x < 16; x++) for (let y = 0; y < 2; y++) { c.fillStyle = (x + y) % 2 ? '#111' : '#fafafa'; c.fillRect(x * 16, y * 16, 16, 16); } }, false);
function windowTex(glass) {
  return canvasTex(64, 64, (c, w, h) => {
    noise(c, w, h, '#f4efe6', 0.08, 300);
    c.fillStyle = glass; c.fillRect(12, 14, 40, 32);
    c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(12, 14, 40, 6);
    c.fillStyle = '#cfc6b8'; c.fillRect(8, 48, 48, 4);
  });
}
const winTexs = [windowTex('#2d4f73'), windowTex('#3b6b7a'), windowTex('#55606e'), windowTex('#6a8fb0')];
function textTex(lines, bg, fg, w = 1024, h = 256, font = 'italic 900 120px Segoe UI, sans-serif') {
  return canvasTex(w, h, (c) => {
    c.fillStyle = bg; c.fillRect(0, 0, w, h);
    c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = font;
    lines.forEach((l, i) => c.fillText(l, w / 2, h / (lines.length + 1) * (i + 1)));
  }, false);
}
function plateTex(txt) { return textTex([txt], '#fbfbf5', '#111', 256, 64, 'bold 38px Consolas, monospace'); }

// ============================================================ track
const W = 9; // road half-width (3 lanes)
const SCALE = 1.5;
const CTRL = [[0, -300], [0, 100], [20, 250], [120, 330], [260, 300], [300, 200], [250, 120], [300, 40], [420, 20], [500, -80], [480, -250], [380, -330], [220, -300], [150, -380], [40, -420], [-20, -380]];
const curve = new T.CatmullRomCurve3(CTRL.map(([x, z]) => new T.Vector3(x * SCALE, 0, z * SCALE)), true, 'centripetal');
const TRACK_LEN = curve.getLength();
const N = Math.round(TRACK_LEN / 1.25);
const DS = TRACK_LEN / N;
const PX = new Float32Array(N), PZ = new Float32Array(N), HD = new Float32Array(N), K = new Float32Array(N), HGT = new Float32Array(N);
{
  const sp = curve.getSpacedPoints(N);
  for (let i = 0; i < N; i++) { PX[i] = sp[i].x; PZ[i] = sp[i].z; }
  for (let i = 0; i < N; i++) {
    const a = (i + 1) % N, b = (i - 1 + N) % N;
    HD[i] = Math.atan2(PX[a] - PX[b], PZ[a] - PZ[b]);
  }
  const m = 10;
  const raw = new Float32Array(N);
  for (let i = 0; i < N; i++) raw[i] = angDiff(HD[(i + m) % N], HD[(i - m + N) % N]) / (2 * m * DS);
  for (let i = 0; i < N; i++) { let s = 0; for (let j = -6; j <= 6; j++) s += raw[(i + j + N) % N]; K[i] = s / 13; }
}
const wrapI = (i) => ((i % N) + N) % N;
const idxDist = (a, b) => { const d = Math.abs(a - b) % N; return Math.min(d, N - d); };
const rightX = (i) => -Math.cos(HD[i]);
const rightZ = (i) => Math.sin(HD[i]);
function nearestGlobal(x, z) { let best = 0, bd = Infinity; for (let i = 0; i < N; i++) { const d = (PX[i] - x) ** 2 + (PZ[i] - z) ** 2; if (d < bd) { bd = d; best = i; } } return best; }
function nearestLocal(x, z, hint, win) {
  let best = hint, bd = Infinity;
  for (let j = -win; j <= win; j++) { const i = wrapI(hint + j); const d = (PX[i] - x) ** 2 + (PZ[i] - z) ** 2; if (d < bd) { bd = d; best = i; } }
  return { i: best, d2: bd };
}
function clearOfTrack(x, z, margin) {
  const lim = (W + margin) ** 2;
  for (let i = 0; i < N; i += 3) if ((PX[i] - x) ** 2 + (PZ[i] - z) ** 2 < lim) return false;
  return true;
}

const START = nearestGlobal(0, -100);

// bridges (elevated sections over lakes)
const BRIDGES = [{ x: 735, z: -250, h: 7.5 }, { x: 142, z: -600, h: 7 }].map(b => ({ ...b, i: nearestGlobal(b.x, b.z) }));
const B_FLAT = 55, B_RAMP = 75;
for (const b of BRIDGES) {
  for (let i = 0; i < N; i++) {
    const d = idxDist(i, b.i) * DS;
    let h = 0;
    if (d < B_FLAT) h = b.h; else if (d < B_FLAT + B_RAMP) h = b.h * smooth(1 - (d - B_FLAT) / B_RAMP);
    HGT[i] = Math.max(HGT[i], h);
  }
}
const LAKES = BRIDGES.map(b => ({ x: PX[b.i], z: PZ[b.i], r: 40 }));
const inLake = (x, z, pad = 0) => LAKES.some(l => (x - l.x) ** 2 + (z - l.z) ** 2 < (l.r + pad) ** 2);

// ============================================================ static colliders (spatial hash)
const CELL = 24;
const colGrid = new Map();
function addCollider(c) {
  const r = c.type === 'circle' ? c.r : Math.hypot(c.hw, c.hd);
  for (let gx = Math.floor((c.x - r) / CELL); gx <= Math.floor((c.x + r) / CELL); gx++)
    for (let gz = Math.floor((c.z - r) / CELL); gz <= Math.floor((c.z + r) / CELL); gz++) {
      const k = gx + ',' + gz; if (!colGrid.has(k)) colGrid.set(k, []); colGrid.get(k).push(c);
    }
}
const occupied = []; // rough circles for placement overlap checks
const freeSpot = (x, z, r) => occupied.every(o => (o.x - x) ** 2 + (o.z - z) ** 2 > (o.r + r) ** 2);

// ============================================================ world building
const world = new T.Group(); scene.add(world);
const M = {
  concrete: new T.MeshStandardMaterial({ color: 0xc9c5bc, roughness: 0.9 }),
  rail: new T.MeshStandardMaterial({ color: 0xe8e6e0, roughness: 0.6, side: T.DoubleSide }),
  dark: new T.MeshStandardMaterial({ color: 0x2b2e33, roughness: 0.8 }),
  post: new T.MeshStandardMaterial({ color: 0x8a8f96, roughness: 0.5, metalness: 0.4 }),
};

// ground
const ground = new T.Mesh(new T.PlaneGeometry(8000, 8000), new T.MeshStandardMaterial({ map: grassTex, roughness: 1 }));
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; world.add(ground);

// road surface
{
  const reps = Math.round(TRACK_LEN / ROAD_TEX_LEN);
  const pos = [], uv = [], idx = [];
  for (let k = 0; k <= N; k++) {
    const i = k % N, rx = rightX(i), rz = rightZ(i), y = HGT[i] + 0.04;
    pos.push(PX[i] - rx * W, y, PZ[i] - rz * W, PX[i] + rx * W, y, PZ[i] + rz * W);
    const v = k / N * reps; uv.push(0, v, 1, v);
    if (k < N) { const a = k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const road = new T.Mesh(g, new T.MeshStandardMaterial({ map: roadTex, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  road.receiveShadow = true; world.add(road);
}

// generic "quad list" helper
function quadMesh(quads, mat, shadow = false) {
  const pos = [], uv = [];
  for (const q of quads) {
    const [a, b, c, d] = q.p; const [ua, ub, uc, ud] = q.uv;
    pos.push(...a, ...b, ...c, ...b, ...d, ...c); uv.push(...ua, ...ub, ...uc, ...ub, ...ud, ...uc);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  const m = new T.Mesh(g, mat); m.receiveShadow = true; m.castShadow = shadow; world.add(m); return m;
}

// kerbs on corners
{
  const quads = [];
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N;
    if (Math.abs(K[i]) < 1 / 95 || HGT[i] > 0.2) continue;
    for (const side of [-1, 1]) {
      const pt = (k, off) => [PX[k] + rightX(k) * off * side, HGT[k] + 0.06, PZ[k] + rightZ(k) * off * side];
      const v0 = (i * DS) / 2, v1 = v0 + DS / 2;
      quads.push({ p: [pt(i, W - 0.4), pt(i, W + 1.4), pt(j, W - 0.4), pt(j, W + 1.4)], uv: [[0, v0], [1, v0], [0, v1], [1, v1]] });
    }
  }
  const km = new T.MeshStandardMaterial({ map: kerbTex, roughness: 0.7, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  quadMesh(quads, km);
}

// bridge decks: side walls, railings, pillars
{
  const walls = [], rails = [];
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N;
    if (HGT[i] < 0.05 && HGT[j] < 0.05) continue;
    for (const side of [-1, 1]) {
      const at = (k, off, y) => [PX[k] + rightX(k) * off * side, y, PZ[k] + rightZ(k) * off * side];
      const bot = (k) => HGT[k] > 4.2 ? HGT[k] - 1.4 : 0;
      walls.push({ p: [at(i, W + 0.5, HGT[i] + 0.05), at(j, W + 0.5, HGT[j] + 0.05), at(i, W + 0.5, bot(i)), at(j, W + 0.5, bot(j))], uv: [[0, 0], [1, 0], [0, 1], [1, 1]] });
      if (HGT[i] > 0.25) rails.push({ p: [at(i, W + 0.4, HGT[i] + 1.0), at(j, W + 0.4, HGT[j] + 1.0), at(i, W + 0.4, HGT[i]), at(j, W + 0.4, HGT[j])], uv: [[0, 0], [1, 0], [0, 1], [1, 1]] });
    }
  }
  const wallMat = M.concrete.clone(); wallMat.side = T.DoubleSide;
  quadMesh(walls, wallMat, true);
  quadMesh(rails, M.rail, true);
  // deck underside
  const under = [];
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N; if (HGT[i] < 4.2 || HGT[j] < 4.2) continue;
    const at = (k, off) => [PX[k] + rightX(k) * off, HGT[k] - 1.4, PZ[k] + rightZ(k) * off];
    under.push({ p: [at(i, -W - 0.5), at(j, -W - 0.5), at(i, W + 0.5), at(j, W + 0.5)], uv: [[0, 0], [1, 0], [0, 1], [1, 1]] });
  }
  quadMesh(under, wallMat);
  const pillarGeo = new T.BoxGeometry(1.8, 1, 1.8);
  for (let i = 0; i < N; i += 14) {
    if (HGT[i] < 4.2) continue;
    for (const off of [-W * 0.55, W * 0.55]) {
      const h = HGT[i] - 1.4, x = PX[i] + rightX(i) * off, z = PZ[i] + rightZ(i) * off;
      const p = new T.Mesh(pillarGeo, M.concrete); p.scale.y = h + 1; p.position.set(x, h / 2 - 0.5, z); p.rotation.y = HD[i];
      p.castShadow = true; world.add(p); addCollider({ type: 'circle', x, z, r: 1.2 });
    }
  }
  // lakes
  const waterMat = new T.MeshStandardMaterial({ color: 0x3f86b8, roughness: 0.15, metalness: 0.2 });
  const sandMat = new T.MeshStandardMaterial({ color: 0xcdb98a, roughness: 1 });
  for (const l of LAKES) {
    const sand = new T.Mesh(new T.CircleGeometry(l.r + 7, 48), sandMat); sand.rotation.x = -Math.PI / 2; sand.position.set(l.x, 0.02, l.z); sand.receiveShadow = true; world.add(sand);
    const water = new T.Mesh(new T.CircleGeometry(l.r, 48), waterMat); water.rotation.x = -Math.PI / 2; water.position.set(l.x, 0.06, l.z); water.receiveShadow = true; world.add(water);
    occupied.push({ x: l.x, z: l.z, r: l.r + 8 });
  }
}

// start / finish line, gantry, grandstands
{
  const i = START, rx = rightX(i), rz = rightZ(i);
  const line = new T.Mesh(new T.PlaneGeometry(2 * W, 2.4), new T.MeshStandardMaterial({ map: checkerTex, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }));
  line.rotation.x = -Math.PI / 2; line.rotation.z = HD[i]; line.position.set(PX[i], 0.07, PZ[i]); line.receiveShadow = true; world.add(line);
  const g = new T.Group();
  const pillarMat = new T.MeshStandardMaterial({ color: 0x23395d, roughness: 0.5 });
  for (const s of [-1, 1]) {
    const p = new T.Mesh(new T.BoxGeometry(1.4, 9, 1.4), pillarMat); p.position.set(s * (W + 2), 4.5, 0); p.castShadow = true; g.add(p);
    addCollider({ type: 'circle', x: PX[i] - rx * s * (W + 2), z: PZ[i] - rz * s * (W + 2), r: 1.1 });
  }
  const beam = new T.Mesh(new T.BoxGeometry(2 * W + 5.5, 2.4, 1.2), pillarMat); beam.position.y = 9; beam.castShadow = true; g.add(beam);
  const ban = new T.MeshBasicMaterial({ map: textTex(['START · FINISH'], '#ff6a00', '#fff') });
  for (const s of [-1, 1]) { const b = new T.Mesh(new T.PlaneGeometry(2 * W + 4, 2.0), ban); b.position.set(0, 9, s * 0.62); if (s < 0) b.rotation.y = Math.PI; g.add(b); }
  g.position.set(PX[i], 0, PZ[i]); g.rotation.y = HD[i]; world.add(g);

  // grandstands along the left of the start straight
  const seatCols = [0xd32f2f, 0x1e63b5, 0xf2b705];
  for (let n = 0; n < 3; n++) {
    const k = wrapI(START - 70 + n * 50), lat = W + 14;
    const x = PX[k] - rightX(k) * lat, z = PZ[k] - rightZ(k) * lat;
    const gs = new T.Group();
    for (let r = 0; r < 6; r++) {
      const step = new T.Mesh(new T.BoxGeometry(40, 1.2 + r * 1.2, 2.2), new T.MeshStandardMaterial({ color: r % 2 ? seatCols[n] : 0xe8e3d8, roughness: 0.8 }));
      step.position.set(0, (1.2 + r * 1.2) / 2, r * 2.2 - 5.5); step.castShadow = step.receiveShadow = true; gs.add(step);
    }
    const roof = new T.Mesh(new T.BoxGeometry(42, 0.5, 16), new T.MeshStandardMaterial({ color: 0xf1f1f1 })); roof.position.set(0, 13, 0); roof.castShadow = true; gs.add(roof);
    for (const px of [-19, 19]) { const p = new T.Mesh(new T.BoxGeometry(0.6, 13, 0.6), M.post); p.position.set(px, 6.5, 6.5); gs.add(p); }
    gs.position.set(x, 0, z); gs.rotation.y = HD[k] + Math.PI / 2; world.add(gs);
    addCollider({ type: 'box', x, z, hw: 21, hd: 8, a: HD[k] + Math.PI / 2 });
    occupied.push({ x, z, r: 24 });
  }
  occupied.push({ x: PX[i], z: PZ[i], r: W + 6 });
}

// chevron boards on sharp corners (outside of the turn)
{
  const boardGeo = new T.PlaneGeometry(3.2, 1.5);
  const postGeo = new T.CylinderGeometry(0.08, 0.08, 2.4, 6);
  const matR = new T.MeshStandardMaterial({ map: chevR, roughness: 0.6, emissive: 0xffffff, emissiveMap: chevR, emissiveIntensity: 0.25 });
  const matL = new T.MeshStandardMaterial({ map: chevL, roughness: 0.6, emissive: 0xffffff, emissiveMap: chevL, emissiveIntensity: 0.25 });
  const backMat = new T.MeshStandardMaterial({ color: 0x555a60 });
  for (let i = 0; i < N; i += 8) {
    if (Math.abs(K[i]) < 1 / 70 || HGT[i] > 0.2) continue;
    const right = K[i] < 0;                         // heading decreasing => right-hander
    const lat = (right ? -1 : 1) * (W + 3.2);       // outside of the turn (lat is measured along the car's right)
    const x = PX[i] + rightX(i) * lat, z = PZ[i] + rightZ(i) * lat;
    if (!clearOfTrack(x, z, 1.5)) continue;
    const g = new T.Group();
    const b = new T.Mesh(boardGeo, right ? matR : matL); b.position.y = 1.9; b.castShadow = true; g.add(b);
    const back = new T.Mesh(boardGeo, backMat); back.position.set(0, 1.9, -0.02); back.rotation.y = Math.PI; g.add(back);
    for (const px of [-1.2, 1.2]) { const p = new T.Mesh(postGeo, M.post); p.position.set(px, 1.2, -0.05); g.add(p); }
    g.position.set(x, 0, z); g.rotation.y = HD[i] + Math.PI; world.add(g);
    occupied.push({ x, z, r: 3 });
  }
}

// city buildings & trees
const isCity = (i) => {
  if (BRIDGES.some(b => idxDist(i, b.i) * DS < 190)) return false;
  if (idxDist(i, START) * DS < 140) return false;
  return Math.sin(i / N * Math.PI * 2 * 4 + 0.6) > 0.15;
};
{
  const wallCols = [0xf3e7d3, 0xf6d5b8, 0xdfe5ea, 0xf0f0f0, 0xe8d9f0, 0xcfe3d6, 0xf7e1a8];
  const roofMat = new T.MeshStandardMaterial({ color: 0xb7b0a5, roughness: 0.95 });
  const tankMat = new T.MeshStandardMaterial({ color: 0x222222, roughness: 0.7 });
  const tankGeo = new T.CylinderGeometry(0.9, 0.9, 1.8, 10);
  const step = Math.round(20 / DS);
  for (let i = 0; i < N; i += step) {
    if (!isCity(i)) continue;
    for (const side of [-1, 1]) {
      if (rand() < 0.15) continue;
      const w = rr(10, 22), d = rr(10, 18), h = rand() < 0.25 ? rr(35, 75) : rr(10, 30);
      const lat = side * (W + 9 + d / 2 + rr(0, 8));
      const x = PX[i] + rightX(i) * lat, z = PZ[i] + rightZ(i) * lat;
      const r = Math.max(w, d) * 0.6;
      if (!clearOfTrack(x, z, r + 6) || !freeSpot(x, z, r) || inLake(x, z, r + 6)) continue;
      const geo = new T.BoxGeometry(w, h, d);
      const uv = geo.attributes.uv;
      for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) {
        const k = f * 4 + v, sx = f < 2 ? d : w;
        uv.setXY(k, uv.getX(k) * Math.round(sx / 4), uv.getY(k) * Math.round(h / 3.5));
      }
      const wall = new T.MeshStandardMaterial({ map: winTexs[Math.floor(rand() * winTexs.length)], color: wallCols[Math.floor(rand() * wallCols.length)], roughness: 0.85 });
      const b = new T.Mesh(geo, [wall, wall, roofMat, roofMat, wall, wall]);
      b.position.set(x, h / 2, z); b.rotation.y = HD[i]; b.castShadow = b.receiveShadow = true; world.add(b);
      if (rand() < 0.6) { const t = new T.Mesh(tankGeo, tankMat); t.position.set(x + rr(-w / 4, w / 4), h + 0.9, z + rr(-d / 4, d / 4)); t.castShadow = true; world.add(t); }
      addCollider({ type: 'box', x, z, hw: w / 2, hd: d / 2, a: HD[i] });
      occupied.push({ x, z, r });
    }
  }

  // trees (instanced)
  const trees = [];
  const tryTree = (x, z, margin) => {
    if (!clearOfTrack(x, z, margin) || inLake(x, z, 9) || !freeSpot(x, z, 2.5)) return;
    trees.push({ x, z, s: rr(0.8, 1.5) }); occupied.push({ x, z, r: 2 });
    if (Math.hypot(x - PX[START], z - PZ[START]) < 2000) addCollider({ type: 'circle', x, z, r: 0.7 });
  };
  for (let i = 0; i < N; i += 5) {
    if (isCity(i)) continue;
    for (const side of [-1, 1]) {
      if (rand() < 0.55) continue;
      const lat = side * (W + rr(7, 45));
      tryTree(PX[i] + rightX(i) * lat, PZ[i] + rightZ(i) * lat, 5);
    }
  }
  for (let n = 0; n < 1800; n++) tryTree(rr(-900, 1700), rr(-1500, 1300), 12);
  const trunkGeo = new T.CylinderGeometry(0.25, 0.4, 3.2, 6); trunkGeo.translate(0, 1.6, 0);
  const crownGeo = new T.IcosahedronGeometry(2.8, 1); crownGeo.translate(0, 5.2, 0);
  const trunks = new T.InstancedMesh(trunkGeo, new T.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 1 }), trees.length);
  const crowns = new T.InstancedMesh(crownGeo, new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true }), trees.length);
  const mtx = new T.Matrix4(), q = new T.Quaternion(), col = new T.Color();
  const greens = [0x4f7f2e, 0x5f8f35, 0x3f6f2a, 0x6c9a3a, 0x4a7a3a];
  trees.forEach((t, k) => {
    q.setFromAxisAngle(new T.Vector3(0, 1, 0), rand() * 6.28);
    mtx.compose(new T.Vector3(t.x, 0, t.z), q, new T.Vector3(t.s, t.s * rr(0.9, 1.25), t.s));
    trunks.setMatrixAt(k, mtx); crowns.setMatrixAt(k, mtx);
    crowns.setColorAt(k, col.setHex(greens[Math.floor(rand() * greens.length)]));
  });
  trunks.castShadow = crowns.castShadow = true; crowns.receiveShadow = true;
  world.add(trunks, crowns);

  // distant hills
  const hillMat = new T.MeshStandardMaterial({ color: 0x7f9a86, roughness: 1, flatShading: true });
  for (let n = 0; n < 34; n++) {
    const a = n / 34 * Math.PI * 2 + rr(-0.05, 0.05), R = rr(1900, 2300);
    const hgt = rr(120, 330), rad = rr(220, 420);
    const hill = new T.Mesh(new T.ConeGeometry(rad, hgt, 7), hillMat);
    hill.position.set(400 + Math.cos(a) * R, hgt / 2 - 5, -100 + Math.sin(a) * R); hill.rotation.y = rand() * 6; world.add(hill);
  }

  // fun roadside billboards
  const boards = [['HORN OK PLEASE'], ['CHAI STOP · 2 KM'], ['SCORPIO RUSH'], ['DRIVE SAFE · ARRIVE SAFE']];
  let placed = 0;
  for (let i = START + 200; placed < boards.length && i < START + N; i += 160) {
    const k = wrapI(i); if (Math.abs(K[k]) > 1 / 120 || HGT[k] > 0.1) continue;
    const lat = (placed % 2 ? 1 : -1) * (W + 10);
    const x = PX[k] + rightX(k) * lat, z = PZ[k] + rightZ(k) * lat;
    if (!clearOfTrack(x, z, 8) || !freeSpot(x, z, 7)) continue;
    const g = new T.Group();
    const panel = new T.Mesh(new T.BoxGeometry(12, 4, 0.3), [M.dark, M.dark, M.dark, M.dark, new T.MeshBasicMaterial({ map: textTex(boards[placed], ['#ffd400', '#0f6e3a', '#ff6a00', '#1e4fa3'][placed], placed === 0 ? '#c2181f' : '#fff', 1024, 340, 'italic 900 110px Segoe UI, sans-serif') }), M.dark]);
    panel.position.y = 6; panel.castShadow = true; g.add(panel);
    for (const px of [-4, 4]) { const p = new T.Mesh(new T.CylinderGeometry(0.2, 0.2, 6, 6), M.post); p.position.set(px, 3, 0); g.add(p); addCollider({ type: 'circle', x: x + Math.cos(HD[k]) * px, z: z - Math.sin(HD[k]) * px, r: 0.4 }); }
    g.position.set(x, 0, z); g.rotation.y = HD[k] + Math.PI; world.add(g);
    occupied.push({ x, z, r: 7 }); placed++;
  }

  // clouds
  const cloudTex = canvasTex(128, 128, (c) => { const g = c.createRadialGradient(64, 64, 4, 64, 64, 62); g.addColorStop(0, 'rgba(255,255,255,0.95)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); }, false);
  const cloudMat = new T.SpriteMaterial({ map: cloudTex, fog: false, depthWrite: false, transparent: true, opacity: 0.85 });
  for (let n = 0; n < 40; n++) {
    const cx = rr(-1500, 2200), cz = rr(-2000, 1600), cy = rr(260, 420);
    for (let p = 0; p < 4; p++) { const s = new T.Sprite(cloudMat); s.position.set(cx + rr(-60, 60), cy + rr(-10, 15), cz + rr(-40, 40)); const sc = rr(90, 170); s.scale.set(sc * 1.6, sc * 0.7, 1); world.add(s); }
  }
}

// ============================================================ car model (boxy Indian SUV, Scorpio-N style)
const COLORS = [
  { name: 'Everest White', hex: 0xf2f2ef },
  { name: 'Napoli Black', hex: 0x15171a },
  { name: 'Red Rage', hex: 0xa3151c },
  { name: 'Deep Forest', hex: 0x2f4a35 },
  { name: 'Dazzling Silver', hex: 0xa9adb2 },
  { name: 'Royal Gold', hex: 0xa88b5a },
  { name: 'Grand Canyon', hex: 0x6b4a36 },
];
const carShared = {
  glass: new T.MeshStandardMaterial({ color: 0x0f1820, roughness: 0.1, metalness: 0.6 }),
  black: new T.MeshStandardMaterial({ color: 0x1a1b1e, roughness: 0.8 }),
  chrome: new T.MeshStandardMaterial({ color: 0xe0e3e8, roughness: 0.15, metalness: 1.0 }),
  tyre: new T.MeshStandardMaterial({ color: 0x18181a, roughness: 0.95 }),
  rim: new T.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.3, metalness: 0.8 }),
  rimDark: new T.MeshStandardMaterial({ color: 0x2c2f34, roughness: 0.4, metalness: 0.6 }),
  head: new T.MeshStandardMaterial({ color: 0xffffff, emissive: 0xdfefff, emissiveIntensity: 0.9 }),
  amber: new T.MeshStandardMaterial({ color: 0xffa31a, emissive: 0xff8800, emissiveIntensity: 0.4 }),
};
const SIDE_PROFILE = [[2.30, 0.78], [2.34, 1.05], [2.26, 1.30], [0.95, 1.38], [0.35, 1.86], [-2.05, 1.88], [-2.27, 1.45], [-2.33, 1.28], [-2.32, 0.78]];
const GLASS_PROFILE = [[0.99, 1.41], [0.42, 1.82], [-2.11, 1.83], [-2.29, 1.49], [-2.28, 1.41]];
function extrudeProfile(pts, width) {
  const s = new T.Shape(); s.moveTo(pts[0][0], pts[0][1]); for (let k = 1; k < pts.length; k++) s.lineTo(pts[k][0], pts[k][1]); s.closePath();
  const g = new T.ExtrudeGeometry(s, { depth: width, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 2 });
  g.rotateY(-Math.PI / 2); g.translate(width / 2, 0, 0); g.computeVertexNormals(); return g;
}
const bodyGeo = extrudeProfile(SIDE_PROFILE, 1.86);
const glassGeo = extrudeProfile(GLASS_PROFILE, 1.9);
const wheelGeo = new T.CylinderGeometry(0.43, 0.43, 0.32, 22); wheelGeo.rotateZ(Math.PI / 2);
const rimGeo = new T.CylinderGeometry(0.29, 0.29, 0.34, 18); rimGeo.rotateZ(Math.PI / 2);
const spokeGeo = new T.BoxGeometry(0.1, 0.5, 0.07);

function makeCar(colorHex, plate, opts = {}) {
  const car = new T.Group();
  const body = new T.Group(); car.add(body);
  const paint = new T.MeshStandardMaterial({ color: colorHex, roughness: 0.32, metalness: 0.55 });
  const add = (geo, mat, x, y, z, parent = body) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
  add(bodyGeo, paint, 0, 0, 0);
  add(glassGeo, carShared.glass, 0, 0, 0);
  // black lower cladding + wheel arches
  add(new T.BoxGeometry(1.92, 0.26, 1.7), carShared.black, 0, 0.67, 0);                 // sills between the wheels
  add(new T.BoxGeometry(1.5, 0.3, 4.2), carShared.black, 0, 0.64, 0);                   // underbody
  for (const z of [1.45, -1.45]) add(new T.BoxGeometry(2.0, 0.16, 1.15), carShared.black, 0, 0.88, z); // arch flares
  // roof rails
  for (const x of [-0.72, 0.72]) add(new T.BoxGeometry(0.06, 0.07, 2.3), carShared.black, x, 1.95, -0.85);
  // front: big grille with vertical chrome slats
  add(new T.BoxGeometry(1.15, 0.42, 0.06), carShared.black, 0, 1.0, 2.36);
  for (let k = 0; k < 7; k++) add(new T.BoxGeometry(0.04, 0.38, 0.04), carShared.chrome, -0.48 + k * 0.16, 1.0, 2.40);
  add(new T.BoxGeometry(1.2, 0.05, 0.05), carShared.chrome, 0, 1.23, 2.38);
  for (const s of [-1, 1]) {
    add(new T.BoxGeometry(0.34, 0.12, 0.06), carShared.head, s * 0.76, 1.13, 2.34);      // headlamp
    add(new T.BoxGeometry(0.05, 0.36, 0.05), carShared.head, s * 0.62, 0.96, 2.38);      // DRL "C" strip
    add(new T.BoxGeometry(0.16, 0.08, 0.05), carShared.head, s * 0.74, 0.66, 2.36);      // fog lamp
    add(new T.BoxGeometry(0.06, 0.08, 0.2), carShared.amber, s * 0.95, 1.15, 2.15);       // indicator
    add(new T.BoxGeometry(0.12, 0.12, 0.22), carShared.black, s * 1.0, 1.45, 0.82);       // mirrors
  }
  add(new T.BoxGeometry(1.98, 0.36, 0.42), carShared.black, 0, 0.62, 2.16);               // bumper
  add(new T.BoxGeometry(1.0, 0.06, 0.06), carShared.chrome, 0, 0.49, 2.38);                // skid plate
  // rear
  const tailMat = new T.MeshStandardMaterial({ color: 0x8a0d0d, emissive: 0xff1010, emissiveIntensity: 0.35, roughness: 0.3 });
  for (const s of [-1, 1]) add(new T.BoxGeometry(0.13, 0.5, 0.07), tailMat, s * 0.86, 1.5, -2.33);
  add(new T.BoxGeometry(1.98, 0.36, 0.42), carShared.black, 0, 0.62, -2.16);
  add(new T.BoxGeometry(1.4, 0.05, 0.05), carShared.chrome, 0, 1.24, -2.39);
  const plateMat = new T.MeshBasicMaterial({ map: plateTex(plate) });
  const pf = add(new T.PlaneGeometry(0.52, 0.13), plateMat, 0, 0.66, 2.39); pf.castShadow = false;
  const pr = add(new T.PlaneGeometry(0.52, 0.13), plateMat, 0, 0.95, -2.385); pr.rotation.y = Math.PI; pr.castShadow = false;
  if (opts.number != null) {
    const nm = new T.MeshBasicMaterial({ map: textTex([String(opts.number)], '#ffffff', '#111', 128, 128, '900 96px Segoe UI, sans-serif') });
    const n = add(new T.PlaneGeometry(0.8, 0.8), nm, 0, 1.92, -0.8); n.rotation.x = -Math.PI / 2; n.castShadow = false;
  }
  // wheels
  const wheels = [];
  for (const [x, z, front] of [[-0.86, 1.45, true], [0.86, 1.45, true], [-0.86, -1.45, false], [0.86, -1.45, false]]) {
    const pivot = new T.Group(); pivot.position.set(x, 0.43, z); car.add(pivot);
    const spin = new T.Group(); pivot.add(spin);
    const t = new T.Mesh(wheelGeo, carShared.tyre); t.castShadow = true; spin.add(t);
    spin.add(new T.Mesh(rimGeo, carShared.rimDark));
    for (let k = 0; k < 3; k++) { const sp = new T.Mesh(spokeGeo, carShared.rim); sp.position.x = Math.sign(x) * 0.13; sp.rotation.x = k * Math.PI / 3; spin.add(sp); }
    wheels.push({ pivot, spin, front });
  }
  car.userData = { body, wheels, tailMat };
  return car;
}

// ============================================================ effects: skid marks + smoke
const SKID_MAX = 1400;
const skidGeo = new T.BufferGeometry();
const skidPos = new Float32Array(SKID_MAX * 6 * 3);
skidGeo.setAttribute('position', new T.BufferAttribute(skidPos, 3));
const skidMesh = new T.Mesh(skidGeo, new T.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 }));
skidMesh.frustumCulled = false; world.add(skidMesh);
let skidHead = 0;
function addSkid(ax, ay, az, bx, by, bz, dx, dz) {
  const k = (skidHead % SKID_MAX) * 18, w = 0.16;
  const p = [ax - dx * w, ay, az - dz * w, ax + dx * w, ay, az + dz * w, bx - dx * w, by, bz - dz * w,
             ax + dx * w, ay, az + dz * w, bx + dx * w, by, bz + dz * w, bx - dx * w, by, bz - dz * w];
  skidPos.set(p, k); skidHead++;
  skidGeo.attributes.position.needsUpdate = true; skidGeo.setDrawRange(0, Math.min(skidHead, SKID_MAX) * 6);
}
const smokeTex = canvasTex(64, 64, (c) => { const g = c.createRadialGradient(32, 32, 2, 32, 32, 30); g.addColorStop(0, 'rgba(235,235,235,0.9)'); g.addColorStop(1, 'rgba(235,235,235,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }, false);
const smokes = [];
for (let n = 0; n < 80; n++) { const s = new T.Sprite(new T.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, opacity: 0 })); s.visible = false; world.add(s); smokes.push({ s, life: 0 }); }
let smokeHead = 0;
function puff(x, y, z, vx, vz) { const p = smokes[smokeHead++ % smokes.length]; p.life = 1; p.s.visible = true; p.s.position.set(x, y, z); p.vx = vx; p.vz = vz; }
function updateSmoke(dt) {
  for (const p of smokes) {
    if (p.life <= 0) continue;
    p.life -= dt * 1.1;
    if (p.life <= 0) { p.s.visible = false; continue; }
    p.s.position.x += p.vx * dt; p.s.position.z += p.vz * dt; p.s.position.y += dt * 1.2;
    const sc = 1.2 + (1 - p.life) * 4; p.s.scale.set(sc, sc, 1); p.s.material.opacity = p.life * 0.5;
  }
}

// ============================================================ audio (engine + tyres, no music)
const audio = { ctx: null, on: true };
function initAudio() {
  if (audio.ctx) return;
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const master = ctx.createGain(); master.gain.value = 0.35; master.connect(ctx.destination);
    const eng = ctx.createGain(); eng.gain.value = 0; const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
    const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; const o2 = ctx.createOscillator(); o2.type = 'square';
    const g2 = ctx.createGain(); g2.gain.value = 0.35;
    o1.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(eng); eng.connect(master); o1.start(); o2.start();
    const len = ctx.sampleRate; const buf = ctx.createBuffer(1, len, ctx.sampleRate); const d = buf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const ns = ctx.createBufferSource(); ns.buffer = buf; ns.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 3;
    const sk = ctx.createGain(); sk.gain.value = 0; ns.connect(bp); bp.connect(sk); sk.connect(master); ns.start();
    Object.assign(audio, { ctx, master, eng, lp, o1, o2, sk });
  } catch (e) { audio.ctx = null; }
}
function updateAudio(rpm, throttle, skid) {
  if (!audio.ctx) return;
  const t = audio.ctx.currentTime;
  const f = 28 + rpm / 7000 * 150;
  audio.o1.frequency.setTargetAtTime(f, t, 0.04); audio.o2.frequency.setTargetAtTime(f * 0.5, t, 0.04);
  audio.lp.frequency.setTargetAtTime(500 + throttle * 1400 + rpm / 7000 * 800, t, 0.05);
  const on = audio.on && game.state === 'play' ? 1 : 0;
  audio.eng.gain.setTargetAtTime(on * (0.18 + throttle * 0.22), t, 0.08);
  audio.sk.gain.setTargetAtTime(on * clamp(skid, 0, 1) * 0.28, t, 0.06);
}

// ============================================================ input
const keys = {};
addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys[e.code] = true;
  if (e.code === 'Escape' || e.code === 'KeyP') togglePause();
  if (game.state === 'play') {
    if (e.code === 'KeyR') resetToTrack(game.player);
    if (e.code === 'KeyC') camMode = (camMode + 1) % 3;
    if (e.code === 'KeyM') audio.on = !audio.on;
  }
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

// ============================================================ physics
const LAT_LIMIT_ROAD = 24, LAT_LIMIT_OFF = 13;
const GEARS = [0, 13, 23, 32, 40, 48, 999];
function newCar(opts) {
  return Object.assign({ x: 0, z: 0, y: 0, h: 0, vx: 0, vz: 0, vf: 0, vl: 0, yawRate: 0, steer: 0, idx: START, lat: 0, deck: false,
    surface: 'road', total: 0, lapStart: 0, lastLapMax: 0, best: null, finished: false, finishTime: null, stuck: 0, rpm: 900, gear: 1,
    maxV: 56, accel: 11, input: { throttle: 0, brake: 0, steer: 0, handbrake: false }, skidPrev: null, wheelRot: 0, pitch: 0, roll: 0 }, opts);
}

function stepCar(c, dt) {
  const inp = c.input;
  const fx = Math.sin(c.h), fz = Math.cos(c.h), rx = -fz, rz = fx;
  let vf = c.vx * fx + c.vz * fz, vl = c.vx * rx + c.vz * rz;
  const road = c.surface === 'road';
  const maxV = c.maxV * (road ? 1 : c.surface === 'water' ? 0.3 : 0.6);

  if (inp.throttle > 0) {
    if (vf < -0.5) vf += 28 * dt * inp.throttle;
    else {
      const r = clamp(vf / maxV, 0, 1);
      // small dip at every gear change so the needle "feels" the shifts
      const gi = GEARS.findIndex(g => g > vf) - 1;
      const into = gi > 0 ? (vf - GEARS[gi]) / 2.0 : 9;
      const shift = into < 1 ? 0.55 + 0.45 * into : 1;
      vf += c.accel * Math.pow(1 - r, 0.85) * shift * inp.throttle * dt;
    }
  }
  if (inp.brake > 0) {
    if (vf > 0.5) vf -= 30 * inp.brake * dt;
    else if (inp.throttle === 0) vf = Math.max(vf - 9 * inp.brake * dt, -14);
  }
  // drag + rolling resistance
  const roll = road ? 0.25 : 1.8;
  let drag = 0.0006 * vf * Math.abs(vf) + (road ? 0 : vf * 0.45);
  vf -= drag * dt;
  if (Math.abs(vf) > roll * dt) vf -= Math.sign(vf) * roll * dt; else if (inp.throttle === 0 && inp.brake === 0) vf = 0;
  if (vf > maxV) vf = lerp(vf, maxV, 1 - Math.exp(-1.5 * dt));
  if (inp.handbrake) vf -= Math.sign(vf) * Math.min(Math.abs(vf), 4.5 * dt);

  // steering
  const sp = Math.abs(vf);
  const steerAng = inp.steer * lerp(0.6, 0.15, clamp(sp / 45, 0, 1));
  let yaw = -(vf / 2.7) * Math.tan(steerAng);
  const latLimit = road ? LAT_LIMIT_ROAD : LAT_LIMIT_OFF;
  if (!inp.handbrake) { const cap = latLimit * 1.12 / Math.max(sp, 1); yaw = clamp(yaw, -cap, cap); }
  else yaw *= 1.45;
  c.yawRate = lerp(c.yawRate, yaw, 1 - Math.exp(-8 * dt));

  // lateral grip (saturating => slides when you ask for too much)
  const grip = inp.handbrake ? 1.1 : 10;
  const lim = (inp.handbrake ? 6 : latLimit) * dt;
  const dv = clamp(vl * (1 - Math.exp(-grip * dt)), -lim, lim);
  vl -= dv;
  if (vf > 5) vf += Math.abs(dv) * 0.32;   // keep momentum while drifting

  c.vx = fx * vf + rx * vl; c.vz = fz * vf + rz * vl;
  c.vf = vf; c.vl = vl;
  c.h += c.yawRate * dt;
  c.x += c.vx * dt; c.z += c.vz * dt;
}

// keep the car on the ground / deck, handle bridge walls and static colliders
function trackContact(c, full) {
  let r = nearestLocal(c.x, c.z, c.idx, 50);
  if (full || r.d2 > 45 * 45) { const g = nearestGlobal(c.x, c.z); r = { i: g, d2: (PX[g] - c.x) ** 2 + (PZ[g] - c.z) ** 2 }; }
  const i = r.i; c.idx = i;
  const rx = rightX(i), rz = rightZ(i);
  let lat = (c.x - PX[i]) * rx + (c.z - PZ[i]) * rz;
  const h = HGT[i];
  // push to a lateral position; n = direction (along right vector) pointing away from the wall
  const push = (target, n) => {
    const d = target - lat; c.x += rx * d; c.z += rz * d; lat = target;
    const vn = (c.vx * rx + c.vz * rz) * n;
    if (vn < 0) { c.vx -= rx * n * vn * 1.3; c.vz -= rz * n * vn * 1.3; c.vx *= 0.985; c.vz *= 0.985; c.hit = Math.max(c.hit || 0, -vn); }
  };
  if (h > 0.25) {
    if (c.deck) { if (Math.abs(lat) > W - 0.9) push(Math.sign(lat) * (W - 0.9), -Math.sign(lat)); }
    else if (h < 4.6 && Math.abs(lat) < W + 1.6) { const s = Math.sign(lat || 1); push(s * (W + 1.6), s); }
  } else c.deck = Math.abs(lat) < W + 0.6;
  c.lat = lat;
  const targetY = c.deck ? h : 0;
  c.y = lerp(c.y, targetY, 0.5);
  c.surface = Math.abs(lat) < W + 1.5 && (c.deck || h < 0.25) ? 'road' : inLake(c.x, c.z) ? 'water' : 'grass';
  // slope pitch
  const i2 = wrapI(i + 3);
  const slope = (c.deck ? (HGT[i2] - HGT[i]) / (3 * DS) : 0) * Math.cos(c.h - HD[i]);
  c.pitch = lerp(c.pitch, -Math.atan(slope), 0.2);

  // static colliders
  const R = 1.35;
  const cell = colGrid.get(Math.floor(c.x / CELL) + ',' + Math.floor(c.z / CELL));
  if (cell) for (const o of cell) {
    let nx, nz, pen;
    if (o.type === 'circle') {
      const dx = c.x - o.x, dz = c.z - o.z, d = Math.hypot(dx, dz);
      if (d >= o.r + R || d === 0) continue; nx = dx / d; nz = dz / d; pen = o.r + R - d;
    } else {
      const ca = Math.cos(o.a), sa = Math.sin(o.a), dx = c.x - o.x, dz = c.z - o.z;
      const lx = dx * ca - dz * sa, lz = dx * sa + dz * ca;
      const qx = clamp(lx, -o.hw, o.hw), qz = clamp(lz, -o.hd, o.hd);
      let ex = lx - qx, ez = lz - qz, d = Math.hypot(ex, ez);
      if (d >= R) continue;
      if (d === 0) { // centre inside box: push out along the shallow axis
        const px = o.hw - Math.abs(lx), pz = o.hd - Math.abs(lz);
        if (px < pz) { ex = Math.sign(lx); ez = 0; pen = px + R; } else { ex = 0; ez = Math.sign(lz); pen = pz + R; }
        d = 1;
      } else pen = R - d;
      ex /= d; ez /= d;
      nx = ex * ca + ez * sa; nz = -ex * sa + ez * ca;
    }
    c.x += nx * pen; c.z += nz * pen;
    const vn = c.vx * nx + c.vz * nz;
    if (vn < 0) { c.vx -= nx * vn * 1.35; c.vz -= nz * vn * 1.35; c.vx *= 0.9; c.vz *= 0.9; c.hit = Math.max(c.hit || 0, -vn); }
  }
}

function carCollisions(cars) {
  for (let a = 0; a < cars.length; a++) for (let b = a + 1; b < cars.length; b++) {
    const A = cars[a], B = cars[b];
    if (Math.abs(A.y - B.y) > 2) continue;
    // two circles per car (front/rear) for a better fit on long SUVs
    for (const oa of [-1.1, 1.1]) for (const ob of [-1.1, 1.1]) {
      const ax = A.x + Math.sin(A.h) * oa, az = A.z + Math.cos(A.h) * oa;
      const bx = B.x + Math.sin(B.h) * ob, bz = B.z + Math.cos(B.h) * ob;
      const dx = bx - ax, dz = bz - az, d = Math.hypot(dx, dz), min = 2.1;
      if (d >= min || d === 0) continue;
      const nx = dx / d, nz = dz / d, pen = (min - d) / 2;
      A.x -= nx * pen; A.z -= nz * pen; B.x += nx * pen; B.z += nz * pen;
      const rv = (B.vx - A.vx) * nx + (B.vz - A.vz) * nz;
      if (rv < 0) { const j = -rv * 0.6; A.vx -= nx * j; A.vz -= nz * j; B.vx += nx * j; B.vz += nz * j; A.hit = Math.max(A.hit || 0, -rv); B.hit = Math.max(B.hit || 0, -rv); }
    }
  }
}

function resetToTrack(c, idx) {
  const i = idx != null ? idx : nearestGlobal(c.x, c.z);
  const back = wrapI(i);
  c.idx = back; c.x = PX[back]; c.z = PZ[back]; c.h = HD[back]; c.vx = c.vz = c.vf = c.vl = c.yawRate = 0;
  c.deck = true; c.y = HGT[back]; c.stuck = 0; c.skidPrev = null;
}

// ============================================================ AI
const BOT_NAMES = ['Arjun', 'Kabir', 'Meera', 'Rohan', 'Zoya'];
const BOT_COLORS = [0xa3151c, 0x15171a, 0x2f4a35, 0xa88b5a, 0x1e4fa3];
function driveAI(c, cars, dt, player) {
  const sp = Math.max(c.vf, 0);
  // lane choice: dodge slower cars ahead
  c.laneTimer = (c.laneTimer || 0) - dt;
  for (const o of cars) {
    if (o === c) continue;
    let ahead = (o.total - c.total) * DS;
    if (ahead > 0 && ahead < 22 && Math.abs(o.lat - c.lane) < 3.2 && o.vf < c.vf + 2 && c.laneTimer <= 0) {
      const opts = [-5.5, 0, 5.5].filter(l => Math.abs(l - o.lat) > 3.4);
      c.lane = opts.sort((p, q) => Math.abs(p - c.lat) - Math.abs(q - c.lat))[0] ?? c.lane;
      c.laneTimer = 1.5;
    }
  }
  if (c.laneTimer < -6) { c.lane = c.homeLane; }
  // cornering: hug the inside a bit
  const look = Math.round((10 + sp * 0.55) / DS);
  const ti = wrapI(c.idx + look);
  const inside = clamp(-K[wrapI(c.idx + look * 2)] * 220, -3.5, 3.5);
  const lane = clamp(c.lane + inside, -W + 2, W - 2);
  const tx = PX[ti] + rightX(ti) * lane, tz = PZ[ti] + rightZ(ti) * lane;
  const desired = Math.atan2(tx - c.x, tz - c.z);
  const err = angDiff(desired, c.h);
  c.input.steer = clamp(-err * 2.6, -1, 1);
  // target speed from curvature ahead
  let vt = c.maxV;
  const latA = 19 * c.skill;
  const range = Math.round((sp * sp / (2 * 22) + 60) / DS);
  for (let k = 4; k < range; k += 4) {
    const kk = Math.abs(K[wrapI(c.idx + k)]);
    if (kk < 1e-4) continue;
    const vc = Math.sqrt(latA / kk), d = k * DS;
    vt = Math.min(vt, Math.sqrt(vc * vc + 2 * 20 * d));
  }
  // light rubber-banding to keep the race close
  if (player && !player.finished) {
    const gap = (c.total - player.total) * DS;
    if (gap > 120) vt *= 0.93; else if (gap < -150) vt *= 1.06;
  }
  c.input.throttle = sp < vt ? 1 : 0;
  c.input.brake = sp > vt + 1.5 ? clamp((sp - vt) / 6, 0.3, 1) : 0;
  c.input.handbrake = false;
  // unstick
  if (sp < 1.5 && game.raceTime > 4) { c.stuck += dt; if (c.stuck > 2.5) resetToTrack(c, c.idx); } else c.stuck = 0;
}

// ============================================================ game state
const game = { state: 'menu', mode: 'free', cars: [], player: null, raceTime: 0, countdown: 0, laps: 3, colorIdx: 0, driftScore: 0, driftCombo: 0, topSpeed: 0, results: null };
let camMode = 0;
const carMeshes = [];

function clearCars() { for (const m of carMeshes) world.remove(m); carMeshes.length = 0; game.cars = []; }
function spawn(car, mesh) { game.cars.push(car); car.mesh = mesh; world.add(mesh); carMeshes.push(mesh); }

function startGame(mode) {
  initAudio(); if (audio.ctx && audio.ctx.state === 'suspended') audio.ctx.resume();
  clearCars(); skidHead = 0; skidGeo.setDrawRange(0, 0);
  game.mode = mode; game.raceTime = 0; game.driftScore = 0; game.driftCombo = 0; game.topSpeed = 0; game.results = null;
  const grid = [];
  // 2 rows x 3 lanes behind the start line
  for (let row = 0; row < 2; row++) for (const lane of [-5.5, 0, 5.5]) grid.push({ i: wrapI(START - Math.round((9 + row * 10 + (lane === 0 ? 0 : 3)) / DS)), lane });
  const playerSlot = mode === 'race' ? 3 : 1;
  const P = newCar({ name: 'You', isPlayer: true, color: COLORS[game.colorIdx].hex });
  placeOnGrid(P, mode === 'race' ? grid[playerSlot] : { i: wrapI(START - Math.round(6 / DS)), lane: 0 });
  spawn(P, makeCar(P.color, 'MH 01 SN 4X4'));
  game.player = P;
  if (mode === 'race') {
    let b = 0;
    grid.forEach((g, k) => {
      if (k === playerSlot) return;
      const c = newCar({ name: BOT_NAMES[b], color: BOT_COLORS[b], maxV: rr(50.5, 54), accel: rr(10, 10.8), skill: rr(0.95, 1.05), lane: g.lane, homeLane: g.lane });
      placeOnGrid(c, g);
      spawn(c, makeCar(c.color, ['DL 3C AB 1234', 'KA 05 MN 7777', 'TN 09 RS 2525', 'GJ 01 KK 0909', 'UP 16 ZX 4040'][b], { number: b + 2 }));
      b++;
    });
    game.countdown = 3;
  } else game.countdown = 0;
  game.state = 'play';
  $('menu').classList.add('hidden'); $('pause').classList.add('hidden'); $('results').classList.add('hidden'); $('hud').classList.remove('hidden');
  $('board').classList.toggle('hidden', mode !== 'race');
  $('minimap').classList.remove('hidden');
  camSnap = true;
}
function placeOnGrid(c, g) {
  const i = g.i; c.idx = i; c.x = PX[i] + rightX(i) * g.lane; c.z = PZ[i] + rightZ(i) * g.lane; c.h = HD[i]; c.deck = true; c.lat = g.lane;
  let d = i - START; if (d > N / 2) d -= N; if (d < -N / 2) d += N; c.total = d; c.lastLapMax = -1;
}

function togglePause() {
  if (game.state === 'play') { game.state = 'pause'; $('pause').classList.remove('hidden'); }
  else if (game.state === 'pause') { game.state = 'play'; $('pause').classList.add('hidden'); }
}
function toMenu() { game.state = 'menu'; clearCars(); $('pause').classList.add('hidden'); $('results').classList.add('hidden'); $('hud').classList.add('hidden'); $('menu').classList.remove('hidden'); }

// progress / laps
function updateProgress(c, prevIdx) {
  let d = c.idx - prevIdx; if (d > N / 2) d -= N; if (d < -N / 2) d += N;
  c.total += d;
  if (game.mode !== 'race' || game.countdown > 0) return;
  const lap = Math.floor(c.total / N);
  if (lap > c.lastLapMax && lap >= 0) {
    if (c.lastLapMax >= 0) { const lt = game.raceTime - c.lapStart; if (c.best == null || lt < c.best) c.best = lt; c.lastLap = lt; c.lapStart = game.raceTime; if (c.isPlayer && lap < game.laps) flash(lap === game.laps - 1 ? 'FINAL LAP' : 'LAP ' + fmtTime(lt), 1.8); }
    c.lastLapMax = lap;
    if (lap >= game.laps && !c.finished) {
      c.finished = true; c.finishTime = game.raceTime; c.finishOrder = game.cars.filter(o => o.finished).length;
      if (c.isPlayer) finishRace();
    }
  }
}

function ranking() {
  return [...game.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1; if (b.finished) return 1;
    return b.total - a.total;
  });
}

function finishRace() {
  const P = game.player;
  const pos = ranking().indexOf(P) + 1;
  P.autopilot = true; P.lane = 0; P.homeLane = 0; P.skill = 1;
  flash(pos === 1 ? 'WINNER!' : 'FINISHED P' + pos, 3);
  setTimeout(() => {
    if (game.state !== 'play' && game.state !== 'pause') return;
    const rk = ranking();
    $('resTitle').textContent = pos === 1 ? 'YOU WIN!' : 'YOU FINISHED P' + pos;
    $('resTable').innerHTML = rk.map((c, k) => `<tr class="${c.isPlayer ? 'me' : ''}"><td>${k + 1}</td><td>${c.name}</td><td>${c.finished ? fmtTime(c.finishTime) : 'Lap ' + Math.min(game.laps, Math.floor(c.total / N) + 1) + '…'}</td><td>Best ${fmtTime(c.best)}</td></tr>`).join('');
    $('results').classList.remove('hidden');
    game.state = 'results';
  }, 3500);
}

let flashT = 0;
function flash(txt, t, small) { const el = $('center'); el.textContent = txt; el.classList.toggle('small', !!small); flashT = t; }

// ============================================================ camera
let camSnap = true;
const camPos = new T.Vector3(), camLook = new T.Vector3();
let camHeading = 0;
function updateCamera(dt) {
  const P = game.player; if (!P) return;
  const moveH = Math.hypot(P.vx, P.vz) > 3 ? Math.atan2(P.vx, P.vz) : P.h;
  const target = P.vf < -1 ? P.h : (Math.abs(angDiff(moveH, P.h)) < 1.2 ? lerp(P.h, P.h + angDiff(moveH, P.h), 0.45) : P.h);
  if (camSnap) camHeading = target; else camHeading += angDiff(target, camHeading) * (1 - Math.exp(-5 * dt));
  const fx = Math.sin(camHeading), fz = Math.cos(camHeading);
  const spd = Math.abs(P.vf);
  const cfg = [[7.2, 2.7, 1.3], [11, 4.2, 1.5], [-0.3, 1.45, 1.4]][camMode];
  const back = cfg[0] + (camMode < 2 ? spd * 0.025 : 0);
  const want = new T.Vector3(P.x - fx * back, P.y + cfg[1], P.z - fz * back);
  if (camMode === 2) { want.set(P.x + Math.sin(P.h) * 0.6, P.y + cfg[1], P.z + Math.cos(P.h) * 0.6); }
  const look = new T.Vector3(P.x + fx * 6, P.y + cfg[2], P.z + fz * 6);
  if (camMode === 2) look.set(P.x + Math.sin(P.h) * 20, P.y + 1.2, P.z + Math.cos(P.h) * 20);
  if (camSnap) { camPos.copy(want); camLook.copy(look); camSnap = false; }
  else { const k = camMode === 2 ? 1 : 1 - Math.exp(-10 * dt); camPos.lerp(want, k); camLook.lerp(look, camMode === 2 ? 1 : 1 - Math.exp(-14 * dt)); }
  camPos.y = Math.max(camPos.y, 0.6);
  camera.position.copy(camPos);
  // tiny shake at high speed and on impacts
  const shake = clamp((spd - 35) / 25, 0, 1) * 0.03 + (P.hit > 6 ? 0.15 : 0);
  camera.position.x += (Math.random() - 0.5) * shake; camera.position.y += (Math.random() - 0.5) * shake;
  camera.lookAt(camLook);
  camera.fov = lerp(camera.fov, 60 + clamp(spd / 56, 0, 1) * 14, 0.08); camera.updateProjectionMatrix();
  sky.position.copy(camera.position);
  sun.position.set(P.x + SUN_DIR.x * 200, P.y + SUN_DIR.y * 200, P.z + SUN_DIR.z * 200); sun.target.position.set(P.x, P.y, P.z);
}

// ============================================================ HUD
const speedoCtx = $('speedo').getContext('2d');
let needle = 0;
function drawSpeedo(kmh, rpm, gear) {
  const c = speedoCtx, S = 540, cx = S / 2, cy = S / 2, R = 230;
  c.clearRect(0, 0, S, S);
  const MAXK = 220, a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
  const ang = (v) => a0 + (a1 - a0) * clamp(v / MAXK, 0, 1);
  // face
  const g = c.createRadialGradient(cx, cy, 20, cx, cy, R); g.addColorStop(0, 'rgba(18,24,34,0.78)'); g.addColorStop(1, 'rgba(8,12,20,0.88)');
  c.fillStyle = g; c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.fill();
  // rpm arc
  const rf = clamp(rpm / 7000, 0, 1);
  c.lineWidth = 12; c.lineCap = 'round';
  c.strokeStyle = 'rgba(255,255,255,0.08)'; c.beginPath(); c.arc(cx, cy, R - 12, a0, a1); c.stroke();
  const rg = c.createLinearGradient(0, S, S, 0); rg.addColorStop(0, '#59d66b'); rg.addColorStop(0.6, '#ffd34d'); rg.addColorStop(1, '#ff3b3b');
  c.strokeStyle = rg; c.beginPath(); c.arc(cx, cy, R - 12, a0, a0 + (a1 - a0) * rf); c.stroke();
  c.lineCap = 'butt';
  // red zone
  c.strokeStyle = '#e02b2b'; c.lineWidth = 8; c.beginPath(); c.arc(cx, cy, R - 34, ang(180), ang(220)); c.stroke();
  // ticks + numbers
  c.fillStyle = '#fff'; c.strokeStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle';
  for (let v = 0; v <= MAXK; v += 5) {
    const a = ang(v), major = v % 20 === 0, mid = v % 10 === 0;
    const r1 = R - 30, r2 = r1 - (major ? 26 : mid ? 16 : 9);
    c.lineWidth = major ? 4 : 2; c.globalAlpha = major ? 1 : 0.7;
    c.beginPath(); c.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); c.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2); c.stroke();
    if (major) { c.globalAlpha = 1; c.font = 'italic 800 30px Segoe UI, sans-serif'; c.fillText(String(v), cx + Math.cos(a) * (R - 84), cy + Math.sin(a) * (R - 84)); }
  }
  c.globalAlpha = 1;
  // labels
  c.font = '700 22px Segoe UI, sans-serif'; c.fillStyle = 'rgba(255,255,255,0.75)'; c.fillText('KM/H', cx, cy + 150);
  // gear box
  c.fillStyle = 'rgba(255,140,30,0.18)'; c.strokeStyle = 'rgba(255,160,60,0.8)'; c.lineWidth = 2;
  c.beginPath(); c.roundRect(cx - 34, cy + 40, 68, 54, 8); c.fill(); c.stroke();
  c.fillStyle = '#ffb347'; c.font = '900 40px Segoe UI, sans-serif'; c.fillText(gear, cx, cy + 68);
  // digital speed
  c.fillStyle = '#fff'; c.font = 'italic 900 52px Segoe UI, sans-serif'; c.fillText(String(Math.round(kmh)), cx, cy + 118);
  // needle
  const na = ang(kmh);
  c.save(); c.translate(cx, cy); c.rotate(na);
  c.shadowColor = 'rgba(255,60,40,0.8)'; c.shadowBlur = 12;
  c.fillStyle = '#ff4a2e'; c.beginPath(); c.moveTo(-18, -5); c.lineTo(R - 44, -1.5); c.lineTo(R - 44, 1.5); c.lineTo(-18, 5); c.closePath(); c.fill();
  c.restore();
  c.fillStyle = '#d8dde4'; c.beginPath(); c.arc(cx, cy, 14, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#20262f'; c.beginPath(); c.arc(cx, cy, 6, 0, Math.PI * 2); c.fill();
}

// minimap
const mmCtx = $('minimap').getContext('2d');
let mmMinX = Infinity, mmMaxX = -Infinity, mmMinZ = Infinity, mmMaxZ = -Infinity;
for (let i = 0; i < N; i++) { mmMinX = Math.min(mmMinX, PX[i]); mmMaxX = Math.max(mmMaxX, PX[i]); mmMinZ = Math.min(mmMinZ, PZ[i]); mmMaxZ = Math.max(mmMaxZ, PZ[i]); }
const mmScale = 300 / Math.max(mmMaxX - mmMinX, mmMaxZ - mmMinZ);
const mmX = (x) => 200 - (x - (mmMinX + mmMaxX) / 2) * mmScale;   // mirror X so the map matches the driver's view (camera looks along +z)
const mmY = (z) => 200 - (z - (mmMinZ + mmMaxZ) / 2) * mmScale;
function drawMinimap() {
  const c = mmCtx; c.clearRect(0, 0, 400, 400);
  c.lineJoin = 'round'; c.lineCap = 'round';
  c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineWidth = 12; c.beginPath();
  for (let i = 0; i <= N; i += 6) { const k = i % N; i === 0 ? c.moveTo(mmX(PX[k]), mmY(PZ[k])) : c.lineTo(mmX(PX[k]), mmY(PZ[k])); }
  c.closePath(); c.stroke();
  c.strokeStyle = '#3c4048'; c.lineWidth = 7; c.stroke();
  // bridges
  c.strokeStyle = '#7fc4ff'; c.lineWidth = 7;
  for (const b of BRIDGES) { c.beginPath(); for (let k = -40; k <= 40; k += 4) { const j = wrapI(b.i + k); k === -40 ? c.moveTo(mmX(PX[j]), mmY(PZ[j])) : c.lineTo(mmX(PX[j]), mmY(PZ[j])); } c.stroke(); }
  // start
  c.fillStyle = '#fff'; c.fillRect(mmX(PX[START]) - 7, mmY(PZ[START]) - 3, 14, 6);
  for (const car of game.cars) {
    if (car.isPlayer) continue;
    c.fillStyle = '#' + car.color.toString(16).padStart(6, '0'); c.strokeStyle = '#fff'; c.lineWidth = 2;
    c.beginPath(); c.arc(mmX(car.x), mmY(car.z), 7, 0, Math.PI * 2); c.fill(); c.stroke();
  }
  const P = game.player;
  if (P) {
    c.save(); c.translate(mmX(P.x), mmY(P.z)); c.rotate(-P.h);
    c.fillStyle = '#ffd34d'; c.strokeStyle = '#000'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(0, -13); c.lineTo(9, 10); c.lineTo(0, 5); c.lineTo(-9, 10); c.closePath(); c.fill(); c.stroke(); c.restore();
  }
}

// sharp-turn warning
let warnKey = '';
function updateTurnWarn() {
  const P = game.player, el = $('turnWarn');
  if (!P || Math.abs(P.vf) < 8) { el.classList.remove('show'); return; }
  let found = null;
  for (let k = 0; k < 170 / DS; k += 3) {
    const i = wrapI(P.idx + Math.round(k)); if (Math.abs(K[i]) > 1 / 70) { found = { k: k * DS, dir: K[i] < 0 ? 1 : -1, sharp: Math.abs(K[i]) }; break; }
  }
  if (!found) { el.classList.remove('show'); return; }
  let peak = 0; for (let k = 0; k < 60 / DS; k++) peak = Math.max(peak, Math.abs(K[wrapI(P.idx + Math.round(found.k / DS) + k)]));
  const n = peak > 1 / 32 ? 3 : peak > 1 / 45 ? 2 : 1;
  const key = found.dir + ':' + n;
  if (key !== warnKey) { el.querySelector('.chev').innerHTML = (found.dir > 0 ? '<span>❯</span>' : '<span>❮</span>').repeat(n); warnKey = key; }
  el.querySelector('.txt').textContent = (n === 3 ? 'HAIRPIN ' : n === 2 ? 'SHARP ' : '') + (found.dir > 0 ? 'RIGHT' : 'LEFT') + (found.k > 8 ? ' · ' + Math.round(found.k / 5) * 5 + ' m' : '');
  el.classList.add('show'); el.classList.toggle('urgent', found.k < 70 && Math.abs(P.vf) > 30);
}

let boardTimer = 0;
function updateHUD(dt) {
  const P = game.player;
  const kmh = Math.abs(P.vf) * 3.6;
  needle = lerp(needle, kmh, 1 - Math.exp(-12 * dt));
  const gear = P.vf < -0.5 ? 'R' : Math.abs(P.vf) < 0.4 && P.input.throttle === 0 ? 'N' : String(P.gear);
  drawSpeedo(needle, P.rpm, gear);
  drawMinimap();
  updateTurnWarn();
  game.topSpeed = Math.max(game.topSpeed, kmh);
  if (game.mode === 'race') {
    const rk = ranking(); const pos = rk.indexOf(P) + 1;
    $('posBox').innerHTML = `P${pos}<small>/${game.cars.length}</small>`;
    $('lapBox').textContent = `LAP ${clamp(Math.floor(P.total / N) + 1, 1, game.laps)}/${game.laps}`;
    const lapT = game.countdown > 0 ? 0 : (P.finished ? P.finishTime - P.lapStart : game.raceTime - P.lapStart);
    $('timeBox').textContent = 'Lap ' + fmtTime(P.finished ? P.lastLap : lapT);
    $('bestBox').textContent = 'Best ' + fmtTime(P.best);
    $('infoBox').textContent = 'Race ' + fmtTime(P.finished ? P.finishTime : game.raceTime);
    boardTimer -= dt;
    if (boardTimer <= 0) {
      boardTimer = 0.25;
      $('board').innerHTML = rk.map((c, k) => {
        let gap = '';
        if (!c.isPlayer && !c.finished) { const d = (c.total - P.total) * DS; gap = (d > 0 ? '+' : '') + Math.round(d) + 'm'; }
        return `<div class="${c.isPlayer ? 'me' : ''}"><span>${k + 1}.</span><span class="dot" style="background:#${c.color.toString(16).padStart(6, '0')}"></span><span style="flex:1">${c.name}</span><span>${c.finished ? '🏁' : gap}</span></div>`;
      }).join('');
    }
  } else {
    $('posBox').innerHTML = 'FREE ROAM';
    $('lapBox').textContent = 'Drift score ' + Math.round(game.driftScore);
    $('timeBox').textContent = 'Top speed ' + Math.round(game.topSpeed) + ' km/h';
    $('bestBox').textContent = ''; $('infoBox').textContent = '';
  }
  // center messages
  const el = $('center');
  if (game.countdown > 0) { el.classList.remove('small'); el.textContent = String(Math.ceil(game.countdown)); }
  else if (flashT > 0) { flashT -= dt; if (flashT <= 0) el.textContent = ''; }
  else {
    const wrong = Math.cos(P.h - HD[P.idx]) < -0.3 && P.vf > 5 && Math.abs(P.lat) < W + 4;
    el.classList.toggle('small', wrong); el.textContent = wrong ? 'WRONG WAY!' : '';
  }
  // drift indicator
  const slipAng = Math.abs(Math.atan2(P.vl, Math.max(Math.abs(P.vf), 1)));
  const drifting = slipAng > 0.18 && Math.abs(P.vf) > 12 && P.surface === 'road';
  if (drifting) { game.driftCombo += dt * Math.abs(P.vf) * slipAng * 10; }
  else if (game.driftCombo > 0) { if (game.driftCombo > 20) game.driftScore += game.driftCombo; game.driftCombo = 0; }
  const dEl = $('drift');
  dEl.classList.toggle('show', game.driftCombo > 8);
  if (game.driftCombo > 8) dEl.textContent = 'DRIFT +' + Math.round(game.driftCombo);
}

// ============================================================ per-frame
function playerInput(P, dt) {
  const L = keys.ArrowLeft || keys.KeyA, R = keys.ArrowRight || keys.KeyD;
  const target = (R ? 1 : 0) - (L ? 1 : 0);
  const rate = target === 0 ? 7 : (Math.sign(target) !== Math.sign(P.input.steer) ? 9 : 4.5);
  P.input.steer += clamp(target - P.input.steer, -rate * dt, rate * dt);
  P.input.throttle = keys.ArrowUp || keys.KeyW ? 1 : 0;
  P.input.brake = keys.ArrowDown || keys.KeyS ? 1 : 0;
  P.input.handbrake = !!keys.Space;
}

function updateCarVisual(c, dt) {
  const m = c.mesh, ud = m.userData;
  m.position.set(c.x, c.y, c.z); m.rotation.y = c.h;
  const latAcc = c.yawRate * c.vf;
  c.roll = lerp(c.roll, clamp(latAcc * 0.004, -0.07, 0.07), 0.12);
  const acc = (c.vf - (c.prevVf ?? c.vf)) / Math.max(dt, 1e-3); c.prevVf = c.vf;
  c.bodyPitch = lerp(c.bodyPitch || 0, clamp(-acc * 0.0025, -0.035, 0.035), 0.1);
  ud.body.rotation.set(c.pitch + c.bodyPitch, 0, c.roll);
  ud.body.position.y = 0.02;
  c.wheelRot += c.vf * dt / 0.43;
  for (const w of ud.wheels) { w.spin.rotation.x = c.wheelRot; if (w.front) w.pivot.rotation.y = -c.input.steer * 0.5; }
  ud.tailMat.emissiveIntensity = c.input.brake > 0 && c.vf > 0.5 ? 2.6 : c.input.handbrake ? 1.8 : 0.35;
  // skid marks + smoke from rear wheels
  const slip = Math.abs(c.vl) > 3.2 || (c.input.brake && c.vf > 12 && c.isPlayer) || (c.input.handbrake && Math.abs(c.vf) > 6);
  const near = Math.hypot(c.x - camera.position.x, c.z - camera.position.z) < 160;
  if (slip && c.surface === 'road' && near) {
    const fx = Math.sin(c.h), fz = Math.cos(c.h), rx = -fz, rz = fx;
    const pts = [-0.86, 0.86].map(s => [c.x - fx * 1.45 + rx * s, c.y + 0.08, c.z - fz * 1.45 + rz * s]);
    if (c.skidPrev) for (let k = 0; k < 2; k++) {
      const a = c.skidPrev[k], b = pts[k];
      const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz);
      if (l > 0.05 && l < 4) addSkid(a[0], a[1], a[2], b[0], b[1], b[2], -dz / l, dx / l);
    }
    c.skidPrev = pts;
    if (Math.random() < 0.5) { const p = pts[Math.random() < 0.5 ? 0 : 1]; puff(p[0], p[1] + 0.3, p[2], c.vx * 0.2, c.vz * 0.2); }
  } else c.skidPrev = null;
}

function updateEngine(c) {
  const v = Math.abs(c.vf);
  let g = 1; while (g < 6 && v > GEARS[g]) g++;
  c.gear = g;
  const lo = GEARS[g - 1], hi = Math.min(GEARS[g], 58);
  let rpm = 1100 + clamp((v - lo) / (hi - lo), 0, 1) * 5600;
  if (g === 1) rpm = 900 + clamp(v / GEARS[1], 0, 1) * 5800;
  if (c.input.throttle && v < 1) rpm = 2600;
  if (c.input.handbrake && c.input.throttle) rpm = Math.max(rpm, 5200);
  c.rpm = lerp(c.rpm, rpm, 0.2);
}

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, 1 / 20); last = now;
  if (game.state === 'menu') {
    // slow orbit around the start for the title screen
    const t = now / 1000 * 0.08, cx = PX[START], cz = PZ[START];
    camera.position.set(cx + Math.cos(t) * 70, 28, cz + Math.sin(t) * 70); camera.lookAt(cx, 2, cz);
    camera.fov = 62; camera.updateProjectionMatrix();
    sky.position.copy(camera.position);
    sun.position.set(cx + SUN_DIR.x * 200, SUN_DIR.y * 200, cz + SUN_DIR.z * 200); sun.target.position.set(cx, 0, cz);
    if (window.__cam) { const q = window.__cam; camera.position.set(q[0], q[1], q[2]); camera.lookAt(q[3], q[4], q[5]); }
    renderer.render(scene, camera); return;
  }
  if (game.state === 'play' || game.state === 'results') {
    const P = game.player;
    if (game.countdown > 0) {
      game.countdown -= dt;
      for (const c of game.cars) { c.input.throttle = 0; c.input.brake = 1; c.input.steer = 0; }
      if (game.state === 'play') playerInput(P, dt);
      P.input.brake = 1; P.input.handbrake = false;
      if (game.countdown <= 0) { game.countdown = 0; flash('GO!', 1); game.raceTime = 0; for (const c of game.cars) c.lapStart = 0; }
      for (const c of game.cars) updateEngine(c);
      if (P.input.throttle) P.rpm = lerp(P.rpm, 6000, 0.1);
    } else {
      game.raceTime += dt;
      for (const c of game.cars) {
        if (c.isPlayer && !c.autopilot && game.state === 'play') playerInput(c, dt);
        else if (!c.isPlayer || c.autopilot) driveAI(c, game.cars, dt, P);
      }
      const SUB = 2, h = dt / SUB;
      for (let s = 0; s < SUB; s++) {
        for (const c of game.cars) { const prev = c.idx; c.hit = 0; stepCar(c, h); trackContact(c, false); updateProgress(c, prev); }
        carCollisions(game.cars);
      }
      for (const c of game.cars) updateEngine(c);
    }
    for (const c of game.cars) updateCarVisual(c, dt);
    updateSmoke(dt);
    updateCamera(dt);
    updateHUD(dt);
    updateAudio(P.rpm, P.input.throttle, game.state === 'play' ? clamp((Math.abs(P.vl) - 2.5) / 6, 0, 1) + (P.input.handbrake && Math.abs(P.vf) > 5 ? 0.5 : 0) : 0);
  } else updateAudio(0, 0, 0);
  if (window.__cam) { const q = window.__cam; camera.position.set(q[0], q[1], q[2]); camera.lookAt(q[3], q[4], q[5]); }
  renderer.render(scene, camera);
}

// ============================================================ menu wiring
const sw = $('swatches');
COLORS.forEach((c, k) => {
  const d = document.createElement('div'); d.className = 'sw' + (k === 0 ? ' sel' : ''); d.style.background = '#' + c.hex.toString(16).padStart(6, '0');
  d.title = c.name;
  d.onclick = () => { game.colorIdx = k; [...sw.children].forEach((e, j) => e.classList.toggle('sel', j === k)); $('colorName').textContent = c.name; showcase(); };
  sw.appendChild(d);
});
$('colorName').textContent = COLORS[0].name;
let showcaseCar = null;
function showcase() {
  if (showcaseCar) world.remove(showcaseCar);
  showcaseCar = makeCar(COLORS[game.colorIdx].hex, 'MH 01 SN 4X4');
  const i = wrapI(START + Math.round(4 / DS));
  showcaseCar.position.set(PX[i], 0, PZ[i]); showcaseCar.rotation.y = HD[i] + 0.5; world.add(showcaseCar);
}
showcase();
const begin = (m) => { if (showcaseCar) { world.remove(showcaseCar); showcaseCar = null; } startGame(m); };
$('btnFree').onclick = () => begin('free');
$('btnRace').onclick = () => begin('race');
$('btnResume').onclick = () => togglePause();
$('btnRestart').onclick = () => begin(game.mode);
$('btnMenu').onclick = () => { toMenu(); showcase(); };
$('btnAgain').onclick = () => begin('race');
$('btnResMenu').onclick = () => { toMenu(); showcase(); };

addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });
window.__game = game; window.__dbg = { ground, skidMesh, smokes, scene, HGT, START, N, PX, PZ, HD, K, BRIDGES, DS, TRACK_LEN };
requestAnimationFrame(frame);
})();
