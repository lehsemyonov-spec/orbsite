"""Маленькие картинки фигурок для меню: линии толще, чёрный фон убран.
python3 tools/build-thumbs.py  ->  assets/figures/thumb/<id>.webp (нужен Pillow)"""
import glob, os
from PIL import Image, ImageChops, ImageFilter

ROOT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "assets")
SIZE, LINE = 160, 13                      # px: сторона картинки; толщина, до которой утолщаем линии рисунка 1024x1024
for path in [os.path.join(ROOT, "ram.webp"), *glob.glob(os.path.join(ROOT, "figures", "*.webp"))]:
    im = Image.open(path).convert("RGB").resize((1024, 1024))
    r, g, b = im.split()
    a = ImageChops.lighter(ImageChops.lighter(r, g), b).point(lambda v: 0 if v < 70 else min(255, int((v - 70) * 1.9)))
    a = a.filter(ImageFilter.MaxFilter(LINE)).filter(ImageFilter.GaussianBlur(3))
    box = a.point(lambda v: 255 if v > 120 else 0).getbbox()
    side = max(box[2] - box[0], box[3] - box[1]) + 20
    cx, cy = (box[0] + box[2]) // 2, (box[1] + box[3]) // 2
    a = a.crop((cx - side // 2, cy - side // 2, cx + side // 2, cy + side // 2)).resize((SIZE, SIZE), Image.LANCZOS)
    out = Image.new("RGBA", (SIZE, SIZE), (255, 219, 150, 0))
    out.putalpha(a.point(lambda v: min(255, int(v * 1.25))))
    out.save(os.path.join(ROOT, "figures", "thumb", os.path.basename(path)), quality=88)
