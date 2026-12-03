"""scan.py — crops from IMG_5075 (selfie) for the MC face model: face front, curly hair, skin, orange tee."""
from PIL import Image, ImageOps
import os
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, "..", "tex")
im = ImageOps.exif_transpose(Image.open(os.path.join(HERE, "IMG_5075.jpg"))).convert("RGB")   # 1932 × 2576
def crop(box, size, name):
    im.crop(box).resize(size, Image.LANCZOS).save(os.path.join(OUT, name + ".png"))
crop((570, 980, 1350, 1980), (100, 128), "mcface")        # fringe to the bottom of the beard, ear to ear
crop((880, 660, 1300, 900), (64, 64), "mchair")           # the curls on top
crop((420, 1150, 600, 1550), (32, 64), "mchairside")      # the curls over the ears
crop((780, 2080, 1100, 2240), (32, 32), "mcskin")         # neck skin
crop((1300, 2300, 1700, 2500), (32, 32), "mctee")         # the orange tee
