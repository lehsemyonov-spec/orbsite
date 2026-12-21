// Сохранить файл на устройство. В артефакте claude.ai страница сама файлы не скачивает — через платформу
// (с подтверждением). Если сохранить нельзя, бросает ошибку с текстом для человека (userText).
export async function saveFile(c) {
  let dl = null;
  try { dl = window.claude && window.claude.use ? await window.claude.use("downloads") : null; } catch (e) { dl = null; }
  if (dl) {
    try { await dl.save({ filename: c.name, data: c.blob }); return true; }
    catch (e) {
      if (e && (e.code === "declined" || e.code === "rate_limited")) return false;
      if (e && e.code === "host_unavailable") throw Object.assign(new Error("save"), { userText: "Здесь файл не сохранить — открой страницу в браузере или на компьютере." });
    }
  }
  const url = URL.createObjectURL(c.blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: c.name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return true;
}
