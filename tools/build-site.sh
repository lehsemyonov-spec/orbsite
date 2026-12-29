#!/usr/bin/env bash
# Собирает готовый сайт в dist/. Запуск из корня проекта:
#   bash tools/build-site.sh [адрес сайта] [server | cf]
# адрес нужен картинке для мессенджеров (на Netlify берётся сам из $URL); server — рядом есть сервер, cf — сервер на Cloudflare
set -euo pipefail
site="${1:-${URL:-}}"; site="${site%/}"
[ -d assets ] && [ -f index.html ] || { echo "Запусти из корня проекта"; exit 1; }
rm -rf dist && mkdir dist
cp -r index.html styles.css ./*.js assets fonts vendor dist/
rm -rf dist/assets/src
# Видео — самое тяжёлое, поэтому браузер хранит его год и не качает заново. В имени папки отпечаток содержимого:
# поменялось видео — поменялся адрес, и посетители сразу получат новое.
v="video/$(cat assets/*.mp4 assets/*.webm | sha1sum | cut -c1-10)"
mkdir -p "dist/$v"
mv dist/assets/*.mp4 dist/assets/*.webm "dist/$v/"
sed -i -E "s#assets/([a-z-]+)\.(mp4|webm)#$v/\1.\2#g" dist/index.html dist/main.js
sed -i "s#\`assets/\${name}\.\${#\`$v/\${name}.\${#g" dist/main.js
# Те же ролики лежат на GitHub Pages (ветка media, папка с тем же отпечатком): живой сайт берёт их оттуда, а свои держит про запас.
# Чего-то там не хватает — остаёмся на своих
if [ "${NETLIFY:-}" = true ] || [ -n "${MEDIA:-}" ]; then
  far="${MEDIA:-https://lehsemyonov-spec.github.io/orbsite}/$v/"; ok=1
  for f in probe.bin $(cd "dist/$v" && ls); do curl -sfI -m 20 --retry 2 -o /dev/null "$far$f" || { echo "На GitHub Pages нет $f"; ok=; break; }; done
  if [ -n "$ok" ]; then sed -i "s#<html #<html data-media=\"$far\" #" dist/index.html; echo "Ролики: $far"; else echo "Ролики — со своего сайта"; fi
fi
if grep -nE 'assets/[^"`]*\.(mp4|webm)' dist/index.html dist/main.js; then echo "Остались старые адреса видео"; exit 1; fi
[ -n "$site" ] && sed -i "s|content=\"/assets/share.jpg\"|content=\"$site/assets/share.jpg\"|" dist/index.html
if [ "${2:-}" = server ] || [ "${NETLIFY:-}" = true ]; then sed -i 's/<html /<html data-server /' dist/index.html; fi
if [ "${2:-}" = cf ]; then
  sed -i 's/<html /<html data-server="cf" /' dist/index.html
  printf '%s\n' '/video/*' '  Cache-Control: public, max-age=31536000, immutable' '/fonts/*' '  Cache-Control: public, max-age=31536000, immutable' '/assets/*' '  Cache-Control: public, max-age=604800, stale-while-revalidate=2592000' '/vendor/*' '  Cache-Control: public, max-age=2592000' > dist/_headers
fi
echo "Готово: dist/ ($(du -sh dist | cut -f1)), видео в $v"
