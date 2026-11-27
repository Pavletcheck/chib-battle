# DEPLOY — CHIB Battle на GitHub Pages

**Дата:** 27.11.2026  
**Статус:** опубликовано, сборка Pages успешна, сайт отвечает 200.  
**Актуальный коммит:** `f5edeffcc1b3c9b72c28301ae0162a2db635c844` (второй деплой).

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

- **Арт — плейсхолдеры.** Рендер полностью процедурный (Canvas 2D), изображения не загружаются. Пути `visual.sprite` / `visual.portrait` в `cards.json` указывают на файлы, которых пока нет в репозитории; на работу и на консоль это не влияет (404 нет).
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
