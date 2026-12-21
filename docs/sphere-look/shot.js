const { chromium } = require('playwright'); const fs = require('fs');
// node shot.js out "query" t yaw [pitch]
(async () => { const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  await Promise.all(process.argv.slice(2).map(async (a) => { const [out, qs, t, yaw, pitch] = a.split('|'); const p = await b.newPage(); p.on('pageerror', e => console.log(out, e.message)); p.on('console', m => m.type() === 'error' && console.log(out, m.text().slice(0, 600)));
    await p.goto('http://localhost:8082/?' + qs); await p.waitForFunction(() => window.ready, null, { timeout: 25000 }); const s = Date.now();
    const d = await p.evaluate(([t, y, r]) => { draw(+t, +y, +r || 0); return document.querySelector('canvas').toDataURL('image/png'); }, [t, yaw, pitch]);
    fs.writeFileSync(out + '.png', Buffer.from(d.split(',')[1], 'base64')); console.log(out, Date.now() - s, 'ms'); }));
  await b.close(); })();
