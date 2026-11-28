/**
 * Общие константы и чистые помощники мета-слоя.
 *
 * Модуль не знает ни о DOM, ни о localStorage: его импортируют profile.js
 * (профиль и награды) и retention.js (арены, задания, магазин). Вынесен
 * отдельно, чтобы не было циклических импортов между этими двумя слоями.
 */

/** Версия формата сейва. v3 добавляет meta: арены, задания и магазин. */
export const SAVE_VERSION = 3;

/** Актуальный ключ localStorage. */
export const SAVE_KEY = 'chib-battle.save.v3';

/** Предыдущий формат: читается только для миграции v2 → v3. */
export const LEGACY_SAVE_KEY = 'chib-battle.save.v2';

/** Самый старый формат: читается только для миграции v1 → v3. */
export const LEGACY_V1_SAVE_KEY = 'chib-battle.save.v1';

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

export function isDateKey(value) {
  return typeof value === 'string' && DATE_KEY_RE.test(value);
}

export function clampInt(value, fallback = 0, min = 0) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.floor(number));
}

/** Локальная дата в формате YYYY-MM-DD: день считается по часам игрока. */
export function localDateKey(value = Date.now()) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Сдвигает локальную дату на days дней. Полдень выбран точкой отсчёта,
 * чтобы переход на летнее время не перескочил через день.
 */
export function shiftDateKey(dateKey, days) {
  if (!isDateKey(dateKey)) return null;
  const [year, month, day] = dateKey.split('-').map(Number);
  const date = new Date(year, month - 1, day, 12, 0, 0, 0);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  date.setDate(date.getDate() + Math.trunc(Number(days) || 0));
  return localDateKey(date);
}

/** Есть ли между двумя локальными датами ровно один календарный день. */
export function isPreviousDateKey(previous, current) {
  if (!isDateKey(previous) || !isDateKey(current)) return false;
  return shiftDateKey(previous, 1) === current;
}
