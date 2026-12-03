// BRIEF — 10 s. The guy from the pool photo (IMG_5537; face from the badge photo IMG_3396) lines up a shot and pots the 9; the curly-mulleted sailor
// from the postcard (IMG_5470) walks in behind him and hugs him from behind.
//   0–1.4   down on the shot, two practice strokes · 1.4 strike
//   1.4–3.7 balls roll (NVIDIA Newton: physics/sim_pool.py → pool-sim.json) · the 9 drops in the far corner pocket
//   2.4–4.3 he straightens up with the cue, small fist pump at the pot
//   3.6–5.6 the sailor walks in from the back of the room · 5.6–6.3 wraps his arms round him from behind
//   6.0–10  the hug: chin on his shoulder, gentle sway, he leans back into it, hearts float up
// Look: like the other low-poly scenes — < 600-triangle figures, photo crops projected from the front (scan/scan.py →
// tex/), code-painted 64-px textures for the postcard sailor, 270×480 render, vertex snapping, ordered dither.
import { ease, range, wiggle } from '/lib/motion.js';
import { PSX, psx, tex64, px, speckle } from '/assets/lowpoly-mc.js';

const PI = Math.PI, E = ease, lerp = (a, b, k) => a + (b - a) * k, clamp01 = k => Math.min(1, Math.max(0, k));
export const meta = { duration: 10, fps: 30, background: '#1b1214' };

export async function setup({ THREE, renderer, scene, camera, width, height, asset }) {
  renderer.toneMapping = THREE.NoToneMapping;
  PSX.snap.value.set(width / 2, height / 2);
  camera.fov = 50; camera.near = 0.05; camera.far = 40; camera.updateProjectionMatrix();
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();
  const SIM = await (await fetch(asset('pool-sim.json'))).json();
  const Y = SIM.surface, R = SIM.radius;

  const loader = new THREE.TextureLoader(), T = {};
  for (const k of ['face', 'hair', 'sweater', 'sleeve', 'trousers', 'hand', 'felt', 'rail', 'chair', 'shade', 'curls', 'beard', 'skin', 'shorts', 'stripes']) {
    const t = await loader.loadAsync(asset(`tex/${k}.png`)); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; T[k] = t; }
  const rep = (t, r) => { t = t.clone(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...r); t.needsUpdate = true; return t; };
  const lam = (t, r) => psx(new THREE.MeshLambertMaterial({ map: r ? rep(t, r) : t, flatShading: true }));
  const flat = c => psx(new THREE.MeshLambertMaterial({ color: c, flatShading: true }));
  const glow = c => psx(new THREE.MeshBasicMaterial({ color: c }));
  const add = (geo, mat, p, rot, parent = scene) => { const m = new THREE.Mesh(geo, mat); m.position.set(...p); if (rot) m.rotation.set(...rot); m.castShadow = m.receiveShadow = true; parent.add(m); return m; };
  const box = (w, h, d, mat, p, rot, parent) => add(new THREE.BoxGeometry(w, h, d), mat, p, rot, parent);

  /* ── the pool hall: dark wood, red lamps and armchairs, a green shade over the table ── */
  scene.background = new THREE.Color(0x1b1214);
  scene.fog = new THREE.Fog(0x1b1214, 5, 11);
  scene.add(new THREE.HemisphereLight(0xffe9d6, 0x4a2a2a, 3.0));
  const key = new THREE.SpotLight(0xfff4e0, 7, 6, 0.95, 0.6, 1.0); key.position.set(0.2, 2.6, 0); key.target.position.set(0.2, 0, 0);
  key.castShadow = true; key.shadow.mapSize.set(512, 512); key.shadow.bias = -0.002; scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(0xff8a7a, 0.6); rim.position.set(3, 2, 2); scene.add(rim);
  const fill = new THREE.DirectionalLight(0xfff0e0, 2.4); scene.add(fill, fill.target);          // soft key from the camera side
  const CARPET = tex64(g => speckle(g, '#2b1a1c', ['#352022', '#22141a', '#3d2427'], 300));
  const PANEL = tex64(g => { px(g, '#2a1a14', 0, 0, 64, 64); for (let x = 0; x < 64; x += 4) px(g, x % 8 ? '#33211a' : '#1d120e', x, 0, 1, 64); });
  add(new THREE.PlaneGeometry(14, 14), lam(CARPET, [30, 30]), [0, 0, 0], [-PI / 2, 0, 0]);
  add(new THREE.PlaneGeometry(14, 4), lam(PANEL, [10, 3]), [0, 2, -3.2]);
  add(new THREE.PlaneGeometry(14, 4), lam(PANEL, [10, 3]), [4.6, 2, 0], [0, -PI / 2, 0]);
  add(new THREE.PlaneGeometry(14, 4), lam(PANEL, [10, 3]), [-3.6, 2, 0], [0, PI / 2, 0]);
  // the table: felt bed, mahogany rails, six black pockets, legs
  add(new THREE.PlaneGeometry(2.54, 1.27), lam(T.felt, [3, 2]), [0, Y, 0], [-PI / 2, 0, 0]);
  const RAIL = lam(T.rail, [3, 1]);
  for (const sz of [-1, 1]) { box(2.54 + 0.36, 0.07, 0.13, RAIL, [0, Y + 0.02, sz * (0.635 + 0.065)]); box(2.42, 0.036, 0.05, lam(T.felt), [0, Y + 0.018, sz * (0.635 + 0.022)]); }
  for (const sx of [-1, 1]) { box(0.13, 0.07, 1.27 + 0.1, RAIL, [sx * (1.27 + 0.065), Y + 0.02, 0]); box(0.05, 0.036, 1.15, lam(T.felt), [sx * (1.27 + 0.022), Y + 0.018, 0]); }
  box(2.62, 0.2, 1.35, flat(0x3a1712), [0, Y - 0.12, 0]);
  for (const [x, z] of SIM.pockets) add(new THREE.CylinderGeometry(0.062, 0.062, 0.03, 8), glow(0x050505), [x + Math.sign(x) * 0.02, Y + 0.002, z + Math.sign(z) * 0.02]);
  for (const x of [-1.0, 1.0]) for (const z of [-0.5, 0.5]) box(0.14, Y - 0.2, 0.14, flat(0x2c110d), [x, (Y - 0.2) / 2, z]);
  // green shade over the table, red pendant lamps, red armchairs
  { const sh = add(new THREE.CylinderGeometry(0.22, 0.55, 0.2, 8, 1, true), psx(new THREE.MeshLambertMaterial({ color: 0x2f9b86, flatShading: true, side: THREE.DoubleSide })), [0.2, 2.55, 0]); sh.scale.set(1.6, 1, 0.8);
    add(new THREE.CylinderGeometry(0.5, 0.5, 0.01, 8), glow(0xfff6dc), [0.2, 2.46, 0]).scale.set(1.5, 1, 0.75); box(0.01, 1.0, 0.01, flat(0x111111), [0.2, 3.1, 0]); }
  for (const [x, y, z] of [[-1.4, 2.15, -2.4], [-0.2, 2.25, -2.6], [1.3, 2.1, -2.4], [2.6, 2.3, -2.7], [3.8, 2.2, -1.0]]) {
    add(new THREE.CylinderGeometry(0.1, 0.16, 0.2, 7), lam(T.shade), [x, y, z]); add(new THREE.CylinderGeometry(0.1, 0.1, 0.01, 7), glow(0xffd0b8), [x, y - 0.1, z]);
    box(0.008, 1.4, 0.008, flat(0x111111), [x, y + 0.8, z]); const l = new THREE.PointLight(0xff5040, 1.2, 2.6, 1.5); l.position.set(x, y - 0.2, z); scene.add(l); }
  const chair = (x, z, r) => { const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = r; scene.add(g);
    add(new THREE.CylinderGeometry(0.34, 0.32, 0.42, 8), lam(T.chair), [0, 0.21, 0], null, g);
    add(new THREE.CylinderGeometry(0.36, 0.36, 0.5, 8, 1, true, -PI * 0.75, PI * 1.5), psx(new THREE.MeshLambertMaterial({ map: T.chair, flatShading: true, side: THREE.DoubleSide })), [0, 0.6, 0], null, g); };
  for (const [x, z, r] of [[-0.9, -2.3, 0.2], [-0.1, -2.5, -0.1], [0.8, -2.35, 0.3], [2.4, -2.5, 0], [3.9, -1.9, -0.6], [3.95, -0.9, -1.2]]) chair(x, z, r);

  /* ── balls (physics) ── */
  const ballTex = (col, stripe) => tex64(g => { if (stripe) { px(g, '#f4f1e4', 0, 0, 64, 64); px(g, col, 0, 20, 64, 24); } else px(g, col, 0, 0, 64, 64);
    if (col !== '#f4f1e4') { px(g, '#f4f1e4', 26, 26, 12, 12); px(g, '#f4f1e4', 24, 28, 16, 8); } });
  const balls = SIM.balls.map(b => { const [col, s] = b.color.split('/');
    return add(new THREE.SphereGeometry(R, 10, 7), psx(new THREE.MeshLambertMaterial({ map: ballTex(col, s === 's') })), [0, 0, 0]); });

  /* ── figures: 11 joints like the other MCs; parts get a crop projected from the front (per part or per group) ── */
  const parts = [];
  function figure(d) {
    const J = {}, root = new THREE.Group(); scene.add(root);
    const joint = (name, parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); J[name] = g; return g; };
    const hips = joint('hips', root, 0, d.hipY, 0), torso = joint('torso', hips, 0, 0.12, 0), head = joint('head', torso, 0, d.neck, 0);
    const p = (geo, mat, pos, parent, scl, rot, group) => { const m = add(geo, null, pos, rot, parent); if (scl) m.scale.set(...scl);
      if (typeof mat === 'string') { m.userData = { crop: mat, group: group || m.uuid }; parts.push(m); } else m.material = mat; return m; };
    const arms = {};
    for (const [s, sx] of [['L', 1], ['R', -1]]) {
      const sh = joint('shoulder' + s, torso, sx * d.shX, d.shY, 0), el = joint('elbow' + s, sh, 0, -d.upper, 0);
      const hip = joint('hip' + s, hips, sx * d.hipX, 0, 0), kn = joint('knee' + s, hip, 0, -d.thigh, 0);
      arms[s] = { sh, el, sx };
      d.limbs(p, s, sx, sh, el, hip, kn);
    }
    d.body(p, hips, torso, head);
    return { root, J, d, arms };
  }

  // the player (pool photo): mop of blond-brown hair, navy knit, beige trousers, watch
  const guy = figure({ hipY: 0.95, neck: 0.5, shX: 0.19, shY: 0.44, upper: 0.3, fore: 0.27, hand: 0.33, hipX: 0.1, thigh: 0.45,
    body(p, hips, torso, head) {
      p(new THREE.CylinderGeometry(0.17, 0.18, 0.2, 7), 'trousers', [0, 0.06, 0], hips, [1, 1, 0.7]);
      p(new THREE.CylinderGeometry(0.21, 0.18, 0.48, 7), 'sweater', [0, 0.22, 0], torso, [1, 1, 0.62]);
      p(new THREE.CylinderGeometry(0.075, 0.09, 0.08, 6), 'sweater', [0, 0.48, 0], torso);                        // crew neck
      p(new THREE.IcosahedronGeometry(0.1, 1), flat(0xc0897b), [0, 0.12, -0.01], head, [0.92, 1.12, 1]);                 // head
      p(new THREE.BoxGeometry(0.17, 0.215, 0.012), 'face', [0, 0.115, 0.085], head);                                  // the face: flat, straight from the photo
      p(new THREE.SphereGeometry(0.12, 8, 4, 0, 2 * PI, 0, PI * 0.5), 'hair', [0, 0.185, -0.02], head, [0.98, 1.0, 1.06]);   // mop, sitting above the brows
      p(new THREE.BoxGeometry(0.19, 0.035, 0.04), 'hair', [0, 0.215, 0.085], head, null, [0.35, 0, 0]);                       // fringe
      for (const sx of [1, -1]) p(new THREE.BoxGeometry(0.03, 0.1, 0.1), 'hair', [sx * 0.105, 0.13, -0.03], head);             // hair over the ears
      p(new THREE.BoxGeometry(0.16, 0.12, 0.05), 'hair', [0, 0.09, -0.11], head);
      p(new THREE.CylinderGeometry(0.04, 0.045, 0.1, 5), flat(0xe4b9a0), [0, 0.0, 0], head);
    },
    limbs(p, s, sx, sh, el, hip, kn) {
      p(new THREE.BoxGeometry(0.1, 0.32, 0.11), 'sleeve', [0, -0.15, 0], sh);
      p(new THREE.BoxGeometry(0.085, 0.27, 0.09), 'sleeve', [0, -0.135, 0], el);
      p(new THREE.BoxGeometry(0.07, 0.1, 0.05), 'hand', [0, -0.32, 0.01], el);
      if (s === 'L') p(new THREE.BoxGeometry(0.075, 0.03, 0.06), flat(0x9a8d7c), [0, -0.255, 0.0], el);              // watch
      p(new THREE.BoxGeometry(0.15, 0.47, 0.16), 'trousers', [0, -0.22, 0], hip);
      p(new THREE.BoxGeometry(0.12, 0.45, 0.13), 'trousers', [0, -0.22, 0], kn);
      p(new THREE.BoxGeometry(0.11, 0.07, 0.27), flat(0x2b2524), [0, -0.465, 0.05], kn);
    } });

  // the sailor (postcard): curly brown mullet, black beard, blue eyes, striped crop top, neckerchief, white shorts, huge arms
  const SAILFACE = tex64(g => {
    speckle(g, '#d98a5c', ['#cf8052', '#e0956a'], 60);
    speckle(g, '#1d1412', ['#2a1c18', '#120c0b'], 120, 4, 34, 56, 30);            // beard
    px(g, '#d98a5c', 22, 34, 20, 4); px(g, '#1d1412', 18, 36, 28, 3);              // cheeks / moustache
    px(g, '#8a2e2e', 26, 44, 12, 5); px(g, '#e6787a', 29, 47, 6, 4);              // grin with the tongue out
    px(g, '#3a2414', 12, 14, 15, 4); px(g, '#3a2414', 37, 14, 15, 4);              // thick brows
    for (const x of [14, 39]) { px(g, '#ffffff', x, 19, 11, 7); px(g, '#2f6fd0', x + 4, 20, 5, 6); px(g, '#0c0c10', x + 5, 21, 3, 4); px(g, '#ffffff', x + 5, 21, 1, 1); }
    px(g, '#c0744a', 29, 24, 6, 9); px(g, '#a8603c', 28, 31, 8, 2);               // nose
    speckle(g, '#5a3420', ['#7a4a2a', '#3e2414'], 40, 0, 0, 64, 9); });
  const SKIN = tex64(g => speckle(g, '#d98a5c', ['#cf8052', '#e39b70', '#c47448'], 90));
  const STRIPE = tex64(g => { px(g, '#f2f2f0', 0, 0, 64, 64); for (let y = 0; y < 64; y += 8) px(g, '#151519', 0, y, 64, 4); });
  const sailor = figure({ hipY: 0.97, neck: 0.55, shX: 0.27, shY: 0.47, upper: 0.3, fore: 0.27, hand: 0.33, hipX: 0.12, thigh: 0.46,
    body(p, hips, torso, head) {
      p(new THREE.CylinderGeometry(0.2, 0.21, 0.22, 7), 'shorts', [0, 0.04, 0], hips, [1, 1, 0.75]);
      p(new THREE.CylinderGeometry(0.17, 0.18, 0.2, 7), SKIN_M(), [0, 0.08, 0], torso, [1, 1, 0.7]);                 // bare midriff
      p(new THREE.CylinderGeometry(0.32, 0.2, 0.36, 7), psx(new THREE.MeshLambertMaterial({ map: rep(STRIPE, [3, 1]), flatShading: true })), [0, 0.32, 0], torso, [1, 1, 0.62]);   // V-shaped crop top
      p(new THREE.ConeGeometry(0.11, 0.12, 5), flat(0x1a2440), [0, 0.47, 0.06], torso, [1.2, 1, 0.6], [PI, 0, 0]);        // neckerchief
      p(new THREE.CylinderGeometry(0.075, 0.09, 0.12, 6), SKIN_M(), [0, 0.02, 0], head);
      p(new THREE.IcosahedronGeometry(0.11, 1), psx(new THREE.MeshLambertMaterial({ map: SAILFACE, flatShading: true })), [0, 0.13, 0.01], head, [0.95, 1.12, 1]).geometry = faceUV(new THREE.IcosahedronGeometry(0.11, 1));
      p(new THREE.SphereGeometry(0.135, 8, 4, 0, 2 * PI, 0, PI * 0.5), 'curls', [0, 0.18, -0.02], head, [1, 1.1, 1.05]);     // curly top
      p(new THREE.BoxGeometry(0.22, 0.24, 0.07), 'curls', [0, 0.05, -0.11], head);                                          // the mullet
      for (const sx of [1, -1]) p(new THREE.BoxGeometry(0.03, 0.14, 0.12), 'curls', [sx * 0.11, 0.12, -0.03], head);
    },
    limbs(p, s, sx, sh, el, hip, kn) {
      p(new THREE.IcosahedronGeometry(0.1, 0), SKIN_M(), [sx * 0.01, -0.02, 0], sh, [1.1, 1, 1]);                         // deltoid
      p(new THREE.CylinderGeometry(0.085, 0.065, 0.3, 6), SKIN_M(), [0, -0.15, 0], sh, [1, 1, 1.1]);                     // bicep
      p(new THREE.CylinderGeometry(0.07, 0.045, 0.27, 6), SKIN_M(), [0, -0.135, 0], el);
      p(new THREE.BoxGeometry(0.075, 0.1, 0.05), SKIN_M(), [0, -0.32, 0.01], el);
      p(new THREE.CylinderGeometry(0.1, 0.08, 0.22, 6), 'shorts', [0, -0.08, 0], hip);
      p(new THREE.CylinderGeometry(0.085, 0.07, 0.26, 6), SKIN_M(), [0, -0.32, 0], hip);
      p(new THREE.CylinderGeometry(0.075, 0.05, 0.42, 6), SKIN_M(), [0, -0.21, 0], kn);
      p(new THREE.BoxGeometry(0.11, 0.07, 0.27), flat(0xf0eee8), [0, -0.465, 0.05], kn);
    } });
  function SKIN_M() { return psx(new THREE.MeshLambertMaterial({ map: SKIN, flatShading: true })); }
  function faceUV(g) { const pa = g.attributes.position, uv = new Float32Array(pa.count * 2);       // painted face: front projection
    for (let i = 0; i < pa.count; i++) { uv[2 * i] = 0.5 + pa.getX(i) / 0.22; uv[2 * i + 1] = 0.5 + pa.getY(i) / 0.22; } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g; }

  // bake the photo crops: front projection over each part (or its group) at the rest pose
  scene.updateMatrixWorld(true);
  { const v = V3(), gb = {};
    for (const m of parts) { const g = m.userData.group, bb = gb[g] || (gb[g] = new THREE.Box3()); bb.union(new THREE.Box3().setFromObject(m)); }
    for (const m of parts) { const bb = gb[m.userData.group], g = m.geometry, pa = g.attributes.position, uv = new Float32Array(pa.count * 2);
      for (let i = 0; i < pa.count; i++) { v.fromBufferAttribute(pa, i).applyMatrix4(m.matrixWorld);
        uv[2 * i] = (v.x - bb.min.x) / (bb.max.x - bb.min.x); uv[2 * i + 1] = (v.y - bb.min.y) / (bb.max.y - bb.min.y); }
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); m.material = lam(T[m.userData.crop]);
      if (m.userData.crop === 'face') { m.material.emissive = new THREE.Color(0x6a6a6a); m.material.emissiveMap = T.face; } } }   // his face (badge photo) holds up in the dim hall

  // the cue: light maple shaft, dark butt, white ferrule, blue tip
  const cue = new THREE.Group(); scene.add(cue);
  add(new THREE.CylinderGeometry(0.0065, 0.014, 1.45, 6), flat(0xe0c08a), [0, 0, -0.725], [PI / 2, 0, 0], cue).position.z = -0.725;
  add(new THREE.CylinderGeometry(0.0145, 0.016, 0.45, 6), flat(0x2a1410), [0, 0, -1.3], [PI / 2, 0, 0], cue);
  add(new THREE.CylinderGeometry(0.0066, 0.0066, 0.02, 6), flat(0xf4f4f0), [0, 0, -0.01], [PI / 2, 0, 0], cue);
  add(new THREE.CylinderGeometry(0.0064, 0.0064, 0.008, 6), flat(0x3a6fd0), [0, 0, 0.002], [PI / 2, 0, 0], cue);
  // cue local frame: tip at the origin, shaft along −z (cue.lookAt points +z along the shot)

  /* ── 2-bone IK: put a hand on a world point, elbow towards a hint ── */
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
  const pose = (F, P) => { for (const [j, v] of Object.entries(P)) if (F.J[j]) F.J[j].rotation.set(...(Array.isArray(v) ? v : [v, 0, 0])); };
  const mixP = (A, B, k) => { const o = {}; for (const j of new Set([...Object.keys(A), ...Object.keys(B)])) { const a = [].concat(A[j] ?? [0, 0, 0]), b = [].concat(B[j] ?? [0, 0, 0]);
    while (a.length < 3) a.push(0); while (b.length < 3) b.push(0); o[j] = a.map((x, i) => lerp(x, b[i], k)); } return o; };
  const keyed = (keys, t) => { let i = 0; while (i < keys.length - 2 && t >= keys[i + 1][0]) i++; const [t0, A] = keys[i], [t1, B] = keys[i + 1]; return mixP(A, B, E.inOutCubic(clamp01((t - t0) / (t1 - t0)))); };

  // his poses (Euler XYZ; he faces local +z): down on the shot, upright with the cue, the surprise, leaning into the hug
  const AIM = { hips: [0.55, 0, 0], torso: [0.68, 0.1, 0], head: [-1.05, -0.12, 0], hipL: [-0.75, 0, 0.06], hipR: [-0.35, 0, -0.1], kneeL: 0.28, kneeR: 0.05 };
  const UPR = { hips: [0.02, 0, 0], torso: [0.03, 0, 0], head: [0.05, 0, 0], hipL: [-0.05, 0, 0.05], hipR: [0.02, 0, -0.05], kneeL: 0.04, kneeR: 0.02 };
  const SURP = { ...UPR, torso: [-0.06, 0.15, 0], head: [-0.1, 0.75, 0] };          // turns to his left, where the sailor is
  const LEAN = { ...UPR, torso: [-0.1, 0.12, -0.05], head: [0.05, 0.5, -0.22] };
  const GUYK = [[0, AIM], [2.35, AIM], [3.3, UPR], [5.75, UPR], [5.95, SURP], [6.6, LEAN], [99, LEAN]];

  // where he stands: the bridge hand sits on the cloth behind the cue ball, on the line of the shot
  const f0 = SIM.frames[0], cueIdx = SIM.balls.findIndex(b => b.name === 'cue');
  const C0 = V3(f0[cueIdx][0], f0[cueIdx][1], f0[cueIdx][2]);
  const aim = V3(SIM.aim[0], 0, SIM.aim[1]).normalize(), yaw = Math.atan2(aim.x, aim.z);
  const bridge = C0.clone().addScaledVector(aim, -0.24).add(V3(0, 0.035, 0));
  guy.root.rotation.y = yaw; pose(guy, AIM); guy.root.updateMatrixWorld(true);
  { const sL = guy.arms.L.sh.getWorldPosition(V3()), want = bridge.clone().addScaledVector(aim, -0.5).add(V3(0, 0.36, 0));
    // shoulder about 0.5 m behind the bridge and 0.36 m above it; he stands beside the line (bridge hand is his left)
    guy.root.position.add(want.sub(sL)); guy.root.position.y = 0; }
  const guyPos = guy.root.position.clone();
  const side = V3(aim.z, 0, -aim.x);                                    // his left, across the shot line

  const tipGap = t => {                                                // distance from the tip to the cue ball, by stroke
    if (t < 1.4) { const pr = t < 1.15 ? 0.06 + 0.08 * (1 - Math.cos(t / 0.55 * 2 * PI)) / 2 : lerp(0.06, 0.2, E.outCubic(range(t, 1.15, 1.3)));
      return t > 1.3 ? lerp(0.2, 0, E.inQuad(range(t, 1.3, 1.4))) : pr; }
    return -0.07 * E.outCubic(range(t, 1.4, 1.55));                    // follow-through
  };
  const sailorPath = [V3(guyPos.x + 2.2, 0, guyPos.z + 1.6), V3(guyPos.x - aim.x * -0.3, 0, guyPos.z - aim.z * -0.3)];
  // sailor stands 0.3 m behind him (along −aim), facing the same way
  sailorPath[1] = guyPos.clone().addScaledVector(aim, -0.28).addScaledVector(side, 0.17);   // a touch to his left: chin on the left shoulder

  /* hearts */
  const HEART = tex64(g => { const H = ['..XX..XX..', '.XXXXXXXX.', 'XXXXXXXXXX', 'XXXXXXXXXX', '.XXXXXXXX.', '..XXXXXX..', '...XXXX...', '....XX....'];
    H.forEach((r, y) => [...r].forEach((c, x) => c === 'X' && px(g, '#ff3b5c', 2 + x * 6, 8 + y * 6, 6, 6))); });
  const hearts = [0, 1, 2, 3, 4].map(i => { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.09), new THREE.MeshBasicMaterial({ map: HEART, transparent: true, alphaTest: 0.5, depthWrite: false })); m.visible = false; scene.add(m); return m; });

  /* post: 270×480 → quantise + Bayer dither */
  const rt = new THREE.WebGLRenderTarget(width, height, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, samples: 0 });
  rt.texture.colorSpace = THREE.SRGBColorSpace;
  const postScene = new THREE.Scene(), postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: rt.texture }, levels: { value: 10.0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float levels; varying vec2 vUv;
      const float B[16] = float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
      void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb; ivec2 p = ivec2(mod(gl_FragCoord.xy, 4.0));
        float d = (B[p.x + p.y * 4] + 0.5) / 16.0 - 0.5; c = floor(c * levels + 0.5 + d) / levels; gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0); }`,
    depthTest: false, depthWrite: false })));

  const camPos = V3(), camLook = V3(), tmp = V3();
  const nineIdx = SIM.balls.findIndex(b => b.name === '9');
  const ballAt = (i, t) => { const ft = Math.max(0, Math.min(SIM.frames.length - 1, (t - SIM.t_shot) * SIM.fps)), a = Math.floor(ft), b = Math.min(SIM.frames.length - 1, a + 1), k = ft - a;
    const A = SIM.frames[a][i], B = SIM.frames[b][i]; return { p: V3(lerp(A[0], B[0], k), lerp(A[1], B[1], k), lerp(A[2], B[2], k)),
      q: Q().set(A[3], A[4], A[5], A[6]).slerp(Q().set(B[3], B[4], B[5], B[6]), k) }; };

  return {
    update(t) {
      /* balls */
      SIM.balls.forEach((b, i) => { const s = ballAt(i, t); balls[i].position.copy(s.p); balls[i].quaternion.copy(s.q); balls[i].visible = s.p.y > Y - 0.06; });

      /* him */
      guy.root.position.copy(guyPos); guy.root.rotation.y = yaw;
      const gp = keyed(GUYK, t);
      const jump = t > 5.8 && t < 6.2 ? Math.sin(range(t, 5.8, 6.2) * PI) * 0.03 : 0;             // startled hop of the shoulders
      gp.torso[0] -= jump; pose(guy, gp);
      const sway = t > 6.6 ? Math.sin((t - 6.6) * 2.2) * 0.04 : 0;
      guy.J.hips.rotation.z += sway; guy.J.hips.position.y = guy.d.hipY - (t < 2.35 ? 0.06 : lerp(0.06, 0, E.inOutCubic(range(t, 2.35, 3.3))));
      guy.root.updateMatrixWorld(true);

      /* the cue: on the shot line (tip at the gap), then swung upright beside him */
      const tipShot = C0.clone().addScaledVector(aim, -(R + tipGap(t)));
      const dirShot = C0.clone().sub(bridge).normalize();                       // shot line, slightly downward
      const up = E.inOutCubic(range(t, 2.4, 3.4));
      const tipUp = guyPos.clone().addScaledVector(side, -0.3).addScaledVector(aim, 0.12).add(V3(0, 1.55, 0));
      const tip = tipShot.clone().lerp(tipUp, up);
      const dir = dirShot.clone().lerp(V3(0, 1, 0), up).normalize();
      cue.position.copy(tip); cue.lookAt(tip.clone().add(dir));
      cue.updateMatrixWorld(true);
      const along = (d) => tip.clone().addScaledVector(dir, -d);
      // hands: right on the butt (stroke arm hangs, elbow up and back); left makes the bridge on the cloth, later rests
      ik(guy, 'R', along(lerp(1.12, 0.5, up)), guy.J.hips.localToWorld(V3(-0.6, 1.4, -0.9)));
      if (t < 2.5) ik(guy, 'L', bridge.clone().add(V3(0, 0.02, 0)).lerp(along(0.24), 0), guy.J.hips.localToWorld(V3(0.9, 0.2, 0.2)));
      else if (t < 6.2) { const pump = range(t, 3.75, 4.35); const k = Math.sin(pump * PI);       // fist pump at the pot
        ik(guy, 'L', guy.J.torso.localToWorld(V3(0.24, lerp(-0.2, 0.25, k), lerp(0.12, 0.3, k))), guy.J.torso.localToWorld(V3(0.9, -0.4, -0.3))); }

      /* the sailor: walks in, wraps his arms round him, chin on his shoulder */
      const walkK = range(t, 3.6, 5.55), at = E.inOutSine ? E.inOutSine(walkK) : E.inOutCubic(walkK);
      const pos = sailorPath[0].clone().lerp(sailorPath[1], at);
      sailor.root.position.copy(pos);
      const travel = sailorPath[1].clone().sub(sailorPath[0]), yawWalk = Math.atan2(travel.x, travel.z);
      sailor.root.rotation.y = lerp(yawWalk, yaw, E.inOutCubic(range(t, 5.0, 5.7)));
      sailor.root.visible = t > 3.4;
      const ph = (t - 3.6) * 2 * PI * 1.0, w = walkK > 0 && walkK < 1 ? Math.min(1, walkK * 6, (1 - walkK) * 6) : 0;
      pose(sailor, { hips: [0, Math.sin(ph) * 0.08 * w, 0], torso: [0.05, 0, 0], head: [0.05, 0, 0],
        hipL: [-0.45 * Math.sin(ph) * w, 0, 0.04], hipR: [0.45 * Math.sin(ph) * w, 0, -0.04],
        kneeL: 0.55 * Math.max(0, Math.sin(ph - 1.2)) * w + 0.04, kneeR: 0.55 * Math.max(0, Math.sin(ph + PI - 1.2)) * w + 0.04,
        shoulderL: [0.4 * Math.sin(ph) * w, 0, 0.18], shoulderR: [-0.4 * Math.sin(ph) * w, 0, -0.18], elbowL: -0.3, elbowR: -0.3 });
      sailor.J.hips.position.y = sailor.d.hipY + Math.abs(Math.cos(ph)) * 0.02 * w;
      const hug = E.inOutCubic(range(t, 5.55, 6.3));
      if (hug > 0) {
        const lean = E.inOutCubic(range(t, 5.8, 6.6));
        sailor.J.torso.rotation.x = 0.05 + 0.16 * lean; sailor.J.head.rotation.set(0.2 * lean, -0.25 * lean, -0.22 * lean);
        sailor.J.hips.rotation.z = sway * 1.1; sailor.J.hips.position.y -= 0.07 * lean;
        sailor.root.updateMatrixWorld(true);
        for (const [s, sx] of [['L', 1], ['R', -1]]) {
          const rest = sailor.arms[s].sh.getWorldPosition(V3()).add(V3(0, -0.55, 0)).addScaledVector(side, sx * 0.05);
          const wrap = guy.J.torso.localToWorld(V3(sx * 0.05, 0.08, 0.17));     // hands meet on his belly
          ik(sailor, s, rest.lerp(wrap, hug), sailor.J.torso.localToWorld(V3(sx * 0.9, -0.2, -0.1)));
        }
        if (t >= 6.2) ik(guy, 'L', sailor.arms.L.el.localToWorld(V3(0, -0.2, 0.06)).lerp(sailor.arms.R.el.localToWorld(V3(0, -0.2, 0.06)), 0.5).add(V3(0, 0.02, 0.0)), guy.J.torso.localToWorld(V3(0.8, -0.4, 0.2)));
      }

      /* hearts float up between their heads */
      const hp = guy.J.head.getWorldPosition(V3()).lerp(sailor.J.head.getWorldPosition(V3()), 0.5);
      hearts.forEach((h, i) => { const t0 = 6.5 + i * 0.6, k = range(t, t0, t0 + 1.8); h.visible = k > 0 && k < 1;
        h.position.copy(hp).add(V3(Math.sin(i * 2.1 + k * 3) * 0.12, 0.15 + k * 0.5, 0)).addScaledVector(side, (i % 2 ? 1 : -1) * 0.05);
        h.scale.setScalar(Math.sin(k * PI) * 1.2 + 0.2); h.quaternion.copy(camera.quaternion); });

      /* camera: in front of him over the table → follows the 9 to the pocket → back for the walk-in and the hug */
      const face = guy.J.head.getWorldPosition(V3());
      const nine = ballAt(nineIdx, Math.min(t, 3.75)).p;
      const A = { pos: face.clone().addScaledVector(aim, 1.6).add(V3(0, 0.0, 0)).addScaledVector(side, 0.45), look: face.clone().addScaledVector(aim, 0.45).add(V3(0, -0.2, 0)) };
      const B = { pos: V3(nine.x * 0.5 + 0.55, 1.85, nine.z * 0.5 + 0.55), look: nine.clone() };   // over the table, looking down the ball's path
      const mid = guyPos.clone().lerp(sailorPath[0], 0.35);
      const Cc = { pos: guyPos.clone().addScaledVector(aim, 2.4).add(V3(0, 1.45, 0)).addScaledVector(side, 0.9), look: mid.add(V3(0, 1.15, 0)) };
      const heads = face.clone().lerp(sailor.J.head.getWorldPosition(V3()), 0.5);
      const hugC = { pos: heads.clone().addScaledVector(aim, 2.0).add(V3(0, -0.08, 0)).addScaledVector(side, 0.3), look: heads.clone().add(V3(0, -0.38, 0)) };
      const kB = E.inOutCubic(range(t, 1.5, 2.2)) * (1 - E.inOutCubic(range(t, 3.75, 4.5)));
      const kC = E.inOutCubic(range(t, 3.75, 4.5)) * (1 - E.inOutCubic(range(t, 5.4, 6.6)));
      const kH = E.inOutCubic(range(t, 5.4, 6.6));
      camPos.copy(A.pos).lerp(B.pos, kB); camLook.copy(A.look).lerp(B.look, kB);
      if (t > 3.75) { camPos.copy(Cc.pos).lerp(hugC.pos, kH); camLook.copy(Cc.look).lerp(hugC.look, kH);
        if (kC < 1 && t < 4.5) { tmp.copy(B.pos); camPos.lerp(tmp, 1 - E.inOutCubic(range(t, 3.75, 4.5))); camLook.lerp(B.look, 1 - E.inOutCubic(range(t, 3.75, 4.5))); } }
      if (t > 6.6) camPos.addScaledVector(side, -Math.min(0.25, (t - 6.6) * 0.06));
      camera.position.copy(camPos); camera.position.x += wiggle(t, 0.3, 1) * 0.008; camera.position.y += wiggle(t, 0.25, 2) * 0.006;
      camera.lookAt(camLook); camera.updateMatrixWorld();
      fill.position.copy(camera.position).add(V3(0, 0.6, 0)); fill.target.position.copy(camLook);
    },
    render() {
      renderer.setRenderTarget(rt); renderer.render(scene, camera);
      renderer.setRenderTarget(null); renderer.render(postScene, postCam);
    },
  };
}
