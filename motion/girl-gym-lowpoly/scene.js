// BRIEF — the girl from the photo (IMG_5450, model rebuilt from it: fur trapper hat, shearling coat) works out in a gym, 10 s, with physically simulated movement.
// The motion is not keyframed: physics/sim_gym.py simulates her in NVIDIA Newton (joint motors chasing a workout
// routine, gravity, momentum, ground contact, two huge 12 kg dumbbells on a grip spring) → gym-sim.json, played back here.
//   0–4.3   two squats holding huge 12 kg dumbbells at her sides
//   4.3–5.0 curls them up to the shoulders
//   5.0–6.9 two overhead presses
//   7.3     lowers her arms and lets go: the dumbbells drop, bounce and roll on the rubber floor
//   7.5–7.8 shakes her arms out
//   7.8–9.0 backflip: dip, push-off, tuck (spins faster), open, land · then a victory pose
// Same look as the locker-room scene: a < 500-triangle model with photo crops (scan/scan.py → tex/), a box-and-plane gym,
// 270×480 render, vertex snapping, ordered dither, nearest-neighbour upscale.
import { ease, range, wiggle } from '/lib/motion.js';
import { PSX, psx, tex64, px, speckle } from '/assets/lowpoly-mc.js';

const PI = Math.PI, E = ease, lerp = (a, b, k) => a + (b - a) * k;
export const meta = { duration: 10, fps: 30, background: '#2a2c31' };

export async function setup({ THREE, renderer, scene, camera, width, height, asset }) {
  renderer.toneMapping = THREE.NoToneMapping;
  PSX.snap.value.set(width / 2, height / 2);
  camera.fov = 50; camera.near = 0.05; camera.far = 40; camera.updateProjectionMatrix();
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const font = new FontFace('Tag', `url(${asset('ArchivoBlack.ttf')})`); await font.load(); document.fonts.add(font);
  const SIM = await (await fetch(asset('gym-sim.json'))).json();

  const loader = new THREE.TextureLoader(), T = {};
  for (const k of ['head', 'face', 'coatUp', 'coat', 'sleeveL', 'sleeveR', 'hand', 'jeans', 'slides', 'fur']) {
    const t = await loader.loadAsync(asset(`tex/${k}.png`)); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; T[k] = t; }
  const rep = (t, r) => { t = t.clone(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...r); t.needsUpdate = true; return t; };
  const lam = (t, r) => psx(new THREE.MeshLambertMaterial({ map: r ? rep(t, r) : t, flatShading: true }));
  const flat = c => psx(new THREE.MeshLambertMaterial({ color: c, flatShading: true }));
  const add = (geo, mat, p, rot, parent = scene) => { const m = new THREE.Mesh(geo, mat); m.position.set(...p); if (rot) m.rotation.set(...rot); m.castShadow = m.receiveShadow = true; parent.add(m); return m; };
  const box = (w, h, d, mat, p, rot, parent) => add(new THREE.BoxGeometry(w, h, d), mat, p, rot, parent);

  scene.background = new THREE.Color(0x2a2c31);
  scene.add(new THREE.HemisphereLight(0xf4f1ff, 0x4a4540, 2.6));
  const sun = new THREE.DirectionalLight(0xfff3e0, 1.4); sun.position.set(1.2, 4.5, 3); sun.castShadow = true; sun.shadow.mapSize.set(512, 512);
  Object.assign(sun.shadow.camera, { left: -2.5, right: 2.5, top: 3, bottom: -1, near: 0.5, far: 12 }); sun.shadow.bias = -0.002; scene.add(sun);

  /* ── the gym: rubber floor, concrete wall, mirror, racks, plates, bench, lettering ── */
  const RUB = tex64(g => speckle(g, '#3b3c41', ['#4a4b51', '#303135', '#5a5b63'], 380));
  const MAT = tex64(g => { speckle(g, '#1d1e21', ['#26272b', '#17181a'], 200); for (let i = 0; i < 64; i += 16) px(g, '#121315', i, 0, 1, 64); });
  const CON = tex64(g => { speckle(g, '#8f9399', ['#9a9ea5', '#858990', '#a4a8ae'], 300); px(g, '#7d8187', 0, 31, 64, 1); });
  const WOOD = tex64(g => { speckle(g, '#a87b4f', ['#b88a5c', '#96693f'], 200); for (let y = 4; y < 64; y += 9) px(g, '#8a5f37', 0, y, 64, 1); });
  add(new THREE.PlaneGeometry(10, 10), lam(RUB, [24, 24]), [0, 0, 1], [-PI / 2, 0, 0]);
  add(new THREE.PlaneGeometry(2.0, 2.0), lam(MAT, [2, 2]), [0, 0.004, 0.25], [-PI / 2, 0, 0]);       // lifting platform
  for (const [x, z, w, d] of [[0, -0.75, 2.0, 0.04], [0, 1.25, 2.0, 0.04], [-1.0, 0.25, 0.04, 2.0], [1.0, 0.25, 0.04, 2.0]])
    box(w, 0.012, d, flat(0xd8b23a), [x, 0.006, z]);                                                   // yellow platform edging
  add(new THREE.PlaneGeometry(10, 5), lam(CON, [8, 4]), [0, 2.5, -1.6]);
  add(new THREE.PlaneGeometry(6, 5), lam(CON, [5, 4]), [-2.4, 2.5, 0.5], [0, PI / 2, 0]);
  box(10, 0.12, 0.04, flat(0xd8b23a), [0, 0.9, -1.58]);                                                  // stripe on the wall
  // mirror (pale, with sheen bands) and its frame
  const MIR = tex64(g => { px(g, '#b9c6cf', 0, 0, 64, 64); for (let i = -64; i < 64; i += 22) for (let k = 0; k < 64; k++) px(g, '#d3dde4', i + k, 63 - k, 6, 1); });
  add(new THREE.PlaneGeometry(2.4, 1.6), psx(new THREE.MeshBasicMaterial({ map: MIR })), [0.2, 1.6, -1.57]);
  box(2.48, 1.68, 0.02, flat(0x3c3d42), [0.2, 1.6, -1.585]);
  // lettering
  const word = (txt, col, w, h, p) => { const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d');
    g.fillStyle = col; g.font = '34px Tag'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, 128, 34);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), psx(new THREE.MeshBasicMaterial({ map: t, transparent: true }))); m.position.set(...p); scene.add(m); return m; };
  word('LIFT HEAVY', '#e9c445', 1.0, 0.25, [0.0, 2.5, -1.57]);
  // dumbbell rack on the right
  const IRON = flat(0x26272b), CHROME = flat(0xb9bcc2), RED = flat(0xb8322c);
  const bell = (len, r, mat, th = 0.05, bar = 0.012) => { const g = new THREE.Group();
    add(new THREE.CylinderGeometry(bar, bar, len + 0.06, 5), CHROME, [0, 0, 0], [PI / 2, 0, 0], g);
    for (const z of [-len / 2, len / 2]) add(new THREE.CylinderGeometry(r, r, th, 8), mat, [0, 0, z], [PI / 2, 0, 0], g);
    if (th > 0.05) for (const z of [-len / 2, len / 2]) add(new THREE.CylinderGeometry(r * 0.55, r * 0.55, th + 0.012, 8), CHROME, [0, 0, z], [PI / 2, 0, 0], g);
    return g; };
  box(0.5, 0.06, 1.6, flat(0x3b3c41), [1.75, 0.55, -0.4], [0, 0, 0]); box(0.5, 0.06, 1.6, flat(0x3b3c41), [1.75, 0.95, -0.4], [0, 0, -0.25]);
  for (const x of [1.55, 1.95]) for (const z of [-1.15, 0.35]) box(0.05, 0.95, 0.05, IRON, [x, 0.475, z]);
  for (let i = 0; i < 6; i++) { const r = 0.035 + i * 0.006;
    const a = bell(0.14 + i * 0.01, r, i % 2 ? IRON : RED); a.rotation.y = PI / 2; a.position.set(1.75, 0.58 + r, -1.0 + i * 0.24); scene.add(a);
    const c = bell(0.12, r * 0.85, i % 2 ? RED : IRON); c.rotation.set(0, PI / 2, 0); c.position.set(1.72, 1.0 + r * 0.7, -1.0 + i * 0.24); scene.add(c); }
  // squat rack + plate tree on the left
  for (const [x, z] of [[-1.55, -1.25], [-1.55, -0.45], [-0.95, -1.25], [-0.95, -0.45]]) box(0.07, 2.3, 0.07, flat(0x9b2b27), [x, 1.15, z]);
  box(0.7, 0.07, 0.07, flat(0x9b2b27), [-1.25, 2.28, -0.45]); box(0.7, 0.07, 0.07, flat(0x9b2b27), [-1.25, 2.28, -1.25]);
  { const bar = add(new THREE.CylinderGeometry(0.014, 0.014, 1.3, 5), CHROME, [-1.25, 1.35, -0.85], [0, 0, PI / 2]);
    for (const dx of [-0.5, 0.5]) add(new THREE.CylinderGeometry(0.22, 0.22, 0.05, 8), IRON, [-1.25 + dx, 1.35, -0.85], [0, 0, PI / 2]); }
  for (let i = 0; i < 4; i++) add(new THREE.CylinderGeometry(0.2 - i * 0.03, 0.2 - i * 0.03, 0.045, 8), i % 2 ? RED : IRON, [-1.95, 0.25 + i * 0.0, 0.55 + i * 0.07], [PI / 2, 0, 0]);
  box(0.04, 0.6, 0.04, IRON, [-1.95, 0.3, 0.6]);
  // flat bench and a kettlebell
  box(0.32, 0.06, 1.1, lam(WOOD), [-1.45, 0.42, 1.0]); box(0.34, 0.05, 1.12, flat(0x1c1c1f), [-1.45, 0.47, 1.0]);
  for (const z of [0.6, 1.4]) box(0.05, 0.42, 0.25, IRON, [-1.45, 0.21, z]);
  { const kb = add(new THREE.IcosahedronGeometry(0.12, 0), IRON, [1.3, 0.12, 1.05]); kb.scale.set(1, 0.95, 1);
    add(new THREE.TorusGeometry(0.07, 0.016, 4, 8), IRON, [1.3, 0.25, 1.05], [0, 0.4, 0]); }
  // hanging lights
  for (const x of [-1.2, 1.2]) { box(0.01, 0.9, 0.01, IRON, [x, 3.55, 0.2]); const l = box(0.9, 0.05, 0.18, psx(new THREE.MeshBasicMaterial({ color: 0xfff6dc })), [x, 3.1, 0.2]); l.castShadow = false; }

  /* ── her, rebuilt from the photo (IMG_5450): fur trapper hat, brown shearling coat to the knees, jeans, white slides.
     Same 11 joints and pivots as before (the physics rig is unchanged); < 500 triangles; each part gets the photo crop
     of its region, projected from the front over the part (or over its group, so the coat runs on from hips to thighs). ── */
  const J = {};
  const joint = (name, parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); J[name] = g; return g; };
  const root = new THREE.Group(); scene.add(root);
  const hips = joint('hips', root, 0, 0.86, 0), torso = joint('torso', hips, 0, 0.12, 0), head = joint('head', torso, 0, 0.44, 0);
  const parts = [];
  const part = (geo, crop, p, parent, scl, rot, group) => { const m = add(geo, null, p, rot, parent); if (scl) m.scale.set(...scl);
    m.userData = { crop, group: group || m.uuid }; parts.push(m); return m; };
  let sd = 7; const jit = () => ((sd = (sd * 16807) % 2147483647) / 2147483647 - 0.5);
  const fuzz = (g, a) => { g = g.toNonIndexed ? g : g; const pa = g.attributes.position, seen = new Map();
    for (let i = 0; i < pa.count; i++) { const k = `${pa.getX(i).toFixed(3)},${pa.getY(i).toFixed(3)},${pa.getZ(i).toFixed(3)}`;
      if (!seen.has(k)) seen.set(k, [jit() * a, jit() * a, jit() * a]); const d = seen.get(k); pa.setXYZ(i, pa.getX(i) + d[0], pa.getY(i) + d[1], pa.getZ(i) + d[2]); }
    g.computeVertexNormals(); return g; };
  // coat: skirt on the hips, body on the torso (fur collar from the photo crop), black hood at the neck
  part(new THREE.CylinderGeometry(0.19, 0.225, 0.3, 7), 'coat', [0, -0.03, 0], hips, [1, 1, 0.7], null, 'coatLow');
  part(new THREE.CylinderGeometry(0.2, 0.185, 0.46, 7), 'coatUp', [0, 0.22, 0], torso, [1, 1, 0.68]);
  part(new THREE.CylinderGeometry(0.13, 0.17, 0.09, 7), 'fur', [0, 0.47, 0.0], torso, [1, 1, 0.8]);                  // fur collar
  add(new THREE.CylinderGeometry(0.06, 0.07, 0.12, 5), flat(0x19191c), [0, 0.0, -0.01], null, head);                        // hood / neck
  // head: face in front, a fuzzy dome of hat fur over it, ear flaps hanging down both sides and the back
  part(new THREE.IcosahedronGeometry(0.1, 1), 'face', [0, 0.11, 0.035], head, [0.95, 1.18, 0.95]);
  add(new THREE.IcosahedronGeometry(0.15, 1), flat(0x2b1e17), [0, 0.13, -0.045], null, head).scale.set(1, 1, 0.88);   // dark hair filling the hat, so it's closed from every side
  part(fuzz(new THREE.SphereGeometry(0.165, 8, 4, 0, 2 * PI, 0, PI * 0.52), 0.03), 'fur', [0, 0.205, -0.02], head, [1.08, 1.0, 1.08]);
  for (const sx of [1, -1]) part(fuzz(new THREE.BoxGeometry(0.075, 0.24, 0.17, 1, 2, 1), 0.025), 'head', [sx * 0.14, 0.06, -0.01], head, null, [0, 0, sx * 0.08], 'headFlaps');
  part(fuzz(new THREE.BoxGeometry(0.26, 0.22, 0.07, 2, 2, 1), 0.025), 'fur', [0, 0.06, -0.115], head);
  for (const [s, sx] of [['L', 1], ['R', -1]]) {
    const sh = joint('shoulder' + s, torso, sx * 0.15, 0.39, 0);
    part(new THREE.BoxGeometry(0.095, 0.29, 0.105), 'sleeve' + s, [sx * 0.012, -0.14, 0], sh, null, null, 'arm' + s);
    const el = joint('elbow' + s, sh, 0, -0.28, 0);
    part(new THREE.BoxGeometry(0.088, 0.22, 0.098), 'sleeve' + s, [sx * 0.012, -0.11, 0], el, null, null, 'arm' + s);
    part(new THREE.BoxGeometry(0.1, 0.04, 0.11), 'fur', [sx * 0.012, -0.225, 0], el);                                   // fur cuff
    part(new THREE.BoxGeometry(0.06, 0.085, 0.05), 'hand', [0, -0.29, 0.01], el);
    const hp = joint('hip' + s, hips, sx * 0.095, 0, 0);
    part(new THREE.BoxGeometry(0.15, 0.36, 0.16), 'coat', [0, -0.17, 0], hp, null, null, 'coatLow');                   // coat over the thigh
    const kn = joint('knee' + s, hp, 0, -0.4, 0);
    part(new THREE.BoxGeometry(0.1, 0.4, 0.105), 'jeans', [0, -0.2, 0], kn);
    part(new THREE.BoxGeometry(0.1, 0.05, 0.24), 'slides', [0, -0.435, 0.05], kn);
    part(new THREE.BoxGeometry(0.09, 0.02, 0.07), 'hand', [0, -0.4, 0.12], kn);                                       // bare toes
  }
  root.updateMatrixWorld(true);
  const v = V3(), gb = {};
  for (const m of parts) { const g = m.userData.group, bb = gb[g] || (gb[g] = new THREE.Box3()); bb.union(new THREE.Box3().setFromObject(m)); }
  let tris = 0;
  for (const m of parts) {
    const bb = gb[m.userData.group], g = m.geometry, pa = g.attributes.position, uv = new Float32Array(pa.count * 2);
    for (let i = 0; i < pa.count; i++) { v.fromBufferAttribute(pa, i).applyMatrix4(m.matrixWorld);
      uv[i * 2] = (v.x - bb.min.x) / (bb.max.x - bb.min.x); uv[i * 2 + 1] = (v.y - bb.min.y) / (bb.max.y - bb.min.y); }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    m.material = lam(T[m.userData.crop]); if (m.userData.crop === 'fur' || m.userData.crop === 'head') m.material.side = THREE.DoubleSide;
    tris += (g.index ? g.index.count : pa.count) / 3;
  }
  console.log(`[scene] her model: ${tris} triangles`);
  // her two dumbbells (bar along local z, like the simulated bodies)
  const dumb = ['dumbbellL', 'dumbbellR'].map(k => { const g = new THREE.Group(); const b = bell(0.34, 0.14, RED, 0.08, 0.022);   // huge: 12 kg in the simulation
    g.add(b); scene.add(g); return { k, g }; });

  /* ── post: 270×480 → quantise + Bayer dither ── */
  const rt = new THREE.WebGLRenderTarget(width, height, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, samples: 0 });
  rt.texture.colorSpace = THREE.SRGBColorSpace;
  const postScene = new THREE.Scene(), postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: rt.texture }, levels: { value: 9.0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float levels; varying vec2 vUv;
      const float B[16] = float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
      void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb; ivec2 p = ivec2(mod(gl_FragCoord.xy, 4.0));
        float d = (B[p.x + p.y * 4] + 0.5) / 16.0 - 0.5; c = floor(c * levels + 0.5 + d) / levels; gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0); }`,
    depthTest: false, depthWrite: false })));

  /* ── playback of the simulation: world poses → hips world pose + each joint's rotation relative to its parent ── */
  const idx = Object.fromEntries(SIM.bodies.map((k, i) => [k, i]));
  const P = V3(), Q = new THREE.Quaternion(), Qb = new THREE.Quaternion(), Qp = new THREE.Quaternion();
  const worldQ = {};
  const pose = (fa, fb, k, name) => { const a = SIM.frames[fa][idx[name]], b = SIM.frames[fb][idx[name]];
    P.set(lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k));
    Q.set(a[3], a[4], a[5], a[6]); Qb.set(b[3], b[4], b[5], b[6]); Q.slerp(Qb, k); return Q; };

  // her face over time (head body + face offset), smoothed over ±0.3 s so the camera glides
  const face = SIM.frames.map(f => { const h = f[idx.head]; const q = new THREE.Quaternion(h[3], h[4], h[5], h[6]);
    return V3(-0.05, 0.12, 0.08).applyQuaternion(q).add(V3(h[0], h[1], h[2])); });
  const headSmooth = face.map((_, i) => { const a = V3(); let n = 0;
    for (let j = i - 9; j <= i + 9; j++) { const w = 1 - Math.abs(j - i) / 10; a.addScaledVector(face[Math.max(0, Math.min(face.length - 1, j))], w); n += w; }
    return a.multiplyScalar(1 / n); });
  const fill = new THREE.DirectionalLight(0xfff0e6, 1.1); scene.add(fill); scene.add(fill.target);   // soft key on her face from the camera side
  const camPos = V3(), camLook = V3();
  return {
    update(t) {
      const ft = Math.min(SIM.frames.length - 1, t * SIM.fps), fa = Math.floor(ft), fb = Math.min(SIM.frames.length - 1, fa + 1), k = ft - fa;
      for (const name of SIM.bodies) {
        if (name.startsWith('dumbbell')) continue;
        const q = pose(fa, fb, k, name).clone(); worldQ[name] = q;
        const par = SIM.parent[name];
        if (!par) { J.hips.position.copy(P); J.hips.quaternion.copy(q); }
        else J[name].quaternion.copy(Qp.copy(worldQ[par]).invert().multiply(q));
      }
      for (const d of dumb) { pose(fa, fb, k, d.k); d.g.position.copy(P); d.g.quaternion.copy(Q); }

      /* camera: 3/4 front, drifts round her; eases lower for the squats, back up and in for the jump */
      /* camera: nearly frontal, follows her face (smoothed) and keeps it centred, at eye level */
      const orbit = lerp(0.16, -0.1, E.inOutCubic(range(t, 0, 10)));
      const hf = headSmooth[Math.min(headSmooth.length - 1, Math.round(t * SIM.fps))], dist = 2.55;
      camLook.set(hf.x, hf.y - 0.32, hf.z);
      camPos.set(hf.x + Math.sin(orbit) * dist, hf.y - 0.12, hf.z + Math.cos(orbit) * dist);
      // the backflip: ease out to a steady wide shot of the whole arc, then back onto her face
      const wide = E.inOutCubic(range(t, 7.75, 8.1)) * (1 - E.inOutCubic(range(t, 9.25, 9.75)));
      if (wide > 0) {
        camLook.lerp(V3(0, 1.25, -0.45), wide);
        camPos.lerp(V3(0.6, 1.3, 3.5), wide);
      }
      camera.position.copy(camPos); camera.position.x += wiggle(t, 0.3, 1) * 0.01; camera.position.y += wiggle(t, 0.25, 2) * 0.008;
      camera.lookAt(camLook); camera.updateMatrixWorld();
      fill.position.copy(camera.position).add(V3(0.4, 0.5, 0)); fill.target.position.copy(camLook);
    },
    render() {
      renderer.setRenderTarget(rt); renderer.render(scene, camera);
      renderer.setRenderTarget(null); renderer.render(postScene, postCam);
    },
  };
}
