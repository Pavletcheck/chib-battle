/**
 * Загрузчик данных прототипа MiniGame.
 *
 * Модуль не зависит от DOM, не использует глобальное состояние и не изменяет
 * переданные объекты. Все ошибки валидации и загрузки — GameDataError
 * с сообщением на русском языке.
 */

const FILES = Object.freeze({
  cards: 'cards.json',
  balance: 'balance.json',
  arena: 'arena.json',
});

const CARD_COUNT = 12;
const DECK_SIZE = 8;
const HAND_SIZE = 4;
const ARENA_SIZES = Object.freeze({
  landscape: Object.freeze({ width: 32, height: 18 }),
  portrait: Object.freeze({ width: 18, height: 32 }),
});

const RARITIES = Object.freeze(['common', 'rare', 'epic', 'legendary', 'champion']);
const CARD_TYPES = Object.freeze(['troop', 'spell', 'building', 'hero']);
const TARGETS = Object.freeze(['ground', 'air', 'ground+air', 'buildings']);
const MOVEMENTS = Object.freeze(['ground', 'air']);
const SPELL_EFFECTS = Object.freeze(['damage', 'stun', 'slow']);
const ABILITY_EFFECTS = Object.freeze(['disable', 'damage']);
const RESOURCES = Object.freeze(['elixir']);
const TEAMS = Object.freeze(['player', 'enemy']);
const TOWER_KINDS = Object.freeze(['king', 'princess']);
const TOWER_STATS = Object.freeze(['hp', 'damage', 'hitSpeed', 'range', 'radius']);
const ORIENTATIONS = Object.freeze(['landscape', 'portrait']);
const RENDER_MODES = Object.freeze(['2d', '3d']);
const CAMERAS = Object.freeze(['orthographic', 'perspective']);
const REQUIRED_ANIMATIONS = Object.freeze([
  'idle',
  'walk',
  'attack',
  'hit',
  'death',
  'win',
]);
const COLOR_PATTERN = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const ASPECT_RATIO_PATTERN = /^\d+:\d+$/;

export class GameDataError extends Error {
  constructor(message, { file = null, path = null } = {}) {
    super(message);
    this.name = 'GameDataError';
    this.file = file;
    this.path = path;
  }
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function describeValue(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'массив';
  if (typeof value === 'object') return 'объект';
  if (typeof value === 'string') return JSON.stringify(value);
  return String(value);
}

function fail(file, path, message) {
  throw new GameDataError(`${file} → ${path}: ${message}`, { file, path });
}

function field(object, key, file, path) {
  if (!Object.prototype.hasOwnProperty.call(object, key)) {
    fail(file, path, `обязательное поле «${key}» отсутствует`);
  }
  return object[key];
}

function checkObject(value, file, path) {
  if (!isPlainObject(value)) {
    fail(file, path, `ожидается объект, получено ${describeValue(value)}`);
  }
  return value;
}

function checkArray(value, file, path) {
  if (!Array.isArray(value)) {
    fail(file, path, `ожидается массив, получено ${describeValue(value)}`);
  }
  return value;
}

function checkString(value, file, path) {
  if (typeof value !== 'string') {
    fail(file, path, `ожидается строка, получено ${describeValue(value)}`);
  }
  if (value.trim() === '') {
    fail(file, path, 'строка не должна быть пустой');
  }
  return value;
}

function checkBoolean(value, file, path) {
  if (typeof value !== 'boolean') {
    fail(file, path, `ожидается true или false, получено ${describeValue(value)}`);
  }
  return value;
}

function checkEnum(value, allowed, file, path, label) {
  if (typeof value !== 'string') {
    fail(file, path, `${label}: ожидается строка, получено ${describeValue(value)}`);
  }
  if (!allowed.includes(value)) {
    fail(
      file,
      path,
      `${label}: недопустимое значение ${JSON.stringify(value)}; допустимо: ${allowed.join(', ')}`,
    );
  }
  return value;
}

function checkFiniteNumber(value, file, path) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    fail(file, path, `ожидается конечное число, получено ${describeValue(value)}`);
  }
  return value;
}

function checkPositiveNumber(value, file, path) {
  checkFiniteNumber(value, file, path);
  if (value <= 0) {
    fail(file, path, `ожидается положительное число (> 0), получено ${value}`);
  }
  return value;
}

function checkNonNegativeNumber(value, file, path) {
  checkFiniteNumber(value, file, path);
  if (value < 0) {
    fail(file, path, `ожидается неотрицательное число (≥ 0), получено ${value}`);
  }
  return value;
}

function checkPositiveInteger(value, file, path) {
  checkFiniteNumber(value, file, path);
  if (!Number.isInteger(value)) {
    fail(file, path, `ожидается целое число, получено ${value}`);
  }
  if (value <= 0) {
    fail(file, path, `ожидается положительное целое число (> 0), получено ${value}`);
  }
  return value;
}

function checkRange(value, file, path, min, max) {
  checkFiniteNumber(value, file, path);
  if (value < min || value > max) {
    fail(file, path, `ожидается число в диапазоне ${min}..${max}, получено ${value}`);
  }
  return value;
}

function checkNullableString(value, file, path, label) {
  if (value !== null && (typeof value !== 'string' || value.trim() === '')) {
    fail(file, path, `ожидается null или непустая строка (${label}), получено ${describeValue(value)}`);
  }
  return value;
}

function validateCardVisual(card, cardPath) {
  const file = FILES.cards;
  const path = `${cardPath}.visual`;
  const visual = checkObject(field(card, 'visual', file, cardPath), file, path);

  checkString(field(visual, 'style', file, path), file, `${path}.style`);
  checkString(field(visual, 'sprite', file, path), file, `${path}.sprite`);

  const model = field(visual, 'model', file, path);
  if (model !== null && (typeof model !== 'string' || model.trim() === '')) {
    fail(
      file,
      `${path}.model`,
      `ожидается null (2D) или непустой путь к 3D-модели, получено ${describeValue(model)}`,
    );
  }

  checkPositiveNumber(field(visual, 'height', file, path), file, `${path}.height`);
  checkPositiveNumber(field(visual, 'scale', file, path), file, `${path}.scale`);
  checkNonNegativeNumber(
    field(visual, 'shadowRadius', file, path),
    file,
    `${path}.shadowRadius`,
  );
  checkString(field(visual, 'portrait', file, path), file, `${path}.portrait`);

  const animations = checkArray(
    field(visual, 'animations', file, path),
    file,
    `${path}.animations`,
  );
  const seen = new Set();
  animations.forEach((animation, index) => {
    const animationPath = `${path}.animations[${index}]`;
    checkString(animation, file, animationPath);
    if (seen.has(animation)) {
      fail(file, animationPath, `анимация ${JSON.stringify(animation)} указана повторно`);
    }
    seen.add(animation);
  });

  const missing = REQUIRED_ANIMATIONS.filter((name) => !seen.has(name));
  if (missing.length > 0) {
    fail(
      file,
      `${path}.animations`,
      `отсутствуют обязательные анимации: ${missing.join(', ')}`,
    );
  }
}

function validateTroop(value, file, path) {
  checkPositiveNumber(field(value, 'hp', file, path), file, `${path}.hp`);
  checkPositiveNumber(field(value, 'damage', file, path), file, `${path}.damage`);
  checkPositiveNumber(field(value, 'hitSpeed', file, path), file, `${path}.hitSpeed`);
  checkNonNegativeNumber(field(value, 'range', file, path), file, `${path}.range`);
  checkPositiveNumber(field(value, 'speed', file, path), file, `${path}.speed`);
  checkPositiveInteger(field(value, 'count', file, path), file, `${path}.count`);
  checkNonNegativeNumber(
    field(value, 'deployTime', file, path),
    file,
    `${path}.deployTime`,
  );
  checkNullableString(
    field(value, 'projectile', file, path),
    file,
    `${path}.projectile`,
    'тег снаряда',
  );
  checkEnum(
    field(value, 'movement', file, path),
    MOVEMENTS,
    file,
    `${path}.movement`,
    'movement',
  );
}

function validateSpellEffect(effect, duration, file, path) {
  const value = checkObject(effect, file, path);
  const kind = checkEnum(
    field(value, 'kind', file, path),
    SPELL_EFFECTS,
    file,
    `${path}.kind`,
    'effect.kind',
  );

  if (kind === 'stun' && duration <= 0) {
    fail(
      file,
      path,
      `для эффекта stun поле duration должно быть больше 0, получено ${duration}`,
    );
  }
  if (kind === 'slow') {
    const slowFactor = checkPositiveNumber(
      field(value, 'slowFactor', file, path),
      file,
      `${path}.slowFactor`,
    );
    if (slowFactor >= 1) {
      fail(
        file,
        `${path}.slowFactor`,
        `доля замедления должна быть больше 0 и меньше 1, получено ${slowFactor}`,
      );
    }
    if (duration <= 0) {
      fail(
        file,
        path,
        `для эффекта slow поле duration должно быть больше 0, получено ${duration}`,
      );
    }
  }
}

function validateSpell(value, file, path) {
  checkNonNegativeNumber(field(value, 'damage', file, path), file, `${path}.damage`);
  checkNonNegativeNumber(
    field(value, 'crownDamage', file, path),
    file,
    `${path}.crownDamage`,
  );
  checkNonNegativeNumber(field(value, 'duration', file, path), file, `${path}.duration`);
  checkNonNegativeNumber(field(value, 'delay', file, path), file, `${path}.delay`);
  const towersImmune = checkBoolean(
    field(value, 'towersImmune', file, path),
    file,
    `${path}.towersImmune`,
  );
  const crownDamage = value.crownDamage;
  if (towersImmune && crownDamage > 0) {
    fail(
      file,
      `${path}.crownDamage`,
      `для заклинания с towersImmune = true урон по башням должен быть 0, получено ${crownDamage}`,
    );
  }
  validateSpellEffect(
    field(value, 'effect', file, path),
    value.duration,
    file,
    `${path}.effect`,
  );
}

function validateBuildingSpawn(spawn, file, path) {
  if (spawn === null) return;
  const value = checkObject(spawn, file, path);
  checkString(field(value, 'unitId', file, path), file, `${path}.unitId`);
  checkPositiveNumber(field(value, 'interval', file, path), file, `${path}.interval`);
  checkPositiveInteger(field(value, 'count', file, path), file, `${path}.count`);
}

function validateBuildingGenerate(generate, file, path) {
  if (generate === null) return;
  const value = checkObject(generate, file, path);
  checkEnum(
    field(value, 'resource', file, path),
    RESOURCES,
    file,
    `${path}.resource`,
    'resource',
  );
  checkPositiveInteger(field(value, 'amount', file, path), file, `${path}.amount`);
  checkPositiveNumber(field(value, 'interval', file, path), file, `${path}.interval`);
  checkPositiveInteger(field(value, 'maxTicks', file, path), file, `${path}.maxTicks`);
}

function validateBuilding(value, file, path) {
  checkPositiveNumber(field(value, 'hp', file, path), file, `${path}.hp`);
  const damage = checkNonNegativeNumber(
    field(value, 'damage', file, path),
    file,
    `${path}.damage`,
  );
  checkPositiveNumber(field(value, 'hitSpeed', file, path), file, `${path}.hitSpeed`);
  checkNonNegativeNumber(field(value, 'range', file, path), file, `${path}.range`);
  checkPositiveNumber(field(value, 'lifetime', file, path), file, `${path}.lifetime`);
  checkNonNegativeNumber(
    field(value, 'deployTime', file, path),
    file,
    `${path}.deployTime`,
  );

  const spawn = field(value, 'spawn', file, path);
  validateBuildingSpawn(spawn, file, `${path}.spawn`);

  const generate = field(value, 'generate', file, path);
  validateBuildingGenerate(generate, file, `${path}.generate`);

  if (damage <= 0 && spawn === null && generate === null) {
    fail(
      file,
      path,
      'здание должно атаковать (damage > 0), создавать юнитов (spawn) или генерировать ресурс (generate)',
    );
  }
}

function validateHeroAbility(ability, file, path) {
  const value = checkObject(ability, file, path);
  checkPositiveInteger(field(value, 'cost', file, path), file, `${path}.cost`);
  checkPositiveNumber(field(value, 'cooldown', file, path), file, `${path}.cooldown`);
  checkPositiveNumber(field(value, 'radius', file, path), file, `${path}.radius`);
  const damage = checkNonNegativeNumber(
    field(value, 'damage', file, path),
    file,
    `${path}.damage`,
  );
  checkNonNegativeNumber(
    field(value, 'duration', file, path),
    file,
    `${path}.duration`,
  );
  checkBoolean(
    field(value, 'towersImmune', file, path),
    file,
    `${path}.towersImmune`,
  );
  const effect = checkEnum(
    field(value, 'effect', file, path),
    ABILITY_EFFECTS,
    file,
    `${path}.effect`,
    'ability.effect',
  );
  if (effect === 'damage' && damage <= 0) {
    fail(
      file,
      `${path}.damage`,
      `для способности с effect = "damage" урон должен быть больше 0, получено ${damage}`,
    );
  }
  if (effect === 'disable' && value.duration <= 0) {
    fail(
      file,
      `${path}.duration`,
      `для способности с effect = "disable" длительность должна быть больше 0, получено ${value.duration}`,
    );
  }
}

function validateHero(value, file, path) {
  checkPositiveNumber(field(value, 'hp', file, path), file, `${path}.hp`);
  checkPositiveNumber(field(value, 'damage', file, path), file, `${path}.damage`);
  checkPositiveNumber(field(value, 'hitSpeed', file, path), file, `${path}.hitSpeed`);
  checkNonNegativeNumber(field(value, 'range', file, path), file, `${path}.range`);
  checkPositiveNumber(field(value, 'speed', file, path), file, `${path}.speed`);
  checkNonNegativeNumber(
    field(value, 'deployTime', file, path),
    file,
    `${path}.deployTime`,
  );
  checkEnum(
    field(value, 'movement', file, path),
    MOVEMENTS,
    file,
    `${path}.movement`,
    'movement',
  );
  const maxInDeck = checkPositiveInteger(
    field(value, 'maxInDeck', file, path),
    file,
    `${path}.maxInDeck`,
  );
  if (maxInDeck !== 1) {
    fail(
      file,
      `${path}.maxInDeck`,
      `герой должен быть ограничен одной картой в колоде (maxInDeck = 1), получено ${maxInDeck}`,
    );
  }
  validateHeroAbility(field(value, 'ability', file, path), file, `${path}.ability`);
}

function validateCard(card, index, ids) {
  const file = FILES.cards;
  const path = `cards[${index}]`;
  const value = checkObject(card, file, path);

  const id = checkString(field(value, 'id', file, path), file, `${path}.id`);
  if (ids.has(id)) {
    fail(file, `${path}.id`, `идентификатор ${JSON.stringify(id)} уже используется другой картой`);
  }
  ids.add(id);

  checkString(field(value, 'name', file, path), file, `${path}.name`);
  checkString(field(value, 'role', file, path), file, `${path}.role`);
  const rarity = checkEnum(
    field(value, 'rarity', file, path),
    RARITIES,
    file,
    `${path}.rarity`,
    'rarity',
  );
  const type = checkEnum(
    field(value, 'type', file, path),
    CARD_TYPES,
    file,
    `${path}.type`,
    'type',
  );
  const cost = checkPositiveInteger(
    field(value, 'cost', file, path),
    file,
    `${path}.cost`,
  );
  checkEnum(field(value, 'targets', file, path), TARGETS, file, `${path}.targets`, 'targets');
  checkPositiveNumber(field(value, 'radius', file, path), file, `${path}.radius`);

  if (type === 'hero' && rarity !== 'champion') {
    fail(
      file,
      `${path}.rarity`,
      `для type = "hero" ожидается rarity = "champion", получено ${JSON.stringify(rarity)}`,
    );
  }
  if (type !== 'hero' && rarity === 'champion') {
    fail(
      file,
      `${path}.rarity`,
      `rarity = "champion" допустима только для type = "hero", получено type = ${JSON.stringify(type)}`,
    );
  }

  if (type === 'troop') validateTroop(value, file, path);
  if (type === 'spell') validateSpell(value, file, path);
  if (type === 'building') validateBuilding(value, file, path);
  if (type === 'hero') validateHero(value, file, path);

  const color = checkString(field(value, 'color', file, path), file, `${path}.color`);
  if (!COLOR_PATTERN.test(color)) {
    fail(
      file,
      `${path}.color`,
      `ожидается цвет в формате #RGB или #RRGGBB, получено ${JSON.stringify(color)}`,
    );
  }

  validateCardVisual(value, path);
  checkString(field(value, 'description', file, path), file, `${path}.description`);

  return { id, type, rarity, cost, maxInDeck: value.maxInDeck };
}

function validateCards(cards) {
  const file = FILES.cards;
  const list = checkArray(cards, file, 'cards');
  if (list.length !== CARD_COUNT) {
    fail(file, 'cards', `ожидается ровно ${CARD_COUNT} карт, получено ${list.length}`);
  }

  const ids = new Set();
  const byId = new Map();
  list.forEach((card, index) => {
    const info = validateCard(card, index, ids);
    byId.set(info.id, info);
  });
  return byId;
}

function validateBalance(balance, cardsById) {
  const file = FILES.balance;
  const root = checkObject(balance, file, 'balance');
  checkString(field(root, 'version', file, 'balance'), file, 'balance.version');

  const orientation = checkEnum(
    field(root, 'orientation', file, 'balance'),
    ORIENTATIONS,
    file,
    'balance.orientation',
    'orientation',
  );
  const aspectRatio = checkString(
    field(root, 'aspectRatio', file, 'balance'),
    file,
    'balance.aspectRatio',
  );
  if (!ASPECT_RATIO_PATTERN.test(aspectRatio)) {
    fail(
      file,
      'balance.aspectRatio',
      `ожидается формат «16:9», получено ${JSON.stringify(aspectRatio)}`,
    );
  }
  const [aspectWidth, aspectHeight] = aspectRatio.split(':').map(Number);
  if (aspectWidth <= 0 || aspectHeight <= 0) {
    fail(file, 'balance.aspectRatio', `стороны соотношения должны быть больше нуля`);
  }

  const render = checkObject(field(root, 'render', file, 'balance'), file, 'balance.render');
  checkEnum(
    field(render, 'mode', file, 'balance.render'),
    RENDER_MODES,
    file,
    'balance.render.mode',
    'mode',
  );
  checkString(field(render, 'artStyle', file, 'balance.render'), file, 'balance.render.artStyle');
  const tileSize = checkPositiveNumber(
    field(render, 'tileSize', file, 'balance.render'),
    file,
    'balance.render.tileSize',
  );
  checkEnum(
    field(render, 'camera', file, 'balance.render'),
    CAMERAS,
    file,
    'balance.render.camera',
    'camera',
  );
  checkBoolean(
    field(render, 'toonShading3d', file, 'balance.render'),
    file,
    'balance.render.toonShading3d',
  );

  const match = checkObject(field(root, 'match', file, 'balance'), file, 'balance.match');
  checkPositiveNumber(
    field(match, 'regularDuration', file, 'balance.match'),
    file,
    'balance.match.regularDuration',
  );
  checkPositiveNumber(
    field(match, 'overtimeDuration', file, 'balance.match'),
    file,
    'balance.match.overtimeDuration',
  );
  const deckSize = checkPositiveInteger(
    field(match, 'deckSize', file, 'balance.match'),
    file,
    'balance.match.deckSize',
  );
  if (deckSize !== DECK_SIZE) {
    fail(
      file,
      'balance.match.deckSize',
      `ожидается размер колоды ${DECK_SIZE}, получено ${deckSize}`,
    );
  }
  const handSize = checkPositiveInteger(
    field(match, 'handSize', file, 'balance.match'),
    file,
    'balance.match.handSize',
  );
  if (handSize !== HAND_SIZE) {
    fail(
      file,
      'balance.match.handSize',
      `ожидается стартовая рука из ${HAND_SIZE} карт, получено ${handSize}`,
    );
  }
  if (handSize > deckSize) {
    fail(
      file,
      'balance.match.handSize',
      `handSize (${handSize}) не может быть больше deckSize (${deckSize})`,
    );
  }

  const deck = checkArray(
    field(match, 'starterDeck', file, 'balance.match'),
    file,
    'balance.match.starterDeck',
  );
  if (deck.length !== deckSize) {
    fail(
      file,
      'balance.match.starterDeck',
      `длина стартовой колоды должна равняться deckSize (${deckSize}), получено ${deck.length}`,
    );
  }
  const deckIds = new Set();
  deck.forEach((id, index) => {
    const path = `balance.match.starterDeck[${index}]`;
    checkString(id, file, path);
    if (!cardsById.has(id)) {
      fail(file, path, `карта ${JSON.stringify(id)} не найдена в cards.json`);
    }
    if (deckIds.has(id)) {
      fail(file, path, `карта ${JSON.stringify(id)} указана в стартовой колоде повторно`);
    }
    deckIds.add(id);
  });

  const elixir = checkObject(field(root, 'elixir', file, 'balance'), file, 'balance.elixir');
  const start = checkNonNegativeNumber(
    field(elixir, 'start', file, 'balance.elixir'),
    file,
    'balance.elixir.start',
  );
  const max = checkPositiveNumber(
    field(elixir, 'max', file, 'balance.elixir'),
    file,
    'balance.elixir.max',
  );
  if (start > max) {
    fail(
      file,
      'balance.elixir.start',
      `стартовый эликсир (${start}) не может быть больше максимума (${max})`,
    );
  }
  checkPositiveNumber(
    field(elixir, 'perSecond', file, 'balance.elixir'),
    file,
    'balance.elixir.perSecond',
  );
  const doubleAt = checkPositiveNumber(
    field(elixir, 'doubleAt', file, 'balance.elixir'),
    file,
    'balance.elixir.doubleAt',
  );
  const tripleAt = checkPositiveNumber(
    field(elixir, 'tripleAt', file, 'balance.elixir'),
    file,
    'balance.elixir.tripleAt',
  );
  if (tripleAt <= doubleAt) {
    fail(
      file,
      'balance.elixir.tripleAt',
      `tripleAt (${tripleAt}) должен быть больше doubleAt (${doubleAt})`,
    );
  }

  const towers = checkObject(field(root, 'towers', file, 'balance'), file, 'balance.towers');
  for (const kind of TOWER_KINDS) {
    const path = `balance.towers.${kind}`;
    const tower = checkObject(field(towers, kind, file, 'balance.towers'), file, path);
    for (const stat of TOWER_STATS) {
      checkPositiveNumber(field(tower, stat, file, path), file, `${path}.${stat}`);
    }
  }

  const ai = checkObject(field(root, 'ai', file, 'balance'), file, 'balance.ai');
  checkNonNegativeNumber(
    field(ai, 'initialTimer', file, 'balance.ai'),
    file,
    'balance.ai.initialTimer',
  );
  const minInterval = checkPositiveNumber(
    field(ai, 'actionIntervalMin', file, 'balance.ai'),
    file,
    'balance.ai.actionIntervalMin',
  );
  const maxInterval = checkPositiveNumber(
    field(ai, 'actionIntervalMax', file, 'balance.ai'),
    file,
    'balance.ai.actionIntervalMax',
  );
  if (maxInterval < minInterval) {
    fail(
      file,
      'balance.ai.actionIntervalMax',
      `actionIntervalMax (${maxInterval}) должен быть не меньше actionIntervalMin (${minInterval})`,
    );
  }
  checkNonNegativeNumber(
    field(ai, 'retryDelay', file, 'balance.ai'),
    file,
    'balance.ai.retryDelay',
  );
  checkFiniteNumber(
    field(ai, 'threatLineX', file, 'balance.ai'),
    file,
    'balance.ai.threatLineX',
  );
  checkFiniteNumber(field(ai, 'attackX', file, 'balance.ai'), file, 'balance.ai.attackX');
  checkFiniteNumber(field(ai, 'defendX', file, 'balance.ai'), file, 'balance.ai.defendX');
  const clampMin = checkFiniteNumber(
    field(ai, 'defendClampYMin', file, 'balance.ai'),
    file,
    'balance.ai.defendClampYMin',
  );
  const clampMax = checkFiniteNumber(
    field(ai, 'defendClampYMax', file, 'balance.ai'),
    file,
    'balance.ai.defendClampYMax',
  );
  if (clampMin > clampMax) {
    fail(
      file,
      'balance.ai.defendClampYMin',
      `defendClampYMin (${clampMin}) не может быть больше defendClampYMax (${clampMax})`,
    );
  }
  const bridgeYs = checkArray(
    field(ai, 'bridgeYs', file, 'balance.ai'),
    file,
    'balance.ai.bridgeYs',
  );
  if (bridgeYs.length !== 2) {
    fail(
      file,
      'balance.ai.bridgeYs',
      `ожидается ровно 2 значения y для мостов, получено ${bridgeYs.length}`,
    );
  }
  bridgeYs.forEach((value, index) => {
    checkFiniteNumber(value, file, `balance.ai.bridgeYs[${index}]`);
  });

  return {
    orientation,
    render: { tileSize },
    aspectRatio: { width: aspectWidth, height: aspectHeight },
    cardsById,
  };
}

function validateArena(arena, balance, meta) {
  const file = FILES.arena;
  const root = checkObject(arena, file, 'arena');
  const arenaVersion = checkString(
    field(root, 'version', file, 'arena'),
    file,
    'arena.version',
  );
  if (arenaVersion !== balance.version) {
    fail(
      file,
      'arena.version',
      `версия ${JSON.stringify(arenaVersion)} не совпадает с balance.version ${JSON.stringify(balance.version)}`,
    );
  }

  const width = checkPositiveInteger(field(root, 'width', file, 'arena'), file, 'arena.width');
  const height = checkPositiveInteger(field(root, 'height', file, 'arena'), file, 'arena.height');
  const tilePixels = checkPositiveNumber(
    field(root, 'tilePixels', file, 'arena'),
    file,
    'arena.tilePixels',
  );

  const expectedSize = ARENA_SIZES[meta.orientation];
  if (width !== expectedSize.width || height !== expectedSize.height) {
    fail(
      file,
      'arena',
      `для ${meta.orientation} ожидается арена ${expectedSize.width}×${expectedSize.height}, получено ${width}×${height}`,
    );
  }
  if (width * meta.aspectRatio.height !== height * meta.aspectRatio.width) {
    fail(
      FILES.balance,
      'balance.aspectRatio',
      `соотношение ${meta.aspectRatio.width}:${meta.aspectRatio.height} не соответствует арене ${width}×${height}`,
    );
  }
  if (meta.render.tileSize !== tilePixels) {
    fail(
      FILES.balance,
      'balance.render.tileSize',
      `значение ${meta.render.tileSize} не совпадает с arena.tilePixels (${tilePixels})`,
    );
  }

  const isLandscape = meta.orientation === 'landscape';
  const riverAxis = isLandscape ? 'x' : 'y';
  const riverLimit = isLandscape ? width : height;

  const river = checkObject(field(root, 'river', file, 'arena'), file, 'arena.river');
  const riverPosition = checkFiniteNumber(
    field(river, riverAxis, file, 'arena.river'),
    file,
    `arena.river.${riverAxis}`,
  );
  if (riverPosition <= 0 || riverPosition >= riverLimit) {
    fail(
      file,
      `arena.river.${riverAxis}`,
      `река должна быть внутри арены (0 < ${riverAxis} < ${riverLimit}), получено ${riverPosition}`,
    );
  }
  const riverWidth = checkPositiveNumber(
    field(river, 'width', file, 'arena.river'),
    file,
    'arena.river.width',
  );
  checkPositiveNumber(
    field(river, 'bankOffset', file, 'arena.river'),
    file,
    'arena.river.bankOffset',
  );

  const bridges = checkArray(field(root, 'bridges', file, 'arena'), file, 'arena.bridges');
  if (bridges.length === 0) {
    fail(file, 'arena.bridges', 'нужен хотя бы один мост');
  }
  const bridgeIds = new Set();
  bridges.forEach((bridge, index) => {
    const path = `arena.bridges[${index}]`;
    const value = checkObject(bridge, file, path);
    const id = checkString(field(value, 'id', file, path), file, `${path}.id`);
    if (bridgeIds.has(id)) {
      fail(file, `${path}.id`, `идентификатор ${JSON.stringify(id)} уже используется другим мостом`);
    }
    bridgeIds.add(id);

    const x = checkRange(field(value, 'x', file, path), file, `${path}.x`, 0, width);
    const y = checkRange(field(value, 'y', file, path), file, `${path}.y`, 0, height);
    const bridgeWidth = checkPositiveNumber(
      field(value, 'width', file, path),
      file,
      `${path}.width`,
    );
    const bridgeHeight = checkPositiveNumber(
      field(value, 'height', file, path),
      file,
      `${path}.height`,
    );

    if (isLandscape) {
      if (x !== riverPosition) {
        fail(
          file,
          `${path}.x`,
          `мост должен пересекать реку при x = ${riverPosition}, получено ${x}`,
        );
      }
      if (bridgeWidth <= riverWidth) {
        fail(
          file,
          `${path}.width`,
          `ширина моста (${bridgeWidth}) должна быть больше ширины реки (${riverWidth})`,
        );
      }
    } else {
      if (y !== riverPosition) {
        fail(
          file,
          `${path}.y`,
          `мост должен пересекать реку при y = ${riverPosition}, получено ${y}`,
        );
      }
      if (bridgeHeight <= riverWidth) {
        fail(
          file,
          `${path}.height`,
          `длина моста (${bridgeHeight}) должна быть больше ширины реки (${riverWidth})`,
        );
      }
    }
  });

  const deployZone = checkObject(
    field(root, 'deployZone', file, 'arena'),
    file,
    'arena.deployZone',
  );
  const zoneTeam = checkEnum(
    field(deployZone, 'team', file, 'arena.deployZone'),
    TEAMS,
    file,
    'arena.deployZone.team',
    'team',
  );
  const xMin = checkRange(
    field(deployZone, 'xMin', file, 'arena.deployZone'),
    file,
    'arena.deployZone.xMin',
    0,
    width,
  );
  const xMax = checkRange(
    field(deployZone, 'xMax', file, 'arena.deployZone'),
    file,
    'arena.deployZone.xMax',
    0,
    width,
  );
  const yMin = checkRange(
    field(deployZone, 'yMin', file, 'arena.deployZone'),
    file,
    'arena.deployZone.yMin',
    0,
    height,
  );
  const yMax = checkRange(
    field(deployZone, 'yMax', file, 'arena.deployZone'),
    file,
    'arena.deployZone.yMax',
    0,
    height,
  );
  if (xMin >= xMax) {
    fail(file, 'arena.deployZone', `xMin (${xMin}) должен быть меньше xMax (${xMax})`);
  }
  if (yMin >= yMax) {
    fail(file, 'arena.deployZone', `yMin (${yMin}) должен быть меньше yMax (${yMax})`);
  }

  if (isLandscape) {
    if (zoneTeam === 'player' && xMax >= riverPosition) {
      fail(
        file,
        'arena.deployZone.xMax',
        `для player зона должна заканчиваться левее реки (xMax < ${riverPosition}), получено ${xMax}`,
      );
    }
    if (zoneTeam === 'enemy' && xMin <= riverPosition) {
      fail(
        file,
        'arena.deployZone.xMin',
        `для enemy зона должна начинаться правее реки (xMin > ${riverPosition}), получено ${xMin}`,
      );
    }
  } else {
    if (zoneTeam === 'player' && yMin <= riverPosition) {
      fail(
        file,
        'arena.deployZone.yMin',
        `для player зона должна начинаться ниже реки (yMin > ${riverPosition}), получено ${yMin}`,
      );
    }
    if (zoneTeam === 'enemy' && yMax >= riverPosition) {
      fail(
        file,
        'arena.deployZone.yMax',
        `для enemy зона должна заканчиваться выше реки (yMax < ${riverPosition}), получено ${yMax}`,
      );
    }
  }

  const ai = balance.ai;
  if (isLandscape) {
    if (ai.threatLineX <= 0 || ai.threatLineX >= width) {
      fail(
        file,
        'balance.ai.threatLineX',
        `линия угрозы должна быть внутри арены (0 < x < ${width}), получено ${ai.threatLineX}`,
      );
    }
    if (ai.threatLineX >= riverPosition) {
      fail(
        file,
        'balance.ai.threatLineX',
        `линия угрозы игрока должна быть левее реки (x < ${riverPosition}), получено ${ai.threatLineX}`,
      );
    }
    if (ai.attackX <= riverPosition || ai.attackX >= width) {
      fail(
        file,
        'balance.ai.attackX',
        `точка атаки врага должна быть правее реки (${riverPosition} < x < ${width}), получено ${ai.attackX}`,
      );
    }
    if (ai.defendX <= riverPosition || ai.defendX >= width) {
      fail(
        file,
        'balance.ai.defendX',
        `точка защиты врага должна быть правее реки (${riverPosition} < x < ${width}), получено ${ai.defendX}`,
      );
    }
    ai.bridgeYs.forEach((bridgeY, index) => {
      if (bridgeY !== bridges[index].y) {
        fail(
          file,
          `balance.ai.bridgeYs[${index}]`,
          `значение ${bridgeY} не совпадает с arena.bridges[${index}].y (${bridges[index].y})`,
        );
      }
    });
  }
  if (ai.defendClampYMin < 0 || ai.defendClampYMax > height) {
    fail(
      file,
      'balance.ai.defendClampYMin',
      `границы защиты должны лежать в пределах арены 0..${height}, получено ${ai.defendClampYMin}..${ai.defendClampYMax}`,
    );
  }

  const towers = checkArray(field(root, 'towers', file, 'arena'), file, 'arena.towers');
  if (towers.length !== 6) {
    fail(file, 'arena.towers', `ожидается ровно 6 башен, получено ${towers.length}`);
  }

  const towerIds = new Set();
  const counts = {
    player: { king: 0, princess: 0 },
    enemy: { king: 0, princess: 0 },
  };

  towers.forEach((tower, index) => {
    const path = `arena.towers[${index}]`;
    const value = checkObject(tower, file, path);

    const id = checkString(field(value, 'id', file, path), file, `${path}.id`);
    if (towerIds.has(id)) {
      fail(file, `${path}.id`, `идентификатор ${JSON.stringify(id)} уже используется другой башней`);
    }
    towerIds.add(id);

    const towerTeam = checkEnum(
      field(value, 'team', file, path),
      TEAMS,
      file,
      `${path}.team`,
      'team',
    );
    const kind = checkEnum(
      field(value, 'kind', file, path),
      TOWER_KINDS,
      file,
      `${path}.kind`,
      'kind',
    );
    const x = checkRange(field(value, 'x', file, path), file, `${path}.x`, 0, width);
    const y = checkRange(field(value, 'y', file, path), file, `${path}.y`, 0, height);

    if (isLandscape) {
      if (towerTeam === 'player' && x >= riverPosition) {
        fail(
          file,
          `${path}.x`,
          `башня player должна быть левее реки (x < ${riverPosition}), получено ${x}`,
        );
      }
      if (towerTeam === 'enemy' && x <= riverPosition) {
        fail(
          file,
          `${path}.x`,
          `башня enemy должна быть правее реки (x > ${riverPosition}), получено ${x}`,
        );
      }
    } else {
      if (towerTeam === 'player' && y <= riverPosition) {
        fail(
          file,
          `${path}.y`,
          `башня player должна быть ниже реки (y > ${riverPosition}), получено ${y}`,
        );
      }
      if (towerTeam === 'enemy' && y >= riverPosition) {
        fail(
          file,
          `${path}.y`,
          `башня enemy должна быть выше реки (y < ${riverPosition}), получено ${y}`,
        );
      }
    }

    const stats = {};
    for (const stat of TOWER_STATS) {
      stats[stat] = checkPositiveNumber(
        field(value, stat, file, path),
        file,
        `${path}.${stat}`,
      );
    }

    counts[towerTeam][kind] += 1;

    const base = balance.towers[kind];
    for (const stat of TOWER_STATS) {
      if (stats[stat] !== base[stat]) {
        fail(
          file,
          `${path}.${stat}`,
          `значение ${stats[stat]} не совпадает с balance.towers.${kind}.${stat} (${base[stat]}); статы башен должны быть одинаковыми`,
        );
      }
    }
  });

  for (const team of TEAMS) {
    const teamCounts = counts[team];
    if (teamCounts.king !== 1 || teamCounts.princess !== 2) {
      fail(
        file,
        'arena.towers',
        `у команды ${team} должно быть 1 king и 2 princess, получено king=${teamCounts.king}, princess=${teamCounts.princess}`,
      );
    }
  }
}

/**
 * Проверяет структуру данных. Возвращает тот же объект { cards, balance, arena }
 * после успешной проверки; входные данные не изменяются.
 */
export function validateGameData(data) {
  const root = checkObject(data, 'data', 'data');

  for (const key of ['cards', 'balance', 'arena']) {
    if (!Object.prototype.hasOwnProperty.call(root, key)) {
      fail('data', key, `обязательный раздел «${key}» отсутствует`);
    }
  }

  const cardsById = validateCards(root.cards);
  const meta = validateBalance(root.balance, cardsById);
  validateArena(root.arena, root.balance, meta);

  return root;
}

function buildDataUrl(baseUrl, fileName) {
  if (typeof baseUrl !== 'string' || baseUrl.trim() === '') {
    throw new GameDataError(
      `Некорректный baseUrl: ожидается непустая строка, получено ${describeValue(baseUrl)}`,
      { path: 'baseUrl' },
    );
  }

  const base = baseUrl.trim();
  return base.endsWith('/') ? `${base}${fileName}` : `${base}/${fileName}`;
}

async function fetchJson(url, fileName) {
  if (typeof fetch !== 'function') {
    throw new GameDataError(
      `Не удалось загрузить ${fileName}: fetch недоступен (нужен браузер или Node.js 18+)`,
      { file: fileName },
    );
  }

  let response;
  try {
    response = await fetch(url);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new GameDataError(
      `Не удалось загрузить ${fileName} по адресу ${url}: сетевая ошибка (${reason})`,
      { file: fileName },
    );
  }

  if (!response.ok) {
    const statusText = response.statusText ? ` ${response.statusText}` : '';
    throw new GameDataError(
      `Не удалось загрузить ${fileName} по адресу ${url}: HTTP ${response.status}${statusText}`,
      { file: fileName },
    );
  }

  let text;
  try {
    text = await response.text();
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new GameDataError(
      `Не удалось прочитать ${fileName} по адресу ${url}: ${reason}`,
      { file: fileName },
    );
  }

  try {
    return JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new GameDataError(
      `Файл ${fileName} по адресу ${url} содержит некорректный JSON: ${reason}`,
      { file: fileName },
    );
  }
}

/**
 * Параллельно загружает cards.json, balance.json и arena.json,
 * проверяет их и возвращает { cards, balance, arena }.
 *
 * baseUrl — каталог с JSON. По умолчанию './', как у обычного fetch:
 * путь разрешается относительно HTML-страницы, а не этого модуля.
 */
export async function loadGameData(baseUrl = './') {
  const cardsUrl = buildDataUrl(baseUrl, FILES.cards);
  const balanceUrl = buildDataUrl(baseUrl, FILES.balance);
  const arenaUrl = buildDataUrl(baseUrl, FILES.arena);

  const [cards, balance, arena] = await Promise.all([
    fetchJson(cardsUrl, FILES.cards),
    fetchJson(balanceUrl, FILES.balance),
    fetchJson(arenaUrl, FILES.arena),
  ]);

  return validateGameData({ cards, balance, arena });
}
