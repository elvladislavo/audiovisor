# scan.py — cut the texture crops for her new look from the photo (IMG_5450: fur trapper hat, brown shearling coat,
# jeans, white slides). Each model part gets the crop of the matching region, projected from the front in scene.js.
#   python3 -I scan.py <photo> <outdir>
import sys, json
from PIL import Image, ImageOps
src, out = sys.argv[1], sys.argv[2]
im = ImageOps.exif_transpose(Image.open(src)).convert('RGB')
im = im.resize((1500, 2000), Image.LANCZOS) if im.size != (1500, 2000) else im
CROPS = {  # [x0, y0, x1, y1] in the 1500×2000 photo
  'head': [400, 10, 960, 860],        # hat, ear flaps and face
  'face': [535, 380, 855, 800],       # the face alone (for the front of the head)
  'coatUp': [345, 800, 1060, 1310],   # coat: shoulders to waist, fur collar
  'coatLow': [345, 1290, 1060, 1730], # coat skirt down to the knees
  'sleeveR': [345, 860, 520, 1560],   # her right arm (photo left)
  'sleeveL': [900, 860, 1065, 1540],  # her left arm (photo right)
  'hand': [880, 1505, 975, 1605],
  'jeans': [880, 1700, 1000, 1850],
  'slides': [955, 1830, 1080, 1960],
  'fur': [520, 60, 860, 300],         # a patch of hat fur
  'coat': [600, 1050, 800, 1250],     # plain suede
}
for k, box in CROPS.items(): im.crop(tuple(box)).resize((64, 64), Image.LANCZOS).save(f'{out}/{k}.png')
json.dump(dict(photo='IMG_5450 (1500×2000)', crops=CROPS), open(f'{out}/scan.json', 'w'), indent=1)
print('ok', len(CROPS), 'crops')
