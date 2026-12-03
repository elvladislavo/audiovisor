// girl-furhat.js — "Fur-hat girl" (photo IMG_5450), the detailed version.
// Same model, joints and photo crops as motion/girl-gym-lowpoly. Added detail: a fur brim rolled over the forehead,
// tie strings on the ear flaps, dark hair showing under the hat, horn toggles down the coat, fur trim at the hem,
// thumbs, and denim cuffs. About 600 triangles.
//
//   import { buildGirlFurHat } from '/assets/girl-furhat.js';
//   const girl = await buildGirlFurHat({ THREE, psx, load: name => texture })   // textures from girl-gym-lowpoly/tex
//   girl.root  girl.J (hips torso head shoulderL/R elbowL/R hipL/R kneeL/R)  girl.arms  girl.d  girl.flaps
// Coordinates: feet at y = 0, facing +z, ~1.8 m tall with the hat. Joint signs are the same as lowpoly-mc.js.
export async function buildGirlFurHat({ THREE, psx, load }) {
  const PI = Math.PI, V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const T = {};
  for (const k of ['head', 'face', 'coatUp', 'coat', 'sleeveL', 'sleeveR', 'hand', 'jeans', 'slides', 'fur']) T[k] = await load(k);
  const lam = t => psx(new THREE.MeshLambertMaterial({ map: t, flatShading: true }));
  const flat = c => psx(new THREE.MeshLambertMaterial({ color: c, flatShading: true }));
  const add = (geo, mat, p, rot, parent) => { const m = new THREE.Mesh(geo, mat); m.position.set(...p); if (rot) m.rotation.set(...rot);
    m.castShadow = m.receiveShadow = true; parent.add(m); return m; };

  const J = {};
  const joint = (name, parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); J[name] = g; return g; };
  const root = new THREE.Group();
  const hips = joint('hips', root, 0, 0.86, 0), torso = joint('torso', hips, 0, 0.12, 0), head = joint('head', torso, 0, 0.44, 0);
  const parts = [];
  const part = (geo, crop, p, parent, scl, rot, group) => { const m = add(geo, null, p, rot, parent); if (scl) m.scale.set(...scl);
    m.userData = { crop, group: group || m.uuid }; parts.push(m); return m; };
  let sd = 7; const jit = () => ((sd = (sd * 16807) % 2147483647) / 2147483647 - 0.5);
  const fuzz = (g, a) => { const pa = g.attributes.position, seen = new Map();
    for (let i = 0; i < pa.count; i++) { const k = `${pa.getX(i).toFixed(3)},${pa.getY(i).toFixed(3)},${pa.getZ(i).toFixed(3)}`;
      if (!seen.has(k)) seen.set(k, [jit() * a, jit() * a, jit() * a]); const d = seen.get(k); pa.setXYZ(i, pa.getX(i) + d[0], pa.getY(i) + d[1], pa.getZ(i) + d[2]); }
    g.computeVertexNormals(); return g; };

  // coat: skirt on the hips, body on the torso, fur collar, black hood at the neck
  part(new THREE.CylinderGeometry(0.19, 0.225, 0.3, 9), 'coat', [0, -0.03, 0], hips, [1, 1, 0.7], null, 'coatLow');
  part(new THREE.CylinderGeometry(0.2, 0.185, 0.46, 9), 'coatUp', [0, 0.22, 0], torso, [1, 1, 0.68]);
  part(fuzz(new THREE.CylinderGeometry(0.13, 0.17, 0.09, 9, 1), 0.02), 'fur', [0, 0.47, 0.0], torso, [1, 1, 0.8]);
  add(new THREE.CylinderGeometry(0.06, 0.07, 0.12, 5), flat(0x19191c), [0, 0.0, -0.01], null, head);
  // detail: horn toggles with loops down the front of the coat
  const HORN = flat(0xe8dcc4), LOOP = flat(0x3a2a1e);
  for (const [y, par] of [[0.33, torso], [0.17, torso], [0.01, torso], [-0.1, hips]]) {
    add(new THREE.CylinderGeometry(0.009, 0.009, 0.06, 4), HORN, [0, y, 0.142], [0, 0, PI / 2], par);
    add(new THREE.BoxGeometry(0.012, 0.03, 0.006), LOOP, [0.03, y, 0.14], null, par);
  }

  // head: photo face, dark hair filling the hat, fuzzy fur dome, a fur brim over the forehead, ear flaps with tie strings
  part(new THREE.IcosahedronGeometry(0.1, 1), 'face', [0, 0.11, 0.035], head, [0.95, 1.18, 0.95]);
  add(new THREE.IcosahedronGeometry(0.15, 1), flat(0x2b1e17), [0, 0.13, -0.045], null, head).scale.set(1, 1, 0.88);
  part(fuzz(new THREE.SphereGeometry(0.165, 10, 5, 0, 2 * PI, 0, PI * 0.52), 0.03), 'fur', [0, 0.205, -0.02], head, [1.08, 1.0, 1.08]);
  part(fuzz(new THREE.TorusGeometry(0.15, 0.035, 4, 12, PI * 1.05), 0.012), 'fur', [0, 0.215, 0.0], head, [1.12, 1, 1.0], [PI / 2 + 0.25, 0, PI * -0.025]);  // rolled brim over the forehead
  const flaps = [];
  for (const sx of [1, -1]) {
    const pv = new THREE.Group(); pv.position.set(sx * 0.14, 0.17, -0.01); head.add(pv); flaps.push(pv);       // flaps swing from the top
    part(fuzz(new THREE.BoxGeometry(0.075, 0.24, 0.17, 1, 2, 1), 0.025), 'head', [0, -0.11, 0], pv, null, [0, 0, sx * 0.08], 'headFlaps');
    add(new THREE.BoxGeometry(0.008, 0.12, 0.008), flat(0x5a4636), [sx * 0.012, -0.29, 0.03], [0, 0, sx * 0.1], pv);   // tie string
    add(new THREE.OctahedronGeometry(0.014, 0), flat(0x8a7058), [sx * 0.018, -0.35, 0.03], null, pv);
    add(new THREE.BoxGeometry(0.03, 0.12, 0.05), flat(0x2b1e17), [sx * 0.085, 0.02, 0.06], [0, 0, sx * 0.1], head);  // hair under the hat
  }
  part(fuzz(new THREE.BoxGeometry(0.26, 0.22, 0.07, 2, 2, 1), 0.025), 'fur', [0, 0.06, -0.115], head);

  for (const [s, sx] of [['L', 1], ['R', -1]]) {
    const sh = joint('shoulder' + s, torso, sx * 0.15, 0.39, 0);
    part(new THREE.BoxGeometry(0.095, 0.29, 0.105), 'sleeve' + s, [sx * 0.012, -0.14, 0], sh, null, null, 'arm' + s);
    const el = joint('elbow' + s, sh, 0, -0.28, 0);
    part(new THREE.BoxGeometry(0.088, 0.22, 0.098), 'sleeve' + s, [sx * 0.012, -0.11, 0], el, null, null, 'arm' + s);
    part(fuzz(new THREE.BoxGeometry(0.11, 0.045, 0.12, 2, 1, 2), 0.012), 'fur', [sx * 0.012, -0.225, 0], el);
    part(new THREE.BoxGeometry(0.06, 0.085, 0.05), 'hand', [0, -0.29, 0.01], el);
    part(new THREE.BoxGeometry(0.022, 0.05, 0.022), 'hand', [-sx * 0.0 + sx * 0.03, -0.27, 0.035], el, null, [0.4, 0, 0]);   // thumb
    const hp = joint('hip' + s, hips, sx * 0.095, 0, 0);
    part(new THREE.BoxGeometry(0.15, 0.36, 0.16), 'coat', [0, -0.17, 0], hp, null, null, 'coatLow');
    part(fuzz(new THREE.BoxGeometry(0.165, 0.04, 0.175, 2, 1, 2), 0.01), 'fur', [0, -0.35, 0], hp);                 // fur trim at the hem
    const kn = joint('knee' + s, hp, 0, -0.4, 0);
    part(new THREE.BoxGeometry(0.1, 0.4, 0.105), 'jeans', [0, -0.2, 0], kn);
    add(new THREE.BoxGeometry(0.108, 0.03, 0.113), flat(0x3f5f86), [0, -0.37, 0], null, kn);                             // rolled denim cuff
    part(new THREE.BoxGeometry(0.1, 0.05, 0.24), 'slides', [0, -0.435, 0.05], kn);
    part(new THREE.BoxGeometry(0.09, 0.02, 0.07), 'hand', [0, -0.4, 0.12], kn);
  }
  // project each part's photo crop from the front over its part (or its group)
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
  }
  root.traverse(o => { if (o.isMesh) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });
  const arms = { L: { sh: J.shoulderL, el: J.elbowL }, R: { sh: J.shoulderR, el: J.elbowR } };
  return { root, J, arms, d: { upper: 0.28, hand: 0.3 }, flaps, triangles: tris };
}
