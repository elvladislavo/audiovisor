import sys, numpy as np, mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions
model, *imgs = sys.argv[1:]
lm = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=model), num_faces=1))
for p in imgs:
    im = mp.Image.create_from_file(p); r = lm.detect(im)
    if not r.face_landmarks: print(p, 'NO FACE'); continue
    pts = np.array([[l.x * im.width, l.y * im.height] for l in r.face_landmarks[0]])
    print(p, 'face ok', len(pts), 'bbox', pts.min(0).round(), pts.max(0).round(), 'eyes', pts[33].round(), pts[263].round(), 'mouth', pts[13].round(), pts[14].round())
