# face_badge.py — his face from the front (badge photo IMG_3396), replacing the side-on crop from the pool photo.
#   python3 -I face_badge.py <badge photo> <outdir>
# The photo is stored sideways; the card edge clips the right of his face, so the left half is mirrored over it.
import sys
from PIL import Image, ImageOps
src, out = sys.argv[1:3]
im = ImageOps.exif_transpose(Image.open(src)).convert('RGB').rotate(90, expand=True)     # → 2016×1512, upright
NOSE_X, HALF, TOP, BOTTOM = 1540, 360, 230, 1010
left = im.crop((NOSE_X - HALF, TOP, NOSE_X, BOTTOM))
face = Image.new('RGB', (2 * HALF, BOTTOM - TOP)); face.paste(left, (0, 0)); face.paste(ImageOps.mirror(left), (HALF, 0))
face = face.resize((64, 64), Image.LANCZOS)
skin = face.getpixel((32, 44))                                    # cheek colour; the card's blue at the jaw corners → skin
face.putdata([skin if p[2] > p[0] + 25 else p for p in face.get_flattened_data()])
face.save(f'{out}/face.png')
print('ok face.png')
