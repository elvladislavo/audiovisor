// BRIEF — the normal-map sun-face video remade in the low-poly style of meow-kitten-lowpoly.
// SCAN (scan/prep.py → tex/*.png + sun-data.js): every frame's sun → a 128×156 nearest texture; the sun's silhouette
//   measured from its mask (disc radius + 12 rays: angle, length); his mouth openness per frame from the face tracking.
// MODEL (184 triangles, flat shaded): a jittered low-poly disc, 12 four-sided ray cones at the measured angles and a nose
//   bump, with the current frame projected from the front — so his tracked eyes, brows and mouth move on the sun.
// ANIMATE: texture follows the video frame by frame; the sun tips back and stretches a touch when his mouth opens,
//   the rays wave, handheld drift + slow push-in; 270×480 render, vertex snapping, ordered dither, nearest upscale.
import { ease, range, wiggle } from '/lib/motion.js';
import { PSX, psx } from '/assets/lowpoly-mc.js';
import { SUN } from '/assets/sun-data.js';

const PI = Math.PI, E = ease;
export const meta = { duration: SUN.frames / SUN.fps, fps: SUN.fps, background: '#8080ff' };
const [BW, BH] = SUN.shape.band, S = 2 / BW;
const X = px => (px - BW / 2) * S, Y = py => (BH / 2 - py) * S;

export async function setup({ THREE, renderer, scene, camera, width, height, asset }) {
  renderer.toneMapping = THREE.NoToneMapping;
  PSX.snap.value.set(width / 2, height / 2);
  camera.fov = 50; camera.near = 0.05; camera.far = 30; camera.updateProjectionMatrix();
  const tanV = Math.tan(THREE.MathUtils.degToRad(25)), DIST = 1.12 / (tanV * width / height);
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

  /* per-frame textures (128×156, nearest) */
  const loader = new THREE.TextureLoader();
  const TEX = await Promise.all(Array.from({ length: SUN.frames }, async (_, i) => {
    const t = await loader.loadAsync(asset(`tex/f${String(i).padStart(4, '0')}.png`));
    t.colorSpace = THREE.SRGBColorSpace; t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; return t; }));
  const mat = psx(new THREE.MeshLambertMaterial({ map: TEX[0], flatShading: true }));

  scene.background = new THREE.Color(0x8080ff);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd8d8ff, 2.6));
  const key = new THREE.DirectionalLight(0xffffff, 0.9); key.position.set(-1.5, 2, 4); scene.add(key);

  /* low-poly sun, every vertex projected from the front onto the frame */
  let sd = 5; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  const [cxp, cyp] = SUN.shape.center, C = V3(X(cxp), Y(cyp), 0), R = SUN.shape.disc * S;
  const sun = new THREE.Group(); sun.position.copy(C); scene.add(sun);
  const parts = [];
  const add = (geo, p, rot, scl) => { const m = new THREE.Mesh(geo, mat); m.position.set(...p); if (rot) m.rotation.set(...rot); if (scl) m.scale.set(...scl); sun.add(m); parts.push(m); return m; };
  { const g = new THREE.IcosahedronGeometry(1, 1), pa = g.attributes.position, mem = new Map();
    for (let i = 0; i < pa.count; i++) { const k = `${pa.getX(i).toFixed(3)},${pa.getY(i).toFixed(3)},${pa.getZ(i).toFixed(3)}`; if (!mem.has(k)) mem.set(k, 1 + (rnd() - 0.4) * 0.07);
      const f = mem.get(k); pa.setXYZ(i, pa.getX(i) * f, pa.getY(i) * f, pa.getZ(i) * f); }
    g.computeVertexNormals(); add(g, [0, 0, 0], null, [R * 1.04, R * 1.04, R * 0.38]); }
  const rays = SUN.shape.rays.map(([a, len], i) => {
    const L = (len - SUN.shape.disc * 0.8) * S, d = SUN.shape.disc * 0.8 * S + L / 2;
    const piv = new THREE.Group(); piv.rotation.z = a - PI / 2; sun.add(piv);
    const m = new THREE.Mesh(new THREE.ConeGeometry(0.115, L, 4), mat); m.position.set(0, d, 0); m.scale.z = 0.4; piv.add(m); parts.push(m);
    return { piv, a, ph: rnd() * 6 }; });
  add(new THREE.OctahedronGeometry(0.055, 0), [X(542) - C.x, Y(691) - C.y, R * 0.36], null, [0.9, 1.3, 0.9]);        // nose bump (sun nose ≈ band px 542, 691)
  sun.updateMatrixWorld(true);
  let tris = 0; const v = V3();
  for (const m of parts) { const g = m.geometry, pa = g.attributes.position, uv = new Float32Array(pa.count * 2);
    for (let i = 0; i < pa.count; i++) { v.fromBufferAttribute(pa, i).applyMatrix4(m.matrixWorld);
      uv[i * 2] = Math.min(1, Math.max(0, v.x / S / BW + 0.5)); uv[i * 2 + 1] = Math.min(1, Math.max(0, 0.5 + v.y / S / BH)); }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); tris += (g.index ? g.index.count : pa.count) / 3; }
  console.log(`[scene] low-poly sun: ${tris} triangles`);

  /* post: 270×480 nearest target → quantise + Bayer dither */
  const rt = new THREE.WebGLRenderTarget(width, height, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, samples: 0 });
  rt.texture.colorSpace = THREE.SRGBColorSpace;
  const postScene = new THREE.Scene(), postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: rt.texture }, levels: { value: 9.0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float levels; varying vec2 vUv;
      const float B[16] = float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
      void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb;
        c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));   // linear → sRGB (the target holds linear values)
        ivec2 p = ivec2(mod(gl_FragCoord.xy, 4.0));
        float d = (B[p.x + p.y * 4] + 0.5) / 16.0 - 0.5; c = floor(c * levels + 0.5 + d) / levels; gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0); }`,
    depthTest: false, depthWrite: false })));

  const mouthAt = t => { const f = t * SUN.fps, i = Math.min(SUN.frames - 2, Math.max(0, Math.floor(f))), k = Math.min(1, Math.max(0, f - i));
    return SUN.mouth[i] * (1 - k) + SUN.mouth[i + 1] * k; };
  return {
    update(t) {
      mat.map = TEX[Math.min(SUN.frames - 1, Math.max(0, Math.round(t * SUN.fps)))];
      const m = mouthAt(t);
      sun.rotation.set(-0.12 * m + Math.sin(t * 1.4) * 0.05, Math.sin(t * 0.8) * 0.14, Math.sin(t * 1.1) * 0.04);
      sun.scale.set(1 - 0.02 * m, 1 + 0.035 * m, 1);
      rays.forEach(r => { r.piv.rotation.z = r.a - PI / 2 + Math.sin(t * 2.2 + r.ph) * 0.05; });
      const push = E.inOutCubic(range(t, 0, meta.duration));
      camera.position.set(C.x + wiggle(t, 0.5, 1) * 0.03, C.y + wiggle(t, 0.45, 2) * 0.025, DIST * (1 - 0.08 * push));
      camera.lookAt(C.x + wiggle(t, 0.3, 3) * 0.01, C.y, 0); camera.updateMatrixWorld();
    },
    render() {
      renderer.setRenderTarget(rt); renderer.render(scene, camera);
      renderer.setRenderTarget(null); renderer.render(postScene, postCam);
    },
  };
}
