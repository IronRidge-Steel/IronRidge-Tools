// Three.js building model. Input: a constrained spec (see constraints.js). No pricing here.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { COLORS } from './spec.js';
import { LIMITS, openingBottom } from './constraints.js';

const PITCH = Math.atan(3 / 12); // 3:12 roof pitch
const STEEL = '#8b9096'; // galvanized; dark enough to read against the pale ground in Frame view
const DOOR = '#f2f2f0';
const GLASS = '#7d9db3';
const CONCRETE = '#c4c1ba';
const TUBE = 0.21; // 2.5" square tube, in ft
const SLAB_T = 0.33; // 4" slab

// ---------- shared resources ----------
let ribTex = null;
function ribTexture() {
  if (ribTex) return ribTex;
  // One 3-ft panel: a major rib at each edge, minor ribs between. Stripes vary along u.
  const c = document.createElement('canvas');
  c.width = 96; c.height = 4;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 96, 4);
  const rib = (x, w, shade) => { g.fillStyle = shade; g.fillRect(x, 0, w, 4); };
  rib(0, 4, '#9a9a9a'); rib(4, 2, '#e2e2e2');
  for (const x of [24, 48, 72]) { rib(x, 2, '#c4c4c4'); rib(x + 2, 1, '#f4f4f4'); }
  ribTex = new THREE.CanvasTexture(c);
  ribTex.wrapS = ribTex.wrapT = THREE.RepeatWrapping;
  ribTex.colorSpace = THREE.SRGBColorSpace;
  ribTex.anisotropy = 4;
  return ribTex;
}

const matCache = new Map();
function mat(hex, opts = {}) {
  const key = hex + JSON.stringify(opts);
  if (!matCache.has(key)) {
    matCache.set(key, new THREE.MeshLambertMaterial({ color: hex, side: THREE.DoubleSide, ...opts }));
  }
  return matCache.get(key);
}
const ribMat = (hex) => mat(hex, { map: ribTexture() });
const colorHex = (slug) => (COLORS[slug] || COLORS.white).hex;

// Instanced thin boxes along 3D segments (frame tubes, trim).
function segmentBoxes(segments, thickness, material) {
  const box = new THREE.BoxGeometry(1, 1, 1);
  const mesh = new THREE.InstancedMesh(box, material, Math.max(1, segments.length));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  const X = new THREE.Vector3(1, 0, 0), dir = new THREE.Vector3(), mid = new THREE.Vector3();
  segments.forEach(([a, b], i) => {
    dir.subVectors(b, a);
    const len = dir.length();
    q.setFromUnitVectors(X, dir.normalize());
    mid.addVectors(a, b).multiplyScalar(0.5);
    s.set(len, thickness, thickness);
    mesh.setMatrixAt(i, m.compose(mid, q, s));
  });
  mesh.count = segments.length;
  return mesh;
}

// ---------- roof profile ----------
// Top line of the roof in the XY plane, left eave -> right eave. Returns [{x,y}].
function roofProfile(spec) {
  const { w, h, roof } = spec;
  const tan = Math.tan(PITCH);
  const pts = [];
  if (roof === 'reg') {
    // Regular: rounded eave (radius 1 ft) rolling from vertical into the 3:12 slope.
    const R = 1, cx = -w / 2 + R, cy = h;
    const end = Math.PI / 2 + PITCH;
    for (let i = 0; i <= 8; i++) {
      const t = Math.PI - (i / 8) * (Math.PI - end);
      pts.push({ x: cx + R * Math.cos(t), y: cy + R * Math.sin(t) });
    }
    const last = pts[pts.length - 1];
    pts.push({ x: 0, y: last.y + (0 - last.x) * tan });
  } else {
    // Boxed eave / vertical: A-frame with a 3" overhang at the eave.
    const oh = 0.25;
    pts.push({ x: -w / 2 - oh, y: h - oh * tan });
    pts.push({ x: 0, y: h + (w / 2) * tan });
  }
  const mirrored = pts.slice(0, -1).reverse().map((p) => ({ x: -p.x, y: p.y }));
  return pts.concat(mirrored);
}

const peakY = (spec) => roofProfile(spec).reduce((m, p) => Math.max(m, p.y), 0);

// Height of the roof's top line at a given x (for gable walls).
function roofYAt(profile, x) {
  for (let i = 1; i < profile.length; i++) {
    const a = profile[i - 1], b = profile[i];
    if ((x >= a.x && x <= b.x) || (x <= a.x && x >= b.x)) {
      const t = b.x === a.x ? 0 : (x - a.x) / (b.x - a.x);
      return a.y + t * (b.y - a.y);
    }
  }
  return profile[0].y;
}

function roofMesh(spec, profile) {
  const L = spec._roofL ?? (spec.l + 1);
  const pos = [], uv = [], idx = [];
  let s = 0;
  const vertical = spec.roof === 'vert';
  profile.forEach((p, i) => {
    if (i > 0) s += Math.hypot(p.x - profile[i - 1].x, p.y - profile[i - 1].y);
    for (const z of [-L / 2, L / 2]) {
      pos.push(p.x, p.y, z);
      // Ribs run along z for regular/boxed (horizontal panels), down the slope for vertical.
      uv.push(vertical ? z / 3 : s / 3, vertical ? s / 3 : z / 3);
    }
    if (i > 0) {
      const a = (i - 1) * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return new THREE.Mesh(g, ribMat(colorHex(spec.rc)));
}

// ---------- walls ----------
// Each wall is built in its own local frame: u along the wall (left -> right as seen from
// outside), v up, +z pointing outward.
function wallFrame(spec, wall) {
  const { w } = spec, fl = spec._frameL;
  const o = new THREE.Group();
  if (wall === 'F') { o.position.set(-w / 2, 0, fl / 2); }
  if (wall === 'B') { o.position.set(w / 2, 0, -fl / 2); o.rotation.y = Math.PI; }
  if (wall === 'L') { o.position.set(-w / 2, 0, -fl / 2); o.rotation.y = -Math.PI / 2; }
  if (wall === 'R') { o.position.set(w / 2, 0, fl / 2); o.rotation.y = Math.PI / 2; }
  return o;
}

function wallShape(spec, wall, profile) {
  const isEnd = wall === 'F' || wall === 'B';
  const len = isEnd ? spec.w : spec._frameL;
  const state = spec.walls[wall];
  const { h } = spec;
  const shape = new THREE.Shape();
  if (!isEnd) {
    const bottom = state === 'p' ? h / 2 : 0;
    shape.moveTo(0, bottom); shape.lineTo(len, bottom); shape.lineTo(len, h); shape.lineTo(0, h); shape.closePath();
  } else {
    // Gable follows the roof line (slightly below it so the roof covers the seam).
    const top = [];
    const n = spec.roof === 'reg' ? 16 : 2;
    for (let i = 0; i <= n; i++) {
      const x = -len / 2 + (i / n) * len;
      top.push([x + len / 2, Math.max(h, roofYAt(profile, x) - 0.05)]);
    }
    if (state === 'p') {
      // Partial end = gable only.
      shape.moveTo(0, h); shape.lineTo(len, h);
    } else {
      shape.moveTo(0, 0); shape.lineTo(len, 0); shape.lineTo(len, h);
    }
    for (let i = top.length - 1; i >= 0; i--) shape.lineTo(top[i][0], top[i][1]);
    if (state !== 'p') shape.lineTo(0, h);
    shape.closePath();
  }
  if (state === 'c') {
    for (const o of spec.ops) {
      if (o.wall !== wall || !o._ok) continue;
      const b = Math.max(0.02, openingBottom(o));
      const hole = new THREE.Path();
      hole.moveTo(o._pos - o.w / 2, b);
      hole.lineTo(o._pos - o.w / 2, b + o.h);
      hole.lineTo(o._pos + o.w / 2, b + o.h);
      hole.lineTo(o._pos + o.w / 2, b);
      hole.closePath();
      shape.holes.push(hole);
    }
  }
  return shape;
}

function wallMeshes(spec, wall, profile) {
  const geo = new THREE.ShapeGeometry(wallShape(spec, wall, profile));
  // Siding follows the roof: vertical roof -> vertical panels, else horizontal panels.
  const vertical = spec.roof === 'vert';
  const p = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i), v = p.getY(i);
    uv.setXY(i, vertical ? u / 3 : v / 3, vertical ? v / 3 : u / 3);
  }
  const out = [];
  if (spec.wn) {
    // Two-tone: wainscot color below 3 ft, wall color above. Split with clipping planes.
    const up = ribMat(colorHex(spec.wc)).clone();
    up.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, 1, 0), -(LIMITS.wainscot + spec._baseY))];
    const low = ribMat(colorHex(spec.wn)).clone();
    low.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, -1, 0), LIMITS.wainscot + spec._baseY)];
    out.push(new THREE.Mesh(geo, up), new THREE.Mesh(geo, low));
  } else {
    out.push(new THREE.Mesh(geo, ribMat(colorHex(spec.wc))));
  }
  return out;
}

function openingMeshes(spec, o) {
  const g = new THREE.Group();
  const b = openingBottom(o);
  const cx = o._pos, cy = b + o.h / 2;
  const trim = mat(colorHex(spec.tc));
  const t = 0.18;
  const frameSegs = [
    [[cx - o.w / 2 - t / 2, b], [cx - o.w / 2 - t / 2, b + o.h + t]],
    [[cx + o.w / 2 + t / 2, b], [cx + o.w / 2 + t / 2, b + o.h + t]],
    [[cx - o.w / 2 - t, b + o.h + t / 2], [cx + o.w / 2 + t, b + o.h + t / 2]],
  ];
  if (o.t === 'N') frameSegs.push([[cx - o.w / 2 - t, b - t / 2], [cx + o.w / 2 + t, b - t / 2]]);
  g.add(segmentBoxes(frameSegs.map(([a, c]) => [new THREE.Vector3(a[0], a[1], 0.04), new THREE.Vector3(c[0], c[1], 0.04)]), t, trim));

  if (o.t === 'R') {
    // Roll-up: horizontal corrugations.
    const geo = new THREE.PlaneGeometry(o.w, o.h);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getY(i) * o.h) / 0.75, uv.getX(i));
    const door = new THREE.Mesh(geo, ribMat(DOOR));
    door.position.set(cx, cy, -0.08);
    g.add(door);
  } else if (o.t === 'W') {
    const door = new THREE.Mesh(new THREE.PlaneGeometry(o.w, o.h), mat(DOOR));
    door.position.set(cx, cy, -0.05);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), mat('#8a8a8a'));
    knob.position.set(cx + o.w / 2 - 0.35, 3.1, 0.05);
    g.add(door, knob);
  } else if (o.t === 'N') {
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(o.w, o.h), mat(GLASS));
    glass.position.set(cx, cy, -0.03);
    const mull = segmentBoxes([
      [new THREE.Vector3(cx, b, 0), new THREE.Vector3(cx, b + o.h, 0)],
      [new THREE.Vector3(cx - o.w / 2, cy, 0), new THREE.Vector3(cx + o.w / 2, cy, 0)],
    ], 0.08, mat(DOOR));
    g.add(glass, mull);
  }
  // Invisible grab target covering the opening (raycasting ignores visibility), so every
  // opening, frameouts included, can be dragged and the ray never passes through the hole.
  const hit = new THREE.Mesh(new THREE.PlaneGeometry(o.w + 0.4, o.h + 0.3), mat('#000000'));
  hit.position.set(cx, cy + 0.1, 0.02);
  hit.visible = false;
  g.add(hit);
  return g;
}

// Outline drawn around the opening being dragged.
function highlightMesh(o) {
  const b = openingBottom(o), cx = o._pos, pad = 0.35;
  const V = (x, y) => new THREE.Vector3(x, y, 0.12);
  const l = cx - o.w / 2 - pad, r = cx + o.w / 2 + pad, bot = Math.max(0.05, b - pad), top = b + o.h + pad;
  return segmentBoxes([[V(l, bot), V(r, bot)], [V(r, bot), V(r, top)], [V(r, top), V(l, top)], [V(l, top), V(l, bot)]],
    0.12, new THREE.MeshBasicMaterial({ color: '#c8102e' }));
}

// ---------- frame + trim ----------
function frameMesh(spec, profile) {
  const { w, h } = spec, fl = spec._frameL;
  const segs = [];
  const n = Math.max(1, Math.ceil(fl / 5));
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const inset = 0.15;
  for (let i = 0; i <= n; i++) {
    const z = -fl / 2 + (i / n) * fl;
    segs.push([V(-w / 2 + inset, 0, z), V(-w / 2 + inset, h - 0.1, z)]);
    segs.push([V(w / 2 - inset, 0, z), V(w / 2 - inset, h - 0.1, z)]);
    for (let j = 1; j < profile.length; j++) {
      const a = profile[j - 1], b = profile[j];
      const ax = THREE.MathUtils.clamp(a.x, -w / 2 + inset, w / 2 - inset);
      const bx = THREE.MathUtils.clamp(b.x, -w / 2 + inset, w / 2 - inset);
      segs.push([V(ax, a.y - 0.2, z), V(bx, b.y - 0.2, z)]);
    }
  }
  segs.push([V(-w / 2 + inset, 0.1, -fl / 2), V(-w / 2 + inset, 0.1, fl / 2)]);
  segs.push([V(w / 2 - inset, 0.1, -fl / 2), V(w / 2 - inset, 0.1, fl / 2)]);
  segs.push([V(-w / 2 + inset, h - 0.1, -fl / 2), V(-w / 2 + inset, h - 0.1, fl / 2)]);
  segs.push([V(w / 2 - inset, h - 0.1, -fl / 2), V(w / 2 - inset, h - 0.1, fl / 2)]);
  return segmentBoxes(segs, TUBE, mat(STEEL));
}

function trimMesh(spec, profile) {
  const { w, h } = spec, fl = spec._frameL, l = spec._roofL ?? (spec.l + 1);
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const segs = [];
  const tz = l / 2 + 0.03;
  // Gable trim along the roof edge at both ends.
  for (const z of [-tz, tz]) {
    for (let j = 1; j < profile.length; j++) {
      const a = profile[j - 1], b = profile[j];
      segs.push([V(a.x, a.y + 0.04, z), V(b.x, b.y + 0.04, z)]);
    }
  }
  // Eave trim.
  const e = profile[0];
  segs.push([V(e.x - 0.03, e.y, -l / 2), V(e.x - 0.03, e.y, l / 2)]);
  segs.push([V(-e.x + 0.03, e.y, -l / 2), V(-e.x + 0.03, e.y, l / 2)]);
  // Corner trim where either adjoining wall is enclosed.
  const W = spec.walls;
  const corners = [
    [-w / 2, fl / 2, W.F, W.L], [w / 2, fl / 2, W.F, W.R],
    [-w / 2, -fl / 2, W.B, W.L], [w / 2, -fl / 2, W.B, W.R],
  ];
  for (const [x, z, a, b] of corners) {
    if (a === 'c' || b === 'c') segs.push([V(x, 0, z), V(x, h, z)]);
  }
  return segmentBoxes(segs, 0.14, mat(colorHex(spec.tc)));
}

// ---------- build ----------
function buildBuilding(spec, selected = -1, frameOnly = false) {
  const root = new THREE.Group();
  spec._baseY = spec.slab ? SLAB_T : 0;
  const bldg = new THREE.Group();
  bldg.position.y = spec._baseY;
  root.add(bldg);
  const profile = roofProfile(spec);

  const steel = frameMesh(spec, profile);
  steel.userData.isFrame = true;
  bldg.add(steel);
  bldg.add(roofMesh(spec, profile));
  for (const wall of ['F', 'B', 'L', 'R']) {
    const frame = wallFrame(spec, wall);
    frame.userData.wall = wall;
    if (spec.walls[wall] !== 'o') frame.add(...wallMeshes(spec, wall, profile));
    if (spec.walls[wall] === 'c') {
      spec.ops.forEach((o, i) => {
        if (o.wall !== wall || !o._ok) return;
        const g = openingMeshes(spec, o);
        g.userData.opIndex = i;
        frame.add(g);
        if (i === selected) frame.add(highlightMesh(o));
      });
    }
    bldg.add(frame);
  }
  bldg.add(trimMesh(spec, profile));

  // Frame view: only the steel skeleton (and slab/shadow) stays visible.
  if (frameOnly) bldg.children.forEach((c) => { c.visible = c.userData.isFrame === true; });

  if (spec.slab) {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(spec.w + 0.5, SLAB_T, spec._frameL + 0.5), mat(CONCRETE));
    slab.position.y = SLAB_T / 2;
    root.add(slab);
  }
  root.add(contactShadow(spec));
  return root;
}

// Soft blurred shadow under the building (cheap stand-in for real shadows; one shared texture).
let shadowTex = null;
function contactShadow(spec) {
  if (!shadowTex) {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    // Draw the rect far off-canvas and let only its blurred shadow land in view (works on all browsers).
    g.shadowColor = 'rgba(0,0,0,0.5)';
    g.shadowBlur = 48;
    g.shadowOffsetX = 2000;
    g.fillRect(56 - 2000, 56, 144, 144);
    shadowTex = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(spec.w * 1.7 + 6, (spec._roofL ?? spec.l) * 1.7 + 6),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, fog: false }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.02;
  m.renderOrder = -1;
  return m;
}

function disposeTree(obj) {
  obj.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material && o.material.clippingPlanes && o.material.clippingPlanes.length) o.material.dispose();
    if (o.material && o.material.isMeshBasicMaterial) o.material.dispose();
  });
}

// ---------- environment ----------
// Pale cloudy sky: vertical gradient plus a few soft cloud blobs (screen-fixed background).
function skyTexture(horizon) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#a9c2d8');
  grad.addColorStop(0.7, horizon);
  grad.addColorStop(1, horizon);
  g.fillStyle = grad; g.fillRect(0, 0, 512, 512);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 26; i++) {
    const x = rnd() * 512, y = 30 + rnd() * 220, r = 30 + rnd() * 70;
    const cg = g.createRadialGradient(x, y, 0, x, y, r);
    cg.addColorStop(0, 'rgba(255,255,255,0.55)');
    cg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = cg;
    g.beginPath(); g.ellipse(x, y, r * 1.8, r * 0.6, 0, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Subtle speckled gravel/turf ground, tiled.
function groundTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#c9cbbc'; g.fillRect(0, 0, 128, 128);
  let seed = 3;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 1400; i++) {
    const v = 150 + Math.floor(rnd() * 70);
    g.fillStyle = `rgba(${v},${v + 4},${v - 12},0.55)`;
    g.fillRect(rnd() * 128, rnd() * 128, 1 + rnd() * 1.5, 1 + rnd() * 1.5);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(160, 160);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Camera directions for the view buttons (building front end faces +z, right side is +x).
const VIEWS = {
  front: [0, 0.32, 1], right: [1, 0.32, 0], back: [0, 0.32, -1], left: [-1, 0.32, 0],
};

// ---------- viewer ----------
// onDrag(index, wall, posFt) fires while a door/window is dragged; onSelect(index) on grab (-1 on release).
export function createViewer(container, { interactive = true, preserveDrawingBuffer = false, onDrag, onSelect } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.localClippingEnabled = true;
  container.appendChild(renderer.domElement);

  const HORIZON = '#e8edf1';
  const scene = new THREE.Scene();
  scene.background = skyTexture(HORIZON);
  scene.fog = new THREE.Fog(HORIZON, 140, 420);
  scene.add(new THREE.HemisphereLight('#ffffff', '#8a8578', 2.0));
  const sun = new THREE.DirectionalLight('#ffffff', 1.7);
  sun.position.set(-40, 70, 50);
  scene.add(sun);

  const ground = new THREE.Mesh(new THREE.CircleGeometry(400, 48), new THREE.MeshLambertMaterial({ color: '#ffffff', map: groundTexture() }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.01;
  scene.add(ground);

  const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 1500);
  let controls = null;
  let model = null;
  let lastKey = '';

  const render = () => renderer.render(scene, camera);
  let lastSpec = null;
  let selected = -1;
  let frameOnly = false;

  // ---------- drag doors & windows ----------
  // Registered before OrbitControls so a grab on an opening turns orbiting off first.
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let drag = null; // { index, wall, offset, pointerId }
  const canvas = renderer.domElement;

  function pick(e) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    if (!model) return null;
    // First hit on a wall or opening (roof/frame/trim are ignored).
    const hits = ray.intersectObject(model, true);
    for (const h of hits) {
      let o = h.object, opIndex = -1, frame = null;
      while (o && o !== model) {
        if (o.userData.opIndex != null && opIndex < 0) opIndex = o.userData.opIndex;
        if (o.userData.wall) { frame = o; break; }
        o = o.parent;
      }
      if (!frame) continue;
      const local = frame.worldToLocal(h.point.clone());
      return { wall: frame.userData.wall, u: local.x, opIndex };
    }
    return null;
  }

  if (interactive) {
    canvas.addEventListener('pointerdown', (e) => {
      cancelAnimationFrame(tween); // a touch stops a view glide
      if (!lastSpec || e.button > 0 || frameOnly) return;
      const p = pick(e);
      if (!p || p.opIndex < 0) return;
      const o = lastSpec.ops[p.opIndex];
      drag = { index: p.opIndex, wall: p.wall, offset: p.u - o._pos, pointerId: e.pointerId };
      if (controls) controls.enabled = false;
      // Capture can throw (synthetic events, pointer already released); dragging still works without it.
      try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      canvas.style.cursor = 'grabbing';
      selected = p.opIndex;
      onSelect?.(p.opIndex);
      update(lastSpec);
      e.preventDefault();
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!drag) {
        if (e.pointerType === 'mouse' && !frameOnly) {
          const p = pick(e);
          canvas.style.cursor = p && p.opIndex >= 0 ? 'grab' : '';
        }
        return;
      }
      if (e.pointerId !== drag.pointerId) return;
      const p = pick(e);
      // Only enclosed walls take openings; ignore hits on open/partial walls.
      if (!p || lastSpec.walls[p.wall] !== 'c') return;
      if (p.wall !== drag.wall) { drag.wall = p.wall; drag.offset = 0; }
      const pos = Math.round((p.u - drag.offset) * 2) / 2; // snap to 6"
      onDrag?.(drag.index, drag.wall, pos);
    });
    const end = (e) => {
      if (!drag || e.pointerId !== drag.pointerId) return;
      drag = null;
      if (controls) controls.enabled = true;
      canvas.style.cursor = '';
      selected = -1;
      onSelect?.(-1);
      // Next frame, so any redraw the last drag move queued lands first and this one has the final spec.
      requestAnimationFrame(() => { if (lastSpec) update(lastSpec); });
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);

    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = false;
    controls.maxPolarAngle = Math.PI / 2 - 0.03;
    controls.minDistance = 10;
    controls.maxDistance = 400;
    controls.addEventListener('change', render);
  }

  function resize() {
    const w = container.clientWidth || 1, h = container.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    render();
  }
  new ResizeObserver(resize).observe(container);

  let tween = 0;
  // Fit the building from a direction. `animate` glides there (~0.45 s) instead of jumping.
  function frameCamera(spec, view = null, animate = false) {
    const top = peakY(spec);
    const target = new THREE.Vector3(0, top * 0.4, 0);
    const dir = view && VIEWS[view] ? new THREE.Vector3(...VIEWS[view])
      : spec.ori === 'side' ? new THREE.Vector3(-1, 0.45, 0.45) : new THREE.Vector3(-0.55, 0.42, 1);
    dir.normalize();
    // Distance that fits the building's bounding sphere in the narrower FOV.
    const radius = 0.5 * Math.hypot(spec.w, spec._roofL ?? spec.l, top);
    const vfov = THREE.MathUtils.degToRad(camera.fov);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
    const dist = (radius / Math.sin(Math.min(vfov, hfov) / 2)) * 1.05;
    const endPos = target.clone().addScaledVector(dir, dist);
    cancelAnimationFrame(tween);
    if (!animate) {
      camera.position.copy(endPos);
      camera.lookAt(target);
      if (controls) { controls.target.copy(target); controls.update(); }
      return;
    }
    // Glide around the target (spherical interpolation keeps the distance steady).
    const from = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls ? controls.target : target));
    const to = new THREE.Spherical().setFromVector3(endPos.clone().sub(target));
    let dTheta = to.theta - from.theta;
    if (dTheta > Math.PI) dTheta -= 2 * Math.PI;
    if (dTheta < -Math.PI) dTheta += 2 * Math.PI;
    const fromTarget = controls ? controls.target.clone() : target.clone();
    const t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / 450);
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      const s = new THREE.Spherical(
        from.radius + (to.radius - from.radius) * e,
        from.phi + (to.phi - from.phi) * e,
        from.theta + dTheta * e,
      );
      const t = fromTarget.clone().lerp(target, e);
      camera.position.setFromSpherical(s).add(t);
      camera.lookAt(t);
      if (controls) { controls.target.copy(t); controls.update(); }
      render();
      if (k < 1) tween = requestAnimationFrame(step);
    };
    tween = requestAnimationFrame(step);
  }

  function update(spec) {
    lastSpec = spec;
    if (model) { scene.remove(model); disposeTree(model); }
    model = buildBuilding(spec, selected, frameOnly);
    scene.add(model);
    const key = [spec.w, spec.l, spec.h, spec.roof, spec.ori].join('|');
    if (key !== lastKey) {
      // Refit when the size changes; keep the customer's orbit otherwise.
      resize();
      frameCamera(spec);
      lastKey = key;
    }
    render();
  }

  function snapshot(type = 'image/jpeg', quality = 0.85) {
    render();
    return renderer.domElement.toDataURL(type, quality);
  }

  // View buttons: 'front' | 'right' | 'back' | 'left' | 'fit' (the default 3/4 view).
  function setView(view) {
    if (lastSpec) frameCamera(lastSpec, view === 'fit' ? null : view, true);
  }

  // Frame view hides panels, roof and trim to show the steel skeleton. Doors can't be dragged meanwhile.
  function setFrameOnly(on) {
    frameOnly = !!on;
    if (lastSpec) update(lastSpec);
  }

  return { update, snapshot, resize, setView, setFrameOnly };
}
