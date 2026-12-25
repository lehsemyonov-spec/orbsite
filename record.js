// Запись открытки без реального времени: каждый кадр рисуется столько, сколько нужно, и встаёт в файл точно на своё место,
// поэтому рывков в файле нет, даже если компьютер занят. Звук сводится заранее одной дорожкой. Нужен WebCodecs;
// где его нет — запись по-старому, через MediaRecorder (sphere.js).
let lib = null;
const load = () => (lib ||= import("./vendor/mediabunny.min.js").catch((e) => { lib = null; throw e; }));
// передышка для страницы между кадрами; работает и в свёрнутой вкладке, где таймеры замедлены
const ch = new MessageChannel(), waiting = [];
ch.port1.onmessage = () => { const f = waiting.shift(); if (f) f(); };
const breathe = () => new Promise((r) => { waiting.push(r); ch.port2.postMessage(0); });

// Что умеет браузер: { video, audio } — кодеки и reader — покадровое чтение видео пользователя; null — нужна запись по-старому.
export async function prepare({ w, h, bitrate, video }) {
  if (!window.VideoEncoder || !window.AudioEncoder || !window.OfflineAudioContext) return null;
  try {
    const M = await load();
    const [vc, ac] = await Promise.all([M.getFirstEncodableVideoCodec(["avc"], { width: w, height: h, bitrate }), M.getFirstEncodableAudioCodec(["aac", "opus"], { numberOfChannels: 2, sampleRate: 48000, bitrate: 160000 })]);
    if (!vc || !ac) return null;
    let reader = null;
    if (video) {
      const input = new M.Input({ source: new M.BlobSource(video), formats: [M.MP4, M.QTFF, M.WEBM, M.MATROSKA] }), track = await input.getPrimaryVideoTrack();
      if (!track || !(await track.canDecode())) return null;
      const t0 = await track.getFirstTimestamp(), tw = track.displayWidth, th = track.displayHeight, k = Math.min(1, Math.max(w / tw, h / th));
      const sink = new M.CanvasSink(track, { width: Math.max(2, Math.round((tw * k) / 2) * 2), height: Math.max(2, Math.round((th * k) / 2) * 2), fit: "fill", poolSize: 3 });
      reader = { first: async () => (await sink.getCanvas(t0)).canvas, frames: (list) => sink.canvasesAtTimestamps(list.map((t) => t + t0)) };
      reader.still = await reader.first();       // заодно проверка, что файл и правда читается
    }
    return { M, vc, ac, reader };
  } catch (e) { return null; }
}

// from, dur — когда в ролике идёт видео и сколько; paint(t) — нарисовать момент t; show(canvas) — кадр видео пользователя.
// stopped() — запись отменили. Возвращает Blob или null, если отменили.
export async function render({ kit, canvas, fps, len, bitrate, sound, from, dur, paint, show, stopped, onProgress, onSlow }) {
  const { M, vc, ac, reader } = kit, out = new M.Output({ format: new M.Mp4OutputFormat({ fastStart: "in-memory" }), target: new M.BufferTarget() });
  const vs = new M.CanvasSource(canvas, { codec: vc, bitrate, keyFrameInterval: 2 }), as = new M.AudioBufferSource({ codec: ac, bitrate: 160000 });
  out.addVideoTrack(vs, { frameRate: fps });
  out.addAudioTrack(as);
  const N = Math.round(len * fps), i0 = Math.ceil(from * fps), n = reader ? Math.ceil(dur * fps) : 0;
  const frames = n ? reader.frames(Array.from({ length: n }, (_, i) => Math.max(0, i0 / fps - from + i / fps))) : null;
  let audio = null, slow = 0;
  try {
    await out.start();
    audio = as.add(sound).then(() => as.close());
    audio.catch(() => {});
    if (reader) show(reader.still);
    for (let i = 0; i < N; i++) {
      if (stopped()) { await out.cancel(); return null; }
      const t0 = performance.now();
      if (frames && i >= i0 && i < i0 + n) { const f = await frames.next(); if (f.value) show(f.value.canvas); if (stopped()) continue; }
      paint(i / fps);
      await vs.add(i / fps, 1 / fps);            // ждёт, если кодировщик не успевает
      await breathe();
      onProgress((i + 1) / N);
      slow += (performance.now() - t0 - slow) * 0.1;
      if (i > 20 && slow > 60 && onSlow) { onSlow(); slow = 0; }
    }
    vs.close();
    await audio;
    await out.finalize();
    return new Blob([out.target.buffer], { type: "video/mp4" });
  } catch (e) { try { await out.cancel(); } catch (e2) { /* уже */ } throw e; }
  finally { if (frames) frames.return().catch(() => {}); }
}
