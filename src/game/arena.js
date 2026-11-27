/**
 * Геометрия арены и правила зон. Никаких захардкоженных размеров:
 * все значения приходят из src/data/arena.json через world.arena.
 */

export function isOwnHalf(arena, team, x) {
  return team === 'player' ? x < arena.riverX : x > arena.riverX;
}

/** Ближайший мост по y: наземный юнит не ищет обход, а идёт к своей полосе. */
export function nearestBridge(arena, y) {
  let best = arena.bridges[0];
  let bestDistance = Math.abs(y - best.y);

  for (const bridge of arena.bridges) {
    const distance = Math.abs(y - bridge.y);
    if (distance < bestDistance) {
      best = bridge;
      bestDistance = distance;
    }
  }

  return best;
}

/** Зеркальная зона деплоя для врага на основе deployZone игрока. */
export function deployZoneFor(arena, team) {
  if (team === 'player') return { ...arena.deployZone, team };

  return {
    team,
    xMin: arena.width - arena.deployZone.xMax,
    xMax: arena.width - arena.deployZone.xMin,
    yMin: arena.deployZone.yMin,
    yMax: arena.deployZone.yMax,
  };
}

export function zoneContains(zone, x, y) {
  return x >= zone.xMin && x <= zone.xMax && y >= zone.yMin && y <= zone.yMax;
}

export function isPointInsideArena(arena, x, y) {
  return x >= 0 && x <= arena.width && y >= 0 && y <= arena.height;
}

/** Ближайшая точка прямоугольника — для клампа разлёта группы. */
export function clampToZone(zone, x, y) {
  return {
    x: Math.max(zone.xMin, Math.min(zone.xMax, x)),
    y: Math.max(zone.yMin, Math.min(zone.yMax, y)),
  };
}
