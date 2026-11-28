# SPRITE_INTEGRATION_2 — все 12 карт и 3 FX

**Версия:** 2.0.0 · 28.11.2026  
**Статус:** полная интеграция. Все 9 боевых карт и 3 заклинания рисуются из PNG-атласов Blender; примитивы остаются только как fallback.  
**Границы:** изменены только `src/game/sprites.js`, `src/game/renderer.js`, `src/game/battle.js` (спавн FX), `src/ui/hud.js`, `src/styles.css`, `src/data/cards.json` (только `visual.sprite`), `assets/sprites/**` и этот документ. Статы, стоимости, урон, радиусы, эликсир и тайминги не менялись. `assets/models/**` и `tools/blender/**` не затронуты.

---

## 1. Что подключено

### 1.1. Боевые карты — `assets/sprites/chibi/`

| Карта | id | Тип | Атлас | Кадр | Сетка | Пивот | Размер PNG |
|---|---|---|---|---:|---|---|---:|
| Блок | `knight` | character | `chibi/knight.png` | 96×96 | 6×6 | `(48, 92)` | 259 775 B |
| Оптика | `archer` | character | `chibi/archer.png` | 96×96 | 6×6 | `(48, 92)` | 242 592 B |
| Трио | `goblins` | character | `chibi/goblins.png` | 96×96 | 6×6 | `(48, 92)` | 265 559 B |
| Слэм | `giant` | character | `chibi/giant.png` | 160×160 | 6×6 | `(80, 156)` | 708 534 B |
| Дрон | `glasswing` | character | `chibi/glasswing.png` | 96×96 | 6×6 | `(48, 92)` | 305 674 B |
| Молот | `riveter` | character | `chibi/riveter.png` | 96×96 | 6×6 | `(48, 92)` | 263 439 B |
| Тренер | `lighthouseKeeper` | character | `chibi/lighthouseKeeper.png` | 96×96 | 6×6 | `(48, 92)` | 232 459 B |
| Турель | `lightningRod` | building | `chibi/lightningRod.png` | 160×160 | 6×4 | `(80, 156)` | 386 723 B |
| Генератор | `saltWell` | building | `chibi/saltWell.png` | 160×160 | 6×4 | `(80, 156)` | 378 642 B |

Суммарно 9 боевых PNG: **3 043 397 B ≈ 2,90 MiB**. PNG — straight alpha, без запечённой тени; тень, кольцо команды и HP-бар по-прежнему рисует `Canvas2DRenderer`.

### 1.2. FX заклинаний — `assets/sprites/fx/`

| Карта | id | Атлас | Кадр | Сетка | Пивот | Размер PNG |
|---|---|---|---:|---|---|---:|
| Пульс | `saltSquall` | `fx/saltSquall.png` | 192×192 | 6×1 | `(96, 152)`, низ | 115 396 B |
| Импакт | `thunderstrike` | `fx/thunderstrike.png` | 192×192 | 6×1 | `(96, 176)`, низ | 111 425 B |
| Глитч | `saltVeil` | `fx/saltVeil.png` | 192×192 | 6×1 | `(96, 96)`, центр | 97 319 B |

Суммарно 3 FX PNG: **324 140 B ≈ 316 KiB**.  
Весь runtime-набор: **3 367 537 B ≈ 3,21 MiB**, 12 файлов + `manifest.json`.

`.blend`, `.glb`, превью и исходный манифест в веб-сборку не попадают: `assets/models/` и `tools/blender/` исключены через `.gitignore`, рантайм обращается только к `assets/sprites/**`.

---

## 2. Runtime-манифест

Файл: `assets/sprites/chibi/manifest.json`, версия `chibi-runtime-1.2.0`.

Атласы FX лежат в соседней папке и подключаются относительно манифеста:

```json
{
  "id": "saltSquall",
  "kind": "fx",
  "file": "../fx/saltSquall.png",
  "frameW": 192,
  "frameH": 192,
  "columns": 6,
  "rows": 1,
  "pivot": [96, 152],
  "portraitFrame": 3,
  "worldRadius": 2.4,
  "fx": { "anchor": "bottom", "scale": 1.35, "layer": "overlay", "loop": false },
  "clips": [
    { "name": "fx", "row": 0, "frames": 6, "duration": 0.5, "loop": false }
  ]
}
```

| Поле | Назначение |
|---|---|
| `kind` | `character`, `building` или `fx`. У FX нет `walk/win`, только клип `fx`. |
| `frameW/frameH`, `columns/rows` | Геометрия сетки; у всех боевых карт 6 колонок, у зданий 4 строки. |
| `pivot` | Стопы персонажа/здания. У FX — точка привязки: низ для ударов, центр для зоны. |
| `atlasWidth/atlasHeight` | Ожидаемый размер PNG; проверен по IHDR всех 12 файлов. |
| `portraitFrame` | Кадр для HUD. У боевых — 0 (idle), у FX — выразительный кадр (3/3/0). |
| `worldRadius` | Радиус карты из `cards.json`, только для документации/сверки. |
| `fx.anchor` | `bottom` — удар стоит на земле; `center` — зона центрируется. |
| `fx.layer` | `ground` — под юнитами; `overlay` — над юнитами и снарядами. |
| `fx.scale` | Множитель размера кадра относительно диаметра радиуса карты. |
| `fx.loop` | `true` только у `saltVeil`. |

Загрузчик по-прежнему понимает исходный формат Blender-манифеста (`sprites.rowOrder`, `sprites.clipFrames`, `clips[].alias`), поэтому runtime-манифест остаётся заменяемым.

---

## 3. Анимации боевых карт

У всех 9 карт есть полный набор клипов. Длительности взяты из Blender-манифеста без изменений.

| Клип | Строка | Кадры | Длительность | Loop | Примечание |
|---|---:|---:|---:|---|---|
| `idle` | 0 | 4 | 0,5 с | да | стойка |
| `walk` | 1 | 6 | 0,6 с | да | у зданий алиас `idle` |
| `attack` | 2 | 5 | 0,4167 с (goblins 0,3333, giant 0,625) | нет | старт по `animAttackAt` |
| `hit` | 3 | 2 | 0,1667 с | нет | приоритетнее attack, по `animHitAt` |
| `death` | 4 | 6 | 0,6 с | нет | ghost-проигрывание при удалении |
| `win` | 5 | 5 | 0,625 с | нет | только персонажи, не здания |

Логика `SpriteAnimator` не менялась: `walk` включается по смещению позиции, `attack/hit` — по визуальным меткам `animAttackAt`/`animHitAt`, которые ставит бой. `death` проигрывается через `ghosts` после удаления актёра из `battle.units`. `win` включается на финальном кадре при `celebrate: true`; здания остаются в `idle`.

В headless-прогоне подтверждены состояния `attack`, `hit`, `win`, `death` (ghost = 1) и `idle` для всех 9 карт. Тайминги боя эти метки не читают.

---

## 4. FX заклинаний

### 4.1. Хук

`Battle.resolveSpell()` после расчёта урона/зоны/эффекта вызывает `spawnSpellFx(card, x, y, radius)`. Это происходит ровно в момент разрешения заклинания, то есть после штатной задержки `card.delay = 0,7 с`. Урон, радиус, `crownDamage`, стан/замедление и очередь `pendingSpells` не изменены.

`battle.fx` — отдельный визуальный список:

```js
{ assetId, x, y, radius, loop, age, ttl }
```

`updateFx(dt)` только увеличивает `age` и уменьшает `ttl`. Урон и боевые таймеры его не читают.

### 4.2. Поведение

| Карта | Слой | Режим | TTL | Привязка |
|---|---|---|---|---|
| `saltSquall` | `overlay` | one-shot, 6 кадров / 0,5 с | 0,55 с | низ конуса в точке попадания |
| `thunderstrike` | `overlay` | one-shot, 6 кадров / 0,5 с | 0,55 с | основание молнии в точке попадания |
| `saltVeil` | `ground` | loop, 6 кадров / 0,75 с | `card.duration` = 4 с | центр зоны |

- One-shot появляется в точке разрешения заклинания, проигрывает кадры `charge → strike → flash → fade` и гаснет за последние 0,18 с.
- `saltVeil` живёт ровно столько же, сколько зона замедления (4 с), и кадры `bloom → drift_* → thin → fade` зациклены.
- Рисование с `globalAlpha` (one-shot до 0,96, зона 0,88), `imageSmoothingEnabled = true`.
- Порядок слоёв: фон → зоны → `saltVeil` (ground) → превью деплоя → актёры → снаряды → `saltSquall`/`thunderstrike` (overlay) → примитивные кольца эффектов. DOM-HUD находится выше canvas и FX его не перекрывает.
- Если FX-атлас не загрузился, `drawSpellFx` молча пропускает его, а прежний примитивный эффект (`drawEffect`) остаётся.

---

## 5. HUD-портреты

`HUD.renderHand()` для каждой карты запрашивает `sprites.portraitDataUrl(card.id, 64)`:

- боевые карты — кадр `idle`;
- заклинания — кадр `fx` с индексом `portraitFrame`;
- фон `portraitDataUrl` обрезает прозрачные поля кадра по alpha-границам и вписывает арт в квадрат 64×64;
- результат кэшируется по `id@size`, рисуется в карточку через `--card-portrait` и класс `.card--sprite`;
- фолбэк — прежняя иконка типа (`card-icon`) и цветная подложка; карточка получает `data-sprite="icon"` вместо `"portrait"`.

Проверено: все 12 карт дают непустой портрет, в руке на 640×360 и 812×375 все карты имеют `data-sprite="portrait"`.

---

## 6. Проверки

### 6.1. Синтаксис и данные

```powershell
node --check src/game/sprites.js
node --check src/game/renderer.js
node --check src/game/battle.js
node --check src/ui/hud.js
node --check src/main.js
```

Все пять файлов — без ошибок.

`validateGameData()` на `src/data/*.json` — **OK, 12 карт**.

`node src/game/headlessTest.js` — **62 OK, 0 FAIL**.

### 6.2. Атласы и клипы (headless Node)

Дополнительная проверка разбора манифеста и кадровой математики:

- 12/12 атласов разобраны без ошибок;
- размеры PNG по IHDR совпадают с `atlasWidth/atlasHeight` у всех 12 файлов;
- у 9 боевых карт есть все 6 клипов, каждый кадр попадает внутрь атласа;
- у 3 FX по 6 кадров, достигаются все 6 индексов;
- `../fx/*.png` резолвится в `assets/sprites/fx/*.png`;
- **111 OK, 0 FAIL**.

### 6.3. Браузерный headless (Chrome DevTools Protocol)

Реальный рендер на `http://127.0.0.1:8001/`, canvas 640×360 (логический) при viewport 640×360 и 812×375.

| Проверка | 640×360 | 812×375 |
|---|---|---|
| Загружено атласов | 12/12 | 12/12 |
| Портреты 12 карт | 12/12 | 12/12 |
| Все 9 боевых карт в кадре спрайтами | да (`fallback = 0`) | да (`fallback = 0`) |
| Видимы FX `saltSquall` / `thunderstrike` / `saltVeil` | 1 / 1 / 1 | 1 / 1 / 1 |
| Ошибки консоли / исключения | 0 | 0 |
| HTTP 404 и сетевые ошибки | 0 | 0 |
| FPS при 36 юнитах | 60,3 | 60,3 |
| `attack` / `hit` / `win` / `death` | да | да |

Скриншоты проверки: `verify-640x360.png`, `verify-812x375.png` (временная папка проверки, в репозиторий не коммитятся).

### 6.4. Имитация 503

Через CDP `Fetch.fulfillRequest` атлас `giant.png` получил HTTP 503 при загрузке:

- `sprites.has('giant') === false`, в `failures` одна запись `giant`;
- остальные 11 атласов загрузились, игра стартовала;
- `giant` нарисован примитивом (`states.giant = "fallback"`), падения нет;
- 503 виден только как ожидаемая сетевая запись, исключений JS нет.

---

## 7. Деплой

1. В сборку идут только `assets/sprites/chibi/*.png`, `assets/sprites/fx/*.png` и `assets/sprites/chibi/manifest.json`.
2. `assets/models/**`, `tools/blender/**` и `REF/**` остаются вне веб-сборки (`.gitignore`).
3. При обновлении атласов менять `version` манифеста (`chibi-runtime-1.2.0`) — это удобная точка для cache-busting CDN.
4. Проверка после деплоя:

```powershell
Invoke-WebRequest http://<host>/assets/sprites/chibi/manifest.json
Invoke-WebRequest http://<host>/assets/sprites/chibi/giant.png
Invoke-WebRequest http://<host>/assets/sprites/fx/saltVeil.png
```

Все три запроса должны возвращать 200. Загрузчик не ходит в `assets/models/**`, поэтому 404 на исходные `.blend/.glb` невозможны.

---

## 8. Что осталось

- **Башни** (`tower.king`, `tower.princess`) по-прежнему примитивы: для них нет отдельных атласов. Это следующий кандидат на арт.
- **Способность героя** («Вспышка») использует только примитивное кольцо; отдельного FX-атласа в наборе нет.
- **Death/win в реальном бою**: death-ghost работает, но при `battle.ended` основной цикл останавливается; win успевает проиграться только на финальном кадре. Для полноценной анимации смерти/победы нужен короткий post-battle таймлайн — это изменение логики боя, выходящее за границы задачи.
- **Точная подгонка масштаба FX**: `fx.scale` (1,35 / 1,15 / 1,0) подобран визуально под радиусы 2,4 / 3,0 / 4,0; при смене арта стоит перепроверить.
- **Портреты**: alpha-обрезка выполняется один раз на кадр и кэшируется; при горячей замене `image` кэш нужно сбрасывать (сейчас атласы грузятся один раз за сессию).
- **Атласы 960×960 / 960×640** крупные (giant 692 KiB): при желании можно добавить WebP/AVIF-вариант и `<picture>`-фолбэк, но текущий PNG-набор укладывается в 3,21 MiB.
