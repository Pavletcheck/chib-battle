/**
 * Адаптер JSON-данных (схема 0.3.0) в runtime-модель боя.
 *
 * Здесь нет DOM и рендера: только нормализация карт, арены и баланса.
 * JSON остаётся источником истины; адаптер не меняет входные объекты.
 */
import { validateGameData } from '../data/loadData.js';

export const DECK_SIZE = 8;
export const HAND_SIZE = 4;

/** Какие категории сущностей может выбрать источник с данным targets. */
export const TARGET_CATEGORIES = Object.freeze({
  ground: Object.freeze({ ground: true, air: false, building: true, tower: true }),
  air: Object.freeze({ ground: false, air: true, building: false, tower: false }),
  'ground+air': Object.freeze({ ground: true, air: true, building: true, tower: true }),
  buildings: Object.freeze({ ground: false, air: false, building: true, tower: true }),
});

const TYPE_LABELS = Object.freeze({
  troop: 'войско',
  spell: 'заклинание',
  building: 'здание',
  hero: 'герой',
});

const TYPE_ICONS = Object.freeze({
  troop: '⚔',
  spell: '✦',
  building: '▣',
  hero: '★',
});

const PROJECTILE_SPEEDS = Object.freeze({
  harpoon: 11,
  glassShard: 9,
  lightning: 12,
});

export function adaptCard(raw) {
  const visual = { ...(raw.visual || {}) };
  const type = raw.type;
  const visualScale = Number.isFinite(visual.scale) ? visual.scale : 1;
  const visualHeight = Number.isFinite(visual.height) ? visual.height : 1.4;
  const height = Math.max(0.8, visualHeight * visualScale);
  const shadowRadius = Number.isFinite(visual.shadowRadius)
    ? visual.shadowRadius
    : raw.radius * 1.25;

  return {
    ...raw,
    visual,
    visualId: raw.visualId || `${type}.${raw.id}`,
    typeLabel: TYPE_LABELS[type] || type,
    typeIcon: TYPE_ICONS[type] || '·',
    movement:
      type === 'troop' || type === 'hero'
        ? raw.movement
        : type === 'building'
          ? 'static'
          : 'none',
    count: raw.count ?? 1,
    height,
    shadowRadius,
    projectileSpeed: raw.projectile ? PROJECTILE_SPEEDS[raw.projectile] || 8 : 8,
  };
}

export function adaptArena(raw) {
  const bridges = raw.bridges.map((bridge) => ({ ...bridge }));
  const deployZone = { ...raw.deployZone };

  return {
    ...raw,
    riverX: raw.river.x,
    riverWidth: raw.river.width,
    bankOffset: raw.river.bankOffset,
    bridges,
    bridgeYs: bridges.map((bridge) => bridge.y),
    deployZone,
    towers: raw.towers.map((tower) => ({
      ...tower,
      isTower: true,
      visualId: tower.visualId || `tower.${tower.kind}`,
      color: tower.team === 'player' ? '#4a90ff' : '#ff5a5a',
    })),
  };
}

/**
 * Собирает runtime-модель из уже загруженных JSON-объектов.
 * Повторно валидирует данные, чтобы адаптер нельзя было использовать
 * с частично собранным или повреждённым набором.
 */
export function createRuntimeData(raw) {
  const data = validateGameData(raw);
  const cards = data.cards.map(adaptCard);
  const cardsById = Object.create(null);

  for (const card of cards) cardsById[card.id] = card;

  const arena = adaptArena(data.arena);
  const balance = data.balance;

  return {
    version: balance.version,
    orientation: balance.orientation,
    aspectRatio: balance.aspectRatio,
    cards,
    cardsById,
    deck: [...balance.match.starterDeck],
    arena,
    balance,
    match: { ...balance.match },
    elixir: { ...balance.elixir },
    towers: { ...balance.towers },
    ai: { ...balance.ai },
    render: { ...balance.render },
    tileSize: arena.tilePixels || balance.render.tileSize,
  };
}

export function cardsForDeck(world, deck) {
  if (!Array.isArray(deck)) return [];
  return deck.map((id) => world.cardsById[id]).filter(Boolean);
}

/**
 * Проверяет, попадает ли сущность в категории targets источника.
 * Башни считаются категорией «tower», здания — «building»,
 * воздушные войска — «air», все остальные — «ground».
 */
export function matchesTargets(targets, entity) {
  const categories = TARGET_CATEGORIES[targets] || TARGET_CATEGORIES['ground+air'];
  if (entity.isTower) return categories.tower;
  if (entity.isBuilding) return categories.building;
  if (entity.movement === 'air') return categories.air;
  return categories.ground;
}
