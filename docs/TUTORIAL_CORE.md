# TUTORIAL_CORE — сейв v4, состояние онбординга и первый бой

**Дата:** 28.11.2026  
**Статус:** ядро туториала готово: сейв v4, миграция, шаги, гарантированный первый бой и одноразовая награда. UI-оверлей — следующий этап.  
**Границы:** создан `src/meta/tutorial.js`; изменены `src/meta/profile.js`, `src/platform/storage.js`, `src/game/battle.js`, `src/game/ai.js`, `tools/meta/test_profile.js`, `tools/meta/test_retention.js`; добавлены `tools/meta/test_tutorial.js` и этот документ. `src/ui/**`, `src/main.js`, `src/data/**`, статы карт, баланс обычного боя, `GAME_DESIGN.md`, `REF/` и ассеты не менялись.

---

## 1. Что появилось

| Слой | Файл | Ответственность |
|---|---|---|
| Сейв v4 и туториал | `src/meta/tutorial.js` | версия 4, ключ v4, состояние шагов, конфиг первого боя, награда |
| Интеграция профиля | `src/meta/profile.js` | `createDefaultSave`/`normalizeSave` включают `tutorial`, реэкспорт API |
| Хранение | `src/platform/storage.js` | ключ `chib-battle.save.v4`, цепочка v4 → v3 → v2 → v1 |
| Первый бой | `src/game/battle.js`, `src/game/ai.js` | только режим `tutorial`: рука, искры, HP башен, пауза и слабый ИИ |
| Проверки | `tools/meta/test_tutorial.js` | 97 проверок ядра туториала |

`profile.js` по-прежнему единственная публичная точка входа мета-слоя: UI импортирует `shouldShowTutorial`, `getTutorialBattleConfig`, `completeTutorial` и шаги из `src/meta/profile.js`.

---

## 2. Схема сейва v4

Ключ: **`chib-battle.save.v4`**. Старые ключи `chib-battle.save.v3`, `chib-battle.save.v2` и `chib-battle.save.v1` читаются только для миграции и удаляются после успешной записи v4.

```json
{
  "version": 4,
  "lastSeen": 1767000000000,
  "profile": {
    "name": "Игрок",
    "coins": 0,
    "trophies": 0,
    "wins": 0,
    "losses": 0,
    "draws": 0,
    "ownedCards": [
      "knight", "archer", "goblins", "giant",
      "glasswing", "riveter", "saltSquall", "lightningRod"
    ],
    "deck": [
      "knight", "archer", "goblins", "giant",
      "glasswing", "riveter", "saltSquall", "lightningRod"
    ],
    "firstWinDate": null,
    "createdAt": "2026-11-28T09:00:00.000Z"
  },
  "meta": {
    "arenas": { "claimed": [] },
    "quests": {
      "date": "2026-11-28",
      "progress": { "win-1": 0, "play-3": 0, "earn-150": 0 },
      "claimed": { "win-1": false, "play-3": false, "earn-150": false },
      "streak": 1,
      "maxStreak": 1,
      "bonusPaid": false,
      "bonus": 0
    },
    "shop": { "date": null, "offers": [] },
    "buffs": { "doubleCoins": false, "coinSurge": false }
  },
  "tutorial": {
    "done": false,
    "skipped": false,
    "step": "select-card",
    "rewardClaimed": false,
    "completedAt": null
  }
}
```

### Поля `tutorial`

| Поле | Тип | Смысл |
|---|---|---|
| `done` | bool | туториал завершён или пропущен; вход больше не показывается |
| `skipped` | bool | завершён кнопкой «Пропустить», без награды |
| `step` | `select-card` \| `deploy` \| `destroy-tower` \| `done` | текущая подсказка |
| `rewardClaimed` | bool | одноразовая награда уже израсходована или закрыта пропуском |
| `completedAt` | ISO-строка или `null` | момент завершения/пропуска |

`tutorial` — расширение того же сейва, а не второй источник правды. Монеты, кубки, карты, колода, статистика, арены, задания, магазин и бустеры остаются в `profile`/`meta`.

### Миграция

`normalizeSave` переносит без потерь:

- из v3 и v2 — `profile.name`, `coins`, `trophies`, `wins`, `losses`, `draws`, `ownedCards`, `deck`, `firstWinDate`, `createdAt`, `lastSeen`;
- из v3 — `meta.arenas`, `meta.quests`, `meta.shop`, `meta.buffs`;
- из v1 — статистику и кубки; монеты, владение и колода создаются стартовыми.

Блок `tutorial` при миграции создаётся дефолтным: `done: false`, `step: "select-card"`, `rewardClaimed: false`. Поэтому старый игрок тоже увидит вход в туториал; UI может показывать его только при `shouldShowTutorial(save)` и, например, скрыть для профилей с боями — это решение экрана, а не сейва.

---

## 3. API

Всё импортируется из `src/meta/profile.js`. Функции меняют переданный объект сейва на месте; запись на диск — ответственность вызывающей стороны (`saveLocal`/`cloudSave`).

### 3.1. Состояние

| Функция | Результат |
|---|---|
| `shouldShowTutorial(save)` | `true`, пока `tutorial.done === false` |
| `startTutorial(save, now?)` | начинает/перезапускает проход: `step = "select-card"`, `done = false` |
| `setTutorialStep(save, step, now?)` | переводит на валидный шаг; неизвестный шаг → `{ ok: false, code: "unknown_step" }` |
| `completeTutorial(save, { skipped }, now?)` | завершает проход, начисляет награду один раз |
| `resetTutorial(save, now?)` | сбрасывает прогресс для повтора, не возвращая награду |
| `tutorialSnapshot(save)` | копия состояния для UI |
| `createDefaultTutorialState(now?)` | новое состояние |
| `normalizeTutorialState(raw, now?)` | безопасная нормализация |

`startTutorial` и `resetTutorial` не сбрасывают `rewardClaimed`: повторный проход показывает подсказки, но 100 монет второй раз не даёт.

### 3.2. Конфиг первого боя

```js
import { getTutorialBattleConfig } from './src/meta/profile.js';

const tutorial = getTutorialBattleConfig(save);
// {
//   tutorial: true,
//   deck: ['knight', 'archer', 'goblins', 'giant', 'giant'],
//   hand: ['giant', 'giant', 'knight', 'archer'],
//   queue: ['goblins'],
//   startElixir: 10,
//   enemyStartElixir: 0,
//   enemyElixirMax: 6,
//   enemyIdleSeconds: 20,
//   enemyIntervalMin: 5,
//   enemyIntervalMax: 8,
//   enemyRetryDelay: 2,
//   weakAI: true,
//   towerHpScale: { princess: 0.5, king: 0.6 },
//   reward: 100,
//   step: 'select-card',
//   done: false,
//   rewardClaimed: false
// }
```

Конфиг передаётся в `Battle` целиком:

```js
import { Battle } from './src/game/battle.js';

battle = new Battle({
  world,
  tutorial: getTutorialBattleConfig(save),
  onEnd: onBattleEnd,
});
```

Без опции `tutorial` `Battle` работает по прежним правилам: колода 8 уникальных карт, 5 искр, полные HP башен, обычный ИИ.

### 3.3. Завершение и награда

```js
const result = completeTutorial(save);
// {
//   ok: true,
//   done: true,
//   skipped: false,
//   reward: 100,
//   alreadyRewarded: false,
//   coinsBefore: 0,
//   coinsAfter: 100,
//   coins: 100,
//   completedAt: '2026-11-28T10:15:00.000Z',
//   step: 'done',
//   rewardClaimed: true,
//   tutorial: { ... }
// }
```

Правила:

1. **100 монет один раз.** Начисляются только при обычном завершении, когда `rewardClaimed === false`.
2. **Skip без награды.** `completeTutorial(save, { skipped: true })` ставит `done: true`, `skipped: true`, `step: "done"`, `completedAt`, но монеты не меняет. При этом `rewardClaimed` становится `true`: единственная попытка награды закрыта.
3. **Повтор не даёт денег.** Второй `completeTutorial`, `startTutorial` после завершения и `resetTutorial` сохраняют `rewardClaimed === true`.
4. **Награда не является боевой.** Кубки, `wins/losses/draws`, задания, арены и бустеры не меняются; `recordBattle` для туториала не вызывается.
5. **Reset.** `resetTutorial` возвращает `done: false`, `step: "select-card"`, `completedAt: null`, но не открывает второй источник 100 монет. Для совершенно нового сейва `rewardClaimed` остаётся `false`, поэтому первый проход всё равно даёт награду.

---

## 4. Сценарий первого боя

| Параметр | Значение | Зачем |
|---|---|---|
| Колода | `knight`, `archer`, `goblins`, `giant`, `giant` | простая учебная колода; дубль разрешён только в режиме туториала |
| Стартовая рука | `giant`, `giant`, `knight`, `archer` | два «Слэма» доступны сразу |
| Очередь | `goblins` | третья карта появляется после первой постановки |
| Искры игрока | 10 | ровно на две постановки «Слэма» по 5 |
| Искры врага | 0, кап 6 | враг не может ответить полной рукой |
| Пауза врага | 20 секунд | время прочитать подсказки и поставить карты |
| Слабый ИИ | без защиты, интервал 5–8 с | не мешает первой победе |
| HP принцесс | 50% (625 из 1250) | одна-две постановки ломают башню |
| HP короля | 60% (1440 из 2400) | победа по Сердцу достижима |
| Награда | 100 монет | первая понятная награда |

Проверенный сценарий: два «Слэма» в верхнюю линию (`y = 3.5`, `x = 14` и `13.5`) сносят верхний маяк и Сердце примерно за 29 секунд. Враг первые 20 секунд не действует, затем изредка ставит карты, но не защищается.

Обычные бои не затрагиваются: `Battle` применяет HP-масштаб, фиксированную руку, стартовые искры и слабый ИИ только при переданной опции `tutorial`.

---

## 5. Интеграция в UI

UI-агент должен добавить оверлей и связать его с уже готовым API. `src/main.js` и `src/ui/**` в этом этапе не менялись.

1. **Вход в меню.** Если `shouldShowTutorial(save)`, показать кнопку «Обучение»/автоматический старт. Перед боем вызвать `startTutorial(save)` и `persistProfile()`.
2. **Запуск боя.** Использовать `new Battle({ world, tutorial: getTutorialBattleConfig(save), onEnd })`. Не брать колоду профиля и не вызывать `ensureValidDeck` для этого боя.
3. **Шаги оверлея.**
   - `select-card`: подсветить руку и попросить выбрать «Слэма».
   - `deploy`: после выбора карты вызвать `setTutorialStep(save, 'deploy')`; попросить поставить на свою половину.
   - `destroy-tower`: после первой постановки вызвать `setTutorialStep(save, 'destroy-tower')`; попросить снести маяк.
   - `done`: на победе/поражении вызвать `completeTutorial(save)` или `completeTutorial(save, { skipped: true })`; показать `+100 монет`, если `reward > 0`.
4. **Skip.** Кнопка «Пропустить» вызывает `completeTutorial(save, { skipped: true })`, закрывает оверлей и сохраняет сейв. Монеты не показывать.
5. **Сохранение.** После `startTutorial`, каждого `setTutorialStep` и `completeTutorial` вызывать существующий `persistProfile()` (`saveLocal` + `cloudSave`).
6. **Повтор.** `resetTutorial(save)` можно повесить на отладочную кнопку или меню «Пройти обучение снова»; награда при повторе не начисляется.
7. **Результат.** На экране результата первого боя показывать не только короны, но и `reward` из `completeTutorial`; не смешивать с `recordBattle`, чтобы не начислить кубки и задания за учебный бой.
8. **Доступность.** Подсказки шагов — текстом, кнопка skip — с `aria-label`, фокус остаётся в оверлее; после завершения вернуть фокус в меню.

Что осталось именно для UI: сам оверлей, тексты подсказок, подсветка руки/зоны, кнопка skip, экран награды и вызовы сохранения. Логика состояния и боя уже покрыта тестами.

---

## 6. Проверки

```bash
node tools/meta/test_profile.js    # 93 OK, 0 FAIL
node tools/meta/test_retention.js  # 164 OK, 0 FAIL
node tools/meta/test_tutorial.js   # 97 OK, 0 FAIL
node src/game/headlessTest.js      # 62 OK, 0 FAIL
```

`test_tutorial.js` покрывает:

1. сейв v4, точную схему `tutorial`, `shouldShowTutorial` и конфиг боя;
2. миграцию v3 → v4 с сохранением монет, кубков, карт, колоды, статистики, арен, заданий, магазина, бустеров и `lastSeen`;
3. миграцию v2 → v4 и v1 → v4;
4. шаги `select-card` → `deploy` → `destroy-tower` → `done`, отказ неизвестного шага;
5. завершение с наградой 100, повтор без награды, повторный старт;
6. skip: `done`, без монет, закрытая награда, reset и повторный проход без денег;
7. reset после обычного завершения и reset нового сейва;
8. persistence через `serializeSave`/`parseSave` и `localStorage`; миграцию v3, восстановление из v3 при битом v4, миграцию v1, недоступный `localStorage`;
9. неизменность обычного боя: 6 башен с полными HP, 5 искр, колода 8 уникальных, рука 4, обычный ИИ без паузы;
10. первый бой: две карты `giant` в руке, 10 искр, HP принцесс 625 и короля 1440, пауза врага 20 секунд, слабый ИИ после паузы, победа двумя постановками меньше чем за минуту.

---

## 7. Изменённые файлы

| Файл | Изменение |
|---|---|
| `src/meta/tutorial.js` | новый: версия 4, ключ v4, состояние шагов, конфиг боя, награда, reset |
| `src/meta/profile.js` | `tutorial` в дефолтном сейве и `normalizeSave`, реэкспорт API туториала |
| `src/platform/storage.js` | ключ v4, цепочка миграций v4 → v3 → v2 → v1, удаление старых ключей |
| `src/game/battle.js` | только режим `tutorial`: учебная колода/рука, стартовые искры, HP башен |
| `src/game/ai.js` | только режим `tutorial`: 20-секундная пауза и слабая политика |
| `tools/meta/test_profile.js` | ожидания версии 4 и ключа v4 |
| `tools/meta/test_retention.js` | ожидания версии 4 и ключа v4 |
| `tools/meta/test_tutorial.js` | новый: 97 проверок туториала |
| `docs/TUTORIAL_CORE.md` | этот отчёт |
