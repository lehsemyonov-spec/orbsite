// Голосовое поздравление: запись с микрофона или готовый файл, до 20 секунд. Хранится вместе со сферой, звучит в ролике
// и заставляет фигурку и огонь пульсировать в такт (level). Никуда не отправляется.
export const VOICE_MAX = 20;
const $ = (s) => document.querySelector(s);
const time = (t) => `0:${String(Math.min(59, Math.round(t))).padStart(2, "0")}`;

// blob → { blob, buffer, dur, env }; env — громкость 30 раз в секунду, 0…1
export async function openVoice(blob, ac) {
  const buffer = await ac.decodeAudioData(await blob.arrayBuffer()), dur = Math.min(buffer.duration, VOICE_MAX), d = buffer.getChannelData(0), step = Math.floor(buffer.sampleRate / 30), env = [];
  for (let i = 0; i < dur * 30; i++) { let s = 0; for (let j = i * step; j < Math.min(d.length, (i + 1) * step); j += 4) s += d[j] * d[j]; env.push(Math.sqrt(s / (step / 4))); }
  const top = Math.max(0.02, env.slice().sort((a, b) => a - b)[Math.floor(env.length * 0.95)]);
  return { blob, buffer, dur, env: env.map((v) => Math.min(1, v / top)) };
}
// насколько громко в момент t: сглажено, чтобы огонь дышал, а не дёргался
export function level(v, t) {
  if (!v || t < 0 || t >= v.dur) return 0;
  const i = Math.floor(t * 30); let s = 0, n = 0;
  for (let k = -2; k <= 2; k++) if (v.env[i + k] != null) { s += v.env[i + k]; n++; }
  return n ? s / n : 0;
}
// звук загруженного видео: { buffer, dur } или null, если его нет или браузер не смог его достать
export async function openTrack(blob, ac) {
  try {
    const buffer = await ac.decodeAudioData(await blob.arrayBuffer()), d = buffer.getChannelData(0);
    let peak = 0; for (let i = 0; i < d.length; i += 16) peak = Math.max(peak, Math.abs(d[i]));
    return peak > 0.004 ? { buffer, dur: buffer.duration } : null;
  } catch (e) { return null; }
}
// звук видео: at — когда оно открылось, end — когда закрывается (секунды от этого момента)
export function playTrack(v, ac, outs, at, end) {
  const s = ac.createBufferSource(), g = ac.createGain(), t = ac.currentTime + at;
  s.buffer = v.buffer; s.connect(g); outs.forEach((o) => g.connect(o));
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.95, t + 0.5);
  g.gain.setValueAtTime(0.95, t + end - at - 0.2); g.gain.linearRampToValueAtTime(0.0001, t + end - at + 0.6);
  s.start(t); s.stop(t + end - at + 0.7);
  return () => { try { s.stop(); } catch (e) { /* уже */ } g.disconnect(); };
}
// играть голос в узлы outs через delay секунд (по часам звука — не опоздает, даже если страница занята); возвращает остановку
export function play(v, ac, outs, onEnd, delay = 0) {
  const s = ac.createBufferSource(), g = ac.createGain();
  // громкость выравниваем: тихая запись не потеряется
  let peak = 0; const d = v.buffer.getChannelData(0); for (let i = 0; i < d.length; i += 16) peak = Math.max(peak, Math.abs(d[i]));
  g.gain.value = Math.min(4, 0.9 / Math.max(0.05, peak));
  s.buffer = v.buffer; s.connect(g); outs.forEach((o) => g.connect(o));
  let on = true;
  const stop = () => { if (!on) return; on = false; try { s.stop(); } catch (e) { /* уже */ } g.disconnect(); if (onEnd) onEnd(); };
  s.onended = stop;
  s.start(delay ? ac.currentTime + delay : 0, 0, v.dur);
  return stop;
}

// поле «Голос» на третьем шаге. context() — AudioContext (по нажатию); onChange(voice | null); onBusy(идёт запись);
// onAsk() — сейчас спросим разрешение на микрофон
export function createVoiceField({ context, onChange, onBusy, onAsk }) {
  const box = $("#bVoice"), rec = $("#vRec"), file = $("#vFile"), hear = $("#vPlay"), del = $("#vDel"), label = $("#vLabel"), bar = $("#vBar"), err = $("#vErr");
  let voice = null, live = null, stopPlay = null, job = 0;
  const say = (t) => { err.textContent = t || ""; err.hidden = !t; };
  function draw() {
    box.dataset.state = live ? "live" : voice ? "ready" : "empty";
    rec.textContent = live ? "Остановить" : "Записать голос";
    label.textContent = live ? "0:00" : voice ? `Голос, ${time(voice.dur)}${voice.cut ? `. Взяли первые ${VOICE_MAX} секунд` : ""}` : "";
    hear.textContent = stopPlay ? "Стоп" : "Послушать";
    bar.style.transform = "scaleX(0)";
  }
  function set(v) { if (stopPlay) stopPlay(); voice = v; draw(); onChange(v); }
  async function take(blob, own) {
    const my = ++job;
    try { const v = await openVoice(blob, context()); if (my !== job) return; if (v.dur < 0.4) { say("Слишком коротко. Попробуй ещё раз."); draw(); return; } v.cut = !!own && v.buffer.duration > VOICE_MAX + 0.5; set(v); }
    catch (e) { if (my === job) { say("Не получилось открыть запись. Подойдут MP3, M4A, WAV, OGG или WebM."); draw(); } }
  }
  function stopLive(cancel) {
    if (!live) return;
    const l = live; live = null;
    l.cancel = cancel; clearInterval(l.timer);
    if (l.mr.state !== "inactive") l.mr.stop();
    l.stream.getTracks().forEach((t) => t.stop());
    onBusy(false);
    draw();
  }
  rec.addEventListener("click", async () => {
    if (live) return stopLive();
    say("");
    const ac = context(), my = ++job;
    onAsk();
    let stream;
    try {
      if (!navigator.mediaDevices || !window.MediaRecorder) throw Object.assign(new Error(), { name: "NotFoundError" });
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } });
    } catch (e) {
      if (my === job) say(e.name === "NotFoundError" ? "Микрофон не найден. Можно выбрать готовую запись." : "Нет доступа к микрофону. Разреши его в браузере или выбери готовую запись с диктофона.");
      return;
    }
    if (my !== job) { stream.getTracks().forEach((t) => t.stop()); return; }
    if (stopPlay) stopPlay();
    const type = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find((t) => MediaRecorder.isTypeSupported(t));
    const mr = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 64000 } : undefined), parts = [], l = { mr, stream, cancel: false };
    mr.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    mr.onstop = () => { if (!l.cancel) take(new Blob(parts, { type: mr.mimeType })); };
    // полоска показывает и время, и громкость
    const an = ac.createAnalyser(), src = ac.createMediaStreamSource(stream), data = new Uint8Array(256), t0 = performance.now();
    an.fftSize = 512; src.connect(an);
    l.timer = setInterval(() => {
      const t = (performance.now() - t0) / 1000;
      an.getByteTimeDomainData(data);
      let p = 0; for (const x of data) p = Math.max(p, Math.abs(x - 128) / 128);
      label.textContent = `${time(t)} из ${time(VOICE_MAX)}`;
      bar.style.transform = `scaleX(${Math.min(1, t / VOICE_MAX)})`;
      box.style.setProperty("--loud", Math.min(1, p * 2.2).toFixed(2));
      if (t >= VOICE_MAX) stopLive();
    }, 80);
    live = l;
    mr.start();
    onBusy(true);
    draw();
  });
  file.addEventListener("change", () => { const f = file.files[0]; file.value = ""; if (f) { say(""); take(f, true); } });
  hear.addEventListener("click", () => {
    if (stopPlay) return stopPlay();
    if (!voice) return;
    const ac = context();
    stopPlay = play(voice, ac, [ac.destination], () => { stopPlay = null; draw(); });
    draw();
  });
  del.addEventListener("click", () => { job++; set(null); });
  draw();
  return { get voice() { return voice; }, get live() { return !!live; }, quiet() { job++; stopLive(true); if (stopPlay) stopPlay(); }, reset() { this.quiet(); say(""); voice = null; draw(); } };
}
