let nextId = 1;

export function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function distToEdge(a, b) {
  return Math.max(0, dist(a, b) - (b.radius || 0));
}

function controlState() {
  return {
    stunTimer: 0,
    slowTimer: 0,
    slowMultiplier: 1,
    targetId: null,
    attackTimer: 0,
  };
}

/**
 * Войско или герой из адаптированной карты.
 * visual.height уже умножен на visual.scale в адаптере.
 */
export function makeUnit(card, team, x, y) {
  const isHero = card.type === 'hero';

  return {
    id: nextId++,
    kind: isHero ? 'hero' : 'unit',
    entityType: isHero ? 'hero' : 'troop',
    isTower: false,
    isBuilding: false,
    isHero,
    team,
    cardId: card.id,
    name: card.name,
    visualId: card.visualId,
    visual: card.visual,
    x,
    y,
    radius: card.radius,
    height: card.height,
    shadowRadius: card.shadowRadius,
    color: card.color,
    hp: card.hp,
    maxHp: card.hp,
    damage: card.damage,
    hitSpeed: card.hitSpeed,
    range: card.range,
    speed: card.speed,
    targets: card.targets,
    movement: card.movement,
    projectile: card.projectile,
    projectileSpeed: card.projectileSpeed,
    deployTimer: card.deployTime || 0,
    alive: true,
    abilityCooldown: 0,
    // Визуальные метки для анимации; боевые тайминги не используют их.
    animAttackAt: Number.NEGATIVE_INFINITY,
    animHitAt: Number.NEGATIVE_INFINITY,
    ...controlState(),
  };
}

/** Статичное здание: атакует, спавнит или генерирует эликсир. */
export function makeBuilding(card, team, x, y) {
  const generate = card.generate
    ? {
        resource: card.generate.resource,
        amount: card.generate.amount,
        interval: card.generate.interval,
        maxTicks: card.generate.maxTicks,
      }
    : null;

  return {
    id: nextId++,
    kind: 'building',
    entityType: 'building',
    isTower: false,
    isBuilding: true,
    isHero: false,
    team,
    cardId: card.id,
    name: card.name,
    visualId: card.visualId,
    visual: card.visual,
    x,
    y,
    radius: card.radius,
    height: card.height,
    shadowRadius: card.shadowRadius,
    color: card.color,
    hp: card.hp,
    maxHp: card.hp,
    damage: card.damage,
    hitSpeed: card.hitSpeed,
    range: card.range,
    speed: 0,
    targets: card.targets,
    movement: 'static',
    projectile: null,
    projectileSpeed: 8,
    deployTimer: card.deployTime || 0,
    lifetime: card.lifetime,
    lifetimeTimer: card.lifetime,
    generate,
    generateTimer: generate ? generate.interval : 0,
    generateTicks: 0,
    spawn: card.spawn ? { ...card.spawn } : null,
    spawnTimer: card.spawn ? card.spawn.interval : 0,
    alive: true,
    abilityCooldown: 0,
    animAttackAt: Number.NEGATIVE_INFINITY,
    animHitAt: Number.NEGATIVE_INFINITY,
    ...controlState(),
  };
}

export function makeTower(def) {
  return {
    id: nextId++,
    kind: 'tower',
    entityType: 'tower',
    isTower: true,
    isBuilding: false,
    isHero: false,
    team: def.team,
    towerKind: def.kind,
    cardId: null,
    name: def.kind === 'king' ? 'Сердце' : 'Маяк',
    visualId: def.visualId || `tower.${def.kind}`,
    x: def.x,
    y: def.y,
    radius: def.radius,
    height: def.kind === 'king' ? 2.6 : 2.0,
    shadowRadius: def.radius * 1.05,
    hp: def.hp,
    maxHp: def.hp,
    damage: def.damage,
    hitSpeed: def.hitSpeed,
    range: def.range,
    speed: 0,
    targets: 'ground+air',
    movement: 'static',
    projectile: def.kind === 'king' ? 'lightning' : 'glassShard',
    projectileSpeed: def.kind === 'king' ? 12 : 9,
    alive: true,
    active: def.kind !== 'king',
    color: def.color || (def.team === 'player' ? '#4a90ff' : '#ff5a5a'),
    animAttackAt: Number.NEGATIVE_INFINITY,
    animHitAt: Number.NEGATIVE_INFINITY,
    ...controlState(),
  };
}

export function makeProjectile(source, target, { damage, team, color, speed }) {
  return {
    id: nextId++,
    kind: 'projectile',
    x: source.x,
    y: source.y,
    target,
    damage,
    team,
    color,
    speed: speed || 8,
    alive: true,
  };
}
