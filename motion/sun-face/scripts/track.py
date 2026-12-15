# track all frames → landmarks.npy (N, 478, 2) in frame pixels; NaN where no face
import sys, os, numpy as np, mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions
model, fdir, out = sys.argv[1:4]
opts = vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=model), running_mode=vision.RunningMode.VIDEO, num_faces=1)
lm = vision.FaceLandmarker.create_from_options(opts)
files = sorted(f for f in os.listdir(fdir) if f.endswith('.png'))
res = np.full((len(files), 478, 2), np.nan, np.float32)
for i, f in enumerate(files):
    im = mp.Image.create_from_file(os.path.join(fdir, f)); r = lm.detect_for_video(im, int(i * 1000 / 30))
    if r.face_landmarks: res[i] = [[l.x * im.width, l.y * im.height] for l in r.face_landmarks[0]]
np.save(out, res); print('tracked', int((~np.isnan(res[:, 0, 0])).sum()), 'of', len(files))
lm.close()
