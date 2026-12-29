"""Слои снегиря для движения (acts.js): тело, крыло, ветка с рябиной. python3 tools/build-bird-layers.py -> assets/figures/act/bird-whole.webp
Рисунок цельный, поэтому части вырезаются, а то, что было закрыто, дорисовывается той же линией: ветка под лапками — чтобы она
осталась целой, когда снегирь двигается, спинка и сетка под крылом — чтобы были на месте, когда крыло поднято. В покое дорисованное
закрывают лапки и крыло (маски — в acts.js, контур крыла печатается в конце). Нужны Pillow и numpy."""
import os
import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "assets", "figures")
im = np.asarray(Image.open(os.path.join(ROOT, "bird.webp")).convert("RGB")).astype(float)
W = im.shape[0]
Y, X = np.mgrid[0:W, 0:W].astype(float)
lum = im.max(axis=2)


def at(x, y):                                            # цвет в дробной точке
    x0, y0 = int(np.floor(x)), int(np.floor(y)); a, b = x - x0, y - y0
    return (im[y0, x0] * (1 - a) + im[y0, x0 + 1] * a) * (1 - b) + (im[y0 + 1, x0] * (1 - a) + im[y0 + 1, x0 + 1] * a) * b


def profile(p, q, n=40):                                 # поперечный срез прямого куска линии: цвет по расстоянию от середины
    p, q = np.array(p, float), np.array(q, float); d = (q - p) / np.hypot(*(q - p)); o = np.array([-d[1], d[0]])
    rows = []
    for t in np.linspace(0, 1, n):
        c = p + (q - p) * t
        s = np.array([at(*(c + o * r)) for r in np.arange(-14, 14.5, 0.5)]); k = np.argmax(s.max(axis=1)[20:37]) + 20
        w = s.sum(axis=1)[k - 10:k + 11] ** 2; m = (np.arange(k - 10, k + 11) * w).sum() / w.sum() * 0.5 - 14      # настоящая середина
        rows.append([(at(*(c + o * (m + r))) + at(*(c + o * (m - r)))) / 2 for r in np.arange(0, 12, 0.5)])
    return np.median(np.array(rows), axis=0)


def smooth(points, n=60):                                # плавная кривая через точки (Кэтмулл — Ром)
    P = [np.array(p, float) for p in points]; P = [2 * P[0] - P[1]] + P + [2 * P[-1] - P[-2]]; out = []
    for i in range(1, len(P) - 2):
        a, b, c, d = P[i - 1:i + 3]
        for t in np.linspace(0, 1, n, endpoint=False):
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.array(out + [P[-2]])


def stroke(img, line, prof, dot=0):                      # провести линию (или поставить точку) поверх, не складывая яркость
    line = np.array(line, float); lo, hi = line.min(axis=0) - 14, line.max(axis=0) + 14
    x0, y0, x1, y1 = [int(max(0, v)) for v in (*lo, *hi)]
    x, y, dist = X[y0:y1, x0:x1], Y[y0:y1, x0:x1], None
    for a, b in zip(line[:-1], line[1:]) if len(line) > 1 else [(line[0], line[0])]:
        v = b - a; t = np.clip(((x - a[0]) * v[0] + (y - a[1]) * v[1]) / max(v @ v, 1e-9), 0, 1)
        d = np.hypot(x - a[0] - v[0] * t, y - a[1] - v[1] * t); dist = d if dist is None else np.minimum(dist, d)
    dist = np.maximum(dist - dot, 0) * 2
    c = np.stack([np.interp(dist, np.arange(len(prof)), prof[:, i] * (np.arange(len(prof)) < len(prof) - 1)) for i in range(3)], axis=2)
    img[y0:y1, x0:x1] = np.maximum(img[y0:y1, x0:x1], c)


def edge(poly):                                          # расстояние до контура, внутри — со знаком минус
    m = Image.new("L", (W, W), 0); ImageDraw.Draw(m).polygon([tuple(p) for p in poly], fill=1); m = np.asarray(m) > 0
    dist = np.full((W, W), 1e9)
    for a, b in zip(poly, np.roll(poly, -1, axis=0)):
        v = b - a; t = np.clip(((X - a[0]) * v[0] + (Y - a[1]) * v[1]) / (v @ v), 0, 1); dist = np.minimum(dist, np.hypot(X - a[0] - v[0] * t, Y - a[1] - v[1] * t))
    return np.where(m, -dist, dist)


def inside(e, grow, soft):                               # 1 внутри контура, расширенного на grow, с мягким краем
    return np.clip((grow + soft - e) / soft, 0, 1)[..., None]


thick, thin = profile((470, 646), (520, 655)), profile((434, 332), (456, 387))

# ---------- крыло: контур по самым дальним от середины ярким точкам ----------
C, wing = np.array([.690 * W, .375 * W]), []
ROUGH = np.array([(.592, .232), (.640, .236), (.687, .256), (.742, .295), (.788, .355), (.816, .503), (.74, .508), (.668, .484), (.636, .459), (.596, .437), (.553, .375), (.553, .29), (.576, .25)]) * W
rough = Image.new("L", (W, W), 0); ImageDraw.Draw(rough).polygon([tuple(p) for p in ROUGH], fill=1); rough = np.asarray(rough) > 0
for a in np.linspace(0, 2 * np.pi, 180, endpoint=False):
    r = np.arange(40, 210, 0.5); xs, ys = C[0] + r * np.cos(a), C[1] + r * np.sin(a); ok = rough[ys.astype(int), xs.astype(int)]
    v = np.where(ok, lum[ys.round().astype(int), xs.round().astype(int)], 0); k = np.where(v > 190)[0][-1]; run = k
    while v[run] > 190: run -= 1
    wing.append(C + (r[k] + r[max(run + 1, k - 12)]) / 2 * np.array([np.cos(a), np.sin(a)]))
wing = np.array(wing)
def hull(p):                                             # крыло выпуклое: оболочка убирает случайные впадины
    p = sorted(map(tuple, p)); out = []
    for seq in (p, p[::-1]):
        h = []
        for q in seq:
            while len(h) > 1 and (h[-1][0] - h[-2][0]) * (q[1] - h[-2][1]) - (h[-1][1] - h[-2][1]) * (q[0] - h[-2][0]) <= 0: h.pop()
            h.append(q)
        out += h[:-1]
    return np.array(out)
wing = hull(wing); E = edge(wing)
while len(wing) > 16:                                    # лишние точки — те, без которых контур почти не меняется
    a, b = np.roll(wing, 1, axis=0), np.roll(wing, -1, axis=0); u, v = wing - a, b - a
    wing = np.delete(wing, np.argmin(np.abs(u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0])), axis=0)
# снаружи контура у крыла остаётся только его собственное свечение, без начал чужих линий
own = np.stack([np.interp(np.maximum(E + 1.5, 0) * 2, np.arange(len(thick)), thick[:, i] * (np.arange(len(thick)) < len(thick) - 1)) for i in range(3)], axis=2)
keep = np.zeros_like(im)
for d in ((.6035, .2410), (.8010, .4920), (.7680, .3650)): stroke(keep, [(d[0] * W, d[1] * W)], thick, 4.2)      # точки на контуре
layers = [im * (1 - inside(E, 7, 4)), np.where(E[..., None] < 1.0, im, np.minimum(im, np.maximum(own, keep))), np.zeros_like(im)]

# ---------- ветка: цельная ----------
BRANCH = [[(.13, .55), (.26, .55), (.378, .600), (.378, .66), (.41, .69), (.41, .87), (.13, .87)], [(.470, .612), (.522, .618), (.522, .675), (.470, .665)], [(.594, .63), (.64, .63), (.74, .635), (.74, .70), (.594, .70)]]
m = Image.new("L", (W, W), 0)
for p in BRANCH: ImageDraw.Draw(m).polygon([(x * W, y * W) for x, y in p], fill=1)
m = (np.asarray(m) > 0)[..., None]
def middle(x):                                           # середина ветки в столбце x
    y = int(np.interp(x, (330, 405, 445, 543, 600, 660), (640, 645, 650, 667, 678, 691))) - 11; col = lum[y:y + 23, x] * (lum[y:y + 23, x] > 150); return y + (np.arange(23) * col).sum() / col.sum()
known = [(x, middle(x)) for x in [*range(330, 385, 6), *range(484, 532, 6), *range(612, 660, 6)]]
fit = np.polynomial.Polynomial.fit(*zip(*known), 5)
bx = np.arange(384, 611, 2.0)
layers[2] = im * m
gaps = np.zeros_like(im); stroke(gaps, np.stack([bx, fit(bx)], axis=1), thick)
layers[2] = np.where(m, layers[2], np.maximum(layers[2], gaps))

# ---------- тело: без кусочков ветки у лапок, со спинкой и сеткой под крылом ----------
body = layers[0] * (1 - m)
for x0, x1 in ((384, 405), (443, 484), (532, 542), (580, 612)):
    for x in range(x0, x1):
        c = fit(x); a, b = int(c - 8), int(c + 9); k = np.linspace(0, 1, b - a + 1)[:, None]
        body[a:b + 1, x] = np.minimum(body[a:b + 1, x], body[a, x] * (1 - k) + body[b, x] * k)
under, P = np.zeros_like(im), lambda *v: [(x * W, y * W) for x, y in v]
N = (.6035, .2410)
stroke(under, smooth(P((.655, .222), (.670, .250), (.700, .275), (.742, .335), (.768, .410), (.768, .470), (.764, .505), (.775, .535))), thick)      # спинка
for l in (((.456, .402), N), ((.541, .170), N), ((.633, .171), N), ((.630, .467), N), ((.630, .467), (.7655, .440)), ((.700, .5285), (.7655, .440)), (N, (.7655, .440))): stroke(under, P(*l), thin)
stroke(under, smooth(P((.515, .275), (.560, .260), N)), thin)
for d in (N, (.7655, .440)): stroke(under, P(d), thick, 4.2)
layers[0] = np.maximum(body, under * inside(E, 10, 4))

out = Image.new("RGB", (768, 2304))
for i, l in enumerate(layers):
    out.paste(Image.fromarray(np.clip(l, 0, 255).astype("uint8")).resize((768, 768), Image.LANCZOS), (0, i * 768))
os.makedirs(os.path.join(ROOT, "act"), exist_ok=True)
out.save(os.path.join(ROOT, "act", "bird-whole.webp"), quality=88)
print("контур крыла для acts.js:", ", ".join("vec2(%.3f, %.3f)" % tuple(p / W) for p in wing))
