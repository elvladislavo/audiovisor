#!/usr/bin/env node
// export_rig.mjs — read the characters and props out of a three.js motion scene, for physics/rig.py.
//
//   node physics/export_rig.mjs motion/<scene>/scene.js --at 3.0 [--fps 30] [--bodies 5,6] [--out physics/rigs/<scene>.json]
//
// The scene is loaded headless and its update(t) is sampled over the whole duration. Nothing is hand-written per
// character:
//   • joint  = any Object3D whose local position/rotation changes over time (= what the animator moves)
//   • body   = a joint that carries visible meshes (meshes belong to their nearest moving ancestor)
//   • shapes = each body's meshes as boxes or ellipsoids (round meshes) in the body's frame (largest few kept)
//   • tracks = every body's world pose at every frame: x y z qx qy qz qw visible scale (rig.py derives joints from them)
//   • static = non-moving meshes near the bodies at --at (floors, benches, ramps, trees…) as oriented boxes
// Bodies are addressed by their child-index path from the scene root, which is stable because scenes are deterministic.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const SKILL = path.join(ROOT, '.claude/skills/text-to-3d-motion');
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : d; };
const sceneFile = path.resolve(args[0]);
const sceneName = path.basename(path.dirname(sceneFile));
const AT = +opt('at', 0), FPS = +opt('fps', 30);
const FORCE = (opt('bodies', '') || '').split(',').filter(Boolean);   // scene paths to treat as bodies even if they never move
const out = path.resolve(opt('out', path.join(HERE, 'rigs', sceneName + '.json')));

const req = [path.dirname(sceneFile), process.cwd(), HERE].map(d => createRequire(path.join(d, 'x.js')));
const resolve = id => { for (const r of req) { try { return r.resolve(id); } catch {} } throw new Error(`npm i ${id}`); };
const threeDir = path.resolve(path.dirname(resolve('three')), '..');
const pw = await import(resolve('playwright'));
const chromium = pw.chromium ?? pw.default.chromium;

const PAGE = `<!doctype html><html><head><meta charset="utf-8">
<script type="importmap">{ "imports": { "three": "/three/build/three.module.js", "three/addons/": "/three/examples/jsm/" } }</script>
</head><body><script type="module">
import * as THREE from 'three';
try {
  const mod = await import('/scene.js');
  const meta = { duration: 5, fps: 30, ...(mod.meta || {}) };
  const renderer = new THREE.WebGLRenderer({ preserveDrawingBuffer: true }); renderer.setSize(270, 480);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(35, 270 / 480, 0.1, 1000);
  const api = await mod.setup({ THREE, renderer, scene, camera, width: 270, height: 480, meta, asset: p => '/assets/' + p });
  Object.assign(window, { THREE, __scene: scene, __api: api, __meta: meta, __ready: true });
} catch (e) { window.__error = (e && e.stack) || String(e); }
</script></body></html>`;

const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.ttf': 'font/ttf', '.glb': 'model/gltf-binary' };
const routes = [['/three/', threeDir], ['/lib/', path.join(SKILL, 'lib')], ['/assets/', path.dirname(sceneFile)]];
const server = http.createServer((q, r) => {
  const url = decodeURIComponent(q.url.split('?')[0]);
  if (url === '/') { r.writeHead(200, { 'content-type': 'text/html' }); return r.end(PAGE); }
  let file = url === '/scene.js' ? sceneFile : null;
  for (const [pre, dir] of routes) if (url.startsWith(pre)) file = path.join(dir, url.slice(pre.length));
  if (!file || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' }); fs.createReadStream(file).pipe(r);
});
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const browser = await chromium.launch({ args: ['--no-proxy-server', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/`);
await page.waitForFunction(() => window.__ready || window.__error, null, { timeout: 120000 });
const err = await page.evaluate(() => window.__error);
if (err) { console.error(err); process.exit(1); }

const data = await page.evaluate(({ AT, FPS, FORCE }) => {
  const { THREE, __scene: scene, __api: api, __meta: meta } = window;
  const T = meta.duration, N = Math.round(T * FPS) + 1, times = Array.from({ length: N }, (_, i) => Math.min(T, i / FPS));
  const nodes = [], pathOf = new Map();
  const walk = (o, p) => { pathOf.set(o, p); nodes.push(o); o.children.forEach((c, i) => walk(c, p ? p + '/' + i : String(i))); };
  const reindex = () => { nodes.length = 0; pathOf.clear(); scene.children.forEach((c, i) => walk(c, String(i))); };
  const drawable = m => (m.isMesh || m.isSkinnedMesh) && !m.isSprite && !m.isPoints && !m.isLine && m.material &&
    !(Array.isArray(m.material) ? m.material : [m.material]).every(x => x.side === THREE.BackSide || x.isShaderMaterial || x.opacity === 0 || !x.visible);
  const shown = o => { for (let x = o; x; x = x.parent) if (!x.visible) return false; return true; };

  // pass 1: which nodes move (local position, rotation or scale)? which meshes bend (vertex buffers rewritten)?
  api.update?.(0); scene.updateMatrixWorld(true); reindex();
  const first = new Map(), moved = new Set(), bends = new Set(), ver = new Map();
  for (const t of times.filter((_, i) => i % 2 === 0)) {
    api.update?.(t); reindex();
    for (const o of nodes) {
      const s = [o.position.x, o.position.y, o.position.z, o.quaternion.x, o.quaternion.y, o.quaternion.z, o.quaternion.w, o.scale.x, o.scale.y, o.scale.z];
      const k = pathOf.get(o), f = first.get(k), pv = o.geometry?.attributes?.position?.version;
      if (pv !== undefined) { if (!ver.has(k)) ver.set(k, pv); else if (ver.get(k) !== pv) bends.add(k); }
      if (!f) { first.set(k, s); continue; }
      if (Math.hypot(s[0] - f[0], s[1] - f[1], s[2] - f[2]) > 0.003 || Math.abs(s[3] * f[3] + s[4] * f[4] + s[5] * f[5] + s[6] * f[6]) < 0.99995 ||
          Math.max(Math.abs(s[7] - f[7]), Math.abs(s[8] - f[8]), Math.abs(s[9] - f[9])) > 0.004) moved.add(k);
    }
  }
  // joints the animator never touches still count: a plain Group holding meshes inside something that moves
  const movingUp = o => { for (let x = o; x && x !== scene; x = x.parent) if (moved.has(pathOf.get(x))) return true; return false; };
  for (const k of FORCE) moved.add(k);
  const joints = new Set(moved);
  for (const o of nodes) if (!o.isMesh && o.children.some(drawable) && movingUp(o)) joints.add(pathOf.get(o));
  // owner of a mesh = nearest joint above it (or itself)
  const owner = o => { for (let x = o; x && x !== scene; x = x.parent) if (joints.has(pathOf.get(x))) return x; return null; };
  const bodyKeys = new Set();
  for (const o of nodes) if (drawable(o)) { const w = owner(o); if (w) bodyKeys.add(pathOf.get(w)); }

  const V = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), inv = new THREE.Matrix4(), M = new THREE.Matrix4(), B = new THREE.Box3();
  const bodies = {}, tracks = {};
  const shapesOf = (o, key) => {
    o.getWorldPosition(V); o.getWorldQuaternion(Q);
    inv.compose(V, Q, new THREE.Vector3(1, 1, 1)).invert();
    const boxes = [];
    o.traverse(m => {
      if (!drawable(m) || !shown(m) || pathOf.get(owner(m)) !== key) return;
      const g = m.geometry; if (!g?.attributes?.position) return;
      M.multiplyMatrices(inv, m.matrixWorld); B.makeEmpty();
      const pa = g.attributes.position, p = new THREE.Vector3();
      for (let i = 0; i < pa.count; i++) B.expandByPoint(p.fromBufferAttribute(pa, i).applyMatrix4(M));
      const c = B.getCenter(new THREE.Vector3()), h = B.getSize(new THREE.Vector3()).multiplyScalar(0.5);
      // round or box? vertices of a sphere-like mesh sit on the ellipsoid inside the box (Σ((v−c)/h)² ≈ 1), a box's on its corners (3)
      let r2 = 0; for (let i = 0; i < pa.count; i++) { p.fromBufferAttribute(pa, i).applyMatrix4(M);
        r2 += ((p.x - c.x) / (h.x || 1)) ** 2 + ((p.y - c.y) / (h.y || 1)) ** 2 + ((p.z - c.z) / (h.z || 1)) ** 2; }
      const kind = pa.count >= 12 && r2 / pa.count < 1.25 ? 'ellipsoid' : 'box';
      const mat = Array.isArray(m.material) ? m.material[0] : m.material;
      boxes.push({ kind, center: [c.x, c.y, c.z], half: [h.x, h.y, h.z], color: mat.color ? '#' + mat.color.getHexString() : null, vol: 8 * h.x * h.y * h.z, tris: (g.index ? g.index.count : pa.count) / 3 });
    });
    return boxes;
  };

  // pass 2: world pose of every body at every frame; shapes from the first frame the body is visible
  for (let i = 0; i < N; i++) {
    api.update?.(times[i]); scene.updateMatrixWorld(true); reindex();
    for (const o of nodes) {
      const k = pathOf.get(o); if (!bodyKeys.has(k)) continue;
      o.getWorldPosition(V); o.getWorldQuaternion(Q); o.getWorldScale(S);
      (tracks[k] ||= []).push([V.x, V.y, V.z, Q.x, Q.y, Q.z, Q.w].map(v => +v.toFixed(5)).concat(shown(o) ? 1 : 0, +Math.max(Math.abs(S.x), Math.abs(S.y), Math.abs(S.z)).toFixed(4)));
      const sc = Math.max(Math.abs(S.x), Math.abs(S.y), Math.abs(S.z));          // measure at full size (pop-ins start at 0)
      if (shown(o) && (!bodies[k] || sc > bodies[k].scaleMax * 1.01)) {
        const shapes = shapesOf(o, k);
        if (shapes.length) bodies[k] = { path: k, name: o.name || '', type: o.type, scale: [S.x, S.y, S.z], scaleMax: sc, shapes, measuredAt: times[i] };
      }
    }
  }
  // parents + the scene state at AT
  api.update?.(AT); scene.updateMatrixWorld(true); reindex();
  const byPath = new Map(nodes.map(o => [pathOf.get(o), o]));
  for (const k in bodies) {
    let p = byPath.get(k)?.parent; while (p && p !== scene && !bodies[pathOf.get(p)]) p = p.parent;
    bodies[k].parent = p && p !== scene ? pathOf.get(p) : null;
  }
  const deformables = [];                          // bending meshes (scarves, cloth): world vertices + triangles at AT
  for (const k of bends) {
    const o = byPath.get(k); if (!o || !shown(o)) continue;
    const g = o.geometry, pa = g.attributes.position, p = new THREE.Vector3(), verts = [];
    for (let i = 0; i < pa.count; i++) { p.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld); verts.push(+p.x.toFixed(4), +p.y.toFixed(4), +p.z.toFixed(4)); }
    deformables.push({ path: k, verts, index: g.index ? Array.from(g.index.array) : null, params: g.parameters || null,
                       color: o.material.color ? '#' + o.material.color.getHexString() : null });
  }
  const near = [];
  for (const k in bodies) { const o = byPath.get(k); if (o && shown(o)) near.push(o.getWorldPosition(new THREE.Vector3())); }
  const statics = [];
  for (const o of nodes) {
    if (!drawable(o) || !shown(o) || owner(o) || bends.has(pathOf.get(o))) continue;
    const g = o.geometry; if (!g?.attributes?.position) continue;
    g.computeBoundingBox(); const bb = g.boundingBox.clone();
    o.getWorldPosition(V); o.getWorldQuaternion(Q); o.getWorldScale(S);
    const c = bb.getCenter(new THREE.Vector3()).multiply(S).applyQuaternion(Q).add(V);
    const h = bb.getSize(new THREE.Vector3()).multiply(S).multiplyScalar(0.5).toArray().map(Math.abs);
    if (Math.max(...h) > 40 || !near.some(p => Math.hypot(p.x - c.x, p.z - c.z) < 4 + Math.max(h[0], h[2]))) continue;
    statics.push({ path: pathOf.get(o), center: c.toArray(), quat: Q.toArray(), half: h.map(v => Math.max(v, 0.01)),
                   color: o.material.color ? '#' + o.material.color.getHexString() : null, shadowOnly: !!o.material.isShadowMaterial });
  }
  return { duration: T, fps: FPS, times, at: AT, bodies, tracks, statics, deformables };
}, { AT, FPS, FORCE });

data.scene = sceneName; data.source = path.relative(ROOT, sceneFile);
for (const k in data.bodies) {                       // keep the boxes that matter: biggest first, drop crumbs
  const b = data.bodies[k]; b.shapes.sort((a, c) => c.vol - a.vol);
  const big = b.shapes[0].vol; b.allShapes = b.shapes.length;
  for (const s of b.shapes) { s.half = s.half.map(h => Math.max(h, 0.005)); s.vol = 8 * s.half[0] * s.half[1] * s.half[2]; }   // planes get a thickness
  b.shapes = b.shapes.filter((s, i) => i < 6 && (i === 0 || s.vol > 0.04 * big));
}
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(data));
const nb = Object.keys(data.bodies).length;
console.log(`${sceneName}: ${nb} bodies, ${data.statics.length} static colliders, ${data.deformables.length} bending meshes, ${data.times.length} frames → ${path.relative(process.cwd(), out)}`);
if (errs.length) console.log('page errors:', errs.slice(0, 3).join(' | '));
await browser.close(); server.close();
