# DEPLOY — CHIB Battle на GitHub Pages

**Дата:** 27.11.2026  
**Статус:** опубликовано, сборка Pages успешна, сайт отвечает 200.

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
