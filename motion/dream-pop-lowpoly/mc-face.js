// mc-face.js — "MC face": the low-poly MC with his real face from the selfie IMG_5075 (scan/scan.py → tex/mc*.png).
// Built on lowpoly-mc.js (same joints, coat, tie, trousers, red crocs) with:
//   • the photo face (fringe to the bottom of the beard) on the front of a slightly taller head, no shades
//   • photo curls on the hair blocks, plus loose curl clumps over the top, sides and the mullet
//   • ears, a neck, a raised coat collar, lapels, a pocket square, thumbs and crepe soles (the detailed version)
//
//   import { buildMCFace } from '/assets/mc-face.js';
//   const mc = await buildMCFace({ THREE, load: name => texture });  mc.root  mc.J  mc.arms  mc.d  mc.setPose(p)
import { buildLowPolyMC, psx } from '/assets/lowpoly-mc.js';

export async function buildMCFace({ THREE, load }) {
  const PI = Math.PI;
  const mc = buildLowPolyMC(), { J, M } = mc;
  const T = {}; for (const k of ['mcface', 'mchair', 'mchairside', 'mcskin']) T[k] = await load(k);
  const lam = (t, side) => psx(new THREE.MeshLambertMaterial({ map: t, flatShading: true, side: side || THREE.FrontSide }));
  const flat = c => psx(new THREE.MeshLambertMaterial({ color: c, flatShading: true }));
  const add = (parent, geo, mat, p, rot, scl) => { const m = new THREE.Mesh(geo, mat); m.position.set(...p); if (rot) m.rotation.set(...rot);
    if (scl) m.scale.set(...scl); m.castShadow = m.receiveShadow = true; parent.add(m); return m; };
  const FACE = lam(T.mcface), HAIR = lam(T.mchair), SIDE = lam(T.mchairside), SKIN = lam(T.mcskin);

  // rebuild the head: drop the painted face, the shades and the old hair blocks
  const head = J.head;
  for (const o of [...head.children]) head.remove(o);
  add(head, new THREE.BoxGeometry(0.26, 0.335, 0.27), [SKIN, SKIN, HAIR, SKIN, FACE, HAIR], [0, 0.17, 0.01]);   // photo face on the front
  add(head, new THREE.BoxGeometry(0.31, 0.09, 0.31), HAIR, [0, 0.355, -0.01]);                                  // curly top
  add(head, new THREE.BoxGeometry(0.31, 0.42, 0.1), HAIR, [0, 0.12, -0.15]);                                    // mullet down the back
  for (const sx of [1, -1]) {
    add(head, new THREE.BoxGeometry(0.05, 0.3, 0.2), SIDE, [sx * 0.155, 0.17, -0.04]);                          // curls over the ears
    add(head, new THREE.BoxGeometry(0.03, 0.06, 0.04), SKIN, [sx * 0.135, 0.15, 0.06]);                         // ear lobes peeking out
  }
  // loose curl clumps: the volume of the photo's hair
  let sd = 21; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  const clumps = [[0, 0.4, 0.06], [0.1, 0.39, 0.0], [-0.1, 0.4, 0.02], [0.05, 0.41, -0.09], [-0.06, 0.4, -0.12], [0.15, 0.32, 0.05],
    [-0.15, 0.33, 0.04], [0.16, 0.05, -0.1], [-0.16, 0.04, -0.1], [0.1, -0.04, -0.17], [-0.1, -0.05, -0.17], [0, -0.07, -0.18],
    [0.17, 0.24, -0.1], [-0.17, 0.22, -0.1], [0.08, 0.36, 0.12], [-0.08, 0.37, 0.12]];
  for (const [x, y, z] of clumps) add(head, new THREE.IcosahedronGeometry(0.045 + r() * 0.02, 0), HAIR, [x, y, z], [r() * 3, r() * 3, 0]);
  head.scale.setScalar(0.84);                                                                                    // smaller head (scales about the neck)
  // neck
  add(J.torso, new THREE.BoxGeometry(0.12, 0.08, 0.12), SKIN, [0, 0.64, 0]);

  // detail on the coat: raised collar, lapels over the chest, pocket square, buttons standing out
  const COAT = M.coat, DARK = flat(0x7c6a50);
  add(J.torso, new THREE.BoxGeometry(0.34, 0.08, 0.06), COAT, [0, 0.6, -0.1], [-0.2, 0, 0]);
  for (const sx of [1, -1]) {
    add(J.torso, new THREE.BoxGeometry(0.075, 0.3, 0.02), COAT, [sx * 0.095, 0.44, 0.13], [0.05, 0, sx * 0.32]);
    add(J.torso, new THREE.BoxGeometry(0.03, 0.3, 0.012), DARK, [sx * 0.135, 0.44, 0.125], [0.05, 0, sx * 0.32]);
  }
  add(J.torso, new THREE.BoxGeometry(0.06, 0.035, 0.012), flat(0xf4f1ea), [0.15, 0.43, 0.13], [0, 0, 0.12]);
  for (const [x, y] of [[0.075, 0.16], [-0.075, 0.16], [0.075, 0.05], [-0.075, 0.05]])
    add(J.torso, new THREE.BoxGeometry(0.028, 0.028, 0.012), flat(0x2a2018), [x, y, 0.13]);
  // thumbs and crepe soles
  for (const s of ['L', 'R']) {
    const sx = s === 'L' ? 1 : -1;
    add(J['elbow' + s], new THREE.BoxGeometry(0.03, 0.06, 0.035), SKIN, [-sx * 0.0 + sx * 0.045, -0.29, 0.03], [0.3, 0, 0]);
    add(J['knee' + s], new THREE.BoxGeometry(0.15, 0.025, 0.29), flat(0xd8d2c2), [0, -0.49, 0.05]);
  }
  let tris = 0; mc.root.traverse(o => { if (o.isMesh) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });
  const arms = { L: { sh: J.shoulderL, el: J.elbowL }, R: { sh: J.shoulderR, el: J.elbowR } };
  return { ...mc, arms, d: { upper: 0.3, hand: 0.31 }, triangles: tris };
}
