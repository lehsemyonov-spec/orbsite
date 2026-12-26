// Музыка ролика: наша музыкальная шкатулка (её играет film.js) или своя запись человека. Своя следует тому же расписанию:
// почти стихает под голосом и под звуком видео, в конце плавно гаснет (playMusic в film.js).
const LIMIT = 15 * 1024 * 1024, KEEP = 120;          // с: ролик длиннее не бывает, остальное в памяти не держим
const PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>', STOP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7h10v10H7z"/></svg>';

// blob → { blob, name, v, buffer, gain }; gain выравнивает громкость: тихая и громкая запись звучат одинаково
export async function openMusic(blob, name, v, ac) {
  const all = await ac.decodeAudioData(await blob.arrayBuffer()), n = Math.min(all.length, Math.round(KEEP * all.sampleRate)), chs = Math.min(2, all.numberOfChannels);
  const buffer = ac.createBuffer(chs, n, all.sampleRate);
  let s = 0, k = 0;
  for (let c = 0; c < chs; c++) { const d = all.getChannelData(c).subarray(0, n); buffer.copyToChannel(d, c); for (let i = 0; i < n; i += 8) { s += d[i] * d[i]; k++; } }
  return { blob, name, v, buffer, gain: Math.min(4, 0.11 / Math.max(0.004, Math.sqrt(s / k))) };
}

// поле «Музыка» в каждой из boxes. context() — AudioContext; sample() — начать образец шкатулки, возвращает остановку;
// onChange(своя музыка | null); onPlay(on) — пошло или кончилось прослушивание
export function createMusicField({ boxes, context, sample, onChange, onPlay }) {
  let track = null, own = false, playing = null, job = 0, off = false;      // track — выбранный файл, own — играет он, а не шкатулка
  const ui = boxes.map((box, i) => {
    box.innerHTML = `<p class="look__say">Эта музыка играет в ролике. Когда звучит голос или видео, она сама стихает.</p>
      <div class="music__row"><label><input type="radio" name="music${i}" value="box"><span><b>Музыкальная шкатулка</b><small>Наша, играет сама, если не выбрать свою</small></span></label><button class="music__play" type="button" aria-label="Послушать шкатулку">${PLAY}</button></div>
      <div class="music__row"><label><input type="radio" name="music${i}" value="own"><span><b></b><small></small></span></label><button class="music__play" type="button" aria-label="Послушать свою музыку">${PLAY}</button><label class="music__file"><input type="file" accept="audio/*,.mp3,.m4a,.wav,.ogg,.flac"><span></span></label></div>
      <p class="builder__error" role="alert" hidden></p>`;
    const [a, b] = box.querySelectorAll(".music__row"), q = (x, s) => x.querySelector(s);
    return { box: q(a, "input"), boxPlay: q(a, "button"), row: b, own: q(b, "input[type=radio]"), name: q(b, "b"), note: q(b, "small"), ownPlay: q(b, "button"), file: q(b, "input[type=file]"), pick: q(b, ".music__file span"), err: q(box, ".builder__error") };
  });
  const say = (t) => ui.forEach((u) => { u.err.textContent = t || ""; u.err.hidden = !t; });
  function draw() {
    for (const u of ui) {
      u.box.checked = !own; u.own.checked = own;
      u.name.textContent = track ? track.name : "Своя музыка";
      u.note.textContent = track ? "Твоя запись, играет с начала" : "MP3, M4A, WAV или OGG, до 15 МБ";
      u.pick.textContent = track ? "Заменить" : "Загрузить";
      u.ownPlay.hidden = !track;
      u.row.classList.toggle("is-empty", !track);
      u.boxPlay.innerHTML = playing && playing.kind === "box" ? STOP : PLAY;
      u.ownPlay.innerHTML = playing && playing.kind === "own" ? STOP : PLAY;
      [u.box, u.own, u.file, u.boxPlay, u.ownPlay].forEach((x) => { x.disabled = off; });
    }
  }
  function hush() { if (!playing) return; const p = playing; playing = null; clearTimeout(p.timer); p.stop(); onPlay(false); draw(); }
  function play(kind) {
    const same = playing && playing.kind === kind;
    hush();
    if (same || off) return;
    const ac = context();
    if (!ac) return;
    onPlay(true);
    let stop;
    if (kind === "box") stop = sample();
    else {
      const s = ac.createBufferSource(), g = ac.createGain();
      s.buffer = track.buffer; g.gain.value = track.gain; s.connect(g); g.connect(ac.destination); s.start();
      stop = () => { try { s.stop(); } catch (e) { /* уже */ } g.disconnect(); };
    }
    playing = { kind, stop, timer: setTimeout(hush, Math.min(15, kind === "own" ? track.buffer.duration : 15) * 1000) };
    draw();
  }
  function choose(on) { if (on === own) return; hush(); own = on; draw(); onChange(own ? track : null); }
  ui.forEach((u) => {
    u.box.addEventListener("change", () => choose(false));
    u.own.addEventListener("change", () => { if (track) choose(true); else { draw(); u.file.click(); } });
    u.boxPlay.addEventListener("click", () => play("box"));
    u.ownPlay.addEventListener("click", () => play("own"));
    u.file.addEventListener("change", async () => {
      const f = u.file.files[0], my = ++job;
      u.file.value = "";
      if (!f) return;
      say(""); hush();
      if (f.size > LIMIT) { say("Файл больше 15 МБ. Возьми MP3 или вырежи нужный кусочек."); return; }
      u.note.textContent = "Открываем…";
      try {
        const t = await openMusic(f, f.name.replace(/\.[^.]+$/, "").slice(0, 80) || "Своя музыка", Math.random().toString(36).slice(2, 10), context());
        if (my !== job) return;
        track = t; own = true; draw(); onChange(track);
      } catch (e) { if (my === job) { draw(); say("Не получилось открыть запись. Подойдут MP3, M4A, WAV или OGG."); } }
    });
  });
  draw();
  return {
    hush,
    set(t) { job++; hush(); say(""); track = t; own = !!t; draw(); },      // музыка сохранённой сферы или null
    lock(on) { off = on; if (on) hush(); draw(); },
  };
}
