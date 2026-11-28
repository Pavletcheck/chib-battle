/**
 * Первый запуск CHIB Battle: состояние туториала, сценарий первого боя и
 * одноразовая награда. Чистые функции без DOM, сети и localStorage.
 *
 * Модуль намеренно не импортирует profile.js/retention.js: он владеет только
 * версией сейва v4 и блоком `tutorial`, а общий сейв собирает profile.js.
 * Так не возникает цикла между мета-модулями.
 *
 * Сейв v4:
 *
 *   {
 *     version: 4,
 *     lastSeen: <ms>,
 *     profile: { ... },
 *     meta: { ... },
 *     tutorial: {
 *       done: false,
 *       skipped: false,
 *       step: 'select-card',
 *       rewardClaimed: false,
 *       completedAt: null
 *     }
 *   }
 *
 * Шаги: select-card → deploy → destroy-tower → done.
 * Награда 100 монет начисляется ровно один раз и только за непустой проход.
 * Пропуск и повторный проход закрывают награду навсегда (rewardClaimed), но
 * не меняют монеты и статистику боя.
 */

/** Версия формата сейва. v4 добавляет блок `tutorial`. */
export const SAVE_VERSION = 4;

/** Актуальный ключ localStorage. */
export const SAVE_KEY = 'chib-battle.save.v4';

/** Предыдущий формат: читается только для миграции v3 → v4. */
export const LEGACY_V3_SAVE_KEY = 'chib-battle.save.v3';

export const TUTORIAL_STEP_SELECT_CARD = 'select-card';
export const TUTORIAL_STEP_DEPLOY = 'deploy';
export const TUTORIAL_STEP_DESTROY_TOWER = 'destroy-tower';
export const TUTORIAL_STEP_DONE = 'done';

/** Порядок шагов совпадает с подсказками UI. */
export const TUTORIAL_STEPS = Object.freeze([
  TUTORIAL_STEP_SELECT_CARD,
  TUTORIAL_STEP_DEPLOY,
  TUTORIAL_STEP_DESTROY_TOWER,
  TUTORIAL_STEP_DONE,
]);

/** Одноразовая награда за полноценный проход туториала. */
export const TUTORIAL_REWARD = 100;

/**
 * Фиксированная колода первого боя: простая и без героя. `giant` указан
 * дважды — на старте оба «Слэма» лежат в руке, поэтому победа достижима
 * двумя постановками подряд. Это учебная колода, а не колода профиля.
 */
export const TUTORIAL_DECK = Object.freeze([
  'knight',
  'archer',
  'goblins',
  'giant',
  'giant',
]);

/** Стартовая рука: две одинаковые карты нужны для шага обучения. */
export const TUTORIAL_HAND = Object.freeze(['giant', 'giant', 'knight', 'archer']);

/** Очередь после руки: третья карта появляется после первой постановки. */
export const TUTORIAL_QUEUE = Object.freeze(['goblins']);

/** Игрок начинает с полной шкалы искр, чтобы поставить двух «Слэмов». */
export const TUTORIAL_START_ELIXIR = 10;

/** Враг не действует первые 20 секунд: время спокойно прочитать подсказки. */
export const TUTORIAL_ENEMY_IDLE_SECONDS = 20;

/** Враг после паузы очень слаб: мало искр и редкие постановки. */
export const TUTORIAL_ENEMY_START_ELIXIR = 0;
export const TUTORIAL_ENEMY_ELIXIR_MAX = 6;
export const TUTORIAL_ENEMY_INTERVAL_MIN = 5;
export const TUTORIAL_ENEMY_INTERVAL_MAX = 8;
export const TUTORIAL_ENEMY_RETRY_DELAY = 2;

/** HP вражеских башен в долях от обычного: принцессы 50%, король 60%. */
export const TUTORIAL_TOWER_HP_SCALE = Object.freeze({
  princess: 0.5,
  king: 0.6,
});

function isObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isoNow(now) {
  const date = new Date(now);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function normalizedCompletedAt(value, fallback = null) {
  if (typeof value !== 'string') return fallback;
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : fallback;
}

function tutorialCoins(save) {
  const coins = Number(save?.profile?.coins);
  return Number.isFinite(coins) ? Math.max(0, Math.floor(coins)) : 0;
}

/** Снимок состояния для UI: всегда копия, чтобы экран не менял сейв. */
export function tutorialSnapshot(save) {
  return { ...ensureTutorial(save) };
}

/** Новый сейв: туториал ещё не начат. */
export function createDefaultTutorialState(now = Date.now()) {
  return {
    done: false,
    skipped: false,
    step: TUTORIAL_STEP_SELECT_CARD,
    rewardClaimed: false,
    completedAt: null,
  };
}

/**
 * Приводит любой вход к безопасному состоянию туториала.
 * `step: "done"` или `skipped: true` всегда означают `done: true`.
 */
export function normalizeTutorialState(raw, now = Date.now()) {
  const source = isObject(raw) ? raw : {};
  const skipped = source.skipped === true;
  const stepIsDone = source.step === TUTORIAL_STEP_DONE;
  const done = source.done === true || skipped || stepIsDone;
  const step = done
    ? TUTORIAL_STEP_DONE
    : TUTORIAL_STEPS.includes(source.step)
      ? source.step
      : TUTORIAL_STEP_SELECT_CARD;

  return {
    done,
    skipped,
    step,
    rewardClaimed: source.rewardClaimed === true,
    completedAt: done ? normalizedCompletedAt(source.completedAt, null) : null,
  };
}

/**
 * Возвращает и при необходимости создаёт `save.tutorial`.
 * В отличие от нормализации сейва, здесь не заменяется весь объект, если
 * структура уже корректна: публичные функции держат ссылку между вызовами.
 */
export function ensureTutorial(save, now = Date.now()) {
  if (!isObject(save)) return createDefaultTutorialState(now);

  const current = save.tutorial;
  const validShape =
    isObject(current) &&
    typeof current.done === 'boolean' &&
    typeof current.skipped === 'boolean' &&
    TUTORIAL_STEPS.includes(current.step) &&
    typeof current.rewardClaimed === 'boolean' &&
    (current.completedAt === null ||
      (typeof current.completedAt === 'string' &&
        Number.isFinite(Date.parse(current.completedAt))));

  if (validShape && !(current.step === TUTORIAL_STEP_DONE && !current.done)) {
    return current;
  }

  save.tutorial = normalizeTutorialState(current, now);
  return save.tutorial;
}

/** Нужно ли показывать вход в туториал. Пропуск и завершение дают false. */
export function shouldShowTutorial(save) {
  return !ensureTutorial(save).done;
}

/**
 * Начинает или перезапускает проход. История одноразовой награды
 * (`rewardClaimed`) не сбрасывается: повторный туториал денег не даёт.
 */
export function startTutorial(save, now = Date.now()) {
  if (!isObject(save)) {
    return { ok: false, code: 'bad_save', message: 'Сейв недоступен.' };
  }

  const tutorial = ensureTutorial(save, now);
  tutorial.done = false;
  tutorial.skipped = false;
  tutorial.step = TUTORIAL_STEP_SELECT_CARD;
  tutorial.completedAt = null;

  return {
    ok: true,
    step: tutorial.step,
    done: tutorial.done,
    skipped: tutorial.skipped,
    rewardClaimed: tutorial.rewardClaimed,
    tutorial: { ...tutorial },
  };
}

/**
 * Переводит туториал на следующий шаг. Неизвестный шаг отклоняется.
 * Терминальный `done` не начисляет награду: для этого есть completeTutorial.
 */
export function setTutorialStep(save, step, now = Date.now()) {
  if (!isObject(save)) {
    return { ok: false, code: 'bad_save', message: 'Сейв недоступен.' };
  }
  if (!TUTORIAL_STEPS.includes(step)) {
    return {
      ok: false,
      code: 'unknown_step',
      message: `Неизвестный шаг туториала: «${step}».`,
      step: ensureTutorial(save, now).step,
    };
  }

  const tutorial = ensureTutorial(save, now);
  if (tutorial.done && step !== TUTORIAL_STEP_DONE) {
    return {
      ok: false,
      code: 'already_done',
      message: 'Туториал уже завершён.',
      step: tutorial.step,
    };
  }

  tutorial.step = step;
  if (step === TUTORIAL_STEP_DONE) {
    tutorial.done = true;
    if (!tutorial.completedAt) tutorial.completedAt = isoNow(now);
  }

  return {
    ok: true,
    step: tutorial.step,
    done: tutorial.done,
    skipped: tutorial.skipped,
    rewardClaimed: tutorial.rewardClaimed,
    tutorial: { ...tutorial },
  };
}

/**
 * Завершает туториал.
 *
 * - `{ skipped: true }` — помечает `done`, но монеты не начисляет и закрывает
 *   одноразовую награду (`rewardClaimed = true`), чтобы обход не давал 100.
 * - обычное завершение — первый раз начисляет ровно 100 монет, повторно 0.
 *
 * Возвращает разбивку для экрана награды. Статистика боя, кубки, задания и
 * арены здесь не меняются: это отдельная онбординг-награда, а не бой.
 */
export function completeTutorial(save, options = {}, now = Date.now()) {
  if (!isObject(save)) {
    return { ok: false, code: 'bad_save', message: 'Сейв недоступен.' };
  }

  const skipped = options?.skipped === true;
  const tutorial = ensureTutorial(save, now);
  const coinsBefore = tutorialCoins(save);
  let reward = 0;

  if (skipped) {
    // Пропуск не приносит монет и расходует единственную попытку награды.
    tutorial.rewardClaimed = true;
    tutorial.skipped = true;
  } else {
    tutorial.skipped = false;
    if (!tutorial.rewardClaimed) {
      tutorial.rewardClaimed = true;
      reward = TUTORIAL_REWARD;
    }
  }

  tutorial.done = true;
  tutorial.step = TUTORIAL_STEP_DONE;
  tutorial.completedAt = isoNow(now);

  if (reward > 0 && isObject(save.profile)) {
    save.profile.coins = coinsBefore + reward;
  }

  return {
    ok: true,
    done: true,
    skipped: tutorial.skipped,
    reward,
    alreadyRewarded: !skipped && reward === 0,
    coinsBefore,
    coinsAfter: tutorialCoins(save),
    coins: tutorialCoins(save),
    completedAt: tutorial.completedAt,
    step: tutorial.step,
    rewardClaimed: tutorial.rewardClaimed,
    tutorial: { ...tutorial },
  };
}

/**
 * Сбрасывает прогресс прохода для повторного показа. Одноразовая награда
 * остаётся израсходованной: reset не открывает второй источник 100 монет.
 */
export function resetTutorial(save, now = Date.now()) {
  if (!isObject(save)) {
    return { ok: false, code: 'bad_save', message: 'Сейв недоступен.' };
  }

  const tutorial = ensureTutorial(save, now);
  tutorial.done = false;
  tutorial.skipped = false;
  tutorial.step = TUTORIAL_STEP_SELECT_CARD;
  tutorial.completedAt = null;

  return {
    ok: true,
    step: tutorial.step,
    done: tutorial.done,
    skipped: tutorial.skipped,
    rewardClaimed: tutorial.rewardClaimed,
    tutorial: { ...tutorial },
  };
}

/**
 * Готовый конфиг первого боя для Battle:
 *
 *   const battle = new Battle({
 *     world,
 *     tutorial: getTutorialBattleConfig(save),
 *     onEnd: ...
 *   });
 *
 * Конфиг не зависит от колоды профиля и не меняет обычные бои: Battle
 * применяет его только когда опция `tutorial` передана явно.
 */
export function getTutorialBattleConfig(save, now = Date.now()) {
  const tutorial = ensureTutorial(save, now);

  return {
    tutorial: true,
    deck: [...TUTORIAL_DECK],
    hand: [...TUTORIAL_HAND],
    queue: [...TUTORIAL_QUEUE],
    startElixir: TUTORIAL_START_ELIXIR,
    enemyStartElixir: TUTORIAL_ENEMY_START_ELIXIR,
    enemyElixirMax: TUTORIAL_ENEMY_ELIXIR_MAX,
    enemyIdleSeconds: TUTORIAL_ENEMY_IDLE_SECONDS,
    enemyIntervalMin: TUTORIAL_ENEMY_INTERVAL_MIN,
    enemyIntervalMax: TUTORIAL_ENEMY_INTERVAL_MAX,
    enemyRetryDelay: TUTORIAL_ENEMY_RETRY_DELAY,
    weakAI: true,
    towerHpScale: { ...TUTORIAL_TOWER_HP_SCALE },
    reward: TUTORIAL_REWARD,
    step: tutorial.step,
    done: tutorial.done,
    rewardClaimed: tutorial.rewardClaimed,
  };
}
