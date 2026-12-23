#!/usr/bin/env python3
"""Сборка медиа для сайта «Родное» из исходников в assets/src/.

  loop.mp4  -> assets/rise.{mp4,webm}       подъём руки 0–4 c (по клику), постер = нулевой кадр
  (опционально `loop`: assets/loop.{mp4,webm} — бесшовная петля, сайтом не используется)
  throw.mp4 -> assets/throw-edit.{mp4,webm} монтаж броска с плавной кривой скорости
  + assets/hero.webp (постер) и assets/grip-frame-3.75s.png
  assets/ufo-attack.mp4, assets/city-loop.mp4 -> .webm рядом (сцена «Создать сферу», со звуком)
  debris-source.mp4 -> assets/debris-loop.{mp4,webm}: медленная петля «вперёд-назад» (5×, интерполяция)
  fly-to-pulsar.mp4 -> assets/fly-to-pulsar.{mp4,webm}: тон подогнан к стыкам, хвост сведён к петле обломков

Запуск из корня проекта:  python3 tools/build-media.py
Нужен только ffmpeg (без внешних Python-пакетов).
"""
import array
import math
import os
import subprocess
import sys
import wave

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "assets", "src")
OUT = os.path.join(ROOT, "assets")
W, H, FPS = 1344, 768, 24

# ---------- петля ----------
LOOP_CUT = 8.0     # с: где обрезаем петлю — здесь кадр ближе всего к первому (SSIM)
LOOP_XFADE = 0.5   # с: сколько хвоста смешиваем с началом
GRIP_T = 3.75      # с: кадр, где рука держит сферу (не сдвигается)

# ---------- бросок ----------
# Опорные точки (время на выходе -> время в исходнике). Между ними —
# монотонная кубическая интерполяция (PCHIP), поэтому скорость меняется плавно,
# без ступенек. После броска скорость только растёт: сфера летит на зрителя всё быстрее.
THROW_KEYS = [
    (0.00, 0.00),
    (1.00, 1.00),   # хватка, 1x
    (2.00, 2.50),   # замах, 1.5x
    (2.32, 3.05),   # выпустил, 1.7x
    (2.60, 3.65),   # полёт, 2.1x
    (2.84, 4.30),   # 2.7x; сфера во весь кадр
    (3.04, 5.00),   # 3.5x, уже внутри
    (3.20, 5.72),   # 4.5x
]
SHUTTER = 0.55     # доля шага между кадрами, которую «видит» камера: смаз растёт вместе со скоростью
INTERP_FPS = 120   # промежуточная частота после minterpolate


def run(cmd, **kw):
    print("+", " ".join(cmd), file=sys.stderr)
    return subprocess.run(cmd, check=True, **kw)


def pchip(xs, ys):
    """Монотонная кубическая интерполяция Фрича–Карлсона."""
    n = len(xs)
    h = [xs[i + 1] - xs[i] for i in range(n - 1)]
    d = [(ys[i + 1] - ys[i]) / h[i] for i in range(n - 1)]
    m = [0.0] * n
    m[0], m[-1] = d[0], d[-1]
    for i in range(1, n - 1):
        if d[i - 1] * d[i] <= 0:
            m[i] = 0.0
        else:
            w1, w2 = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
            m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i])
    # к концу slow motion — дополнительное замедление
    m[-1] = d[-1] * 0.6

    def f(x):
        if x <= xs[0]:
            return ys[0]
        if x >= xs[-1]:
            return ys[-1]
        i = max(k for k in range(n - 1) if xs[k] <= x)
        t = (x - xs[i]) / h[i]
        t2, t3 = t * t, t * t * t
        return ((2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h[i] * m[i]
                + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h[i] * m[i + 1])
    return f


def encode_pair(src, name, extra_mp4=(), extra_webm=()):
    mp4 = os.path.join(OUT, name + ".mp4")
    webm = os.path.join(OUT, name + ".webm")
    run(["ffmpeg", "-v", "error", "-y", "-i", src, "-an", "-c:v", "libx264", "-preset", "slow",
         "-crf", "21", "-pix_fmt", "yuv420p", "-profile:v", "high", "-movflags", "+faststart",
         "-g", "12", *extra_mp4, mp4])
    run(["ffmpeg", "-v", "error", "-y", "-i", src, "-an", "-c:v", "libvpx-vp9", "-b:v", "0",
         "-crf", "34", "-row-mt", "1", "-deadline", "good", "-cpu-used", "2", "-g", "12",
         "-pix_fmt", "yuv420p", *extra_webm, webm])


def build_loop(tmp):
    src = os.path.join(SRC, "loop.mp4")
    dur = LOOP_CUT
    body_end = dur - LOOP_XFADE
    out = os.path.join(tmp, "loop-master.mkv")
    # [хвост -> начало] кроссфейд длиной LOOP_XFADE, затем тело [XFADE .. dur-XFADE].
    # Тайминги внутри тела не сдвигаются: кадр 3.75 c остаётся на 3.75 c.
    fc = (
        f"[0:v]trim={body_end}:{dur},setpts=PTS-STARTPTS[tail];"
        f"[0:v]trim=0:{LOOP_XFADE},setpts=PTS-STARTPTS[head];"
        f"[0:v]trim={LOOP_XFADE}:{body_end},setpts=PTS-STARTPTS[body];"
        f"[tail][head]xfade=transition=fade:duration={LOOP_XFADE - 1 / FPS:.4f}:offset=0[mix];"
        f"[mix]trim=0:{LOOP_XFADE},setpts=PTS-STARTPTS[mix2];"
        f"[mix2][body]concat=n=2:v=1:a=0,fps={FPS}[v]"
    )
    run(["ffmpeg", "-v", "error", "-y", "-i", src, "-filter_complex", fc, "-map", "[v]",
         "-c:v", "ffv1", out])
    encode_pair(out, "loop")
    run(["ffmpeg", "-v", "error", "-y", "-i", out, "-frames:v", "1", "-c:v", "libwebp",
         "-quality", "82", os.path.join(OUT, "hero.webp")])
    run(["ffmpeg", "-v", "error", "-y", "-ss", str(GRIP_T), "-i", out, "-frames:v", "1",
         os.path.join(OUT, "grip-frame-3.75s.png")])


def build_rise(tmp):
    """Подъём руки: исходник 0 → 4.0 c без склеек. Постер = его нулевой кадр,
    поэтому после клика видео стартует ровно с той картинки, что стоит на экране."""
    src = os.path.join(SRC, "loop.mp4")
    out = os.path.join(tmp, "rise-master.mkv")
    run(["ffmpeg", "-v", "error", "-y", "-i", src, "-t", "4.0", "-an", "-c:v", "ffv1", out])
    encode_pair(out, "rise")
    run(["ffmpeg", "-v", "error", "-y", "-i", out, "-frames:v", "1", "-c:v", "libwebp",
         "-quality", "85", os.path.join(OUT, "hero.webp")])
    run(["ffmpeg", "-v", "error", "-y", "-ss", str(GRIP_T), "-i", out, "-frames:v", "1",
         os.path.join(OUT, "grip-frame-3.75s.png")])


# ---------- тон fly-to-pulsar ----------
def rgb_means(path, frame):
    """Средние R, G, B кадра: frame — номер кадра или -1 (последний). Только ffmpeg + чистый Python."""
    if frame >= 0:
        cmd = ["ffmpeg", "-v", "error", "-i", path, "-vf", "select=eq(n\\,%d)" % frame, "-frames:v", "1"]
    else:              # последний кадр: декодируем хвост и берём последний из выданных
        cmd = ["ffmpeg", "-v", "error", "-sseof", "-0.2", "-i", path]
    data = subprocess.run(cmd + ["-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True, check=True).stdout
    data = data[-W * H * 3:]
    n = len(data) // 3
    return [sum(data[c::3]) / n for c in range(3)]


def build_fly_tone():
    """fly-to-pulsar встаёт на стыки «последний кадр города → его первый кадр» и «его последний кадр →
    первый кадр петли обломков». Исходник чуть темнее обоих соседей (в начале ~R+4, G+1,4, B+5,6 уровня,
    в конце ~+1,8) — на стыке заметен скачок яркости. Сдвигаем цвет кадров на измеренную разницу,
    плавно меняя её от начала к концу ролика. Длительность, кадры и звук не меняются."""
    src = os.path.join(SRC, "fly-to-pulsar.mp4")
    n = int(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v", "-count_frames", "-show_entries",
                            "stream=nb_read_frames", "-of", "csv=p=0", src],
                           capture_output=True, text=True, check=True).stdout.strip())
    city0 = rgb_means(os.path.join(OUT, "city-loop.mp4"), 0)
    deb0 = rgb_means(os.path.join(OUT, "debris-loop.mp4"), 0)
    fly0, flyN = rgb_means(src, 0), rgb_means(src, -1)
    d0 = [a - b for a, b in zip(city0, fly0)]
    d1 = [a - b for a, b in zip(deb0, flyN)]
    print("сдвиг RGB: начало %s, конец %s" % ([round(x, 2) for x in d0], [round(x, 2) for x in d1]), file=sys.stderr)
    # RGB → YUV (BT.601, как при декодировании): сдвиги каналов в сдвиги яркости и цветности
    yuv = lambda r, g, b: (0.257 * r + 0.504 * g + 0.098 * b, -0.148 * r - 0.291 * g + 0.439 * b,
                           0.439 * r - 0.368 * g - 0.071 * b)
    y0, y1 = yuv(*d0), yuv(*d1)
    t_last = (n - 1) / FPS
    # geq отбрасывает дробную часть — +0,5 даёт честное округление (сдвиги цветности меньше единицы)
    expr = lambda p, a, b: "clip(%s(X,Y)+%.4f+%.4f*T+0.5,0,255)" % (p, a, (b - a) / t_last)
    vf = "geq=lum='%s':cb='%s':cr='%s'" % (expr("lum", y0[0], y1[0]), expr("cb", y0[1], y1[1]), expr("cr", y0[2], y1[2]))
    # последние FLY_BLEND кадров плавно сводятся к первому кадру петли обломков (покадровое смешивание):
    # кадр n-k получает долю (FLY_BLEND+1-k)/(FLY_BLEND+1) — прилетели → живой фон без скачка
    first = n - FLY_BLEND
    blend = "A+(B-A)*clip((N-%d)/%d,0,1)" % (first - 1, FLY_BLEND + 1)
    # последние 6 кадров исходника сами дёргаются (обломки возникают рывком) — держим кадр перед ними
    fc = ("[0:v]trim=end_frame=%d,tpad=stop_mode=clone:stop=6,%s[t];[1:v]trim=end_frame=1,loop=loop=-1:size=1,setpts=N/%d/TB[d];"
          "[t][d]blend=all_expr='%s':shortest=1[v]" % (n - 6, vf, FPS, blend))
    run(["ffmpeg", "-v", "error", "-y", "-i", src, "-i", os.path.join(OUT, "debris-loop.mp4"),
         "-filter_complex", fc, "-map", "[v]", "-map", "0:a", "-c:v", "libx264", "-preset", "slow", "-crf", "14",
         "-pix_fmt", "yuv420p", "-c:a", "copy", "-movflags", "+faststart", os.path.join(OUT, "fly-to-pulsar.mp4")])


# ---------- петля обломков ----------
# Исходник — прежняя короткая петля debris-loop (108 кадров). Её кадры 0–7 смешаны для старого стыка
# (двоение) — берём только чистые 8–107, убираем «застывшие» кадры (генератор местами почти повторял
# кадр — после замедления это была заметная остановка), замедляем в DEBRIS_SLOW раз с интерполяцией
# и собираем «вперёд-назад» без повтора крайних кадров; в браузере — просто loop.
DEBRIS_CLEAN = (8, 108)      # [с, по) — чистые кадры исходника
DEBRIS_SLOW = 3              # во сколько раз замедляем
DEBRIS_HOLD = 0.3            # кадр «застывший», если отличается от предыдущего меньше, чем 0,3 медианы
AUDIO_XF = 0.3               # с: кроссфейд конца звука в начало
FLY_BLEND = 18               # кадров хвоста fly-to-pulsar, сводимых к первому кадру петли: камера уже стоит, обломки проступают плавно


def pcm_read(path, start, rate=48000):
    data = subprocess.run(["ffmpeg", "-v", "error", "-ss", "%.4f" % start, "-i", path, "-vn", "-f", "s16le",
                           "-ac", "2", "-ar", str(rate), "-"], capture_output=True, check=True).stdout
    a = array.array("h"); a.frombytes(data)
    return a


def seamless(a, n_out, xf):
    """Петля длиной n_out (сэмплов на канал) из стерео-PCM a: a повторяется, а хвост сверх n_out
    вкладывается в начало равномощным кроссфейдом — конец файла бесшовно переходит в начало."""
    tile = array.array("h")
    while len(tile) < (n_out + xf) * 2:
        tile.extend(a)
    out = tile[:n_out * 2]
    for i in range(xf):
        t = (i + 0.5) / xf
        gi, go = math.sin(t * math.pi / 2), math.cos(t * math.pi / 2)
        for c in range(2):
            v = out[i * 2 + c] * gi + tile[(n_out + i) * 2 + c] * go
            out[i * 2 + c] = max(-32768, min(32767, int(round(v))))
    return out


def pcm_wav(a, path, rate=48000):
    with wave.open(path, "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(rate); w.writeframes(a.tobytes())


def held_frames(path, s0, s1):
    """Номера кадров [s0, s1), почти не отличающихся от предыдущего (по уменьшенной копии 168×96)."""
    w, h = 168, 96
    data = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-vf",
                           "trim=start_frame=%d:end_frame=%d,scale=%d:%d" % (s0, s1, w, h),
                           "-fps_mode", "passthrough", "-f", "rawvideo", "-pix_fmt", "gray", "-"],
                          capture_output=True, check=True).stdout
    fr = [data[i * w * h:(i + 1) * w * h] for i in range(len(data) // (w * h))]
    diff = [sum(abs(a - b) for a, b in zip(fr[i], fr[i - 1])) / (w * h) for i in range(1, len(fr))]
    med = sorted(diff)[len(diff) // 2]
    return [s0 + i for i in range(1, len(fr)) if diff[i - 1] < med * DEBRIS_HOLD]


def build_debris(tmp):
    src = os.path.join(SRC, "debris-source.mp4")
    s0, s1 = DEBRIS_CLEAN
    held = held_frames(src, s0, s1)
    print("debris-loop: убраны застывшие кадры %s" % held, file=sys.stderr)
    keep = "+".join("eq(n,%d)" % (i - s0) for i in held) or "0"    # n — номер после trim (с нуля)
    fwd = os.path.join(tmp, "debris-fwd.mkv")
    run(["ffmpeg", "-v", "error", "-y", "-i", src, "-vf",
         "trim=start_frame=%d:end_frame=%d,select='not(%s)',setpts=N/%d/TB,setpts=%d*PTS,"
         "minterpolate=fps=%d:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1:scd=none"
         % (s0, s1, keep, FPS, DEBRIS_SLOW, FPS), "-an", "-c:v", "ffv1", fwd])
    n = int(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v", "-count_frames", "-show_entries",
                            "stream=nb_read_frames", "-of", "csv=p=0", fwd],
                           capture_output=True, text=True, check=True).stdout.strip())
    # прямой ход 0..n-1 + обратный n-2..1: крайние кадры не повторяются ни в точке разворота, ни на стыке цикла
    pp = os.path.join(tmp, "debris-pingpong.mkv")
    run(["ffmpeg", "-v", "error", "-y", "-i", fwd, "-filter_complex",
         "[0:v]split[a][b];[b]trim=start_frame=1:end_frame=%d,reverse[r];[a][r]concat=n=2:v=1,setpts=N/%d/TB[v]"
         % (n - 1, FPS), "-map", "[v]", "-c:v", "ffv1", pp])
    frames = 2 * n - 2
    dur = frames / FPS
    print("debris-loop: %d кадров прямого хода, цикл %d кадров = %.3f с" % (n, frames, dur), file=sys.stderr)
    # звук исходника обычной скорости (только чистый участок), бесшовная петля на всю длину видео
    rate = 48000
    a = pcm_read(src, s0 / FPS, rate)
    xf = int(AUDIO_XF * rate)
    unit = seamless(a, len(a) // 2 - xf, xf)
    wav_mp4 = os.path.join(tmp, "debris-mp4.wav")
    pcm_wav(seamless(unit, int(round(dur * rate)), xf), wav_mp4, rate)
    # WebM: Opus кодирует кадрами по 20 мс — звук ровно кратный 20 мс, бесшовный на своей длине
    wav_webm = os.path.join(tmp, "debris-webm.wav")
    pcm_wav(seamless(unit, int(dur / 0.02) * 960, xf), wav_webm, rate)
    run(["ffmpeg", "-v", "error", "-y", "-i", pp, "-i", wav_mp4, "-map", "0:v", "-map", "1:a",
         "-c:v", "libx264", "-preset", "slow", "-crf", "21", "-pix_fmt", "yuv420p", "-g", "48",
         "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", os.path.join(OUT, "debris-loop.mp4")])
    run(["ffmpeg", "-v", "error", "-y", "-i", pp, "-i", wav_webm, "-map", "0:v", "-map", "1:a",
         "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "33", "-row-mt", "1", "-deadline", "good", "-cpu-used", "2",
         "-g", "48", "-pix_fmt", "yuv420p", "-c:a", "libopus", "-b:a", "128k", os.path.join(OUT, "debris-loop.webm")])


# Ролики сцены «Создать сферу» (уже смонтированы, лежат в assets/): имя, подрезать звук до длины видео.
# (debris-loop собирается отдельно — build_debris.) Петлям подрезка обязательна; fly-to-pulsar тоже — его звук на 47 мс длиннее видео, а следующий ролик
# включается на его последнем кадре.
SCENE_CLIPS = (("ufo-attack", False), ("city-loop", True), ("fly-to-pulsar", True), ("home-from-pulsar", False))


# ---------- возвращение домой ----------
# Исходник: петля обломков → пульсар → белый → главный экран. Каждый 4-й кадр в нём — повтор предыдущего
# (18 настоящих кадров/с): повторы убираем и возвращаем 24 кадра/с. До белого — интерполяция движения;
# после белого рука и сфера в исходнике стоят на 3–8 px не там, где на главном экране, поэтому из исходника берём
# только свет (размытую яркость), а проявляем им настоящий первый кадр rise: сдвигаться нечему.
HOME_WHITE = 57              # настоящий кадр (без повторов), где экран полностью белый
HOME_SLOW = 1.3
HOME_BLEND = 16              # за сколько кадров до конца свет сходит на нет


def build_home():
    src = os.path.join(SRC, "home-from-pulsar.mp4")
    out = os.path.join(OUT, "home-from-pulsar.mp4")
    n = int(5 * FPS)
    a = round(HOME_WHITE / 18 * FPS)
    keep = "select='not(eq(mod(n,4),3))',setpts=N/18/TB,scale=%d:%d:flags=lanczos" % (W, H)
    fc = ("[0:v]%s,split[x][y];"
          "[x]trim=end_frame=%d,deblock=filter=strong:block=8,gradfun=1.6:16,"
          "minterpolate=fps=%d:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1:scd=none,tpad=stop_mode=clone:stop=12,trim=end_frame=%d,setpts=N/%d/TB[p];"
          "[y]trim=start_frame=%d,setpts=N*%f/18/TB,scale=%d:%d,"
          "minterpolate=fps=%d:mi_mode=blend:scd=none,tpad=stop_mode=clone:stop=48,trim=end_frame=%d,setpts=N/%d/TB,format=gbrp,gblur=sigma=44:steps=3[film];"
          "[1:v]trim=end_frame=1,loop=loop=-1:size=1,setsar=1,setpts=N/%d/TB,format=gbrp,trim=end_frame=%d,split[r][r2];"
          "[r2]gblur=sigma=44:steps=3[rb];"
          "[film]setsar=1[f];[f][rb]blend=all_expr='255*(1-(1-clip((255-A)/max(255-B,1),0,1))*clip((%d-N)/%d,0,1))'[k];"      # во сколько раз кадр ещё ослеплён
          "[k][r]blend=all_expr='255-(255-B)*A/255',format=yuv420p,setsar=1[h];"
          "[p]format=yuv420p,setsar=1[p2];[p2][h]concat=n=2:v=1,setsar=1,setpts=N/%d/TB[v];"
          "[0:a]atrim=0:%.3f,afade=t=out:st=%.3f:d=1.2[a]"
          % (keep, HOME_WHITE + 1, FPS, a, FPS, HOME_WHITE, HOME_SLOW, W, H, FPS, n - a, FPS, FPS, n - a,
             n - a - 6, HOME_BLEND, FPS, n / FPS, n / FPS - 1.2))
    run(["ffmpeg", "-v", "error", "-y", "-i", src, "-i", os.path.join(OUT, "rise.mp4"), "-filter_complex", fc,
         "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "slow", "-crf", "20", "-pix_fmt", "yuv420p",
         "-g", "24", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", out])


def build_scene_webm(only=None):
    """Делаем к роликам сцены WebM (VP9 + Opus) рядом — без изменения длительности и монтажа (звук сохраняется).
    only — список имён (по умолчанию все)."""
    for name, loop in SCENE_CLIPS:
        if only and name not in only:
            continue
        src = os.path.join(OUT, name + ".mp4")
        af = []
        if loop:
            # Opus кодирует кадрами по 20 мс: без подрезки контейнер WebM выходит длиннее видео
            # (3,272 вместо 3,25 c) и на шве петли появляется микропауза. Подрезаем звук до кратного
            # 20 мс чуть короче видео — контейнер получается ровно длины видео.
            dur = float(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v", "-show_entries",
                                        "stream=duration", "-of", "csv=p=0", src],
                                       capture_output=True, text=True, check=True).stdout.strip())
            af = ["-af", "atrim=0:%.2f" % (int((dur - 0.005) / 0.02) * 0.02)]
        run(["ffmpeg", "-v", "error", "-y", "-i", src, "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "33",
             "-row-mt", "1", "-deadline", "good", "-cpu-used", "2", "-g", "24", "-pix_fmt", "yuv420p",
             *af, "-c:a", "libopus", "-b:a", "128k", os.path.join(OUT, name + ".webm")])


def build_throw(tmp):
    src = os.path.join(SRC, "throw.mp4")
    xs, ys = zip(*THROW_KEYS)
    f = pchip(list(xs), list(ys))
    out_dur = xs[-1]
    n_out = int(round(out_dur * FPS)) + 1
    idx = [int(round(f(i / FPS) * INTERP_FPS)) for i in range(n_out)]
    for i in range(1, len(idx)):
        idx[i] = max(idx[i], idx[i - 1])  # монотонность
    print("throw: кадров на выходе", n_out, "последний исходный t=%.3f" % (idx[-1] / INTERP_FPS),
          file=sys.stderr)
    src_end = ys[-1] + 0.3
    dec = subprocess.Popen(
        ["ffmpeg", "-v", "error", "-i", src, "-t", str(src_end), "-vf",
         f"minterpolate=fps={INTERP_FPS}:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1",
         "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
    out = os.path.join(tmp, "throw-master.mkv")
    enc = subprocess.Popen(
        ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}",
         "-r", str(FPS), "-i", "-", "-c:v", "ffv1", out], stdin=subprocess.PIPE)
    fsz = W * H * 3
    # каждый кадр на выходе — среднее нескольких промежуточных: чем быстрее идёт исходник, тем длиннее смаз
    import numpy as np
    spans = [max(1, int(round((idx[min(i + 1, n_out - 1)] - idx[max(0, min(i, n_out - 2))]) * SHUTTER)) if idx[min(i + 1, n_out - 1)] - k > 8 or i == n_out - 1 else 1)
             for i, k in enumerate(idx)]
    keep, n, last = {}, 0, None
    for k, span in zip(idx, spans):
        while n < k + span:
            buf = dec.stdout.read(fsz)
            if len(buf) < fsz:      # исходник кончился раньше
                break
            keep[n] = last = np.frombuffer(buf, np.uint8)
            n += 1
        part = [keep.get(q, last) for q in range(k, k + span)]
        enc.stdin.write((sum(p.astype(np.uint16) for p in part) // len(part)).astype(np.uint8).tobytes())
        keep = {q: v for q, v in keep.items() if q >= k}
    dec.stdout.close()
    dec.wait()
    enc.stdin.close()
    enc.wait()
    encode_pair(out, "throw-edit")
    run(["ffmpeg", "-v", "error", "-y", "-sseof", "-0.05", "-i", out, "-frames:v", "1",
         "-c:v", "libwebp", "-quality", "85", os.path.join(OUT, "throw-last.webp")])


# ---------- маска руки ----------
def build_hand_mask():
    """hand-mask.webp: прозрачно там, где на главном экране рука, — кнопки уходят за неё (styles.css, .hero__actions)."""
    import numpy as np
    from PIL import Image, ImageFilter
    im = Image.open(os.path.join(OUT, "hero.webp")).convert("RGB")
    a = np.asarray(im.filter(ImageFilter.GaussianBlur(1.6)), float)
    m = a[..., 0] > 46                                    # рука красно-рыжая, фон почти чёрный
    m[:int(H * 0.485)] = False                            # выше — сфера
    m[:, int(W * 0.8):] = False                           # правее — кресло
    # связная область от середины ладони
    seen, todo = np.zeros_like(m), [(int(H * 0.8), int(W * 0.5))]
    while todo:
        y, x = todo.pop()
        if 0 <= y < H and 0 <= x < W and m[y, x] and not seen[y, x]:
            seen[y, x] = True
            todo += [(y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)]
    hand = Image.fromarray((seen * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.MinFilter(9)).filter(ImageFilter.GaussianBlur(1))
    out = Image.new("RGBA", (W, H), (0, 0, 0, 255))
    out.putalpha(Image.eval(hand, lambda v: 255 - v))
    out.save(os.path.join(OUT, "hand-mask.webp"), quality=60, alpha_quality=90)


# ---------- рука для подарка во льду ----------
def build_hand_up():
    """hand-up.webp: рука с главного экрана, повёрнутая почти вертикально, на чёрном (night.js складывает её с фоном)."""
    import numpy as np
    from PIL import Image, ImageFilter
    im = Image.open(os.path.join(OUT, "hero.webp")).convert("RGB")
    a = np.asarray(im, float)
    y, x = np.mgrid[0:H, 0:W]
    m = (np.asarray(im.filter(ImageFilter.GaussianBlur(1.2)), float)[..., 0] > 78) & (y > H * .47) & (x < W * .8) & (np.hypot(x - .6875 * W, y - .33 * H) > 178)
    seen, todo = np.zeros_like(m), [(int(H * .8), int(W * .5))]
    while todo:
        j, i = todo.pop()
        if 0 <= j < H and 0 <= i < W and m[j, i] and not seen[j, i]:
            seen[j, i] = True
            todo += [(j + 1, i), (j - 1, i), (j, i + 1), (j, i - 1)]
    k = Image.fromarray((seen * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(11)).filter(ImageFilter.MinFilter(9)).filter(ImageFilter.GaussianBlur(1.6))
    fade = np.clip((H - 1 - y) / 105, 0, 1)                # у нижнего края кадра предплечье уходит в темноту: срез не виден
    a *= (np.asarray(k, float) / 255 * fade * fade * (3 - 2 * fade))[..., None]
    big = Image.new("RGB", (2200, 2200))
    big.paste(Image.fromarray(a.astype(np.uint8)), (1100 - 690, 1100 - 560))
    big.rotate(38, Image.BICUBIC).crop((900, 840, 1360, 1500)).save(os.path.join(OUT, "hand-up.webp"), quality=88)


# ---------- обложки роликов ----------
# Первый кадр каждого ролика: без обложки Android, пока ролик грузится, рисует серую заглушку с треугольником.
def build_posters():
    build_hand_mask()
    build_hand_up()
    for name in [n for n, _ in SCENE_CLIPS] + ["debris-loop", "throw-edit"]:
        run(["ffmpeg", "-v", "error", "-y", "-i", os.path.join(OUT, name + ".webm"), "-frames:v", "1",
             "-c:v", "libwebp", "-quality", "82", os.path.join(OUT, name + ".webp")])


if __name__ == "__main__":
    tmp = os.path.join(ROOT, ".media-tmp")
    os.makedirs(tmp, exist_ok=True)
    what = sys.argv[1:] or ["rise", "throw", "debris", "fly", "home", "scenes"]
    if "debris" in what:             # петля обломков; хвост fly-to-pulsar сводится к её первому кадру
        build_debris(tmp)
        if "fly" not in what:
            what.append("fly")
    if "fly" in what:                # тон fly-to-pulsar + его WebM
        build_fly_tone()
        build_scene_webm(["fly-to-pulsar"])
    if "home" in what:               # возвращение домой + его WebM
        build_home()
        build_scene_webm(["home-from-pulsar"])
    if "scenes" in what:
        build_scene_webm()
    for name, _ in SCENE_CLIPS:      # один ролик сцены: python3 tools/build-media.py debris-loop
        if name in what:
            build_scene_webm([name])
    if "rise" in what:
        build_rise(tmp)
    if "loop" in what:  # бесшовная петля — больше не используется сайтом
        build_loop(tmp)
    if "throw" in what:
        build_throw(tmp)
    build_posters()
