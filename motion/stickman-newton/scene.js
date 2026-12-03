// BRIEF — "Newton stairs": physics, not keyframes. The MC (website costume) stands on a landing, a heavy ball
// hits his back and he tumbles down eight steps. Every joint rotation comes from an NVIDIA Newton simulation
// (physics/sim_stairs.py → trajectory.json); this scene only plays it back on the toon model and frames it.
//
// Re-simulate:  python physics/sim_stairs.py --costume website      (or --costume base)
// Render:       node .claude/skills/text-to-3d-motion/scripts/render.mjs motion/stickman-newton/scene.js --width 1080 --height 1920 --out newton-stairs.mp4
import { buildStickman, JOINTS } from '/assets/stickman.js';
import { dressUp } from '/assets/costume.js';

const HOLD = 0.6;                                     // still beat before the sim starts
export const meta = { duration: 7.2, fps: 30, background: '#efe6f6' };

export async function setup({ THREE, renderer, scene, camera, width, height, asset }) {
  const traj = await (await fetch(asset('trajectory.json'))).json();
  const N = traj.frames.length, simT = t => Math.min(N - 1, Math.max(0, (t - HOLD) * traj.fps));
  console.log(`[scene] trajectory: ${N} frames @ ${traj.fps} fps, costume ${traj.costume}`);

  camera.fov = height > width ? 55 : 38; camera.near = 0.05; camera.far = 200; camera.updateProjectionMatrix();
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene.fog = new THREE.Fog(0xf6e6ee, 16, 45);
  scene.add(new THREE.HemisphereLight(0xfff5f0, 0xb9a6d6, 1.5));
  const sun = new THREE.DirectionalLight(0xfff0dd, 2.0); sun.position.set(6, 9, 5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 30 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
  sun.target.position.set(0, 0.5, 0.6); scene.add(sun, sun.target);
  const rim = new THREE.DirectionalLight(0xd8c8ff, 0.8); rim.position.set(-3, 4, -6); scene.add(rim);

  /* ── character: same model + costume the other scenes use ── */
  const man = buildStickman({ seed: 7 });
  if (traj.costume !== 'base') dressUp(man);
  scene.add(man.system);
  const { ramp, outlineMat } = man;
  const toon = c => new THREE.MeshToonMaterial({ color: c, gradientMap: ramp });

  /* ── static world from the sim: landing + steps (same boxes Newton collided with) ── */
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), toon(0xe7d9ef));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  traj.static.forEach((s, i) => {
    const g = new THREE.BoxGeometry(s.half[0] * 2, s.half[1] * 2, s.half[2] * 2);
    const m = new THREE.Mesh(g, toon(i % 2 ? 0xffffff : 0xf4eefa)); m.position.set(...s.pos);
    m.castShadow = m.receiveShadow = true; m.add(new THREE.Mesh(g, outlineMat)); scene.add(m);
    const nose = new THREE.Mesh(new THREE.BoxGeometry(s.half[0] * 2 + 0.002, 0.025, 0.03), toon(0x8b6fc0));   // step nosing
    nose.position.set(s.pos[0], s.pos[1] * 2 - 0.012, s.pos[2] + s.half[2] - 0.015); scene.add(nose);
  });
  const ballGeo = new THREE.SphereGeometry(traj.ball.radius, 32, 20);
  const ball = new THREE.Mesh(ballGeo, toon(0xff5a3c)); ball.castShadow = true; ball.add(new THREE.Mesh(ballGeo, outlineMat));
  const band = new THREE.Mesh(new THREE.TorusGeometry(traj.ball.radius * 1.002, 0.018, 8, 48), toon(0xffffff)); ball.add(band);
  scene.add(ball);

  /* ── playback: interpolate between sim frames (lerp hips position, slerp every rotation) ── */
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
  const pose = (obj, A, B, k, withPos) => {
    const o = withPos ? 3 : 0;
    qa.set(A[o], A[o + 1], A[o + 2], A[o + 3]); qb.set(B[o], B[o + 1], B[o + 2], B[o + 3]);
    obj.quaternion.slerpQuaternions(qa, qb, k);
    if (withPos) obj.position.set(A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k, A[2] + (B[2] - A[2]) * k);
  };

  /* ── camera: 3/4 side view that follows a smoothed hips path (precomputed, so t stays pure) ── */
  const track = []; let sx = 0, sy = 0, sz = 0;
  traj.frames.forEach((f, i) => { const a = i ? 0.08 : 1; sx += (f.hips[0] - sx) * a; sy += (f.hips[1] - sy) * a; sz += (f.hips[2] - sz) * a; track.push([sx, sy, sz]); });
  const portrait = height > width;

  return {
    update(t) {
      const ft = simT(t), i = Math.floor(ft), j = Math.min(N - 1, i + 1), k = ft - i;
      const A = traj.frames[i], B = traj.frames[j];
      pose(man.J.hips, A.hips, B.hips, k, true);
      for (const name of JOINTS) if (name !== 'hips') pose(man.J[name], A[name], B[name], k, false);
      pose(ball, traj.ball.frames[i], traj.ball.frames[j], k, true);

      const c = track[i], d = track[j], tx = c[0] + (d[0] - c[0]) * k, ty = c[1] + (d[1] - c[1]) * k, tz = c[2] + (d[2] - c[2]) * k;
      const dist = portrait ? 5.0 : 4.4;
      camera.position.set(tx + dist * 0.6, ty + 1.1, tz + dist * 0.8);
      camera.lookAt(tx, ty - (portrait ? 0.25 : 0.1), tz);
    },
  };
}
