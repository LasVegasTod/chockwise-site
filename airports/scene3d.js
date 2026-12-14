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
const [D, A, R] = await Promise.all([fetch(cfg.map).then(r => r.json()), fetch(cfg.art).then(r => r.json()),
  cfg.area ? fetch(cfg.area).then(r => r.json()).catch(() => null) : null]);   // R: the area round it (site_3d_area.py)

// --- a flat frame in metres: x east, z south (three.js: y up) ---------------------------------------------------
const gl = D.gates.filter(g => g.at).map(g => g.at);
const lat0 = gl.reduce((s, p) => s + p[0], 0) / gl.length, lon0 = gl.reduce((s, p) => s + p[1], 0) / gl.length;
const KX = 111320 * Math.cos(lat0 * Math.PI / 180), KY = 110540;
const E = p => (p[1] - lon0) * KX, N = p => (p[0] - lat0) * KY;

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
const TEX = {
  grass: grime('#8f9a7b', 9000, '#5d6a4c', '#b7bd9c', 60),
  apron: grime('#b9b6ad', 14000, '#7f7c74', '#dedbd2', 90),
  asphalt: grime('#55585c', 14000, '#2f3134', '#7a7d81', 70),
  taxi: grime('#6b6e72', 12000, '#3e4044', '#8d9094', 60),
  roof: grime('#ffffff', 9000, '#8a8a8a', '#ffffff', 50),
};
// the airfield's ground: dry brown dirt in big patches of several browns and a little dry grass (Todd, Dec 14, 2026,
// SFO's photo: 'its not just all green. They have variations of brown')
TEX.dirt = canvasTex(1024, 1024, (g, w, h) => {
  g.fillStyle = '#857066'; g.fillRect(0, 0, w, h);
  const blot = (cols, n, r0, r1, a0, a1) => { for (let i = 0; i < n; i++) {
    const x = rnd() * w, y = rnd() * h, r = r0 + rnd() * (r1 - r0);
    for (const [dx, dy] of [[0, 0], [w, 0], [-w, 0], [0, h], [0, -h]]) {   // wrapped, so the tile repeats seamlessly
      const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r), c = cols[Math.floor(rnd() * cols.length)];
      gr.addColorStop(0, c); gr.addColorStop(1, c.slice(0, 7) + '00'); g.globalAlpha = a0 + rnd() * (a1 - a0);
      g.fillStyle = gr; g.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
    } } };
  blot(['#9a8173', '#6f5c53', '#94867a', '#7e6a5f', '#a68f7f'], 90, 60, 220, 0.35, 0.7);
  blot(['#8a8670', '#77735f'], 25, 40, 140, 0.2, 0.4);   // dry grass
  blot(['#66534a', '#b29c8c'], 400, 6, 30, 0.2, 0.45);
  for (let i = 0; i < 30000; i++) { g.globalAlpha = 0.06 + rnd() * 0.08; g.fillStyle = rnd() < 0.5 ? '#5d4a3d' : '#c2a68e';
    g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2); }
  g.globalAlpha = 1;
}, true);
TEX.dirt.repeat.set(1 / 420, 1 / 420);
TEX.shoulder = grime('#8a857c', 12000, '#5f5b54', '#a8a399', 50); TEX.shoulder.repeat.set(1 / 50, 1 / 50);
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
    if (field.length) flat(field, flatMat({map: TEX.dirt}));
  }
  if (R.trees.length) flat(rings('trees'), flatMat({map: treeTex}));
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
const darkEdge = flatMat({color: '#4b4e52'}), shoulderMat = flatMat({map: TEX.shoulder});
// shoulders: a lighter paved strip either side of every taxiway and runway, under the aprons
const rwCentre = r => {   // a runway's outline -> its centre line [[lat, lon], [lat, lon]] and its width in metres
  const P = r.b; if (!P || P.length < 4) return null;
  const d = (a, b) => Math.hypot(E(a) - E(b), N(a) - N(b)), mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const [a, b, c, e] = P; return d(a, b) < d(b, c) ? {l: [mid(a, b), mid(c, e)], w: d(a, b)} : {l: [mid(b, c), mid(e, a)], w: d(b, c)};
};
A.runways.map(rwCentre).filter(Boolean).forEach(c => ribbon([c.l], c.w + 15, shoulderMat, 0, 4));
ribbon(D.lines.filter(l => l[0] === 'w').map(l => l[1]), 36, shoulderMat, 0, 12);
flat(D.areas.filter(a => a[0] === 'a').map(a => a[1]), apronMat);
flat(D.areas.filter(a => a[0] === 'w').map(a => a[1]), taxiMat);
const taxi = D.lines.filter(l => l[0] === 'w').map(l => l[1]);
ribbon(taxi, 23.5, darkEdge); ribbon(taxi, 22, taxiMat);
flat(A.runways.map(r => r.b), rwMat);
const rwm = []; A.runways.forEach(r => r.m.forEach(m => rwm.push(m)));
if (rwm.length) flat(rwm, white);
ribbon(taxi, 0.35, yellow);
ribbon(A.parking || [], 0.3, yellow);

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
}
function rotunda(p, y) {
  const r = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 3.6, 24), bridgeMat);
  r.position.set(E(p), y + 1.8, -N(p)); r.castShadow = true; scene.add(r);
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, y, 12), legMat); leg.position.set(E(p), y / 2, -N(p)); scene.add(leg);
}
(A.bridges || []).forEach(b => {
  const a = [b[0], b[1]], d = [b[2], b[3]], doorY = b[4] ? 3.4 : 3.8;
  if (b.length > 6) { const hg = [b[5], b[6]]; tunnel(a, hg, false, FLOOR, FLOOR); tunnel(hg, d, true, FLOOR, doorY); rotunda(hg, FLOOR); }
  else tunnel(a, d, true, FLOOR, doorY);
});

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
    g.fillStyle = '#f6f7f7'; g.fillRect(0, 0, w, h);
    // belly in the airline's colour, with a swept cut at the nose and a pinstripe above it on each side
    LV = LV || {}; const low = LV.lower || color, sweep = LV.sweep !== false;
    const b0 = 0.27, b1 = 0.73, n0 = V(Math.max(2.5, r * 1.1)), n1 = V(r * 3.2), tail = V(Ln * 0.93);
    g.fillStyle = low;
    g.beginPath(); g.moveTo(w * 0.5, n0); g.lineTo(w * b1, n1); g.lineTo(w * b1, tail); g.lineTo(w * b0, tail); g.lineTo(w * b0, n1); g.closePath(); g.fill();
    g.fillStyle = '#c8cdd2'; g.fillRect(w * 0.44, n1, w * 0.12, tail - n1);   // grey keel panel underneath
    g.fillStyle = LV.line || color;
    [[0.245, 0.253], [0.747, 0.755]].forEach(([a, b]) => g.fillRect(w * a, n1 + V(1.5), w * (b - a), tail - n1 - V(1.5)));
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
      const T = LV.title, hm = T.height || r * 0.95, mid = (T.at || 0.25) * Ln, kv = h / Ln, ku = w / circ;
      [[0.205, 1], [0.795, -1]].forEach(([uc, sd]) => {
        g.setTransform(0, -sd * kv * hm / 100, sd * ku * hm / 100, 0, w * uc, V(mid));
        g.font = `bold 100px Arial, Helvetica, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillStyle = T.color; g.fillText(T.text.split('').join(String.fromCharCode(8202)), 0, 0);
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
  AA: {body: '#59656f', fin: '#e8ecef', draw(g, F) {   // swept bands of red, white and blue
    const band = (a0, a1, col) => { g.fillStyle = col; g.beginPath(); const p = [F(a0, -0.2), F(a1, -0.2), F(a1, 1.2), F(a0, 1.2)];
      g.moveTo(...p[0]); p.slice(1).forEach(q => g.lineTo(...q)); g.fill(); };
    band(-0.2, 0.22, '#36495a'); band(0.22, 0.46, '#0078d2'); band(0.52, 0.7, '#c30019'); band(0.76, 0.9, '#36495a');
  }},
  DL: {body: '#0b1f4b', fin: '#0b1f4b', draw(g, F) {   // the red widget across a navy fin, a navy band down through it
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
  AS: {body: '#01426a', fin: '#01426a', draw(g, F, L) {   // the face in its hood, rings of blue and lime round it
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
    e.add(new THREE.Mesh(nac, col));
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
  function put(a, c, w, ht, l, mat, rot) {
    const [e, n] = at(a, c), m = new THREE.Mesh(new THREE.BoxGeometry(w, ht, l), mat);
    m.position.set(e, ht / 2, -n); m.rotation.y = -h + (rot || 0); m.castShadow = true; m.receiveShadow = true; scene.add(m);
  }
  put(Ln / 2 + 4, 0, 2.2, 1.4, 4, gse.tug);
  if (rnd() < 0.85) put(Ln * 0.22, f / 2 + 3.5, 1.6, 1.6, 7, gse.belt, 0.5);
  const carts = 1 + Math.floor(rnd() * 3);
  for (let k = 0; k < carts; k++) put(Ln * 0.18 - k * 3.6, f / 2 + 9, 1.6, 1.5, 3, gse.cart);
}
const planes = [];
(A.planes || []).forEach(p => {
  const m = makePlane(p[3], p[4], p[5], (cfg.brands || {})[String(p[5]).toUpperCase()]); planes.push(m);
  m.position.set(E(p), 0, -N(p)); m.rotation.y = -p[2] * Math.PI / 180; scene.add(m);
  gear(p);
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
  gl.forEach(({g, at}, gi) => {
    const li = lineOf.has(gi) ? lineOf.get(gi) : -1, br = bridgeOf.has(gi) ? bases[bridgeOf.get(gi)] : null;
    if (li < 0 && !br) return;
    let nose, tail;
    if (li >= 0) {
      const l = lines[li], A0 = l[0], A1 = l[l.length - 1];
      const ref = br ? br.a : at;
      [nose, tail] = d2(A0, ref) <= d2(A1, ref) ? [A0, A1] : [A1, A0];
      if (!br && d2(nose, at) > d2(tail, at)) [nose, tail] = [tail, nose];
    } else {
      const ux = at[0] - br.a[0], uz = at[1] - br.a[1], k = Math.hypot(ux, uz) || 1;
      nose = at; tail = [at[0] + ux / k * 20, at[1] + uz / k * 20];
    }
    const ox = tail[0] - nose[0], oz = tail[1] - nose[1], ol = Math.hypot(ox, oz) || 1, ux = ox / ol, uz = oz / ol;
    // on the lead-in line just behind the parked plane's tail (Todd, Dec 14, 2026, SFO's D9: seen by a plane coming
    // in and still visible with one parked), reading for a pilot facing the terminal; a short line or none: beside
    // the nose, on the side away from the bridge
    const pl0 = (A.planes || []).find(q => String(q[6]) === String(g.g)), back = (pl0 ? pl0[4] : 40) + 6;
    const run = li >= 0 ? Math.min(back, ol - 3) : 0;
    let sx = -uz, sz = ux;   // across the line
    if (br && (br.e[0] - nose[0]) * sx + (br.e[1] - nose[1]) * sz > 0) { sx = -sx; sz = -sz; }
    const gp = new THREE.Group();
    if (run >= 14) gp.position.set(nose[0] + ux * run, 0.42, nose[1] + uz * run);
    else gp.position.set(nose[0] + ux * 3 + sx * 8.5, 0.42, nose[1] + uz * 3 + sz * 8.5);
    gp.rotation.y = Math.atan2(ux, uz);   // local -z (the text's top) toward the nose
    const mat = new THREE.MeshStandardMaterial({map: numberTex(g.g, false), roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2});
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

// --- camera: start over the gates named in the page (else all of them), tilted like a tower view ---------------
const focus = (cfg.focus && cfg.focus.length ? D.gates.filter(g => cfg.focus.includes(g.g)) : D.gates).filter(g => g.at);
const fx = focus.reduce((s, g) => s + E(g.at), 0) / focus.length, fz = -focus.reduce((s, g) => s + N(g.at), 0) / focus.length;
const fr = Math.max(250, ...focus.map(g => Math.hypot(E(g.at) - fx, -N(g.at) - fz)));
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(fx, 0, fz);
camera.position.set(fx + fr * 0.55, fr * 1.25, fz + fr * 1.35);
controls.enableDamping = true; controls.maxPolarAngle = Math.PI * 0.46; controls.minDistance = 60; controls.maxDistance = span * 2.5;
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
taxi.forEach(l => {   // blue edge lights either side of each taxiway, ~30 m apart
  for (let i = 0; i < l.length - 1; i++) {
    const ax = E(l[i]), ay = N(l[i]), bx = E(l[i + 1]), by = N(l[i + 1]), d = Math.hypot(bx - ax, by - ay); if (!d) continue;
    const ox = -(by - ay) / d * 12, oy = (bx - ax) / d * 12;
    for (let s = 0; s < d; s += 30) {
      const x = ax + (bx - ax) * s / d, y = ay + (by - ay) * s / d;
      for (const k of [1, -1]) if (!onTaxiway(x + ox * k, y + oy * k) && !onRunway(x + ox * k, y + oy * k)) edge.push(x + ox * k, 0.4, -(y + oy * k));
    }
  }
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
[[rwy, '#ffffff', 5], [edge, '#8aa6ff', 3]].forEach(([pts, c, sz]) => { if (!pts.length) return;
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const p = new THREE.Points(geo, new THREE.PointsMaterial({color: c, size: sz, sizeAttenuation: false, map: glow, transparent: true,
    depthWrite: false})); p.renderOrder = 9998; scene.add(p); });
lights(nightPts.city, '#ffd9a0', 2.2); lights(nightPts.street, '#ffb35a', 3.2); lights(edge, '#4f7dff', 2.2); lights(rwy, '#fff4d6', 3);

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
const rainGeo = new THREE.BufferGeometry(), RAIN = 9000, rainPos = new Float32Array(RAIN * 6);
rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({color: '#c9d4de', transparent: true, opacity: 0.4}));
rain.frustumCulled = false; rain.visible = false; scene.add(rain);
const rainBox = {w: 1400, h: 700};
for (let i = 0; i < RAIN; i++) {
  const x = (Math.random() - 0.5) * rainBox.w, y = Math.random() * rainBox.h, z = (Math.random() - 0.5) * rainBox.w;
  rainPos.set([x, y, z, x, y + 7, z], i * 6);
}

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
  lightSets.forEach(p => { p.material.opacity = Math.min(1, on * 1.1); p.visible = on > 0.03; });
  puffMat.color.copy(lerpC('#2a3346', '#ffffff', day)).lerp(col('#ffc79a'), dusk * 0.5).lerp(col('#a8afb7'), grey * 0.6);
  puffMat.opacity = mix(0.3, 0.5, cov);   // thin enough to see the gates through
  cloudShade.material.opacity = day * low * (cov < 0.9 ? 0.45 + cov * 0.3 : 0);
  rain.visible = W3.rain > 0; rain.material.opacity = 0.18 + 0.3 * W3.rain;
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
  if (rain.visible) {   // drops fall at ~9 m/s round the point the camera looks at, slanted by the wind
    const t = controls.target, fall = 9 * dt, sx = wx * 0.5, sz = wz * 0.5;
    rain.position.set(t.x, 0, t.z);
    for (let i = 0; i < RAIN; i++) {
      const o = i * 6; let y = rainPos[o + 1] - fall;
      if (y < 0) y += rainBox.h;
      rainPos[o + 1] = y; rainPos[o + 4] = y + 7; rainPos[o + 3] = rainPos[o] + sx; rainPos[o + 5] = rainPos[o + 2] + sz;
    }
    rainGeo.attributes.position.needsUpdate = true;
  }
}
const ui = id => document.getElementById(id);
if (ui('tod')) ui('tod').addEventListener('input', e => { W3.play = false; W3.time = msAtLocal(+e.target.value); sky(); });
if (ui('now')) ui('now').addEventListener('click', () => { W3.play = false; W3.time = null; sky(); });
if (ui('play')) ui('play').addEventListener('click', e => {
  W3.play = !W3.play; e.target.textContent = W3.play ? '❚❚ Pause' : '▶ Play the day'; if (!W3.play) sky();
});
if (ui('wx')) ui('wx').addEventListener('change', e => chooseWeather(e.target.value));
await chooseWeather('live');

// --- a little tilt-shift: sharp in the middle, soft at the top and bottom --------------------------------------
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
  composer.render();
  const a = document.createElement('a'); a.download = `${cfg.code || 'airport'}-3d.png`;
  a.href = renderer.domElement.toDataURL('image/png'); a.click();
});
$('opts').addEventListener('click', () => { const b = document.querySelector('.bar'); b.classList.toggle('off'); $('opts').classList.toggle('on', !b.classList.contains('off')); });
if (!document.documentElement.requestFullscreen) $('fs').style.display = 'none';
$('fs').addEventListener('click', () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen());
if (matchMedia('(max-width: 700px)').matches) { document.querySelector('.bar').classList.add('off'); $('opts').classList.remove('on'); }
let frames = 0, fpsT = performance.now();

let lastT = performance.now();
renderer.setAnimationLoop(() => {
  const t = performance.now(), dt = Math.min(0.1, (t - lastT) / 1000); lastT = t;
  stepFly(); tick(dt); controls.update(); composer.render();
  const h = heading(); if (Math.abs(h - lastHdg) > 0.15) { lastHdg = h; drawTape(h); }
  frames++; if (t - fpsT > 1000) { $('fps').textContent = `${Math.round(frames * 1000 / (t - fpsT))} FPS`; frames = 0; fpsT = t; }
});
box.classList.add('ready');
window.__scene = {scene, camera, controls, planes, makePlane, finMats, W3, sky, useWeather, chooseWeather, PRESETS, msAtLocal, sunAt,
  toXZ: p => [E(p), -N(p)], heading, setView, A,
  setTime: m => { W3.play = false; W3.time = m == null ? null : msAtLocal(m); sky(); }};

// the mouse guide in the corner: closes with its ✕
{ const gd = document.getElementById('guide'), x = gd && gd.querySelector('.gx');
  if (x) x.addEventListener('click', () => gd.classList.add('off')); }
