// BRIEF — "Dream pop": the thinking-kitten video, then the dream bursts.
//   0–8     the kitten-dream video exactly as it was (kitten.js → ../kitten-dream-lowpoly/scene.js)
//   8–9.9   the camera pulls back: the whole picture is inside a bigger thought bubble, floating over a forest
//   9.9     the bubble wobbles, swells … 10.3 POP: it bursts into shards with the small bubbles and the cloud
//   10.3–   Tabby and the dream kitten fall, physically simulated in Newton (newton-replay.js plays it back):
//           articulated kittens (body, head, tail, paw joints with weak muscle tone), tossed by the pop, tumbling,
//           landing on the forest floor with a cartoon bounce
//   ~10.9   a cloud of dust where they land … from the dust: MC face (the MC with the selfie face) and Fur-hat girl
//   11.4–12.4  both dazed, pixel stars circle their heads, they shake it off
//   12.4–13.2  they see each other: heads turn, a beat, bodies turn, a big heart pops between them, she squeals
//   13.3–14.1  she crouches, runs at him and jumps into his arms; he opens his arms and catches her (knee dip)
//   14.1–21    he dances with her in his arms: side steps on the beat, a full spin, she kicks her feet and waves,
//              head on his shoulder, a dip at the end, hearts
// Forest: low-poly pines and leafy trees, ferns, rocks, mushrooms, a log, flowers, distant hills, sky, sun rays.
// Same recipe as the kitten video: 270×480 render, vertex snapping, ordered dither, nearest-neighbour upscale.
import { ease, range, wiggle } from '/lib/motion.js';
import * as dream from '/assets/kitten.js';
import { PSX, psx, tex64, px, speckle } from '/assets/lowpoly-mc.js';
import { buildMCFace } from '/assets/mc-face.js';
import { buildGirlFurHat } from '/assets/girl-furhat.js';

const PI = Math.PI, E = ease, lerp = (a, b, k) => a + (b - a) * k, clamp01 = k => Math.min(1, Math.max(0, k));
export const meta = { duration: 21, fps: 30, background: '#ffffff' };
const GY = -3.2;                                   // forest floor (the dream's floor is y = 0)
const T_POP = 10.3, T_LAND = 10.95, T_SWAP = 11.25; // pop · first impact (dust) · kittens → people inside the dust
const LAND = { tabby: [-0.45, 0.25, 10.95], cream: [0.55, 0.12, 11.04] };   // where they come down (from the simulation)
const MC_AT = [-0.55, 0.2], GIRL_AT = [0.62, 0.25];

export async function setup(ctx) {
  const { THREE, scene, camera, asset } = ctx;
  const api = await dream.setup(ctx);
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();
  const dreamKids = [...scene.children];
  const meshCount = o => { let n = 0; o.traverse(c => { if (c.isMesh) n++; }); return n; };
  const kittens = dreamKids.filter(o => o.isGroup && meshCount(o) > 6);
  const bubbles = dreamKids.filter(o => (o.isGroup && meshCount(o) <= 6) || o.isSprite);   // small bubbles, the cloud, hearts, sparkles
  const dreamFloor = dreamKids.find(o => o.isMesh && o.material.type === 'ShadowMaterial');
  const hemi = dreamKids.find(o => o.isHemisphereLight), dsun = dreamKids.find(o => o.isDirectionalLight);
  const font = new FontFace('Tag', `url(${asset('ArchivoBlack.ttf')})`); await font.load(); document.fonts.add(font);

  const loader = new THREE.TextureLoader();
  const loadTex = async p => { const t = await loader.loadAsync(asset(p)); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; return t; };
  const lam = (t, r) => { if (r) { t = t.clone(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...r); t.needsUpdate = true; } return psx(new THREE.MeshLambertMaterial({ map: t, flatShading: true })); };
  const flat = c => psx(new THREE.MeshLambertMaterial({ color: c, flatShading: true }));
  const add = (geo, mat, p, rot, parent = scene, scl) => { const m = new THREE.Mesh(geo, mat); m.position.set(...p); if (rot) m.rotation.set(...rot); if (scl) m.scale.set(...scl);
    m.castShadow = m.receiveShadow = true; parent.add(m); return m; };
  let sd = 3; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  const jitter = (g, a) => { const pa = g.attributes.position, mem = new Map();
    for (let i = 0; i < pa.count; i++) { const k = `${pa.getX(i).toFixed(3)},${pa.getY(i).toFixed(3)},${pa.getZ(i).toFixed(3)}`;
      if (!mem.has(k)) mem.set(k, [(rnd() - 0.5) * a, (rnd() - 0.5) * a, (rnd() - 0.5) * a]); const d = mem.get(k); pa.setXYZ(i, pa.getX(i) + d[0], pa.getY(i) + d[1], pa.getZ(i) + d[2]); }
    g.computeVertexNormals(); return g; };

  /* ── sky (the bubble's white fill hides it until the pull-back) ── */
  { const c = document.createElement('canvas'); c.width = 4; c.height = 64; const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 64);
    gr.addColorStop(0, '#5f9fd8'); gr.addColorStop(0.6, '#a9d3ee'); gr.addColorStop(1, '#e9f1d9'); g.fillStyle = gr; g.fillRect(0, 0, 4, 64);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; scene.background = t; }

  /* ── the big thought bubble around the whole dream ── */
  const BUB = { c: V3(0.15, 1.25, -0.6), rx: 1.95, ry: 2.55 };
  const ink = psx(new THREE.MeshBasicMaterial({ color: 0x111111 })), paper = psx(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const cloudShape = (rx, ry, n = 15, bump = 0.075) => { const s = new THREE.Shape();
    for (let i = 0; i <= 120; i++) { const a = i / 120 * PI * 2, r = 1 + bump * Math.abs(Math.sin(a * n / 2)); const x = Math.cos(a) * rx * r, y = Math.sin(a) * ry * r; i ? s.lineTo(x, y) : s.moveTo(x, y); }
    return new THREE.ShapeGeometry(s); };
  const big = new THREE.Group(); big.position.copy(BUB.c); scene.add(big);
  const bigInk = new THREE.Mesh(cloudShape(BUB.rx + 0.07, BUB.ry + 0.07), ink); bigInk.position.z = -0.01; big.add(bigInk);
  big.add(new THREE.Mesh(cloudShape(BUB.rx, BUB.ry), paper));
  const trail = [[-1.45, -1.75, 0.3], [-1.95, -2.45, 0.19], [-2.2, -2.95, 0.11]].map(([x, y, r]) => { const g = new THREE.Group(); g.position.set(x, BUB.c.y + y, BUB.c.z); scene.add(g);
    const o = new THREE.Mesh(new THREE.CircleGeometry(r + 0.05, 14), ink); o.position.z = -0.005; g.add(o); g.add(new THREE.Mesh(new THREE.CircleGeometry(r, 14), paper)); return g; });
  // shards for the pop
  const shards = Array.from({ length: 70 }, (_, i) => { const a = i / 70 * PI * 2 + rnd() * 0.1, r = 1 + 0.075 * Math.abs(Math.sin(a * 7.5));
    const g = new THREE.BufferGeometry().setFromPoints([V3(0, 0, 0), V3(0.16 + rnd() * 0.1, 0.03, 0), V3(0.05, 0.13 + rnd() * 0.08, 0)]);
    const m = new THREE.Mesh(g, psx(new THREE.MeshBasicMaterial({ color: i % 3 ? 0xffffff : 0x111111, side: THREE.DoubleSide }))); m.visible = false; scene.add(m);
    return { m, p0: V3(BUB.c.x + Math.cos(a) * BUB.rx * r * (0.75 + rnd() * 0.3), BUB.c.y + Math.sin(a) * BUB.ry * r * (0.75 + rnd() * 0.3), BUB.c.z + 0.3 + rnd() * 0.4),
      v: V3(Math.cos(a) * (2 + rnd() * 2.5), Math.sin(a) * (2 + rnd() * 2.5) + 1.5, (rnd() - 0.3) * 2), spin: V3(rnd() * 9, rnd() * 9, rnd() * 9) }; });
  const word = (txt, fill, w, h) => { const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
    g.font = '86px Tag'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 14; g.strokeStyle = '#111'; g.strokeText(txt, 128, 68); g.fillStyle = fill; g.fillText(txt, 128, 68);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false })); s.scale.set(w, h, 1); s.renderOrder = 9; s.visible = false; scene.add(s); return s; };
  const POP = word('POP!', '#ffd84a', 2.4, 1.2);

  /* ── the forest ── */
  const GRASS = tex64(g => { speckle(g, '#5f8f3a', ['#6fa044', '#527d31', '#7aab4c', '#4a7229'], 520); });
  const DIRT = tex64(g => { speckle(g, '#8a6a45', ['#9a7a52', '#7a5c3a', '#6e5234', '#a5895f'], 380); });
  const BARK = tex64(g => { speckle(g, '#5d4128', ['#4c3420', '#6e4f33'], 160); for (let x = 2; x < 64; x += 7) px(g, '#3e2a19', x, 0, 1, 64); });
  const PINE = tex64(g => { speckle(g, '#3f7a3e', ['#4d8a48', '#336a35', '#5a9852'], 400); });
  const LEAF = tex64(g => { speckle(g, '#4d8a3a', ['#5d9c45', '#3f7530', '#6fae52', '#82bd5c'], 420); });
  const ROCK = tex64(g => { speckle(g, '#8a8c88', ['#9a9c97', '#787a77', '#a8aaa4', '#6f7a63'], 300); });
  const MOSS = tex64(g => { speckle(g, '#6b8a3e', ['#7d9b48', '#58732f'], 200); });
  add(new THREE.PlaneGeometry(80, 80), lam(GRASS, [60, 60]), [0, GY, -10], [-PI / 2, 0, 0]);
  { const m = add(new THREE.CircleGeometry(2.4, 11), lam(DIRT, [3, 3]), [0, GY + 0.005, 0.2], [-PI / 2, 0, 0]); m.scale.set(1.3, 1, 1); m.castShadow = false; }   // clearing
  const trees = [];
  const pine = (x, z, h) => { const g = new THREE.Group(); g.position.set(x, GY, z); scene.add(g);
    add(new THREE.CylinderGeometry(0.08 * h, 0.12 * h, h * 0.35, 5), lam(BARK), [0, h * 0.17, 0], null, g);
    for (let i = 0; i < 4; i++) { const r = (0.62 - i * 0.12) * h * 0.55, y = h * (0.3 + i * 0.19);
      add(jitter(new THREE.ConeGeometry(r, h * 0.36, 7, 1), 0.06 * h), lam(PINE), [0, y + h * 0.15, 0], [0, rnd() * PI, 0], g); }
    trees.push(g); return g; };
  const leafy = (x, z, h) => { const g = new THREE.Group(); g.position.set(x, GY, z); scene.add(g);
    add(new THREE.CylinderGeometry(0.07 * h, 0.11 * h, h * 0.55, 5), lam(BARK), [0, h * 0.27, 0], [0, 0, (rnd() - 0.5) * 0.15], g);
    for (let i = 0; i < 4; i++) add(jitter(new THREE.IcosahedronGeometry(h * (0.2 + rnd() * 0.08), 0), 0.08 * h), lam(LEAF),
      [(rnd() - 0.5) * h * 0.4, h * (0.62 + rnd() * 0.25), (rnd() - 0.5) * h * 0.3], [rnd() * 3, rnd() * 3, 0], g);
    trees.push(g); return g; };
  // a ring of trees around the clearing, kept out of the lens's way (nothing between the camera and the bubble)
  const spots = [[-3.2, -1.8, 4.6, 0], [3.4, -2.2, 5.2, 1], [-1.6, -4.2, 5.8, 1], [1.5, -4.6, 6.4, 0], [-4.6, -4.8, 6.2, 0], [4.8, -5.4, 5.6, 0],
    [0.1, -7.2, 7.0, 0], [-3.0, -8.5, 6.5, 1], [3.2, -8.8, 7.2, 0], [-6.4, -2.0, 5.0, 1], [6.6, -1.6, 4.8, 1], [-5.6, 1.6, 4.2, 0],
    [5.8, 1.4, 4.4, 0], [-7.8, -7.0, 6.8, 0], [7.6, -6.8, 6.0, 1], [-2.0, -11, 7.5, 0], [2.6, -12, 7.8, 0], [-8.5, 3.4, 5.2, 1], [8.4, 3.6, 5.0, 0]];
  for (const [x, z, h, kind] of spots) (kind ? leafy : pine)(x, z, h * 0.8);
  // undergrowth: bushes, ferns, rocks, mushrooms, a log, flowers
  for (const [x, z, s] of [[-2.2, -1.2, 0.5], [2.4, -1.4, 0.55], [-1.2, -2.6, 0.45], [1.9, -3.0, 0.6], [-3.6, 0.4, 0.5], [3.7, 0.2, 0.55], [0.6, -3.4, 0.4]])
    add(jitter(new THREE.IcosahedronGeometry(s, 0), 0.15), lam(LEAF), [x, GY + s * 0.6, z], [rnd() * 3, rnd() * 3, 0], scene, [1.3, 0.8, 1.1]);
  for (const [x, z] of [[-1.8, 0.9], [1.9, 1.1], [-2.6, -0.4], [2.7, -0.6], [-0.9, -1.9], [1.1, -2.0], [-2.3, 1.9], [2.4, 2.0]]) {
    const g = new THREE.Group(); g.position.set(x, GY, z); scene.add(g);
    for (let i = 0; i < 5; i++) { const a = i / 5 * PI * 2 + rnd(); add(new THREE.ConeGeometry(0.07, 0.55, 3), flat(0x4f8f3a), [Math.cos(a) * 0.16, 0.18, Math.sin(a) * 0.16], [Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9], g); } }
  for (const [x, z, s] of [[-1.5, 1.4, 0.22], [1.6, -0.9, 0.3], [-2.9, -2.4, 0.4], [2.2, 1.6, 0.18], [0.3, -2.4, 0.25]]) {
    add(jitter(new THREE.DodecahedronGeometry(s, 0), 0.08), lam(ROCK), [x, GY + s * 0.5, z], [rnd() * 3, rnd() * 3, 0], scene, [1.2, 0.7, 1]);
    add(new THREE.BoxGeometry(s * 1.3, 0.03, s), lam(MOSS), [x, GY + s * 0.82, z], [0, rnd() * 3, 0]); }
  const SHROOM = tex64(g => { px(g, '#c8262a', 0, 0, 64, 64); for (let i = 0; i < 14; i++) px(g, '#f4efe4', Math.floor(rnd() * 60), Math.floor(rnd() * 60), 4, 3); });
  for (const [x, z, s] of [[-1.3, 1.2, 1], [-1.15, 1.35, 0.7], [1.75, -0.6, 0.9], [2.0, -0.4, 0.6], [-0.4, -1.6, 0.8]]) {
    add(new THREE.CylinderGeometry(0.025 * s, 0.03 * s, 0.12 * s, 5), flat(0xf1ead8), [x, GY + 0.06 * s, z]);
    add(new THREE.SphereGeometry(0.075 * s, 7, 3, 0, PI * 2, 0, PI / 2), lam(SHROOM), [x, GY + 0.11 * s, z]); }
  { const log = add(new THREE.CylinderGeometry(0.2, 0.22, 2.2, 7), lam(BARK), [-2.6, GY + 0.2, -0.8], [0, 0.5, PI / 2]);
    add(new THREE.CylinderGeometry(0.17, 0.17, 0.02, 7), flat(0xc89f6a), [-1.62, GY + 0.2, -0.27], [0, 0.5, PI / 2]); }
  const FL = [0xf4e04a, 0xf6f2ea, 0xe86aa0, 0x9a7ae0];
  for (let i = 0; i < 46; i++) { const a = rnd() * PI * 2, r = 1.9 + rnd() * 2.4, x = Math.cos(a) * r * 1.2, z = 0.2 + Math.sin(a) * r;
    if (z > 2.6) continue; const f = add(new THREE.OctahedronGeometry(0.035, 0), flat(FL[i % 4]), [x, GY + 0.06, z]); f.castShadow = false;
    add(new THREE.BoxGeometry(0.01, 0.06, 0.01), flat(0x4f8f3a), [x, GY + 0.03, z]).castShadow = false; }
  for (let i = 0; i < 60; i++) { const x = (rnd() - 0.5) * 9, z = -0.5 - rnd() * 6;                                     // grass tufts
    add(new THREE.ConeGeometry(0.05, 0.16, 3), flat(i % 2 ? 0x5d9a3a : 0x6fae48), [x, GY + 0.08, z], [0, rnd() * 3, 0]).castShadow = false; }
  // distant hills and tree lines, flat colour layers
  const HILL = [0x7fa86a, 0x5f8d58, 0x4a7a4c];
  HILL.forEach((c, i) => { const s = new THREE.Shape(); s.moveTo(-60, 0); for (let x = -60; x <= 60; x += 4) s.lineTo(x, 3 + Math.sin(x * 0.17 + i) * 2 + Math.sin(x * 0.07 + i * 2) * 3 - i * 1.5); s.lineTo(60, 0);
    const m = new THREE.Mesh(new THREE.ShapeGeometry(s), psx(new THREE.MeshBasicMaterial({ color: c }))); m.position.set(0, GY - 0.5, -40 + i * 8); scene.add(m); });
  for (let i = 0; i < 44; i++) { const x = (i - 22) * 1.6 + rnd(), h = 3 + rnd() * 3;
    const m = new THREE.Mesh(new THREE.ConeGeometry(0.9, h, 4), psx(new THREE.MeshBasicMaterial({ color: 0x3c6a44 }))); m.position.set(x, GY + h / 2, -20 - rnd() * 3); scene.add(m); }
  // sun rays
  const rays = [];
  for (const [x, w] of [[-1.5, 0.7], [0.6, 0.5], [2.1, 0.9]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 14), new THREE.MeshBasicMaterial({ color: 0xfff2b0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.position.set(x, GY + 5, -2.5); m.rotation.z = -0.35; scene.add(m); rays.push(m); }

  /* ── forest light (switched on as the camera pulls back) ── */
  const sun = new THREE.DirectionalLight(0xfff0d0, 0); sun.position.set(4, GY + 9, 6); sun.target.position.set(0, GY, 0); scene.add(sun.target);
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 30 }); sun.shadow.bias = -0.002; scene.add(sun);

  /* ── the two people ── */
  const mc = await buildMCFace({ THREE, load: k => loadTex(`tex/${k}.png`) });
  const girl = await buildGirlFurHat({ THREE, psx, load: k => loadTex(`girltex/${k}.png`) });
  scene.add(mc.root, girl.root); mc.root.visible = girl.root.visible = false;
  for (const F of [mc, girl]) F.J.head.traverse(o => { if (o.isMesh) o.receiveShadow = false; });
  girl.J.head.traverse(o => { if (o.isMesh && o.material.map && o.material.map.image && /face/.test(o.material.map.image.src || '')) {
    o.material.emissive = new THREE.Color(0x555555); o.material.emissiveMap = o.material.map; } });
  console.log(`[scene] MC face ${mc.triangles} tris · Fur-hat girl ${girl.triangles} tris`);

  /* ── dust clouds, dizzy stars, hearts ── */
  const DUST = [0xd8c8a6, 0xc4b08a, 0xe6dcc4];
  const dust = [];
  for (const [x, z, t0] of Object.values(LAND)) for (let i = 0; i < 13; i++) {
    const m = new THREE.Mesh(jitter(new THREE.IcosahedronGeometry(1, 0), 0.25), psx(new THREE.MeshLambertMaterial({ color: DUST[i % 3], flatShading: true, transparent: true })));
    m.visible = false; scene.add(m); const a = rnd() * PI * 2;
    dust.push({ m, x: x + Math.cos(a) * 0.15, z: z + Math.sin(a) * 0.15 + 0.15, dx: Math.cos(a) * (0.4 + rnd() * 0.7), dz: Math.sin(a) * 0.4 + 0.2, y: 0.2 + rnd() * 1.4, r: 0.3 + rnd() * 0.25, t0: t0 - 0.02 + rnd() * 0.1 }); }
  const pxSprite = (rows, col) => { const c = document.createElement('canvas'); c.width = rows[0].length; c.height = rows.length; const g = c.getContext('2d');
    rows.forEach((r, y) => [...r].forEach((ch, x) => { if (ch === '#') { g.fillStyle = col; g.fillRect(x, y, 1, 1); } else if (ch === 'o') { g.fillStyle = '#111'; g.fillRect(x, y, 1, 1); } }));
    const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false })); s.visible = false; s.renderOrder = 5; scene.add(s); return s; };
  const HEART = ['.oo.oo.', 'o##o##o', 'o#####o', 'o#####o', '.o###o.', '..o#o..', '...o...'];
  const STAR = ['...o...', '..o#o..', 'oo###oo', 'o#####o', '.o###o.', 'o##o##o', 'oo.o.oo'];
  const dizzy = [mc, girl].map(() => [0, 1, 2].map(() => pxSprite(STAR, '#ffd84a')));
  const bigHeart = pxSprite(HEART, '#ff4f86');
  const hearts = Array.from({ length: 9 }, () => ({ s: pxSprite(HEART, '#ff6f9a'), dx: (rnd() - 0.5) * 0.7, ph: rnd() }));

  /* ── posing helpers ── */
  const ik = (F, s, target, hint) => {
    const { sh, el } = F.arms[s], Lu = F.d.upper, Lf = F.d.hand, torso = F.J.torso;
    torso.updateWorldMatrix(true, false);
    const inv = torso.matrixWorld.clone().invert();
    const t = target.clone().applyMatrix4(inv).sub(sh.position), hn = hint.clone().applyMatrix4(inv).sub(sh.position);
    const dist = Math.min(t.length(), (Lu + Lf) * 0.999), th = PI - Math.acos(Math.max(-1, Math.min(1, (Lu * Lu + Lf * Lf - dist * dist) / (2 * Lu * Lf))));
    const u = V3(0, -Lu, 0), h0 = u.clone().add(V3(0, -Lf * Math.cos(th), Lf * Math.sin(th)));
    const q1 = Q().setFromUnitVectors(h0.clone().normalize(), t.clone().normalize());
    const ax = t.clone().normalize(), e = u.clone().applyQuaternion(q1), pe = e.clone().sub(ax.clone().multiplyScalar(e.dot(ax))), ph = hn.clone().sub(ax.clone().multiplyScalar(hn.dot(ax)));
    let ang = pe.angleTo(ph); if (pe.clone().cross(ph).dot(ax) < 0) ang = -ang;
    sh.quaternion.copy(Q().setFromAxisAngle(ax, ang).multiply(q1)); el.quaternion.setFromAxisAngle(V3(1, 0, 0), -th);
    F.root.updateMatrixWorld(true);
  };
  const JOINTS = ['hips', 'torso', 'head', 'shoulderL', 'shoulderR', 'elbowL', 'elbowR', 'hipL', 'hipR', 'kneeL', 'kneeR'];
  const pose = (F, P) => { for (const j of JOINTS) F.J[j].rotation.set(...[].concat(P[j] ?? [0, 0, 0], [0, 0, 0]).slice(0, 3)); };
  const mixP = (A, B, k) => { const o = {}; for (const j of JOINTS) { const a = [].concat(A[j] ?? [0, 0, 0], [0, 0, 0]), b = [].concat(B[j] ?? [0, 0, 0], [0, 0, 0]);
    o[j] = [0, 1, 2].map(i => lerp(a[i], b[i], k)); } o.drop = lerp(A.drop || 0, B.drop || 0, k); return o; };
  const keyed = (keys, t) => { let i = 0; while (i < keys.length - 2 && t >= keys[i + 1][0]) i++; const [t0, A] = keys[i], [t1, B] = keys[i + 1]; return mixP(A, B, E.inOutCubic(clamp01((t - t0) / (t1 - t0)))); };
  const hipH = { mc: 0.92, girl: 0.86 };
  const apply = (F, P, h) => { pose(F, P); F.J.hips.position.y = h + (P.drop || 0); };

  // poses (Euler XYZ; facing local +z; hip x < 0 swings the leg forward, knee x > 0 bends it, shoulder x < 0 raises the arm forward)
  const ST = { shoulderL: [0.05, 0, 0.1], shoulderR: [0.05, 0, -0.1], elbowL: -0.15, elbowR: -0.15 };
  const DAZE = { ...ST, hips: [0.06, 0, 0], torso: [0.08, 0, 0], kneeL: 0.12, kneeR: 0.12, hipL: [-0.06, 0, 0.05], hipR: [-0.06, 0, -0.05], drop: -0.02 };
  const OPEN = { ...ST, torso: [-0.05, 0, 0], shoulderL: [-1.0, 0, 0.55], shoulderR: [-1.0, 0, -0.55], elbowL: -0.35, elbowR: -0.35, kneeL: 0.08, kneeR: 0.08 };
  const CROUCH = { hips: [0.35, 0, 0], torso: [0.25, 0, 0], head: [-0.4, 0, 0], hipL: [-1.0, 0, 0.05], hipR: [-1.0, 0, -0.05], kneeL: 1.35, kneeR: 1.35,
    shoulderL: [0.7, 0, 0.2], shoulderR: [0.7, 0, -0.2], elbowL: -0.3, elbowR: -0.3, drop: -0.27 };
  const LEAP = { hips: [-0.15, 0, 0], torso: [-0.2, 0, 0], head: [0.1, 0, 0], hipL: [-0.9, 0, 0.1], hipR: [0.2, 0, -0.1], kneeL: 1.3, kneeR: 0.6,
    shoulderL: [-2.6, 0, 0.3], shoulderR: [-2.6, 0, -0.3], elbowL: -0.2, elbowR: -0.2 };
  const SIT = { hips: [0, 0, 0], torso: [-0.05, 0, 0], head: [0, 0, 0], hipL: [-1.35, 0, 0.04], hipR: [-1.35, 0, -0.04], kneeL: 1.45, kneeR: 1.45 };

  // the carry: her frame in his torso's frame — spine up to his left shoulder, front up and to his right, her left side to the camera
  const carryM = (() => { const u = V3(0.38, 0.92, 0.0).normalize(), f = V3(-0.62, 0.15, 0.78); f.sub(u.clone().multiplyScalar(f.dot(u))).normalize();
    const l = u.clone().cross(f); const m = new THREE.Matrix4().makeBasis(l, u, f);
    const hipsAt = V3(0.02, 0.2, 0.3); m.setPosition(hipsAt.clone().sub(u.clone().multiplyScalar(hipH.girl))); return m; })();

  const at = (F, x, z, ry) => { F.root.position.set(x, GY, z); F.root.rotation.set(0, ry, 0); F.root.quaternion.setFromEuler(F.root.rotation); };
  const camPos = V3(), camLook = V3();
  const shots = [   // [time, position, look-at]
    [8.0, null, null],
    [9.9, V3(0, 0.5, 11.6), V3(0, 0.2, 0)],
    [10.3, V3(0, 0.45, 10.6), V3(0, 0.25, 0)],
    [11.0, V3(0, GY + 1.5, 6.4), V3(0, GY + 0.9, 0)],
    [12.4, V3(0, GY + 1.25, 4.7), V3(0.03, GY + 1.0, 0.25)],
    [13.4, V3(0.1, GY + 1.2, 4.4), V3(0.05, GY + 1.0, 0.25)],
    [14.6, V3(-0.3, GY + 1.3, 3.9), V3(-0.4, GY + 1.1, 0.2)]];

  return {
    update(t) {
      api.update(t);

      /* camera: the dream's own camera until 8 s, then the pull-back and the forest shots */
      if (t > 8.0) {
        const P0 = camera.position.clone(), L0 = V3(0, P0.y, 0);
        let i = 1; while (i < shots.length - 1 && t >= shots[i][0]) i++;
        const [ta, pa, la] = shots[i - 1], [tb, pb, lb] = shots[i];
        const k = E.inOutCubic(clamp01((t - ta) / (tb - ta)));
        camPos.copy(pa || P0).lerp(pb, k); camLook.copy(la || L0).lerp(lb, k);
        if (t >= 14.6) {                                                 // the dance: a slow orbit around them
          const o = Math.sin((t - 14.6) * 0.45) * 0.55, c = V3(-0.4, GY + 1.3, 0.2), R = 2.6;
          camPos.set(c.x + Math.sin(o) * R, GY + 1.4 + Math.sin(t * 0.7) * 0.05, c.z + Math.cos(o) * R); camLook.copy(c);
          const kk = E.inOutCubic(range(t, 14.6, 15.4)); camPos.lerp(shots[shots.length - 1][1], 1 - kk); camLook.lerp(shots[shots.length - 1][2], 1 - kk);
        }
        if (t > T_POP && t < T_POP + 0.35) camPos.x += Math.sin(t * 90) * 0.06 * (1 - (t - T_POP) / 0.35);
        if (t > T_LAND && t < T_LAND + 0.3) camPos.y += Math.sin(t * 80) * 0.04 * (1 - (t - T_LAND) / 0.3);
        camera.position.copy(camPos); camera.lookAt(camLook); camera.updateMatrixWorld();
      }

      /* lights: the white dream light gives way to forest sun as we leave the bubble */
      const out = range(t, 8.2, 9.9);
      hemi.intensity = lerp(2.9, 2.4, out); hemi.color.set(0xffffff).lerp(new THREE.Color(0xdff0ff), out); hemi.groundColor.set(0xf2eee8).lerp(new THREE.Color(0x8a9a6a), out);
      dsun.intensity = lerp(1.25, 0.0, out); sun.intensity = lerp(0, 2.8, out);
      rays.forEach((r, i) => { r.material.opacity = out * (0.07 + 0.03 * Math.sin(t * 0.9 + i * 2)); });

      /* the big bubble: wobble, swell, pop */
      const popped = t >= T_POP;
      const wob = range(t, 9.9, T_POP), sw = 1 + 0.06 * E.inQuad(wob);
      big.visible = !popped; trail.forEach((g, i) => { g.visible = t < T_POP + i * 0.07; g.scale.setScalar(1 + Math.sin(t * 2 + i) * 0.04); });
      big.scale.set(sw * (1 + Math.sin(t * 22) * 0.025 * wob + Math.sin(t * 1.3) * 0.008), sw * (1 + Math.cos(t * 22) * 0.025 * wob + Math.cos(t * 1.2) * 0.008), 1);
      for (const o of bubbles) o.visible = !popped; dreamFloor.visible = !popped;   // set every frame (the replay samples the pop during setup)
      shards.forEach(s => { const d = t - T_POP; s.m.visible = d > 0 && d < 1.1; if (!s.m.visible) return;
        s.m.position.copy(s.p0).addScaledVector(s.v, d).add(V3(0, -4.9 * d * d, 0)); s.m.rotation.set(s.spin.x * d, s.spin.y * d, s.spin.z * d); s.m.scale.setScalar(1 - d / 1.1); });
      { const d = t - T_POP; POP.visible = d > 0 && d < 0.75; POP.position.set(0, 1.4, 1.0); POP.scale.set(2.4, 1.2, 1).multiplyScalar(Math.max(0.01, E.outBack(clamp01(d / 0.18), 3)) * (1 + d * 0.3));
        POP.material.opacity = 1 - clamp01((d - 0.5) / 0.25); }

      /* kittens: Newton takes over at the pop (newton-replay.js); they vanish in the dust */
      for (const k of kittens) k.visible = t < T_SWAP && (k !== kittens[1] || t > 2.9);

      /* dust */
      for (const d of dust) { const k = (t - d.t0) / 1.25; d.m.visible = k > 0 && k < 1; if (!d.m.visible) continue;
        const g = E.outCubic(clamp01(k * 2.2));
        d.m.position.set(d.x + d.dx * g, GY + d.y * (0.3 + 0.7 * g) + k * 0.25, d.z + d.dz * g);
        d.m.scale.setScalar(d.r * (0.25 + 0.95 * g)); d.m.rotation.set(k * 2, k * 3, 0); d.m.material.opacity = 1 - E.inQuad(clamp01((k - 0.35) / 0.65)); d.m.material.depthWrite = d.m.material.opacity > 0.9; }

      /* the people */
      const on = t >= T_SWAP; mc.root.visible = girl.root.visible = on;
      if (!on) return;
      const grow = 0.45 + 0.55 * E.outBack(range(t, T_SWAP, T_SWAP + 0.45), 2.2);   // they pop up out of the dust
      // MC: dazed → sees her → opens his arms → catches → dances
      const daze = t < 12.4 ? 1 - range(t, 12.0, 12.4) : 0;
      const turnM = E.inOutCubic(range(t, 12.85, 13.25)), turnG = E.inOutCubic(range(t, 12.9, 13.25));
      let mcRy = 0.42 * turnM, mcX = MC_AT[0], mcZ = MC_AT[1];
      const mcKeys = [[11.15, DAZE], [12.3, DAZE], [12.6, ST], [13.2, ST], [13.6, OPEN], [14.05, OPEN], [14.25, { ...ST, kneeL: 0.5, kneeR: 0.5, hipL: [-0.35, 0, 0.05], hipR: [-0.35, 0, -0.05], drop: -0.09, torso: [0.1, 0, 0] }],
        [14.55, { ...ST, kneeL: 0.08, kneeR: 0.08, torso: [-0.12, 0, 0] }], [30, { ...ST, torso: [-0.12, 0, 0] }]];
      const Pm = keyed(mcKeys, t);
      // dance (t > 14.6): steps on a 0.5-s beat, sway, a spin at 16.4–17.6, a dip at 19.0–19.8
      let dip = 0;
      if (t > 14.55) {
        const b = (t - 14.55) / 0.5, ph = b * PI, s = Math.sin(ph), amp = clamp01((t - 14.55) / 0.4);
        const side = Math.sin(ph / 2);                                   // a step left, a step right
        mcX += side * 0.16 * amp; Pm.drop -= Math.abs(s) * 0.035 * amp;
        Pm.torso[2] += -side * 0.07 * amp; Pm.hips[2] += side * 0.05 * amp; Pm.head[2] = side * 0.08 * amp;
        const lift = Math.max(0, s), lift2 = Math.max(0, -s);
        Pm.hipL[0] -= 0.35 * lift * amp; Pm.kneeL[0] += 0.6 * lift * amp; Pm.hipR[0] -= 0.35 * lift2 * amp; Pm.kneeR[0] += 0.6 * lift2 * amp;
        const spin = E.inOutCubic(range(t, 16.4, 17.6)) + E.inOutCubic(range(t, 20.0, 20.9)) * 0;
        mcRy = lerp(0.42, 0.12, clamp01((t - 14.6) / 1.2)) + spin * PI * 2 + Math.sin(ph / 2) * 0.18 * amp;
        dip = E.inOutCubic(range(t, 19.0, 19.5)) * (1 - E.inOutCubic(range(t, 20.0, 20.6)));
        Pm.torso[0] += 0.4 * dip; Pm.hipL[0] -= 0.25 * dip; Pm.kneeL[0] += 0.45 * dip; Pm.drop -= 0.08 * dip; Pm.hipR[0] += 0.3 * dip;
        Pm.head[0] += 0.25 * dip;
      }
      if (daze > 0) { Pm.head = [0.12 + Math.sin(t * 7) * 0.1 * daze, Math.sin(t * 5.3) * 0.3 * daze, Math.cos(t * 7) * 0.12 * daze]; Pm.torso[2] += Math.sin(t * 3.5) * 0.06 * daze; }
      if (t > 12.3 && t < 12.6) Pm.head[1] = Math.sin((t - 12.3) * 40) * 0.25 * (1 - (t - 12.3) / 0.3);          // shakes it off
      if (t >= 12.6 && t < 14.6) Pm.head[1] = 0.55 * E.inOutCubic(range(t, 12.6, 12.85)) - 0.3 * turnM;          // looks at her (then the body follows)
      at(mc, mcX, mcZ, mcRy); apply(mc, Pm, hipH.mc); mc.root.scale.setScalar(grow);

      // her: dazed → sees him → hands to her cheeks → crouch → run-up and leap → in his arms
      const gKeys = [[11.15, DAZE], [12.3, DAZE], [12.6, ST], [13.05, ST], [13.35, CROUCH], [13.5, CROUCH], [13.75, LEAP], [14.05, SIT], [30, SIT]];
      const Pg = keyed(gKeys, t);
      if (daze > 0) { Pg.head = [0.1 + Math.cos(t * 6.5) * 0.12 * daze, Math.sin(t * 4.8 + 1) * 0.3 * daze, Math.sin(t * 6.5) * 0.12 * daze]; Pg.torso[2] += Math.cos(t * 3.2) * 0.07 * daze; }
      if (t > 12.35 && t < 12.65) Pg.head[1] = Math.sin((t - 12.35) * 40) * 0.25 * (1 - (t - 12.35) / 0.3);
      if (t >= 12.65 && t < 13.35) Pg.head[1] = -0.6 * E.inOutCubic(range(t, 12.65, 12.9)) + 0.3 * turnG;
      if (t >= 13.0 && t < 13.35) { const b = Math.sin((t - 13.0) * 30) * 0.04; Pg.drop = b - 0.02; }               // excited little bounce
      const gStand = { p: V3(GIRL_AT[0], GY, GIRL_AT[1]), q: Q().setFromEuler(new THREE.Euler(0, -0.65 * turnG, 0)) };
      const jump = range(t, 13.5, 14.05);
      mc.root.updateMatrixWorld(true);
      const W = mc.J.torso.matrixWorld.clone().multiply(carryM), cp = V3(), cq = Q(), cs = V3(); W.decompose(cp, cq, cs);
      // the leap: her hips fly on an arc from where she stands into his arms, her body turns about the hips
      const hipsAt = (p, q, drop) => p.clone().add(V3(0, (hipH.girl + drop) * grow, 0).applyQuaternion(q));
      if (t < 13.5) { girl.root.position.copy(gStand.p); girl.root.quaternion.copy(gStand.q); }
      else if (jump < 1) {
        const k = E.inOutQuad(jump), q = gStand.q.clone().slerp(cq, E.inOutCubic(clamp01((jump - 0.15) / 0.85)));
        const h = hipsAt(gStand.p, gStand.q, -0.27).lerp(hipsAt(cp, cq, 0), k); h.y += Math.sin(PI * jump) * 0.38;
        girl.root.quaternion.copy(q); girl.root.position.copy(h.sub(V3(0, (hipH.girl + Pg.drop) * grow, 0).applyQuaternion(q)));
      } else { girl.root.position.copy(cp); girl.root.quaternion.copy(cq); }
      // in his arms: she kicks her feet on the beat, waves, looks at him, head on his shoulder
      const held = t >= 14.05;
      if (held) {
        const b = (t - 14.05) / 0.25;
        Pg.kneeL[0] += Math.sin(b * PI) * 0.22; Pg.kneeR[0] += Math.sin(b * PI + 1.6) * 0.22;
        const look = E.inOutCubic(range(t, 14.2, 14.6)) * (1 - E.inOutCubic(range(t, 15.0, 15.4))) + E.inOutCubic(range(t, 17.8, 18.3));
        Pg.head = [lerp(-0.3, -0.2, look), lerp(0.5, -0.2, look), lerp(0.6, 0.45, look)];   // chin up, upright, face to the camera (3/4 when she looks at him)                                       // to the camera / to him
        Pg.torso = [-0.1 - 0.15 * dip, 0, 0];
      }
      apply(girl, Pg, hipH.girl); girl.root.scale.setScalar(grow);
      girl.J.head.position.y = 0.44 + (held ? 0.05 * E.inOutCubic(range(t, 14.05, 14.4)) : 0);   // neck up out of the fur collar while he holds her
      girl.flaps.forEach((f, i) => { f.rotation.z = (i ? -1 : 1) * (0.1 * Math.sin(t * 9 + i) * (held || jump > 0 ? 1 : 0.3)); f.rotation.x = 0.15 * Math.sin(t * 7 + i); });
      girl.root.updateMatrixWorld(true);

      // arms: his catch, her hands
      if (t >= 13.85) {
        const k = clamp01((t - 13.85) / 0.25);
        const back = girl.J.torso.localToWorld(V3(0.0, 0.2, -0.17)), knees = girl.J.kneeL.getWorldPosition(V3()).lerp(girl.J.kneeR.getWorldPosition(V3()), 0.5);
        const underKnees = knees.add(girl.J.hipL.localToWorld(V3(0, -0.38, -0.1)).sub(girl.J.hipL.localToWorld(V3(0, -0.38, 0))));
        const restL = mc.J.torso.localToWorld(V3(0.45, 0.25, 0.45)), restR = mc.J.torso.localToWorld(V3(-0.45, 0.25, 0.45));
        ik(mc, 'L', restL.lerp(back, k), mc.J.torso.localToWorld(V3(1.0, -0.6, -0.2)));
        ik(mc, 'R', restR.lerp(underKnees, k), mc.J.torso.localToWorld(V3(-1.0, -0.6, -0.2)));
      }
      if (t >= 12.95 && t < 13.4) {                                      // hands to her cheeks
        const k = E.inOutCubic(range(t, 12.95, 13.15));
        for (const [s, sx] of [['L', 1], ['R', -1]]) ik(girl, s, girl.J.head.localToWorld(V3(sx * 0.11, 0.07, 0.1)).lerp(girl.J.torso.localToWorld(V3(sx * 0.2, -0.15, 0.1)), 1 - k),
          girl.J.torso.localToWorld(V3(sx * 0.6, -0.5, -0.2)));
      }
      if (held) {
        const k = E.inOutCubic(range(t, 14.05, 14.4));
        // right arm (the side against him) around his neck
        const neck = mc.J.head.localToWorld(V3(-0.1, 0.02, -0.1));
        ik(girl, 'R', girl.J.torso.localToWorld(V3(-0.2, 0.25, 0.3)).lerp(neck, k), mc.J.head.localToWorld(V3(0.3, 0.5, 0.3)));
        // left arm: waves to the camera, then rests on his chest
        const wave = E.inOutCubic(range(t, 14.4, 14.7)) * (1 - E.inOutCubic(range(t, 16.0, 16.4)));
        const hand = girl.J.torso.localToWorld(V3(0.48 + Math.sin(t * 12) * 0.07 * wave, 0.72, 0.18));
        const chest = mc.J.torso.localToWorld(V3(0.05, 0.42, 0.16));
        ik(girl, 'L', chest.lerp(hand, wave), girl.J.torso.localToWorld(V3(0.6, -0.3, -0.3)));
      }

      /* dizzy stars, the big heart, hearts in the dance */
      [mc, girl].forEach((F, n) => { const top = F.J.head.localToWorld(V3(0, n ? 0.4 : 0.48, 0));
        dizzy[n].forEach((s, i) => { s.visible = t > 11.5 && t < 12.35; const a = t * 6 + i * PI * 2 / 3;
          s.position.copy(top).add(V3(Math.cos(a) * 0.22, Math.sin(a * 2) * 0.02, Math.sin(a) * 0.22)); s.scale.setScalar(0.12); }); });
      { const k = range(t, 13.0, 13.8); bigHeart.visible = k > 0 && k < 1;
        const mid = mc.J.head.getWorldPosition(V3()).lerp(girl.J.head.getWorldPosition(V3()), 0.5);
        bigHeart.position.copy(mid).add(V3(0, 0.35 + k * 0.4, 0.2)); bigHeart.scale.setScalar(0.36 * E.outBack(clamp01(k * 4), 3) * (1 + Math.sin(k * 40) * 0.08));
        bigHeart.material.opacity = 1 - clamp01((k - 0.75) / 0.25); }
      hearts.forEach((h, i) => { const p = ((t - 14.6) * 0.38 + h.ph) % 1, on = t > 14.6 + h.ph * 1.5;
        const c = mc.J.head.getWorldPosition(V3());
        h.s.visible = on; h.s.position.set(c.x + h.dx + Math.sin(t * 2 + i) * 0.08, c.y + 0.1 + p * 1.1, c.z + 0.2);
        h.s.scale.setScalar(0.1 + 0.02 * Math.sin(t * 6 + i)); h.s.material.opacity = Math.min(1, Math.sin(p * PI) * 2); });
    },
    render: api.render,
  };
}
