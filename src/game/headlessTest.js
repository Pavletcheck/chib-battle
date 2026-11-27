/**
 * Headless-проверки интеграции данных 0.3.0 с боем.
 *
 * Запуск:
 *   node src/game/headlessTest.js
 *
 * Скрипт не использует DOM, Canvas и fetch: читает JSON из src/data,
 * валидирует, собирает runtime-модель и прогоняет бой в Node.
 */
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { validateGameData } from '../data/loadData.js';
import { createRuntimeData } from './dataAdapter.js';
import { Battle } from './battle.js';

const DATA_DIR = fileURLToPath(new URL('../data/', import.meta.url));
const readJson = (name) =>
  JSON.parse(fs.readFileSync(`${DATA_DIR}${name}.json`, 'utf8'));

const raw = {
  cards: readJson('cards'),
  balance: readJson('balance'),
  arena: readJson('arena'),
};

validateGameData(raw);
const world = createRuntimeData(raw);

let passed = 0;
const failures = [];

function check(name, condition, details = '') {
  if (condition) {
    passed += 1;
    console.log(`  OK  ${name}`);
  } else {
    failures.push(`${name}${details ? ` — ${details}` : ''}`);
    console.log(`FAIL  ${name}${details ? ` — ${details}` : ''}`);
  }
}

function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function makeBattle({ seed = 7, deck = null, noAI = true } = {}) {
  const battle = new Battle({
    world,
    deck: deck || world.deck,
    rng: seeded(seed),
  });
  if (noAI) battle.aiTimer = 1e9;
  return battle;
}

function step(battle, seconds) {
  const frames = Math.max(1, Math.round(seconds * 60));
  for (let i = 0; i < frames; i += 1) {
    if (!battle.ended) battle.update(1 / 60);
  }
}

function enterOvertime(battle) {
  battle.elapsed = world.match.regularDuration - 1 / 120;
  battle.update(1 / 60);
}

function endOvertime(battle) {
  battle.elapsed =
    battle.overtimeStartElapsed + world.match.overtimeDuration - 1 / 120;
  battle.update(1 / 60);
}

console.log('\n[1] Данные и адаптер');
check('12 карт после validateGameData', world.cards.length === 12, `получено ${world.cards.length}`);
check(
  'все 4 типа карт присутствуют',
  ['troop', 'spell', 'building', 'hero'].every((type) =>
    world.cards.some((card) => card.type === type),
  ),
);
check(
  'колода 8 уникальных карт',
  world.deck.length === 8 && new Set(world.deck).size === 8,
);
check(
  'в runtime есть visualId и visual.height',
  world.cards.every((card) => card.visualId && card.visual && card.height > 0),
);

console.log('\n[2] Каждая из 12 карт разыграна');
for (const card of world.cards) {
  try {
    const deck = [card.id, ...world.deck.filter((id) => id !== card.id)].slice(0, 8);
    const battle = makeBattle({ deck });
    battle.elixir.player = world.elixir.max;
    const isSpell = card.type === 'spell';
    const x = isSpell ? 22.7 : 6.6;
    const y = isSpell ? 3.5 : 6.4;
    const result = battle.playCard(0, x, y, 'player');

    let live = false;
    if (isSpell) {
      live = battle.pendingSpells.length > 0;
      step(battle, 0.9);
    } else {
      live = battle.units.some((unit) => unit.cardId === card.id);
      step(battle, 1.1);
    }

    if (card.type === 'hero') {
      battle.elixir.player = world.elixir.max;
      const ability = battle.activateHeroAbility('player');
      live = live && ability.ok;
    }

    check(`${card.id} (${card.type})`, result.ok && live, result.reason || '');
  } catch (error) {
    check(`${card.id} (${card.type})`, false, error.message);
  }
}

console.log('\n[3] Таргетинг земли, воздуха и зданий');
{
  const battle = makeBattle();
  battle.elixir.player = world.elixir.max;
  battle.elixir.enemy = world.elixir.max;
  battle.playCardById('glasswing', 17.5, 9, 'enemy');
  battle.playCardById('knight', 14, 9, 'player');
  battle.playCardById('archer', 14, 10, 'player');

  const air = battle.units.find((unit) => unit.cardId === 'glasswing');
  const knight = battle.units.find((unit) => unit.cardId === 'knight');
  const archer = battle.units.find((unit) => unit.cardId === 'archer');

  check('наземный knight не выбирает воздух', battle.findTarget(knight) !== air);
  check('archer (ground+air) выбирает воздух', battle.findTarget(archer) === air);
  check(
    'движение воздуха не привязано к мостам',
    air.movement === 'air' && battle.getWaypoint(air, knight).x === knight.x,
  );
}

{
  const battle = makeBattle();
  battle.elixir.player = world.elixir.max;
  battle.elixir.enemy = world.elixir.max;
  battle.playCardById('knight', 18, 9, 'enemy');
  battle.playCardById('giant', 14, 9, 'player');
  const giant = battle.units.find((unit) => unit.cardId === 'giant');
  const knight = battle.units.find((unit) => unit.cardId === 'knight');
  const target = battle.findTarget(giant);
  check('giant (buildings) не выбирает войско', target !== knight, `цель: ${target?.towerKind || target?.cardId}`);
  check('giant (buildings) выбирает башню', Boolean(target?.isTower));
}

{
  const battle = makeBattle();
  battle.elixir.player = world.elixir.max;
  battle.elixir.enemy = world.elixir.max;
  battle.playCardById('knight', 15, 9, 'player');
  battle.playCardById('knight', 17.5, 9, 'enemy');
  const player = battle.units.find((unit) => unit.team === 'player');
  const enemy = battle.units.find((unit) => unit.team === 'enemy');

  player.x = 15.9;
  player.y = 9;
  enemy.x = 16.1;
  enemy.y = 9;
  check('ближний бой не достаёт через разлом', !battle.canAttackNow(player, enemy));

  player.y = 3.5;
  enemy.y = 3.5;
  check('ближний бой на мосту разрешён', battle.canAttackNow(player, enemy));
}

console.log('\n[4] Заклинания: урон, crownDamage, контроль, towersImmune');
{
  const battle = makeBattle();
  const tower = battle.towers.find(
    (item) => item.team === 'enemy' && item.towerKind === 'princess' && item.y < 9,
  );
  const before = tower.hp;
  battle.playCardById('thunderstrike', tower.x, tower.y, 'player');
  step(battle, 0.9);
  check('thunderstrike наносит crownDamage 186', before - tower.hp === 186, `урон ${before - tower.hp}`);
}
{
  const battle = makeBattle();
  const tower = battle.towers.find(
    (item) => item.team === 'enemy' && item.towerKind === 'princess' && item.y < 9,
  );
  const before = tower.hp;
  battle.playCardById('saltVeil', tower.x, tower.y, 'player');
  step(battle, 1.2);
  check('saltVeil не действует на башни (towersImmune)', tower.hp === before);
}
{
  const battle = makeBattle();
  battle.playCardById('knight', 20, 6, 'enemy');
  const enemy = battle.units.find((unit) => unit.cardId === 'knight');
  battle.playCardById('saltVeil', enemy.x, enemy.y, 'player');
  step(battle, 0.9);
  check('saltVeil замедляет движение', enemy.slowTimer > 0);
  check('slowFactor 0.45 даёт множитель 0.55', Math.abs(enemy.slowMultiplier - 0.55) < 0.001);
}
{
  const battle = makeBattle();
  battle.playCardById('knight', 20, 6, 'enemy');
  const enemy = battle.units.find((unit) => unit.cardId === 'knight');
  battle.playCardById('thunderstrike', enemy.x, enemy.y, 'player');
  step(battle, 0.9);
  check('thunderstrike станит юнита', enemy.stunTimer > 0);
}
{
  const battle = makeBattle();
  battle.playCardById('goblins', 22, 8, 'enemy');
  const enemies = battle.units.filter((unit) => unit.cardId === 'goblins');
  battle.playCardById('saltSquall', 22, 8, 'player');
  step(battle, 0.9);
  check('saltSquall наносит 210 урона каждому в радиусе', enemies.every((unit) => !unit.alive || unit.hp <= 0));
}

console.log('\n[5] Здания: lifetime и генерация эликсира');
{
  const battle = makeBattle();
  battle.elixir.player = world.elixir.max;
  battle.playCardById('saltWell', 6.5, 6.5, 'player');
  const well = battle.units.find((unit) => unit.cardId === 'saltWell');
  step(battle, 6.7);
  check('saltWell генерирует 1 искру', well.generateTicks >= 1, `тиков ${well.generateTicks}`);
  step(battle, 15.2);
  check('saltWell исчезает по lifetime 20 с', !well.alive);
}
{
  const battle = makeBattle();
  battle.playCardById('lightningRod', 6.5, 6.5, 'player');
  const rod = battle.units.find((unit) => unit.cardId === 'lightningRod');
  step(battle, 29.2);
  check('lightningRod исчезает по lifetime 28 с', !rod.alive);
}

console.log('\n[6] Герой и активная способность');
{
  const battle = makeBattle();
  battle.elixir.player = world.elixir.max;
  const heroResult = battle.playCardById('lighthouseKeeper', 14.5, 9, 'player');
  const enemyResult = battle.playCardById('knight', 17.5, 9, 'enemy');
  const hero = battle.units.find((unit) => unit.isHero && unit.team === 'player');
  const enemy = battle.units.find((unit) => unit.team === 'enemy');
  check('герой и цель развёрнуты', heroResult.ok && enemyResult.ok && Boolean(hero) && Boolean(enemy));
  step(battle, 1.1);
  battle.elixir.player = world.elixir.max;
  const before = battle.elixir.player;
  const result = battle.activateHeroAbility('player');
  check('способность героя активируется', result.ok, result.reason || '');
  check('способность тратит 1 искру', before - battle.elixir.player === 1);
  check('способность выключает врага на 2 с', enemy.stunTimer > 1.9, `stun ${enemy.stunTimer.toFixed(2)}`);
  check('кулдаун способности выставлен', hero.abilityCooldown >= 11.9, `КД ${hero.abilityCooldown.toFixed(2)}`);
}

console.log('\n[7] Динамическая зона деплоя');
{
  const battle = makeBattle();
  const knight = world.cardsById.knight;
  check('до сноса маяка x=20 закрыт', !battle.canPlayCard('player', knight, 20, 4).ok);
  const princess = battle.towers.find(
    (tower) => tower.team === 'enemy' && tower.towerKind === 'princess' && tower.y < 9,
  );
  battle.damage(princess, 99999);
  check('после сноса верхнего маяка верхняя линия открыта', battle.canPlayCard('player', knight, 20, 4).ok);
  check('нижняя линия остаётся закрытой', !battle.canPlayCard('player', knight, 20, 14).ok);
}
{
  const battle = makeBattle();
  battle.elixir.player = world.elixir.max;
  battle.playCardById('goblins', 15, 17, 'player');
  const goblins = battle.units.filter((unit) => unit.cardId === 'goblins');
  check(
    'разлёт группы не выходит за зону',
    goblins.length === 3 &&
      goblins.every((unit) => unit.x >= 1 && unit.x <= 15 && unit.y >= 1 && unit.y <= 17),
  );
}

console.log('\n[8] Цикл колоды 8/4');
{
  const battle = makeBattle();
  battle.elixir.player = world.elixir.max;
  const firstHand = [...battle.hand].sort().join('|');
  const queue = [...battle.queue].sort().join('|');
  // Меняем руку, не разыгрывая: проверяем саму очередь через playCardById + cycleHand.
  for (let i = 0; i < 4; i += 1) {
    battle.elixir.player = world.elixir.max;
    const cardId = battle.hand[i];
    const card = battle.getCard(cardId);
    const x = card.type === 'spell' ? 22.7 : 6.6;
    const y = card.type === 'spell' ? 3.5 : 6.4;
    const result = battle.playCard(i, x, y, 'player');
    check(`цикл: сыграна ${cardId}`, result.ok, result.reason || '');
  }
  check('после 4 розыгрышей рука — бывшая очередь', [...battle.hand].sort().join('|') === queue);
  check('после 4 розыгрышей очередь — бывшая рука', [...battle.queue].sort().join('|') === firstHand);
  check('в руке нет дублей', new Set(battle.hand).size === 4);
}

console.log('\n[9] Победа, поражение, овертайм, тайбрейк, рестарт');
{
  const battle = makeBattle();
  const enemyKing = battle.towers.find((tower) => tower.team === 'enemy' && tower.towerKind === 'king');
  battle.damage(enemyKing, 99999);
  battle.update(1 / 60);
  check('победа по Сердцу', battle.ended && battle.result.win && battle.result.reason === 'king');
}
{
  const battle = makeBattle();
  const playerKing = battle.towers.find((tower) => tower.team === 'player' && tower.towerKind === 'king');
  battle.damage(playerKing, 99999);
  battle.update(1 / 60);
  check('поражение по Сердцу', battle.ended && !battle.result.win && !battle.result.draw);
}
{
  const battle = makeBattle();
  enterOvertime(battle);
  check('равенство корон включает овертайм', battle.phase === 'overtime');
  const princess = battle.towers.find(
    (tower) => tower.team === 'enemy' && tower.towerKind === 'princess',
  );
  battle.damage(princess, 99999);
  battle.update(1 / 60);
  check('первая башня в овертайме завершает бой', battle.ended && battle.result.reason === 'overtime');
}
{
  const battle = makeBattle();
  enterOvertime(battle);
  const enemyPrincess = battle.towers.find(
    (tower) => tower.team === 'enemy' && tower.towerKind === 'princess',
  );
  enemyPrincess.hp = enemyPrincess.maxHp * 0.5;
  endOvertime(battle);
  check('тайбрейк по HP%', battle.ended && battle.result.reason === 'tiebreak');
  check('тайбрейк присуждает победу', battle.result.tiebreak && battle.result.win);
}
{
  const battle = makeBattle();
  enterOvertime(battle);
  endOvertime(battle);
  check('равные HP дают ничью', battle.ended && battle.result.draw);
}
{
  const battle = makeBattle();
  const enemyKing = battle.towers.find((tower) => tower.team === 'enemy' && tower.towerKind === 'king');
  battle.damage(enemyKing, 99999);
  battle.update(1 / 60);
  battle.reset();
  check('рестарт сбрасывает бой', !battle.ended && battle.result === null);
  check('рестарт: 6 башен и 0 корон', battle.towers.length === 6 && battle.crowns.player === 0 && battle.crowns.enemy === 0);
  check(
    'рестарт: время, эликсир и рука исходные',
    battle.time === world.match.regularDuration &&
      battle.elixir.player === world.elixir.start &&
      battle.hand.length === 4 &&
      battle.queue.length === 4,
  );
}

console.log('\n[10] Полные бои headless');
{
  const battle = makeBattle({ seed: 11 });
  let frames = 0;
  const maxFrames = Math.ceil((world.match.regularDuration + world.match.overtimeDuration + 5) * 60);
  while (!battle.ended && frames < maxFrames) {
    battle.update(1 / 60);
    frames += 1;
  }
  check('бой без действий игрока завершается', battle.ended, `кадров ${frames}`);
  check('длительность боя ≤ 5:05', battle.elapsed <= world.match.regularDuration + world.match.overtimeDuration + 5);
}
{
  const battle = makeBattle({ seed: 23, noAI: false });
  let frames = 0;
  let plays = 0;
  const maxFrames = Math.ceil((world.match.regularDuration + world.match.overtimeDuration + 5) * 60);

  while (!battle.ended && frames < maxFrames) {
    if (frames % 30 === 0) {
      for (let i = 0; i < battle.hand.length; i += 1) {
        const card = battle.getCard(battle.hand[i]);
        if (!card || card.cost > battle.elixir.player) continue;
        const x = card.type === 'spell' ? 22.7 : 6.5;
        const y = card.type === 'spell' ? 3.5 : 6.4;
        if (battle.playCard(i, x, y, 'player').ok) {
          plays += 1;
          break;
        }
      }
    }
    battle.update(1 / 60);
    frames += 1;
  }

  check('бой с активной игрой завершается', battle.ended, `кадров ${frames}, розыгрышей ${plays}`);
  check('в активном бою были розыгрыши', plays > 0);
}

console.log(`\nИТОГ: ${passed} OK, ${failures.length} FAIL`);
if (failures.length > 0) {
  for (const failure of failures) console.log(`  - ${failure}`);
  process.exitCode = 1;
}
