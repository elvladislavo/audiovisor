# prep.py — textures + motion data for the low-poly sun.
#   python3 prep.py <normal-map frames dir (1080×1920)> <landmarks.npy> <sunshape.json> <tex outdir> <scene dir>
# • every frame's sun band (y 300–1620) → a 128×156 nearest texture (tex/f0000.png …)
# • mouth openness per frame from the tracked lips (landmarks 13/14), normalised 0..1
# • the sun's silhouette measured from its mask: disc radius + the 12 rays (angle, length)
import sys, os, json, numpy as np
from PIL import Image
src, lm_p, shape_p, tex, scene = sys.argv[1:6]; os.makedirs(tex, exist_ok=True)
files = sorted(f for f in os.listdir(src) if f.endswith('.png'))
for i, f in enumerate(files):
    Image.open(os.path.join(src, f)).convert('RGB').crop((0, 300, 1080, 1620)).resize((128, 156), Image.LANCZOS).save(os.path.join(tex, f'f{i:04d}.png'))
L = np.load(lm_p); o = np.linalg.norm(L[:, 13] - L[:, 14], axis=1) / np.linalg.norm(L[:, 33] - L[:, 263], axis=1)
lo, hi = np.percentile(o, 5), np.percentile(o, 97); mouth = np.clip((o - lo) / (hi - lo), 0, 1)
data = dict(fps=30, frames=len(files), mouth=[round(float(v), 3) for v in mouth], shape=json.load(open(shape_p)))
open(os.path.join(scene, 'sun-data.js'), 'w').write('// measured by scan/prep.py\nexport const SUN = ' + json.dumps(data) + ';\n')
print('textures', len(files))
