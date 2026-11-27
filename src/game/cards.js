/**
 * Тонкие совместимые обёртки над runtime-данными.
 *
 * Раньше здесь лежали 4 захардкоженные карты. Теперь единственный источник —
 * src/data/cards.json, поэтому код боя и HUD читает карты из world.
 */
import { getWorld } from './runtime.js';

export function getCards() {
  return getWorld().cardsById;
}

export function getStarterDeck() {
  return [...getWorld().deck];
}

/** Прокси сохраняет старый доступ CARDS[id] для внешних отладочных скриптов. */
export const CARDS = new Proxy(Object.create(null), {
  get(_target, id) {
    if (typeof id !== 'string') return undefined;
    return getWorld().cardsById[id];
  },
  ownKeys() {
    return Object.keys(getWorld().cardsById);
  },
  getOwnPropertyDescriptor(_target, id) {
    const card = getWorld().cardsById[id];
    if (!card) return undefined;
    return { configurable: true, enumerable: true, value: card };
  },
});

/** Совместимый массив стартовой колоды из balance.match.starterDeck. */
export const STARTER_DECK = new Proxy([], {
  get(_target, prop) {
    const deck = getWorld().deck;
    if (prop === 'length') return deck.length;
    if (prop === Symbol.iterator) return deck[Symbol.iterator].bind(deck);
    if (typeof prop === 'string' && /^\d+$/.test(prop)) return deck[Number(prop)];
    return deck[prop];
  },
});
