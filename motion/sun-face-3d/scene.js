// BRIEF — video 3 of sun-face (features only: his tracked eyes, brows, nose and mouth on the bronze sun) remade in 3D.
// Every frame of that video becomes a relief: scripts/maps.py turns it into a colour map, a height map (the sun's plate
// and dome + the lit ridges of the features, so his eyes, nose and lips stand out of the metal) and a normal map, plus
// one alpha mask cut to the sun's silhouette. Here they drive a displaced, metallic plate in front of a wall.
// The plate is lit by a key light that sweeps across (so the features cast moving shadows) while the camera orbits
// slowly from one side to the other. 10.07 s, 30 fps, his original audio laid back on.
// Maps: python3 scripts/maps.py <sun-face features frames> maps/   (maps/ is generated, not committed)
// Render: render.mjs motion/sun-face-3d/scene.js --width 1080 --height 1920 --out frames/   (update() loads each frame's maps)
import { ease, range, wiggle } from '/lib/motion.js';

const E = ease, lerp = (a, b, k) => a + (b - a) * k;
const NF = 302, FPS = 30;
export const meta = { duration: NF / FPS, fps: FPS, background: '#e6ddd2' };

export async function setup({ THREE, renderer, scene, camera, width, height, asset }) {
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  camera.fov = 38; camera.near = 0.05; camera.far = 50; camera.updateProjectionMatrix();
  const { RoomEnvironment } = await import('three/addons/environments/RoomEnvironment.js');
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.55;
  scene.background = new THREE.Color(0xe6ddd2);

  const loader = new THREE.TextureLoader();
  const load = async (p, srgb) => { const t = await loader.loadAsync(asset(p)); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  const alpha = await load('maps/alpha.png');

  /* wall behind, catching the sculpture's shadow */
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(9, 12), new THREE.MeshStandardMaterial({ color: 0xe9e0d5, roughness: 0.95 }));
  wall.position.z = -0.06; wall.receiveShadow = true; scene.add(wall);

  /* the relief: 1024×1252 maps → a 2 × 2.445 plate, 256 × 313 segments, displaced toward the viewer */
  const W = 2, H = W * 1252 / 1024;
  const mat = new THREE.MeshStandardMaterial({ alphaMap: alpha, alphaTest: 0.5, metalness: 0.55, roughness: 0.42, displacementScale: 0.2,
    normalScale: new THREE.Vector2(1.3, 1.3), side: THREE.DoubleSide });
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(W, H, 256, 313), mat); plate.castShadow = true; plate.receiveShadow = true; scene.add(plate);
  let cur = -1;
  async function useFrame(i) {
    if (i === cur) return;
    const n = String(i).padStart(4, '0');
    const [c, h, nm] = await Promise.all([load(`maps/c${n}.jpg`, true), load(`maps/h${n}.png`), load(`maps/n${n}.jpg`)]);
    for (const k of ['map', 'displacementMap', 'normalMap']) mat[k]?.dispose();
    mat.map = c; mat.displacementMap = h; mat.normalMap = nm; mat.needsUpdate = true; cur = i;
  }
  await useFrame(0);

  /* light: warm key sweeping across, soft fill */
  scene.add(new THREE.HemisphereLight(0xfff4e6, 0x8a7a68, 0.9));
  const key = new THREE.DirectionalLight(0xfff0d8, 2.6); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2, near: 0.5, far: 12 }); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.01;
  scene.add(key, key.target);

  const look = new THREE.Vector3(0, 0.02, 0);
  return {
    async update(t) {
      await useFrame(Math.min(NF - 1, Math.max(0, Math.round(t * FPS))));
      const k = E.inOutCubic(range(t, 0, NF / FPS));
      const yaw = lerp(-0.4, 0.4, k), pitch = lerp(0.12, -0.06, k), dist = lerp(6.1, 5.5, k);
      camera.position.set(Math.sin(yaw) * dist + wiggle(t, 0.4, 1) * 0.02, Math.sin(pitch) * dist + wiggle(t, 0.35, 2) * 0.02, Math.cos(yaw) * dist);
      camera.lookAt(look); camera.updateMatrixWorld();
      const sweep = lerp(-1, 1, E.inOutQuad(range(t, 0, NF / FPS)));
      key.position.set(sweep * 3.2, 2.4, 3.0); key.target.position.set(0, 0, 0);
    },
  };
}
