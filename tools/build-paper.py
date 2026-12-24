"""Бесшовные текстуры письма и конверта: assets/paper.webp и assets/kraft.webp (нужны numpy и Pillow).
Почти белые: в styles.css они умножаются на цвет листа (background-blend-mode: multiply)."""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "assets")
N = 512
rng = np.random.default_rng(27)


def noise(scale, stretch=1.0):
    """гладкий шум нужного размера; фильтр в частотах — края сходятся сами"""
    f = np.fft.fft2(rng.standard_normal((N, N)))
    y, x = np.meshgrid(np.fft.fftfreq(N), np.fft.fftfreq(N), indexing="ij")
    a = np.fft.ifft2(f * np.exp(-(((x * stretch) ** 2 + (y / stretch) ** 2) * (np.pi * scale) ** 2))).real
    return a / a.std()


def fibres(count, length, width, value, bend=0.5, side=0.0):
    """волокна: короткие изогнутые линии; рисуем с запасом на соседние плитки"""
    k = 3
    im = Image.new("L", (N * k, N * k), 128)
    d = ImageDraw.Draw(im)
    for _ in range(count):
        x, y, a, turn, n = rng.uniform(0, N), rng.uniform(0, N), rng.normal(side, 1.2), rng.normal(0, bend), int(rng.uniform(.4, 1.3) * length)
        pts = []
        for i in range(n):
            pts.append((x, y))
            x += np.cos(a); y += np.sin(a); a += turn / length
        c = int(128 + value * rng.uniform(.35, 1) * rng.choice([1, -1], p=[.4, .6]))
        for ox in (-N, 0, N):
            for oy in (-N, 0, N):
                d.line([((px + ox) * k, (py + oy) * k) for px, py in pts], fill=c, width=int(width * k))
    return (np.asarray(im.resize((N, N), Image.LANCZOS), float) - 128) / 128


def save(name, a, tint):
    a = np.clip(a, 0, 1)[..., None] * np.array(tint) + (1 - np.array(tint)) * 1.0
    Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).save(os.path.join(OUT, name), quality=80)


# письмо: зерно, лёгкие облака толщины, редкие волокна; рельеф освещён сверху слева
h = noise(2.2) * .55 + noise(5) * .8 + noise(1.0) * .35 + fibres(420, 34, 1.1, 90) * 4.5
light = (np.roll(h, 1, 0) - h) + (np.roll(h, 1, 1) - h)
paper = .945 + light * .021 + noise(46) * .012 + fibres(120, 26, .8, 80) * .10
save("paper.webp", paper, (.92, .97, 1.0))

# конверт: крафт-картон — волокна вдоль, поперечные рубчики, тёмные и светлые вкрапления
h = noise(1.6, 1.8) * .8 + noise(4, 2.4) * .9 + fibres(900, 26, 1.2, 100, side=0) * 4
light = (np.roll(h, 1, 0) - h) + (np.roll(h, 1, 1) - h) * .6
rib = np.sin(np.arange(N) / N * np.pi * 2 * 64)[:, None] * .011
kraft = .90 + light * .034 + noise(38, 1.6) * .022 + rib + fibres(520, 12, 1.3, 110) * .22
save("kraft.webp", kraft, (.94, .98, 1.0))
