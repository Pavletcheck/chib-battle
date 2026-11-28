/**
 * Мета-слой CHIB Battle: профиль игрока, владение картами, колода и награды.
 *
 * Здесь нет DOM, localStorage и обращения к сети: это чистые функции, которые
 * одинаково работают в браузере и в Node (tools/meta/test_profile.js).
 * Сейв v2 — единственный источник правды:
 *
 *   {
 *     version: 2,
 *     lastSeen: <ms>,
 *     profile: {
 *       name, coins, trophies, wins, losses, draws,
 *       ownedCards, deck, firstWinDate, createdAt
 *     }
 *   }
 *
 * Все мутирующие функции принимают объект сейва и меняют его на месте;
 * вызывающая сторона сама решает, когда писать сейв на диск.
 */

export const SAVE_VERSION = 2;
export const SAVE_KEY = 'chib-battle.save.v2';
export const LEGACY_SAVE_KEY = 'chib-battle.save.v1';

export const DECK_SIZE = 8;

/** Порядок совпадает с src/data/cards.json. */
export const CARD_IDS = Object.freeze([
  'knight',
  'archer',
  'goblins',
  'giant',
  'glasswing',
  'riveter',
  'saltSquall',
  'thunderstrike',
  'saltVeil',
  'lightningRod',
  'saltWell',
  'lighthouseKeeper',
]);

/** Стартовое владение: ровно 8 карт, из них можно собрать валидную колоду. */
export const STARTER_CARDS = Object.freeze([
  'knight',
  'archer',
  'goblins',
  'giant',
  'glasswing',
  'riveter',
  'saltSquall',
  'lightningRod',
]);

/** Закрытые карты и цена открытия в монетах. */
export const LOCKED_CARDS = Object.freeze({
  saltVeil: 200,
  thunderstrike: 300,
  saltWell: 250,
  lighthouseKeeper: 500,
});

/** Запасной список героев, если каталог карт не передан в валидатор. */
export const HERO_CARD_IDS = Object.freeze(['lighthouseKeeper']);

export const DEFAULT_PLAYER_NAME = 'Игрок';

/** Экономика боя. Кубки за поражение не опускают счётчик ниже нуля. */
export const REWARDS = Object.freeze({
  win: Object.freeze({ coins: 50, trophies: 30 }),
  draw: Object.freeze({ coins: 20, trophies: 0 }),
  loss: Object.freeze({ coins: 10, trophies: -20 }),
  firstWinBonus: 100,
});

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

function clampInt(value, fallback = 0, min = 0) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.floor(number));
}

function safeString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function safeIsoDate(value, fallback) {
  if (typeof value === 'string') {
    const time = Date.parse(value);
    if (Number.isFinite(time)) return new Date(time).toISOString();
  }
  return fallback;
}

/** Локальная дата в формате YYYY-MM-DD: день победы считается по часам игрока. */
export function localDateKey(value = Date.now()) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function createDefaultProfile(now = Date.now()) {
  return {
    name: DEFAULT_PLAYER_NAME,
    coins: 0,
    trophies: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    ownedCards: [...STARTER_CARDS],
    deck: [...STARTER_CARDS],
    firstWinDate: null,
    createdAt: new Date(now).toISOString(),
  };
}

export function createDefaultSave(now = Date.now()) {
  return {
    version: SAVE_VERSION,
    lastSeen: 0,
    profile: createDefaultProfile(now),
  };
}

/**
 * Миграция старого сейва v1: сохраняем статистику и кубки, остальное — дефолт.
 * v1 хранил поля на корне: wins, losses, draws, trophies, lastSeen.
 */
export function migrateSave(raw, now = Date.now()) {
  const save = createDefaultSave(now);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return save;

  const profile = save.profile;
  profile.wins = clampInt(raw.wins, 0);
  profile.losses = clampInt(raw.losses, 0);
  profile.draws = clampInt(raw.draws, 0);
  profile.trophies = clampInt(raw.trophies ?? raw.cups, 0);
  save.lastSeen = clampInt(raw.lastSeen, 0);
  return save;
}

function knownCard(id) {
  return typeof id === 'string' && CARD_IDS.includes(id);
}

function normalizeOwned(rawOwned, fallbackOwned) {
  const owned = [];
  const seen = new Set();
  const source = Array.isArray(rawOwned) ? rawOwned : fallbackOwned;

  for (const id of source) {
    if (!knownCard(id) || seen.has(id)) continue;
    seen.add(id);
    owned.push(id);
  }

  // Базовые карты не теряются даже при повреждённом сейве: без них
  // нельзя собрать колоду 8 карт и игрок попал бы в тупик.
  for (const id of STARTER_CARDS) {
    if (seen.has(id)) continue;
    seen.add(id);
    owned.push(id);
  }

  return owned;
}

function normalizeProfile(raw, now, fallback) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const profile = {
    name: safeString(source.name) || fallback.name,
    coins: clampInt(source.coins, fallback.coins),
    trophies: clampInt(source.trophies, fallback.trophies),
    wins: clampInt(source.wins, fallback.wins),
    losses: clampInt(source.losses, fallback.losses),
    draws: clampInt(source.draws, fallback.draws),
    ownedCards: normalizeOwned(source.ownedCards, fallback.ownedCards),
    deck: [],
    firstWinDate:
      typeof source.firstWinDate === 'string' && DATE_KEY_RE.test(source.firstWinDate)
        ? source.firstWinDate
        : null,
    createdAt: safeIsoDate(source.createdAt, fallback.createdAt),
  };

  const owned = new Set(profile.ownedCards);
  const rawDeck = Array.isArray(source.deck)
    ? source.deck.filter((id) => knownCard(id))
    : null;
  const validation = rawDeck ? validateDeck(rawDeck, { ownedCards: owned }) : null;
  profile.deck = validation?.ok ? rawDeck.slice() : defaultDeck(profile.ownedCards);

  return profile;
}

/** Приводит любой вход к безопасному сейву v2. Никогда не бросает исключение. */
export function normalizeSave(raw, now = Date.now()) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createDefaultSave(now);
  }

  if (!raw.profile || typeof raw.profile !== 'object' || Array.isArray(raw.profile)) {
    // v1 (или неизвестная плоская структура) — переносим статистику.
    return migrateSave(raw, now);
  }

  const save = createDefaultSave(now);
  save.profile = normalizeProfile(raw.profile, now, save.profile);
  save.lastSeen = clampInt(raw.lastSeen, 0);
  save.version = SAVE_VERSION;
  return save;
}

/** Разбор строки сейва. Битый JSON превращается в безопасный дефолт. */
export function parseSave(text, now = Date.now()) {
  if (typeof text !== 'string' || !text) return createDefaultSave(now);
  try {
    return normalizeSave(JSON.parse(text), now);
  } catch {
    return createDefaultSave(now);
  }
}

/** Сериализация для localStorage/облака: lastSeen всегда обновляется. */
export function serializeSave(save, now = Date.now()) {
  const normalized = normalizeSave(save, now);
  normalized.lastSeen = now;
  normalized.version = SAVE_VERSION;
  return JSON.stringify(normalized);
}

function typeOfCard(id, cardsById) {
  const card = cardsById?.[id];
  if (card && typeof card.type === 'string') return card.type;
  return HERO_CARD_IDS.includes(id) ? 'hero' : undefined;
}

function cardLabel(id, cardsById) {
  const name = cardsById?.[id]?.name;
  return typeof name === 'string' && name ? `«${name}»` : `«${id}»`;
}

/**
 * Валидация колоды: ровно 8 уникальных карт, только открытые, максимум 1 герой.
 * Возвращает { ok, errors: [{ code, message }], message } — ошибки сразу все,
 * чтобы UI мог показать понятную причину, а не «нельзя».
 */
export function validateDeck(deck, { ownedCards = STARTER_CARDS, cardsById = null } = {}) {
  const errors = [];

  if (!Array.isArray(deck)) {
    return {
      ok: false,
      errors: [{ code: 'not_array', message: 'Колода должна быть списком карт.' }],
      message: 'Колода должна быть списком карт.',
    };
  }

  const owned = ownedCards instanceof Set ? ownedCards : new Set(ownedCards);

  if (deck.length !== DECK_SIZE) {
    errors.push({
      code: 'size',
      message: `В колоде должно быть ровно ${DECK_SIZE} карт (сейчас ${deck.length}).`,
    });
  }

  const seen = new Set();
  let heroes = 0;

  for (const id of deck) {
    if (typeof id !== 'string' || !id) {
      errors.push({ code: 'invalid_card', message: 'В колоде есть пустой слот карты.' });
      continue;
    }

    if (seen.has(id)) {
      errors.push({
        code: 'duplicate',
        message: `Карта ${cardLabel(id, cardsById)} встречается в колоде больше одного раза.`,
      });
      continue;
    }
    seen.add(id);

    if (cardsById && !cardsById[id]) {
      errors.push({
        code: 'unknown_card',
        message: `Карта «${id}» не найдена в каталоге.`,
      });
      continue;
    }

    if (!owned.has(id)) {
      errors.push({
        code: 'not_owned',
        message: `Карта ${cardLabel(id, cardsById)} ещё не открыта.`,
      });
    }

    if (typeOfCard(id, cardsById) === 'hero') heroes += 1;
  }

  if (heroes > 1) {
    errors.push({
      code: 'hero_limit',
      message: 'В колоде может быть только один герой.',
    });
  }

  return {
    ok: errors.length === 0,
    errors,
    message: errors[0]?.message || '',
  };
}

/**
 * Собирает легальную колоду из открытых карт. Сначала стартовый набор,
 * затем остальные открытые карты; герой добавляется не больше одного.
 */
export function defaultDeck(ownedCards = STARTER_CARDS, cardsById = null) {
  const owned = new Set(ownedCards);
  const pool = [];

  for (const id of STARTER_CARDS) {
    if (owned.has(id)) pool.push(id);
  }
  for (const id of CARD_IDS) {
    if (owned.has(id) && !pool.includes(id)) pool.push(id);
  }
  for (const id of ownedCards) {
    if (knownCard(id) && !pool.includes(id)) pool.push(id);
  }

  const deck = [];
  let heroTaken = false;
  for (const id of pool) {
    if (deck.length >= DECK_SIZE) break;
    if (typeOfCard(id, cardsById) === 'hero') {
      if (heroTaken) continue;
      heroTaken = true;
    }
    deck.push(id);
  }
  return deck;
}

/**
 * Проверяет колоду профиля и при невалидной колоде чинит её безопасным
 * дефолтом (и записывает в профиль). Используется при старте боя.
 */
export function ensureValidDeck(save, cardsById = null) {
  const profile = save.profile;
  const owned = new Set(profile.ownedCards);
  const validation = validateDeck(profile.deck, { ownedCards: owned, cardsById });

  if (validation.ok) {
    return { deck: [...profile.deck], repaired: false, validation };
  }

  const deck = defaultDeck(profile.ownedCards, cardsById);
  profile.deck = deck;
  return { deck: [...deck], repaired: true, validation };
}

/** Сохраняет колоду только после успешной валидации. */
export function setDeck(save, deck, cardsById = null) {
  const validation = validateDeck(deck, {
    ownedCards: new Set(save.profile.ownedCards),
    cardsById,
  });
  if (!validation.ok) return { ...validation, saved: false };

  save.profile.deck = deck.slice(0, DECK_SIZE);
  return { ...validation, saved: true, deck: [...save.profile.deck] };
}

/** Открывает закрытую карту за монеты. Возвращает сводку покупки. */
export function unlockCard(save, cardId, cardsById = null) {
  const profile = save.profile;
  if (!knownCard(cardId)) {
    return { ok: false, code: 'unknown_card', message: `Карта «${cardId}» не найдена.` };
  }
  if (profile.ownedCards.includes(cardId)) {
    return { ok: false, code: 'already_owned', message: 'Эта карта уже открыта.' };
  }

  const cost = LOCKED_CARDS[cardId];
  if (!Number.isFinite(cost)) {
    return { ok: false, code: 'not_available', message: 'Эту карту нельзя открыть.' };
  }
  if (profile.coins < cost) {
    return {
      ok: false,
      code: 'not_enough_coins',
      message: `Нужно ${cost} монет, у вас ${profile.coins}.`,
      cost,
      coins: profile.coins,
    };
  }

  profile.coins -= cost;
  profile.ownedCards.push(cardId);

  return {
    ok: true,
    cardId,
    name: cardsById?.[cardId]?.name || cardId,
    cost,
    coins: profile.coins,
  };
}

/** Состояние карты для экрана коллекции. */
export function cardState(save, cardId) {
  const owned = save.profile.ownedCards.includes(cardId);
  return {
    id: cardId,
    owned,
    locked: !owned,
    cost: owned ? 0 : LOCKED_CARDS[cardId] ?? null,
  };
}

function resultKind(result) {
  if (result === 'win' || result === 'draw' || result === 'loss') return result;
  if (result && typeof result === 'object') {
    if (result.draw === true) return 'draw';
    if (result.win === true) return 'win';
    if (result.loss === true) return 'loss';
    // Battle возвращает { win: false, draw: false } при поражении.
    if ('win' in result || 'draw' in result || 'loss' in result) return 'loss';
  }
  return null;
}

/**
 * Начисляет награду за бой и обновляет статистику профиля.
 * result: { win, draw } из Battle или строка 'win' | 'draw' | 'loss'.
 *
 * Возвращает сводку для экрана результата:
 * { ok, result, coins, coinsBase, trophies, firstWin, firstWinBonus,
 *   coinsBefore, coinsAfter, trophiesBefore, trophiesAfter, date }.
 */
export function recordBattle(save, result, now = Date.now()) {
  const kind = resultKind(result);
  if (!kind) {
    return { ok: false, code: 'bad_result', message: 'Неизвестный результат боя.' };
  }

  const profile = save.profile;
  const table = REWARDS[kind];
  const date = localDateKey(now);

  const coinsBefore = profile.coins;
  const trophiesBefore = profile.trophies;

  let coinsBase = table.coins;
  let trophies = table.trophies;
  let firstWin = false;
  let firstWinBonus = 0;

  if (kind === 'win') {
    profile.wins += 1;
    if (date && profile.firstWinDate !== date) {
      firstWin = true;
      firstWinBonus = REWARDS.firstWinBonus;
      profile.firstWinDate = date;
    }
  } else if (kind === 'draw') {
    profile.draws += 1;
  } else {
    profile.losses += 1;
  }

  if (kind === 'loss') {
    // Кубки не уходят в минус: применяем только доступный остаток.
    trophies = Math.max(-trophiesBefore, table.trophies);
  }

  const coins = coinsBase + firstWinBonus;
  profile.coins = Math.max(0, coinsBefore + coins);
  profile.trophies = Math.max(0, trophiesBefore + trophies);

  return {
    ok: true,
    result: kind,
    date,
    coins,
    coinsBase,
    trophies,
    firstWin,
    firstWinBonus,
    coinsBefore,
    coinsAfter: profile.coins,
    trophiesBefore,
    trophiesAfter: profile.trophies,
  };
}

/** Есть ли у профиля доступная первая победа дня. */
export function hasFirstWinBonus(save, now = Date.now()) {
  const date = localDateKey(now);
  return Boolean(date) && save.profile.firstWinDate !== date;
}
