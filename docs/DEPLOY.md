# DEPLOY — CHIB Battle на GitHub Pages

**Дата:** 28.11.2026  
**Статус:** опубликовано, сборка Pages успешна, сайт отвечает 200; туториал первого запуска и сейв v4 в проде.  
**Актуальный runtime-коммит:** `e27c2726b30225d75bb083cace79e5923e12bdbc` (`e27c272`, туториал и онбординг, сейв v4).

## Обновление 28.11.2026 — туториал и онбординг, сейв v4

| Параметр | Значение |
|---|---|
| Runtime-коммит | `e27c2726b30225d75bb083cace79e5923e12bdbc` (`e27c272`) |
| Сообщение | `feat: tutorial and onboarding` |
| Родитель | `5e81d32` |
| Push | `origin/main`, fast-forward `5e81d32..e27c272`, без force |
| Сборка Pages | `built`, ошибок нет (28,5 с, build `1411488807`) |
| Pages URL | <https://pavletcheck.github.io/chib-battle/> |

**Что вошло:**

- `src/meta/tutorial.js` — состояние туториала в сейве v4: шаги `select-card` → `deploy` → `destroy-tower` → `done`, флаг `skipped`, однократная награда `rewardClaimed` (+100 монет), конфиг учебного боя (фиксированные рука и колода, ослабленные башни, пассивный старт противника).
- `src/ui/tutorial.js` — интро «Первые 5 минут», подсказки по шагам, подсветка руки и половин арены, маркеры башен, подтверждение пропуска, экран победы с наградой и повтор без второй награды; focus-trap и Escape.
- `src/meta/profile.js`, `src/platform/storage.js` — сейв v4 `chib-battle.save.v4`, миграция v3/v2/v1 → v4, нормализация и безопасный дефолт для повреждённого JSON.
- `src/game/battle.js`, `src/game/ai.js` — режим учебного боя без изменения статов, баланса и правил обычного боя.
- `src/main.js`, `src/ui/metaScreens.js`, `index.html`, `src/styles.css` — проводка интро, подсказок, результата и кнопки повтора; адаптив под 640×360 и 812×375.
- `docs/TUTORIAL_CORE.md`, `docs/TUTORIAL_UI.md` — контракт сейва v4, шаги, экраны и проверки.

**Проверки перед push:**

- `node --check` для `src/game/ai.js`, `src/game/battle.js`, `src/main.js`, `src/meta/profile.js`, `src/meta/tutorial.js`, `src/platform/storage.js`, `src/ui/metaScreens.js`, `src/ui/tutorial.js` — 0 ошибок.
- `cards.json`, `balance.json`, `arena.json` парсятся; `validateGameData()` — OK, 12 карт.
- `node tools/meta/test_profile.js` — **93 OK, 0 FAIL**.
- `node tools/meta/test_retention.js` — **164 OK, 0 FAIL**.
- `node tools/meta/test_tutorial.js` — **97 OK, 0 FAIL**.
- `node src/game/headlessTest.js` — **62 OK, 0 FAIL**.
- Локальный `http://localhost:8001/`: все runtime-файлы 200, 0 × 404, 0 ошибок консоли.
- Headless Chrome (CDP) на 640×360 и 812×375 — **147/147 проверок**: первый запуск и интро, старт, три шага, победа и +100, сохранение v4, повтор без второй награды, пропуск с подтверждением, reload, обычный бой без подсказок; 0 ошибок консоли, 0 HTTP ≥ 400.

**Проверки после deploy:**

- Build `e27c272` — `built`, 28,5 с, ошибок нет.
- `Invoke-WebRequest` для `/`, `/index.html`, `/src/main.js`, `/src/styles.css`, `/src/game/ai.js`, `/src/game/battle.js`, `/src/meta/profile.js`, `/src/meta/tutorial.js`, `/src/platform/storage.js`, `/src/ui/metaScreens.js`, `/src/ui/tutorial.js`, `/src/data/cards.json`, `/.nojekyll` — все **200**, размеры совпадают с локальными.
- Headless Chrome на <https://pavletcheck.github.io/chib-battle/> на 640×360 и 812×375 — **47/47 проверок**: интро на первом запуске, старт, три шага, сейв v4, повтор, подтверждение и отмена пропуска, reload, повторный запуск, обычный бой без подсказок; 0 ошибок консоли, 0 × 404.
- Force-push не использовался.

**Что не вошло (осознанно):** `assets/models/**`, `tools/**`, `assets/references/**`, `REF/`, `assets/backgrounds/**`, скриншоты, временные файлы и сопутствующие отчёты. Статы, баланс и правила обычного боя не менялись.


## Обновление 28.11.2026 — мета-слой 2: арены, задания, магазин, бустеры

| Параметр | Значение |
|---|---|
| Runtime-коммит | `062720813a6ed527ea22e89a1d23442ad932ddc5` (`0627208`) |
| Сообщение | `feat: meta layer 2 - arenas, quests, shop, boosters` |
| Родитель | `348302d` |
| Push | `origin/main`, fast-forward `348302d..0627208`, без force |
| Сборка Pages | `built`, ошибок нет (24,8 с, build `1411405158`) |
| Pages URL | <https://pavletcheck.github.io/chib-battle/> |

**Что вошло:**

- `src/meta/core.js` — общие константы мета-слоя: версия сейва 3, ключи `chib-battle.save.v3` / v2 / v1, каталог карт, награды боя и локальные даты.
- `src/meta/retention.js` — арены (`neon-yard`, `pulse-ring`, `champions-dome`) с ручным claim, три ежедневных задания, стрик и бонус серии, офферы магазина, бустеры `double-coins` / `coin-surge` и их списание только на победе.
- `src/meta/profile.js` — профиль и награды на сейве v3, миграция v1/v2 → v3, колода, `recordBattle` с аренами, заданиями и бустерами.
- `src/platform/storage.js` — чтение и запись `chib-battle.save.v3`, цепочка миграций, удаление старых ключей после успешной записи, безопасный дефолт при повреждённом JSON.
- `src/ui/metaScreens.js` — экраны арен с прогрессом и claim, заданий со стриком и claim, магазина с офферами, покупкой и активными бустерами; focus-trap и Escape.
- `src/ui/hud.js` — бустер в HUD и расширенный блок награды на экране результата: база, бонус первой победы, бустер, арена, задания, баланс.
- `src/main.js`, `index.html`, `src/styles.css` — проводка экранов, кнопки меню, бейджи, адаптив под 640×360 и 812×375.
- `docs/META_LAYER2.md`, `docs/META_UI_LAYER2.md` — контракт сейва v3, API мета-слоя, экраны и проверки.

**Проверки перед push:**

- `node --check` для `src/meta/core.js`, `src/meta/retention.js`, `src/meta/profile.js`, `src/platform/storage.js`, `src/ui/metaScreens.js`, `src/ui/hud.js`, `src/main.js` — 0 ошибок.
- `cards.json`, `balance.json`, `arena.json` парсятся; `validateGameData()` — OK, 12 карт, версия 0.3.0.
- `node tools/meta/test_profile.js` — **93 OK, 0 FAIL**.
- `node tools/meta/test_retention.js` — **164 OK, 0 FAIL**.
- `node src/game/headlessTest.js` — **62 OK, 0 FAIL**.
- Локальный `http://localhost:8001/`: 0 ошибок консоли, 0 × 404.
- Headless Chrome (CDP) на 640×360 и 812×375 — **70/70 проверок**: арены, claim, задания, claim, магазин, покупка бустера и сундука, reload, сейв v3, бустер, экран результата; 0 ошибок консоли, 0 HTTP ≥ 400.

**Проверки после deploy:**

- Build `0627208` — `built`, 24,8 с, ошибок нет.
- `Invoke-WebRequest` для `/`, `/index.html`, `/src/main.js`, `/src/styles.css`, `/src/meta/core.js`, `/src/meta/retention.js`, `/src/meta/profile.js`, `/src/platform/storage.js`, `/src/ui/metaScreens.js`, `/src/ui/hud.js`, `/src/data/cards.json`, `/.nojekyll` — все **200**.
- Headless Chrome на <https://pavletcheck.github.io/chib-battle/> на 640×360 и 812×375 — **50/50 проверок**: меню, арены и claim, задания и стрик, магазин, сундук, покупка бустера, reload, сейв v3, активный бустер; 0 ошибок консоли, 0 × 404.
- Force-push не использовался.

**Что не вошло (осознанно):** `assets/models/**`, `tools/**`, `assets/references/**`, `REF/`, `assets/backgrounds/**`, скриншоты, временные файлы и сопутствующие отчёты. Force-push не использовался.


## Обновление 28.11.2026 — мета-фундамент: профиль, коллекция, декбилдер, награды

| Параметр | Значение |
|---|---|
| Runtime-коммит | `118b497dc0f5714badd4483ef1f047787b9ae990` (`118b497`) |
| Сообщение | `feat: meta foundation - profile, collection, deck builder, rewards` |
| Родитель | `4cd5993` |
| Push | `origin/main`, fast-forward `4cd5993..118b497`, без force |
| Сборка Pages | `built`, ошибок нет (25,9 с) |
| Pages URL | <https://pavletcheck.github.io/chib-battle/> |

**Что вошло:**

- `src/meta/profile.js` — чистый мета-слой без DOM: сейв v2, миграция v1, валидация колоды (8 уникальных карт, только открытые, максимум 1 герой), дефолтная колода, открытие карт за монеты, награды за победу/ничью/поражение и бонус первой победы дня.
- `src/platform/storage.js` — чтение и запись `chib-battle.save.v2`, миграция `chib-battle.save.v1` с удалением старого ключа после успешной записи, безопасный дефолт при повреждённом JSON и недоступном `localStorage`.
- `src/ui/metaScreens.js` — экраны профиля в меню, коллекции с деталями и покупкой, конструктора колоды со слотами и пулом открытых карт; focus-trap, Escape и возврат фокуса.
- `src/main.js`, `src/ui/hud.js`, `src/styles.css`, `index.html` — профиль с монетами, кубками и статистикой в меню, блок награды на экране результата, кнопки «Колода» и «Коллекция», адаптив под 640×360 и 812×375.
- `docs/META_FOUNDATION.md`, `docs/META_UI.md` — контракт сейва v2, API мета-слоя, описание экранов и проверок.

**Проверки перед push:**

- `node --check` для `src/meta/profile.js`, `src/platform/storage.js`, `src/main.js`, `src/ui/metaScreens.js`, `src/ui/hud.js` — 0 ошибок.
- `cards.json`, `balance.json`, `arena.json` парсятся; `validateGameData()` — OK, 12 карт.
- `node tools/meta/test_profile.js` — **93 OK, 0 FAIL**.
- `node src/game/headlessTest.js` — **62 OK, 0 FAIL**.
- Локальный `http://localhost:8001/`: 0 ошибок консоли, 0 × 404.
- Headless Chrome (CDP) на 640×360 и 812×375 — **74/74 проверки**: профиль, коллекция 12 карт (8 открыто / 4 закрыто), покупка `saltVeil` за 200 монет, декбилдер 8/8, сохранение и reload, бой сохранённой колодой, награда и обновление профиля; 0 ошибок консоли, 0 ответов ≥ 400.

**Проверки после deploy:**

- Build `118b497` — `built`, 25,9 с, ошибок нет.
- `Invoke-WebRequest` для `/`, `/index.html`, `/src/main.js`, `/src/styles.css`, `/src/meta/profile.js`, `/src/ui/metaScreens.js`, `/src/ui/hud.js`, 3 JSON и `/.nojekyll` — все **200**.
- Headless Chrome на <https://pavletcheck.github.io/chib-battle/> при 812×375 — **26/26 проверок**: заголовок, профиль, коллекция 12 карт, покупка карты за 200 монет, декбилдер 8/8, сохранение колоды, reload с сохранением монет и колоды, сейв `chib-battle.save.v2`, 0 ошибок консоли, 0 ответов ≥ 400.
- Force-push не использовался.

**Вне коммита (осознанно):** `assets/models/**`, `tools/**`, `assets/references/**`, `REF/`, `assets/backgrounds/**`, скриншоты, прочие рабочие отчёты и временные файлы.

## Обновление 28.11.2026 — полный чиби-арт, FX заклинаний, accessibility

| Параметр | Значение |
|---|---|
| Runtime-коммит | `e90eefddcba80db93e476f68fb78adb025d3bc25` (`e90eefd`) |
| Коммиты | `bbd6a57` feat: full chibi art, spell FX, accessibility fixes; `e130a51` fix: allow slow mobile sprite atlas loading; `e90eefd` fix: load sprite atlases progressively and refresh HUD portraits |
| Родитель до деплоя | `827421a` |
| Push | `origin/main`, fast-forward `827421a..e90eefd`, без force |
| Сборка Pages | `success`, run `46127497855`, около 23 с |
| Pages URL | <https://pavletcheck.github.io/chib-battle/> |

**Что вошло:**

- `assets/sprites/chibi/**` — 9 боевых атласов и `manifest.json` (`chibi-runtime-1.2.0`): `knight`, `archer`, `goblins`, `giant`, `glasswing`, `riveter`, `lighthouseKeeper`, `lightningRod`, `saltWell`.
- `assets/sprites/fx/**` — 3 FX-атласа: `saltSquall.png`, `thunderstrike.png`, `saltVeil.png`.
- `src/game/sprites.js`, `renderer.js`, `battle.js` — загрузка манифеста, аниматоры, отрисовка всех карт и FX заклинаний; примитивы остаются только как fallback.
- `src/main.js`, `src/ui/hud.js`, `src/ui/focus.js`, `src/styles.css`, `index.html` — accessibility-фиксы: `inert` для скрытого HUD, focus-trap в паузе и результате, возврат фокуса, контраст искр и disabled-ролей, портреты карт.
- `src/data/cards.json` — только визуальные пути `visual.sprite`; статы, стоимости, урон, радиусы, эликсир и тайминги не менялись.
- `docs/SPRITE_INTEGRATION_2.md`, `docs/PLAYTEST_FIXES_UI.md`, `docs/PLAYTEST_UI.md`, `docs/BALANCE_DATA_CHECK.md` — отчёты по интеграции, UI-фиксам и аудиту данных.

**Размер runtime-ассетов:**

| Группа | Файлов | Байт |
|---|---:|---:|
| `assets/sprites/chibi/*.png` | 9 | 3 043 397 |
| `assets/sprites/fx/*.png` | 3 | 324 140 |
| `assets/sprites/chibi/manifest.json` | 1 | 10 244 |
| **Итого** | **13** | **3 377 781** (~3,22 МиБ) |

**Проверки до push:**

- `node --check` для `sprites.js`, `renderer.js`, `entities.js`, `battle.js`, `main.js`, `hud.js`, `focus.js` — 0 ошибок.
- `cards.json`, `balance.json`, `arena.json`, `manifest.json` парсятся; `validateGameData()` — OK, 12 карт, версия данных 0.3.0.
- `node src/game/headlessTest.js` — **62 OK, 0 FAIL**.
- Локальный `http://127.0.0.1:8001/`: `manifest.json`, 9 PNG и 3 FX — **200**; консоль 0 ошибок, 0 × 404.
- Headless Chrome 640×360 и 812×375 — **38/38 проверок** на каждом разрешении: 12 карт, 12/12 портретов, 3 FX, primitive fallback, Tab/focus-trap в меню, паузе и результате, 60–61 FPS.

**Проверки после deploy:**

- Pages 200, заголовок `CHIB Battle — прототип`, 12 карт, 3 FX, 9 боевых PNG + manifest — все **200**.
- Headless Chrome на <https://pavletcheck.github.io/chib-battle/> при 640×360 и 812×375 — **25/25 проверок** на каждом разрешении, три прогона подряд без flake: 12/12 портретов в руке, 0 ошибок консоли, 0 × 404, 60–61 FPS.
- Атласы грузятся прогрессивно: меню не ждёт 3,4 МБ PNG, HUD перерисовывает руку при росте `SpriteLibrary.revision`; таймаут одного атласа 30 с, при сбое остаётся fallback.

**Вне коммита (осознанно):** `assets/models/**`, `tools/**`, `REF/`, скриншоты, `.blend`/`.glb`, временные файлы. Force-push не использовался.

## Обновление 27.11.2026 — CHIB Arena UI, фон арены, баланс stage 2

| Параметр | Значение |
|---|---|
| Коммит | `459f216944ecfb31da84fe82082e0cded890fed8` (`459f216`) |
| Сообщение | `feat: CHIB Arena UI, arena background, balance stage 2` |
| Родитель | `022ae27` |
| Push | `origin/main`, fast-forward `022ae27..459f216`, без force |
| Сборка Pages | `built`, ошибок нет (98,4 с) |
| Pages URL | <https://pavletcheck.github.io/chib-battle/> |

**Что вошло:**

- `index.html`, `src/styles.css`, `src/ui/hud.js` — новый UI CHIB Arena: неоновый тёмный HUD, крупный таймер и счёт корон, чипы меню, обновлённые карточки руки, пауза и экран результата, адаптив под 640×360 и 812×375.
- `src/game/background.js` — процедурный фон CHIB Arena: тёмный пол, сетка, трибуны, LED-борта, река с мостами, боковые экраны, прожекторы и виньетка; статический слой кэшируется, анимация лёгкая и отключается при `prefers-reduced-motion`.
- `src/game/renderer.js` — фон рисуется до зон, юнитов, башен, HP-баров и превью; при отсутствии DOM/Canvas остаётся заливка-fallback.
- `src/data/balance.json`, `src/data/arena.json` — HP принцесс-башен снижен с 1400 до 1250 (balance + 4 башни арены).
- `src/data/cards.json` — второй этап баланса: HP `goblins` 220 → 250, стоимость `saltVeil` 3 → 2, HP `saltWell` 500 → 450, кулдаун способности `lightningRod` 12 → 14.
- `docs/UI_BACKGROUND.md`, `docs/BALANCE_APPLIED.md`, `docs/BALANCE_STAGE2.md` — отчёты по UI/фону и обоим этапам баланса.

**Проверки перед push:**

- `node --check` для `src/game/background.js`, `src/game/renderer.js`, `src/ui/hud.js`, `src/main.js`, `src/data/loadData.js` — 0 ошибок.
- `cards.json`, `balance.json`, `arena.json` парсятся; `validateGameData()` — OK, 12 карт, версия данных 0.3.0.
- `node src/game/headlessTest.js` — **62 OK, 0 FAIL**.
- Локальный `http://127.0.0.1:8001/`: `index.html`, JS, 3 JSON, `manifest.json`, 4 PNG, `.nojekyll` — все **200**, 0 ошибок, 0 × 404.
- Headless Chrome (CDP) на 640×360 и 812×375: меню, бой, пауза, результат и рестарт — **33/33 OK**; 12 карт, рука 4, 6 башен, 4 спрайта (`knight`, `archer`, `goblins`, `lightningRod`), фон CHIB Arena, canvas не пустой, 0 ошибок консоли, 0 ответов ≥ 400.

**Проверки после push:**

- Build `459f216` — `built`, 98,4 с, ошибок нет.
- `Invoke-WebRequest` для `/`, `index.html`, JS, `styles.css`, 3 JSON, `manifest.json`, 4 PNG, `background.js`, `.nojekyll` — все **200**; в `index.html` есть маркер `CHIB ARENA`, в `background.js` — `ArenaBackground`.
- Headless Chrome на <https://pavletcheck.github.io/chib-battle/> при 640×360 и 812×375 — **27/27 OK**: заголовок `CHIB Battle — прототип`, 12 карт, версия 0.3.0, 4 PNG декодируются и отдают 200, модуль фона и стили CHIB Arena загружены, фон и арена отрисованы, рука 4, пауза/резюм работают, 0 ошибок консоли, 0 ответов ≥ 400.

**Не вошло (осознанно):** `assets/backgrounds/ui-shots/**`, `assets/models/**`, `tools/**`, `REF/`, скриншоты, временные отчёты и CDP-скрипты проверки. Runtime-спрайты уже были в репозитории и не дублировались. Force-push не использовался.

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

- **Арт — чиби-атласы.** Все 12 карт имеют визуал: 9 боевых атласов (`knight`, `archer`, `goblins`, `giant`, `glasswing`, `riveter`, `lighthouseKeeper`, `lightningRod`, `saltWell`) и 3 FX заклинаний (`saltSquall`, `thunderstrike`, `saltVeil`) из `assets/sprites/chibi/` и `assets/sprites/fx/`. Ошибка загрузки атласа не ломает игру: карта откатывается на примитив.
- **Yandex Games SDK** подключается только внутри iframe (`window.parent !== window`); на GitHub Pages игра работает в mock-режиме, реклама и облачные сохранения отключены. Прогресс хранится в `localStorage` (`chib-battle.save.v3`); ключи `chib-battle.save.v2` и `chib-battle.save.v1` читаются один раз для миграции и удаляются после успешной записи v3.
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
