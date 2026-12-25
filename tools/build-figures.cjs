// Рисует фигурки-созвездия assets/figures/*.webp: светящиеся линии с узелками на чёрном, 1024×1024.
// Запуск: node tools/build-figures.cjs [папка для png]. Нужен Playwright (Chromium); webp делает ffmpeg.
const { chromium } = require('playwright'), { execFileSync } = require('child_process'), path = require('path'), os = require('os');
const OUT = path.join(__dirname, '..', 'assets', 'figures'), TMP = process.argv[2] || os.tmpdir();
const M = (p) => p.map(([x, y]) => [1024 - x, y]);                       // зеркально
// smooth: плавная линия через точки; close — замкнуть
const smooth = (p, close) => { const n = p.length, at = (i) => close ? p[(i + n) % n] : p[Math.max(0, Math.min(n - 1, i))]; let d = `M${p[0]}`; for (let i = 0; i < (close ? n : n - 1); i++) { const [a, b, c, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)]; d += `C${b[0] + (c[0] - a[0]) / 6},${b[1] + (c[1] - a[1]) / 6} ${c[0] - (e[0] - b[0]) / 6},${c[1] - (e[1] - b[1]) / 6} ${c}`; } return d; };
const poly = (p, close) => 'M' + p.join('L') + (close ? 'Z' : '');
const ring = (x, y, r, n, a0 = -90, ry = r) => Array.from({ length: n }, (_, i) => { const a = ((a0 + (i * 360) / n) * Math.PI) / 180; return [x + Math.cos(a) * r, y + Math.sin(a) * ry]; });
class Fig {
  constructor() { this.s = ''; this.n = ''; this.done = []; }
  // дальше — новый слой (для движения, acts.js)
  cut() { this.done.push([this.s, this.n]); this.s = this.n = ''; return this; }
  // дальше — то, чего в самом рисунке нет: появляется только в движении
  extra() { this.cut(); this.hidden = this.done.length; return this; }
  get still() { return this.layers.slice(0, this.hidden); }
  get layers() { return [...this.done, [this.s, this.n]]; }
  line(d, w = 6.5) { this.s += `<path d="${d}" stroke-width="${w}"/>`; return this; }
  thin(...segs) { for (const p of segs) this.s += `<path d="${poly(p)}" stroke-width="2.6" stroke="#ffd48a"/>`; return this; }
  dots(p, r = 8.5) { for (const [x, y] of p) this.n += `<circle cx="${x}" cy="${y}" r="${r}"/>`; return this; }
  solid(d) { this.n += `<path d="${d}"/>`; return this; }
  both(f) { f((p) => p); f(M); return this; }
}
const F = {
  snowman() {
    const f = new Fig(), b = ring(512, 740, 205, 10, -90, 185), m = ring(512, 452, 138, 8, -67.5);
    f.line(smooth(b.slice(1).concat([]), false)).line(smooth([m[0], ...m.slice(1)], true)).dots(b.slice(1)).dots(m);
    f.thin([b[1], b[4]], [b[9], b[6]], [b[2], b[5]], [b[8], b[5]], [b[4], b[8]], [b[2], b[6]], [b[3], [512, 740]], [b[7], [512, 740]], [m[2], [512, 520], m[5]], [m[3], [512, 520], m[4]]);
    // шляпа, глаза, нос-морковка, шарф, ветки
    f.dots([[466, 400], [558, 400]], 13).line(poly([[508, 428], [600, 452], [506, 462]], true), 5).line(smooth([[452, 490], [482, 512], [520, 518], [556, 504]]), 5);
    f.line(smooth([[400, 556], [460, 588], [560, 588], [624, 556]])).line(poly([[570, 586], [606, 690], [652, 672], [618, 570]])).thin([[588, 640], [636, 622]]).dots([[400, 556], [624, 556], [606, 690], [652, 672]]);
    f.dots([[512, 660], [512, 740], [512, 820]], 12).cut();
    f.line(poly([[372, 330], [652, 330]])).line(poly([[420, 330], [432, 170], [592, 170], [604, 330]])).thin([[424, 285], [600, 285]], [[432, 170], [512, 285], [592, 170]]).dots([[372, 330], [652, 330], [432, 170], [592, 170], [424, 285], [600, 285], [512, 285]]);
    f.cut();
    f.both((k) => f.line(poly(k([[352, 640], [222, 540], [158, 470]])), 5.5).line(poly(k([[222, 540], [150, 556]])), 4.5).line(poly(k([[222, 540], [232, 456]])), 4.5).dots(k([[222, 540], [158, 470], [150, 556], [232, 456]])));
    return f;
  },
  deer() {
    const f = new Fig();
    f.both((k) => {
      const face = [[512, 372], [430, 398], [402, 480], [430, 610], [462, 722], [470, 800], [512, 838]];
      f.line(smooth(k(face))).dots(k([[430, 398], [402, 480], [430, 610], [462, 722], [470, 800]]));
      f.thin(k([[512, 372], [456, 500], [512, 610]]), k([[430, 398], [456, 500], [430, 610], [512, 610]]), k([[402, 480], [456, 500]]), k([[430, 610], [512, 740]]), k([[462, 722], [512, 740]]), k([[512, 610], [462, 722]])).dots(k([[456, 500]]));
      f.line(smooth(k([[418, 552], [440, 534], [472, 548]])), 6.5).dots(k([[448, 556]]), 10);                                     // глаз
      f.line(smooth(k([[512, 800], [488, 822], [466, 812]])), 5);
    });
    f.line(smooth([[478, 742], [512, 728], [546, 742], [536, 778], [512, 792], [488, 778]], true), 6).solid('M488,750 Q512,738 536,750 Q528,774 512,780 Q496,774 488,750Z').line(poly([[512, 792], [512, 804]]), 5).dots([[512, 372], [512, 610], [512, 838]]).cut();
    f.both((k) => {
      f.line(smooth(k([[446, 388], [398, 300], [300, 262], [238, 182], [246, 92]])), 7.5).line(smooth(k([[398, 300], [410, 210], [382, 128]]))).line(smooth(k([[300, 262], [318, 178], [304, 108]]))).line(smooth(k([[262, 222], [190, 220], [138, 172]]))).line(smooth(k([[330, 274], [240, 312], [160, 296]])))
        .thin(k([[398, 300], [318, 178]]), k([[410, 210], [300, 262]]), k([[318, 178], [238, 182]]), k([[262, 222], [240, 312]]), k([[190, 220], [246, 92]])).dots(k([[446, 388], [398, 300], [300, 262], [238, 182], [246, 92], [410, 210], [382, 128], [318, 178], [304, 108], [190, 220], [138, 172], [240, 312], [160, 296]]));      // рога
    });
    f.cut();
    f.both((k) => {
      f.line(smooth(k([[402, 452], [300, 430], [236, 470], [262, 520], [340, 526], [404, 500]]))).thin(k([[402, 476], [300, 470], [236, 470]]), k([[300, 470], [262, 520]])).dots(k([[300, 430], [236, 470], [262, 520], [340, 526]]));      // ухо
    });
    return f;
  },
  bear() {
    const f = new Fig(), h = ring(512, 500, 276, 12, -90, 250);
    f.line(smooth(h, true)).dots(h);
    f.both((k) => {
      f.thin(k([h[0], [440, 366]]), k([h[11], [440, 366], h[10]]), k([[440, 366], [512, 430], [512, 540]]), k([h[9], [340, 540], h[8]]), k([h[7], [400, 640], [340, 540]]), k([[340, 540], [400, 440], [440, 366]])).dots(k([[440, 366], [340, 540]]));
    });
    f.line(smooth(ring(512, 620, 122, 8, -90, 96), true)).solid('M470,566 Q512,546 554,566 Q544,604 512,610 Q480,604 470,566Z').line(poly([[512, 606], [512, 640]]), 5).line(smooth([[452, 640], [482, 664], [512, 640], [542, 664], [572, 640]]), 6).dots([[512, 430], [512, 540]]).cut();
    f.both((k) => {
      f.line(smooth(k([[374, 284], [300, 316], [240, 262], [246, 178], [330, 140], [404, 186], [404, 264]]))).line(smooth(k([[332, 276], [288, 240], [296, 198], [340, 184], [372, 214]])), 4.5).dots(k([[240, 262], [246, 178], [330, 140], [404, 186]]));
      f.line(smooth(k([[372, 474], [408, 498], [446, 474]])), 7).line(smooth(k([[366, 420], [396, 400], [430, 408]])), 5);                 // сонные глаза
      // шарф с бантом
      f.line(smooth(k([[512, 800], [400, 846], [330, 806], [352, 740], [440, 756], [512, 800]]))).thin(k([[512, 800], [330, 806]]), k([[400, 846], [440, 756]])).line(poly(k([[486, 822], [430, 934], [486, 918], [506, 834]]))).dots(k([[400, 846], [330, 806], [352, 740], [430, 934], [486, 918]]));
    });
    f.line(smooth(ring(512, 800, 30, 6), true)).extra();
    // лапа с подушечками
    f.line(smooth([[738, 930], [742, 760], [712, 690], [708, 606], [752, 540], [812, 524], [872, 546], [908, 612], [900, 694], [866, 762], [872, 930]])).dots([[742, 760], [708, 606], [812, 524], [908, 612], [866, 762]]);
    f.line(smooth(ring(808, 668, 46, 8, -90, 38), true), 5.5).line(smooth(ring(748, 606, 17, 6), true), 5).line(smooth(ring(788, 574, 18, 6), true), 5).line(smooth(ring(834, 576, 18, 6), true), 5).line(smooth(ring(871, 612, 17, 6), true), 5);
    return f;
  },
  bell() {
    const f = new Fig();
    f.both((k) => {
      f.line(smooth(k([[512, 300], [420, 326], [366, 430], [346, 580], [300, 690], [236, 762]]))).dots(k([[420, 326], [366, 430], [346, 580], [300, 690], [236, 762]]));
      f.thin(k([[420, 326], [512, 430], [366, 430]]), k([[512, 430], [346, 580], [512, 640], [300, 690]]), k([[366, 430], [420, 560], [512, 640]]), k([[512, 640], [400, 778]]), k([[300, 690], [400, 778]])).dots(k([[420, 560]]), 7);
      f.line(smooth(k([[236, 762], [360, 800], [512, 812]]))).line(smooth(k([[236, 762], [240, 800], [370, 842], [512, 856]]))).thin(k([[360, 800], [370, 842]]));
    });
    f.thin([[512, 300], [512, 812]]).dots([[512, 300], [512, 430], [512, 640], [512, 812]]).cut();
    f.both((k) => {
      // бант и веточка
      f.line(smooth(k([[512, 262], [430, 170], [318, 146], [286, 216], [348, 280], [512, 262]]))).thin(k([[512, 262], [318, 146]]), k([[430, 170], [348, 280]]), k([[512, 262], [286, 216]])).line(poly(k([[494, 284], [392, 398], [360, 352], [476, 272]])), 5).dots(k([[430, 170], [318, 146], [286, 216], [348, 280], [392, 398], [360, 352]]));
    });
    f.line(smooth(ring(512, 262, 34, 6), true)).cut();
    f.line(smooth(ring(512, 892, 44, 8), true)).thin([[482, 880], [542, 906]]).dots([[512, 936]]);
    f.both((k) => f.line(smooth(k([[160, 560], [120, 600]])), 4).dots(k([[160, 560], [120, 600]]), 5).line(smooth(k([[190, 640], [130, 668]])), 4).dots(k([[190, 640], [130, 668]]), 5));      // звон
    return f;
  },
  rocket() {
    const f = new Fig();
    f.both((k) => {
      f.line(smooth(k([[512, 96], [424, 208], [384, 360], [392, 540], [432, 664]]))).dots(k([[424, 208], [384, 360], [392, 540], [432, 664]]));
      f.thin(k([[424, 208], [512, 250], [384, 360]]), k([[392, 540], [512, 520], [432, 664]]), k([[384, 360], [440, 470], [392, 540]]), k([[440, 470], [512, 520]])).line(smooth(k([[424, 208], [466, 226], [512, 232]])), 5);
      f.line(smooth(k([[388, 480], [300, 560], [262, 700], [280, 760]]))).line(poly(k([[280, 760], [350, 690], [424, 640]]))).thin(k([[300, 560], [350, 690], [392, 540]]), k([[262, 700], [350, 690]])).dots(k([[300, 560], [262, 700], [280, 760], [350, 690]]));
    });
    f.line(poly([[432, 664], [592, 664]])).line(poly([[452, 712], [572, 712]])).line(poly([[432, 664], [452, 712]])).line(poly([[592, 664], [572, 712]])).line(smooth(ring(512, 366, 68, 10), true)).line(smooth(ring(512, 366, 44, 8), true), 4).thin([[482, 398], [540, 334]]);
    f.line('M512,606 C480,570 462,590 478,614 L512,648 L546,614 C562,590 544,570 512,606Z', 5).dots([[512, 96], [512, 250], [512, 520]]).cut();
    f.both((k) => {
      f.line(smooth(k([[462, 712], [420, 790], [452, 850], [470, 800], [512, 928]])), 6).line(smooth(k([[486, 712], [474, 764], [512, 838]])), 4.5).dots(k([[420, 790], [452, 850]]));
    });
    f.dots([[512, 928]]).cut();
    f.both((k) => {
      f.dots(k([[180, 300], [236, 400], [150, 480]]), 6).line(poly(k([[180, 276], [180, 324]])), 3).line(poly(k([[156, 300], [204, 300]])), 3);
    });
    return f;
  },
};
const svg = (s, n) => `<svg width="1024" height="1024" viewBox="0 0 1024 1024" style="display:block"><defs><filter id="g" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur in="SourceGraphic" stdDeviation="9" result="a"/><feColorMatrix in="a" values="1 0 0 0 0  0 .55 0 0 0  0 0 .12 0 0  0 0 0 .75 0" result="b"/><feGaussianBlur in="SourceGraphic" stdDeviation="3" result="c"/><feColorMatrix in="c" values="1 0 0 0 0  0 .68 0 0 0  0 0 .2 0 0  0 0 0 .9 0" result="d"/><feMerge><feMergeNode in="b"/><feMergeNode in="d"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs><g filter="url(#g)" fill="none" stroke="#fff0cc" stroke-linecap="round" stroke-linejoin="round">${s}<g fill="#fff3d6" stroke="none">${n}</g></g></svg>`;
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1024, height: 1024 } });
  const shot = async (html, h, out, vf) => {
    const png = path.join(TMP, 'fig.png');
    await p.setViewportSize({ width: 1024, height: h });
    await p.setContent(`<body style="margin:0;background:#000">${html}`);
    await p.screenshot({ path: png });
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', png, ...(vf ? ['-vf', vf] : []), '-c:v', 'libwebp', '-quality', '86', path.join(OUT, out)]);
  };
  for (const [id, make] of Object.entries(F)) {
    const f = make(), l = f.layers, st = f.still;
    await shot(svg(st.map((x) => x[0]).join(''), st.map((x) => x[1]).join('')), 1024, id + '.webp');
    if (l.length > 1) await shot(l.map((x) => svg(...x)).join(''), 1024 * l.length, 'act/' + id + '.webp', 'scale=768:-1');      // слои столбиком
  }
  await b.close();
})();
