// replay.js — play a Newton simulation (physics/sim_scene.py → newton-sim.json) inside the original motion scene.
// Symlink it into a scene folder as newton-replay.js and render that file instead of scene.js:
//   node .claude/skills/text-to-3d-motion/scripts/render.mjs motion/<scene>/newton-replay.js --width 270 --height 480 --out frames/
// Until `at` the scene plays exactly as authored. From `at` every simulated body is placed where Newton put it
// (world pose, original scale kept); bending ribbons follow their links; everything else (sets, camera, post) is untouched.
// If the simulation runs past the end of the original, the scene is held at its last frame around the physics.
import * as orig from '/assets/scene.js';

const SIM = await (await fetch('/assets/newton-sim.json')).json();
const ORIG_END = orig.meta?.duration ?? 5;
const SIM_END = SIM.end ?? SIM.at + (SIM.frames.length - 1) / SIM.fps;
const [SLOW, UNTIL] = SIM.slowmo || [1, null];
// scene time → physics time (slow motion: the scene clock ran SLOW × real time until UNTIL)
const simTime = t => UNTIL ? (Math.min(t, UNTIL) - SIM.at) * SLOW + Math.max(0, t - UNTIL) : (t - SIM.at) * SLOW;
export const meta = { ...(orig.meta || {}), duration: SIM.cut ? SIM_END : Math.max(ORIG_END, SIM_END) };   // cut: end with the sim

export async function setup(ctx) {
  const { THREE, scene } = ctx;
  const api = await orig.setup(ctx);
  const node = p => p.split('/').reduce((o, i) => o?.children[+i], scene);
  const keys = SIM.bodies.map((k, i) => ({ k, i })).filter(e => !e.k.includes('#'))
    .sort((a, b) => a.k.split('/').length - b.k.split('/').length);           // parents before children

  // the pose at `at`: world scales to keep, ribbon vertices and fringes relative to their links
  api.update?.(SIM.at); scene.updateMatrixWorld(true);
  const scale0 = {}; for (const { k } of keys) { const o = node(k); if (o) scale0[k] = o.getWorldScale(new THREE.Vector3()); }
  const linkM = (fr, i) => { const b = SIM.frames[fr][i];
    return new THREE.Matrix4().compose(new THREE.Vector3(b[0], b[1], b[2]), new THREE.Quaternion(b[3], b[4], b[5], b[6]), new THREE.Vector3(1, 1, 1)); };
  const ribbons = Object.entries(SIM.ribbons || {}).map(([path, r]) => {
    const v = r.verts, n = v.length / 3, sections = n / 2, link = [];
    for (let s = 0; s < sections; s++) link.push(r.links.findIndex((l, j) => s < l.sections[1] || j === r.links.length - 1));
    const ids = r.links.map(l => SIM.bodies.indexOf(l.key));
    const off = [];
    for (let i = 0; i < n; i++) {
      const L = ids[link[i >> 1]], inv = linkM(0, L).invert();
      off.push(new THREE.Vector3(v[3 * i], v[3 * i + 1], v[3 * i + 2]).applyMatrix4(inv));
    }
    return { mesh: node(path), ids, link, off };
  });
  const followers = Object.entries(SIM.followers || {}).map(([path, rib]) => {
    const o = node(path), r = ribbons.find((_, j) => Object.keys(SIM.ribbons)[j] === rib); if (!o || !r) return null;
    const w = o.matrixWorld.clone(), p = new THREE.Vector3().setFromMatrixPosition(w);
    const ends = [r.ids[0], r.ids[r.ids.length - 1]];
    const d = ends.map(id => p.distanceTo(new THREE.Vector3().setFromMatrixPosition(linkM(0, id))));
    const id = d[0] <= d[1] ? ends[0] : ends[1];
    // the far end of the last link is its origin + length; attach to whichever frame is closer — offsets absorb the rest
    return { o, id, off: linkM(0, id).invert().multiply(w) };
  }).filter(Boolean);

  const balls = (SIM.throws || []).map(th => {           // thrown balls only exist in the simulation
    const g = new THREE.SphereGeometry(th.radius, 12, 8);
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: th.color, flatShading: true }));
    m.castShadow = true; m.visible = false; scene.add(m); return { m, idx: SIM.bodies.indexOf(th.key) };
  });
  const P = new THREE.Vector3(), Q = new THREE.Quaternion(), Qb = new THREE.Quaternion(), W = new THREE.Matrix4(), L = new THREE.Matrix4();
  const lerpPose = (i, j, k, idx) => { const a = SIM.frames[i][idx], b = SIM.frames[j][idx];
    P.set(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k);
    Q.set(a[3], a[4], a[5], a[6]); Qb.set(b[3], b[4], b[5], b[6]); Q.slerp(Qb, k); };
  const place = (o, m) => { o.parent.updateWorldMatrix(true, false); L.copy(o.parent.matrixWorld).invert().multiply(m);
    L.decompose(o.position, o.quaternion, o.scale); o.updateMatrixWorld(true); };

  return {
    camera: api?.camera,
    update(t) {
      api.update?.(Math.min(t, ORIG_END));
      for (const b of balls) b.m.visible = t >= SIM.at;
      if (t < SIM.at) return;
      const ft = Math.min(SIM.frames.length - 1, simTime(t) * SIM.fps), i = Math.floor(ft), j = Math.min(SIM.frames.length - 1, i + 1), k = ft - i;
      scene.updateMatrixWorld(true);
      for (const { k: key, i: idx } of keys) {
        const o = node(key); if (!o || !scale0[key]) continue;
        lerpPose(i, j, k, idx); place(o, W.compose(P, Q, scale0[key]));
      }
      const linkNow = id => { lerpPose(i, j, k, id); return new THREE.Matrix4().compose(P.clone(), Q.clone(), new THREE.Vector3(1, 1, 1)); };
      for (const r of ribbons) {
        if (!r.mesh) continue;
        const mats = r.ids.map(linkNow); r.mesh.updateMatrixWorld(true);
        const inv = r.mesh.matrixWorld.clone().invert(), pa = r.mesh.geometry.attributes.position, v = new THREE.Vector3();
        for (let n = 0; n < pa.count; n++) { v.copy(r.off[n]).applyMatrix4(mats[r.link[n >> 1]]).applyMatrix4(inv); pa.setXYZ(n, v.x, v.y, v.z); }
        pa.needsUpdate = true; r.mesh.geometry.computeVertexNormals();
      }
      for (const fw of followers) place(fw.o, linkNow(fw.id).multiply(fw.off));
      for (const b of balls) { lerpPose(i, j, k, b.idx); b.m.position.copy(P); b.m.quaternion.copy(Q); }
    },
    render: api?.render ? t => api.render(Math.min(t, ORIG_END)) : undefined,
  };
}
