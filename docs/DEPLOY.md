# DEPLOY — CHIB Battle на GitHub Pages

**Дата:** 27.11.2026  
**Статус:** опубликовано, сборка Pages успешна, сайт и 4 пилотных спрайта отвечают 200.  
**Актуальный коммит:** `bf98d9b9571e9344173768c78e68d6b3f4954c19` (третий деплой, пилотные чиби-спрайты).

## Обновление 27.11.2026 — пилотные чиби-спрайты

| Параметр | Значение |
|---|---|
| Коммит | `bf98d9b9571e9344173768c78e68d6b3f4954c19` (`bf98d9b`) |
| Сообщение | `feat: integrate chibi pilot sprites` |
| Родитель | `76326d6` |
| Push | `origin/main`, fast-forward `76326d6..bf98d9b`, без force |
| Сборка Pages | `built`, ошибок нет (22,3 с, build id `1409379264`) |
| Pages URL | <https://pavletcheck.github.io/chib-battle/> |

**Что вошло:**

- `src/game/sprites.js` — новый runtime-слой: `SpriteLibrary`, `SpriteAnimator`, `parseSpriteManifest()`; манифест грузится относительно своего URL, PNG предзагружаются параллельно, у каждой загрузки таймаут 5 с.
- `src/game/renderer.js` — отрисовка пилотных карт из атласов с пивотом у стоп, blob-тенью, кольцом команды и HP-баром поверх; death-ghost на 0,6 с и win-клип на последнем кадре. Остальные карты идут прежним primitive-путём.
- `src/game/battle.js`, `src/game/entities.js` — только визуальные метки `animAttackAt` / `animHitAt`. Урон, HP, стоимости, тайминги и таргетинг не менялись.
- `src/main.js` — параллельная загрузка данных и спрайтов; ошибка спрайтов не блокирует старт, остаётся primitive fallback.
- `src/ui/hud.js`, `src/styles.css` — idle-кадр атласа как фоновая миниатюра в руке для 4 пилотных карт (`.card--sprite`), остальные 8 карт без изменений.
- `src/data/cards.json` — только текстовые пути `visual.sprite` у `knight`, `archer`, `goblins`, `lightningRod`; статы и описания не тронуты.
- `assets/sprites/chibi/` — `manifest.json` и 4 PNG.
- `docs/SPRITE_INTEGRATION.md` — контракт атласов, клипов, fallback и инструкция для оставшихся 8 карт.

**Размер runtime-ассетов:**

| Файл | Байт |
|---|---:|
| `assets/sprites/chibi/knight.png` | 259 775 |
| `assets/sprites/chibi/archer.png` | 242 564 |
| `assets/sprites/chibi/goblins.png` | 265 559 |
| `assets/sprites/chibi/lightningRod.png` | 386 723 |
| `assets/sprites/chibi/manifest.json` | 4 023 |
| **Итого** | **1 158 644** |

**Проверки перед push:**

- `node --check` для `sprites.js`, `renderer.js`, `entities.js`, `battle.js`, `main.js`, `hud.js` — 0 ошибок.
- `cards.json`, `balance.json`, `arena.json`, `manifest.json` парсятся; `validateGameData()` — OK, 12 карт, версия данных 0.3.0.
- `node src/game/headlessTest.js` — 62 OK, 0 FAIL.
- Локальный сервер `http://localhost:8001/`: `manifest.json` и 4 PNG — 200 (`application/json` / `image/png`).
- Headless Chrome (CDP, 812×375): заголовок `CHIB Battle — прототип`, загрузка 2,2 с, 0 ошибок консоли, 0 исключений, 0 ответов ≥ 400, 0 сетевых сбоев.
- `spriteDebug` после деплоя 4 пилотных карт: `sprites = 6` (knight, archer, три goblins, lightningRod), `byId` содержит только пилотные id; `giant`, `riveter`, `saltWell` — `fallback = 3`, то есть примитивы.
- `sprites.summary()` — `ok = true`, `loaded = [knight, archer, goblins, lightningRod]`, `failures = []`, `errors = []`.

**Проверки после push:**

- Build `bf98d9b` — `built`, 22,3 с, ошибок нет.
- `Invoke-WebRequest` для `/`, `manifest.json`, 4 PNG, `/src/game/sprites.js`, `/src/data/cards.json`, `/.nojekyll` — все **200**; PNG отдаются как `image/png`, манифест — `application/json`.
- Headless Chrome на <https://pavletcheck.github.io/chib-battle/>: заголовок `CHIB Battle — прототип`, подпись «12 карт · колода 8, рука 4 · версия данных 0.3.0», после «В бой» 4 карты в руке и 2 из них с портретом из атласа (столько пилотных попало в стартовую руку), canvas не пустой, 0 ошибок консоли, 0 ответов ≥ 400, 0 сетевых сбоев.
- На Pages все 4 PNG и `manifest.json` загружаются с `status 200`; ручная проверка через `import('./src/game/sprites.js')`: `ok = true`, idle-кадры всех четырёх атласов декодируются и содержат непрозрачные пиксели (knight 2 675, archer 2 648, goblins 2 530, lightningRod 6 014).

**Не вошло (осознанно):** `assets/models/**`, `tools/**`, `REF/`, `.blend`/`.glb`, временные отчёты и CDP-скрипты проверки. Force-push не использовался.

## Обновление 27.11.2026 — AI, UI, имена CHIB Arena

| Параметр | Значение |
|---|---|
| Коммит | `f5edeffcc1b3c9b72c28301ae0162a2db635c844` (`f5edeff`) |
| Сообщение | `fix: AI spell targeting, final UI polish, CHIB Arena names` |
| Родитель | `10e886b` |
| Push | `origin/main`, fast-forward `10e886b..f5edeff`, без force |
| Сборка Pages | `built`, ошибок нет (~20,7 с) |
| Pages URL | <https://pavletcheck.github.io/chib-battle/> |

**Что вошло:**

- `src/game/ai.js` — ИИ выбирает цель заклинания по фактическому эффекту (`chooseSpellTarget`): не тратит контроль по иммунным башням, не кастует без валидной цели, урон-спелл по-прежнему бьёт маяк, при невалидном спелле разыгрывается другая карта из руки.
- `src/ui/hud.js`, `src/styles.css` — финальная полировка руки: `data-card` на кнопках, отдельный класс `card-name--long` для длинных имён, минимальная ширина кнопки способности 44 px.
- `src/data/cards.json` — текст описания «Генератора» без технического `damage 0`.
- `docs/AI_FIX.md`, `docs/PLAYTEST_FIXES_2.md`, `docs/PLAYTEST_2.md` — отчёты по фиксам и второму плейтесту.

**Проверки перед push:**

- `node --check src/game/ai.js src/ui/hud.js` — 0 ошибок.
- `cards.json`, `balance.json`, `arena.json` парсятся; `validateGameData()` — OK, 12 карт, колода 8, версия данных 0.3.0.
- `node src/game/headlessTest.js` — 62 OK, 0 FAIL.
- `node tools/ai/verify_ai.js` — 27 OK, 0 FAIL; 500 матчей без исключений и зависаний, 0 контрольных кастов без цели и 0 в иммунную башню.
- Локальный smoke `http://localhost:8001/`: все ключевые ресурсы 200, headless Chrome — заголовок `CHIB Battle — прототип`, меню видимо, 12 карт в данных, рука 4 карты после старта, 0 ошибок консоли, 0 ответов ≥ 400.

**Проверки после push:**

- `curl`/`Invoke-WebRequest` для `/`, `/src/main.js`, `/src/styles.css`, `/src/data/*.json`, `/src/game/ai.js`, `/.nojekyll` — все **200**.
- На Pages присутствуют новые маркеры: описание «Генератора», `chooseSpellTarget` в `ai.js`, `card-name--long` в `styles.css`.
- Headless Chrome на <https://pavletcheck.github.io/chib-battle/>: заголовок `CHIB Battle — прототип`, подпись «12 карт · колода 8, рука 4 · версия данных 0.3.0», после «В бой» отрисованы 4 карты руки, меню скрыто, 0 ошибок консоли, 0 ответов ≥ 400, 0 сетевых сбоев.

**Не вошло (осознанно):** `REF/`, `assets/models/**`, `tools/**`, `docs/CHIBI_ASSETS.md`, `docs/NAMING_PROPOSAL.md`, прочие рабочие отчёты и временные файлы.


## Итог

| Параметр | Значение |
|---|---|
| Репозиторий | <https://github.com/Pavletcheck/chib-battle> (public) |
| Ветка | `main` |
| Коммит публикации | `7b2c3b575923b14f9f43934c45d08c9d546c50b3` |
| Сообщение коммита | `chib-battle: initial GitHub Pages deploy` |
| Pages URL | <https://pavletcheck.github.io/chib-battle/> |
| Источник Pages | ветка `main`, папка `/` (legacy build) |
| Статус сборки | `built`, ошибок нет (первая сборка ~23 с) |
| `.nojekyll` | добавлен в корень |

## Проверки перед публикацией

- `git --version` → 2.56.0; `gh --version` → 2.105.0; `gh auth status` → аккаунт `Pavletcheck`, активен, scopes: `gist`, `read:org`, `repo`.
- Git-идентичность не была настроена; локально в репозитории задано `Pavletcheck <Pavletcheck@users.noreply.github.com>`.
- Синтаксис: `node --check` для всех `src/**/*.js` — 0 ошибок.
- JSON: `src/data/cards.json`, `balance.json`, `arena.json` — парсятся.
- `node src/game/headlessTest.js` — 62 OK, 0 FAIL.
- HTTP smoke (локально, `http://localhost:8001/`): `index.html`, `src/main.js`, три JSON, `styles.css`, `favicon.svg`, `.nojekyll` — все 200.
- Headless Chrome (CDP) на локальном сервере: заголовок `CHIB Battle — прототип`, меню видимо, ошибка загрузки скрыта, 12 карт и колода 8 загружены, 0 ошибок консоли, 0 HTTP ≥ 400, 0 сетевых сбоев.
- Пути в `index.html` и `src/main.js` относительные (`./src/data/`), `localhost` в runtime-коде отсутствует (есть только отладочный гейт `location.hostname === 'localhost'` для `window.__chibBattle`).

## Проверки после публикации

- `curl`/`Invoke-WebRequest` для `/`, `/src/main.js`, `/src/data/*.json`, `/src/styles.css`, `/assets/ui/favicon.svg`, `/.nojekyll` — все **200**.
- Headless Chrome (CDP) на <https://pavletcheck.github.io/chib-battle/>: заголовок `CHIB Battle — прототип`, меню видимо, `#load-error` скрыт, подпись меню «Landscape 16:9 · 12 карт · колода 8, рука 4 · версия данных 0.3.0» — данные загружены; 0 ошибок консоли, 0 ответов ≥ 400, 0 сетевых сбоев.

## Что вошло в первый коммит

`index.html`, `src/**` (код, стили, данные), `assets/ui/**`, `assets/sprites/**`, `assets/audio/**` (сейчас только `.gitkeep` и `favicon.svg`), `package.json`, `README.md`, `SPEC.md`, `ROADMAP.md`, `VIBE_CODING.md`, `GAME_DESIGN.md`, `.gitignore`, `.nojekyll`.

## Что исключено

| Путь | Причина |
|---|---|
| `REF/` | внутренний исследовательский архив, в `.gitignore` |
| `assets/models/**` | 3D-пайплайн в работе у другого агента, в `.gitignore` |
| `tools/blender/**` | Blender-пайплайн в работе, в `.gitignore` |
| `tools/` (прочее) | dev-утилиты, не нужны на Pages; не добавлены |
| `docs/` (кроме этого отчёта) | рабочие отчёты, для Pages не нужны |
| `.env`, `*.log`, `node_modules/`, `dist/`, `build/` | секреты/артефакты, в `.gitignore` |

## Ограничения и заметки

- **Арт — пилотные спрайты + примитивы.** Четыре карты (`knight`, `archer`, `goblins`, `lightningRod`) рисуются из PNG-атласов `assets/sprites/chibi/`; остальные 8 карт остаются процедурными примитивами Canvas 2D. Ошибка загрузки атласа не ломает игру: карта откатывается на примитив.
- **Yandex Games SDK** подключается только внутри iframe (`window.parent !== window`); на GitHub Pages игра работает в mock-режиме, реклама и облачные сохранения отключены. Прогресс хранится в `localStorage` (`chib-battle.save.v1`).
- **HTTPS** включён; сайт статический, сборки нет — Pages отдаёт файлы из корня `main`.
- Отладочный объект `window.__chibBattle` доступен только на `localhost`/`127.0.0.1` и не публикуется.
- Обновление сайта: `git push origin main`; GitHub Pages пересобирает автоматически (~20–30 с).
- Force-push, удаление репозитория и платные настройки не использовались.

## Локальный запуск

```powershell
cd C:\Users\pasha\Desktop\MiniGame
python -m http.server 8000
# открыть http://localhost:8000
```
