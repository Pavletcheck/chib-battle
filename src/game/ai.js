/**
 * Бот на конфиге balance.ai.
 *
 * Игрок слева, враг справа. Бот ставит карты только в своей зоне
 * (x > riverX), защищается при угрозе и атакует по одному из мостов.
 * Тип карты определяет точку: заклинание — по цели, здание — у своих башен,
 * войска и герой — на линии.
 */
import { matchesTargets } from './dataAdapter.js';

const ENEMY = 'enemy';

export function updateAI(battle, dt) {
  const ai = battle.world.ai;
  const tutorial = battle.tutorial;
  const weak = tutorial?.weakAI === true;

  // Первый бой: враг молчит первые секунды, чтобы игрок успел прочитать
  // подсказки и поставить карты. Таймер не тикает, поэтому после паузы
  // бот не «выстреливает» накопленным действием мгновенно.
  if (tutorial) {
    const idle = Number(tutorial.enemyIdleSeconds);
    if (Number.isFinite(idle) && battle.elapsed < idle) return;
  }

  battle.aiTimer -= dt;
  if (battle.aiTimer > 0) return;

  if (!weak && maybeUseHeroAbility(battle)) return;

  // Слабый туториальный бот не защищается и не ищет угрозу: он просто
  // изредка ставит карту на своей половине. Обычный бот идёт прежней веткой.
  const threat = weak ? null : findThreat(battle, ai);
  const plays = [];

  for (let index = 0; index < battle.aiHand.length; index += 1) {
    const card = battle.getCard(battle.aiHand[index]);
    if (!card || card.cost > battle.elixir.enemy) continue;

    if (card.type === 'spell') {
      const target = chooseSpellTarget(battle, card, ENEMY, threat);
      // Нет ни одной цели, на которую эффект реально действует:
      // не тратим искры и даём шанс другой карте из руки.
      if (!target) continue;
      plays.push({ index, card, x: target.x, y: target.y });
      continue;
    }

    let x;
    let y;

    if (card.type === 'building') {
      x = ai.defendX;
      y = threat
        ? clampY(threat.y, ai.defendClampYMin, ai.defendClampYMax)
        : 9;
    } else if (threat) {
      x = ai.defendX;
      y = clampY(threat.y, ai.defendClampYMin, ai.defendClampYMax);
    } else {
      x = ai.attackX;
      y = ai.bridgeYs[Math.floor(battle.rng() * ai.bridgeYs.length)];
    }

    plays.push({ index, card, x, y });
  }

  if (!plays.length) {
    battle.aiTimer = weak ? tutorialRetryDelay(tutorial, ai) : ai.retryDelay;
    return;
  }

  const pick = plays[Math.floor(battle.rng() * plays.length)];
  const result = battle.playCard(pick.index, pick.x, pick.y, ENEMY);
  if (!result.ok) {
    battle.aiTimer = weak ? tutorialRetryDelay(tutorial, ai) : ai.retryDelay;
    return;
  }

  if (weak) {
    battle.aiTimer = tutorialInterval(tutorial, ai, battle.rng());
    return;
  }

  battle.aiTimer =
    ai.actionIntervalMin + battle.rng() * (ai.actionIntervalMax - ai.actionIntervalMin);
}

function tutorialNumber(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function tutorialRetryDelay(tutorial, ai) {
  return Math.max(0.1, tutorialNumber(tutorial?.enemyRetryDelay, ai.retryDelay));
}

function tutorialInterval(tutorial, ai, random) {
  const min = Math.max(
    0.1,
    tutorialNumber(tutorial?.enemyIntervalMin, ai.actionIntervalMin * 3),
  );
  const max = Math.max(
    min,
    tutorialNumber(tutorial?.enemyIntervalMax, ai.actionIntervalMax * 3),
  );
  return min + random * (max - min);
}

function findThreat(battle, ai) {
  return (
    battle.units
      .filter(
        (unit) =>
          unit.alive &&
          !unit.isTower &&
          unit.team === 'player' &&
          unit.x > ai.threatLineX,
      )
      .sort((a, b) => b.x - a.x)[0] || null
  );
}

/**
 * Подбирает точку для заклинания. Возвращает null, если в радиусе нет
 * ни одной вражеской сущности, на которую заклинание реально подействует.
 *
 * Правила совпадают с Battle.resolveSpell/updateZones:
 * - при towersImmune башня не получает эффект;
 * - урон по башне наносит только crownDamage;
 * - стан и замедление требуют duration > 0 и соответствующий effect;
 * - matchesTargets отсекает, например, наземное заклинание от воздуха.
 */
export function chooseSpellTarget(battle, card, team, threat = null) {
  const enemyTeam = team === 'player' ? 'enemy' : 'player';
  const affected = [];

  for (const unit of battle.units) {
    if (unit.alive && unit.team === enemyTeam && spellAffects(card, unit)) {
      affected.push(unit);
    }
  }
  for (const tower of battle.towers) {
    if (tower.alive && tower.team === enemyTeam && spellAffects(card, tower)) {
      affected.push(tower);
    }
  }

  if (!affected.length) return null;

  // Привычная цель — самый продвинутый юнит-угроза, если эффект на него действует.
  if (threat && threat.alive && threat.team === enemyTeam && spellAffects(card, threat)) {
    return threat;
  }

  const isControl = card.damage === 0 || card.effect?.kind === 'slow';

  // Урон-заклинание без угрозы по-прежнему может забрать chip-урон с маяка.
  if (!isControl) {
    const tower = lowestValidTower(affected);
    if (tower) return tower;
  }

  // Иначе выбираем валидную цель с самым большим кластером в радиусе.
  return bestClusterTarget(battle, card, affected, team);
}

/** Действует ли заклинание на сущность (та же логика, что в resolveSpell). */
export function spellAffects(card, entity) {
  if (!matchesTargets(card.targets, entity)) return false;

  const hasStun = card.effect?.kind === 'stun' && card.duration > 0;
  const hasSlow = card.effect?.kind === 'slow' && card.duration > 0;

  if (entity.isTower) {
    if (card.towersImmune) return false;
    return card.crownDamage > 0 || hasStun || hasSlow;
  }

  return card.damage > 0 || hasStun || hasSlow;
}

function lowestValidTower(affected) {
  let best = null;
  let bestRatio = Infinity;

  for (const entity of affected) {
    if (!entity.isTower || entity.towerKind !== 'princess') continue;
    const ratio = entity.hp / entity.maxHp;
    if (ratio < bestRatio) {
      bestRatio = ratio;
      best = entity;
    }
  }

  return best;
}

function bestClusterTarget(battle, card, affected, team) {
  const width = battle.world.arena.width;
  const candidates = affected.filter(
    (entity) => !entity.isTower || entity.towerKind === 'princess',
  );
  if (!candidates.length) return null;

  let best = candidates[0];
  let bestCount = -1;
  let bestProgress = -Infinity;

  for (const anchor of candidates) {
    let count = 0;
    for (const entity of candidates) {
      if (
        Math.hypot(anchor.x - entity.x, anchor.y - entity.y) <=
        card.radius + (entity.radius || 0) * 0.5
      ) {
        count += 1;
      }
    }

    const progress = anchor.isTower
      ? -1
      : team === 'player'
        ? width - anchor.x
        : anchor.x;

    if (count > bestCount || (count === bestCount && progress > bestProgress)) {
      best = anchor;
      bestCount = count;
      bestProgress = progress;
    }
  }

  return best;
}

function maybeUseHeroAbility(battle) {
  const state = battle.getHeroAbilityInfo('enemy');
  if (!state.available || !state.ready) return false;

  const enemiesInRange = battle.units.some(
    (unit) =>
      unit.alive &&
      unit.team === 'player' &&
      Math.hypot(unit.x - state.hero.x, unit.y - state.hero.y) <=
        state.ability.radius,
  );

  if (!enemiesInRange || battle.rng() > 0.45) return false;

  battle.activateHeroAbility('enemy');
  battle.aiTimer = battle.world.ai.retryDelay;
  return true;
}

function clampY(value, min, max) {
  return Math.max(min, Math.min(max, value));
}
