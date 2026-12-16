// Chockwise 3D airport scene (site_3d.py): our own outlines, roofs, jet bridges, parking lines and planes, drawn
// with three.js. Reads the live map's file (gates, areas, lines) and the illustrated map's drawing (runways, roofs,
// bridges, planes). Planes are airline and size only, in the airline's colours and a simple tail design (LIVERY):
// no flight, tail number or time.
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {ShaderPass} from 'three/addons/postprocessing/ShaderPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {HorizontalTiltShiftShader} from 'three/addons/shaders/HorizontalTiltShiftShader.js';
import {VerticalTiltShiftShader} from 'three/addons/shaders/VerticalTiltShiftShader.js';

const box = document.getElementById('scene3d');
const cfg = JSON.parse(box.dataset.cfg);
const [D, A, R, OURS, DAY0] = await Promise.all([fetch(cfg.map).then(r => r.json()), fetch(cfg.art).then(r => r.json()),
  cfg.area ? fetch(cfg.area).then(r => r.json()).catch(() => null) : null,   // R: the area round it (site_3d_area.py)
  cfg.lines ? fetch(cfg.lines).then(r => r.json()).catch(() => ({})) : {},   // our lead-in lines: gate -> nose, tail
  cfg.day ? fetch(cfg.day).then(r => r.json()).catch(() => null) : null]);   // one real past day to replay (site_3d_day.py)

// live planes (Todd, Dec 15, 2026: '3D SAN public', and the admin LIVE page at LAS in 3D): cfg.live = the app's feed
// (live3d.py, from the FAA's SWIM feed); answering and not stale = the real planes replace the made-up ones, every jet
// bridge pulled back (the drawing's bridges were laid out for its own planes). Not answering = the made-up planes.
let LIVE0 = null;
if (cfg.live) {
  try {
    const r = await fetch(cfg.live, {cache: 'no-store', credentials: 'same-origin'});
    const j = r.ok ? await r.json() : null;
    if (j && Array.isArray(j.planes) && !j.stale) LIVE0 = j;
  } catch (e) { LIVE0 = null; }
}
// a real past day replayed (Todd, Dec 15, 2026: every airport in 3D, 'simulate flights based on some past day ...
// like an advanced gate replay but it looks like a working airport'): the planes at the gates and the order they come
// and go are that day's (site_3d_day.py: gate, in, out, airline, size), played sped up by MOVES below; the drawing's
// own parked planes are not used. Live planes, where the page has them, come first.
const DAY = !LIVE0 && DAY0 && Array.isArray(DAY0.stays) && DAY0.stays.length ? DAY0 : null;
if (LIVE0 || DAY) {
  A.planes = [];
  (A.bridges || []).forEach(b => {
    if (!b[4]) return;
    const hinged = b.length > 6, fx = hinged ? b[5] : b[0], fy = hinged ? b[6] : b[1];
    b[2] = fx + (b[2] - fx) * 0.55; b[3] = fy + (b[3] - fy) * 0.55; b[4] = 0;
  });
}

// --- a flat frame in metres: x east, z south (three.js: y up) ---------------------------------------------------
const gl = D.gates.filter(g => g.at).map(g => g.at);
const lat0 = gl.reduce((s, p) => s + p[0], 0) / gl.length, lon0 = gl.reduce((s, p) => s + p[1], 0) / gl.length;
const KX = 111320 * Math.cos(lat0 * Math.PI / 180), KY = 110540;
const E = p => (p[1] - lon0) * KX, N = p => (p[0] - lat0) * KY;

// --- our lead-in lines (Todd's parking lines, Dec 14, 2026): each plane parked at a gate that has one stands on it,
// nose wheel on its nose end, straight along it (the drawing file's planes follow OpenStreetMap's lines, angled at
// some gates and missing at others); its jet bridge's far end goes with the plane's door
const LEAD = {};
Object.entries(OURS || {}).forEach(([g, v]) => {
  const n = [E([v[0], v[1]]), N([v[0], v[1]])], t = [E([v[2], v[3]]), N([v[2], v[3]])], L = Math.hypot(t[0] - n[0], t[1] - n[1]);
  if (L > 4) LEAD[g] = {n, t, u: [(t[0] - n[0]) / L, (t[1] - n[1]) / L], L};   // east/north metres; u = nose -> tail
});
(() => {
  const toLL = (e, n) => [lat0 + n / KY, lon0 + e / KX];
  const pose = p => { const h = p[2] * Math.PI / 180; return {c: [E(p), N(p)], f: [Math.sin(h), Math.cos(h)], r: [Math.cos(h), -Math.sin(h)]}; };
  const used = new Set();
  (A.planes || []).forEach(p => {
    const ln = LEAD[String(p[6])]; if (!ln) return;
    const o = pose(p), Ln = p[4];
    const c = [ln.n[0] + ln.u[0] * Ln * 0.4, ln.n[1] + ln.u[1] * Ln * 0.4];   // nose wheel ~a tenth of the length behind the nose
    const h = (Math.atan2(-ln.u[0], -ln.u[1]) * 180 / Math.PI + 360) % 360;
    // its bridge: the far end nearest the plane as it was, kept at the same place on the plane
    let bi = -1, bd = Ln / 2 + 8;
    (A.bridges || []).forEach((b, i) => { if (used.has(i)) return; const d = Math.hypot(E([b[2], b[3]]) - o.c[0], N([b[2], b[3]]) - o.c[1]); if (d < bd) { bd = d; bi = i; } });
    const [la, lo] = toLL(c[0], c[1]); p[0] = la; p[1] = lo; p[2] = h;
    if (bi < 0) return;
    used.add(bi);
    const b = A.bridges[bi], ex = E([b[2], b[3]]) - o.c[0], ey = N([b[2], b[3]]) - o.c[1];
    const al = ex * o.f[0] + ey * o.f[1], ac = ex * o.r[0] + ey * o.r[1], q = pose(p);
    const ne = [q.c[0] + q.f[0] * al + q.r[0] * ac, q.c[1] + q.f[1] * al + q.r[1] * ac];
    const de = ne[0] - E([b[2], b[3]]), dn = ne[1] - N([b[2], b[3]]);
    [b[2], b[3]] = toLL(ne[0], ne[1]);
    if (b.length > 6) { const hx = E([b[5], b[6]]) + de, hy = N([b[5], b[6]]) + dn; [b[5], b[6]] = toLL(hx, hy); }
  });
})();

// --- seeded random, so the scene is the same every visit --------------------------------------------------------
let seed = 20261214;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

// --- textures drawn on canvases: no image files --------------------------------------------------------------
function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  return t;
}
function grime(base, spots, dark, light, streaks) {
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < spots; i++) {   // fine grain
      g.fillStyle = rnd() < 0.5 ? dark : light; g.globalAlpha = 0.05 + rnd() * 0.08;
      g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2);
    }
    for (let i = 0; i < streaks; i++) {  // stains and patches
      g.globalAlpha = 0.03 + rnd() * 0.05; g.fillStyle = dark;
      g.beginPath(); g.ellipse(rnd() * w, rnd() * h, 10 + rnd() * 60, 6 + rnd() * 30, rnd() * 3, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
  }, true);
}
// concrete: light, fine grain, faint stains, and the slab joints every 6.25 m (Todd, Dec 14, 2026, SAN from above:
// 'most ramps are concrete'; taxiways too)
function concrete(base, dark, light) {
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 14000; i++) { g.fillStyle = rnd() < 0.5 ? dark : light; g.globalAlpha = 0.05 + rnd() * 0.07;
      g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2); }
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {   // slabs a shade apart
      g.globalAlpha = rnd() * 0.06; g.fillStyle = rnd() < 0.5 ? dark : light; g.fillRect(i * 64, j * 64, 64, 64); }
    for (let i = 0; i < 70; i++) { g.globalAlpha = 0.03 + rnd() * 0.05; g.fillStyle = dark;
      g.beginPath(); g.ellipse(rnd() * w, rnd() * h, 8 + rnd() * 50, 5 + rnd() * 25, rnd() * 3, 0, 7); g.fill(); }
    g.globalAlpha = 0.22; g.strokeStyle = dark; g.lineWidth = 1;
    for (let k = 0; k <= 512; k += 64) { g.beginPath(); g.moveTo(k + 0.5, 0); g.lineTo(k + 0.5, h); g.moveTo(0, k + 0.5); g.lineTo(w, k + 0.5); g.stroke(); }
    g.globalAlpha = 1;
  }, true);
}
const TEX = {
  grass: grime('#8f9a7b', 9000, '#5d6a4c', '#b7bd9c', 60),
  apron: concrete('#c4c1b8', '#8e8b83', '#e2dfd7'),
  asphalt: grime('#55585c', 14000, '#2f3134', '#7a7d81', 70),
  taxi: concrete('#bdbab1', '#8a877f', '#dcd9d1'),
  roof: grime('#ffffff', 9000, '#8a8a8a', '#ffffff', 50),
};
// the airfield's ground: dry brown dirt in big patches of several browns and a little dry grass (Todd, Dec 14, 2026,
// SFO's photo: 'its not just all green. They have variations of brown')
TEX.dirt = canvasTex(1024, 1024, (g, w, h) => {
  g.fillStyle = '#b8a692'; g.fillRect(0, 0, w, h);   // lighter (Todd, Dec 14, 2026: 'too brown')
  const blot = (cols, n, r0, r1, a0, a1) => { for (let i = 0; i < n; i++) {
    const x = rnd() * w, y = rnd() * h, r = r0 + rnd() * (r1 - r0);
    for (const [dx, dy] of [[0, 0], [w, 0], [-w, 0], [0, h], [0, -h]]) {   // wrapped, so the tile repeats seamlessly
      const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r), c = cols[Math.floor(rnd() * cols.length)];
      gr.addColorStop(0, c); gr.addColorStop(1, c.slice(0, 7) + '00'); g.globalAlpha = a0 + rnd() * (a1 - a0);
      g.fillStyle = gr; g.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
    } } };
  blot(['#c4b19c', '#a2907e', '#bcae9e', '#ad9a87', '#cdbba7'], 90, 60, 220, 0.35, 0.7);
  blot(['#b0ab92', '#a19c84'], 25, 40, 140, 0.2, 0.4);   // dry grass
  blot(['#978573', '#d3c3b1'], 400, 6, 30, 0.2, 0.45);
  for (let i = 0; i < 30000; i++) { g.globalAlpha = 0.06 + rnd() * 0.08; g.fillStyle = rnd() < 0.5 ? '#8c7a69' : '#ddcfbf';
    g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2); }
  g.globalAlpha = 1;
}, true);
TEX.dirt.repeat.set(1 / 420, 1 / 420);
TEX.shoulder = grime('#aba79d', 12000, '#7d796f', '#c6c2b8', 50); TEX.shoulder.repeat.set(1 / 50, 1 / 50);
TEX.grass.repeat.set(1 / 120, 1 / 120); TEX.apron.repeat.set(1 / 60, 1 / 60);
TEX.asphalt.repeat.set(1 / 50, 1 / 50); TEX.taxi.repeat.set(1 / 50, 1 / 50); TEX.roof.repeat.set(1 / 40, 1 / 40);

// a terminal wall: concrete base, a band of glass with mullions, concrete top
const FACADE = canvasTex(64, 128, (g, w, h) => {
  g.fillStyle = '#c9c4b8'; g.fillRect(0, 0, w, h);
  const gr = g.createLinearGradient(0, h * 0.18, 0, h * 0.78);
  gr.addColorStop(0, '#5f8f99'); gr.addColorStop(0.5, '#2f5560'); gr.addColorStop(1, '#22414b');
  g.fillStyle = gr; g.fillRect(0, h * 0.18, w, h * 0.6);
  g.fillStyle = '#9aa3a6'; g.fillRect(0, h * 0.18, 3, h * 0.6); g.fillRect(0, h * 0.47, w, 2);
  g.fillStyle = '#e6e2d8'; g.fillRect(0, h * 0.16, w, 3); g.fillRect(0, h * 0.78, w, 3);
}, true);

// --- the scene ------------------------------------------------------------------------------------------------
const W = () => box.clientWidth, H = () => box.clientHeight;
const renderer = new THREE.WebGLRenderer({antialias: true});
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
renderer.setSize(W(), H());
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
box.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#c9d3da');
scene.fog = new THREE.Fog('#c9d3da', 2500, 9000);
const camera = new THREE.PerspectiveCamera(32, W() / H(), 2, 30000);

scene.add(new THREE.HemisphereLight('#eef3f7', '#6f6a5e', 1.25));
const sun = new THREE.DirectionalLight('#fff3df', 2.6);
scene.add(sun, sun.target);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.6; sun.shadow.radius = 3;

// ground layers drawn in order (no z-fighting): each flat layer goes on top of the one before
let order = 0;
function flatMat(o) {
  return new THREE.MeshStandardMaterial(Object.assign({roughness: 0.95, metalness: 0, depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1}, o));
}
function shapeOf(ring) {
  const s = new THREE.Shape(); ring.forEach((p, i) => i ? s.lineTo(E(p), N(p)) : s.moveTo(E(p), N(p))); return s;
}
function flat(rings, mat, y) {
  const geo = new THREE.ShapeGeometry(rings.map(shapeOf)); geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, mat); m.position.y = y || 0; m.receiveShadow = true; m.renderOrder = order++;
  scene.add(m); return m;
}
function ribbon(lines, width, mat, y, joints) {   // lines of [lat, lon] as flat strips `width` metres wide
  const pos = [], idx = [];
  lines.forEach(pts => {
    const P = pts.map(p => [E(p), N(p)]);
    for (let i = 0; i < P.length - 1; i++) {
      const [ax, ay] = P[i], [bx, by] = P[i + 1], dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy);
      if (!l) continue;
      const ox = -dy / l * width / 2, oy = dx / l * width / 2, ex = width >= 1 ? 0 : dx / l * width / 2, ey = width >= 1 ? 0 : dy / l * width / 2, b = pos.length / 3;
      pos.push(ax + ox - ex, 0, -(ay + oy - ey), ax - ox - ex, 0, -(ay - oy - ey), bx + ox + ex, 0, -(by + oy + ey), bx - ox + ex, 0, -(by - oy + ey));
      idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
    if (width >= 1) P.forEach(([x, y]) => {   // a round joint at every point, so wide strips don't show saw-teeth
      const c = pos.length / 3, n = joints || 16; pos.push(x, 0, -y);
      for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2; pos.push(x + Math.cos(a) * width / 2, 0, -(y + Math.sin(a) * width / 2)); }
      for (let k = 0; k < n; k++) idx.push(c, c + 1 + (k + 1) % n, c + 1 + k);
    });
  });
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx); geo.computeVertexNormals();
  const uv = []; for (let i = 0; i < pos.length; i += 3) uv.push(pos[i], -pos[i + 2]);
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const m = new THREE.Mesh(geo, mat); m.position.y = y || 0; m.receiveShadow = true; m.renderOrder = order++;
  scene.add(m); return m;
}

// everything we know about, to size the ground and the shadow box
const all = [];
D.areas.forEach(a => a[1].forEach(p => all.push([E(p), N(p)])));
const xs = all.map(p => p[0]), ys = all.map(p => p[1]);
const bx0 = Math.min(...xs), bx1 = Math.max(...xs), by0 = Math.min(...ys), by1 = Math.max(...ys);
const span = Math.max(bx1 - bx0, by1 - by0);

const grass = new THREE.Mesh(new THREE.PlaneGeometry(span * 6, span * 6), flatMat({map: TEX.dirt, color: '#ffffff'}));
grass.rotation.x = -Math.PI / 2; grass.position.set((bx0 + bx1) / 2, 0, -(by0 + by1) / 2);
grass.geometry.attributes.uv.array.forEach((v, i, a) => { a[i] = v * span * 6; });
grass.receiveShadow = true; grass.renderOrder = order++; scene.add(grass);

// lights that come on at night (the time of day section draws them): windows and street lamps round the airport
const nightPts = {city: [], street: []};

// --- the area round the airport: land, water, parks, roads, rail, piers and buildings (OpenStreetMap) ---------
let parks = [], trees3d = null, fieldRims = [];
if (R) {
  const kx = 111320 * Math.cos(R.origin[0] * Math.PI / 180);
  const dec = (a, from) => {   // [x0, y0, dx, dy, ...] metres from R.origin -> [[lat, lon] ...]
    const out = []; let x = 0, y = 0;
    for (let i = from || 0; i < a.length; i += 2) { x += a[i]; y += a[i + 1]; out.push([R.origin[0] + y / 110540, R.origin[1] + x / kx]); }
    return out;
  };
  grass.material = flatMat({map: grime('#cbc6bb', 14000, '#8e8a80', '#e4e0d6', 90), color: '#ffffff'});
  grass.material.map.repeat.set(1 / 70, 1 / 70);
  grass.material.map.wrapS = grass.material.map.wrapT = THREE.RepeatWrapping;
  grass.geometry.attributes.uv.needsUpdate = true;
  const rings = k => (R[k] || []).map(a => dec(a));
  const parkTex = grime('#93a173', 9000, '#5f6d48', '#b5bf94', 60); parkTex.repeat.set(1 / 80, 1 / 80);
  const treeTex = grime('#5e7046', 12000, '#3a4a2a', '#7d8e5d', 140); treeTex.repeat.set(1 / 40, 1 / 40);
  const sandTex = grime('#e1d3b0', 8000, '#b9a985', '#efe5cc', 30); sandTex.repeat.set(1 / 60, 1 / 60);
  const lotTex = grime('#8a8c8e', 12000, '#5d5f62', '#a9abad', 60); lotTex.repeat.set(1 / 40, 1 / 40);
  const waterMat = flatMat({color: '#5b8fae', roughness: 0.25, metalness: 0.15});
  if (R.land.length) flat(rings('land'), flatMat({color: '#c4bfb4'}));
  if (R.green.length) {   // grass inside the airfield is drawn as its brown dirt, parks round about stay green
    const pad = 300, inField = ring => { const x = ring.reduce((t, p) => t + E(p), 0) / ring.length, y = ring.reduce((t, p) => t + N(p), 0) / ring.length;
      return x > bx0 - pad && x < bx1 + pad && y > by0 - pad && y < by1 + pad; };
    const gr = rings('green'), field = gr.filter(inField), park = gr.filter(r => !inField(r));
    if (park.length) flat(park, flatMat({map: parkTex}));
    if (field.length) {   // the grass islands between the taxiways and runway: dark, with a green rim (SAN from above)
      const isle = grime('#5d6058', 12000, '#3f423c', '#7a7d72', 80); isle.repeat.set(1 / 60, 1 / 60);
      flat(field, flatMat({map: isle}));
      fieldRims = field.map(r => r.concat([r[0]]));   // drawn over the taxiway shoulders, below
    }
    parks = park;
  }
  if (R.trees.length) flat(rings('trees'), flatMat({map: treeTex}));
  // 3D trees (Dec 14, 2026): round canopies close together over wooded areas, scattered in the parks, about a quarter
  // of them palms (San Diego); placed by the seeded random, so the same every visit
  {
    const inPoly = (P, x, y) => { let k = false;
      for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j];
        if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) k = !k; } return k; };
    const T = [], CAP = 14000;
    const scatter = (ring, per) => {
      const P = ring.map(p => [E(p), N(p)]); let a = 0, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      P.forEach(([x, y], i) => { const [u, v] = P[(i + 1) % P.length]; a += x * v - u * y;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); });
      const n = Math.min(400, Math.round(Math.abs(a) / 2 / per));
      for (let k = 0, tries = 0; k < n && tries < n * 4 && T.length < CAP; tries++) {
        const x = x0 + rnd() * (x1 - x0), y = y0 + rnd() * (y1 - y0);
        if (inPoly(P, x, y)) { T.push([x, y]); k++; }
      }
    };
    const mx = (bx0 + bx1) / 2, my = (by0 + by1) / 2, far = r => Math.hypot(E(r[0]) - mx, N(r[0]) - my);
    const near = rs => rs.slice().sort((a, b) => far(a) - far(b));   // nearest the airport first, until the cap
    near(rings('trees')).forEach(r => scatter(r, 70));
    near(parks).forEach(r => scatter(r, 450));
    if (T.length) {
      const palm = T.map(() => rnd() < 0.25), nP = palm.filter(Boolean).length, nR = T.length - nP;
      const leaf = new THREE.MeshStandardMaterial({color: '#ffffff', roughness: 0.95}), bark = new THREE.MeshStandardMaterial({color: '#6b5844', roughness: 1});
      const crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), leaf, T.length);
      const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.34, 1, 6), bark, T.length);
      const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), Sc = new THREE.Vector3(), C = new THREE.Color();
      const greens = ['#4f6b3a', '#5d7a42', '#41592f', '#6a8448', '#55703c'];
      T.forEach(([x, y], i) => {
        const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6.28);
        if (palm[i]) {
          const h = 9 + rnd() * 6, r = 2.6 + rnd() * 1.2;
          M.compose(V.set(x, h / 2, -y), Q.identity(), Sc.set(0.8, h, 0.8)); trunk.setMatrixAt(i, M);
          M.compose(V.set(x, h, -y), turn, Sc.set(r, r * 0.45, r)); crown.setMatrixAt(i, M);
          C.set('#5f7d3d');
        } else {
          const r = 2.6 + rnd() * 3, h = r * (0.8 + rnd() * 0.5);
          M.compose(V.set(x, h * 0.45, -y), Q.identity(), Sc.set(1.3, h * 0.9, 1.3)); trunk.setMatrixAt(i, M);
          M.compose(V.set(x, h * 0.9 + r * 0.55, -y), turn, Sc.set(r, r * 0.85, r)); crown.setMatrixAt(i, M);
          C.set(greens[Math.floor(rnd() * greens.length)]);
        }
        C.offsetHSL(0, 0, (rnd() - 0.5) * 0.06); crown.setColorAt(i, C);
      });
      crown.castShadow = trunk.castShadow = true; crown.receiveShadow = true;
      scene.add(trunk, crown); trees3d = {count: T.length, palms: nP, round: nR};
    }
  }
  if (R.sand.length) flat(rings('sand'), flatMat({map: sandTex}));
  if (R.water.length) flat(rings('water'), waterMat);
  if (R.parking.length) flat(rings('parking'), flatMat({map: lotTex}));
  if (R.pier.length) flat(rings('pier'), flatMat({color: '#d2cdc2'}));
  ribbon((R.piers || []).map(a => dec(a)), 5, flatMat({color: '#d2cdc2'}), 0, 6);
  const road = flatMat({map: TEX.asphalt}), kerb = flatMat({color: '#9d9a92'});
  const RW = {m: 22, p: 15, t: 11, r: 8, l: 8, s: 5, f: 5};
  ['s', 'f', 'r', 'l', 't', 'p', 'm'].forEach(k => {
    const ls = (R.roads[k] || []).map(a => dec(a)); if (!ls.length) return;
    ribbon(ls, RW[k] + 1.6, kerb, 0, 6); ribbon(ls, RW[k], road, 0, 6);
    if ('mptrs'.includes(k)) ls.forEach(l => {   // a street lamp every ~38 m along the bigger roads
      let carry = 0;
      for (let i = 0; i < l.length - 1; i++) {
        const ax = E(l[i]), ay = N(l[i]), bx = E(l[i + 1]), by = N(l[i + 1]), d = Math.hypot(bx - ax, by - ay);
        for (let s = 38 - carry; s < d; s += 38) nightPts.street.push(ax + (bx - ax) * s / d, 9, -(ay + (by - ay) * s / d));
        carry = (carry + d) % 38;
      }
    });
  });
  ['m', 'p'].forEach(k => ribbon((R.roads[k] || []).map(a => dec(a)), 0.25, flatMat({color: '#efeee8'}), 0, 3));
  ribbon((R.rail || []).map(a => dec(a)), 3.2, flatMat({color: '#7b746a'}), 0, 6);
  // buildings: one mesh for every wall and roof, tones varied a little per building
  const pos = [], col = [], tones = ['#e8e3d8', '#d9d4c9', '#ece9e2', '#cfc8ba', '#e2ddd3', '#c7c2b8', '#efe6d6', '#d6d9db'];
  const tc = new THREE.Color(), roofC = new THREE.Color();
  R.buildings.forEach(b => {
    const h = b[0], ring = dec(b, 1).map(p => [E(p), N(p)]); if (ring.length < 3) return;
    tc.set(tones[Math.floor(rnd() * tones.length)]); roofC.copy(tc).multiplyScalar(0.86);
    const wall = tc.clone().multiplyScalar(0.93);
    const mx = ring.reduce((s, p) => s + p[0], 0) / ring.length, my = ring.reduce((s, p) => s + p[1], 0) / ring.length;
    const floors = Math.min(12, Math.floor(h / 3.3));
    for (let i = 0; i < ring.length; i++) {
      const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % ring.length];
      pos.push(ax, 0, -ay, bx, 0, -by, bx, h, -by, ax, 0, -ay, bx, h, -by, ax, h, -ay);
      for (let k = 0; k < 6; k++) col.push(wall.r, wall.g, wall.b);
      const el = Math.hypot(bx - ax, by - ay);   // lit windows: a few on each wall, on random floors
      if (floors && el > 6 && nightPts.city.length < 180000) {
        const n = Math.min(4, Math.round(el / 9) * Math.min(floors, 3));
        for (let k = 0; k < n; k++) {
          if (rnd() < 0.45) continue;
          const t = rnd(), px = ax + (bx - ax) * t, py = ay + (by - ay) * t, ox = px - mx, oy = py - my, ol = Math.hypot(ox, oy) || 1;
          nightPts.city.push(px + ox / ol * 0.5, 1.8 + Math.floor(rnd() * floors) * 3.3, -(py + oy / ol * 0.5));
        }
      }
    }
    const tri = THREE.ShapeUtils.triangulateShape(ring.map(([x, y]) => new THREE.Vector2(x, y)), []);
    tri.forEach(t => t.forEach(k => { const [x, y] = ring[k]; pos.push(x, h, -y); col.push(roofC.r, roofC.g, roofC.b); }));
  });
  const bg = new THREE.BufferGeometry();
  bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); bg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  bg.computeVertexNormals();
  const bm = new THREE.Mesh(bg, new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.85, side: THREE.DoubleSide, flatShading: true}));
  bm.castShadow = true; bm.receiveShadow = true; scene.add(bm);
  const cr = document.getElementById('credit'); if (cr) cr.textContent = 'Surroundings ' + R.credit;
}

const apronMat = flatMat({map: TEX.apron}), taxiMat = flatMat({map: TEX.taxi}), rwMat = flatMat({map: TEX.asphalt});
const white = flatMat({color: '#f2f1ec', roughness: 0.7}), yellow = flatMat({color: '#e2b322', roughness: 0.7});
// the yellow paint shows up at night (Todd, Dec 15, 2026: 'more visible in night mode'), as it does under the
// floodlights and taxi lights; sky() turns its glow up with the dark
yellow.emissive = new THREE.Color('#e2b322'); yellow.emissiveIntensity = 0;
const groundNumMats = [];
const darkEdge = flatMat({color: '#a19e95'}), shoulderMat = flatMat({map: TEX.shoulder});
// shoulders: a lighter paved strip either side of every taxiway and runway, under the aprons
const rwCentre = r => {   // a runway's outline -> its centre line [[lat, lon], [lat, lon]] and its width in metres
  const P = r.b; if (!P || P.length < 4) return null;
  const d = (a, b) => Math.hypot(E(a) - E(b), N(a) - N(b)), mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const [a, b, c, e] = P; return d(a, b) < d(b, c) ? {l: [mid(a, b), mid(c, e)], w: d(a, b)} : {l: [mid(b, c), mid(e, a)], w: d(b, c)};
};
// on a runway (scene x, z): within half its width + 5 m of its centre line, between its ends (the live planes' lights)
const RW_LINES = (A.runways || []).map(rwCentre).filter(Boolean).map(c => ({a: [E(c.l[0]), -N(c.l[0])], b: [E(c.l[1]), -N(c.l[1])], w: c.w}));
function onRunway3(x, z) {
  return RW_LINES.some(({a, b, w}) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
    const t = ((x - a[0]) * dx + (z - a[1]) * dz) / l, c = Math.abs((x - a[0]) * dz - (z - a[1]) * dx) / l;
    return t > -30 && t < l + 30 && c < w / 2 + 5; });
}
// a green rim where the pavement's shoulders meet the grass (SAN from above, Todd, Dec 14, 2026), drawn under them
const rimMat = flatMat({color: '#4f8a78'});
A.runways.map(rwCentre).filter(Boolean).forEach(c => ribbon([c.l], c.w + 21, rimMat, 0, 4));
ribbon(D.lines.filter(l => l[0] === 'w').map(l => l[1]), 42, rimMat, 0, 12);
A.runways.map(rwCentre).filter(Boolean).forEach(c => ribbon([c.l], c.w + 15, shoulderMat, 0, 4));
ribbon(D.lines.filter(l => l[0] === 'w').map(l => l[1]), 36, shoulderMat, 0, 12);
flat(D.areas.filter(a => a[0] === 'a').map(a => a[1]), apronMat);
flat(D.areas.filter(a => a[0] === 'w').map(a => a[1]), taxiMat);
const taxi = D.lines.filter(l => l[0] === 'w').map(l => l[1]);
ribbon(taxi, 23.5, darkEdge); ribbon(taxi, 22, taxiMat);
flat(A.runways.map(r => r.b), rwMat);
const rwm = []; A.runways.forEach(r => r.m.forEach(m => rwm.push(m)));
if (rwm.length) flat(rwm, white);
// the yellow centre lines drawn round each bend (Todd, Dec 14, 2026: OpenStreetMap's lines are straight pieces):
// a point every 2 m, then each moved to the average of the points within `reach` metres either way (twice);
// the window shrinks toward the ends, so the ends stay put and lines still meet at junctions
const curvy = (l, reach) => {
  if (l.length < 3) return l;
  const P = l.map(p => [E(p), N(p)]), Q = [P[0]];
  for (let i = 1; i < P.length; i++) {
    const [ax, ay] = P[i - 1], [bx, by] = P[i], d = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(d / 2));
    for (let k = 1; k <= n; k++) Q.push([ax + (bx - ax) * k / n, ay + (by - ay) * k / n]);
  }
  let R = Q; const w = Math.round(reach / 2);
  for (let pass = 0; pass < 2; pass++) {
    R = R.map((q, i) => {
      const h = Math.min(w, i, R.length - 1 - i); if (!h) return q;
      let x = 0, y = 0; for (let k = i - h; k <= i + h; k++) { x += R[k][0]; y += R[k][1]; }
      return [x / (2 * h + 1), y / (2 * h + 1)];
    });
  }
  return R.filter((q, i) => i % 2 === 0 || i === R.length - 1).map(([x, y]) => [lat0 + y / KY, lon0 + x / KX]);
};
ribbon(taxi.map(l => curvy(l, 24)), 0.35, yellow);
{
  const segD = (q, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-9;
    const k = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l2)); return Math.hypot(a[0] + dx * k - q[0], a[1] + dy * k - q[1]); };
  const leads = Object.values(LEAD), en = p => [E(p), N(p)], ll = q => [lat0 + q[1] / KY, lon0 + q[0] / KX];
  // OpenStreetMap's lines only where we have none of our own nearby
  ribbon((A.parking || []).filter(l => !l.some(p => leads.some(o => segD(en(p), o.n, o.t) < 14))).map(l => curvy(l, 8)), 0.3, yellow);
  // ours: from 18 m past the tail (toward the taxiway) to the nose wheel's stop, and a short stop bar across there
  ribbon(leads.map(o => [ll([o.t[0] + o.u[0] * 18, o.t[1] + o.u[1] * 18]), ll(o.n)]), 0.3, yellow);
  ribbon(leads.map(o => [ll([o.n[0] - o.u[1] * 1.6, o.n[1] + o.u[0] * 1.6]), ll([o.n[0] + o.u[1] * 1.6, o.n[1] - o.u[0] * 1.6])]), 0.35, yellow);
}

// hold-short markings, runway numbers and taxiway signs (the drawing file's holds, runway names and taxiway names)
const mxz = (lat, lon, h, a, c) => {   // a point a metres along bearing h and c metres to its right -> [x, z]
  const r = h * Math.PI / 180, ux = Math.sin(r), uy = Math.cos(r), e = E([lat, lon]) + ux * a + uy * c, n = N([lat, lon]) + uy * a - ux * c;
  return [e, -n];
};
{ const pos = [], quad = (H, a0, a1, c0, c1) => {
    const q = [[a0, c0], [a1, c0], [a1, c1], [a0, c1]].map(([a, c]) => mxz(H[0], H[1], H[2], a, c));
    [0, 1, 2, 0, 2, 3].forEach(i => pos.push(q[i][0], 0, q[i][1]));
  };
  const kept = [];
  (A.holds || []).forEach(H => {   // two solid lines on the taxiway side, two dashed on the runway side, across a 22 m taxiway
    const W = 11, [hx, hz] = mxz(H[0], H[1], 0, 0, 0);
    if (kept.some(([x, z]) => Math.hypot(x - hx, z - hz) < 30)) return;   // one where several taxi lines meet
    kept.push([hx, hz]);
    [0.6, 1.8].forEach(a => quad(H, a - 0.3, a + 0.3, -W, W));
    [-0.6, -1.8].forEach(a => { for (let c = -W; c < W; c += 3.6) quad(H, a - 0.3, a + 0.3, c, Math.min(c + 2.4, W)); });
  });
  if (pos.length) {
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, flatMat({color: '#e2b322', roughness: 0.7, side: THREE.DoubleSide})); m.renderOrder = order++; m.receiveShadow = true; scene.add(m);
  }
}
function textTex(text, fg, bg, w, h, weight) {
  return canvasTex(w, h, (g) => {
    if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); } else g.clearRect(0, 0, w, h);
    let fs = h * 0.8; g.font = `${weight || 800} ${fs}px Arial, Helvetica, sans-serif`;
    while (g.measureText(text).width > w * 0.9 && fs > 10) { fs -= 4; g.font = `${weight || 800} ${fs}px Arial, Helvetica, sans-serif`; }
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2 + h * 0.04);
  });
}
A.runways.forEach(r => (r.n || []).forEach(n => {   // the runway's number, 18 m tall, reading for a plane landing on it
  const [x, z] = mxz(n[1], n[2], 0, 0, 0), b = n[3] * Math.PI / 180;
  const tex = textTex(String(n[0]), '#f2f1ec', null, 256, 256, 700);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(18, 18), flatMat({map: tex, transparent: true, depthWrite: false}));
  m.rotation.x = -Math.PI / 2; const gp = new THREE.Group(); gp.add(m); gp.position.set(x, 0, z);
  gp.rotation.y = Math.atan2(-Math.sin(b), Math.cos(b)); m.renderOrder = order++; scene.add(gp);
}));
{ const legMat = new THREE.MeshStandardMaterial({color: '#9aa0a6', roughness: 0.6}), done = [], tsegs = [];
  taxi.forEach(l => { for (let i = 0; i < l.length - 1; i++) tsegs.push([E(l[i]), N(l[i]), E(l[i + 1]), N(l[i + 1])]); });
  (A.names || []).forEach(n => {   // a location sign beside the taxiway: yellow letters on black, on two short legs
    // the taxiway's direction there (the drawing file gives none): its nearest centre-line piece
    let h = n[3], best = 60;
    if (h == null) { const px = E([n[1], n[2]]), py = N([n[1], n[2]]);
      tsegs.forEach(([ax, ay, bx, by]) => { const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy; if (!l2) return;
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)), d = Math.hypot(ax + dx * t - px, ay + dy * t - py);
        if (d < best) { best = d; h = Math.atan2(dx, dy) * 180 / Math.PI; } }); }
    if (h == null) return;
    const [x, z] = mxz(n[1], n[2], h, 0, 22);
    if (done.some(([px, pz]) => Math.hypot(px - x, pz - z) < 60)) return; done.push([x, z]);
    const t = textTex(String(n[0]), '#f2c230', '#16181b', 192, 96), face = new THREE.MeshStandardMaterial({map: t, roughness: 0.6});
    const w = Math.max(1.6, 0.9 * String(n[0]).length + 0.8), sg = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(w, 1.0, 0.25), [legMat, legMat, legMat, legMat, face, face]);
    box.position.y = 1.05; box.castShadow = true; sg.add(box);
    [-w / 3, w / 3].forEach(lx => { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.6, 5), legMat); leg.position.set(lx, 0.3, 0); sg.add(leg); });
    const r = h * Math.PI / 180; sg.position.set(x, 0, z); sg.rotation.y = Math.atan2(Math.sin(r), -Math.cos(r)); scene.add(sg);
  });
}

// --- boxes in a heading's frame: along the heading, across to its right ----------------------------------------
function placeBox(b, along, across, height, y, mat, cast) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(across, height, along), mat);
  m.position.set(E(b), y + height / 2, -N(b)); m.rotation.y = -b[2] * Math.PI / 180;
  m.castShadow = cast !== false; m.receiveShadow = true; scene.add(m); return m;
}

// --- terminals: walls with glass, a roof, a parapet, and the roof's own things ---------------------------------
const T = (A.terminals && A.terminals.length) ? A.terminals : D.areas.filter(a => a[0] === 'T').map(a => [12, a[1]]);
const wallMat = new THREE.MeshStandardMaterial({map: FACADE, roughness: 0.55, metalness: 0.1, side: THREE.DoubleSide});
const parapetMat = new THREE.MeshStandardMaterial({color: '#e4e0d6', roughness: 0.8, side: THREE.DoubleSide});
function walls(ring, y0, y1, mat, u) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length], ax = E(p), az = -N(p), bx = E(q), bz = -N(q);
    const l = Math.hypot(bx - ax, bz - az); if (l < 0.01) continue;
    const b = pos.length / 3;
    pos.push(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y1, az);
    uv.push(0, 0, l / (u || 6), 0, l / (u || 6), 1, 0, 1);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; scene.add(m); return m;
}
function slab(ring, y, mat) {
  const geo = new THREE.ShapeGeometry(shapeOf(ring)); geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, mat); m.position.y = y; m.receiveShadow = true; m.castShadow = true; scene.add(m); return m;
}
const roofBits = {
  plant: new THREE.MeshStandardMaterial({color: '#e9e6df', roughness: 0.8}),
  plantTop: new THREE.MeshStandardMaterial({color: '#d9d6cf', roughness: 0.9}),
  unit: new THREE.MeshStandardMaterial({color: '#c9ccd0', roughness: 0.5, metalness: 0.3}),
  fan: new THREE.MeshStandardMaterial({color: '#4a4f56', roughness: 0.6}),
  solar: new THREE.MeshStandardMaterial({color: '#1d2f4f', roughness: 0.25, metalness: 0.4}),
  spine: new THREE.MeshStandardMaterial({color: '#f4f3ef', roughness: 0.8}),
};
T.forEach((t, i) => {
  const h = t[0], ring = t[1], R0 = (A.roofs || [])[i];
  walls(ring, 0, h, wallMat, 6);
  walls(ring, h, h + 1.1, parapetMat, 6);
  slab(ring, h + 0.05, new THREE.MeshStandardMaterial({map: TEX.roof, color: R0 ? R0.c : '#e8e5de', roughness: 0.9}));
  if (!R0) return;
  (R0.b || []).forEach(r => { walls(r, h, h + 1.8, roofBits.spine, 4); slab(r, h + 1.8, roofBits.spine); });
  (R0.p || []).forEach(b => { placeBox(b, b[3], b[4], b[5], h, roofBits.plant);
    placeBox(b, Math.min(4, b[3] / 3), b[4] - 3, 1.2, h + b[5], roofBits.plantTop); });
  (R0.u || []).forEach(b => { placeBox(b, b[3], b[4], 2.4, h, roofBits.unit);
    const f = new THREE.Mesh(new THREE.CylinderGeometry(Math.min(b[3], b[4]) * 0.3, Math.min(b[3], b[4]) * 0.3, 0.4, 20), roofBits.fan);
    f.position.set(E(b), h + 2.6, -N(b)); scene.add(f); });
  (R0.a || []).forEach(b => placeBox(b, b[3], b[4], 0.35, h + 0.6, roofBits.solar, false));
});

// --- jet bridges -----------------------------------------------------------------------------------------------
const bridgeMat = new THREE.MeshStandardMaterial({color: '#eef0f2', roughness: 0.45, metalness: 0.15});
const ribMat = new THREE.MeshStandardMaterial({color: '#a3aab2', roughness: 0.6});
const legMat = new THREE.MeshStandardMaterial({color: '#4a5059', roughness: 0.7});
const glassMat = new THREE.MeshStandardMaterial({color: '#2c4a63', roughness: 0.2, metalness: 0.5});
const FLOOR = 4.6;
function tunnel(a, b, cab, y0, y1) {
  const ax = E(a), az = -N(a), bx = E(b), bz = -N(b), l = Math.hypot(bx - ax, bz - az);
  if (l < 1) return;
  const g = new THREE.Group(); g.position.set(ax, 0, az); g.rotation.y = Math.atan2(-(bx - ax), -(bz - az)); scene.add(g);
  const tilt = Math.atan2(y0 - y1, l);
  const t = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3, l), bridgeMat);
  t.position.set(0, (y0 + y1) / 2 + 1.5, -l / 2); t.rotation.x = -tilt; t.castShadow = t.receiveShadow = true; g.add(t);
  [l / 3, 2 * l / 3].forEach(s => { const r = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.2, 0.4), ribMat);
    r.position.set(0, y0 + (y1 - y0) * s / l + 1.5, -s); r.rotation.x = -tilt; g.add(r); });
  if (cab) {
    const s = l * 0.68, yy = y0 + (y1 - y0) * s / l;
    [-1.1, 1.1].forEach(x => { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, yy, 8), legMat);
      leg.position.set(x, yy / 2, -s); leg.castShadow = true; g.add(leg); });
    const drive = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.8, 1.6), legMat); drive.position.set(0, 0.5, -s); g.add(drive);
    const c = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.2, 3.2), bridgeMat);
    c.position.set(0, y1 + 1.6, -l + 1.2); c.castShadow = true; g.add(c);
    const w = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.1, 0.2), glassMat); w.position.set(0, y1 + 2.3, -l - 0.45); g.add(w);
  }
  return g;
}
function rotunda(p, y) {
  const r = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 3.6, 24), bridgeMat);
  r.position.set(E(p), y + 1.8, -N(p)); r.castShadow = true; scene.add(r);
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, y, 12), legMat); leg.position.set(E(p), y / 2, -N(p)); scene.add(leg);
}
// with live planes each bridge's moving part (from its hinge, else from the wall) is kept so it can reach a plane's
// door at its gate and pull back when it leaves (Todd, Dec 15, 2026: 'when a plane arrives at a gate the jetbridge
// should attach to it'); BRIDGES[i] = {from, d (pulled-back end), g, cur, y}
const BRIDGES = [];
(A.bridges || []).forEach(b => {
  const a = [b[0], b[1]], d = [b[2], b[3]], doorY = b[4] ? 3.4 : 3.8, hinged = b.length > 6;
  let from = a, g;
  if (hinged) { const hg = [b[5], b[6]]; tunnel(a, hg, false, FLOOR, FLOOR); g = tunnel(hg, d, true, FLOOR, doorY); rotunda(hg, FLOOR); from = hg; }
  else g = tunnel(a, d, true, FLOOR, doorY);
  BRIDGES.push({from, d, g, cur: [E(d), -N(d)], y: doorY});
});
const GATE_BRIDGE = {};   // gate -> index in BRIDGES (set with the gate numbers below)
function dropGroup(g) { if (!g) return; scene.remove(g); g.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
function moveBridge(br, x, z, y) {
  br.cur = [x, z]; br.y = y; dropGroup(br.g);
  br.g = tunnel(br.from, [lat0 - z / KY, lon0 + x / KX], true, FLOOR, y);
}

// --- planes: built from scratch in code, sized by wingspan and length, in the airline's colours -------------------
// One family of shapes for every size: a fuselage with a real nose and an upswept tail cone, swept wings with a kink,
// winglets (raked tips on wide-bodies), engines on pylons, a tail with a dorsal fillet, flap-track fairings, landing
// gear, nav lights, and a painted skin (windows, doors, cockpit glass, belly in the airline's colour). Airline and
// size only: no logos, names or registrations.
// Frame: nose toward -z, x to the right wing, y up; the plane's middle (half its length) at the origin.
const DEG = Math.PI / 180;
function planeKind(S, Ln) {
  if (S > 70) return {f: 7.0, hh: 1.12, wide: true, engines: 4, bottom: 2.6};
  if (S > 64) return {f: 6.4, hh: 1.04, wide: true, engines: 4, bottom: 2.5};
  if (S > 45) return {f: S > 61 ? 6.2 : 5.8, hh: 1.03, wide: true, engines: 2, bottom: 2.3};
  if (S >= 30) return {f: 3.9, hh: 1.02, wide: false, engines: 2, bottom: 1.6};
  return {f: 3.0, hh: 1.02, wide: false, engines: 2, bottom: 1.2};
}
const fuseDia = S => planeKind(S, 0).f;
// sky picture for the planes' reflections only (the ground keeps its own look)
const planeEnv = (() => {
  const es = new THREE.Scene(), geo = new THREE.SphereGeometry(100, 32, 16), col = [];
  const top = new THREE.Color('#7fa6cc'), hor = new THREE.Color('#e9eef2'), gnd = new THREE.Color('#77736a');
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 100, c = y > 0 ? hor.clone().lerp(top, Math.pow(y, 0.6)) : hor.clone().lerp(gnd, Math.min(1, -y * 4));
    col.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  es.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({vertexColors: true, side: THREE.BackSide})));
  const pm = new THREE.PMREMGenerator(renderer), t = pm.fromScene(es, 0.04).texture; pm.dispose();
  return t;
})();
function paint(color, o) {
  return new THREE.MeshStandardMaterial(Object.assign({color, roughness: 0.32, metalness: 0.12, envMap: planeEnv,
    envMapIntensity: 0.9, side: THREE.DoubleSide}, o || {}));
}
const PM = {
  wing: paint('#bcc3cb', {roughness: 0.5, metalness: 0.35}),
  metal: paint('#b9bfc6', {roughness: 0.28, metalness: 0.75}),
  dark: paint('#24282d', {roughness: 0.55, metalness: 0.3}),
  core: paint('#5d636a', {roughness: 0.4, metalness: 0.7}),
  white: paint('#f4f5f5'),
  belly: paint('#c3c8ce', {roughness: 0.4, metalness: 0.3}),
  tire: new THREE.MeshStandardMaterial({color: '#1c1d1f', roughness: 0.9}),
  red: new THREE.MeshBasicMaterial({color: '#ff3a2e'}), green: new THREE.MeshBasicMaterial({color: '#3dff6a'}),
};
const colourMats = {};
function colourMat(c) { return colourMats[c] || (colourMats[c] = paint(c, {roughness: 0.3})); }

// a body of rings: sec(t) -> {z, yc, hh, hw} for t 0 (nose) .. 1 (tail); u = angle from the top, clockwise seen from
// the nose (0 top, .25 right, .5 belly, .75 left); v = t
function bodyGeometry(sec, rings, around) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings, s = sec(t);
    for (let k = 0; k <= around; k++) {
      const a = k / around * Math.PI * 2;
      pos.push(s.hw * Math.sin(a), s.yc + s.hh * Math.cos(a), s.z); uv.push(k / around, t);
    }
  }
  for (let i = 0; i < rings; i++) for (let k = 0; k < around; k++) {
    const a = i * (around + 1) + k, b = a + around + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}
// a wing-like surface through sections [{s, le, c, h, t}] (span position, leading edge z, chord, offset, thickness);
// map(s, h, z) gives the point (wings: x = s, y = h; fins: x = h, y = s)
function surface(secs, map, camber) {
  const M = 28, pos = [], uv = [], idx = [];
  secs.forEach((q, j) => {
    for (let k = 0; k < M; k++) {
      const th = k / M * Math.PI * 2, c = (1 + Math.cos(th)) / 2, side = Math.sin(th) >= 0 ? 1 : -1;
      const yt = 5 * q.t * (0.2969 * Math.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.1036 * c ** 4) * q.c;
      const cam = (camber || 0) * q.c * 4 * c * (1 - c);
      pos.push(...map(q.s, q.h + cam + side * yt, q.le + c * q.c)); uv.push(c, j / (secs.length - 1));
    }
  });
  for (let j = 0; j < secs.length - 1; j++) for (let k = 0; k < M; k++) {
    const a = j * M + k, b = j * M + (k + 1) % M, c = a + M, d = b + M;
    idx.push(a, c, b, b, c, d);
  }
  const last = secs[secs.length - 1], tip = pos.length / 3;   // close the tip
  pos.push(...map(last.s, last.h, last.le + last.c * 0.4)); uv.push(0.4, 1);
  for (let k = 0; k < M; k++) idx.push(tip, (secs.length - 1) * M + k, (secs.length - 1) * M + (k + 1) % M);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}
const wingMap = (s, h, z) => [s, h, z], finMap = (s, h, z) => [h, s, z];

function liveryTex(color, Ln, r, K, LV) {   // LV: lower (belly colour), line (the line above it), sweep false, title {text, color}   // the skin, painted in metres along the body (row = t) and round it (column = u)
  const w = 512, h = 2048, circ = Math.PI * 2 * r;
  const tex = canvasTex(w, h, (g) => {
    const V = m => m / Ln * h, U = m => m / circ * w;   // metres from the nose, metres round from the top
    g.fillStyle = (LV && LV.base) || '#f6f7f7'; g.fillRect(0, 0, w, h);
    // belly in the airline's colour, with a swept cut at the nose and a pinstripe above it on each side
    LV = LV || {}; const low = LV.lower || color, sweep = LV.sweep !== false;
    const b0 = LV.bellyW || 0.27, b1 = 1 - b0, n0 = V(Math.max(2.5, r * 1.1)), n1 = V(r * 3.2), tail = V(Ln * 0.93);
    if (LV.belly !== false) {
    g.fillStyle = low;
    g.beginPath(); g.moveTo(w * 0.5, n0); g.lineTo(w * b1, n1); g.lineTo(w * b1, tail); g.lineTo(w * b0, tail); g.lineTo(w * b0, n1); g.closePath(); g.fill();
    g.fillStyle = '#c8cdd2'; g.fillRect(w * 0.44, n1, w * 0.12, tail - n1);   // grey keel panel underneath
    g.fillStyle = LV.line || color;
    if (LV.pin !== false) [[b0 - 0.025, b0 - 0.017], [b1 + 0.017, b1 + 0.025]].forEach(([a, b]) => g.fillRect(w * a, n1 + V(1.5), w * (b - a), tail - n1 - V(1.5)));
    }
    if (LV.rear) LV.rear(g, V, w, h, Ln);   // the airline's own paint over the rear body
    // a sweep of the colour over the top of the rear body, up into the tail
    const s0 = V(Ln * 0.66), s1 = V(Ln * 0.8);
    g.fillStyle = color;
    if (sweep) {
      g.beginPath(); g.moveTo(0, s1); g.lineTo(w * 0.27, s0 + (s1 - s0) * 0.05); g.lineTo(w * 0.27, h); g.lineTo(0, h); g.fill();
      g.beginPath(); g.moveTo(w, s1); g.lineTo(w * 0.73, s0 + (s1 - s0) * 0.05); g.lineTo(w * 0.73, h); g.lineTo(w, h); g.fill();
    }
    // panel lines, faint
    g.fillStyle = 'rgba(80,90,100,0.10)';
    for (let m = 2; m < Ln - 2; m += 1.9) g.fillRect(0, V(m), w, 1);
    // doors: front and back on both sides, over-wing exits, more doors on wide-bodies
    const doors = K.wide ? [0.11, 0.31, 0.56, 0.84] : [0.105, 0.84], over = K.wide ? [] : (Ln > 42 ? [0.44, 0.49] : [0.45, 0.475]);
    const win = [0.205, 0.795];
    function door(t, tall, wide) {
      win.forEach(uc => {
        const x0 = w * uc - U(tall) * 0.62, y0 = V(t * Ln - wide / 2);
        g.strokeStyle = 'rgba(70,78,86,0.75)'; g.lineWidth = 1.4;
        g.beginPath(); g.roundRect(x0, y0, U(tall), V(wide), 3); g.stroke();
        g.fillStyle = 'rgba(70,78,86,0.55)'; g.fillRect(x0 + U(tall) * 0.12, y0 + V(wide) * 0.5, 2, 5);   // handle
        g.fillStyle = '#2a323b'; g.beginPath(); g.roundRect(x0 + U(tall) * 0.3, y0 + V(wide) * 0.3, U(0.32), V(0.24), 3); g.fill();
      });
    }
    doors.forEach(t => door(t, 1.9, 0.86)); over.forEach(t => door(t, 0.95, 0.52));
    // passenger windows
    const busy = [...doors.map(t => [t * Ln - 0.8, t * Ln + 0.8]), ...over.map(t => [t * Ln - 0.45, t * Ln + 0.45])];
    for (let m = doors[0] * Ln + 1.3; m < doors[doors.length - 1] * Ln - 1.0; m += 0.53) {
      if (busy.some(([a, b]) => m > a && m < b)) continue;
      win.forEach(uc => {
        g.fillStyle = '#1f2833'; g.beginPath(); g.roundRect(w * uc - U(0.17), V(m), U(0.34), V(0.25), 4); g.fill();
        g.fillStyle = 'rgba(160,190,215,0.35)'; g.fillRect(w * uc - U(0.12), V(m) + 1, U(0.1), V(0.08));
      });
    }
    // cockpit glass: three panes a side, the windscreen leaning back over the nose
    const c0 = K.wide ? 2.2 : 1.55, cl = K.wide ? 1.5 : 1.15;
    g.fillStyle = '#18212b';
    [[0.035, 0.088, 0], [0.095, 0.15, 0.12], [0.157, 0.2, 0.32]].forEach(([a, b, back]) => [1, -1].forEach(sd => {
      const xa = w * (sd > 0 ? a : 1 - a), xb = w * (sd > 0 ? b : 1 - b);
      g.beginPath(); g.moveTo(xa, V(c0 + back * cl)); g.lineTo(xb, V(c0 + back * cl + 0.12));
      g.lineTo(xb, V(c0 + cl * (0.75 + back * 0.3))); g.lineTo(xa, V(c0 + cl * (0.8 + back * 0.25))); g.closePath(); g.fill();
    }));
    // radome a touch greyer, tail cone in the colour, APU exhaust dark
    g.fillStyle = 'rgba(150,158,166,0.35)'; g.fillRect(0, 0, w, V(0.9));
    g.fillStyle = sweep ? color : low; g.fillRect(0, tail, w, h - tail);
    if (LV.title) {   // the airline's name along the front of the body on each side, reading nose to tail
      const T = LV.title, mid = (T.at || 0.25) * Ln, kv = h / Ln, ku = w / circ;
      let hm = T.height || r * 0.95;
      if (T.fit) { g.font = T.font || `bold 100px Arial, Helvetica, sans-serif`;   // a long name is painted smaller
        hm = Math.min(hm, Ln * 0.34 * 100 / Math.max(1, g.measureText(T.text).width * 1.12)); }
      [[0.205, 1], [0.795, -1]].forEach(([uc, sd]) => {
        g.setTransform(0, -sd * kv * hm / 100, sd * ku * hm / 100, 0, w * uc, V(mid));
        g.font = T.font || `bold 100px Arial, Helvetica, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
        const txt = T.text.split('').join(String.fromCharCode(8202).repeat(T.space || 1));
        g.fillStyle = T.color; g.fillText(txt, 0, 0);
        if (typeof T.mark === 'function') T.mark(g, -g.measureText(txt).width / 2 - 30);   // the airline's own mark
        else if (T.mark) {   // a small mark before the name (Delta's red widget)
          const x = -g.measureText(txt).width / 2 - 30;
          g.fillStyle = T.mark[0]; g.beginPath(); g.moveTo(x - 80, 34); g.lineTo(x, 34); g.lineTo(x - 40, -36); g.closePath(); g.fill();
          g.fillStyle = T.mark[1]; g.beginPath(); g.moveTo(x - 40, -36); g.lineTo(x, 34); g.lineTo(x - 40, 34); g.closePath(); g.fill();
        }
      });
      g.setTransform(1, 0, 0, 1, 0, 0);
    }
    g.fillStyle = '#3a3f45'; g.fillRect(0, h - V(0.35), w, V(0.35));
  });
  tex.flipY = false; tex.anisotropy = 8;
  return tex;
}

const planeCache = {};
// tail designs (Todd, Dec 14, 2026: 'tail should show logos and not just colors'): simple shapes drawn here in the
// spirit of each airline's fin, never copied artwork. body = the belly, engines and winglets; fin = the fin's ground;
// draw(g, F, L) paints on it, F(a, t) = the point at chord share a and height share t of the fin's visible part (in
// metres), L = its chord half way up
const LIVERY = {
  // grad: the fin's colour from top to root; logo: a tail picture's width (x the chord half way up) and middle F(a, t)
  // United (Todd's colour sheet, Dec 14, 2026): white body, grey lower half under a navy line, blue engines and titles
  UA: {body: '#064596', lower: '#a3a3a4', line: '#000038', sweep: false, title: {text: 'UNITED', color: '#064596', at: 0.27},
    fin: '#1a5fc4', grad: [[0, '#02a6e1'], [0.07, '#02255a'], [0.5, '#1f4a8e'], [1, '#315ea1']], logo: {w: 2.3, a: 0.6, t: 0.2}, draw(g, F, L) {   // a globe
    const [x, y] = F(0.5, 0.52), r = L * 0.36;
    const gr = g.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
    gr.addColorStop(0, '#5f9be0'); gr.addColorStop(1, '#1d4f9c');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    g.save(); g.beginPath(); g.arc(x, y, r, 0, 7); g.clip();
    g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = r * 0.07;
    for (const k of [0.3, 0.62, 0.9]) { g.beginPath(); g.ellipse(x, y, r * k, r, 0, 0, 7); g.stroke(); }
    for (const k of [-0.6, -0.2, 0.2, 0.6]) { g.beginPath(); g.moveTo(x - r, y + k * r); g.lineTo(x + r, y + k * r); g.stroke(); }
    g.restore();
  }},
  // American (Todd, Dec 15, 2026, its side view): a silver body with no belly colour, 'American' in dark grey after its
  // red and blue flight symbol, grey engines; the fin in red and blue stripes with white between, rising to the back,
  // blue at the top
  AA: {body: '#b9c1c8', base: '#d3d8dc', lower: '#c9cfd4', belly: false, sweep: false, pin: false, engine: '#bcc3c9',
    title: {text: 'American', color: '#3b4a57', at: 0.25, height: 1.05, font: '600 100px Arial, Helvetica, sans-serif', space: 1,
      mark(g, x) {   // the flight symbol: a blue slash over a red one, leaning forward
        const bar = (y0, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(x - 70, y0 + 22); g.lineTo(x - 52, y0 + 22);
          g.lineTo(x - 10, y0 - 22); g.lineTo(x - 28, y0 - 22); g.closePath(); g.fill(); };
        bar(-14, '#0078d2'); bar(22, '#c30019');
      }},
    fin: '#f4f6f7', draw(g, F) {
    const band = (t0, t1, col) => { g.fillStyle = col; const p = [F(-0.3, t0 - 0.1), F(1.3, t0 + 0.16), F(1.3, t1 + 0.16), F(-0.3, t1 - 0.1)];
      g.beginPath(); g.moveTo(...p[0]); p.slice(1).forEach(q => g.lineTo(...q)); g.fill(); };
    for (let i = 0; i < 12; i++) { const t = 1.05 - i * 0.092; band(t - 0.052, t, i < 5 ? '#0078d2' : '#c30019'); }
  }},
  // Delta (Todd, Dec 15, 2026, its side view): a narrower navy belly with no pinstripe, 'DELTA' in navy with the red
  // widget ahead of the wing
  DL: {body: '#0b1f4b', fin: '#0b1f4b', bellyW: 0.33, pin: false,
    title: {text: 'DELTA', color: '#0b1f4b', at: 0.22, height: 1.2, space: 4, mark: ['#e01933', '#9b0a23']},
    draw(g, F) {   // the red widget across a navy fin, a navy band down through it
    const poly = (pts, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(...pts[0]); pts.slice(1).forEach(q => g.lineTo(...q)); g.closePath(); g.fill(); };
    const lerp = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
    const B1 = F(-0.7, 0.86), B2 = F(1.3, 0.62), Ap = F(0.55, -0.45), M = lerp(B1, B2, 0.5);
    poly([B1, M, Ap], '#e3132c'); poly([M, B2, Ap], '#a3162f');
    g.save(); g.beginPath(); g.moveTo(...B1); g.lineTo(...B2); g.lineTo(...Ap); g.closePath(); g.clip();
    const T1 = lerp(B1, B2, 0.3), T2 = lerp(B1, B2, 0.38), d = [Ap[0] - B1[0] + (B2[0] - B1[0]) * 0.12, Ap[1] - B1[1] + (B2[1] - B1[1]) * 0.12];
    poly([T1, T2, [T2[0] + d[0], T2[1] + d[1]], [T1[0] + d[0], T1[1] + d[1]]], '#0b1f4b');
    g.restore();
  }},
  WN: {body: '#304cb2', fin: '#304cb2', words: true, draw(g, F, L, mir) {   // red and orange stripes rising to the back, SOUTHWEST above them
    const band = (t0, t1, col) => { g.fillStyle = col; const p = [F(-0.3, t0 - 0.12), F(1.3, t0 + 0.5), F(1.3, t1 + 0.5), F(-0.3, t1 - 0.12)];
      g.beginPath(); g.moveTo(...p[0]); p.slice(1).forEach(q => g.lineTo(...q)); g.fill(); };
    band(0.12, 0.3, '#e21836'); band(-0.02, 0.12, '#f5821f'); band(-0.4, -0.02, '#304cb2');
    const a = F(0.05, 0.36), b = F(0.95, 0.72), ang = Math.atan2(b[1] - a[1], b[0] - a[0]), c = F(0.42, 0.5);
    const fs = L * 0.27;
    g.save(); g.translate(c[0], c[1]); g.rotate(ang); if (mir) g.scale(-1, 1);
    g.font = `italic 900 ${fs}px Arial, Helvetica, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    let w = g.measureText('SOUTHWEST').width; if (w > L * 1.25) { g.font = `italic 900 ${fs * L * 1.25 / w}px Arial, Helvetica, sans-serif`; }
    g.fillStyle = '#ffbf27'; g.fillText('SOUTHWEST', 0, 0);
    g.restore();
  }},
  // Alaska (Todd, Dec 15, 2026, its colour sheet): a white body, grey engines, 'Alaska' in dark blue script ahead of
  // the wing, and bands of grey, green, light blue and medium blue sweeping up the rear body into the dark blue tail
  AS: {body: '#00416a', fin: '#00416a', engine: '#c7c7c7', belly: false, sweep: false,
    title: {text: 'Alaska', color: '#00416a', at: 0.24, font: 'italic bold 100px Georgia, "Times New Roman", serif'},
    rear(g, V, w, h, Ln) {
      const t0 = Ln * 0.64, t1 = Ln * 0.87;   // the bands' front edge: low on the belly, up to the top further back
      [[0, '#c7c7c7'], [0.35, '#b3d57e'], [0.85, '#48a9c5'], [1.45, '#2774ae'], [2.2, '#00416a']].forEach(([d, c]) => {
        g.fillStyle = c;
        [[0, 0.5], [1, 0.5]].forEach(([top, bot]) => {   // each side: from the top line (u 0 or 1) round to the belly (u 0.5)
          g.beginPath(); g.moveTo(w * bot, V(t0 + d)); g.quadraticCurveTo(w * (bot + top) / 2, V(t0 + d + (t1 - t0) * 0.25), w * top, V(t1 + d));
          g.lineTo(w * top, h); g.lineTo(w * bot, h); g.closePath(); g.fill();
        });
      });
    },
    draw(g, F, L) {   // the face in its hood, rings of blue and lime round it
    const [x, y] = F(0.64, 0.36), r = L * 0.98;
    g.lineWidth = L * 0.05;
    g.strokeStyle = '#a7d462'; g.beginPath(); g.arc(x, y, r * 1.04, 0, 7); g.stroke();
    g.strokeStyle = '#48c1e0'; g.beginPath(); g.arc(x - L * 0.03, y + L * 0.02, r * 0.95, 0, 7); g.stroke();
    g.fillStyle = '#0a5480'; g.beginPath(); g.arc(x, y, r * 0.9, 0, 7); g.fill();
    // the face: white, features in the fin's navy
    const fx = x - L * 0.1, fy = y + L * 0.02, w = L * 0.68, h = L * 0.84;
    g.fillStyle = '#f4f6f6'; g.beginPath();
    g.moveTo(fx - w * 0.55, fy - h * 0.55); g.quadraticCurveTo(fx, fy - h * 0.8, fx + w * 0.6, fy - h * 0.5);
    g.quadraticCurveTo(fx + w * 0.75, fy, fx + w * 0.5, fy + h * 0.45); g.quadraticCurveTo(fx, fy + h * 0.75, fx - w * 0.5, fy + h * 0.45);
    g.quadraticCurveTo(fx - w * 0.75, fy, fx - w * 0.55, fy - h * 0.55); g.fill();
    g.strokeStyle = '#01426a'; g.lineCap = 'round'; g.lineWidth = L * 0.05;
    const st = (pts) => { g.beginPath(); g.moveTo(...pts[0]); for (let i = 1; i < pts.length; i += 2) g.quadraticCurveTo(...pts[i], ...pts[i + 1]); g.stroke(); };
    st([[fx - w * 0.42, fy - h * 0.12], [fx - w * 0.25, fy - h * 0.2], [fx - w * 0.08, fy - h * 0.1]]);   // eyes, smiling
    st([[fx + w * 0.1, fy - h * 0.1], [fx + w * 0.27, fy - h * 0.2], [fx + w * 0.44, fy - h * 0.12]]);
    st([[fx, fy - h * 0.02], [fx - w * 0.06, fy + h * 0.12], [fx + w * 0.04, fy + h * 0.15]]);   // nose
    st([[fx - w * 0.3, fy + h * 0.24], [fx + w * 0.02, fy + h * 0.38], [fx + w * 0.32, fy + h * 0.24]]);   // smile
    st([[fx - w * 0.42, fy + h * 0.05], [fx - w * 0.44, fy + h * 0.2], [fx - w * 0.34, fy + h * 0.3]]);   // cheek lines
    st([[fx + w * 0.46, fy + h * 0.05], [fx + w * 0.48, fy + h * 0.2], [fx + w * 0.38, fy + h * 0.3]]);
  }},
  B6: {body: '#003876', fin: '#003876', draw(g, F, L) {   // a field of dots
    g.fillStyle = '#4f8fe6'; const d = L * 0.13;
    for (let t = -0.1; t < 1.1; t += 0.085) for (let a = -0.2; a < 1.2; a += 0.11) {
      const [x, y] = F(a + (Math.round(t / 0.085) % 2) * 0.055, t); g.beginPath(); g.arc(x, y, d * (0.35 + 0.5 * t), 0, 7); g.fill();
    }
  }},
  F9: {body: '#00843d', fin: '#00843d', draw(g, F, L) {   // a white bird in flight on a lighter sky
    const [x, y] = F(0.5, 0.55), r = L * 0.42;
    g.fillStyle = '#29a35f'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    g.strokeStyle = '#fff'; g.lineWidth = r * 0.12; g.lineCap = 'round'; g.beginPath();
    g.moveTo(x - r * 0.7, y - r * 0.1); g.quadraticCurveTo(x - r * 0.3, y - r * 0.5, x, y + r * 0.05);
    g.quadraticCurveTo(x + r * 0.3, y - r * 0.5, x + r * 0.7, y - r * 0.1); g.stroke();
  }},
  G4: {body: '#004b87', fin: '#004b87', draw(g, F, L) {   // a rising sun
    const [x, y] = F(0.48, 0.42), r = L * 0.28;
    g.fillStyle = '#ffb81c'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    g.strokeStyle = '#f68b1f'; g.lineWidth = r * 0.16;
    for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2; g.beginPath();
      g.moveTo(x + Math.cos(a) * r * 1.25, y + Math.sin(a) * r * 1.25); g.lineTo(x + Math.cos(a) * r * 1.7, y + Math.sin(a) * r * 1.7); g.stroke(); }
  }},
  HA: {body: '#413691', fin: '#413691', draw(g, F, L) {   // a hibiscus
    const [x, y] = F(0.5, 0.55), r = L * 0.18;
    g.fillStyle = '#e5317a';
    for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2 - Math.PI / 2; g.beginPath();
      g.ellipse(x + Math.cos(a) * r, y + Math.sin(a) * r, r * 0.95, r * 0.7, a, 0, 7); g.fill(); }
    g.fillStyle = '#ffd34e'; g.beginPath(); g.arc(x, y, r * 0.35, 0, 7); g.fill();
  }},
};
// a simple shape in a second colour on the fin, in the spirit of the airline's own (airline_liveries.csv `mark`):
// a disc, a band rising to the back, the fin's tip, or a cross. F(a, t) = chord share a, height share t; L = mid chord
const FIN_MARKS = {
  disc(g, F, L) { const [x, y] = F(0.52, 0.5); g.beginPath(); g.arc(x, y, L * 0.3, 0, 7); g.fill(); },
  band(g, F) { const p = [F(-0.3, 0.3), F(1.3, 0.52), F(1.3, 0.74), F(-0.3, 0.52)]; g.beginPath(); g.moveTo(...p[0]); p.slice(1).forEach(q => g.lineTo(...q)); g.fill(); },
  tip(g, F) { const p = [F(-0.4, 0.68), F(1.4, 0.68), F(1.4, 1.3), F(-0.4, 1.3)]; g.beginPath(); g.moveTo(...p[0]); p.slice(1).forEach(q => g.lineTo(...q)); g.fill(); },
  cross(g, F, L) { const [x, y] = F(0.52, 0.5), a = L * 0.3, w = L * 0.1; g.fillRect(x - a, y - w, 2 * a, 2 * w); g.fillRect(x - w, y - a, 2 * w, 2 * a); },
};
// many more airlines (Todd, Dec 15, 2026: 'liveries of a lot more airlines'): airline_liveries.csv rows that come
// with the day's file = a white body, the fin and engines in the airline's colours and its name along the body
Object.entries((DAY0 && DAY0.air) || cfg.liveries || {}).forEach(([c, v]) => {
  if (LIVERY[c] || !v || !v[0]) return;
  LIVERY[c] = {body: v[2] || v[0], fin: v[0], engine: v[1] || '#d5d9dd', belly: !!v[2], pin: !!v[2], sweep: false,
    title: v[3] ? {text: v[3], color: v[4] || v[0], at: 0.27, fit: true} : null};
  const mark = FIN_MARKS[v[6]]; if (mark && v[5]) LIVERY[c].draw = (g, F, L) => { g.fillStyle = v[5]; mark(g, F, L); };
});
// the fin's picture, in metres: z (along the body, nose first) across, height up; secs = the fin's sections
// an airline's own tail picture (site_3d.py TAILS: site_3d_assets/tails/<CODE>.png = its logo, centred on the fin's
// ground; <CODE>-fin.png = the whole fin's artwork, stretched over the fin), else the drawn design
const TAILS = cfg.tails || {}, tailImg = {}, tailWaiting = {};
function tailPicture(code) {
  const t = TAILS[code];
  if (!t) return null;
  if (!tailImg[code]) {
    const im = new Image(); tailImg[code] = im; tailWaiting[code] = [];
    im.onload = () => { (tailWaiting[code] || []).forEach(f => f()); tailWaiting[code] = []; };
    im.src = t.url;
  }
  return tailImg[code];
}
function finTex(L, secs, y0, code, mir) {   // mir: the picture for the side that sees it mirrored (words read right)
  const zmin = Math.min(...secs.map(q => q.le)), zmax = Math.max(...secs.map(q => q.le + q.c));
  const ymin = secs[0].s, ymax = secs[secs.length - 1].s, W = 512, H = 512;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const im = tailPicture(code), fill = !!(TAILS[code] || {}).fill;
  const draw = () => {
    const g = cv.getContext('2d');
    const px = (z, y) => [(z - zmin) / (zmax - zmin) * W, (ymax - y) / (ymax - ymin) * H];
    const at = y => {   // leading edge and chord at a height, between the sections
      for (let i = 0; i < secs.length - 1; i++) { const a = secs[i], b = secs[i + 1];
        if (y <= b.s || i === secs.length - 2) { const k = (y - a.s) / (b.s - a.s); return [a.le + k * (b.le - a.le), a.c + k * (b.c - a.c)]; } }
    };
    const F = (a, t) => { const y = y0 + t * (ymax - y0), [le, c] = at(y); return px(le + a * c, y); };
    F.m = W / (zmax - zmin);   // pixels a metre (across)
    const mid = at(y0 + (ymax - y0) / 2)[1] * F.m;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
    if (L.grad && im) { const gr = g.createLinearGradient(0, 0, 0, H); L.grad.forEach(([k, c]) => gr.addColorStop(k, c)); g.fillStyle = gr; }
    else g.fillStyle = L.fin;
    g.fillRect(0, 0, W, H);
    if (im && im.complete && im.naturalWidth) {
      if (fill) {   // the fin's artwork over its visible part: from the leading edge at the root to the trailing edge
        const top = px(0, ymax)[1], bot = px(0, y0)[1];
        g.drawImage(im, 0, top, W, bot - top);
      } else {   // a logo, its own proportions, centred half way up
        const P = L.logo, sy0 = H / (ymax - ymin) / F.m, [cx, cy] = P ? F(P.a, P.t) : F(0.5, 0.5);
        const bw = mid * (P ? P.w : 0.9), bh = P ? 1e9 : (ymax - y0) * F.m * 0.55, k = Math.min(bw / im.naturalWidth, bh / im.naturalHeight);
        const w = im.naturalWidth * k, h = im.naturalHeight * k;
        g.setTransform(1, 0, 0, sy0, 0, 0); g.drawImage(im, cx - w / 2, cy / sy0 - h / 2, w, h); g.setTransform(1, 0, 0, 1, 0, 0);
      }
    } else if (L.draw) {
      // a uniform scale for round shapes: the picture is stretched back to metres on the fin, so draw in a frame where
      // one metre is the same across and up
      const sy = H / (ymax - ymin) / F.m;
      g.save(); g.setTransform(1, 0, 0, sy, 0, 0);
      const Fu = (a, t) => { const [x, y] = F(a, t); return [x, y / sy]; }; Fu.m = F.m;
      L.draw(g, Fu, mid, !!mir);
      g.restore();
    }
    tex.needsUpdate = true;
  };
  draw();
  if (im && !(im.complete && im.naturalWidth)) tailWaiting[code].push(draw);
  return {tex, zmin, zmax, ymin, ymax};
}
function finUV(geo, T) {   // planar: the same picture seen from either side
  const pos = geo.attributes.position, uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = (pos.getZ(i) - T.zmin) / (T.zmax - T.zmin); uv[i * 2 + 1] = (pos.getY(i) - T.ymin) / (T.ymax - T.ymin);
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
const finMats = {};
function sides(geo) {   // groups: triangles on the +x side first (material 0), the -x side after (material 1)
  const pos = geo.attributes.position, ix = geo.index.array, a = [], b = [];
  for (let i = 0; i < ix.length; i += 3) {
    const x = pos.getX(ix[i]) + pos.getX(ix[i + 1]) + pos.getX(ix[i + 2]);
    (x >= 0 ? a : b).push(ix[i], ix[i + 1], ix[i + 2]);
  }
  geo.setIndex(a.concat(b)); geo.clearGroups(); geo.addGroup(0, a.length, 0); geo.addGroup(a.length, b.length, 1);
}

function makePlane(S, Ln, color, code) {
  const LV = LIVERY[code] || (TAILS[code] ? {body: color, fin: TAILS[code].fin || '#ffffff'} : null);
  if (LV) color = LV.body;
  const key = [Math.round(S * 2), Math.round(Ln * 2), color, code || ''].join();
  if (planeCache[key]) return planeCache[key].clone();
  const K = planeKind(S, Ln), r = K.f / 2, b = S / 2, g = new THREE.Group(), col = colourMat(color);
  const eng = LV && LV.engine ? colourMat(LV.engine) : col;   // engines: the body colour unless the airline paints them otherwise
  const cy = K.bottom + r * K.hh;   // middle of the body above the ground
  const z0 = -Ln / 2;
  // body sections: a rounded nose dropping to the radome tip, a parallel middle, a tail cone sweeping up
  const tn = Math.min(0.16, (K.f * 1.75) / Ln), tt = 1 - Math.min(0.3, (K.f * 2.6) / Ln);
  function sec(t) {
    if (t < tn) {
      const s = t / tn, k = Math.pow(Math.max(0, 1 - Math.pow(1 - s, 2.1)), 0.5);
      return {z: z0 + t * Ln, yc: -0.3 * r * Math.pow(1 - s, 1.5), hh: Math.max(0.02, r * K.hh * k), hw: Math.max(0.02, r * k)};
    }
    if (t <= tt) return {z: z0 + t * Ln, yc: 0, hh: r * K.hh, hw: r};
    const s = (t - tt) / (1 - tt), top = r * K.hh * (1 - 0.32 * s * s), bot = -r * K.hh + r * 1.55 * Math.pow(s, 1.35);
    return {z: z0 + t * Ln, yc: (top + bot) / 2, hh: Math.max(0.06, (top - bot) / 2), hw: Math.max(0.07, r * (1 - 0.88 * Math.pow(s, 1.15)))};
  }
  const bodyMat = paint('#ffffff', {map: liveryTex(color, Ln, r, K, LV), roughness: 0.28});
  const body = new THREE.Mesh(bodyGeometry(sec, 140, 48), bodyMat);
  body.position.y = cy; g.add(body);
  const at = z => sec(Math.min(1, Math.max(0, (z - z0) / Ln)));

  // wing: root inside the body, a kink with a straight trailing edge inboard, then out to the tip
  const sw = (K.wide ? 33 : 26) * DEG, cr = Ln * (K.wide ? 0.2 : 0.2), le0 = z0 + Ln * (K.wide ? 0.355 : 0.375);
  const wy = cy - r * K.hh * 0.62, dih = (K.wide ? 6 : 5.5) * DEG, xk = b * 0.34, ct = cr * (K.wide ? 0.2 : 0.25);
  const leAt = x => le0 + Math.tan(sw) * x, yAt = x => wy + Math.tan(dih) * x;
  const ck = cr - Math.tan(sw) * xk + 0.06 * cr;
  const chordAt = x => x < xk ? cr + (ck - cr) * x / xk : ck + (ct - ck) * (x - xk) / (b - xk);
  const wsecs = [{s: 0, le: le0, c: cr, h: wy, t: 0.16}, {s: xk, le: leAt(xk), c: ck, h: yAt(xk), t: 0.13}];
  if (K.wide && K.engines === 2) {   // raked tip (twin wide-bodies)
    wsecs.push({s: b * 0.9, le: leAt(b * 0.9), c: chordAt(b * 0.9), h: yAt(b * 0.9), t: 0.11});
    wsecs.push({s: b, le: leAt(b * 0.9) + chordAt(b * 0.9) * 0.75, c: chordAt(b * 0.9) * 0.3, h: yAt(b) + 0.1, t: 0.1});
  } else wsecs.push({s: b * 0.985, le: leAt(b * 0.985), c: ct, h: yAt(b * 0.985), t: 0.11});
  const wingGeo = surface(wsecs, wingMap, 0.02);
  [1, -1].forEach(side => { const m = new THREE.Mesh(wingGeo, PM.wing); m.scale.x = side; g.add(m); });
  // winglets (narrow-bodies): blended, canted out a little, in the airline's colour
  const tipLe = leAt(b * 0.985), tipY = yAt(b * 0.985);
  if (!K.wide || K.engines === 4) {
    const hgt = S * (K.wide ? 0.035 : 0.068), wc = ct * 1.05;
    const wl = surface([{s: 0, le: tipLe, c: wc, h: 0, t: 0.09}, {s: hgt * 0.25, le: tipLe + wc * 0.22, c: wc * 0.8, h: 0.1, t: 0.08},
      {s: hgt, le: tipLe + wc * 0.62, c: wc * 0.36, h: 0.32, t: 0.07}], finMap);
    [1, -1].forEach(side => { const m = new THREE.Mesh(wl, col); m.position.set(side * b * 0.985, tipY, 0); m.scale.x = side;
      m.rotation.z = -side * 12 * DEG; g.add(m); });
  }
  // nav lights at the tips: red on the left, green on the right
  [[1, PM.green], [-1, PM.red]].forEach(([side, mat]) => {
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), mat); l.position.set(side * (b - 0.05), yAt(b) + 0.05, leAt(b * 0.9) + 0.4); g.add(l);
  });
  // flap-track fairings under the trailing edge
  const ft = K.wide ? [0.17, 0.38, 0.55, 0.72] : [0.2, 0.45, 0.68];
  const ftGeo = new THREE.ConeGeometry(1, 1, 10); ftGeo.rotateX(Math.PI / 2);   // point aft (+z)
  ft.forEach(f => [1, -1].forEach(side => {
    const x = f * b, c = chordAt(x), m = new THREE.Mesh(ftGeo, PM.wing);
    m.scale.set(c * 0.055, c * 0.07, c * 0.55); m.position.set(side * x, yAt(x) - c * 0.04, leAt(x) + c * 0.92); g.add(m);
  }));
  // wing-to-body fairing
  const fair = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 14), PM.belly);
  fair.scale.set(r * 0.98, r * 0.42, cr * 0.95); fair.position.set(0, wy - r * 0.05, le0 + cr * 0.5); g.add(fair);

  // engines: nacelle (lathe), fan with spinner, core nozzle with a plug, on a pylon into the wing
  const nd = S * (K.engines === 4 ? 0.042 : K.wide ? 0.057 : 0.054), nl = nd * (K.wide ? 1.75 : 1.85), R = nd / 2;
  const prof = [[0.88, 0], [1, 0.06], [1.02, 0.18], [1, 0.55], [0.84, 0.88], [0.78, 1.0], [0.62, 1.0], [0.58, 1.22],
    [0.44, 1.32]].map(([q, zz]) => new THREE.Vector2(q * R, zz * nl));
  const nac = new THREE.LatheGeometry(prof, 36); nac.rotateX(Math.PI / 2);   // axis along +z, inlet at z 0
  const inner = new THREE.CylinderGeometry(R * 0.88, R * 0.88, nl * 0.22, 36, 1, true); inner.rotateX(Math.PI / 2); inner.translate(0, 0, nl * 0.11);
  const fanGeo = new THREE.CircleGeometry(R * 0.86, 36), spin = new THREE.ConeGeometry(R * 0.26, R * 0.55, 24);
  spin.rotateX(-Math.PI / 2);
  const plug = new THREE.ConeGeometry(R * 0.3, nl * 0.22, 20); plug.rotateX(Math.PI / 2);
  const lip = new THREE.TorusGeometry(R * 0.93, R * 0.06, 8, 36);
  const xs = K.engines === 4 ? [0.38, 0.66] : [K.wide ? 0.32 : 0.3];
  xs.forEach(f => [1, -1].forEach(side => {
    const x = f * b, wl = leAt(x), c = chordAt(x), e = new THREE.Group();
    const top = yAt(x) - c * 0.06, gap = K.wide ? R * 0.35 : R * 0.12, yc = top - gap - R;
    e.position.set(side * x, yc, wl - nl * (K.wide ? 0.62 : 0.58));
    e.add(new THREE.Mesh(nac, eng));
    e.add(new THREE.Mesh(inner, PM.dark));
    const fan = new THREE.Mesh(fanGeo, PM.dark); fan.position.z = nl * 0.2; fan.rotation.y = Math.PI; e.add(fan);
    const sp = new THREE.Mesh(spin, PM.metal); sp.position.z = nl * 0.2 - R * 0.27; e.add(sp);
    const pg = new THREE.Mesh(plug, PM.core); pg.position.z = nl * 1.32 + nl * 0.11; e.add(pg);
    const lp = new THREE.Mesh(lip, PM.metal); e.add(lp);
    const core = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.58, R * 0.62, nl * 0.25, 24, 1, true), PM.core);
    core.rotation.x = Math.PI / 2; core.position.z = nl * 1.1; e.add(core);
    // pylon: from the top of the nacelle up into the wing, raked forward at the front
    const py = surface([{s: -R * 0.2, le: nl * 0.18, c: nl * 0.95, h: 0, t: 0.1},
      {s: gap + R + c * 0.06, le: nl * 0.45, c: nl * 0.72 + c * 0.25, h: 0, t: 0.09}], finMap);
    const pm = new THREE.Mesh(py, PM.belly); pm.position.y = R * 0.9; e.add(pm);
    g.add(e);
  }));

  // tail: a fin with a dorsal fillet, in the airline's colour, and the tailplane
  const finLe = z0 + Ln * (K.wide ? 0.795 : 0.78), fc = Ln * (K.wide ? 0.15 : 0.165), fh = S * (K.wide ? 0.19 : 0.2);
  const fsw = 38 * DEG, sF = at(finLe + fc * 0.5), fy = cy + sF.yc + sF.hh * 0.85;
  const fsecs = [{s: -0.4, le: finLe - fc * 0.55, c: fc * 1.5, h: 0, t: 0.1}, {s: fh * 0.12, le: finLe + Math.tan(fsw) * fh * 0.12, c: fc * 0.92, h: 0, t: 0.11},
    {s: fh, le: finLe + Math.tan(fsw) * fh, c: fc * 0.38, h: 0, t: 0.09}];
  const fin = surface(fsecs, finMap);
  let finMat = col;
  if (LV) {   // the airline's tail design, painted once per airline and fin size
    const fk = code + '|' + key;
    if (!finMats[fk]) {
      const T = finTex(LV, fsecs, fh * 0.06, code), m = paint('#ffffff', {map: T.tex, roughness: 0.3});
      finMats[fk] = {T, m: LV.words ? [paint('#ffffff', {map: finTex(LV, fsecs, fh * 0.06, code, true).tex, roughness: 0.3}), m] : m};
    }
    finUV(fin, finMats[fk].T); finMat = finMats[fk].m;
    if (LV.words) sides(fin);   // words: the +x side (nose to the right as seen) gets its own picture
  }
  const fm = new THREE.Mesh(fin, finMat); fm.position.y = fy; g.add(fm);
  const tLe = z0 + Ln * (K.wide ? 0.835 : 0.83), tc = Ln * (K.wide ? 0.105 : 0.11), ts = S * (K.wide ? 0.17 : 0.2);
  const sT = at(tLe + tc * 0.4), ty = cy + sT.yc + sT.hh * 0.05;
  const tp = surface([{s: 0, le: tLe, c: tc, h: 0, t: 0.1}, {s: ts, le: tLe + Math.tan(32 * DEG) * ts, c: tc * 0.36, h: Math.tan(7 * DEG) * ts, t: 0.08}], wingMap);
  [1, -1].forEach(side => { const m = new THREE.Mesh(tp, PM.wing); m.scale.x = side; m.position.y = ty; g.add(m); });
  // a red beacon on top and underneath
  [[cy + r * K.hh, 1], [cy - r * K.hh, -1]].forEach(([y, sd]) => {
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), PM.red); l.position.set(0, y + sd * 0.05, le0 + cr * 0.5); g.add(l);
  });

  // landing gear: two nose wheels; mains of two wheels (narrow) or four-wheel bogies (wide)
  const nz = z0 + Ln * (K.wide ? 0.09 : 0.115), nr = K.wide ? 0.6 : 0.38, mr = K.wide ? 0.67 : 0.56;
  const wheel = (rad, wd) => { const m = new THREE.CylinderGeometry(rad, rad, wd, 20); m.rotateZ(Math.PI / 2); return m; };
  const hub = (rad, wd) => { const m = new THREE.CylinderGeometry(rad * 0.55, rad * 0.55, wd + 0.04, 14); m.rotateZ(Math.PI / 2); return m; };
  function strut(x, z, y0, y1, rad) {
    const s = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, y1 - y0, 10), PM.metal); s.position.set(x, (y0 + y1) / 2, z); g.add(s);
  }
  [-1, 1].forEach(sd => { const t = new THREE.Mesh(wheel(nr, 0.32), PM.tire); t.position.set(sd * 0.27, nr, nz); g.add(t);
    const h = new THREE.Mesh(hub(nr, 0.32), PM.metal); h.position.copy(t.position); g.add(h); });
  strut(0, nz, nr, cy - r * 0.8, 0.13);
  const mz = le0 + cr * (K.wide ? 0.72 : 0.68), track = S * 0.16;
  const mains = K.engines === 4 ? [track * 0.5, track * 0.5 + 2.6] : [track / 2];
  mains.forEach((mx, i) => [1, -1].forEach(side => {
    const x = side * mx, z = mz + i * 3.2;
    const spots = K.wide ? [[-0.7, -0.75], [0.7, -0.75], [-0.7, 0.75], [0.7, 0.75]] : [[-0.46, 0], [0.46, 0]];
    spots.forEach(([dx, dz]) => { const t = new THREE.Mesh(wheel(mr, 0.42), PM.tire); t.position.set(x + dx, mr, z + dz); g.add(t);
      const h = new THREE.Mesh(hub(mr, 0.42), PM.metal); h.position.copy(t.position); g.add(h); });
    if (K.wide) { const bg = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 2.2), PM.metal); bg.position.set(x, mr, z); g.add(bg); }
    strut(x, z, mr, yAt(Math.abs(x)) - 0.2, K.wide ? 0.2 : 0.15);
  }));

  g.traverse(o => { if (o.isMesh && o.material !== PM.red && o.material !== PM.green) { o.castShadow = true; o.receiveShadow = true; } });
  planeCache[key] = g;
  return g.clone();
}

// ground equipment by each plane: a tug at the nose, a belt loader and baggage carts on the right
const gse = {
  tug: new THREE.MeshStandardMaterial({color: '#e9e5da', roughness: 0.6}),
  belt: new THREE.MeshStandardMaterial({color: '#d4a21c', roughness: 0.6}),
  cart: new THREE.MeshStandardMaterial({color: '#8f969d', roughness: 0.7}),
};
function gear(p) {
  const h = p[2] * Math.PI / 180, Ln = p[4], f = fuseDia(p[3]);
  const fwd = [Math.sin(h), Math.cos(h)], right = [Math.cos(h), -Math.sin(h)];
  const at = (a, c) => { const e = E(p) + fwd[0] * a + right[0] * c, n = N(p) + fwd[1] * a + right[1] * c; return [e, n]; };
  const grp = new THREE.Group();
  function put(a, c, w, ht, l, mat, rot) {
    const [e, n] = at(a, c), m = new THREE.Mesh(new THREE.BoxGeometry(w, ht, l), mat);
    m.position.set(e, ht / 2, -n); m.rotation.y = -h + (rot || 0); m.castShadow = true; m.receiveShadow = true; grp.add(m);
  }
  put(Ln / 2 + 4, 0, 2.2, 1.4, 4, gse.tug);
  if (rnd() < 0.85) put(Ln * 0.22, f / 2 + 3.5, 1.6, 1.6, 7, gse.belt, 0.5);
  const carts = 1 + Math.floor(rnd() * 3);
  for (let k = 0; k < carts; k++) put(Ln * 0.18 - k * 3.6, f / 2 + 9, 1.6, 1.5, 3, gse.cart);
  scene.add(grp); return grp;
}
const planes = [];
const codeOf = p => (p && p[7]) || (cfg.brands || {})[String(p && p[5]).toUpperCase()];   // a plane row's airline
// stands: gate -> where a plane parks there and what is parked now (moving planes, below, use them)
const stands = {};
(A.planes || []).forEach(p => {
  const m = makePlane(p[3], p[4], p[5], codeOf(p)); planes.push(m);
  m.position.set(E(p), 0, -N(p)); m.rotation.y = -p[2] * Math.PI / 180; scene.add(m);
  const kit = gear(p);
  if (p[6] != null) stands[String(p[6])] = {x: E(p), z: -N(p), h: p[2], p, plane: m, kit};
});

// --- gate numbers: painted on the apron at the start of each gate's lead-in line, and a yellow sign on the
// terminal above its jet bridge (Todd, Dec 14, 2026). Each gate takes the OpenStreetMap lead-in line through its shape
// (the end nearer its bridge = the nose end) and the nearest bridge not taken; no line = straight out from the bridge
const signMats = [];
function numberTex(text, sign) {
  return canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = sign ? '#f5c518' : '#16181b'; g.fillRect(0, 0, w, h);
    g.strokeStyle = sign ? '#16181b' : '#f2c230'; g.lineWidth = sign ? 8 : 10; g.strokeRect(6, 6, w - 12, h - 12);
    let fs = 92; g.font = `800 ${fs}px Arial, Helvetica, sans-serif`;
    while (g.measureText(text).width > w - 40 && fs > 30) { fs -= 4; g.font = `800 ${fs}px Arial, Helvetica, sans-serif`; }
    g.fillStyle = sign ? '#16181b' : '#f2c230'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2 + 4);
  });
}
{
  const xz = p => [E(p), -N(p)], d2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const lines = (A.parking || []).filter(l => l.length > 1).map(l => l.map(xz));
  // the bridge's far end (the cab at the plane's door, where Todd's tag sits) for matching; the hinge (else that end)
  // for which side the bridge is on
  const bases = (A.bridges || []).map(b => ({a: xz([b[0], b[1]]), d: xz([b[2], b[3]]),
    e: xz(b.length > 6 ? [b[5], b[6]] : [b[2], b[3]]), used: false}));
  const near = (pts, q) => Math.min(...pts.map(t => d2(t, q)));
  // paired all at once, nearest pairs first, so one gate can't take its neighbour's line or bridge and shift the rest
  const pairUp = (items, cands, cost, max) => {
    const pairs = [];
    items.forEach((it, i) => cands.forEach((c, j) => { const d = cost(it, c); if (d < max) pairs.push([d, i, j]); }));
    pairs.sort((x, y) => x[0] - y[0]);
    const got = new Map(), taken = new Set();
    pairs.forEach(([, i, j]) => { if (!got.has(i) && !taken.has(j)) { got.set(i, j); taken.add(j); } });
    return got;
  };
  const gl = D.gates.filter(g => g.at).map(g => ({g, at: xz(g.at)}));
  const lineOf = pairUp(gl, lines, (x, l) => near(l, x.at), 25);
  const bridgeOf = pairUp(gl, bases, (x, b) => d2(b.d, x.at), 70);
  bridgeOf.forEach((bi, gi) => { GATE_BRIDGE[String(gl[gi].g.g)] = bi; });
  gl.forEach(({g, at}, gi) => {
    const li = lineOf.has(gi) ? lineOf.get(gi) : -1, br = bridgeOf.has(gi) ? bases[bridgeOf.get(gi)] : null;
    const own = LEAD[String(g.g)];
    if (li < 0 && !br && !own) return;
    let nose, tail;
    if (own) { nose = [own.n[0], -own.n[1]]; tail = [own.t[0], -own.t[1]]; }
    else if (li >= 0) {
      const l = lines[li], A0 = l[0], A1 = l[l.length - 1];
      const ref = br ? br.a : at;
      [nose, tail] = d2(A0, ref) <= d2(A1, ref) ? [A0, A1] : [A1, A0];
      if (!br && d2(nose, at) > d2(tail, at)) [nose, tail] = [tail, nose];
    } else {
      const ux = at[0] - br.a[0], uz = at[1] - br.a[1], k = Math.hypot(ux, uz) || 1;
      nose = at; tail = [at[0] + ux / k * 20, at[1] + uz / k * 20];
    }
    const ox = tail[0] - nose[0], oz = tail[1] - nose[1], ol = Math.hypot(ox, oz) || 1, ux = ox / ol, uz = oz / ol;
    if (!stands[String(g.g)] && (li >= 0 || own)) stands[String(g.g)] = {nose, u: [ux, uz], wheel: !!own, h: (Math.atan2(-ux, uz) * 180 / Math.PI + 360) % 360};
    // on the lead-in line just behind the parked plane's tail (Todd, Dec 14, 2026, SFO's D9: seen by a plane coming
    // in and still visible with one parked), reading for a pilot facing the terminal; a short line or none: beside
    // the nose, on the side away from the bridge
    const pl0 = (A.planes || []).find(q => String(q[6]) === String(g.g)), back = (pl0 ? pl0[4] : 40) + 6;
    const run = own ? back : li >= 0 ? Math.min(back, ol - 3) : 0;
    let sx = -uz, sz = ux;   // across the line
    if (br && (br.e[0] - nose[0]) * sx + (br.e[1] - nose[1]) * sz > 0) { sx = -sx; sz = -sz; }
    const gp = new THREE.Group();
    if (run >= 14) gp.position.set(nose[0] + ux * run, 0.42, nose[1] + uz * run);
    else gp.position.set(nose[0] + ux * 3 + sx * 8.5, 0.42, nose[1] + uz * 3 + sz * 8.5);
    gp.rotation.y = Math.atan2(ux, uz);   // local -z (the text's top) toward the nose
    const nt = numberTex(g.g, false), mat = new THREE.MeshStandardMaterial({map: nt, roughness: 0.8, polygonOffset: true,
      polygonOffsetFactor: -2, emissive: '#ffffff', emissiveMap: nt, emissiveIntensity: 0});
    groundNumMats.push(mat);
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), mat); pl.rotation.x = -Math.PI / 2; pl.receiveShadow = true;
    gp.add(pl); scene.add(gp);
    // the sign: on the wall above the bridge's root, facing out along the bridge
    if (br) {
      const bx = br.e[0] - br.a[0], bz = br.e[1] - br.a[1], bl = Math.hypot(bx, bz) || 1, vx = bx / bl, vz = bz / bl;
      const sg = new THREE.Group(); sg.position.set(br.a[0] + vx * 1.2, FLOOR + 5.6, br.a[1] + vz * 1.2);
      sg.rotation.y = Math.atan2(vx, vz) + Math.PI;   // local -z (the face) out along the bridge
      const t = numberTex(g.g, true), face = new THREE.MeshStandardMaterial({map: t, roughness: 0.5, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0});
      signMats.push(face);
      const edge = new THREE.MeshStandardMaterial({color: '#2a2d31', roughness: 0.6});
      const box = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.7, 0.25), [edge, edge, edge, edge, face, face]);
      box.castShadow = true; sg.add(box);
      [-1.1, 1.1].forEach(x => { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.6, 6), edge);
        post.position.set(x, -1.6, 0); sg.add(post); });
      scene.add(sg);
    }
  });
}

// a gate with no lead-in line at all still gets a place to park when a real day is replayed: the middle of its shape,
// nose toward the nearest terminal wall
if (DAY) {
  const walls = [];
  T.forEach(t => { const r = t[1].map(q => [E(q), -N(q)]); for (let i = 0; i < r.length - 1; i++) walls.push([r[i], r[i + 1]]); });
  D.gates.forEach(g => {
    if (!g.at || stands[String(g.g)] || !walls.length) return;
    const at = [E(g.at), -N(g.at)]; let best = null;
    walls.forEach(([a, b]) => { const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1e-9;
      const k = Math.max(0, Math.min(1, ((at[0] - a[0]) * dx + (at[1] - a[1]) * dz) / l2)), q = [a[0] + dx * k, a[1] + dz * k];
      const d = Math.hypot(q[0] - at[0], q[1] - at[1]); if (!best || d < best.d) best = {d, q}; });
    if (!best || best.d < 3 || best.d > 160) return;
    const ux = (at[0] - best.q[0]) / best.d, uz = (at[1] - best.q[1]) / best.d;   // nose -> tail: away from the wall
    stands[String(g.g)] = {nose: [at[0] - ux * 19, at[1] - uz * 19], u: [ux, uz], wheel: false, h: (Math.atan2(-ux, uz) * 180 / Math.PI + 360) % 360};
  });
}

// --- camera: start over the gates named in the page (else all of them), tilted like a tower view ---------------
// a big airport opens over its busiest stretch of gates, not so far out that every gate fits (Todd's review, Dec 15,
// 2026: hubs opened as a speck): the gate with the most gates within CLUSTER_M of it, and those gates
const CLUSTER_M = 330;
const focus = (() => {
  const all = D.gates.filter(g => g.at);
  if (cfg.focus && cfg.focus.length) { const f = all.filter(g => cfg.focus.includes(g.g)); if (f.length) return f; }
  const P = all.map(g => [E(g.at), -N(g.at)]), mx = P.reduce((t, q) => t + q[0], 0) / P.length, mz = P.reduce((t, q) => t + q[1], 0) / P.length;
  if (Math.max(...P.map(q => Math.hypot(q[0] - mx, q[1] - mz))) <= CLUSTER_M * 1.4) return all;
  let best = -1, bi = 0;
  P.forEach((q, i) => { const n = P.filter(r => Math.hypot(r[0] - q[0], r[1] - q[1]) < CLUSTER_M).length; if (n > best) { best = n; bi = i; } });
  return all.filter((g, i) => Math.hypot(P[i][0] - P[bi][0], P[i][1] - P[bi][1]) < CLUSTER_M);
})();
let fx = focus.reduce((s, g) => s + E(g.at), 0) / focus.length, fz = -focus.reduce((s, g) => s + N(g.at), 0) / focus.length;
let fr = Math.max(250, ...focus.map(g => Math.hypot(E(g.at) - fx, -N(g.at) - fz)));
// a big airport (WIDE_GATES gates or more, no gates named by the page) opens wider than its busiest stretch (Todd,
// Dec 16, 2026: 'make the opening view wider at big airports'; Denver opened on one end of one concourse, with the
// planes moving out of view): over the middle of all its gates (the median, so a few remote stands don't pull it),
// out to the distance that holds WIDE_SHARE of them, WIDE_MAX_M at most so a hub is still not a speck
const WIDE_GATES = 60, WIDE_SHARE = 0.8, WIDE_MAX_M = 900;
(() => {
  const all = D.gates.filter(g => g.at);
  if ((cfg.focus && cfg.focus.length) || all.length < WIDE_GATES || focus.length === all.length) return;
  const mid = a => { const v = a.slice().sort((p, q) => p - q); return v[v.length >> 1]; };
  const P = all.map(g => [E(g.at), -N(g.at)]), mx = mid(P.map(q => q[0])), mz = mid(P.map(q => q[1]));
  const r = P.map(q => Math.hypot(q[0] - mx, q[1] - mz)).sort((p, q) => p - q)[Math.floor((P.length - 1) * WIDE_SHARE)];
  if (r <= fr) return;
  fx = mx; fz = mz; fr = Math.min(WIDE_MAX_M, r);
})();
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(fx, 0, fz);
// opened a little farther out so more shows (Todd, Dec 15, 2026: 'make the zoom on launch a little less ... web and
// mobile'); a phone held upright sees less across, so it starts farther still
const OPEN_OUT = innerWidth < innerHeight ? 1.45 : 1.3;
camera.position.set(fx + fr * 0.55 * OPEN_OUT, fr * 1.25 * OPEN_OUT, fz + fr * 1.35 * OPEN_OUT);
controls.enableDamping = true; controls.dampingFactor = 0.2; controls.maxPolarAngle = Math.PI * 0.46; controls.minDistance = 60; controls.maxDistance = span * 2.5;
controls.screenSpacePanning = false;
controls.update();

// the sun's shadow box over the whole terminal area (where the sun is: the time of day section below)
const cx = (bx0 + bx1) / 2, cz = -(by0 + by1) / 2, half = span * 0.6;
sun.target.position.set(cx, 0, cz); sun.position.set(cx - half * 0.7, half * 1.1, cz + half * 0.6);
Object.assign(sun.shadow.camera, {left: -half, right: half, top: half, bottom: -half, near: 1, far: half * 4});
sun.shadow.camera.updateProjectionMatrix();

// --- time of day and weather ------------------------------------------------------------------------------------
// The sun where it really is over the airport at the time shown (now in the airport's time zone, or a time picked
// on the slider); the weather from the airport's latest METAR (served by our app, weather3d.py) or a choice.
const TZ = cfg.tz || 'UTC', PLACE = cfg.place || cfg.code || '';
const hemi = scene.children.find(o => o.isHemisphereLight);
const nightFill = new THREE.AmbientLight('#ffcf9a', 0); scene.add(nightFill);   // the apron floodlights' glow
const RAD = Math.PI / 180, mix = (a, b, t) => a + (b - a) * Math.max(0, Math.min(1, t));
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const col = c => new THREE.Color(c), lerpC = (a, b, t) => col(a).lerp(col(b), Math.max(0, Math.min(1, t)));

function sunAt(ms, lat, lon) {   // altitude and azimuth (degrees, from north clockwise): the usual low-precision formula
  const d = ms / 86400000 + 2440587.5 - 2451545, g = (357.529 + 0.98560028 * d) * RAD;
  const q = 280.459 + 0.98564736 * d, L = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * RAD;
  const e = (23.439 - 0.00000036 * d) * RAD, ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L));
  const H = ((18.697374558 + 24.06570982441908 * d) * 15 + lon) * RAD - ra, la = lat * RAD;
  const alt = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(la) - Math.sin(la) * Math.cos(H));
  return {alt: alt / RAD, az: ((az / RAD) + 360) % 360};
}
function localParts(ms) {   // the airport's own clock: [y, m, d, h, min]
  const p = {}; new Intl.DateTimeFormat('en-US', {timeZone: TZ, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric',
    minute: 'numeric', hourCycle: 'h23'}).formatToParts(new Date(ms)).forEach(x => { p[x.type] = +x.value; });
  return [p.year, p.month, p.day, p.hour % 24, p.minute];
}
function msAtLocal(minutes) {   // today (the airport's today) at that local minute
  const now = Date.now(), [y, mo, d, h, mi] = localParts(now);
  const off = Date.UTC(y, mo - 1, d, h, mi) - Math.floor(now / 60000) * 60000;
  return Date.UTC(y, mo - 1, d) + minutes * 60000 - off;
}
const clockTxt = ms => new Date(ms).toLocaleTimeString('en-US', {timeZone: TZ, hour: 'numeric', minute: '2-digit'});

// night: lit windows in the terminals' glass band, windows and street lamps round about, taxiway and runway lights
const NIGHT_GLASS = canvasTex(64, 128, (g, w, h) => {
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#ffd59a'; g.fillRect(4, h * 0.2, w - 8, h * 0.56);
  g.fillStyle = '#000'; g.fillRect(0, h * 0.47, w, 2);
}, true);
wallMat.emissive = col('#ffd59a'); wallMat.emissiveMap = NIGHT_GLASS; wallMat.emissiveIntensity = 0;
const glow = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d');
  const r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c);
})();
const lightSets = [];
function lights(pts, color, size) {
  if (!pts.length) return;
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const m = new THREE.PointsMaterial({color, size, sizeAttenuation: false, map: glow, transparent: true, opacity: 0,
    depthWrite: false, blending: THREE.AdditiveBlending});
  const p = new THREE.Points(geo, m); p.visible = false; p.renderOrder = 9999; scene.add(p); lightSets.push(p);
}
const edge = [], rwy = [], segs = [];
taxi.forEach(l => { for (let i = 0; i < l.length - 1; i++) segs.push([E(l[i]), N(l[i]), E(l[i + 1]), N(l[i + 1])]); });
const onTaxiway = (x, y) => segs.some(([ax, ay, bx, by]) => {   // within 11 m of any taxiway centre line
  if (Math.min(ax, bx) - 11 > x || Math.max(ax, bx) + 11 < x || Math.min(ay, by) - 11 > y || Math.max(ay, by) + 11 < y) return false;
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0;
  return Math.hypot(ax + dx * t - x, ay + dy * t - y) < 11;
});
const rwRings = A.runways.map(r => r.b.map(p => [E(p), N(p)]));
const onRunway = (x, y) => rwRings.some(R => {   // inside a runway's outline, or within 8 m of it
  let inside = false;
  for (let i = 0, j = R.length - 1; i < R.length; j = i++) {
    const [xi, yi] = R[i], [xj, yj] = R[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  if (inside) return true;
  return R.some(([ax, ay], i) => { const [bx, by] = R[(i + 1) % R.length], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0; return Math.hypot(ax + dx * t - x, ay + dy * t - y) < 8; });
});
// taxiway lights spaced as the standards say (Todd, Dec 15, 2026: ICAO Annex 14 / FAA EB-92): along each line, one
// metre at a time, the bend's radius read from the heading change over 30 m; blue edge lights 60 m apart on a
// straight (radius 900 m+), 30 m on a gentle bend, 15 m on a tight one; green centre line lights 30 m, 15 m (radius
// 401-899 m), 7.5 m (400 m or less). Walked along the whole line, so no clusters where OpenStreetMap's pieces meet.
const EDGE_SPACING = r => r >= 900 ? 60 : r > 400 ? 30 : 15, CENTRE_SPACING = r => r >= 900 ? 30 : r > 400 ? 15 : 7.5;
function walkLights(P, spacing, put) {
  const Q = [P[0]];
  for (let i = 1; i < P.length; i++) {
    const [ax, ay] = P[i - 1], [bx, by] = P[i], d = Math.hypot(bx - ax, by - ay), n = Math.ceil(d);
    for (let k = 1; k <= n; k++) Q.push([ax + (bx - ax) * k / n, ay + (by - ay) * k / n]);
  }
  if (Q.length < 2) return;
  const head = i => { const a = Q[Math.max(0, i - 6)], b = Q[Math.min(Q.length - 1, i + 6)]; return Math.atan2(b[1] - a[1], b[0] - a[0]); };
  const radius = i => { const lo = Math.max(0, i - 15), hi = Math.min(Q.length - 1, i + 15); if (hi - lo < 10) return 1e9;
    let t = Math.abs(head(hi) - head(lo)); if (t > Math.PI) t = 2 * Math.PI - t; return t < 1e-3 ? 1e9 : (hi - lo) / t; };
  let due = 1;   // a light at the start, then whenever a full spacing has been covered
  for (let i = 0; i < Q.length; i++) {
    if (due >= 1) { due -= 1; const h = head(i); put(Q[i][0], Q[i][1], Math.cos(h), Math.sin(h)); }
    due += 1 / spacing(radius(i));
  }
}
const centre = [];
taxi.forEach(l => {
  walkLights(l.map(p => [E(p), N(p)]), EDGE_SPACING, (x, y, ux, uy) => {   // blue edge lights 12 m either side
    for (const k of [1, -1]) { const ex = x - uy * 12 * k, ey = y + ux * 12 * k;
      if (!onTaxiway(ex, ey) && !onRunway(ex, ey)) edge.push(ex, 0.4, -ey); }
  });
  walkLights(curvy(l, 24).map(p => [E(p), N(p)]), CENTRE_SPACING, (x, y) => {   // green on the yellow line
    if (!onRunway(x, y)) centre.push(x, 0.12, -y);
  });
});
A.runways.forEach(r => {   // white edge lights along each runway's long sides, 60 m apart
  const P = r.b.map(p => [E(p), N(p)]);
  for (let i = 0; i < P.length; i++) {
    const [ax, ay] = P[i], [bx, by] = P[(i + 1) % P.length], d = Math.hypot(bx - ax, by - ay); if (d < 300) continue;
    for (let s = 0; s <= d; s += 60) rwy.push(ax + (bx - ax) * s / d, 0.4, -(ay + (by - ay) * s / d));
  }
});
// the fixtures themselves, seen by day: white dots along the runways, blue along the taxiways, a few pixels across at
// any distance (as on Inbound's SFO)
[[rwy, '#ffffff', 5], [edge, '#8aa6ff', 3], [centre, '#7fd08a', 2]].forEach(([pts, c, sz]) => { if (!pts.length) return;
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const p = new THREE.Points(geo, new THREE.PointsMaterial({color: c, size: sz, sizeAttenuation: false, map: glow, transparent: true,
    depthWrite: false})); p.renderOrder = 9998; scene.add(p); });
lights(nightPts.city, '#ffd9a0', 2.2); lights(nightPts.street, '#ffb35a', 3.2); lights(edge, '#4f7dff', 2.2); lights(centre, '#3dff6a', 1.8); lights(rwy, '#fff4d6', 3);
// floodlit stands at night (Dec 14, 2026): a soft pool of warm light on the ground under every stand, added on
const poolMat = new THREE.MeshBasicMaterial({map: canvasTex(128, 128, (g, w, h) => {
  // a gentle fall-off (Todd, Dec 15, 2026: 'too abrupt ... a hair too bright ... the shape is too discrete'): a bell curve
  // reaching nothing at the edge, so neighbouring pools melt into one another instead of showing their rims
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (let i = 0; i <= 10; i++) { const r = i / 10, a = Math.pow(1 - r * r, 3); gr.addColorStop(r, `rgba(255,214,155,${a.toFixed(3)})`); }
  g.fillStyle = gr; g.fillRect(0, 0, w, h); }), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide});
const pools = (() => {
  const v = [], uv = [], ix = [], R = 72;
  Object.values(stands).forEach(st => {
    const c = st.nose ? [st.nose[0] + st.u[0] * 18, st.nose[1] + st.u[1] * 18] : [st.x, st.z], k = v.length / 3;
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => { v.push(c[0] + a * R, 0.55, c[1] + b * R); uv.push((a + 1) / 2, (b + 1) / 2); });
    ix.push(k, k + 2, k + 1, k, k + 3, k + 2);
  });
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(ix);
  const m = new THREE.Mesh(geo, poolMat); m.visible = false; m.renderOrder = 5; scene.add(m); return m;
})();
let nightOn = 0;

// clouds: soft puffs at the reported base, drifting with the wind; their shadows sliding over the ground
const puffTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  for (let k = 0; k < 22; k++) {
    const x = 30 + Math.random() * 68, y = 44 + Math.random() * 44, r = 14 + Math.random() * 26;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  }
  return new THREE.CanvasTexture(c);
})();
const shadowTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256);
  for (let k = 0; k < 13; k++) {
    const x = Math.random() * 256, y = Math.random() * 256, r = 16 + Math.random() * 30;
    for (const [dx, dy] of [[0, 0], [256, 0], [-256, 0], [0, 256], [0, -256]]) {   // drawn wrapped so the tile repeats
      const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.7, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    }
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
})();
const SHADE_M = 1100;   // one tile of cloud shadows, metres
const AREA = span * 5, PA = Math.min(span * 2.5, 2800);   // PA: where the cloud puffs drift (wrapping round)
const cloudShade = new THREE.Mesh(new THREE.PlaneGeometry(AREA, AREA), new THREE.MeshBasicMaterial({color: '#000', alphaMap: shadowTex,
  transparent: true, opacity: 0, depthWrite: false}));
cloudShade.rotation.x = -Math.PI / 2; cloudShade.position.set(cx, 0.6, cz); cloudShade.renderOrder = order++;
shadowTex.repeat.set(AREA / SHADE_M, AREA / SHADE_M); scene.add(cloudShade);
const cloudGroup = new THREE.Group(); scene.add(cloudGroup);
const puffMat = new THREE.SpriteMaterial({map: puffTex, transparent: true, depthWrite: false, fog: true});
// rain (Todd, Dec 15, 2026, LHR: 'it looks like falling tinsel'): every streak had been the same bright 7 m line,
// spread over a 1,400 m column round the point looked at, so from the usual height they read as one flat sheet of
// glitter. Now the drops fill a box round the camera itself (so near ones are big and far ones small), each a soft
// streak that fades from nothing at its tail to its own brightness at its head, dimmer towards the box's edge,
// falling 7-11 m/s along the wind, and never drawn under the ground
// Two layers: near drops in a box round the camera, and a fainter far layer over the airport round the point looked at,
// whose short streaks read as a haze of rain rather than glitter.
function rainLayer(n, box, len, glow, near) {
  const geo = new THREE.BufferGeometry(), pos = new Float32Array(n * 6), col = new Float32Array(n * 6);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mesh = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({vertexColors: true, transparent: true, opacity: 0.5,
    depthWrite: false, fog: false, blending: THREE.AdditiveBlending}));
  mesh.frustumCulled = false; mesh.visible = false; scene.add(mesh);
  const drop = new Float32Array(n * 3), speed = new Float32Array(n), shine = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    drop[i * 3] = Math.random() * box; drop[i * 3 + 1] = Math.random() * box; drop[i * 3 + 2] = Math.random() * box;
    speed[i] = 7 + Math.random() * 4; shine[i] = glow[0] + Math.random() * (glow[1] - glow[0]);
  }
  const wrap = (v, lo) => lo + ((((v - lo) % box) + box) % box);
  function step(dt, wx, wz) {
    const c = near ? camera.position : controls.target, h = box / 2;
    const x0 = c.x - h, z0 = c.z - h, y0 = near ? Math.max(0, c.y - box * 0.7) : 0;
    const cy = near ? c.y : box / 2;
    for (let i = 0; i < n; i++) {
      const k = i * 3, v = speed[i], o = i * 6;
      drop[k] += wx * 0.5 * dt; drop[k + 1] -= v * dt; drop[k + 2] += wz * 0.5 * dt;
      const x = wrap(drop[k], x0), y = wrap(drop[k + 1], y0), z = wrap(drop[k + 2], z0);
      if (y < 0.2) { pos.fill(0, o, o + 6); continue; }
      const l = Math.hypot(wx * 0.5, v, wz * 0.5), ln = len * v / 9;
      pos[o] = x - wx * 0.5 / l * ln; pos[o + 1] = y + v / l * ln; pos[o + 2] = z - wz * 0.5 / l * ln;
      pos[o + 3] = x; pos[o + 4] = y; pos[o + 5] = z;
      const d = Math.hypot(x - c.x, y - cy, z - c.z) / h, bb = shine[i] * Math.max(0, 1 - d * d);
      col[o] = col[o + 1] = col[o + 2] = 0;
      col[o + 3] = bb * 0.78; col[o + 4] = bb * 0.84; col[o + 5] = bb * 0.9;
    }
    geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
  }
  return {mesh, step};
}
const RAIN_LAYERS = [rainLayer(14000, 340, 4.5, [0.4, 1], true), rainLayer(16000, 1600, 9, [0.12, 0.32], false)];
const rain = {set visible(v) { RAIN_LAYERS.forEach(r => { r.mesh.visible = v; }); }, get visible() { return RAIN_LAYERS[0].mesh.visible; },
  material: {set opacity(o) { RAIN_LAYERS.forEach(r => { r.mesh.material.opacity = o; }); }}};

const COVER = {FEW: 0.2, SCT: 0.42, BKN: 0.72, OVC: 1, OVX: 1, VV: 1};
const PRESETS = {   // the weather menu's choices besides the live report
  clear: {clouds: [], wx: '', visib_sm: 10, wspd_kt: 5, wdir: 270},
  few: {clouds: [['FEW', 3500]], wx: '', visib_sm: 10, wspd_kt: 8, wdir: 270},
  bkn: {clouds: [['SCT', 2500], ['BKN', 4500]], wx: '', visib_sm: 10, wspd_kt: 10, wdir: 250},
  ovc: {clouds: [['OVC', 1500]], wx: '', visib_sm: 7, wspd_kt: 10, wdir: 220},
  rain: {clouds: [['BKN', 1200], ['OVC', 2500]], wx: 'RA', visib_sm: 3, wspd_kt: 15, wdir: 190},
  fog: {clouds: [['OVC', 200]], wx: 'FG', visib_sm: 0.5, wspd_kt: 2, wdir: 270},
};
const W3 = {time: null, live: null, choice: 'live', wx: PRESETS.clear, cover: 0, rain: 0, fogM: null, wind: [0, 0], play: false};

function setClouds(wx) {
  cloudGroup.clear();
  let cover = 0;
  (wx.clouds || []).forEach(([c, base]) => {
    const f = COVER[c] || 0; cover = Math.max(cover, f);
    if (/FG/.test(wx.wx || '') || !f || f >= 1) return;
    // drawn far lower than the real base (750 m and up): 150-230 m, so they drift through the camera's usual view
    const y = Math.min(110, (base || 3000) * 0.3048 * 0.08) + 120, n = Math.round(f * 60);
    for (let k = 0; k < n; k++) {   // a cluster of puffs per cloud
      const x = cx + (Math.random() - 0.5) * PA, z = cz + (Math.random() - 0.5) * PA, s = 90 + Math.random() * 130;
      for (let j = 0; j < 7; j++) {
        const sp = new THREE.Sprite(puffMat);
        sp.position.set(x + (Math.random() - 0.5) * s, y + Math.random() * s * 0.2, z + (Math.random() - 0.5) * s * 0.6);
        sp.scale.set(s * (0.6 + Math.random() * 0.6), s * 0.45, 1); cloudGroup.add(sp);
      }
    }
  });
  return cover;
}
function useWeather(wx) {
  W3.wx = wx; W3.cover = setClouds(wx);
  const w = wx.wx || '';
  W3.rain = /TS|\+RA|\+SH/.test(w) ? 1 : /RA|SH/.test(w) ? 0.65 : /DZ/.test(w) ? 0.3 : 0;
  const vis = wx.visib_sm == null ? 10 : wx.visib_sm;
  W3.fogM = /FG/.test(w) ? Math.max(200, vis * 1609) : (/BR|HZ|FU/.test(w) || vis < 6) ? vis * 1609 : null;
  const sp = (wx.wspd_kt || 0) * 0.514, dir = ((wx.wdir == null ? 270 : wx.wdir) + 180) * RAD;   // blowing toward
  W3.wind = [Math.sin(dir) * sp, -Math.cos(dir) * sp];   // x east, z south
  shadowTex.rotation = 0;
  sky();
}
function sky() {
  const ms = W3.time == null ? Date.now() : W3.time, s = sunAt(ms, lat0, lon0);
  const day = smooth(-7, 6, s.alt), low = smooth(0, 22, s.alt), dusk = Math.exp(-(((s.alt - 1) / 7) ** 2)) * (s.alt > -8 ? 1 : 0);
  const cov = W3.cover, ovc = smooth(0.6, 1, cov), grey = Math.max(ovc * 0.85, W3.rain * 0.9, W3.fogM ? 0.7 : 0);
  // sky and fog colour: deep blue night, warm at sunrise and sunset, blue-grey by day, greyer under cloud
  let c = lerpC('#060d1c', '#7e8fa6', smooth(-12, -3, s.alt));
  c.lerp(col('#e8a77a'), dusk * 0.7 * (1 - grey * 0.7));
  c.lerp(lerpC('#bcd2e6', '#aeb5bc', grey), day * smooth(2, 14, s.alt));
  scene.background = c; scene.fog.color.copy(c);
  const far = W3.fogM ? Math.min(9000, W3.fogM * 1.3 + 300) : 9000;
  scene.fog.far = far; scene.fog.near = W3.fogM ? Math.max(20, far * 0.12) : 2500;
  // the sun (or the moon's faint light) from where it really is
  const up = s.alt > 0, a = (up ? Math.max(s.alt, 3) : 35) * RAD, z = (up ? s.az : (s.az + 180) % 360) * RAD;
  sun.position.set(cx + Math.sin(z) * Math.cos(a) * half * 2, Math.sin(a) * half * 2, cz - Math.cos(z) * Math.cos(a) * half * 2);
  sun.intensity = up ? 2.8 * smooth(-1, 10, s.alt) * (1 - 0.9 * ovc) * (1 - 0.35 * W3.rain) : 0.12 * (1 - ovc);
  sun.color.copy(up ? lerpC('#ff9a55', '#fff3df', low) : col('#9fb3d9'));
  hemi.intensity = mix(0.07, 1.25, day) * (1 - 0.15 * grey) + ovc * 0.35 * day;
  hemi.color.copy(lerpC('#2b3a5c', '#eef3f7', day)); hemi.groundColor.copy(lerpC('#1a1814', '#6f6a5e', day));
  renderer.toneMappingExposure = mix(1.1, 1.05, day);
  const night = 1 - smooth(-5, 3, s.alt), on = Math.max(night, grey * 0.25 * (1 - low));
  nightFill.intensity = night * 0.14;
  wallMat.emissiveIntensity = on * 1.3;
  signMats.forEach(m => { m.emissiveIntensity = on * 0.9; });
  yellow.emissiveIntensity = on * 0.55; groundNumMats.forEach(m => { m.emissiveIntensity = on * 0.75; });
  lightSets.forEach(p => { p.material.opacity = Math.min(1, on * 1.1); p.visible = on > 0.03; });
  nightOn = on; poolMat.opacity = on * 0.13; pools.visible = on > 0.03;
  puffMat.color.copy(lerpC('#2a3346', '#ffffff', day)).lerp(col('#ffc79a'), dusk * 0.5).lerp(col('#a8afb7'), grey * 0.6);
  puffMat.opacity = mix(0.3, 0.5, cov);   // thin enough to see the gates through
  cloudShade.material.opacity = day * low * (cov < 0.9 ? 0.45 + cov * 0.3 : 0);
  rain.visible = W3.rain > 0; rain.material.opacity = 0.35 + 0.45 * W3.rain;
  label(ms, s);
}
function label(ms, s) {
  const t = document.getElementById('todtxt');
  if (t) t.textContent = (W3.time == null ? 'Now ' : '') + clockTxt(ms) + ' in ' + PLACE +
    (s.alt > 0 ? ` · sun ${Math.round(s.alt)}° up` : s.alt > -6 ? ' · twilight' : ' · night');
  const sl = document.getElementById('tod'); if (sl && document.activeElement !== sl) { const p = localParts(ms); sl.value = p[3] * 60 + p[4]; }
  const w = document.getElementById('wxtxt'), x = W3.wx; if (!w) return;
  if (W3.choice !== 'live') { w.textContent = 'Chosen weather, not the real report.'; return; }
  if (!W3.live) { w.textContent = 'Live weather not available: showing a clear day.'; return; }
  const sky = (x.clouds || []).length ? x.clouds.map(([c, b]) => ({FEW: 'a few clouds', SCT: 'scattered clouds', BKN: 'broken clouds',
    OVC: 'overcast', VV: 'sky hidden'}[c] || c) + (b ? ` at ${b.toLocaleString()} ft` : '')).join(', ') : 'clear';
  const f = x.temp_c == null ? '' : `${Math.round(x.temp_c)}°C (${Math.round(x.temp_c * 9 / 5 + 32)}°F), `;
  const wind = x.wspd_kt ? `wind ${x.wdir == null ? 'variable' : String(Math.round(x.wdir)).padStart(3, '0') + '°'} at ${x.wspd_kt} kt` +
    (x.wgst_kt ? ` gusting ${x.wgst_kt}` : '') : 'wind calm';
  w.innerHTML = '';
  const b = document.createElement('span');
  b.textContent = `${x.icao} at ${x.time ? clockTxt(x.time * 1000) : '?'}: ${f}${wind}, ${x.visib_sm == null ? '?' : x.visib_sm >= 10 ? '10+' : x.visib_sm} miles, ${sky}` +
    (x.wx ? ` (${x.wx})` : '') + '.';
  const r = document.createElement('code'); r.textContent = x.raw || ''; w.append(b, r);
}
async function fetchLive() {
  if (!cfg.weather) return null;
  try {
    const r = await fetch(cfg.weather, {cache: 'no-store'}); if (!r.ok) return null;
    const j = await r.json(); return j && j.raw ? j : null;
  } catch (e) { return null; }
}
async function chooseWeather(k) {
  W3.choice = k; if (ui('wx')) ui('wx').value = k;
  if (k === 'live') { W3.live = W3.live || await fetchLive(); useWeather(W3.live || PRESETS.clear); }
  else useWeather(PRESETS[k]);
}
let lastSky = 0, lastFetch = Date.now();
function tick(dt) {
  if (W3.play) { W3.time = (W3.time == null ? Date.now() : W3.time) + dt * 20 * 60000; sky(); }   // 20 minutes a second
  else if (W3.time == null && performance.now() - lastSky > 30000) { lastSky = performance.now(); sky(); }
  if (W3.choice === 'live' && Date.now() - lastFetch > 10 * 60000) {   // a fresh report every 10 minutes
    lastFetch = Date.now(); fetchLive().then(j => { if (j && W3.choice === 'live') { W3.live = j; useWeather(j); } });
  }
  const [wx, wz] = W3.wind;   // clouds and their shadows drift with the wind (sped up 6x so it shows)
  cloudGroup.children.forEach(sp => {
    sp.position.x += wx * dt * 6; sp.position.z += wz * dt * 6;
    if (sp.position.x > cx + PA / 2) sp.position.x -= PA; if (sp.position.x < cx - PA / 2) sp.position.x += PA;
    if (sp.position.z > cz + PA / 2) sp.position.z -= PA; if (sp.position.z < cz - PA / 2) sp.position.z += PA;
  });
  shadowTex.offset.x -= wx * dt * 6 / SHADE_M; shadowTex.offset.y += wz * dt * 6 / SHADE_M;
  if (rain.visible) RAIN_LAYERS.forEach(r => r.step(dt, wx, wz));   // drops fall round the camera, slanted by the wind
}
const ui = id => document.getElementById(id);
if (ui('tod')) ui('tod').addEventListener('input', e => { W3.play = false; W3.time = msAtLocal(+e.target.value); sky(); });
if (ui('now')) ui('now').addEventListener('click', () => { W3.play = false; W3.time = null; sky(); });
if (ui('play')) ui('play').addEventListener('click', e => {
  W3.play = !W3.play; e.target.textContent = W3.play ? '❚❚ Pause' : '▶ Play the day'; if (!W3.play) sky();
});
if (ui('wx')) ui('wx').addEventListener('change', e => chooseWeather(e.target.value));
await chooseWeather('live');

// --- planes that move (Todd, Dec 14, 2026: 'keep refining'; Inbound's SFO has planes coming and going): for show,
// not real flights. Now and then a parked plane pushes back, taxis along OpenStreetMap's taxiway lines to the end of
// the runway in use and takes off; another lands, rolls out, turns off and taxis to an open gate, where its ground
// kit comes back. The runway in use = cfg.flow unless its tailwind passes cfg.tailwind kt, else into the live wind. At most MOVE_MAX at once.
// lights on a moving plane: a red beacon flashing while it moves, white strobes at the wingtips in the air, and the
// nose lights (taxi light on the ground at night, landing lights in the air)
const spr = (c, sz) => { const m = new THREE.Sprite(new THREE.SpriteMaterial({map: glow, color: c, transparent: true,
  depthWrite: false, blending: THREE.AdditiveBlending})); m.scale.set(sz, sz, 1); m.visible = false; return m; };
// the light a plane throws on the ground: a fan from its nose, narrow at the plane and widening ahead, fading out
// (Dec 15, 2026, Todd: a round glow stretched into an oblong ahead of the nose looked rude, 'lets fix that')
const BEAM_W = 28, BEAM_L = 50;
const beamTex = canvasTex(128, 128, (g, w, h) => {
  const im = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const t = (h - 0.5 - y) / h, u = (x + 0.5 - w / 2) / (w / 2), f = Math.abs(u) / Math.max(t, 0.02);
    const side = f < 1 ? 1 - f * f : 0, along = Math.min(1, t / 0.12) * Math.pow(1 - t, 1.4);
    const k = (h * y + x) * 4, a = side * along;
    im.data[k] = 255; im.data[k + 1] = 224; im.data[k + 2] = 170; im.data[k + 3] = Math.round(255 * a);
  }
  g.putImageData(im, 0, 0); });
// the fan's point is at one end, so each beam sits half its length ahead of where the light is
const beamGeo = new THREE.PlaneGeometry(BEAM_W, BEAM_L), beamMat = new THREE.MeshBasicMaterial({map: beamTex, transparent: true,
  opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide});
function addLights(m, p) {
  const K = planeKind(p[3], p[4]), r = K.f / 2, cy = K.bottom + r * K.hh, Ln = p[4];
  const L = {nose: spr('#fff3d6', 3.2), bea: spr('#ff3030', 5), stl: spr('#ffffff', 6), str: spr('#ffffff', 6)};
  L.nose.position.set(0, K.bottom * 0.7, -Ln / 2 - 1); L.bea.position.set(0, cy + r * K.hh + 0.4, -Ln * 0.05);
  L.stl.position.set(-p[3] / 2, cy, Ln * 0.12); L.str.position.set(p[3] / 2, cy, Ln * 0.12);
  L.beam = new THREE.Mesh(beamGeo, beamMat); L.beam.rotation.x = -Math.PI / 2; L.beam.position.set(0, 0.6, -Ln / 2 - BEAM_L / 2);
  L.beam.visible = false; L.beam.renderOrder = 6;
  // landing lights in the wing roots, runway turnoff lights either side of the nose (Todd, Dec 15, 2026: 'there are
  // takeoff lights and runway turnoff lights when they takeoff and land')
  L.ldl = spr('#fff6e0', 7); L.ldr = spr('#fff6e0', 7); L.ldl.position.set(-r * 1.7, K.bottom + 0.3, -Ln * 0.06); L.ldr.position.set(r * 1.7, K.bottom + 0.3, -Ln * 0.06);
  L.tol = spr('#ffffff', 3); L.tor = spr('#ffffff', 3); L.tol.position.set(-1.4, K.bottom * 0.8, -Ln / 2 + 2.5); L.tor.position.set(1.4, K.bottom * 0.8, -Ln / 2 + 2.5);
  L.land = new THREE.Mesh(beamGeo, beamMat); L.land.rotation.x = -Math.PI / 2; L.land.scale.set(1.6, 2.2, 1); L.land.position.set(0, 0.6, -Ln * 0.06 - BEAM_L * 1.1);
  L.turn = new THREE.Group(); [-1, 1].forEach(sg => { const g = new THREE.Group(), b = new THREE.Mesh(beamGeo, beamMat);
    b.rotation.x = -Math.PI / 2; b.scale.set(0.7, 0.5, 1); b.position.set(0, 0.6, -BEAM_L * 0.25); g.add(b); g.rotation.y = sg * 0.7; g.position.set(sg * 1.4, 0, -Ln / 2); L.turn.add(g); });
  [L.beam, L.land, L.turn].forEach(o => { o.visible = false; o.renderOrder = 6; });
  Object.values(L).forEach(o => m.add(o)); return L;
}
const MOVES = LIVE0 ? null : (() => {
  // how much is moving at once follows the airport's size when a day is replayed (Todd, Dec 15, 2026: 'some range for how
  // many gates are occupied based on the size of the airport and how many are taxiing around'): 2 at a handful of
  // gates (1 under 5 gates) up to 7 at 50 and more, for the made-up traffic too
  const NST = Object.keys(stands).length;
  let TAXI_V = 9; const TURN_V = 4.5, GATE_V = 2.2, PUSH_V = 1.4, G = 2;
  const xz = p => [E(p), -N(p)], dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  // the taxiway network: OpenStreetMap's lines, joined where they meet (2 m grid)
  const key = new Map(), pos = [], adj = [], segs = [];
  const node = q => { const k = Math.round(q[0] / G) + ',' + Math.round(q[1] / G);
    if (!key.has(k)) { key.set(k, pos.length); pos.push(q); adj.push([]); } return key.get(k); };
  D.lines.filter(l => l[0] === 'w').forEach(l => {
    let prev = null;
    l[1].map(xz).forEach(q => { const i = node(q);
      if (prev != null && prev !== i) { const w = dist(pos[prev], pos[i]); adj[prev].push([i, w]); adj[i].push([prev, w]); segs.push([prev, i]); }
      prev = i; });
  });
  function dijkstra(src, skip) {   // src: [[node, start cost]] -> {d, nx} (nx = the next node toward the source); skip(i): a node not to use
    const d = new Float64Array(pos.length).fill(Infinity), nx = new Int32Array(pos.length).fill(-1), heap = [];
    const push = (c, i) => { heap.push([c, i]); let k = heap.length - 1;
      while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
    const pop = () => { const top = heap[0], last = heap.pop();
      if (heap.length) { heap[0] = last; let k = 0;
        for (;;) { const l = 2 * k + 1, r = l + 1; let m = k;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } }
      return top; };
    src.forEach(([i, c]) => { if (c < d[i]) { d[i] = c; push(c, i); } });
    while (heap.length) { const [c, i] = pop(); if (c > d[i]) continue;
      adj[i].forEach(([j, w]) => { if (skip && skip(j)) return; if (c + w < d[j]) { d[j] = c + w; nx[j] = i; push(c + w, j); } }); }
    return {d, nx};
  }
  const walk = (i, nx) => { const out = []; while (i >= 0) { out.push(pos[i]); i = nx[i]; } return out; };
  // the runway in use: its centre line, landing threshold R0, way d, length, width
  const rws = (A.runways || []).map(r => { const c = rwCentre(r); if (!c) return null;
    const a = xz(c.l[0]), b = xz(c.l[1]); return {r, a, b, w: c.w, L: dist(a, b)}; }).filter(Boolean);
  if (!rws.length || !segs.length) {   // no runway or taxiway lines to move on: the day's planes just stand at their gates
    if (DAY) { const S = DAY.stays.filter(r => stands[String(r[0])]), occ = m => S.filter(r => r[1] < m && (r[2] < 0 || r[2] > m));
      let best = []; for (let m = 0; m < 1440; m += 30) { const o = occ(m); if (o.length > best.length) best = o; }
      let most = best.length, pick = best;
      for (let m = 360; m < 1320; m += 30) { const o = occ(m); if (o.length <= most * 0.85 && o.length >= pick.length * 0 && Math.abs(o.length - most * 0.7) < Math.abs(pick.length - most * 0.7)) pick = o; }
      pick.forEach(r => { const st = stands[String(r[0])]; if (st.plane) return;
        const p = [0, 0, 0, r[5], r[6], r[4], String(r[0]), r[3]], Ln = p[4], {c, f} = standPlane(st, Ln), hd = Math.atan2(f[0], -f[1]);
        const m = makePlane(p[3], Ln, p[5], codeOf(p)); m.position.set(c[0], 0, c[1]); m.rotation.y = -hd; scene.add(m);
        st.plane = m; st.p = p; st.kit = gear([lat0 - c[1] / KY, lon0 + c[0] / KX, (hd * 180 / Math.PI + 360) % 360, p[3], Ln]); }); }
    return null;
  }
  const along = (R, q) => (q[0] - R.R0[0]) * R.d[0] + (q[1] - R.R0[1]) * R.d[1];
  const cross = (R, q) => (q[0] - R.R0[0]) * -R.d[1] + (q[1] - R.R0[1]) * R.d[0];
  const at = (R, s, c) => [R.R0[0] + R.d[0] * s - R.d[1] * (c || 0), R.R0[1] + R.d[1] * s + R.d[0] * (c || 0)];
  const side = R => Math.sign(Object.values(stands).reduce((s, st) => s + cross(R, st.nose || [st.x, st.z]), 0)) || 1;
  const endsOf = r => { const nm = q => { let best = null; (r.r.n || []).forEach(n => { const d = dist(xz([n[1], n[2]]), q); if (!best || d < best[0]) best = [d, n[0]]; }); return best ? best[1] : ''; };
    return [[r.a, r.b], [r.b, r.a]].map(([s, e]) => ({R0: s, d: [(e[0] - s[0]) / r.L, (e[1] - s[1]) / r.L], name: nm(s)})); };
  // the runway the planes use: the longest one a taxiway reaches on the terminal side near its start (every airport
  // in 3D, Dec 15, 2026: at El Paso the longest outline was a 7.5 km oddity with no way on, and at Charlottesville the
  // taxiway lines stop at the runway's edge, not its centre line). First with taxiway points within RW_TOL 8 m of the
  // centre line, as SAN was tuned; where no runway has that, within its half width + 8 m
  const holdsOn = (r, tol) => endsOf(r).reduce((n, R) => { const sd = side(R);
    return n + pos.filter((q, i) => Math.abs(cross(R, q)) < tol && along(R, q) > -30 && along(R, q) < r.L * 0.4 &&
      adj[i].some(([j]) => Math.sign(cross(R, pos[j])) === sd && Math.abs(cross(R, pos[j])) >= tol)).length; }, 0);
  const cands = (rws.some(x => x.L <= 5600) ? rws.filter(x => x.L <= 5600) : rws).slice().sort((a, b) => b.L - a.L);
  let rw = cands[0], RW_TOL = 8;
  pick: for (const wide of [false, true]) for (const r of cands) { const tol = wide ? r.w / 2 + 8 : 8; if (holdsOn(r, tol)) { rw = r; RW_TOL = tol; break pick; } }
  // each runway that may be used knows its two ends; an end knows its runway (R.rw), length, width and how near the
  // centre line a taxiway point counts as on it
  const strip = (r, tol) => { if (r.ends) return r; r.tol = tol; r.lastArr = -1e9; r.ends = endsOf(r);
    r.ends.forEach(R => { R.rw = r; R.L = r.L; R.w = r.w; }); return r; };
  strip(rw, RW_TOL);
  const ends = rw.ends;
  // which gates see the coming and going (Todd, same day: 'more planes at Terminal 3 where United Delta and Alaska are
  // moving around since that's what people see and less at Southwest'): a stand is picked by its airline's weight
  const WEIGHT = {UA: 3, DL: 3, AS: 3, WN: 0.2};
  const pick = (list, colourOf) => { const br = cfg.brands || {};
    const wt = list.map(g => WEIGHT[br[String(colourOf(g) || '').toUpperCase()]] || 1);
    let r = Math.random() * wt.reduce((a, b) => a + b, 0);
    for (let i = 0; i < list.length; i++) { r -= wt[i]; if (r <= 0) return list[i]; }
    return list[list.length - 1]; };
  const offRunway = (R, i) => { const c = Math.abs(cross(R, pos[i])); return c > R.w / 2 + 12 && c < 170; };
  // where a taxiway meets the runway's centre line (Todd, Dec 15, 2026: a plane 'turned off the runway not even on the
  // taxiway': exits and line-ups were any taxiway point beside the runway, reached straight across the grass)
  const onRunway = (R, i) => Math.abs(cross(R, pos[i])) < R.rw.tol && along(R, pos[i]) > -30 && along(R, pos[i]) < R.L + 30;
  // the first point of a way off the runway that is clear of it (holding short), counted from its runway end
  const clearOf = (R, way) => { const k = way.findIndex(q => Math.abs(cross(R, q)) > R.w / 2 + 30); return k < 0 ? way.length - 1 : k; };

  // a stand's plane: centre, nose way, length; where it pushes back to (a taxi line behind it) and that line's ends
  function standPlane(st, Ln) {
    if (st.nose) { const k = st.wheel ? 0.4 : 0.5; return {c: [st.nose[0] + st.u[0] * Ln * k, st.nose[1] + st.u[1] * Ln * k], f: [-st.u[0], -st.u[1]]}; }
    const h = st.h * Math.PI / 180; return {c: [st.x, st.z], f: [Math.sin(h), -Math.cos(h)]};
  }
  // A stand deep in an alley with no taxi line drawn near it (OpenStreetMap's lane is missing; Dec 16, 2026: at
  // Charlotte and JFK such planes could only appear and vanish at their gates) takes the nearest line behind it up to
  // PUSH_FAR_M away that it can be pushed to without crossing a terminal's wall
  const PUSH_FAR_M = 500, walls = [];
  T.forEach(t => { const P = t[1].map(xz); P.forEach((q, i) => { const r = P[(i + 1) % P.length]; if (dist(q, r) > 0.5) walls.push([q, r]); }); });
  const crossing = (a, b, c, d) => { const cr = (o, q, r) => (q[0] - o[0]) * (r[1] - o[1]) - (q[1] - o[1]) * (r[0] - o[0]);
    return cr(a, b, c) * cr(a, b, d) < 0 && cr(c, d, a) * cr(c, d, b) < 0; };
  // only lines joined to the main taxiway network count (a stray piece of lane leads nowhere)
  // (the main network = the joined-up piece with the most taxiway points on the runways times stands within 300 m of
  // it, then the most points; El Paso's biggest piece is the army airfield next door, Hilo's runways have pieces of
  // their own with no stands)
  const comp = new Int32Array(pos.length).fill(-1), compN = [];
  for (let i = 0, c = 0; i < pos.length; i++) { if (comp[i] >= 0) continue; let n = 0; const todo = [i]; comp[i] = c;
    while (todo.length) { const j = todo.pop(); n++; adj[j].forEach(([k]) => { if (comp[k] < 0) { comp[k] = c; todo.push(k); } }); }
    compN.push([0, 0, n]); c++; }
  pos.forEach((q, i) => { if (cands.some(r => { const dx = (r.b[0] - r.a[0]) / r.L, dz = (r.b[1] - r.a[1]) / r.L, a = (q[0] - r.a[0]) * dx + (q[1] - r.a[1]) * dz;
    return a > -30 && a < r.L + 30 && Math.abs((q[0] - r.a[0]) * -dz + (q[1] - r.a[1]) * dx) < r.w / 2 + 8; })) compN[comp[i]][0]++; });
  Object.values(stands).forEach(st => { const at0 = st.nose || [st.x, st.z], seen = new Set();
    pos.forEach((q, i) => { if (!seen.has(comp[i]) && dist(q, at0) < 300) seen.add(comp[i]); });
    seen.forEach(c => { compN[c][1]++; }); });
  const mainComp = compN.reduce((m, x, c) => { const y = compN[m]; return (x[0] * x[1] - y[0] * y[1] || x[2] - y[2]) > 0 ? c : m; }, 0);
  const pushMemo = new Map();
  function pushPoint(c, f, Ln) {
    const key = c[0].toFixed(1) + ',' + c[1].toFixed(1) + ',' + f[0].toFixed(2) + ',' + Ln;
    if (pushMemo.has(key)) return pushMemo.get(key);
    const t = [c[0] - f[0] * (Ln / 2 + 35), c[1] - f[1] * (Ln / 2 + 35)]; let best = null; const far = [];
    segs.forEach(([a, b]) => {
      if (comp[a] !== mainComp) return;
      const A0 = pos[a], B0 = pos[b], dx = B0[0] - A0[0], dz = B0[1] - A0[1], L2 = dx * dx + dz * dz || 1e-9;
      const k = Math.max(0, Math.min(1, ((t[0] - A0[0]) * dx + (t[1] - A0[1]) * dz) / L2)), q = [A0[0] + dx * k, A0[1] + dz * k];
      if ((q[0] - c[0]) * -f[0] + (q[1] - c[1]) * -f[1] < Ln / 2 + 8) return;
      const d = dist(q, t); if (d < 220 && (!best || d < best.d)) best = {d, q, a, b}; else if (d < PUSH_FAR_M) far.push({d, q, a, b});
    });
    if (!best) best = far.sort((x, y) => x.d - y.d).slice(0, 40).find(x => !walls.some(w => crossing(c, x.q, w[0], w[1]))) || null;
    pushMemo.set(key, best);
    return best;
  }
  // a path drawn as a smooth curve: Chaikin twice, then points every 2 m
  function smooth(P, k) {
    for (let r = 0; r < (k == null ? 2 : k); r++) {
      const o = [P[0]];
      for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1];
        o.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); }
      o.push(P[P.length - 1]); P = o;
    }
    const out = [P[0]];
    for (let i = 1; i < P.length; i++) { const a = out[out.length - 1], b = P[i], d = dist(a, b);
      if (d < 0.05) continue; const n = Math.ceil(d / 2); const s = out[out.length - 1];
      for (let j = 1; j <= n; j++) out.push([s[0] + (b[0] - s[0]) * j / n, s[1] + (b[1] - s[1]) * j / n]); }
    return out;
  }
  const bez = (p0, p1, p2, p3, n) => Array.from({length: n + 1}, (_, i) => { const t = i / n, u = 1 - t;
    return [0, 1].map(k => u * u * u * p0[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t * t * t * p3[k]); });
  // a phase: points, a speed profile (limits, then accelerate/brake passes) and the time at each point
  function phase(P, o) {
    const n = P.length, s = [0], hd = [];
    for (let i = 1; i < n; i++) s.push(s[i - 1] + dist(P[i - 1], P[i]));
    for (let i = 0; i < n; i++) { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)];
      hd.push(Math.atan2(b[0] - a[0], -(b[1] - a[1]))); }
    const v = new Array(n);
    for (let i = 0; i < n; i++) {
      let lim = typeof o.vmax === 'function' ? o.vmax(s[i], s[n - 1]) : o.vmax;
      if (o.turns) { const a = hd[Math.max(0, i - 6)], b = hd[Math.min(n - 1, i + 6)];
        let t = Math.abs(b - a); if (t > Math.PI) t = 2 * Math.PI - t; if (t > 0.35) lim = Math.min(lim, TURN_V); }
      v[i] = lim;
    }
    v[0] = Math.min(v[0], o.v0 || 0.4);
    for (let i = 1; i < n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * (o.acc || 0.8) * (s[i] - s[i - 1])));
    v[n - 1] = Math.min(v[n - 1], o.v1 == null ? 0.3 : o.v1);
    for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * (o.dec || 1) * (s[i + 1] - s[i])));
    const t = [0];
    for (let i = 1; i < n; i++) t.push(t[i - 1] + (s[i] - s[i - 1]) / Math.max(0.25, (v[i] + v[i - 1]) / 2));
    return {P, s, hd, t, T: t[n - 1], rev: !!o.rev, y: o.y, pitch: o.pitch, wait: o.wait || 0, ground: !o.y};
  }
  const lerpA = (a, b, k) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * k; };
  const idxAt = (ph, tau) => { let lo = 0, hi = ph.t.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (ph.t[mid] <= tau) lo = mid; else hi = mid; } return lo; };
  // the ground still ahead of a moving plane (every 10 m), and whether a new trip's ground would meet an opposite one
  function groundLeft(v) {
    const out = [];
    v.phases.forEach((ph, k) => { if (k < v.i || !ph.ground) return;
      const i0 = k === v.i ? idxAt(ph, Math.max(0, v.tau - ph.wait)) : 0;
      for (let i = i0; i < ph.P.length; i += 5) out.push(ph.P[i]); });
    return out;
  }
  // a trip clashes with one the other way where they would meet head on (with an arrival still in the air, only at about
  // the same time, CLASH_S): arrivals
  // and departures share SAN's one long taxiway; going the same way a plane just queues behind (the ahead check in step)
  const CLASH_S = 180;
  function timed(phases, from, tau) {   // [point, way, seconds from now] along the ground phases still to come
    const out = []; let t0 = 0;
    phases.forEach((ph, k) => { if (k < from) return;
      const start = k === from ? -tau : t0;
      if (ph.ground) { const P = [], T = []; for (let i = 0; i < ph.P.length; i += 5) { P.push(ph.P[i]); T.push(start + ph.wait + ph.t[i]); }
        P.forEach((q, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = dist(a, b) || 1;
          if (T[i] >= -5) out.push([q, [(b[0] - a[0]) / l, (b[1] - a[1]) / l], T[i]]); }); }
      t0 = start + ph.wait + ph.T; });
    return out;
  }
  // With several runways in use (a big airport) trips of one kind can meet head on too (arrivals from two runways on
  // one taxiway), and a trip refused wherever its way overlaps another's would leave little moving: there a trip is
  // refused only where the two would be on the same stretch within CLASH_GROUND_S of each other
  const CLASH_GROUND_S = 150;
  function clash(phases, kind, R) {
    const mine = timed(phases, 0, 0), many = ACTIVE.length > 1;
    return moving.some(v => { if (v.kind === kind && v.R.rw === R.rw) return false;
      const theirs = timed(v.phases, v.i, v.tau); let n = 0;
      const air = v.kind === 'arr' && v.i === 0;   // an arrival still in the air: its taxi time is only an estimate
      const within = air ? CLASH_S : many ? CLASH_GROUND_S : Infinity;
      mine.forEach(([q, u, t]) => { if (theirs.some(([r, w, s]) => dist(q, r) < 35 && u[0] * w[0] + u[1] * w[1] < -0.3 && Math.abs(t - s) < within)) n++; });
      return n > 6; });
  }
  function place(m, ph, tau) {
    const t = ph.t; let lo = 0, hi = t.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (t[mid] <= tau) lo = mid; else hi = mid; }
    const k = Math.max(0, Math.min(1, (tau - t[lo]) / ((t[hi] - t[lo]) || 1))), a = ph.P[lo], b = ph.P[hi];
    const s = ph.s[lo] + (ph.s[hi] - ph.s[lo]) * k;
    let h = lerpA(ph.hd[lo], ph.hd[hi], k); if (ph.rev) h += Math.PI;
    m.position.set(a[0] + (b[0] - a[0]) * k, ph.y ? ph.y(s) : 0, a[1] + (b[1] - a[1]) * k);
    m.rotation.order = 'YXZ'; m.rotation.y = -h; m.rotation.x = ph.pitch ? ph.pitch(s) : 0;
  }
  // a plane's body as two segments (fuselage, wings) with their half thickness, for the safety net in step
  function body(m, p) {
    const th = m.rotation.y, F = [-Math.sin(th), -Math.cos(th)], Rg = [-F[1], F[0]], x = m.position.x, z = m.position.z, L = p[4], S = p[3];
    return [[[x + F[0] * L / 2, z + F[1] * L / 2], [x - F[0] * L / 2, z - F[1] * L / 2], S > 45 ? 3.2 : 2.3],
      [[x + Rg[0] * S / 2, z + Rg[1] * S / 2], [x - Rg[0] * S / 2, z - Rg[1] * S / 2], 1.8]];
  }
  const segGap = (a, b, c, d) => {
    const pt = (q, u, w) => { const dx = w[0] - u[0], dz = w[1] - u[1], l = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((q[0] - u[0]) * dx + (q[1] - u[1]) * dz) / l)); return Math.hypot(q[0] - u[0] - t * dx, q[1] - u[1] - t * dz); };
    const cr = (o, q, r) => (q[0] - o[0]) * (r[1] - o[1]) - (q[1] - o[1]) * (r[0] - o[0]);
    if (cr(a, b, c) * cr(a, b, d) < 0 && cr(c, d, a) * cr(c, d, b) < 0) return 0;
    return Math.min(pt(a, c, d), pt(b, c, d), pt(c, a, b), pt(d, a, b));
  };
  const gapTo = (v, w) => { let g = 1e9; for (const x of body(v.m, v.p)) for (const y of body(w.m, w.p)) g = Math.min(g, segGap(x[0], x[1], y[0], y[1]) - x[2] - y[2]); return g; };
  // --- the runways in use (Todd, Dec 16, 2026, Denver: 'most of the 3d airports show no activity of planes ... just
  // enough where it looks like an airport'). One runway carried everything, and at a big airport it was the longest,
  // often kilometres from the gates, so the few planes allowed to move at once were all on a long taxi. Now an airport
  // uses one runway per 45 stands (4 at most): the first as before, then the ones that serve the stands with the
  // shortest taxi, never two that cross, never one reached only across another. With two or more, the one nearest for
  // leaving takes the departures and the next the arrivals (then turn about); each trip takes the runway of its kind
  // with the shortest taxi (a departure counts 400 m for each plane already queued for it). With little wind each
  // runway is used from the end that gives the shortest taxi, parallel runways the same way. A taxi route never uses
  // the far side of its own runway or the pavement of another runway in use.
  const coreOf = (r, q) => { const R = r.ends[0], a = along(R, q); return Math.abs(cross(R, q)) < r.w / 2 + 5 && a > -30 && a < r.L + 30; };
  const inStripR = (r, q) => { const R = r.ends[0], a = along(R, q); return Math.abs(cross(R, q)) < r.w / 2 + 25 && a > -150 && a < r.L + 150; };
  let ACTIVE = [rw], ACTIVE_N = 0;
  const skipFor = R => { const sd = side(R), others = ACTIVE.filter(r => r !== R.rw);
    return i => sd * cross(R, pos[i]) < -(R.w / 2 + 5) || others.some(r => coreOf(r, pos[i])); };
  const TD = 380;   // touchdown, metres past the runway's start
  function endData(R) {   // an end's hold short of its start, its taxiway points past touchdown, and the ways worked out so far
    if (R.data && R.data.n === ACTIVE_N) return R.data;
    const sd = side(R), on = pos.map((q, i) => i).filter(i => onRunway(R, i));
    const holds = on.filter(i => along(R, pos[i]) < R.L * 0.4 && adj[i].some(([j]) => Math.sign(cross(R, pos[j])) === sd && !onRunway(R, j)));
    const H = holds.length ? holds.reduce((m, i) => along(R, pos[i]) < along(R, pos[m]) ? i : m) : -1;
    const by = (lo, hi) => on.filter(i => along(R, pos[i]) > lo && along(R, pos[i]) < hi).sort((a, b) => along(R, pos[a]) - along(R, pos[b]));
    return R.data = {n: ACTIVE_N, sd, H, skip: skipFor(R), dep: null, rate: null, near: by(TD + 1050, R.L - 60), far: by(TD + 250, R.L + 30).reverse(), from: new Map()};
  }
  const depWays = R => { const D = endData(R); return D.H < 0 ? null : D.dep || (D.dep = dijkstra([[D.H, 0]], D.skip)); };
  const via = (w, pb) => { const a = w.d[pb.a] + dist(pb.q, pos[pb.a]), b = w.d[pb.b] + dist(pb.q, pos[pb.b]); return a <= b ? [pb.a, a] : [pb.b, b]; };
  // the way in from a runway end to a stand's taxi line: off at the first exit well past touchdown (a short runway:
  // its last way off) whose shortest way to the stand leaves the runway toward the terminals, not pointing back
  function exitWay(R, pb) {
    const D = endData(R);
    for (const list of [D.near, D.far]) for (const X of list) {
      let w = D.from.get(X); if (!w) D.from.set(X, w = dijkstra([[X, 0]], D.skip));
      const [e, cost] = via(w, pb); if (!isFinite(cost) || e === X) continue;
      const idx = []; for (let i = e; i >= 0; i = w.nx[i]) idx.push(i); idx.reverse();   // from the exit to the stand's taxi line
      const n1 = idx[1];
      if (Math.sign(cross(R, pos[n1])) === D.sd && !onRunway(R, n1) && along(R, pos[n1]) > along(R, pos[X]) - 25) return {X, cost, path: idx.map(i => pos[i])};
    }
    return null;
  }
  const PB = {}; Object.keys(stands).forEach(g => { const q = standPlane(stands[g], 38), b = pushPoint(q.c, q.f, 38); if (b) PB[g] = b; });
  const PBS = Object.values(PB);
  const med = a => { a = a.filter(isFinite).sort((x, y) => x - y); return a.length ? a[a.length >> 1] : Infinity; };
  function rate(R) {   // how an end serves the stands: the middle taxi out and in (m), and the share of stands it reaches
    const D = endData(R); if (D.rate) return D.rate;
    const w = depWays(R), dep = w ? PBS.map(b => via(w, b)[1]) : [], arr = PBS.map(b => { const x = exitWay(R, b); return x ? x.cost : Infinity; });
    const share = a => a.filter(isFinite).length / Math.max(1, PBS.length);
    return D.rate = {dep: med(dep), arr: med(arr), depReach: share(dep), arrReach: share(arr)};
  }
  const serves = r => Math.min(...r.ends.map(R => { const x = rate(R); return x.depReach >= 0.3 && x.arrReach >= 0.3 ? x.dep + x.arr : Infinity; }));
  const WANT = Math.max(1, Math.min(4, Math.ceil(NST / 45)));
  const setupT = performance.now();
  if (WANT > 1) {
    const reach = r => [at(r.ends[0], -600, 0), at(r.ends[0], r.L + 600, 0)];
    const apart = (a, b) => { const x = reach(a), y = reach(b); return segGap(x[0], x[1], y[0], y[1]) > 150; };
    const usable = cands.filter(r => r === rw || r.L >= 1800).map(r => { if (r === rw) return r;
      const tol = holdsOn(r, 8) ? 8 : holdsOn(r, r.w / 2 + 8) ? r.w / 2 + 8 : 0; return tol ? strip(r, tol) : null; }).filter(Boolean);
    // each runway by itself first: the one that serves the stands best is the first in use (the longest may cross
    // every other, as at Minneapolis), unless the airport has its own flow
    const solo = usable.map(r => { ACTIVE = [r]; ACTIVE_N++; return [serves(r), r]; }).filter(x => isFinite(x[0])).sort((a, b) => a[0] - b[0]);
    let cur = [cfg.flow || !solo.length ? rw : solo[0][1]];
    for (const [, r] of solo) {
      if (cur.length >= WANT) break;
      if (cur.includes(r) || !cur.every(o => apart(o, r))) continue;
      ACTIVE = cur.concat([r]); ACTIVE_N++;
      if (ACTIVE.every(o => isFinite(serves(o)))) cur = ACTIVE;
    }
    ACTIVE = cur; ACTIVE_N++;
    if (ACTIVE.length > 1) TAXI_V = 12;
  }
  const setupMs = Math.round(performance.now() - setupT);
  // how many move at once: by the airport's size, and no more than its runways can take (7 for one, 5 more for each other)
  const MOVE_MAX = NST < 5 ? 1 : Math.max(2, Math.min(7 + 5 * (ACTIVE.length - 1), Math.round(1 + NST / 8.5)));
  // which end of each runway, and what each is for. An airport with its own flow keeps it until the tailwind on it
  // passes cfg.tailwind kt (Todd, Dec 15, 2026, SAN: 'lock it to take off west. Its got to be 15 kts tailwind before
  // they switch to east because of buildings'); else into the wind over 2.5 m/s; else the end with the shortest taxi
  let ENDS = null, endsT = 0;
  function activeEnds() {
    if (ENDS) return ENDS;
    const [wx, wz] = W3.wind || [0, 0], strong = Math.hypot(wx, wz) > 2.5, tail = R => R.d[0] * wx + R.d[1] * wz;
    const fin = x => isFinite(x) ? x : 5e4, sum = R => { const x = rate(R); return fin(x.dep) + fin(x.arr); };   // an end with no way out or in comes last
    const out = [];
    ACTIVE.forEach(r => {
      const F = cfg.flow && r.ends.find(R => R.name === cfg.flow); let R;
      if (F) R = tail(F) > (cfg.tailwind || 5) * 0.514 ? r.ends.find(x => x !== F) : F;
      else if (strong) R = r.ends.reduce((m, x) => tail(x) < tail(m) ? x : m);
      else { const par = out.find(o => Math.abs(o.d[0] * r.ends[0].d[0] + o.d[1] * r.ends[0].d[1]) > 0.94), same = x => x.d[0] * par.d[0] + x.d[1] * par.d[1];
        R = par ? r.ends.reduce((m, x) => same(x) > same(m) ? x : m) : r.ends.reduce((m, x) => sum(x) < sum(m) ? x : m); }
      R.role = 'both'; out.push(R); });
    if (out.length > 1) {
      const left = out.slice(), take = f => { const R = left.reduce((m, x) => f(x) < f(m) ? x : m); left.splice(left.indexOf(R), 1); return R; };
      take(R => rate(R).dep).role = 'dep'; take(R => rate(R).arr).role = 'arr';
      for (let k = 0; left.length; k++) take(sum).role = k % 2 ? 'arr' : 'dep';
    }
    return ENDS = out;
  }
  const endsFor = kind => { const E = activeEnds(); return [E.filter(R => R.role === kind || R.role === 'both'), E.filter(R => R.role !== kind && R.role !== 'both')]; };
  const inUse = () => activeEnds()[0];
  const queued = r => moving.filter(v => v.kind === 'dep' && v.R.rw === r && v.i < 3).length;
  const tugGeo = new THREE.BoxGeometry(2.2, 1.4, 4);
  // the taxi light goes off while the plane stands still (holding short, waiting in a queue) and on again when it
  // taxis (Todd, Dec 15, 2026); landing lights on the approach, the landing and takeoff rolls and the climb; runway
  // turnoff lights while it is on the runway
  function showLights(v, ph) {
    const L = v.lights; if (!L) return;
    const up = v.m.position.y > 1, f = clock % 1.2, night = nightOn > 0.05;
    const onRw = !up && inStripR(v.R.rw, [v.m.position.x, v.m.position.z]) && (ph.runway || ph.y || v.kind === 'arr');
    const go = !v.stopped && !ph.rev;
    const landing = up || (onRw && go && (ph.y || ph.runway));
    L.bea.visible = (clock * 1.1) % 1 < 0.13;
    L.nose.visible = up || (go && night);
    L.beam.visible = !up && go && night && !landing; beamMat.opacity = nightOn * 0.45;
    L.ldl.visible = L.ldr.visible = landing;
    L.land.visible = landing && !up && night;
    L.tol.visible = L.tor.visible = onRw && go;
    L.turn.visible = onRw && go && night;
    L.stl.visible = L.str.visible = !ph.ground && (f < 0.06 || (f > 0.14 && f < 0.2));
  }
  const dropLights = v => { if (v.lights) Object.values(v.lights).forEach(o => v.m.remove(o)); v.lights = null; };
  const moving = [];
  const freeStands = () => Object.keys(stands).filter(g => !stands[g].plane && !stands[g].booked && clock > (stands[g].freeAt || 0));

  function depart(force) {   // force: this gate's plane (a replayed day), else one picked for show
    const list = force ? (stands[force] && stands[force].plane ? [force] : []) : Object.keys(stands).filter(g => stands[g].plane);
    if (!list.length) return false;
    const lists = endsFor('dep');
    for (let tries = 0; tries < (force ? 1 : 6); tries++) {
      const g = force || pick(list, g => stands[g].p && stands[g].p[5]), st = stands[g], p = st.p;
      if (!force && (WEIGHT[(cfg.brands || {})[String(p && p[5]).toUpperCase()]] || 1) < Math.random()) continue;   // see arrive()
      const Ln = p ? p[4] : 38, {c, f} = standPlane(st, Ln), pb = pushPoint(c, f, Ln);
      if (!pb) { no('dep no taxi line'); continue; }
      // the runway for leaving with the shortest taxi from here, counting who is already queued for it
      let R = null, e = -1, best = Infinity;
      for (const lst of lists) { lst.forEach(X => { const w = depWays(X); if (!w) return; const [n, cost] = via(w, pb), q = cost + 400 * queued(X.rw);
        if (isFinite(cost) && q < best) { best = q; R = X; e = n; } }); if (R) break; }
      if (!R) { no('dep no way'); continue; }
      const H = endData(R).H, {d, nx} = depWays(R);
      const S = pb.q, ne = (() => { const q = pos[e], l = dist(q, S) || 1; return [(q[0] - S[0]) / l, (q[1] - S[1]) / l]; })();
      const k = Math.max(12, dist(c, S) * 0.45);
      const push = bez(c, [c[0] - f[0] * k, c[1] - f[1] * k], [S[0] + ne[0] * k, S[1] + ne[1] * k], S, 40);
      const way = [S].concat(walk(e, nx)), back = way.slice().reverse(), k0 = way.length - 1 - clearOf(R, back);
      const hq = way[k0], lineUp = pos[H], roll = at(R, along(R, lineUp) + 60, 0);
      // taxi to the hold short on the taxiway itself, then along it onto the runway and turn to line up
      const ground = smooth(way.slice(0, k0 + 1)), enter = smooth(way.slice(k0).concat([roll]));
      const s0 = Math.max(0, along(R, hq)) + 60, lo = s0 + 1250;   // lift-off ~1,250 m down the runway
      const air = [roll, at(R, R.L + 6000, 0)];
      const climbY = s => { const x = s - (lo - s0); return x <= 0 ? 0 : 0.11 * x * x / (x + 250); };
      const climbP = s => { const x = s - (lo - s0); return x < -180 ? 0 : x < 0 ? 0.2 * (x + 180) / 180 : 0.2 - 0.05 * Math.min(1, x / 1500); };
      const phases = [phase(push, {vmax: Math.max(PUSH_V, dist(c, S) / 70), acc: 0.25, dec: 0.3, rev: true}),   // a long way back is towed faster
        phase(ground, {vmax: TAXI_V, turns: true, acc: 0.6, dec: 0.9, wait: 12}),
        Object.assign(phase(enter, {vmax: TURN_V, acc: 0.6, dec: 0.9}), {runway: true}),
        phase(smooth(air, 0), {vmax: 82, v0: 0.3, v1: 82, acc: 2.1, y: climbY, pitch: climbP, wait: 8})];
      if (clash(phases, 'dep', R)) { no('dep head on'); continue; }
      // nobody taxiing past the spot it pushes back into
      if (moving.some(v => v.m.position.y < 1 && (dist([v.m.position.x, v.m.position.z], S) < 90 || dist([v.m.position.x, v.m.position.z], c) < 60))) { no('dep someone passing'); continue; }
      const m = st.plane; st.plane = null; st.last = p; st.freeAt = clock + (DAY ? 45 : 150);
      if (st.kit) { scene.remove(st.kit); st.kit = null; }
      const tug = new THREE.Mesh(tugGeo, gse.tug); tug.castShadow = true; m.add(tug); tug.position.set(0, 0.7, -Ln / 2 - 3);
      moving.push({m, p, phases, R, seq: ++trips, kind: 'dep', held: 0, lights: addLights(m, p),
        i: 0, tau: 0, gone: true, onPhase: i => { if (i === 1) m.remove(tug); }});
      return true;
    }
    return false;
  }
  function arrive(force, fp) {   // force, fp: this gate and this plane (a replayed day), else picked for show
    noWay = '';
    const free = force ? (stands[force] && freeStands().includes(force) ? [force] : []) : freeStands(); if (!free.length) return false;
    const gcol = g => { const x = D.gates.find(q => String(q.g) === g); return (stands[g].last && stands[g].last[5]) || (x && x.f); };
    const g = force || pick(free, gcol), st = stands[g];
    // a stand of a lightly weighted airline is often left for later: right after a Terminal 2 departure its stand is
    // held a while, and Southwest's would otherwise take every arrival meanwhile
    const wg = WEIGHT[(cfg.brands || {})[String(gcol(g) || '').toUpperCase()]] || 1;
    if (!force && wg < 1 && Math.random() > wg) return false;
    const gate = D.gates.find(x => String(x.g) === g), col = gate && gate.f && gate.f.toLowerCase();
    const like = (A.planes || []).filter(q => col && String(q[5]).toLowerCase() === col);
    // the plane last at this stand, else one of the gate's airline, else a narrow-body in the gate's colour (a gate whose
    // airline had nobody parked at the busiest moment, e.g. Delta at SAN, still sees Delta come in)
    let p = fp || st.last || (like.length ? like : A.planes)[Math.floor(Math.random() * (like.length || A.planes.length))];
    if (p && !fp && !st.last && !like.length && col && (cfg.brands || {})[col.toUpperCase()]) { p = p.slice(); p[3] = 35.8; p[4] = 39.5; p[5] = col.toUpperCase(); }
    if (!p) return false;
    const Ln = p[4], {c, f} = standPlane(st, Ln), pb = pushPoint(c, f, Ln); if (!pb) return no('arr no taxi line');
    // the runway for landing with the shortest taxi to this stand, of those free for the next arrival
    let R = null, way = null, best = Infinity;
    for (const lst of endsFor('arr')) { let wait = false;
      lst.forEach(X => { if (!arrOk(X)) { wait = true; return; } const w = exitWay(X, pb); if (w && w.cost < best) { best = w.cost; R = X; way = w; } });
      if (R) break; if (wait) { noWay = 'rw'; return no('arr runway wait'); } }
    if (!R) return no('arr no way');
    const APP = 4500;   // the approach starts 4.5 km out (the area drawn round the airport ends ~1.5 km out)
    const X = way.X, sx = along(R, pos[X]), path = way.path, S = pb.q, last = path[path.length - 1];
    const din = (() => { const l = dist(S, last) || 1; return dist(S, last) < 1 ? [f[0], f[1]] : [(S[0] - last[0]) / l, (S[1] - last[1]) / l]; })();
    const k = Math.max(12, dist(c, S) * 0.45);
    const into = bez(S, [S[0] + din[0] * k, S[1] + din[1] * k], [c[0] - f[0] * k, c[1] - f[1] * k], c, 40);
    const air = [at(R, TD - APP, 0), at(R, TD, 0), at(R, sx - 70, 0)];
    const glide = s => { const x = APP - s; return x <= 0 ? 0 : 0.0524 * x * x / (x + 120); };   // 3 degrees, eased into the flare
    const flare = s => { const x = APP - s; return x > 300 ? 0.05 : x > 0 ? 0.05 + 0.04 * (1 - x / 300) : Math.max(0, 0.09 - (-x) / 400); };
    const taxi = smooth([at(R, sx - 70, 0), at(R, sx - 35, 0), pos[X]].concat(path.slice(1)).concat(into));
    const phases = [phase(smooth(air, 0), {vmax: s => s < APP ? 72 : 70, v0: 72, v1: 13, dec: 2.6, y: glide, pitch: flare}),
      phase(taxi, {vmax: (s, L) => L - s < 45 ? GATE_V : TAXI_V, v0: 13, turns: true, acc: 0.6, dec: 0.8})];
    if (clash(phases, 'arr', R)) return no('arr head on');
    phases[0].tTD = phases[0].t[phases[0].s.findIndex(x => x >= APP)] || phases[0].T;
    R.rw.lastArr = clock;
    const m = makePlane(p[3], p[4], p[5], codeOf(p)); scene.add(m);
    st.booked = true;
    moving.push({m, p, phases, R, seq: ++trips, kind: 'arr', held: 0, lights: addLights(m, p),
      i: 0, tau: 0, st, onDone: () => { st.booked = false; st.plane = m; st.p = p;
        if (st.stay && st.stay.state === 1) { st.stay.state = 2; st.stay.since = clock; }
        st.kit = gear([lat0 - c[1] / KY, lon0 + c[0] / KX, (Math.atan2(f[0], -f[1]) * 180 / Math.PI + 360) % 360, p[3], Ln]); }});
    return true;
  }
  let next = 3, on = true, clock = 0, noWay = '', trips = 0, popped = 0;
  const fails = {}, no = why => { fails[why] = (fails[why] || 0) + 1; return false; };   // why trips didn't start (for tests)
  // a plane the safety net has held STUCK_S: an arrival is put at its gate, a departure leaves the picture
  const STUCK_S = 120; let gaveWay = 0;
  function giveWay(v, j) {
    gaveWay++; moving.splice(j, 1); dropLights(v);
    if (v.kind === 'arr') { const ph = v.phases[v.phases.length - 1]; place(v.m, ph, ph.T); if (v.onDone) v.onDone(); }
    else scene.remove(v.m);
  }
  // the runway (Todd, Dec 15, 2026: 'make it so that there are no planes that hit each other'): one plane on it at a
  // time. A departure holds short until no arrival is within RW_ARR_S of touchdown or rolling out, and no other
  // departure is lining up or rolling; a new arrival starts only ARR_GAP_S after the last and with the runway empty
  const RW_ARR_S = 60, ARR_GAP_S = 90;
  const stripAt = q => ACTIVE.find(r => inStripR(r, q));
  const onStrip = (w, r) => w.m.position.y < 1 && inStripR(r, [w.m.position.x, w.m.position.z]) && !w.phases[w.i].runway && w.kind !== 'arr';
  function runwayBusy(me, r) {   // r: the runway asked about (the plane's own unless it is crossing another)
    r = r || me.R.rw;
    return moving.some(w => {
      if (w === me) return false;
      if (onStrip(w, r) && !(w.kind === 'dep' && w.i === 3)) return true;   // crossing it on a taxiway
      if (w.R.rw !== r) return false;
      if (w.kind === 'arr' && w.i === 0) return w.phases[0].tTD - Math.max(0, w.tau - w.phases[0].wait) < RW_ARR_S || w.tau - w.phases[0].wait >= w.phases[0].tTD;
      if (w.kind === 'dep') { const ph = w.phases[w.i]; return (ph.runway && w.tau >= ph.wait && !w.rwHold && w.blockedBy !== me) || (w.i === 3 && w.m.position.y < 40); }
      return false;
    });
  }
  // a departure waiting at the runway goes before the next arrival is started there; a runway that only takes
  // arrivals takes them a little closer together
  const arrOk = R => clock - R.rw.lastArr >= (R.role === 'arr' ? 75 : ARR_GAP_S) &&
    !moving.some(w => w.kind === 'dep' && w.R.rw === R.rw && (w.phases[w.i].runway || w.i === 3 && w.m.position.y < 40));
  // --- a real past day replayed (Todd, Dec 15, 2026; site_3d_day.py): the planes at the gates when the page opens and
  // every arrival and departure after are that day's, gate by gate and airline by airline, in the day's own order but
  // sped up (the next one starts as soon as there is room for it), so something is always landing, leaving or taxiing.
  // It starts at the airport's own time of day, moved to the nearest time when between LOW and HIGH of the day's most
  // planes on the ground are at the gates (some gates taken, some open), and goes round the day for ever: at the end,
  // planes still parked stay for the day's start, and the gates that differ are filled or emptied by one more trip.
  const REPLAY = DAY && (() => {
    const LOW = 0.5, HIGH = 0.85, DWELL_S = 50, GIVE_UP = 60, WAITING = Math.max(3, MOVE_MAX + 1);   // WAITING: how far ahead of the day's order a trip may start
    const S = DAY.stays.map(r => ({g: String(r[0]), a: r[1], d: r[2], state: 0, since: -1e9,
      p: [0, 0, 0, r[5], r[6], r[4], String(r[0]), r[3]]})).filter(x => stands[x.g]);
    if (!S.length) return null;
    const occAt = m => S.reduce((n, x) => n + (x.a < m && (x.d < 0 || x.d > m) ? 1 : 0), 0);
    let peak = 0; for (let m = 0; m < 1440; m += 15) peak = Math.max(peak, occAt(m));
    const lo = Math.max(1, Math.floor(peak * LOW)), hi = Math.max(lo, Math.ceil(peak * HIGH));
    const lp = localParts(Date.now()), nowM = lp[3] * 60 + lp[4];
    let m0 = nowM;
    for (let k = 0; k < 1440; k += 15) {   // the next such time from now on (a night full of parked planes opens on the morning)
      const m = (nowM + k) % 1440, o = occAt(m);
      if (o >= lo && o <= hi) { m0 = m; break; }
    }
    const ev = [];
    S.forEach(x => { if (x.a >= 0) ev.push({t: x.a, k: 'a', s: x, n: 0}); if (x.d >= 0) ev.push({t: x.d, k: 'd', s: x, n: 0}); });
    ev.sort((x, y) => x.t - y.t || (x.k === 'd' ? -1 : 1));
    let Q = ev, ptr = ev.findIndex(e => e.t >= m0); if (ptr < 0) ptr = ev.length;
    const pend = []; let simT = m0, loops = 0;
    function park(x) {   // a plane standing at its gate, with its ground kit
      const st = stands[x.g]; if (st.plane || st.booked) return false;
      const p = x.p, Ln = p[4], {c, f} = standPlane(st, Ln), hd = Math.atan2(f[0], -f[1]);
      const m = makePlane(p[3], Ln, p[5], codeOf(p)); m.position.set(c[0], 0, c[1]); m.rotation.y = -hd; scene.add(m); m.updateMatrixWorld(true);
      st.plane = m; st.p = p; st.stay = x; x.state = 2;
      st.kit = gear([lat0 - c[1] / KY, lon0 + c[0] / KX, (hd * 180 / Math.PI + 360) % 360, p[3], Ln]);
      return true;
    }
    function lift(x) {   // a plane that can't get out by itself leaves the picture
      const st = stands[x.g]; if (st.plane) scene.remove(st.plane); if (st.kit) scene.remove(st.kit);
      st.plane = null; st.kit = null; x.state = 3;
    }
    S.forEach(x => { if (x.a < m0 && (x.d < 0 || x.d > m0)) park(x); });
    function attempt(e) {   // true = dealt with, 'go' = a plane set off, false = not yet
      const x = e.s, st = stands[x.g];
      if (e.k === 'a') {
        if (x.state === 1 || x.state === 2) return true;
        x.state = 0; e.rw = false;
        if (!st.plane && !st.booked) { if (arrive(x.g, x.p)) { x.state = 1; st.stay = x; return 'go'; } if (noWay === 'rw') e.rw = true; }
        if (++e.n > GIVE_UP) { if (park(x)) popped++; else x.state = 3; return true; }   // no way in found: it is simply there
        return false;
      }
      if (x.state === 3) return true;
      if (x.state === 2 && st.stay === x && clock - x.since >= DWELL_S && depart(x.g)) { x.state = 3; return 'go'; }
      if (++e.n > GIVE_UP) { if (x.state === 2 && st.stay === x) { popped++; lift(x); } else if (x.state !== 1) x.state = 3; else return false; return true; }
      return false;
    }
    function wrap() {   // the day starts again: the planes parked now are its overnight planes
      loops++;
      const first = new Map(S.filter(x => x.a < 0).map(x => [x.g, x])), here = S.filter(x => x.state === 2), extra = [];
      S.forEach(x => { if (x.state !== 2) x.state = 0; });
      here.forEach(x => { const t = first.get(x.g);
        if (t) { if (t !== x) { x.state = 0; t.state = 2; t.since = x.since; stands[x.g].stay = t; } first.delete(x.g); return; }
        // parked where the day's start had no plane: it leaves a little before the day's first arrival at that gate
        const a = ev.find(e => e.k === 'a' && e.s.g === x.g);
        extra.push({t: Math.max(300, (a ? a.t : 660) - 40), k: 'd', s: x, n: 0}); });
      first.forEach(t => { t.state = 3; });   // a gate the day started with a plane at, empty now: it stays empty
      ev.forEach(e => { e.n = 0; });
      Q = ev.concat(extra).sort((x, y) => x.t - y.t || (x.k === 'd' ? -1 : 1)); ptr = 0;
    }
    function next() {
      if (ptr >= Q.length && !pend.length) wrap();
      if (pend.length < WAITING && ptr < Q.length) pend.push(Q[ptr++]);
      for (let i = 0; i < pend.length; i++) {
        const e = pend[i], r = attempt(e);
        if (r) { if (e.t) simT = e.t; pend.splice(i, 1); i--; if (r === 'go') return true; }
        else if (e.k === 'a' && e.rw) return false;   // an arrival kept waiting for the runway goes before later departures
      }
      return false;
    }
    const hhmm = m => `${Math.floor(m / 60) % 24}:${String(Math.floor(m % 60)).padStart(2, '0')}`;
    return {next, S, ev, peak, start: m0, parked: () => S.filter(x => x.state === 2).length, time: () => hhmm(simT), loops: () => loops, pend};
  })();
  // jet bridges while a day is replayed: a plane standing at its gate gets the gate's bridge on its front left door,
  // and the bridge pulls back when it leaves (as on the live page)
  const BRIDGE_MPS = 1.6, doorV = new THREE.Vector3(), fromV = new THREE.Vector3();
  let wantB = new Map(), wantAt = -1e9;
  function dayBridges(dt, snap) {
    if (clock - wantAt > 0.5) {
      wantAt = clock; wantB = new Map();
      Object.keys(stands).forEach(g => { const st = stands[g]; if (!st.plane || !st.p) return;
        const bi = GATE_BRIDGE[g]; if (bi == null || wantB.has(bi)) return;
        const br = BRIDGES[bi], Ln = st.p[4], K = planeKind(st.p[3], Ln), back = Math.min(9, Math.max(4.5, Ln * 0.13));
        st.plane.updateMatrixWorld(); doorV.set(-K.f / 2, 0, -(Ln / 2 - back)); st.plane.localToWorld(doorV);
        fromV.set(E(br.from), 0, -N(br.from));
        const dx = doorV.x - fromV.x, dz = doorV.z - fromV.z, l = Math.hypot(dx, dz);
        if (l < 4 || l > 45) return;
        wantB.set(bi, {x: doorV.x - dx / l * 0.6, z: doorV.z - dz / l * 0.6, y: K.bottom + K.f * 0.45}); });
    }
    BRIDGES.forEach((br, i) => {
      const w = wantB.get(i) || {x: E(br.d), z: -N(br.d), y: 3.8};
      const dx = w.x - br.cur[0], dz = w.z - br.cur[1], d = Math.hypot(dx, dz), dy = w.y - br.y;
      if (d < 0.03 && Math.abs(dy) < 0.02) return;
      if (snap) { br.cur = [w.x, w.z]; br.y = w.y; br.dirty = true; return; }
      const k = Math.min(1, BRIDGE_MPS * dt / Math.max(d, 1e-6));
      moveBridge(br, br.cur[0] + dx * k, br.cur[1] + dz * k, br.y + dy * Math.min(1, dt));
    });
  }
  const full = Object.values(stands).filter(st => st.plane).length;   // keep about as many planes parked as at the start
  function stop() {   // the 'Planes coming and going' box unticked: moving planes go; stands they were heading for open up
    moving.splice(0).forEach(v => { scene.remove(v.m); if (v.st) { v.st.booked = false; if (v.kind === 'arr' && v.st.stay) v.st.stay.state = 3; } });
  }
  const mvBox = document.getElementById('moves');
  if (mvBox) mvBox.addEventListener('change', e => { on = e.target.checked; if (!on) stop(); else next = 2; });
  function step(dt) {
    if (!on) return;
    clock += dt; next -= dt;
    if ((endsT -= dt) <= 0) { ENDS = null; endsT = 2; }   // the wind may have turned
    if (REPLAY) {
      dayBridges(dt, warm);
      if (next <= 0 && moving.length < MOVE_MAX) next = REPLAY.next() ? (5 + Math.random() * 7) * Math.sqrt(7 / MOVE_MAX) : 2.5;
    } else if (next <= 0 && moving.length < MOVE_MAX) {
      // 6 or 7 planes coming and going at once (Todd, Dec 15, 2026), about as many parked as at the start
      const parked = Object.values(stands).filter(st => st.plane || st.booked).length;
      let ok = false;
      if (parked <= full) ok = arrive();
      if (!ok && parked >= full - 3) ok = depart();
      next = ok ? 6 + Math.random() * 8 : 3;
    }
    for (let j = moving.length - 1; j >= 0; j--) {
      const v = moving[j], ph = v.phases[v.i];
      v.tau += dt; v.stopped = false;
      if (v.tau < ph.wait) { v.stopped = true; showLights(v, ph); continue; }
      // holding short of the runway until it is ours
      if (ph.runway && v.tau - dt < ph.wait + 1e-6) {
        if (runwayBusy(v)) { v.tau -= dt; v.rwHold = true; v.stopped = true; showLights(v, ph); continue; }
        v.rwHold = false;
      }
      // lined up behind a plane that went onto the runway ahead of it (two ways in to one hold, Stansted and Auckland,
      // Dec 16, 2026: the one let on first stood behind the other and neither went): it rolls once that one is up
      if (v.kind === 'dep' && v.i === 3 && v.tau - dt < ph.wait + 1e-6 &&
          moving.some(w => w !== v && w.kind === 'dep' && w.R.rw === v.R.rw && w.i === 3 && w.tau >= w.phases[3].wait && w.m.position.y < 40)) {
        v.tau -= dt; v.stopped = true; showLights(v, ph); continue; }
      // on the ground, taxiing forward: wait while another plane stands in the way ahead; let go only when the two
      // wait for each other (nose to nose), the one that has waited longest first
      v.blockedBy = null;
      if (ph.ground && !ph.rev) {
        const i = idxAt(ph, v.tau - ph.wait), look = Math.round((v.p[4] / 2 + 45) / 2);
        {
          // the points ahead, on into the next leg when this one is about to end (the queue at the runway)
          const nx = v.phases[v.i + 1], ahead = [];
          for (let k = 2; k <= look; k += 2) {
            const j = i + k;
            if (j < ph.P.length) ahead.push(ph.P[j]);
            else if (nx && nx.ground && j - ph.P.length < nx.P.length) ahead.push(nx.P[j - ph.P.length]);
          }
          let w0 = null;
          for (const q of ahead) {
            w0 = moving.find(w => w !== v && w.m.position.y < 1 && Math.hypot(w.m.position.x - q[0], w.m.position.z - q[1]) < (w.p[3] + v.p[3]) / 2 + 4);
            if (w0) break;
          }
          // planes waiting for each other in a ring (two nose to nose, or three and more where taxiways meet): the one
          // that has waited longest goes (the earlier trip when they have waited the same)
          let first = false;
          if (w0) { const ring = [v]; let w = w0;
            for (let k = 0; k < 8 && w && w !== v && !ring.includes(w); k++) { ring.push(w); w = w.blockedBy; }
            first = w === v && ring.every(x => x === v || v.held > x.held || (v.held === x.held && v.seq < x.seq));
            if (first) v.passTo = clock + 25; }   // it keeps the way for a while, so the ring doesn't lock again at once
          if (w0 && !first && !(v.passTo > clock)) { v.tau -= dt; v.held += dt; v.blockedBy = w0; v.stopped = true; showLights(v, ph); continue; }
          // a taxiway crossing the runway: hold short until it is clear
          const me = [v.m.position.x, v.m.position.z], q = ph.P[Math.min(ph.P.length - 1, i + look)];
          const sq = stripAt(q); if (sq && !inStripR(sq, me) && runwayBusy(v, sq)) { v.tau -= dt; v.held += dt; v.stopped = true; showLights(v, ph); continue; }
        }
      }
      // safety net (Todd, Dec 15, 2026, two planes on one spot): on the ground a move that would put the plane's body
      // into another moving plane's (or deeper into it) is not made; after STUCK_S held so, it gives way for good
      if (v.m.position.y < 1 && !(ph.y && ph.y(0) > 1)) {
        const was = [v.m.position.x, v.m.position.z, v.m.rotation.x, v.m.rotation.y];
        const near = moving.filter(w => w !== v && w.m.position.y < 1 && Math.hypot(w.m.position.x - was[0], w.m.position.z - was[1]) < 90);
        const before = near.map(w => gapTo(v, w));
        place(v.m, ph, v.tau - ph.wait);
        if (near.some((w, k) => { const g = gapTo(v, w); return g < 1 && g < before[k] - 1e-6; })) {
          v.m.position.set(was[0], v.m.position.y, was[1]); v.m.rotation.x = was[2]; v.m.rotation.y = was[3];
          v.tau -= dt; v.held += dt; v.netHeld = (v.netHeld || 0) + dt; v.stopped = true; showLights(v, ph);
          if (v.netHeld > STUCK_S) giveWay(v, j);
          continue;
        }
        v.netHeld = 0;
      }
      if (ph.ground) v.held = Math.max(0, v.held - dt * 0.2);
      place(v.m, ph, v.tau - ph.wait); showLights(v, ph);
      if (v.tau - ph.wait >= ph.T) {
        v.i++; v.tau = 0; if (v.onPhase) v.onPhase(v.i);
        if (v.i >= v.phases.length) { moving.splice(j, 1); dropLights(v); if (v.gone) scene.remove(v.m); else if (v.onDone) v.onDone(); }
      }
    }
  }
  let warm = true;
  for (let k = 0; k < 900; k++) step(0.5);   // start with the airport already busy (7.5 minutes run on)
  warm = false;
  BRIDGES.forEach(br => { if (br.dirty) { br.dirty = false; moveBridge(br, br.cur[0], br.cur[1], br.y); } });
  const why = () => { const R = inUse(), sd = side(R);
    const on = pos.map((q, i) => i).filter(i => onRunway(R, i));
    const holds = on.filter(i => along(R, pos[i]) < R.L * 0.4 && adj[i].some(([j]) => Math.sign(cross(R, pos[j])) === sd && !onRunway(R, j)));
    const push = Object.keys(stands).filter(g => { const st = stands[g], q = standPlane(st, 38); return pushPoint(q.c, q.f, 38); }).length;
    const any = f => PBS.filter(b => activeEnds().some(R => f(R, b))).length / Math.max(1, PBS.length);
    return {runways: rws.length, setupMs, cover: [any((R, b) => { const w = depWays(R); return w && isFinite(via(w, b)[1]); }), any((R, b) => !!exitWay(R, b))].map(x => Math.round(x * 100)), used: activeEnds().map(R => R.name + ':' + R.role + ':' + Math.round(rate(R).dep) + '/' + Math.round(rate(R).arr)), len: Math.round(rw.L), w: Math.round(rw.w), end: R.name, side: sd, nodes: pos.length, onRunway: on.length, holds: holds.length,
      near: pos.filter(q => Math.abs(cross(R, q)) < 60).length, stands: Object.keys(stands).length, push}; };
  return {step, moving, depart, arrive, stands, ends, inUse, runwayBusy, nodes: pos.length, gaveWay: () => gaveWay, popped: () => popped, fails, trips: () => trips, gapTo, replay: REPLAY, max: MOVE_MAX, why};
})();

// --- the live planes: positions from the feed every 5 s, drawn LAG seconds behind it so each plane moves smoothly
// between real reports (as the LIVE map does); parked planes stand where LIVE puts them (on their gate's line); a
// small flight number over a plane on the move when the camera is near (Todd, Dec 15, 2026: 'flight numbers should only
// be for planes not at the gate. once the transponder comes up we can show the flight number'): an arrival's tag goes
// once it stands at its gate, a departure's comes on when its transponder does, at the gate; and a plane at its gate
// stays there when the feed stops hearing it (Todd: 'leave it there until it leaves or another plane takes its place')
// until another plane is at that gate or a departure leaves from it
const LIVE = LIVE0 && (() => {
  const LAG = 14, EVERY = 5000, elev = LIVE0.elev_ft || 0, map = new Map();
  let off = LIVE0.now - Date.now() / 1000, fails = 0, staleSince = null;
  const lerpA = (a, b, k) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * k; };
  const what = document.getElementById('what'), ml = document.getElementById('movesl');
  if (ml) ml.style.display = 'none';
  function tag(text) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d');
    g.font = '700 30px system-ui, Arial, sans-serif'; const w = Math.min(248, g.measureText(text).width + 22);
    g.fillStyle = 'rgba(20,33,61,.82)'; g.beginPath(); g.roundRect((256 - w) / 2, 12, w, 40, 9); g.fill();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 128, 33);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({map: t, depthTest: false, transparent: true, sizeAttenuation: false}));
    sp.scale.set(0.044, 0.011, 1); sp.renderOrder = 10000; scene.add(sp); return sp;
  }
  function say() {
    if (!what) return;
    const n = map.size, air = [...map.values()].filter(v => v.st === 'air').length;
    what.textContent = staleSince ? `Live feed paused since ${new Date(staleSince).toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})}: planes as last heard.`
      : `LIVE: ${n} airline plane${n === 1 ? '' : 's'} on and over the airport (${air} in the air), from the FAA's surface surveillance, about ${LAG} s behind. Airline and size only.`;
  }
  function load(j) {
    off = j.now - Date.now() / 1000;
    staleSince = j.stale ? (staleSince || Date.now()) : null;
    const seen = new Set();
    (j.planes || []).forEach(p => {
      if (!p.p || !p.p.length) return;
      seen.add(p.k);
      let v = map.get(p.k);
      if (!v) {
        const m = makePlane(p.S, p.L, p.c, p.b); scene.add(m); planes.push(m);
        v = {m, pts: [], label: tag(p.f || p.b || ''), L: p.L}; map.set(p.k, v);
      }
      v.st = p.st; v.p = p; v.kept = false;
      if (!v.first) v.first = Date.now();
      const gate = p.st !== 'air' && p.g ? p.g : null;
      if (gate !== v.gate) v.gateAt = Date.now();
      v.gate = gate;
      v.tagOn = p.w === 'dep' ? p.st !== 'parked' : p.w === 'arr' ? !(p.st === 'parked' || p.g) : p.st !== 'parked' && !p.g;
      let prevH = null;
      const pts = p.p.map((q, i) => {
        const x = E([q[1], q[2]]), z = -N([q[1], q[2]]);
        let h = q[3] != null ? q[3] * Math.PI / 180 : null;
        if (h == null && i) { const a = p.p[i - 1]; h = Math.atan2(E([q[1], q[2]]) - E([a[1], a[2]]), N([q[1], q[2]]) - N([a[1], a[2]])); }
        if (h == null) h = prevH != null ? prevH : 0; prevH = h;
        const y = p.st === 'air' && q[5] != null ? Math.max(0, (q[5] - elev) * 0.3048) : 0;
        return {t: q[0], x, z, h, y};
      });
      if (p.st === 'parked' || pts.length === 1 && !v.pts.length) v.pts = pts;
      else { const t0 = pts[0].t; v.pts = v.pts.filter(q => q.t < t0).concat(pts).slice(-80); }
    });
    // a kept plane goes when another plane is at its gate, or a departure from its gate turns up (transponder on)
    // after the kept plane got there; a departure already gone when it arrived (still climbing out) doesn't count
    const others = (j.planes || []).map(p => map.get(p.k)).filter(Boolean);
    for (const [k, v] of map) {
      if (seen.has(k)) continue;
      const gone = v.gate && others.some(o => o.gate === v.gate || o.p.dg === v.gate && o.p.st !== 'air' && o.first >= v.gateAt);
      if (v.gate && !gone) {      // still at its gate as far as we know: leave it there
        v.kept = true; v.st = 'parked'; v.tagOn = false;
        if (v.pts.length > 1) v.pts = [v.pts[v.pts.length - 1]];
        continue;
      }
      scene.remove(v.m); scene.remove(v.label); planes.splice(planes.indexOf(v.m), 1); map.delete(k);
    }
    say();
  }
  async function poll() {
    try {
      const r = await fetch(cfg.live, {cache: 'no-store', credentials: 'same-origin'});
      if (!r.ok) throw new Error(r.status);
      load(await r.json()); fails = 0;
    } catch (e) { if (++fails >= 3 && !staleSince) { staleSince = Date.now(); say(); } }
  }
  const cam = new THREE.Vector3();
  function step() {
    const t = Date.now() / 1000 + off - LAG;
    camera.getWorldPosition(cam);
    for (const v of map.values()) {
      const P = v.pts; if (!P.length) continue;
      let a = P[0], b = P[0], k = 0;
      if (t >= P[P.length - 1].t) a = b = P[P.length - 1];
      else if (t > P[0].t) {
        let i = 0; while (i < P.length - 2 && P[i + 1].t <= t) i++;
        a = P[i]; b = P[i + 1]; k = (t - a.t) / ((b.t - a.t) || 1);
      }
      const x = a.x + (b.x - a.x) * k, y = a.y + (b.y - a.y) * k, z = a.z + (b.z - a.z) * k;
      v.m.position.set(x, y, z); v.m.rotation.y = -lerpA(a.h, b.h, k);
      v.label.position.set(x, y + 14, z);
      v.label.position.y = y + 11;
      v.label.visible = v.tagOn && cam.distanceTo(v.m.position) < 2200;
      lights(v, y, b === a ? 0 : Math.hypot(b.x - a.x, b.z - a.z) / ((b.t - a.t) || 1) * 1.944);
    }
    bridges();
  }
  // lights on the live planes (Todd, Dec 15, 2026: 'taxiing but no taxi light!'): a flashing beacon on any plane not
  // parked; on the ground at night the taxi light and its beam while it rolls at taxi speed; every light, strobes
  // included, on the runway or at 40 kt+ and in the air. A parked or kept
  // plane has none. Speed from the two positions it is drawn between.
  function lights(v, y, kt) {
    const parked = v.kept || v.st === 'parked';
    if (parked) { if (v.lights) { Object.values(v.lights).forEach(o => v.m.remove(o)); v.lights = null; } return; }
    if (!v.lights) v.lights = addLights(v.m, [0, 0, 0, v.p.S || 35, v.p.L || 38]);
    // on the runway (lined up, rolling, landing) every light is on, strobes included (Todd, Dec 15, 2026: 'should have
    // all lights on including strobes'), as airline crews do once cleared onto it
    const L = v.lights, up = y > 1, night = nightOn > 0.05, c = performance.now() / 1000, f = c % 1.2;
    const rw = !up && (kt >= 40 || onRunway3(v.m.position.x, v.m.position.z)), taxi = !up && !rw && kt > 3;
    const all = up || rw;
    L.bea.visible = (c * 1.1) % 1 < 0.13;
    L.nose.visible = all || (taxi && night);
    L.beam.visible = taxi && night; beamMat.opacity = nightOn * 0.45;
    L.ldl.visible = L.ldr.visible = all;
    L.land.visible = rw && night;
    L.tol.visible = L.tor.visible = rw;
    L.turn.visible = rw && night;
    L.stl.visible = L.str.visible = all && (f < 0.06 || (f > 0.14 && f < 0.2));
  }
  // jet bridges: a plane standing at its gate gets its gate's bridge on its front left door; the bridge pulls back
  // once it moves off (Todd, Dec 15, 2026). Driven at BRIDGE_MPS; the planes already parked when the page opens get
  // theirs at once.
  const BRIDGE_MPS = 1.6, opened = performance.now();
  let lastB = performance.now();
  const door = new THREE.Vector3(), from = new THREE.Vector3();
  function bridges() {
    const now = performance.now(), dt = Math.min(1, (now - lastB) / 1000), snap = now - opened < 2500; lastB = now;
    const want = new Map();
    for (const v of map.values()) {
      const p = v.p || {}, last = p.p && p.p[p.p.length - 1];
      const still = v.kept || v.st === 'parked' || (p.g && !(last && last[4] > 1));
      if (!v.gate || !still) continue;
      const bi = GATE_BRIDGE[String(v.gate)]; if (bi == null || want.has(bi)) continue;
      const br = BRIDGES[bi], K = planeKind(p.S || 35, p.L || 38), Ln = p.L || 38;
      const back = Math.min(9, Math.max(4.5, Ln * 0.13));
      door.set(-K.f / 2, 0, -(Ln / 2 - back)); v.m.localToWorld(door);
      from.set(E(br.from), 0, -N(br.from));
      const dx = door.x - from.x, dz = door.z - from.z, l = Math.hypot(dx, dz);
      if (l < 4 || l > 45) continue;   // not this bridge's plane after all
      want.set(bi, {x: door.x - dx / l * 0.6, z: door.z - dz / l * 0.6, y: K.bottom + K.f * 0.45});
    }
    BRIDGES.forEach((br, i) => {
      const w = want.get(i) || {x: E(br.d), z: -N(br.d), y: 3.8};
      const dx = w.x - br.cur[0], dz = w.z - br.cur[1], d = Math.hypot(dx, dz), dy = w.y - br.y;
      if (d < 0.03 && Math.abs(dy) < 0.02) return;
      const k = snap ? 1 : Math.min(1, BRIDGE_MPS * dt / Math.max(d, 1e-6));
      moveBridge(br, br.cur[0] + dx * k, br.cur[1] + dz * k, br.y + dy * (snap ? 1 : Math.min(1, dt)));
    });
  }
  load(LIVE0); setInterval(poll, EVERY);
  return {step, map, load, moving: () => [...map.values()].filter(v => v.st !== 'parked'), BRIDGES, GATE_BRIDGE};
})();

// --- a little tilt-shift: sharp in the middle, soft at the top and bottom --------------------------------------
// what the page says it shows (Todd, Dec 15, 2026: 'We have a disclaimer that says "not live data"')
{
  const what = document.getElementById('what'), nl = document.getElementById('notlive'), ml = document.getElementById('movesl');
  if (LIVE) { if (nl) nl.style.display = 'none'; }
  else {
    const rp = MOVES && MOVES.replay;
    if (what) what.textContent = DAY
      ? `Not live data. A real past day (${DAY.label}) replayed and sped up: each plane's gate, airline and size as flown that day.`
      : 'Not live data. Parked planes as at the busiest moment of a recent day; the planes coming and going are for show.';
    if (ml && DAY) { ml.lastChild.textContent = rp ? ' Planes coming and going' : ' Planes coming and going (none here: no taxiway lines)'; if (!rp) ml.style.display = 'none'; }
  }
}
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const hts = new ShaderPass(HorizontalTiltShiftShader), vts = new ShaderPass(VerticalTiltShiftShader);
function blur() { hts.uniforms.h.value = 0.6 / W(); vts.uniforms.v.value = 0.6 / H(); hts.uniforms.r.value = vts.uniforms.r.value = 0.5; }
blur(); composer.addPass(hts); composer.addPass(vts); composer.addPass(new OutputPass());

window.addEventListener('resize', () => {
  camera.aspect = W() / H(); camera.updateProjectionMatrix(); renderer.setSize(W(), H()); composer.setSize(W(), H()); blur();
});
document.getElementById('tilt').addEventListener('change', e => { hts.enabled = vts.enabled = e.target.checked && !mode2d; });
// --- the bar along the top: a heading tape, find a gate, 2D/3D, a picture, settings, full screen ----------------
const $ = id => document.getElementById(id);
const tape = $('tape'), tg = tape && tape.getContext('2d'), hbox = $('hbox'), look = new THREE.Vector3();
let lastHdg = -1;
function heading() { camera.getWorldDirection(look); return ((Math.atan2(look.x, -look.z) * 180 / Math.PI) + 360) % 360; }
function drawTape(h) {   // ticks every 5 degrees, a number every 15, the letters at the cardinal points; 4 px a degree
  if (!tg) return;
  const W = tape.width, Hh = tape.height, k = 2, ppd = 4 * k;
  tg.clearRect(0, 0, W, Hh); tg.textAlign = 'center'; tg.font = `600 ${11 * k}px ui-monospace,Menlo,Consolas,monospace`;
  for (let d = Math.floor((h - 60) / 5) * 5; d <= h + 60; d += 5) {
    const x = W / 2 + (d - h) * ppd, dd = ((d % 360) + 360) % 360; if (x < 0 || x > W) continue;
    const big = dd % 15 === 0, edge = Math.min(1, Math.min(x, W - x) / (W * 0.18));
    tg.globalAlpha = edge; tg.fillStyle = '#ffffff';
    tg.fillRect(x - k / 2, Hh - (big ? 16 : 9) * k / 2 - 6, k, (big ? 16 : 9) * k / 2);
    if (big && Math.abs(d - h) > 9) {
      const lab = {0: 'N', 90: 'E', 180: 'S', 270: 'W'}[dd] ?? String(dd).padStart(3, '0');
      tg.fillStyle = /[NESW]/.test(lab) ? '#f2c94c' : '#ffffff'; tg.fillText(lab, x, Hh - 26 * k / 2 - 8);
    }
  }
  tg.globalAlpha = 1; tg.fillStyle = '#f2c94c';   // the pointer
  tg.beginPath(); tg.moveTo(W / 2 - 7 * k / 2, Hh - 2); tg.lineTo(W / 2 + 7 * k / 2, Hh - 2); tg.lineTo(W / 2, Hh - 9 * k / 2 - 2); tg.fill();
  hbox.textContent = String(Math.round(h) % 360).padStart(3, '0') + '°';
}
// camera moves: eased over a second, from where it is to a new target and position
let fly = null;
function flyTo(tgt, pos, ms) { fly = {t0: performance.now(), ms: ms || 1000, a: controls.target.clone(), b: tgt.clone(), p: camera.position.clone(), q: pos.clone()}; }
function stepFly() {
  if (!fly) return;
  const k = Math.min(1, (performance.now() - fly.t0) / fly.ms), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
  controls.target.lerpVectors(fly.a, fly.b, e); camera.position.lerpVectors(fly.p, fly.q, e);
  if (k >= 1) { fly = null; if (mode2d) controls.maxPolarAngle = 0.0001; }
}
// 2D: straight down with north up; 3D: back to a tilted view from the same side
let mode2d = false, polar3 = controls.maxPolarAngle;
function setView(two) {
  if (two === mode2d) return; mode2d = two;
  $('v2').classList.toggle('on', two); $('v3').classList.toggle('on', !two);
  const tgt = controls.target.clone(), dist = camera.position.distanceTo(tgt);
  hts.enabled = vts.enabled = !two && $('tilt').checked;
  if (two) { controls.maxPolarAngle = polar3; flyTo(tgt, tgt.clone().add(new THREE.Vector3(0, dist, 0.01)), 900); }
  else {
    controls.maxPolarAngle = polar3; const h = heading() * Math.PI / 180;
    flyTo(tgt, tgt.clone().add(new THREE.Vector3(-Math.sin(h) * dist * 0.7, dist * 0.7, Math.cos(h) * dist * 0.7)), 900);
  }
}
$('v2').addEventListener('click', () => setView(true)); $('v3').addEventListener('click', () => setView(false));
$('hdg').addEventListener('click', () => {   // face north, keeping the distance and the tilt
  const tgt = controls.target, off = camera.position.clone().sub(tgt), flatD = Math.hypot(off.x, off.z);
  flyTo(tgt, tgt.clone().add(new THREE.Vector3(0, off.y, Math.max(flatD, mode2d ? 0.01 : 1))), 800);
});
// find a gate: the camera goes to it, keeping its heading and tilt, a little closer
{ const dl = $('gatelist'); D.gates.filter(g => g.at).map(g => g.g).sort((a, b) => a.localeCompare(b, 'en', {numeric: true}))
    .forEach(n => { const o = document.createElement('option'); o.value = n; dl.appendChild(o); }); }
$('find').addEventListener('submit', e => {
  e.preventDefault();
  const q = $('findq').value.trim().toUpperCase().replace(/^GATE\s*/, ''), g = D.gates.find(x => x.at && String(x.g).toUpperCase() === q);
  $('find').classList.toggle('bad', !g); if (!g) return;
  const [x, z] = [E(g.at), -N(g.at)], tgt = new THREE.Vector3(x, 0, z), off = camera.position.clone().sub(controls.target);
  off.setLength(Math.min(off.length(), 160)); flyTo(tgt, tgt.clone().add(off), 1200); $('findq').blur();
});
$('findq').addEventListener('input', () => $('find').classList.remove('bad'));
// a picture of what is on screen, saved as a file
$('shot').addEventListener('click', () => {
  renderer.shadowMap.needsUpdate = true; composer.render();
  const a = document.createElement('a'); a.download = `${cfg.code || 'airport'}-3d.png`;
  a.href = renderer.domElement.toDataURL('image/png'); a.click();
});
$('opts').addEventListener('click', () => { const b = document.querySelector('.bar'); b.classList.toggle('off'); $('opts').classList.toggle('on', !b.classList.contains('off')); });
if (!document.documentElement.requestFullscreen) $('fs').style.display = 'none';
$('fs').addEventListener('click', () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen());
if (matchMedia('(max-width: 700px)').matches) { document.querySelector('.bar').classList.add('off'); $('opts').classList.remove('on'); }
let frames = 0, fpsT = performance.now();

// follow a moving plane: the camera keeps its offset from the plane; again = the next one; off when it lands at its
// gate or leaves the scene, or the button is pressed with none left
let follow = null, lastQ = null;
$('follow').addEventListener('click', () => {
  const list = followList(), k = follow ? list.indexOf(follow) : -1, nx = list[k + 1] || (k < 0 ? list[0] : null);
  follow = nx || null; $('follow').classList.toggle('on', !!follow);
  if (follow) { const q = follow.m.position; lastQ = null; flyTo(q.clone(), q.clone().add(followOff()), 900); }
});
const followList = () => MOVES ? MOVES.moving : LIVE ? LIVE.moving() : [];
if (!MOVES && !LIVE) $('follow').style.display = 'none';
const followOff = () => mode2d ? new THREE.Vector3(0, 380, 0.01) : new THREE.Vector3(90, 55, 90);
// every plane that can be clicked and followed (Todd, Dec 15, 2026: 'clicking on a plane follows it as it moves.
// clicking anywhere else unfollows it'): the live planes, parked ones too, or the made-up ones on the move
const pickList = () => LIVE ? [...LIVE.map.values()] : MOVES ? MOVES.moving : [];
function stepFollow() {
  if (!follow) return;
  if (!pickList().includes(follow)) { follow = null; $('follow').classList.remove('on'); return; }
  const q = follow.m.position;
  if (fly) { lastQ = null; fly.b.copy(q); fly.q.copy(q).add(followOff()); return; }
  if (lastQ) { const dx = q.x - lastQ.x, dy = q.y - lastQ.y, dz = q.z - lastQ.z;
    controls.target.x += dx; controls.target.y += dy; controls.target.z += dz;
    camera.position.x += dx; camera.position.y += dy; camera.position.z += dz; }
  lastQ = q.clone();
}
// the plane nearest the pointer on screen, within PICK_PX (a plane far off is only a few pixels across)
const PICK_PX = 26, pv = new THREE.Vector3();
function pickAt(cx, cy) {
  const r = renderer.domElement.getBoundingClientRect();
  let best = null, bd = PICK_PX;
  for (const v of pickList()) {
    if (!v.m || !v.m.visible) continue;
    pv.copy(v.m.position).project(camera);
    if (pv.z > 1) continue;
    const d = Math.hypot(r.left + (pv.x + 1) / 2 * r.width - cx, r.top + (1 - pv.y) / 2 * r.height - cy);
    if (d < bd) { bd = d; best = v; }
  }
  return best;
}
// a click (not a drag) on a plane follows it, the camera easing over to keep it in the middle; anywhere else stops
let down = null;
renderer.domElement.addEventListener('pointerdown', e => { down = {x: e.clientX, y: e.clientY, t: performance.now(), b: e.button}; });
renderer.domElement.addEventListener('pointerup', e => {
  const d = down; down = null;
  if (!d || d.b !== 0 || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6 || performance.now() - d.t > 600) return;
  const v = pickAt(e.clientX, e.clientY);
  if (v) {
    follow = v; $('follow').classList.add('on'); lastQ = null;
    const q = v.m.position.clone(), off = camera.position.clone().sub(controls.target);
    off.setLength(Math.min(off.length(), 260)); flyTo(q, q.clone().add(off), 700);
  } else if (follow) { follow = null; $('follow').classList.remove('on'); }
});
// the hover box: what the plane is and what it is doing (Todd, Dec 15, 2026: 'a mouseover shows the details')
const tipEl = document.createElement('div');
tipEl.style.cssText = 'position:fixed;z-index:30;pointer-events:none;display:none;background:rgba(20,33,61,.94);color:#fff;'
  + 'font:13px/1.35 system-ui,Arial,sans-serif;padding:7px 10px;border-radius:8px;box-shadow:0 2px 10px rgba(0,0,0,.35);max-width:240px';
document.body.appendChild(tipEl);
const esc = t => String(t).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]);
function tipHtml(v) {
  const p = v.p || {};
  const head = esc(p.f || p.b || 'Airline flight') + (p.an ? ' <span style="opacity:.75">· ' + esc(p.an) + '</span>' : '');
  let doing;
  // the gate an arrival is heading to (Todd, Dec 15, 2026): FlightAware's (admin page), else the tower's in the feed
  const to = p.w === 'arr' ? p.ag || p.tg : null, toG = to ? ', to gate ' + esc(to) : '';
  if (v.kept || p.st === 'parked') doing = v.gate ? 'Parked at gate ' + esc(v.gate) : 'Parked';
  else if (p.st === 'air') doing = p.w === 'dep' ? 'Climbing out' : p.w === 'arr' ? 'Arriving' + toG : 'In the air';
  else if (p.g && p.w === 'dep') doing = 'At gate ' + esc(p.g) + ', getting ready to leave';
  else if (p.g) doing = 'At gate ' + esc(p.g);
  else if (p.w === 'dep') doing = 'Taxiing out' + (p.dg ? ' from gate ' + esc(p.dg) : '');
  else if (p.w === 'arr') doing = 'Taxiing in' + toG;
  else doing = 'On the ground';
  // where from / to (Todd, Dec 15, 2026: 'don't we have tail number and its to and from? LAS-SAN?'): the feed's route,
  // blank when it belongs to another leg; and the tail number
  const route = p.fr || p.to ? (p.fr || '?') + ' → ' + (p.to || '?') : '';
  const kind = [p.tn, p.tl].filter(Boolean).map(esc).join(' · ');
  // a plane at its gate: its next departure (live_map.next_out, admin pages), Todd, Dec 15, 2026
  const x = p.nx, at = v.kept || p.st === 'parked' || (p.g && p.st !== 'air');
  const next = at && x && x.f ? '<br>Next out: <b>' + esc(x.f) + '</b>' + (x.to ? ' to ' + esc(x.to) : '')
    + (x.t ? ', departs ' + new Date(x.t * 1000).toLocaleTimeString([], {hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ}) : '') : '';
  return '<b>' + head + '</b>' + (route ? '<br>' + esc(route) : '') + (kind ? '<br>' + kind : '') + '<br>' + doing + next;
}
let hoverAt = null;
renderer.domElement.addEventListener('pointermove', e => { hoverAt = e.buttons ? null : {x: e.clientX, y: e.clientY}; });
renderer.domElement.addEventListener('pointerleave', () => { hoverAt = null; });
function stepTip() {
  const v = LIVE && hoverAt ? pickAt(hoverAt.x, hoverAt.y) : null;
  if (!v) { tipEl.style.display = 'none'; renderer.domElement.style.cursor = ''; return; }
  tipEl.innerHTML = tipHtml(v); tipEl.style.display = 'block'; renderer.domElement.style.cursor = 'pointer';
  const w = tipEl.offsetWidth, h = tipEl.offsetHeight;
  tipEl.style.left = Math.min(innerWidth - w - 8, hoverAt.x + 14) + 'px';
  tipEl.style.top = Math.max(8, hoverAt.y - h - 12) + 'px';
}
// a lighter frame while the map is dragged (Todd, Dec 14, 2026: right-drag lagged): the view follows the mouse more
// closely (damping 0.2, was three.js's 0.05), the picture is drawn at one pixel per screen pixel on high-density
// screens, and the sun's shadows are redrawn every 3rd frame; all back to full once the mouse is let go
let dragging = false, shadowN = 0;
const fullRatio = Math.min(2, window.devicePixelRatio);
renderer.shadowMap.autoUpdate = false;
const setRatio = r => { if (renderer.getPixelRatio() === r) return; renderer.setPixelRatio(r); composer.setPixelRatio(r); blur(); };
controls.addEventListener('start', () => { dragging = true; setRatio(1); });
controls.addEventListener('end', () => { dragging = false; setRatio(fullRatio); });
let lastT = performance.now(), drawn = 0;
// one picture: the usual loop calls it with the time since the last; a film is made by stopping the loop and calling
// it with a fixed step per picture (window.__scene.film, tools/make_tour_video.js), so slow computers film smoothly
const frame = fixed => {
  const t = performance.now(), dt = fixed != null ? fixed : Math.min(0.1, (t - lastT) / 1000); lastT = t;
  stepFly(); tick(dt); if (MOVES) MOVES.step(dt); if (LIVE) LIVE.step(); stepFollow(); stepTip(); controls.update();
  if (!dragging || ++shadowN % 3 === 0) renderer.shadowMap.needsUpdate = true;
  composer.render();
  const h = heading(); if (Math.abs(h - lastHdg) > 0.15) { lastHdg = h; drawTape(h); }
  // the clouds part once a few pictures are on screen (the loading screen in site_3d.py's PAGE): the first frames are slow
  if (++drawn === 4) box.classList.add('ready');
  frames++; if (t - fpsT > 1000) { $('fps').textContent = `${Math.round(frames * 1000 / (t - fpsT))} FPS`; frames = 0; fpsT = t; }
};
renderer.setAnimationLoop(() => frame());
const film = {start() { renderer.setAnimationLoop(null); controls.enableDamping = false; }, step(dt) { frame(dt); },
  stop() { controls.enableDamping = true; renderer.setAnimationLoop(() => frame()); }};
window.__scene = {film, LIVE, DAY, D, cfg, lightCounts: {edge: edge.length / 3, centre: centre.length / 3}, scene, camera, controls, planes, MOVES, trees3d, makePlane, finMats, W3, sky, useWeather, chooseWeather, PRESETS, msAtLocal, sunAt,
  toXZ: p => [E(p), -N(p)], heading, setView, A,
  setTime: m => { W3.play = false; W3.time = m == null ? null : msAtLocal(m); sky(); }};

// the mouse guide in the corner: closes with its ✕
{ const gd = document.getElementById('guide'), x = gd && gd.querySelector('.gx');
  if (x) x.addEventListener('click', () => gd.classList.add('off')); }
