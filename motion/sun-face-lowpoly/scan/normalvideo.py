# normalvideo.py — the sun-face features video as a normal map, frame by frame (the "blue relief" look).
#   python3 normalvideo.py <features composite frames dir> <outdir>
# Height = the sun's plate + dome + the lit ridges of the features (as in maps.py, sharper settings);
# normal = its gradient, encoded RGB = (n * 0.5 + 0.5); everything outside the sun is flat (128, 128, 255).
import sys, os, numpy as np, cv2
src, out = sys.argv[1:3]; os.makedirs(out, exist_ok=True)
files = sorted(f for f in os.listdir(src) if f.endswith('.png'))
Y0, Y1 = 300, 1620
first = cv2.imread(os.path.join(src, files[0]))[Y0:Y1]
hsv = cv2.cvtColor(first, cv2.COLOR_BGR2HSV); L0 = cv2.cvtColor(first, cv2.COLOR_BGR2GRAY)
mask = (((L0 < 105) | ((hsv[..., 1] > 95) & (L0 < 170))) * 255).astype(np.uint8)
mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)); mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
n, lab, st, _ = cv2.connectedComponentsWithStats(mask); mask = np.where(lab == 1 + np.argmax(st[1:, cv2.CC_STAT_AREA]), 255, 0).astype(np.uint8)
inv = 255 - mask; n2, lab2, st2, _ = cv2.connectedComponentsWithStats(inv)
for k in range(1, n2):
    if st2[k, cv2.CC_STAT_AREA] < 4000: mask[lab2 == k] = 255
h, w = mask.shape; yy, xx = np.mgrid[0:h, 0:w]
dome = np.clip(1 - ((xx - w * 0.5) ** 2 + (yy - h * 0.515) ** 2) / (w * 0.36) ** 2, 0, 1) ** 0.6
plate = cv2.GaussianBlur(mask.astype(np.float32) / 255, (0, 0), 6)
for i, f in enumerate(files):
    im = cv2.imread(os.path.join(src, f))[Y0:Y1]
    L = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY).astype(np.float32) / 255
    relief = cv2.GaussianBlur(L, (0, 0), 2.2) - cv2.GaussianBlur(L, (0, 0), 22)
    hgt = np.clip(0.38 * plate + 0.42 * dome * plate + 1.6 * relief * plate, 0, 1).astype(np.float32)
    hs = cv2.GaussianBlur(hgt, (0, 0), 1.3)
    gx = cv2.Sobel(hs, cv2.CV_32F, 1, 0, ksize=3) * 7; gy = cv2.Sobel(hs, cv2.CV_32F, 0, 1, ksize=3) * 7
    nrm = np.dstack([-gx, gy, np.ones_like(gx)]); nrm /= np.linalg.norm(nrm, axis=2, keepdims=True)
    band = ((nrm * 0.5 + 0.5) * 255).astype(np.uint8)[..., ::-1]
    frame = np.empty((1920, 1080, 3), np.uint8); frame[:] = (255, 128, 128)          # flat normal (BGR)
    frame[Y0:Y1] = band
    cv2.imwrite(os.path.join(out, f'f{i:04d}.png'), frame)
print('normal frames', len(files))
