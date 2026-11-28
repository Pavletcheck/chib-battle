/**
 * Второй мета-слой CHIB Battle: арены, ежедневные задания со стриком и
 * лёгкий магазин. Чистые функции без DOM, сети и localStorage.
 *
 * Всё состояние хранится в save.meta (сейв v3), профиль и экономика боя
 * остаются в profile.js. Модуль не импортирует profile.js, чтобы не было
 * цикла: общие константы и даты лежат в core.js.
 */

import {
  CARD_IDS,
  LOCKED_CARDS,
  clampInt,
  isDateKey,
  isPreviousDateKey,
  localDateKey,
  shiftDateKey,
} from './core.js';

// ----------------------------------------------------------------- арены

/**
 * Три арены. maxTrophies = null означает «и выше».
 * Награда за арену выдаётся вручную через claimArenaReward: один раз и
 * только пока текущие кубки не ниже порога.
 */
export const ARENAS = Object.freeze([
  Object.freeze({
    id: 'neon-yard',
    name: 'Неоновый двор',
    minTrophies: 0,
    maxTrophies: 299,
    reward: 100,
  }),
  Object.freeze({
    id: 'pulse-ring',
    name: 'Пульс-ринг',
    minTrophies: 300,
    maxTrophies: 799,
    reward: 200,
  }),
  Object.freeze({
    id: 'champions-dome',
    name: 'Купол чемпионов',
    minTrophies: 800,
    maxTrophies: null,
    reward: 300,
  }),
]);

// --------------------------------------------------------------- задания

/**
 * Три задания дня. target — сколько единиц нужно, reward — монеты.
 * kind связывает задание с полем прогресса в recordBattle.
 */
export const QUESTS = Object.freeze([
  Object.freeze({
    id: 'win-1',
    title: 'Первая победа',
    description: 'Победите 1 раз за день.',
    target: 1,
    reward: 50,
    kind: 'wins',
  }),
  Object.freeze({
    id: 'play-3',
    title: 'Три боя',
    description: 'Сыграйте 3 боя за день.',
    target: 3,
    reward: 80,
    kind: 'battles',
  }),
  Object.freeze({
    id: 'earn-150',
    title: 'Заработать 150',
    description: 'Заработайте 150 монет за день.',
    target: 150,
    reward: 120,
    kind: 'coins',
  }),
]);

export const QUEST_BONUS_STEP = 10;
export const QUEST_BONUS_CAP = 50;
export const STREAK_MAX = 365;

// ---------------------------------------------------------------- магазин

export const SHOP_OFFER_COUNT = 3;
export const DOUBLE_COINS_PRICE = 100;
export const CARD_DISCOUNT = 0.2;
export const DAILY_CHEST_COINS = 50;
export const COIN_SURGE_PRICE = 50;
export const COIN_SURGE_BONUS = 75;

export const BOOSTER_IDS = Object.freeze(['double-coins', 'coin-surge']);
export const OFFER_TYPES = Object.freeze(['card', 'booster', 'chest']);

const QUEST_BY_ID = new Map(QUESTS.map((quest) => [quest.id, quest]));
const QUEST_TARGETS = Object.fromEntries(QUESTS.map((quest) => [quest.id, quest.target]));

function emptyProgress() {
  return Object.fromEntries(QUESTS.map((quest) => [quest.id, 0]));
}

function emptyClaimed() {
  return Object.fromEntries(QUESTS.map((quest) => [quest.id, false]));
}

function clampRange(value, min, max, fallback = min) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(number)));
}

function arenaById(arenaId) {
  return ARENAS.find((arena) => arena.id === arenaId) || null;
}

function publicArena(arena) {
  return {
    id: arena.id,
    name: arena.name,
    minTrophies: arena.minTrophies,
    maxTrophies: arena.maxTrophies,
    reward: arena.reward,
  };
}

function allClaimed(quests) {
  return QUESTS.every((quest) => quests.claimed[quest.id] === true);
}

/** Потенциальный бонус стрика за текущую серию. */
export function streakBonus(streak) {
  return Math.min(clampInt(streak, 1, 1) * QUEST_BONUS_STEP, QUEST_BONUS_CAP);
}

// ------------------------------------------------------- состояние meta

export function createDefaultQuestState(now = Date.now()) {
  return {
    date: localDateKey(now),
    progress: emptyProgress(),
    claimed: emptyClaimed(),
    streak: 1,
    maxStreak: 1,
    bonusPaid: false,
    bonus: 0,
  };
}

export function createDefaultMeta(now = Date.now()) {
  return {
    arenas: { claimed: [] },
    quests: createDefaultQuestState(now),
    shop: { date: null, offers: [] },
    buffs: { doubleCoins: false, coinSurge: false },
  };
}

function normalizeQuestState(raw, now) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const date = isDateKey(source.date) ? source.date : localDateKey(now);
  const state = {
    date,
    progress: emptyProgress(),
    claimed: emptyClaimed(),
    streak: clampRange(source.streak, 1, STREAK_MAX, 1),
    maxStreak: clampRange(source.maxStreak, 1, STREAK_MAX, 1),
    bonusPaid: source.bonusPaid === true,
    bonus: clampRange(source.bonus, 0, QUEST_BONUS_CAP, 0),
  };

  for (const quest of QUESTS) {
    state.progress[quest.id] = clampRange(
      source.progress?.[quest.id],
      0,
      quest.target,
      0,
    );
    state.claimed[quest.id] =
      source.claimed?.[quest.id] === true &&
      state.progress[quest.id] >= quest.target;
  }

  state.maxStreak = Math.max(state.maxStreak, state.streak);
  if (allClaimed(state)) state.bonusPaid = true;
  return state;
}

function normalizeOffer(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const type = OFFER_TYPES.includes(raw.type) ? raw.type : null;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (!type || !id) return null;

  const base = {
    id,
    type,
    price: clampInt(raw.price, 0),
    purchased: raw.purchased === true,
  };

  if (type === 'card') {
    const cardId = typeof raw.cardId === 'string' ? raw.cardId : '';
    const cost = LOCKED_CARDS[cardId];
    if (!Number.isFinite(cost)) return null;
    return {
      ...base,
      cardId,
      basePrice: cost,
      discount: 20,
      // Цена всегда пересчитывается от каталога: сохранённый оффер не может
      // стать бесплатным из-за повреждённого или отредактированного price.
      price: Math.max(1, Math.round(cost * (1 - CARD_DISCOUNT))),
    };
  }

  if (type === 'booster') {
    if (!BOOSTER_IDS.includes(raw.booster)) return null;
    return {
      ...base,
      booster: raw.booster,
      bonusCoins: raw.booster === 'coin-surge' ? COIN_SURGE_BONUS : null,
      price: raw.booster === 'double-coins' ? DOUBLE_COINS_PRICE : COIN_SURGE_PRICE,
    };
  }

  return {
    ...base,
    price: 0,
    coins: DAILY_CHEST_COINS,
  };
}

function normalizeShopState(raw) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const offers = [];
  const seen = new Set();
  const rawOffers = Array.isArray(source.offers) ? source.offers : [];

  for (const item of rawOffers) {
    const offer = normalizeOffer(item);
    if (!offer || seen.has(offer.id)) continue;
    seen.add(offer.id);
    offers.push(offer);
  }

  return {
    date: isDateKey(source.date) ? source.date : null,
    offers,
  };
}

/** Приводит любой вход к безопасной структуре meta сейва v3. */
export function normalizeMeta(raw, now = Date.now()) {
  const meta = createDefaultMeta(now);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return meta;

  if (Array.isArray(raw.arenas?.claimed)) {
    const seen = new Set();
    for (const id of raw.arenas.claimed) {
      if (arenaById(id) && !seen.has(id)) seen.add(id);
    }
    meta.arenas.claimed = [...seen];
  }

  meta.quests = normalizeQuestState(raw.quests, now);
  meta.shop = normalizeShopState(raw.shop);
  meta.buffs = {
    doubleCoins: raw.buffs?.doubleCoins === true,
    coinSurge: raw.buffs?.coinSurge === true,
  };
  return meta;
}

function ensureMeta(save, now = Date.now()) {
  if (!save.meta || typeof save.meta !== 'object' || Array.isArray(save.meta)) {
    save.meta = createDefaultMeta(now);
  }

  const meta = save.meta;

  // Чиним только отсутствующие/сломанные ветки и не заменяем весь объект:
  // публичные функции держат ссылки на meta.shop и meta.quests между
  // вызовами, поэтому идентичность важнее повторной нормализации.
  if (!meta.arenas || !Array.isArray(meta.arenas.claimed)) {
    meta.arenas = { claimed: [] };
  }
  if (
    !meta.quests ||
    typeof meta.quests !== 'object' ||
    !meta.quests.progress ||
    !meta.quests.claimed
  ) {
    meta.quests = normalizeQuestState(meta.quests, now);
  }
  if (!meta.shop || typeof meta.shop !== 'object' || !Array.isArray(meta.shop.offers)) {
    meta.shop = normalizeShopState(meta.shop);
  }
  if (!meta.buffs || typeof meta.buffs !== 'object') {
    meta.buffs = { doubleCoins: false, coinSurge: false };
  }

  return meta;
}

function creditRaw(save, amount) {
  const add = clampInt(amount, 0);
  if (add <= 0) return 0;
  save.profile.coins = clampInt(save.profile.coins, 0) + add;
  return add;
}

// ------------------------------------------------------------------ арены

/** Арена по числу кубков. Кубки ниже нуля трактуются как 0. */
export function getArena(trophies) {
  const value = clampInt(trophies, 0);
  const arena =
    ARENAS.find(
      (item) =>
        value >= item.minTrophies &&
        (item.maxTrophies == null || value <= item.maxTrophies),
    ) || ARENAS[ARENAS.length - 1];
  return publicArena(arena);
}

/** Полное состояние арен для экрана прогресса. Ничего не начисляет. */
export function getArenaState(save) {
  const trophies = clampInt(save?.profile?.trophies, 0);
  const claimed = new Set(ensureMeta(save).arenas.claimed);
  const current = getArena(trophies);

  return {
    trophies,
    current,
    arenas: ARENAS.map((arena) => {
      const reached = trophies >= arena.minTrophies;
      const isClaimed = claimed.has(arena.id);
      return {
        ...publicArena(arena),
        reached,
        claimed: isClaimed,
        canClaim: reached && !isClaimed,
      };
    }),
  };
}

/**
 * Забирает входную награду арены. Один раз; только пока кубки не ниже
 * порога. Награда учитывается в задании «Заработать 150».
 */
export function claimArenaReward(save, arenaId, now = Date.now()) {
  const arena = arenaById(arenaId);
  if (!arena) {
    return { ok: false, code: 'unknown_arena', message: `Арена «${arenaId}» не найдена.` };
  }

  const meta = ensureMeta(save, now);
  ensureDailyQuests(save, now);

  if (save.profile.trophies < arena.minTrophies) {
    return {
      ok: false,
      code: 'not_reached',
      message: `Нужно ${arena.minTrophies} кубков, у вас ${save.profile.trophies}.`,
      arenaId,
      required: arena.minTrophies,
      trophies: save.profile.trophies,
    };
  }

  if (meta.arenas.claimed.includes(arenaId)) {
    return {
      ok: false,
      code: 'already_claimed',
      message: 'Награда этой арены уже получена.',
      arenaId,
    };
  }

  meta.arenas.claimed.push(arenaId);
  creditRaw(save, arena.reward);
  advanceQuestProgress(save, { coins: arena.reward }, now);

  return {
    ok: true,
    arenaId,
    name: arena.name,
    reward: arena.reward,
    coins: save.profile.coins,
    trophies: save.profile.trophies,
    quests: getQuestBoard(save, now),
  };
}

// ---------------------------------------------------------------- задания

/**
 * Проверяет дату и при смене дня сбрасывает прогресс.
 * Стрик: вчерашний день закрыт полностью → +1, иначе серия начинается заново.
 */
export function ensureDailyQuests(save, now = Date.now()) {
  const meta = ensureMeta(save, now);
  const quests = meta.quests;
  const today = localDateKey(now);
  if (!today) return quests;

  if (quests.date === today) return quests;

  const previousComplete = allClaimed(quests);
  const continued =
    previousComplete && isPreviousDateKey(quests.date, today);

  quests.date = today;
  quests.progress = emptyProgress();
  quests.claimed = emptyClaimed();
  quests.bonusPaid = false;
  quests.bonus = 0;
  quests.streak = continued ? Math.min(STREAK_MAX, quests.streak + 1) : 1;
  quests.maxStreak = Math.max(quests.maxStreak, quests.streak);
  return quests;
}

function questBoard(quests) {
  return {
    date: quests.date,
    streak: quests.streak,
    maxStreak: quests.maxStreak,
    bonus: streakBonus(quests.streak),
    bonusPaid: quests.bonusPaid,
    allClaimed: allClaimed(quests),
    quests: QUESTS.map((quest) => {
      const progress = quests.progress[quest.id];
      return {
        id: quest.id,
        title: quest.title,
        description: quest.description,
        target: quest.target,
        reward: quest.reward,
        progress,
        completed: progress >= quest.target,
        claimed: quests.claimed[quest.id] === true,
      };
    }),
  };
}

/** Доска заданий дня; при необходимости сбрасывает вчерашний прогресс. */
export function getQuestBoard(save, now = Date.now()) {
  const quests = ensureDailyQuests(save, now);
  return questBoard(quests);
}

/**
 * Двигает прогресс заданий. Вызывается из recordBattle, наград арен и
 * бесплатного сундука. Значения всегда упираются в target.
 */
export function advanceQuestProgress(save, delta = {}, now = Date.now()) {
  const quests = ensureDailyQuests(save, now);
  const battles = clampInt(delta.battles, 0);
  const wins = clampInt(delta.wins, 0);
  const coins = clampInt(delta.coins, 0);

  quests.progress['play-3'] = Math.min(
    QUEST_TARGETS['play-3'],
    quests.progress['play-3'] + battles,
  );
  quests.progress['win-1'] = Math.min(
    QUEST_TARGETS['win-1'],
    quests.progress['win-1'] + wins,
  );
  quests.progress['earn-150'] = Math.min(
    QUEST_TARGETS['earn-150'],
    quests.progress['earn-150'] + coins,
  );

  return questBoard(quests);
}

/**
 * Забирает награду задания. Ровно один раз, только при выполненном target.
 * Когда забраны все три, начисляется бонус стрика: +10 за день серии,
 * максимум +50. Награды заданий не продвигают «Заработать 150» — иначе
 * задание подкармливало бы само себя.
 */
export function claimQuest(save, questId, now = Date.now()) {
  const quests = ensureDailyQuests(save, now);
  const definition = QUEST_BY_ID.get(questId);
  if (!definition) {
    return { ok: false, code: 'unknown_quest', message: `Задание «${questId}» не найдено.` };
  }

  if (quests.claimed[questId]) {
    return {
      ok: false,
      code: 'already_claimed',
      message: 'Награда этого задания уже получена.',
      questId,
    };
  }

  const progress = quests.progress[questId];
  if (progress < definition.target) {
    return {
      ok: false,
      code: 'not_completed',
      message: `Задание ещё не выполнено: ${progress} из ${definition.target}.`,
      questId,
      progress,
      target: definition.target,
    };
  }

  quests.claimed[questId] = true;
  creditRaw(save, definition.reward);

  let bonus = 0;
  let allDone = false;
  if (allClaimed(quests) && !quests.bonusPaid) {
    bonus = streakBonus(quests.streak);
    quests.bonusPaid = true;
    quests.bonus = bonus;
    creditRaw(save, bonus);
    allDone = true;
  }

  return {
    ok: true,
    questId,
    reward: definition.reward,
    bonus,
    allClaimed: allDone || allClaimed(quests),
    streak: quests.streak,
    coins: save.profile.coins,
    board: getQuestBoard(save, now),
  };
}

// ---------------------------------------------------------------- магазин

function dateSeed(dateKey) {
  let hash = 2166136261;
  for (let index = 0; index < dateKey.length; index += 1) {
    hash ^= dateKey.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Детерминированный выбор закрытой карты по дате. */
export function pickDailyCard(ownedCards = [], dateKey) {
  const owned = new Set(Array.isArray(ownedCards) ? ownedCards : []);
  const locked = CARD_IDS.filter(
    (id) => Number.isFinite(LOCKED_CARDS[id]) && !owned.has(id),
  );
  if (locked.length === 0) return null;
  if (!isDateKey(dateKey)) return locked[0];
  return locked[dateSeed(dateKey) % locked.length];
}

function cardOffer(cardId) {
  const basePrice = LOCKED_CARDS[cardId];
  return {
    id: `card-${cardId}`,
    type: 'card',
    cardId,
    basePrice,
    discount: 20,
    price: Math.max(1, Math.round(basePrice * (1 - CARD_DISCOUNT))),
    purchased: false,
  };
}

/** Три оффера дня: карта со скидкой (или бустер), двойные монеты, сундук. */
export function createShopOffers(save, dateKey) {
  const offers = [];
  const cardId = pickDailyCard(save?.profile?.ownedCards, dateKey);

  if (cardId) {
    offers.push(cardOffer(cardId));
  } else {
    offers.push({
      id: 'coin-surge',
      type: 'booster',
      booster: 'coin-surge',
      bonusCoins: COIN_SURGE_BONUS,
      price: COIN_SURGE_PRICE,
      purchased: false,
    });
  }

  offers.push({
    id: 'double-coins',
    type: 'booster',
    booster: 'double-coins',
    bonusCoins: null,
    price: DOUBLE_COINS_PRICE,
    purchased: false,
  });

  offers.push({
    id: 'daily-chest',
    type: 'chest',
    price: 0,
    coins: DAILY_CHEST_COINS,
    purchased: false,
  });

  return offers;
}

function ensureDailyShop(save, now = Date.now()) {
  const meta = ensureMeta(save, now);
  const today = localDateKey(now);
  const shop = meta.shop;
  const unique = new Set(shop.offers.map((offer) => offer.id));

  const valid =
    Boolean(today) &&
    shop.date === today &&
    shop.offers.length === SHOP_OFFER_COUNT &&
    unique.size === SHOP_OFFER_COUNT;

  if (!valid) {
    meta.shop = {
      date: today,
      offers: createShopOffers(save, today),
    };
  }

  return meta.shop;
}

function offerUnavailableReason(save, offer, meta) {
  if (offer.purchased) return 'already_purchased';
  if (offer.type === 'card' && save.profile.ownedCards.includes(offer.cardId)) {
    return 'already_owned';
  }
  if (offer.type === 'booster') {
    if (offer.booster === 'double-coins' && meta.buffs.doubleCoins) return 'already_active';
    if (offer.booster === 'coin-surge' && meta.buffs.coinSurge) return 'already_active';
  }
  if (save.profile.coins < offer.price) return 'not_enough_coins';
  return null;
}

function decorateOffer(save, offer, meta) {
  const reason = offerUnavailableReason(save, offer, meta);
  return {
    ...offer,
    canBuy: reason == null,
    reason,
  };
}

/**
 * Офферы на сегодня. Генерируются один раз за дату и хранятся в сейве,
 * чтобы покупка карты не меняла остальные слоты до следующего дня.
 */
export function getDailyOffers(save, now = Date.now()) {
  const meta = ensureMeta(save, now);
  const shop = ensureDailyShop(save, now);
  return {
    date: shop.date,
    coins: save.profile.coins,
    buffs: { ...meta.buffs },
    offers: shop.offers.map((offer) => decorateOffer(save, offer, meta)),
  };
}

/**
 * Покупка оффера. Защита: неизвестный id, повторная покупка, уже открытая
 * карта, нехватка монет, уже активный бустер.
 */
export function buyOffer(save, offerId, now = Date.now()) {
  const meta = ensureMeta(save, now);
  const shop = ensureDailyShop(save, now);
  const offer = shop.offers.find((item) => item.id === offerId);

  if (!offer) {
    return { ok: false, code: 'unknown_offer', message: `Оффер «${offerId}» не найден.` };
  }

  const reason = offerUnavailableReason(save, offer, meta);
  if (reason) {
    const messages = {
      already_purchased: 'Этот оффер уже куплен сегодня.',
      already_owned: 'Эта карта уже открыта.',
      already_active: 'Этот бустер уже активен.',
      not_enough_coins: `Нужно ${offer.price} монет, у вас ${save.profile.coins}.`,
    };
    return {
      ok: false,
      code: reason,
      message: messages[reason],
      offerId,
      price: offer.price,
      coins: save.profile.coins,
    };
  }

  save.profile.coins -= offer.price;

  if (offer.type === 'card') {
    save.profile.ownedCards.push(offer.cardId);
    offer.purchased = true;
    return {
      ok: true,
      offerId,
      type: 'card',
      cardId: offer.cardId,
      price: offer.price,
      discount: offer.discount,
      coinsSpent: offer.price,
      coins: save.profile.coins,
      ownedCards: [...save.profile.ownedCards],
      shop: getDailyOffers(save, now),
    };
  }

  if (offer.type === 'booster') {
    if (offer.booster === 'double-coins') meta.buffs.doubleCoins = true;
    if (offer.booster === 'coin-surge') meta.buffs.coinSurge = true;
    offer.purchased = true;
    return {
      ok: true,
      offerId,
      type: 'booster',
      booster: offer.booster,
      price: offer.price,
      coinsSpent: offer.price,
      coins: save.profile.coins,
      buffs: { ...meta.buffs },
      shop: getDailyOffers(save, now),
    };
  }

  creditRaw(save, offer.coins);
  advanceQuestProgress(save, { coins: offer.coins }, now);
  offer.purchased = true;
  return {
    ok: true,
    offerId,
    type: 'chest',
    price: 0,
    coinsGained: offer.coins,
    coins: save.profile.coins,
    quests: getQuestBoard(save, now),
    shop: getDailyOffers(save, now),
  };
}

/**
 * Списывает активные бустеры победы и возвращает их вклад.
 * double-coins удваивает монеты боя (база + бонус дня), coin-surge даёт
 * фиксированные +75. Бустеры сгорают только на победе.
 */
export function consumeWinBoosters(save, { coinsBase = 0, firstWinBonus = 0 } = {}) {
  const meta = ensureMeta(save);
  const applied = [];
  let bonus = 0;

  if (meta.buffs.doubleCoins) {
    const add = clampInt(coinsBase, 0) + clampInt(firstWinBonus, 0);
    bonus += add;
    applied.push({ id: 'double-coins', bonus: add });
    meta.buffs.doubleCoins = false;
  }

  if (meta.buffs.coinSurge) {
    bonus += COIN_SURGE_BONUS;
    applied.push({ id: 'coin-surge', bonus: COIN_SURGE_BONUS });
    meta.buffs.coinSurge = false;
  }

  return { bonus, applied };
}

/** Совместимый снимок активных бустеров для UI. */
export function getBuffs(save) {
  const meta = ensureMeta(save);
  return {
    doubleCoins: meta.buffs.doubleCoins,
    coinSurge: meta.buffs.coinSurge,
    active: [
      ...(meta.buffs.doubleCoins ? ['double-coins'] : []),
      ...(meta.buffs.coinSurge ? ['coin-surge'] : []),
    ],
  };
}

/** Сколько дней осталось до следующего порога арены (для меню/результата). */
export function trophiesToNextArena(trophies) {
  const value = clampInt(trophies, 0);
  const next = ARENAS.find((arena) => arena.minTrophies > value) || null;
  return next
    ? {
        id: next.id,
        name: next.name,
        required: next.minTrophies,
        left: next.minTrophies - value,
      }
    : { id: null, name: null, required: null, left: 0 };
}

/** Ближайшая незабранная награда арены с учётом текущих кубков. */
export function nextArenaReward(save) {
  const state = getArenaState(save);
  return state.arenas.find((arena) => arena.canClaim) || null;
}
