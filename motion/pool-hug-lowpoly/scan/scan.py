# scan.py — texture crops for the pool scene.
#   python3 -I scan.py <pool photo IMG_5537> <postcard photo IMG_5470> <outdir>
# The player is projected from his photo; the hugger is painted by code in scene.js after the postcard (curly brown
# mullet, black beard, striped crop top, neckerchief, white shorts), with a few colours sampled from it here.
import sys, json
from PIL import Image, ImageOps
pool, card, out = sys.argv[1:4]
A = ImageOps.exif_transpose(Image.open(pool)).convert('RGB')          # 1280×960
B = ImageOps.exif_transpose(Image.open(card)).convert('RGB')          # 1512×2016
CROPS = {  # [x0, y0, x1, y1]
  'face': (A, [540, 300, 668, 445]),        # his face, looking down the cue
  'hair': (A, [522, 262, 672, 330]),        # blond-brown mop
  'sweater': (A, [660, 270, 940, 500]),     # navy knit
  'sleeve': (A, [470, 440, 640, 560]),      # the arm along the cue
  'trousers': (A, [880, 410, 960, 550]),    # beige
  'hand': (A, [335, 572, 395, 628]),
  'felt': (A, [450, 700, 750, 800]),        # table cloth
  'rail': (A, [500, 860, 900, 920]),        # mahogany rail
  'chair': (A, [920, 470, 1060, 560]),      # red armchair
  'shade': (A, [860, 100, 920, 160]),       # red lamp shade
  'curls': (B, [690, 690, 860, 780]),       # the hugger's curly brown hair
  'beard': (B, [700, 830, 800, 900]),
  'skin': (B, [585, 1185, 640, 1260]),
  'shorts': (B, [700, 1320, 860, 1440]),
  'stripes': (B, [700, 1000, 900, 1150]),
}
for k, (im, box) in CROPS.items(): im.crop(tuple(box)).resize((64, 64), Image.LANCZOS).save(f'{out}/{k}.png')
json.dump({k: box for k, (_, box) in CROPS.items()}, open(f'{out}/scan.json', 'w'), indent=1)
print('ok', len(CROPS), 'crops')
