/**
 * Бот на конфиге balance.ai.
 *
 * Игрок слева, враг справа. Бот ставит карты только в своей зоне
 * (x > riverX), защищается при угрозе и атакует по одному из мостов.
 * Тип карты определяет точку: заклинание — по цели, здание — у своих башен,
 * войска и герой — на линии.
 */
export function updateAI(battle, dt) {
  const ai = battle.world.ai;

  battle.aiTimer -= dt;
  if (battle.aiTimer > 0) return;

  if (maybeUseHeroAbility(battle)) return;

  const options = battle.aiHand
    .map((id, index) => ({ id, index, card: battle.getCard(id) }))
    .filter(({ card }) => card && card.cost <= battle.elixir.enemy);

  if (!options.length) {
    battle.aiTimer = ai.retryDelay;
    return;
  }

  const threat = battle.units
    .filter(
      (unit) =>
        unit.alive &&
        !unit.isTower &&
        unit.team === 'player' &&
        unit.x > ai.threatLineX,
    )
    .sort((a, b) => b.x - a.x)[0];

  const pick = options[Math.floor(battle.rng() * options.length)];
  const { card } = pick;

  let x;
  let y;

  if (card.type === 'spell') {
    const target = threat || battle.lowestLivingTower('player', 'princess');
    if (!target) {
      battle.aiTimer = ai.retryDelay;
      return;
    }
    x = target.x;
    y = target.y;
  } else if (card.type === 'building') {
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

  const result = battle.playCard(pick.index, x, y, 'enemy');
  if (!result.ok) {
    battle.aiTimer = ai.retryDelay;
    return;
  }

  battle.aiTimer =
    ai.actionIntervalMin + battle.rng() * (ai.actionIntervalMax - ai.actionIntervalMin);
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
