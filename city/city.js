// Commit City: a GitHub contribution calendar as a 3D city. One building per day.
// Data comes from ./data.json (written daily by .github/workflows/profile-assets.yml).
// ?render        hides the buttons and exposes window.renderAt(u, mode, key) for the recorder
// ?mode=day      starts in daylight (night is the default)
// ?year=2025     opens that year's city (default: the last 12 months)
import * as THREE from 'three';
import { OrbitControls } from './vendor/jsm/controls/OrbitControls.js';
import { EffectComposer } from './vendor/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from './vendor/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './vendor/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './vendor/jsm/postprocessing/OutputPass.js';

const params = new URLSearchParams(location.search);
const RENDER = params.has('render');
let night = params.get('mode') !== 'day';
if (RENDER) document.body.classList.add('render');

// ---------- data ----------
const raw = await (await fetch('./data.json', { cache: 'no-store' })).json();
const calendars = raw.calendars || [{ key: 'last', label: 'Last 12 months', ...raw }];
const login = raw.login || 'hussamishtiaq';
// one height scale for every year, so a quiet year really looks smaller than a busy one
const globalMax = Math.max(1, ...calendars.flatMap((c) => c.weeks.flatMap((w) => w.contributionDays.map((d) => d.contributionCount))));
const fmt = (iso) => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const findCal = (key) => calendars.find((c) => c.key === String(key)) || calendars[0];
let current = findCal(params.get('year') || 'last');

// small deterministic random from a string, so the city looks the same every time
function rng(seedStr) {
  let h = 2166136261;
  for (const ch of seedStr) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296;
}

// ---------- renderer, scene, camera ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: RENDER });
renderer.setPixelRatio(RENDER ? 1 : Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.5, 900);

// ---------- layout: weeks run along x, weekdays along z ----------
// the year is folded into two districts (first and second half) with a boulevard between them
const LOT = 1.7, FOOT = 1.22, AVENUE = 1.9, STREET = 1.6, BOULEVARD = 3.4;
const COLS = 27; // a calendar has at most 54 weeks: two districts of 27
const lotX = (c) => c * LOT + Math.floor(c / 4) * AVENUE;
const lotZ = (d) => d * LOT + (d >= 4 ? STREET : 0);
const bandD = lotZ(6) + LOT;
const cityW = lotX(COLS - 1) + LOT, cityD = bandD * 2 + BOULEVARD;
const OX = -cityW / 2 + LOT / 2, OZ = -cityD / 2 + LOT / 2;
const posOf = (week, weekday) => [OX + lotX(week % COLS), OZ + Math.floor(week / COLS) * (bandD + BOULEVARD) + lotZ(weekday)];

// ---------- textures ----------
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
// facade: 4 windows across, 3 floors per texture repeat
function facade(seed, litShare) {
  const r = rng(seed);
  const base = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#5b6170';
    for (let y = 0; y < 3; y++) for (let x = 0; x < 4; x++) g.fillRect(8 + x * 30, 10 + y * 40, 20, 26);
  });
  const lit = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < 3; y++) for (let x = 0; x < 4; x++) {
      if (r() < litShare) {
        const v = r();
        g.fillStyle = v < 0.7 ? '#ffd27a' : v < 0.85 ? '#9ff3ff' : '#ff9df0';
        g.fillRect(8 + x * 30, 10 + y * 40, 20, 26);
      }
    }
  });
  return { base, lit };
}
const facades = [facade('a', 0.55), facade('b', 0.35), facade('c', 0.75)];

// a box whose side UVs repeat per metre, so windows keep their size on every building
function box(w, h, d, uPer = 1.15, vPer = 1.25) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  for (let face = 0; face < 6; face++) {
    const top = face === 2 || face === 3;
    const sw = face < 2 ? d : w, sh = top ? d : h;
    for (let i = 0; i < 4; i++) { const k = face * 4 + i; uv.setXY(k, (uv.getX(k) * sw) / uPer, (uv.getY(k) * sh) / vPer); }
  }
  return g;
}

// ---------- materials ----------
const windowMats = [];
const matCache = new Map();
function sideMat(color, f, { metal = 0.1, rough = 0.75 } = {}) {
  const key = `${color}|${facades.indexOf(f)}|${metal}|${rough}`;
  if (!matCache.has(key)) {
    const m = new THREE.MeshStandardMaterial({ color, map: f.base, emissiveMap: f.lit, emissive: 0xffffff, metalness: metal, roughness: rough });
    windowMats.push(m); matCache.set(key, m);
  }
  return matCache.get(key);
}
const roofMat = new THREE.MeshStandardMaterial({ color: 0x3a3f4b, roughness: 0.9 });
const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...extra });
const grassMat = std(0x3f8f4a), treeMat = std(0x2f7d3b), trunkMat = std(0x6b4a2f);
const sidewalkMat = std(0xb9bcc4), asphaltMat = std(0x2b2e36, { roughness: 0.95 });
const sandMat = std(0xd9c79a), markMat = std(0xf2f2f2);
const beaconMats = [];
let buildNeonMats = [];
const neon = (color, perBuild = false) => {
  const m = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: color, emissiveIntensity: 2.2 });
  (perBuild ? buildNeonMats : beaconMats).push(m); return m;
};

const HOUSE = [0xe8b59a, 0xd98f7e, 0xf1d6a8, 0xc9d7e8, 0xe6e1d3, 0xb7c9a8];
const MID = [0xc7c2b8, 0xa9a39a, 0xb35d45, 0x8d8f96, 0xd8cdb9];
const GLASS = [0x7fa8d6, 0x5f8fc2, 0x88c2c9, 0x9aa7d8];

// ---------- the island ----------
const city = new THREE.Group(); scene.add(city);
const pickables = [];
{
  const pad = 3.2, w = cityW + pad * 2, d = cityD + pad * 2, r = 4;
  const s = new THREE.Shape();
  s.moveTo(-w / 2 + r, -d / 2); s.lineTo(w / 2 - r, -d / 2); s.quadraticCurveTo(w / 2, -d / 2, w / 2, -d / 2 + r);
  s.lineTo(w / 2, d / 2 - r); s.quadraticCurveTo(w / 2, d / 2, w / 2 - r, d / 2); s.lineTo(-w / 2 + r, d / 2);
  s.quadraticCurveTo(-w / 2, d / 2, -w / 2, d / 2 - r); s.lineTo(-w / 2, -d / 2 + r); s.quadraticCurveTo(-w / 2, -d / 2, -w / 2 + r, -d / 2);
  const g = new THREE.ExtrudeGeometry(s, { depth: 1.2, bevelEnabled: true, bevelSize: 0.6, bevelThickness: 0.4, bevelSegments: 2 });
  g.rotateX(-Math.PI / 2); g.translate(0, -1.0, 0);
  const island = new THREE.Mesh(g, [asphaltMat, sandMat]); island.receiveShadow = true; city.add(island);
  // waterfront promenade
  const walk = new THREE.Mesh(new THREE.BoxGeometry(cityW + 3.2, 0.12, cityD + 3.2), sidewalkMat);
  walk.position.y = 0.2; walk.receiveShadow = true; city.add(walk);
  const road = new THREE.Mesh(new THREE.BoxGeometry(cityW + 1.4, 0.14, cityD + 1.4), asphaltMat);
  road.position.y = 0.21; road.receiveShadow = true; city.add(road);
  // dashed lane markings on each avenue (between month blocks) and on the cross street
  const dash = new THREE.BoxGeometry(0.12, 0.02, 0.6);
  for (let c = 4; c < COLS; c += 4) {
    const x = OX + lotX(c) - LOT / 2 - AVENUE / 2;
    for (let z = -cityD / 2; z < cityD / 2; z += 1.3) { const m = new THREE.Mesh(dash, markMat); m.position.set(x, 0.29, z); city.add(m); }
  }
  const dashX = new THREE.BoxGeometry(0.6, 0.02, 0.12);
  for (const band of [0, 1]) for (let x = -cityW / 2; x < cityW / 2; x += 1.3) { const m = new THREE.Mesh(dashX, markMat); m.position.set(x, 0.29, OZ + band * (bandD + BOULEVARD) + lotZ(4) - LOT / 2 - STREET / 2); city.add(m); }
}

// ---------- one building per day ----------
let blinkers = [];
const blocks = new THREE.Group(); city.add(blocks);
function tree(x, z, s, parent) {
  const t = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * s, 0.07 * s, 0.35 * s, 6), trunkMat); t.position.set(x, 0.45 + 0.17 * s, z);
  const c = new THREE.Mesh(new THREE.ConeGeometry(0.28 * s, 0.75 * s, 7), treeMat); c.position.set(x, 0.45 + 0.6 * s, z);
  t.castShadow = c.castShadow = true; parent.add(t, c);
}
function addPart(group, geo, mats, x, y, z) {
  const m = new THREE.Mesh(geo, mats); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; group.add(m); return m;
}

function buildCity(cal) {
  for (const o of [...blocks.children]) { blocks.remove(o); o.traverse((m) => m.geometry && m.geometry.dispose()); }
  for (const m of buildNeonMats) m.dispose();
  buildNeonMats = []; blinkers = []; pickables.length = 0;
  const days = cal.weeks.flatMap((w, wi) => w.contributionDays.map((d) => ({ ...d, week: wi })));
  const nonZero = days.map((d) => d.contributionCount).filter((c) => c > 0).sort((a, b) => a - b);
  const percentile = (c) => (nonZero.length ? nonZero.filter((x) => x <= c).length / nonZero.length : 0);
  const busiest = days.reduce((a, b) => (b.contributionCount > a.contributionCount ? b : a), days[0]);

for (const day of days) {
  const r = rng(day.date);
  const [x, z] = posOf(day.week, day.weekday);
  const g = new THREE.Group(); blocks.add(g);
  const lot = new THREE.Mesh(new THREE.BoxGeometry(LOT - 0.12, 0.1, LOT - 0.12), sidewalkMat);
  lot.position.set(x, 0.33, z); lot.receiveShadow = true; g.add(lot);
  const c = day.contributionCount;
  const base = 0.38;
  let top;

  if (c === 0) {
    if (r() < 0.32) { // park
      const p = new THREE.Mesh(new THREE.BoxGeometry(FOOT + 0.25, 0.08, FOOT + 0.25), grassMat); p.position.set(x, 0.4, z); p.receiveShadow = true; g.add(p);
      tree(x - 0.3, z - 0.25, 1 + r() * 0.4, g); tree(x + 0.32, z + 0.28, 0.8 + r() * 0.4, g); if (r() < 0.5) tree(x + 0.3, z - 0.32, 0.7, g);
      top = 1.2;
    } else { // low house with a pyramid roof
      const h = 0.7 + r() * 0.9, f = FOOT * (0.72 + r() * 0.12);
      const col = HOUSE[Math.floor(r() * HOUSE.length)];
      const s = sideMat(col, facades[1]);
      const body = addPart(g, box(f, h, f), [s, s, roofMat, roofMat, s, s], x, base + h / 2, z);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(f * 0.78, 0.55, 4), std(0x8a3b2e)); roof.rotation.y = Math.PI / 4;
      roof.position.set(x, base + h + 0.27, z); roof.castShadow = true; g.add(roof);
      body.userData.day = day; pickables.push(body); top = base + h + 0.55;
    }
  } else {
    const p = percentile(c);
    const H = 2.2 + 15.5 * Math.pow(Math.log1p(c) / Math.log1p(globalMax), 0.9);
    if (p < 0.45) { // mid-rise
      const h = H * 0.75, f = FOOT * 0.9;
      const s = sideMat(MID[Math.floor(r() * MID.length)], facades[0]);
      const b = addPart(g, box(f, h, f), [s, s, roofMat, roofMat, s, s], x, base + h / 2, z);
      addPart(g, new THREE.BoxGeometry(0.35, 0.25, 0.3), std(0x9aa0a8), x + 0.15, base + h + 0.12, z - 0.1);
      b.userData.day = day; pickables.push(b); top = base + h + 0.25;
    } else if (p < 0.88) { // glass tower with a setback
      const s = sideMat(GLASS[Math.floor(r() * GLASS.length)], facades[2], { metal: 0.55, rough: 0.22 });
      const h1 = H * 0.62, h2 = H - h1, f = FOOT * 0.95;
      const b1 = addPart(g, box(f, h1, f), [s, s, roofMat, roofMat, s, s], x, base + h1 / 2, z);
      const b2 = addPart(g, box(f * 0.72, h2, f * 0.72), [s, s, roofMat, roofMat, s, s], x, base + h1 + h2 / 2, z);
      b1.userData.day = b2.userData.day = day; pickables.push(b1, b2); top = base + H;
    } else { // landmark: stepped tower, spire and a blinking beacon
      const crown = day === busiest;
      const s = sideMat(crown ? 0xd9b45a : 0xc9d2e3, facades[2], { metal: crown ? 0.7 : 0.45, rough: 0.25 });
      const steps = [[1, 0.5], [0.78, 0.3], [0.56, 0.2]];
      let y = base;
      const ring = neon(crown ? 0xffd34d : r() < 0.5 ? 0xff2fd6 : 0x00e5ff, true);
      for (const [k, share] of steps) {
        const h = H * share;
        const m = addPart(g, box(FOOT * k, h, FOOT * k), [s, s, roofMat, roofMat, s, s], x, y + h / 2, z);
        m.userData.day = day; pickables.push(m); y += h;
        const band = new THREE.Mesh(new THREE.BoxGeometry(FOOT * k + 0.04, 0.07, FOOT * k + 0.04), ring); band.position.set(x, y - 0.05, z); g.add(band);
      }
      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.2, 2.2, 8), std(crown ? 0xf3d27a : 0xdfe6f1, { metalness: 0.8, roughness: 0.2 }));
      spire.position.set(x, y + 1.1, z); spire.castShadow = true; g.add(spire);
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), neon(crown ? 0xffd34d : 0xff2a2a, true)); b.position.set(x, y + 2.3, z); g.add(b);
      blinkers.push({ mesh: b, phase: r() * Math.PI * 2 });
      if (crown) { // light beam on the busiest day
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.22, 60, 16, 1, true),
          new THREE.MeshBasicMaterial({ color: 0x7ff6ff, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
        beam.position.set(x, y + 32, z); g.add(beam); beam.userData.beam = true; blinkers.push({ mesh: beam, beam: true });
      }
      top = y + 2.4;
    }
  }
  g.userData.top = top;
}
  return { busiest };
}

// neon street lamps along the waterfront
for (let i = 0; i <= 26; i++) {
  const x = -cityW / 2 + (i / 26) * cityW;
  for (const z of [-cityD / 2 - 1.1, cityD / 2 + 1.1]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 5), std(0x30333b)); pole.position.set(x, 0.7, z); city.add(pole);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), neon(i % 2 ? 0x00e5ff : 0xff2fd6)); bulb.position.set(x, 1.18, z); city.add(bulb);
  }
}

// tree-lined boulevard between the two halves of the year
{
  const zc = OZ - LOT / 2 + bandD + BOULEVARD / 2;
  const strip = new THREE.Mesh(new THREE.BoxGeometry(cityW - 1, 0.12, BOULEVARD * 0.5), grassMat);
  strip.position.set(0, 0.32, zc); strip.receiveShadow = true; city.add(strip);
  for (let x = -cityW / 2 + 1.2; x < cityW / 2 - 1; x += 1.6) tree(x, zc, 1.15, city);
}

// ---------- water and boats ----------
const water = new THREE.Mesh(new THREE.CircleGeometry(690, 64), new THREE.MeshStandardMaterial({ color: 0x0d3b5c, metalness: 0.35, roughness: 0.18 }));
water.rotation.x = -Math.PI / 2; water.position.y = -0.55; water.receiveShadow = true; scene.add(water);
const boats = [];
for (let i = 0; i < 5; i++) {
  const b = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.3, 0.5), std(0xf4f4f4)); hull.position.y = 0.1;
  const cab = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.3, 0.4), std(i % 2 ? 0xff2fd6 : 0x00b8d4)); cab.position.set(-0.1, 0.4, 0);
  const light = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 5), neon(0xfff2a8)); light.position.set(0.68, 0.32, 0);
  b.add(hull, cab, light); hull.castShadow = cab.castShadow = true; scene.add(b);
  boats.push({ g: b, rx: cityW / 2 + 9 + i * 2.2, rz: cityD / 2 + 7 + i * 1.6, speed: 0.04 + i * 0.012, phase: i * 1.3 });
}

// ---------- sky, stars, lights ----------
const SKY = {
  night: { top: 0x070218, mid: 0x2a0d5e, horizon: 0x5a1878, fog: 0x5a1878 },
  day: { top: 0x3f86d8, mid: 0x8cc2ee, horizon: 0xe4ecef, fog: 0xe4ecef },
};
const skyUniforms = { top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, horizon: { value: new THREE.Color() } };
const skyDome = new THREE.Mesh(new THREE.SphereGeometry(700, 32, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyUniforms,
  vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 horizon; varying vec3 vP; void main(){ float h = max(vP.y, 0.0); vec3 c = mix(horizon, mid, smoothstep(0.0, 0.18, h)); c = mix(c, top, smoothstep(0.18, 0.75, h)); gl_FragColor = vec4(c, 1.0); }',
}));
scene.add(skyDome);
const starGeo = new THREE.BufferGeometry();
{ const p = []; const r = rng('stars'); for (let i = 0; i < 1600; i++) { const th = r() * Math.PI * 2, ph = (0.08 + r() * 0.42) * Math.PI, R = 600; p.push(R * Math.cos(th) * Math.cos(ph), 20 + R * Math.sin(ph), R * Math.sin(th) * Math.cos(ph)); } starGeo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); }
const starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 1.3, sizeAttenuation: false, fog: false });
const stars = new THREE.Points(starGeo, starMat); scene.add(stars);

const hemi = new THREE.HemisphereLight(0xffffff, 0x223344, 1); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(-60, 90, 50); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -80, right: 80, top: 80, bottom: -80, near: 10, far: 260 });
sun.shadow.bias = -0.0004; scene.add(sun);

// ---------- post-processing glow ----------
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.7, 0.5, 0.86);
composer.addPass(bloom);
composer.addPass(new OutputPass());

function applyMode() {
  const sky = night ? SKY.night : SKY.day;
  skyUniforms.top.value.set(sky.top); skyUniforms.mid.value.set(sky.mid); skyUniforms.horizon.value.set(sky.horizon);
  scene.fog = new THREE.Fog(sky.fog, 150, 640);
  stars.visible = night;
  hemi.color.set(night ? 0x9d8cff : 0xffffff); hemi.groundColor.set(night ? 0x2a1040 : 0x445566); hemi.intensity = night ? 1.0 : 1.1;
  sun.color.set(night ? 0xa9c1ff : 0xfff1dc); sun.intensity = night ? 0.9 : 2.4;
  for (const m of windowMats) m.emissiveIntensity = night ? 1.15 : 0.0;
  for (const m of [...beaconMats, ...buildNeonMats]) m.emissiveIntensity = night ? 2.4 : 0.9;
  water.material.color.set(night ? 0x1b2f6b : 0x1f6fa3);
  bloom.strength = night ? 0.7 : 0.12;
  renderer.toneMappingExposure = night ? 1.2 : 1.0;
  document.getElementById('mode').textContent = night ? '☀️ Day' : '🌙 Night';
  document.body.classList.toggle('day', !night);
}

// ---------- year label and year list (like the year list beside GitHub's contribution graph) ----------
const yearsEl = document.getElementById('years');
for (const c of calendars) {
  const b = document.createElement('button'); b.type = 'button'; b.textContent = c.label; b.dataset.key = c.key;
  b.onclick = () => showCalendar(c.key, true); yearsEl.appendChild(b);
}
function showCalendar(key, push = false) {
  current = findCal(key);
  const { busiest } = buildCity(current);
  applyMode();
  document.getElementById('year').textContent = current.key === 'last' ? 'Last 12 months' : current.label;
  document.getElementById('stats').innerHTML =
    `<b>${current.totalContributions.toLocaleString('en')}</b> contributions · @${login}` +
    (busiest && busiest.contributionCount ? `<span class="busy"> · busiest day ${fmt(busiest.date)} (<b>${busiest.contributionCount}</b>)</span>` : '');
  for (const b of yearsEl.children) b.classList.toggle('on', b.dataset.key === current.key);
  if (push && !RENDER) { const u = new URL(location); u.searchParams.set('year', current.key); history.replaceState(null, '', u); }
}
showCalendar(current.key);

// ---------- camera and controls ----------
// one fixed view of the skyline; the page lets you orbit by hand, the profile image never moves
const VIEW_A = -0.9, VIEW_R = Math.max(cityW, 40) * 1.14;
function homeView() {
  camera.position.set(Math.cos(VIEW_A) * VIEW_R, VIEW_R * 0.27, Math.sin(VIEW_A) * VIEW_R);
  camera.lookAt(0, 6, 0);
}
homeView();
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 6, 0); controls.enableDamping = true; controls.autoRotate = false; controls.autoRotateSpeed = 0.6;
controls.maxPolarAngle = Math.PI * 0.47; controls.minDistance = 8; controls.maxDistance = 260;
controls.update();

document.getElementById('mode').onclick = () => { night = !night; applyMode(); };

// fly-through: a closed path that dips over the boulevard and climbs past the landmark towers
const flyPath = new THREE.CatmullRomCurve3([
  [-0.62, 16, -0.9], [-0.2, 9, -0.25], [0.25, 7, 0.02], [0.66, 13, 0.55], [0.3, 18, 1.0],
  [-0.3, 10, 0.3], [-0.7, 8, 0.0], [-0.85, 14, -0.6],
].map(([x, y, z]) => new THREE.Vector3(x * cityW * 0.62, y, z * cityD * 0.7)), true, 'catmullrom', 0.4);
let flying = false, flyT = 0;
const flyBtn = document.getElementById('fly');
flyBtn.onclick = () => {
  flying = !flying; controls.enabled = !flying;
  flyBtn.textContent = flying ? '🛑 Stop flight' : '✈️ Fly';
  if (!flying) { homeView(); controls.target.set(0, 6, 0); controls.update(); }
};
function flyStep(dt) {
  flyT = (flyT + dt * 0.022) % 1;
  const p = flyPath.getPointAt(flyT), ahead = flyPath.getPointAt((flyT + 0.02) % 1);
  camera.position.copy(p); camera.lookAt(ahead.x, ahead.y - 2.5, ahead.z);
}
document.getElementById('spin').onclick = (e) => { controls.autoRotate = !controls.autoRotate; e.target.textContent = controls.autoRotate ? '⏸ Stop' : '▶ Orbit'; };

// hover a building to see its day
const tip = document.getElementById('tip'), ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
renderer.domElement.addEventListener('pointermove', (e) => {
  mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(mouse, camera);
  const hit = ray.intersectObjects(pickables, false)[0];
  if (hit) {
    const d = hit.object.userData.day;
    tip.style.display = 'block'; tip.style.left = e.clientX + 14 + 'px'; tip.style.top = e.clientY + 14 + 'px';
    tip.textContent = `${fmt(d.date)} · ${d.contributionCount} contribution${d.contributionCount === 1 ? '' : 's'}`;
  } else tip.style.display = 'none';
});
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
});

// ---------- animation ----------
// u = time in loops: lights repeat every 1/3 loop, the beam once a loop
function step(u, boatTime = u * 4) {
  for (const b of blinkers) {
    if (b.beam) b.mesh.material.opacity = night ? 0.07 + 0.04 * Math.sin(u * Math.PI * 2) : 0.0;
    else b.mesh.material.emissiveIntensity = (night ? 2.6 : 1) * (0.25 + 0.75 * (Math.sin(u * Math.PI * 6 + b.phase) > 0.2 ? 1 : 0));
  }
  starMat.size = 1.15 + 0.3 * Math.sin(u * Math.PI * 2);
  for (const b of boats) {
    const a = b.phase + boatTime * b.speed;
    b.g.position.set(Math.cos(a) * b.rx, -0.45, Math.sin(a) * b.rz);
    b.g.rotation.y = -a - Math.PI / 2;
  }
}

if (RENDER) {
  // deterministic frames for the recorder: u goes 0..1 for one loop, the camera stays put
  window.renderAt = (u, mode = 'night', key = current.key) => {
    if (key !== current.key) showCalendar(key);
    if ((mode === 'night') !== night) { night = mode === 'night'; applyMode(); }
    homeView();
    step(u, 0);
    composer.render();
    return true;
  };
  window.calendarKeys = calendars.map((c) => c.key);
  window.cityReady = true;
} else {
  const clock = new THREE.Clock();
  let last = 0;
  renderer.setAnimationLoop(() => {
    const t = clock.getElapsedTime(), dt = Math.min(0.1, t - last); last = t;
    step(t / 4, t);
    if (flying) flyStep(dt); else controls.update();
    composer.render();
  });
}
