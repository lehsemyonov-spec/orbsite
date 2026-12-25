"""Слои снегиря для движения (acts.js): тело, крыло, ветка с рябиной. python3 tools/build-bird-layers.py -> assets/figures/act/bird.webp
Рисунок цельный, поэтому части вырезаются многоугольниками (доли рисунка); вместе слои дают исходную картинку. Нужен Pillow."""
import os
from PIL import Image, ImageChops, ImageDraw

ROOT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "assets", "figures")
WING = [[(.592, .232), (.640, .236), (.687, .256), (.742, .295), (.788, .355), (.816, .503), (.74, .508), (.668, .484), (.636, .459), (.596, .437), (.553, .375), (.553, .29), (.576, .25)]]
BRANCH = [[(.13, .55), (.26, .55), (.378, .600), (.378, .66), (.41, .69), (.41, .87), (.13, .87)], [(.468, .612), (.522, .618), (.522, .675), (.468, .665)], [(.594, .63), (.64, .63), (.74, .635), (.74, .70), (.594, .70)]]
im = Image.open(os.path.join(ROOT, "bird.webp")).convert("RGB")
W = im.width

def mask(polys):
    m = Image.new("L", im.size, 0)
    for p in polys:
        ImageDraw.Draw(m).polygon([(x * W, y * W) for x, y in p], fill=255)
    return m

wing, branch, black = mask(WING), mask(BRANCH), Image.new("RGB", im.size)
body = ImageChops.invert(ImageChops.lighter(wing, branch))
out = Image.new("RGB", (768, 2304))
for i, m in enumerate((body, wing, branch)):
    out.paste(Image.composite(im, black, m).resize((768, 768), Image.LANCZOS), (0, i * 768))
os.makedirs(os.path.join(ROOT, "act"), exist_ok=True)
out.save(os.path.join(ROOT, "act", "bird.webp"), quality=88)
