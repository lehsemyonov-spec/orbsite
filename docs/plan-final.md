# Завершение сервиса: идеи, этапы, промты

Получено после сдачи пунктов 1–7 (`docs/spec-sphere-constructor.md`). Статус: итерации 1–5 сделаны (в 4-й конверт нарисован кодом, до картинок).

## Идеи заказчика (дословно)

> 1) я думаю пункт "подарить сферу" можно как-то иначе сделать, например при открытии открывается фон конверта, где буквы набираются декоративным шрифтом (почта и текст, как в отправке gmail почты, только на фоне конверта). Далее, там где смотреть мои сферы будет фон стеллажа и на нем будут лежать сферы, это будет картинка, сделанная в gpt. Однако механика лежащих сфер должна быть такой: в области каждой сферы на стеллаже будет мигание (если у пользователя 1 сфера, то на стеллаже будет мигать 1 сфера, если 2, то будет мигать 2 и так далее. При нажатии на мигание будет открываться эта сфера с поздравлением внутри. По правкам: текст внутри поздравительной сферы должен выделяться сильнее. В идеале сделать итоговую функцию самой видеооткрытки таким образом, чтобы можно выбрать фон для нее, либо отправить без фона (в этом случае фон будет по умолчанию черным). Также есть идея реализовать сферу так, чтобы на 1 из ее сторон была морда барана (2027 год - год овцы). Для финала надо сделать ролик, на котором будет показано еще большее приближение к пульсару, засвет и первичный фон сайта. Для этого мне нужны 2 картинки, чтобы я сгенерировал видео. + промт для стеллажа со сферами по стилистике сайта тоже пропиши.

Ролик к пульсару заменяет прежнюю идею возвращения домой с НЛО.

## Итерации

Одна итерация — один проверенный и опубликованный результат; следующая начинается после отзыва заказчика.

1. **Текст и фон открытки — сделано.**
2. **Новый вид сферы — сделано.** Огонь внутри, хрустальные грани с бликами, настоящее свечение, золотой снег; на телефоне
   облегчённо. Сборка, кольца и новогодний текст не меняются. Сторона с бараном, если картинка готова.
   В конце — новый референс сферы для стеллажа. Нужно: картинка барана.
3. **Стеллаж «Мои сферы» — сделано.** Хранение нескольких сфер вместо одной (уже сохранённую перенести); мигают первые N мест
   по числу сфер; нажатие открывает сферу. Пункт меню «Мои сферы» и «Ваша сфера» в навигации ведут сюда.
   Нужно: стеллаж горизонтальный и вертикальный, **сгенерированный после итерации 2** (с новым референсом сферы).
4. **Конверт «Подарить сферу» — сделано.** Поля «Кому» (почта), «Тема», текст письма, выбор сферы (поэтому после итерации 3);
   декоративный шрифт с кириллицей, буквы появляются по мере набора. Нужно: картинки конверта.
5. **Финальный ролик — сделано** вместо временной вспышки в `homeFromSphere()`. Ни от чего не зависит, можно раньше.
   Ролик получен: `assets/src/home-from-pulsar.mp4` (1280×720, 5 с: петля обломков → белый → главный экран).
6. **Сдача.** Сделано: «Пропустить анимацию» только с `?dev`, подпись внизу (без имени), сборка для Netlify,
   «Истории» убраны, страница «О нас», цвет сферы, галерея фонов. Осталось: имя в подпись; Safari и iPhone (запись открытки
   обязательно); плавность на реальных устройствах; публикация на Netlify.

## Предложено, ждёт подтверждения

- На стеллаже 8 мест; если сфер больше — следующая «полка» листанием.

## Отправка письма — решено

Через почту человека, без сервера: открывается его почта с готовым адресом, темой и текстом; видео он
прикрепляет сам (на телефоне — через «Поделиться»). Обещание «остаётся только на твоём устройстве» не меняется.

## Вход — сделан условным

Решение заказчика: сайт для друзей, вход символический. Ник и отпечаток пароля в localStorage, сферы привязаны к нику
(`owner`), сервера нет. Настоящие аккаунты — если понадобятся сферы на разных устройствах.

Предложение: Netlify Functions + Netlify Blobs (отдельная база не нужна), логин — ник в Telegram, пароль, код
восстановления. Фото и видео тогда хранятся на сервере: обещание «остаётся только на твоём устройстве» (форма,
«О нас») для вошедших нужно переписать.

Фоны «Окно» и «Космос» убраны из выбора (`gone` в `walls.js`). Ждём новые: космос + уют + праздник (id: `porthole`, `moon`,
`station`, `sleigh`, `planetarium`) — запросы ниже, в разделе промтов.

Фоны и фигурки получены и добавлены (11 картинок, кот, домик, снегирь). Не сгенерирован только `street`.

## Платные мелочи — предложение, ждёт решения

Правило: всё нынешнее остаётся бесплатным, платное только украшает; дарят и смотрят бесплатно всегда.

- Что продавать: дизайны сферы (радужная, северное сияние, звёздное небо), наборы фонов, позже — музыка в открытке.
- Где видно: те же ряды «Цвет сферы» и «Фон открытки», платное — с замочком. Примерить на своей сфере можно сразу,
  платить — только чтобы скачать открытку или добавить в библиотеку.
- Сделано пробно и пока открыто всем: «Радужная», «Северное сияние», «Звёздная ночь» (`trial` в `COLORS`), галерея.
- Другие идеи: «живой конверт» — ссылка, по которой получатель сам разбивает сферу (нужен сервер); общая сфера от
  нескольких друзей; сезонные наборы; сфера на заказ; открытка в 4K и вертикальная; печать кадра.
- Галерея форм — сделаны сердце, леденец, барашек (`shapes.js`). Дизайны ещё три: галактика, ёлка, перламутр.
- Подарок по ссылке — сделан без сервера; фото в ссылку не помещается, для него нужен сервер (Netlify Functions + Blobs).
- Ещё: наборы по поводам; голос и музыка внутри; свои фото-фоны; дольше ролик и без подписи; доставка в назначенный час;
  адвент-календарь; настоящий шар или фигурка на заказ; корпоративные открытки с логотипом; чаевые; промокоды партнёров.
- В коде: пометка `pack` у записи в `COLORS` / `WALLS` и список открытых наборов у человека.
- Этап 1, без сервера: страница поддержки (Boosty, CloudTips) → код → ввод кода открывает набор. Код можно переслать,
  для друзей это приемлемо.
- Этап 2, если покупают: оплата на сайте и проверка на сервере (функция Netlify + платёжный сервис); тогда нужны
  настоящие аккаунты и статус самозанятого.

## Wow — идеи, ждут решения

1. Получатель сам открывает подарок: ссылка → тёмная комната → разбить лёд → сфера с его именем.
2. Сфера в руке: камера телефона, сфера парит над ладонью; наклон телефона двигает блики.
3. Голос внутри: запись 10 с, огонь пульсирует в такт.
4. Финал для получателя: снег и огоньки собираются в его имя.

## Промты

### Фоны открытки (`assets/walls/`)

По одной картинке, 1536×1024 или шире, горизонтально. К каждой приложить `3-ref-window.png` как образец света.

```
Create a landscape background image for a video postcard, 16:9 composition, 1536x1024.
Scene: [СЦЕНА].
A large glowing crystal ball will be added later exactly in the center by code, so the central area, about half of the image width and 80% of its height, must stay calm, dark and free of important objects. Interesting details stay near the left and right edges and at the bottom.
Light and mood: match the attached image. Winter night, deep dark tones, soft warm accents, photorealistic, cinematic, quiet and nostalgic.
No text, no logos, no people, no hands, no glass balls, no spheres.
```

Сцены (англ., вместо [СЦЕНА]) и имена файлов:

- `fireplace` — a stone fireplace with glowing embers at the left edge, a wool blanket on an armchair at the right edge, the wall between them lost in darkness
- `tree` — a dark living room at night, part of a Christmas tree with warm string lights at the right edge, wrapped gifts in the bottom corner, a frosted window far left
- `forest` — a snowy pine forest at night, tall firs at both edges, a narrow path and tiny warm cabin lights far away at the bottom, dark empty sky in the center
- `aurora` — a quiet frozen lake at night, faint green and violet northern lights near the top edges, dark mountains low at the bottom, calm dark sky in the center
- `street` — an old town street in falling snow at night, glowing street lamps and shop windows at both edges, the middle of the street dissolving into dark blue fog

Запас: ночной зимний лес с тропинкой; камин с тлеющими углями; ёлка с тёплой гирляндой сбоку; северное сияние
над снежным полем; заснеженная улица старого города с фонарями; деревянный стол с мандаринами и еловыми ветками.

Общее для картинок: 1536×1024 (горизонтальная) и 1024×1536 (вертикальная), PNG. Главное — в средних 60 % ширины
и 75 % высоты: края обрезаются на разных экранах.

### 1. Финальный ролик (первый + последний кадр)

Первый кадр: `1-video-start-pulsar.png` (кадр 0 `assets/debris-loop.mp4`).
Последний кадр: `2-video-end-home.png` (кадр 0 `assets/src/loop.mp4` = `assets/hero.webp`).
Формат как у прежних роликов: 1344×768, 24 к/с, 5–6 с.

```
One continuous first-person shot, no cuts. Start exactly on the first frame: a blue pulsar on the horizon above a dark plain covered with small blue lights. The camera flies straight forward toward the pulsar, slowly at first, then accelerating smoothly. The lights on the ground stream past below, the floating dark shards drift out of frame to the left and right. The pulsar grows and stays centered horizontally until its light fills the whole frame.

At about 60% of the video the frame is completely white for a brief moment. The white light then turns from cold blue-white to warm amber and gently fades, gathering into a single glowing glass sphere with swirling orange fire inside. Out of the glow appears a dark, quiet living room at night and an open hand below the sphere, exactly as in the last frame.

The composition of the last frame is locked: the hand and the sphere are already in their final positions when they become visible and only the light fades. The final half second is almost still. Cinematic, soft volumetric light, deep blacks, smooth motion.

No cuts, no camera shake, no text, no logos, no people, no extra objects, no morphing of the hand or fingers, no lens dirt.
```

### 2. Стеллаж, горизонтальный

Приложить: `2-video-end-home.png` (свет и настроение), `3-ref-window.png` (дерево, снег), `4-ref-sphere.png` (новая потухшая сфера, снята после итерации 2).

```
Create a landscape background image, 1536x1024, for an interactive website.

Scene: an old dark wooden shelving unit in a cozy cabin living room on a winter night, seen strictly from the front, camera level, no perspective tilt. Two long horizontal shelves, one above the other.

On the shelves lie exactly 8 glass spheres: 4 on the upper shelf and 4 on the lower shelf. All 8 are the same size, evenly spaced, fully visible, not touching or overlapping each other, each resting in a small dark wooden ring stand. Columns are aligned: every lower sphere is directly below an upper one.

Sphere design: copy it from the attached sphere reference. A faceted crystal ball with large irregular polygonal facets, thin fine golden seams between them and frozen swirls of dark amber smoke inside. The spheres are asleep: they emit no light, darker than the reference, deep smoky amber, with just a faint reflection on a few facets.

Placement: all 8 spheres stay within the central 60% of the image width and the central 75% of the height. The outer left and right areas contain only dark wood, a hint of a frosted window with snow on one side and soft shadow on the other. The top strip is dark and empty.

Light and mood: match the attached hand image and the snowy window image. Deep near-black browns, one soft warm amber light source from the side, gentle falloff, quiet, nostalgic, photorealistic, cinematic. The image is dark overall, so that glowing effects added later stand out.

No text, no numbers, no logos, no people, no hands, no Christmas tree, no garlands, no candles, no other round objects.
```

### 3. Стеллаж, вертикальный (телефон)

Приложить: готовый горизонтальный стеллаж и `4-ref-sphere.png`.

```
Recreate the attached shelf scene as a portrait background image, 1024x1536, for the phone version of the same website. Same wood, same light, same spheres, same mood, strictly frontal view.

Now there are four horizontal shelves with exactly 2 spheres on each, 8 spheres in total, all the same size, evenly spaced, aligned in 2 columns and 4 rows, fully visible, not touching. All spheres stay within the central 60% of the width and between 14% and 86% of the height. The top strip is dark and empty.

The spheres are asleep and emit no light. No text, no numbers, no logos, no people, no other round objects.
```

### 4. Морда барана (сторона сферы)

Приложить: `4-ref-sphere.png`.

```
A square image, 1024x1024: the face of a ram, strictly frontal and symmetrical, with two large spiral horns, calm and kind expression. Drawn as a futuristic constellation hologram: thin glowing golden lines and small bright star points forming a faceted geometric pattern, with slightly brighter horns and eyes. Warm gold and amber only.

The background is pure flat black #000000 with no gradient, no stars and no vignette. The whole head with horns fits inside a centered circle covering 80% of the image, with nothing touching the edges.

Elegant, festive, premium, clean lines readable at a small size. No text, no zodiac symbols, no frame, no body, no realistic fur.
```

### Фоны «космос, уют и праздник»

```
Create a landscape background image for a festive New Year video postcard, 16:9 composition, 1536x1024.
Scene: [СЦЕНА].
A large glowing crystal ball will be added later exactly in the center by code. Keep the central area, about half of the image width and 80% of its height, simple and softly blurred: one even, rich, medium-dark color with no objects and no bright highlights. All interesting details stay near the left and right edges and at the bottom, sharp and colorful.
Light and mood: cozy space fairy tale, New Year magic, saturated deep blues and violets with warm amber lights, photorealistic, cinematic, premium holiday card.
No text, no numbers, no logos, no people, no hands, no glass balls or planets in the center.
```

- `porthole` — inside a cozy spaceship cabin, warm knitted blankets, a mug of cocoa and a tiny decorated Christmas tree at the left and right edges, brass porthole frames with colorful nebulae behind them, a soft deep-indigo wall in the center
- `moon` — the surface of the Moon as a snowy field, small igloo-like houses with glowing windows and garlands at both edges, a decorated Christmas tree on the right, the Earth small in the upper left corner, a smooth deep-blue starry sky in the center
- `station` — a little orbital station dressed for New Year, string lights and fir garlands along the metal frames at both edges, wrapped gifts floating weightlessly near the bottom corners, a violet-pink nebula softly blurred in the center
- `sleigh` — a snowy hill at the bottom with a wooden sleigh full of gifts on the right and fir trees with golden lights on the left, a huge glittering Milky Way arching along the top edge, a smooth deep teal-to-violet sky in the center
- `planetarium` — a cozy attic room with a slanted glass roof, a brass telescope with a red ribbon on the left, an armchair, books and candles on the right, a Christmas garland along the bottom, a soft dark-blue starry sky through the glass in the center

### 4а. Другие фигурки (`assets/figures/`)

Приложить готового барана (`assets/ram.webp`) как образец линий. Вместо [ФИГУРКА]:

- `cat` — a cat curled up asleep in a ball, seen from the front, tail wrapped around its paws, tiny calm smile
- `house` — a small cozy wooden house with a snowy roof, a glowing window and a curl of smoke rising from the chimney
- `bird` — a plump bullfinch sitting on a rowan branch with a cluster of berries, body turned slightly to the side

```
A square image, 1024x1024: [ФИГУРКА]. Match the style of the attached ram image exactly: a futuristic constellation hologram made of thin glowing golden lines and small bright star points forming a faceted geometric pattern, with the key details slightly brighter. Warm gold and amber only.

The background is pure flat black #000000 with no gradient, no stars and no vignette. The whole figure fits inside a centered circle covering 80% of the image, with nothing touching the edges.

Elegant, festive, premium, clean lines readable at a small size. No text, no frame, no realistic fur or textures, no solid fills, no ground, no shadow.
```

### 5. Конверт, горизонтальный и вертикальный

Приложить: `2-video-end-home.png`, `3-ref-window.png`.

```
Create a landscape background image, 1536x1024, for a letter-writing screen on a website.

Top-down view, strictly flat, no perspective: on a dark wooden table lies a large open envelope of thick warm cream paper with its flap opened upwards. A blank sheet of letter paper is pulled out of the envelope and lies in front of it, facing the viewer. The sheet is completely empty: text will be added later by code. It is straight, not rotated, evenly lit, with a subtle paper texture, and it takes the central 55% of the image width and the central 75% of the height.

Around it, near the edges only: a broken wax seal in deep amber, a small sprig of fir, a few soft snowflakes, and a warm glow from a lamp outside the frame.

Light and mood: match the attached images. Deep dark browns, warm amber light, a cold blue hint of a winter night at one edge, photorealistic, quiet and nostalgic.

No text, no handwriting, no lines on the paper, no stamps with writing, no logos, no hands, no pens.
```

Вертикальный — приложить готовый горизонтальный:

```
Recreate the attached envelope scene as a portrait background image, 1024x1536, for the phone version of the same website. Same table, paper, light and mood, strictly top-down. The blank sheet of letter paper is taller and takes the central 62% of the width and the central 75% of the height, straight, empty and evenly lit. Decorative details stay near the edges. No text, no handwriting, no logos, no hands.
```
