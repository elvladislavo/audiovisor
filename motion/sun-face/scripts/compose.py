# compose.py — his tracked face cut out and laid onto the sun sculpture, recoloured with the sun's patina.
#   python3 compose.py <sun.jpg> <frames dir> <landmarks.npy> <variant: patina|sculpt|features> <out dir> [frame indices… | all]
import sys, os, numpy as np, cv2
sun_p, fdir, lm_p, variant, out = sys.argv[1:6]
which = sys.argv[6:] or ['all']
K = 0.5                                                      # work at half the sun photo's size
sun = cv2.imread(sun_p); sun = cv2.resize(sun, None, fx=K, fy=K, interpolation=cv2.INTER_AREA).astype(np.float32)
H, W = sun.shape[:2]
L = np.load(lm_p); N = len(L)
files = sorted(f for f in os.listdir(fdir) if f.endswith('.png'))

# sun anchors (measured on the photo, full-res px) → half-res
S_EYE_A, S_EYE_B, S_MID = np.array([1063, 1024]) * K, np.array([1624, 1017]) * K, np.array([1317, 1297]) * K
OVAL = [10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109]
FEAT = {
  'eyeA': [70,63,105,66,107,46,53,52,65,55,33,7,163,144,145,153,154,155,133,173,157,158,159,160,161,246],
  'eyeB': [336,296,334,293,300,276,283,282,295,285,263,249,390,373,374,380,381,382,362,398,384,385,386,387,388,466],
  'nose': [168,6,197,195,5,4,1,19,94,2,98,327,129,358,64,294,48,278],
  'mouth': [61,146,91,181,84,17,314,405,321,375,291,409,270,269,267,0,37,39,40,185,164,18,200],
}

def anchors(p):
    a, b = p[468:473].mean(0), p[473:478].mean(0)
    if a[0] > b[0]: a, b = b, a
    return np.array([a, b, (p[1] + p[0]) / 2], np.float32)
A = np.array([anchors(p) for p in L])
# temporal smoothing of the anchors (removes jitter, keeps head motion)
Ak = A.copy()
for i in range(N): lo, hi = max(0, i - 2), min(N, i + 3); Ak[i] = A[lo:hi].mean(0)
DST = np.array([S_EYE_A, S_EYE_B, S_MID], np.float32)

# patina gradient map from the sun's face: brightness quantile → the sun's average colour at that brightness
sunL = cv2.cvtColor(sun.astype(np.uint8), cv2.COLOR_BGR2GRAY).astype(np.float32)
yy, xx = np.mgrid[0:H, 0:W]; disc = ((xx - 1300 * K) ** 2 + (yy - 1080 * K) ** 2) < (600 * K) ** 2
vals, cols = sunL[disc], sun[disc]; order = np.argsort(vals); nq = 256
LUT = np.array([cols[order[int(i * len(order) / nq):int((i + 1) * len(order) / nq)]].mean(0) for i in range(nq)], np.float32)
detail = sunL - cv2.GaussianBlur(sunL, (0, 0), 3)                 # the sun's grain / patina speckle
shade = cv2.GaussianBlur(sunL, (0, 0), 40); shade = shade / shade[disc].mean()
clahe = cv2.createCLAHE(clipLimit=2.5, tileGridSize=(8, 8))

def frame(i):
    img = cv2.imread(os.path.join(fdir, files[i]))
    M = cv2.getAffineTransform(Ak[i], DST)
    warped = cv2.warpAffine(img, M, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    pts = cv2.transform(L[i][None].astype(np.float32), M)[0]
    # mask: the face oval, or only the tracked features
    m = np.zeros((H, W), np.float32)
    if variant == 'features':
        for k, idx in FEAT.items():
            hull = cv2.convexHull(pts[idx].astype(np.int32)); c = hull.reshape(-1, 2).mean(0)
            hull = ((hull.reshape(-1, 2) - c) * (1.35 if k != 'mouth' else 1.25) + c).astype(np.int32)
            cv2.fillConvexPoly(m, hull, 1.0)
        m = cv2.GaussianBlur(m, (0, 0), 9)
    else:
        cv2.fillPoly(m, [pts[OVAL].astype(np.int32)], 1.0); m = cv2.erode(m, np.ones((9, 9), np.uint8)); m = cv2.GaussianBlur(m, (0, 0), 12)
    # recolour: local contrast → rank within the mask (histogram match to the sun) → patina gradient map, plus the sun's grain
    g = clahe.apply(cv2.cvtColor(warped, cv2.COLOR_BGR2GRAY)).astype(np.float32)
    sel = m > 0.5; ref = np.sort(g[sel]) if sel.any() else np.sort(g.ravel())
    q = np.searchsorted(ref, g) / max(1, len(ref) - 1)
    q = np.clip(q + detail / 255 * 1.6, 0, 1)
    face = LUT[np.clip((q * (nq - 1)).astype(int), 0, nq - 1)]
    if variant == 'sculpt': face = face * np.clip(0.55 + 0.45 * shade, 0.4, 1.4)[..., None]
    return np.clip(sun * (1 - m[..., None]) + face * m[..., None], 0, 255).astype(np.uint8)

def to_portrait(img):                                        # 1080×1920: the sun across the width, the wall extended above/below
    img = img[:, int(330 * K):int(2270 * K)]                  # crop in on the sun so it fills the width
    s = 1080 / img.shape[1]; im = cv2.resize(img, (1080, int(img.shape[0] * s)), interpolation=cv2.INTER_AREA)
    pad = (1920 - im.shape[0]) // 2
    top = cv2.resize(im[:40], (1080, pad)); bot = cv2.resize(im[-40:], (1080, 1920 - im.shape[0] - pad))
    top = cv2.GaussianBlur(top, (0, 0), 25); bot = cv2.GaussianBlur(bot, (0, 0), 25)
    return np.vstack([top, im, bot])

os.makedirs(out, exist_ok=True)
idx = range(N) if which == ['all'] else [int(x) for x in which]
for i in idx: cv2.imwrite(os.path.join(out, f'f{i:04d}.png'), to_portrait(frame(i)))
print('done', variant, len(list(idx)))
