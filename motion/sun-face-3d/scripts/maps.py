# maps.py — per-frame colour / height / normal maps for the 3D sun relief, from the features-only composite frames.
#   python3 maps.py <composite frames dir> <outdir>
import sys, os, numpy as np, cv2
src, out = sys.argv[1:3]; os.makedirs(out, exist_ok=True)
files = sorted(f for f in os.listdir(src) if f.endswith('.png'))
Y0, Y1 = 300, 1620                                            # the sun's band in the 1080×1920 composite
first = cv2.imread(os.path.join(src, files[0]))[Y0:Y1]
hsv = cv2.cvtColor(first, cv2.COLOR_BGR2HSV); L0 = cv2.cvtColor(first, cv2.COLOR_BGR2GRAY)
bronze = (L0 < 105) | ((hsv[..., 1] > 95) & (L0 < 170))          # dark / saturated bronze; the wall and its soft shadow are pale and grey
mask = bronze.astype(np.uint8) * 255
mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)); mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
n, lab, stats, _ = cv2.connectedComponentsWithStats(mask); big = 1 + np.argmax(stats[1:, cv2.CC_STAT_AREA]); mask = np.where(lab == big, 255, 0).astype(np.uint8)
inv = 255 - mask; n2, lab2, st2, _ = cv2.connectedComponentsWithStats(inv)
for k in range(1, n2):
    if st2[k, cv2.CC_STAT_AREA] < 4000: mask[lab2 == k] = 255                # fill holes inside the bronze
cv2.imwrite(os.path.join(out, 'alpha.png'), cv2.resize(mask, (512, 626)))
h, w = mask.shape
yy, xx = np.mgrid[0:h, 0:w]; cx, cy, r = w * 0.5, h * 0.515, w * 0.36
dome = np.clip(1 - ((xx - cx) ** 2 + (yy - cy) ** 2) / r ** 2, 0, 1) ** 0.6
plate = cv2.GaussianBlur(mask.astype(np.float32) / 255, (0, 0), 6)            # rounded rim on rays + disc
for i, f in enumerate(files):
    im = cv2.imread(os.path.join(src, f))[Y0:Y1]
    L = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY).astype(np.float32) / 255
    relief = cv2.GaussianBlur(L, (0, 0), 4.0) - cv2.GaussianBlur(L, (0, 0), 24)   # bright = raised (lit ridges of eyes, nose, lips)
    hgt = np.clip(0.38 * plate + 0.42 * dome * plate + 1.6 * relief * plate, 0, 1)
    hs = cv2.GaussianBlur(hgt.astype(np.float32), (0, 0), 1.8)
    gx = cv2.Sobel(hs, cv2.CV_32F, 1, 0, ksize=3) * 4; gy = cv2.Sobel(hs, cv2.CV_32F, 0, 1, ksize=3) * 4
    nrm = np.dstack([-gx, gy, np.ones_like(gx)]); nrm /= np.linalg.norm(nrm, axis=2, keepdims=True)
    nrm8 = ((nrm * 0.5 + 0.5) * 255).astype(np.uint8)[..., ::-1]               # RGB → BGR for cv2
    cv2.imwrite(os.path.join(out, f'c{i:04d}.jpg'), cv2.resize(im, (1024, 1252), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 90])
    cv2.imwrite(os.path.join(out, f'h{i:04d}.png'), cv2.resize((hgt * 255).astype(np.uint8), (512, 626), interpolation=cv2.INTER_AREA))
    cv2.imwrite(os.path.join(out, f'n{i:04d}.jpg'), cv2.resize(nrm8, (512, 626), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 92])
print('maps', len(files))
