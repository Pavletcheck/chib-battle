import {
  makeUnit,
  makeBuilding,
  makeTower,
  makeProjectile,
  dist,
  distToEdge,
} from './entities.js';
import { nearestBridge, zoneContains, isPointInsideArena } from './arena.js';
import { matchesTargets } from './dataAdapter.js';
import { updateAI } from './ai.js';
import { getWorld } from './runtime.js';

const PLAYER = 'player';
const ENEMY = 'enemy';

/** Карты заклинаний, у которых есть PNG-атлас эффекта в assets/sprites/fx/. */
const FX_CARDS = Object.freeze({
  saltSquall: 'saltSquall',
  thunderstrike: 'thunderstrike',
  saltVeil: 'saltVeil',
});

function otherTeam(team) {
  return team === PLAYER ? ENEMY : PLAYER;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export class Battle {
  constructor({ onEnd, deck, world, rng, shuffle, tutorial } = {}) {
    this.world = world || getWorld();
    this.onEnd = onEnd;
    this.rng = typeof rng === 'function' ? rng : Math.random;
    // Детерминированный rng используется симуляциями/тестами: по умолчанию
    // сохраняем порядок колоды, чтобы сценарии оставались воспроизводимыми.
    // Реальный бой (Math.random) всегда перемешивает колоду.
    this.shuffleOnStart = shuffle ?? typeof rng !== 'function';
    // Туториал — единственный режим, который меняет правила боя. Обычный
    // бой создаёт Battle без этой опции и работает ровно как раньше.
    this.tutorial = tutorial && typeof tutorial === 'object' ? tutorial : null;
    // В учебном бою колода берётся из конфига и не зависит от колоды профиля:
    // сценарий должен оставаться одинаковым при любом сохранении.
    const deckIds = this.tutorial?.deck ?? deck ?? this.world.deck;
    this.deck = this.normalizeDeck(deckIds);
    this.aiDeck = this.normalizeDeck(deckIds);
    this.reset();
  }

  /**
   * Колода 8, без дублей; герой допускается максимум один раз.
   * Пустые или неполные колоды добиваются картами из balance/deck.
   *
   * Туториал — исключение: учебная колода короткая и содержит два «Слэма»,
   * поэтому в этом режиме дубли и размер сохраняются как заданы. Обычные
   * бои проходят через прежнюю ветку без изменений.
   */
  normalizeDeck(input) {
    if (this.tutorial) {
      const ids = [];
      for (const id of input || []) {
        if (!this.world.cardsById[id]) continue;
        ids.push(id);
        if (ids.length >= this.world.match.deckSize) break;
      }
      return ids;
    }

    const ids = [];
    const seen = new Set();
    const heroSeen = new Set();
    const all = this.world.cardsById;

    for (const id of input || []) {
      const card = all[id];
      if (!card || seen.has(id)) continue;
      if (card.type === 'hero') {
        if (heroSeen.has(card.id)) continue;
        heroSeen.add(card.id);
      }
      seen.add(id);
      ids.push(id);
      if (ids.length >= this.world.match.deckSize) break;
    }

    for (const id of this.world.deck) {
      if (ids.length >= this.world.match.deckSize) break;
      if (seen.has(id)) continue;
      const card = all[id];
      if (card?.type === 'hero' && heroSeen.has(card.id)) continue;
      if (card?.type === 'hero') heroSeen.add(card.id);
      seen.add(id);
      ids.push(id);
    }

    for (const card of this.world.cards) {
      if (ids.length >= this.world.match.deckSize) break;
      if (seen.has(card.id)) continue;
      if (card.type === 'hero' && heroSeen.size > 0) continue;
      if (card.type === 'hero') heroSeen.add(card.id);
      seen.add(card.id);
      ids.push(card.id);
    }

    return ids.slice(0, this.world.match.deckSize);
  }

  /** Fisher–Yates: каждая колода перемешивается на старте боя. */
  shuffleDeck(list) {
    for (let i = list.length - 1; i > 0; i -= 1) {
      const j = Math.floor(this.rng() * (i + 1));
      const tmp = list[i];
      list[i] = list[j];
      list[j] = tmp;
    }
    return list;
  }

  reset() {
    const world = this.world;
    const arena = world.arena;

    this.towers = arena.towers.map(makeTower);
    this.applyTutorialTowerHp();
    this.units = [];
    this.projectiles = [];
    this.pendingSpells = [];
    this.zones = [];
    this.effects = [];
    // Чисто визуальные FX заклинаний: не участвуют в уроне, радиусах и таймингах.
    this.fx = [];

    this.time = world.match.regularDuration;
    this.elapsed = 0;
    this.phase = 'regular';
    this.overtimeStartElapsed = 0;
    this.towerFellInOvertime = false;
    this.firstTowerDown = null;
    this.ended = false;
    this.result = null;
    this.crowns = { player: 0, enemy: 0 };

    this.elixir = {
      player: this.tutorialStartElixir('startElixir', world.elixir.start),
      enemy: this.tutorialStartElixir('enemyStartElixir', world.elixir.start),
    };

    if (this.shuffleOnStart) {
      this.shuffleDeck(this.deck);
      this.shuffleDeck(this.aiDeck);
    }
    this.hand = this.deck.slice(0, world.match.handSize);
    this.queue = this.deck.slice(world.match.handSize);
    this.aiHand = this.aiDeck.slice(0, world.match.handSize);
    this.aiQueue = this.aiDeck.slice(world.match.handSize);
    this.applyTutorialHand();
    this.aiTimer = world.ai.initialTimer;

    this.lastPlayed = null;
  }

  tutorialStartElixir(key, fallback) {
    const value = Number(this.tutorial?.[key]);
    return Number.isFinite(value) ? Math.max(0, value) : fallback;
  }

  /** Понижает HP только вражеских башен и только в режиме туториала. */
  applyTutorialTowerHp() {
    const scale = this.tutorial?.towerHpScale;
    if (!scale || typeof scale !== 'object') return;

    for (const tower of this.towers) {
      if (tower.team !== ENEMY) continue;
      const factor = Number(scale[tower.towerKind]);
      if (!Number.isFinite(factor) || factor <= 0 || factor >= 1) continue;
      tower.maxHp = Math.max(1, Math.round(tower.maxHp * factor));
      tower.hp = tower.maxHp;
    }
  }

  /** Фиксированная рука туториала: две одинаковые карты в начале. */
  applyTutorialHand() {
    if (!this.tutorial) return;

    const hand = this.tutorialCardList(this.tutorial.hand);
    if (hand.length > 0) this.hand = hand.slice(0, this.world.match.handSize);

    const queue = this.tutorialCardList(this.tutorial.queue);
    if (queue.length > 0) this.queue = queue;

    const aiHand = this.tutorialCardList(this.tutorial.hand);
    if (aiHand.length > 0) this.aiHand = aiHand.slice(0, this.world.match.handSize);

    const aiQueue = this.tutorialCardList(this.tutorial.queue);
    if (aiQueue.length > 0) this.aiQueue = aiQueue;
  }

  tutorialCardList(input) {
    const ids = [];
    for (const id of input || []) {
      if (this.world.cardsById[id]) ids.push(id);
    }
    return ids;
  }

  get elixirMax() {
    return this.world.elixir.max;
  }

  get nextCardId() {
    return this.queue[0] || null;
  }

  get entityCount() {
    return this.towers.length + this.units.length;
  }

  getCard(id) {
    return this.world.cardsById[id] || null;
  }

  getHand(team = PLAYER) {
    return team === PLAYER ? this.hand : this.aiHand;
  }

  getQueue(team = PLAYER) {
    return team === PLAYER ? this.queue : this.aiQueue;
  }

  update(dt) {
    if (this.ended) return;

    this.elapsed += dt;
    const world = this.world;

    if (this.phase === 'regular') {
      this.time = Math.max(0, world.match.regularDuration - this.elapsed);
      if (this.time <= 0) {
        if (this.crowns.player === this.crowns.enemy) {
          this.phase = 'overtime';
          this.overtimeStartElapsed = this.elapsed;
          this.time = world.match.overtimeDuration;
          this.towerFellInOvertime = false;
        } else {
          this.finish('time');
          return;
        }
      }
    } else {
      this.time = Math.max(
        0,
        world.match.overtimeDuration - (this.elapsed - this.overtimeStartElapsed),
      );
      if (this.time <= 0) {
        this.finish('tiebreak');
        return;
      }
    }

    const gain = world.elixir.perSecond * this.elixirMultiplier() * dt;
    const enemyMax = Number(this.tutorial?.enemyElixirMax);
    const enemyCap = Number.isFinite(enemyMax)
      ? Math.max(0, Math.min(world.elixir.max, enemyMax))
      : world.elixir.max;
    this.elixir.player = Math.min(world.elixir.max, this.elixir.player + gain);
    this.elixir.enemy = Math.min(enemyCap, this.elixir.enemy + gain);

    updateAI(this, dt);
    this.updateUnits(dt);
    this.updateTowers(dt);
    this.updatePendingSpells(dt);
    this.updateZones(dt);
    this.updateFx(dt);
    this.updateProjectiles(dt);
    this.cleanup(dt);
    this.checkCrowns();
  }

  elixirMultiplier() {
    const elixir = this.world.elixir;
    if (this.elapsed < elixir.doubleAt) return 1;
    if (this.elapsed < elixir.tripleAt) return 2;
    return 3;
  }

  updateUnits(dt) {
    for (const unit of this.units) {
      if (!unit.alive) continue;

      if (unit.abilityCooldown > 0) {
        unit.abilityCooldown = Math.max(0, unit.abilityCooldown - dt);
      }
      if (unit.stunTimer > 0) unit.stunTimer = Math.max(0, unit.stunTimer - dt);
      if (unit.slowTimer > 0) unit.slowTimer = Math.max(0, unit.slowTimer - dt);
      if (unit.slowTimer <= 0) unit.slowMultiplier = 1;

      if (unit.deployTimer > 0) {
        unit.deployTimer -= dt;
        continue;
      }

      if (unit.stunTimer > 0) continue;

      if (unit.isBuilding) this.updateBuilding(unit, dt);
      else this.updateTroop(unit, dt);
    }
  }

  updateTroop(unit, dt) {
    const target = this.findTarget(unit);
    unit.targetId = target ? target.id : null;
    if (!target) return;

    const slow = unit.slowTimer > 0 ? unit.slowMultiplier : 1;

    if (this.canAttackNow(unit, target)) {
      unit.attackTimer -= dt * slow;
      if (unit.attackTimer <= 0) {
        unit.attackTimer = unit.hitSpeed;
        this.attack(unit, target);
      }
      return;
    }

    const waypoint = this.getWaypoint(unit, target);
    this.moveTowards(unit, waypoint.x, waypoint.y, unit.speed * slow * dt);
  }

  /**
   * Ближний бой не достаёт через разлом: наземный юнит с range ≤ 1.5
   * обязан сначала дойти до моста. Стрелки, герой и воздух бьют как обычно.
   */
  canAttackNow(source, target) {
    if (dist(source, target) > source.range + target.radius) return false;
    if (source.isTower || source.isBuilding) return true;
    if (source.movement === 'air' || target.movement === 'air') return true;
    if (source.range > 1.5) return true;

    const arena = this.world.arena;
    const bridge = nearestBridge(arena, (source.y + target.y) / 2);
    const onBridge =
      Math.abs(source.y - bridge.y) <= bridge.height / 2 &&
      Math.abs(target.y - bridge.y) <= bridge.height / 2;
    if (onBridge) return true;

    return (source.x < arena.riverX) === (target.x < arena.riverX);
  }

  updateBuilding(building, dt) {
    if (building.lifetimeTimer !== null) {
      building.lifetimeTimer -= dt;
      if (building.lifetimeTimer <= 0) {
        building.alive = false;
        this.addEffect({
          kind: 'expire',
          x: building.x,
          y: building.y,
          radius: building.radius,
          color: building.color,
          t: 0.5,
        });
        return;
      }
    }

    if (building.generate) {
      building.generateTimer -= dt;
      let guard = 0;
      while (
        building.generateTimer <= 0 &&
        building.generateTicks < building.generate.maxTicks &&
        guard < 8
      ) {
        building.generateTimer += building.generate.interval;
        building.generateTicks += 1;
        this.elixir[building.team] = Math.min(
          this.elixirMax,
          this.elixir[building.team] + building.generate.amount,
        );
        this.addEffect({
          kind: 'elixir',
          x: building.x,
          y: building.y,
          color: '#ffd34d',
          t: 0.7,
        });
        guard += 1;
      }
    }

    if (building.spawn) {
      building.spawnTimer -= dt;
      if (building.spawnTimer <= 0) {
        building.spawnTimer += building.spawn.interval;
        this.spawnFromBuilding(building);
      }
    }

    if (building.damage <= 0 || building.range <= 0) return;

    const target = this.findTarget(building);
    building.targetId = target ? target.id : null;
    if (!target) return;

    const reach = building.range + target.radius;
    if (dist(building, target) > reach) {
      building.targetId = null;
      return;
    }

    const slow = building.slowTimer > 0 ? building.slowMultiplier : 1;
    building.attackTimer -= dt * slow;
    if (building.attackTimer <= 0) {
      building.attackTimer = building.hitSpeed;
      this.attack(building, target);
    }
  }

  spawnFromBuilding(building) {
    const card = this.getCard(building.spawn.unitId);
    if (!card || (card.type !== 'troop' && card.type !== 'hero')) return;

    const count = Math.max(1, building.spawn.count || 1);
    for (let i = 0; i < count; i += 1) {
      const offset = (i - (count - 1) / 2) * 0.55;
      this.units.push(
        makeUnit(
          card,
          building.team,
          clamp(building.x + offset, 0.5, this.world.arena.width - 0.5),
          clamp(building.y + 0.8, 0.5, this.world.arena.height - 0.5),
        ),
      );
    }
  }

  updateTowers(dt) {
    for (const tower of this.towers) {
      if (!tower.alive) continue;

      if (tower.stunTimer > 0) tower.stunTimer = Math.max(0, tower.stunTimer - dt);
      if (tower.slowTimer > 0) tower.slowTimer = Math.max(0, tower.slowTimer - dt);
      if (tower.slowTimer <= 0) tower.slowMultiplier = 1;

      if (!tower.active || tower.stunTimer > 0) continue;

      tower.attackTimer -= dt * (tower.slowTimer > 0 ? tower.slowMultiplier : 1);
      if (tower.attackTimer > 0) continue;

      const target = this.findTarget(tower);
      if (!target) continue;

      // Башня не двигается: стрелять можно только в пределах дальности.
      if (dist(tower, target) > tower.range + target.radius) {
        tower.targetId = null;
        continue;
      }

      tower.attackTimer = tower.hitSpeed;
      this.attack(tower, target);
    }
  }

  /**
   * Выбор цели: ближайшая допустимая по краю хитбокса сущность.
   * Цель удерживается, пока жива и не вышла за «поводок».
   */
  findTarget(source) {
    if (source.targetId != null) {
      const current = this.findById(source.targetId);
      if (
        current &&
        current.alive &&
        current.team !== source.team &&
        matchesTargets(source.targets, current) &&
        distToEdge(source, current) <= source.range + source.radius + 2
      ) {
        return current;
      }
    }

    let best = null;
    let bestDistance = Infinity;

    for (const tower of this.towers) {
      if (!tower.alive || tower.team === source.team) continue;
      if (source.isTower) continue;
      if (!matchesTargets(source.targets, tower)) continue;
      const distance = distToEdge(source, tower);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = tower;
      }
    }

    for (const unit of this.units) {
      if (!unit.alive || unit.team === source.team) continue;
      if (!matchesTargets(source.targets, unit)) continue;
      const distance = distToEdge(source, unit);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = unit;
      }
    }

    return best;
  }

  findById(id) {
    for (const tower of this.towers) {
      if (tower.id === id) return tower;
    }
    for (const unit of this.units) {
      if (unit.id === id) return unit;
    }
    return null;
  }

  getWaypoint(unit, target) {
    if (unit.movement === 'air') return { x: target.x, y: target.y };

    const arena = this.world.arena;
    const unitLeft = unit.x < arena.riverX;
    const targetLeft = target.x < arena.riverX;

    if (unitLeft === targetLeft) return { x: target.x, y: target.y };

    const bridge = nearestBridge(arena, unit.y);
    const ownBank = unitLeft ? arena.riverX - arena.bankOffset : arena.riverX + arena.bankOffset;
    const farBank = unitLeft ? arena.riverX + arena.bankOffset : arena.riverX - arena.bankOffset;

    if (Math.abs(unit.y - bridge.y) > 0.3) {
      return { x: ownBank, y: bridge.y };
    }
    return { x: farBank, y: bridge.y };
  }

  moveTowards(unit, x, y, distance) {
    const dx = x - unit.x;
    const dy = y - unit.y;
    const length = Math.hypot(dx, dy);
    if (length < 0.001 || distance <= 0) return;

    const step = Math.min(length, distance);
    unit.x += (dx / length) * step;
    unit.y += (dy / length) * step;

    unit.x = clamp(unit.x, 0.5, this.world.arena.width - 0.5);
    unit.y = clamp(unit.y, 0.5, this.world.arena.height - 0.5);
  }

  attack(source, target) {
    // Только визуальная метка: рендерер играет клип attack, тайминги боя не меняются.
    source.animAttackAt = this.elapsed;

    if (source.projectile) {
      this.projectiles.push(
        makeProjectile(source, target, {
          damage: source.damage,
          team: source.team,
          color: source.color,
          speed: source.projectileSpeed || 8,
        }),
      );
      return;
    }

    this.damage(target, source.damage, source);
    this.addEffect({
      kind: 'hit',
      x: target.x,
      y: target.y,
      color: source.color,
      t: 0.16,
    });
  }

  updatePendingSpells(dt) {
    for (const cast of this.pendingSpells) {
      if (cast.resolved) continue;
      cast.delay -= dt;
      if (cast.delay <= 0) {
        cast.resolved = true;
        this.resolveSpell(cast);
      }
    }
    this.pendingSpells = this.pendingSpells.filter((cast) => !cast.resolved);
  }

  resolveSpell(cast) {
    const { card, team, x, y, radius } = cast;
    const enemyTeam = otherTeam(team);

    const targets = [];
    for (const unit of this.units) {
      if (unit.alive && unit.team === enemyTeam) targets.push(unit);
    }
    for (const tower of this.towers) {
      if (tower.alive && tower.team === enemyTeam) targets.push(tower);
    }

    for (const entity of targets) {
      if (!matchesTargets(card.targets, entity)) continue;
      if (entity.isTower && card.towersImmune) continue;
      if (dist({ x, y }, entity) > radius + entity.radius * 0.5) continue;

      if (entity.isTower) {
        if (card.crownDamage > 0) this.damage(entity, card.crownDamage, cast);
      } else if (card.damage > 0) {
        this.damage(entity, card.damage, cast);
      }

      if (!entity.alive) continue;

      if (card.effect.kind === 'stun' && card.duration > 0) {
        entity.stunTimer = Math.max(entity.stunTimer, card.duration);
      }
    }

    if (card.effect.kind === 'slow' && card.duration > 0) {
      this.zones.push({
        kind: 'slow',
        team,
        x,
        y,
        radius,
        remaining: card.duration,
        duration: card.duration,
        slowFactor: card.effect.slowFactor,
        towersImmune: card.towersImmune,
        targets: card.targets,
        color: card.color,
      });
    }

    this.addEffect({
      kind: 'spell',
      x,
      y,
      radius,
      color: card.color,
      t: card.effect.kind === 'slow' ? 0.5 : 0.6,
      cardName: card.name,
    });

    // Визуальный слой заклинания. Спавн строго после той же задержки, что и
    // боевое разрешение: урон, радиус и тайминги не меняются.
    this.spawnSpellFx(card, x, y, radius);
  }

  /**
   * Ставит в очередь FX-атлас для заклинания. saltSquall/thunderstrike —
   * one-shot в точке попадания, saltVeil — looping-зона на время эффекта.
   */
  spawnSpellFx(card, x, y, radius) {
    const assetId = FX_CARDS[card.id];
    if (!assetId) return null;

    const loop = assetId === 'saltVeil';
    const fx = {
      id: `${assetId}-${this.elapsed.toFixed(2)}-${this.fx.length}`,
      assetId,
      x,
      y,
      radius,
      loop,
      age: 0,
      ttl: loop ? Math.max(0.75, card.duration || 0.75) : 0.55,
    };
    this.fx.push(fx);
    return fx;
  }

  updateFx(dt) {
    if (!this.fx.length) return;
    for (const fx of this.fx) {
      fx.age += dt;
      fx.ttl -= dt;
    }
    this.fx = this.fx.filter((fx) => fx.ttl > 0);
  }

  updateZones(dt) {
    for (const zone of this.zones) {
      zone.remaining -= dt;

      for (const unit of this.units) {
        if (!unit.alive || unit.team === zone.team) continue;
        if (!matchesTargets(zone.targets, unit)) continue;
        if (dist(zone, unit) > zone.radius + unit.radius * 0.5) continue;
        unit.slowTimer = Math.max(unit.slowTimer, Math.min(0.2, zone.remaining));
        unit.slowMultiplier = Math.min(unit.slowMultiplier, 1 - zone.slowFactor);
      }

      if (!zone.towersImmune) {
        for (const tower of this.towers) {
          if (!tower.alive || tower.team === zone.team) continue;
          if (dist(zone, tower) > zone.radius + tower.radius * 0.5) continue;
          tower.slowTimer = Math.max(tower.slowTimer, Math.min(0.2, zone.remaining));
          tower.slowMultiplier = Math.min(tower.slowMultiplier, 1 - zone.slowFactor);
        }
      }
    }

    this.zones = this.zones.filter((zone) => zone.remaining > 0);
  }

  updateProjectiles(dt) {
    for (const projectile of this.projectiles) {
      if (!projectile.alive) continue;

      if (!projectile.target || !projectile.target.alive) {
        projectile.alive = false;
        continue;
      }

      const dx = projectile.target.x - projectile.x;
      const dy = projectile.target.y - projectile.y;
      const length = Math.hypot(dx, dy);

      if (length < 0.2) {
        this.damage(projectile.target, projectile.damage, projectile);
        this.addEffect({
          kind: 'hit',
          x: projectile.target.x,
          y: projectile.target.y,
          color: projectile.color,
          t: 0.16,
        });
        projectile.alive = false;
        continue;
      }

      const step = Math.min(length, projectile.speed * dt);
      projectile.x += (dx / length) * step;
      projectile.y += (dy / length) * step;
    }
  }

  damage(target, amount, source = null) {
    if (!target.alive || amount <= 0) return;

    // Визуальная метка для клипа hit; урон и таймеры ниже не затронуты.
    target.animHitAt = this.elapsed;
    target.hp -= amount;
    this.addEffect({
      kind: 'damage',
      x: target.x,
      y: target.y,
      color: source?.color || '#ffffff',
      t: 0.12,
    });

    if (target.isTower && target.towerKind === 'king') target.active = true;

    if (target.hp > 0) return;

    target.hp = 0;
    target.alive = false;
    this.addEffect({
      kind: 'death',
      x: target.x,
      y: target.y,
      radius: target.radius || 0.5,
      color: target.color,
      t: 0.5,
    });

    if (!target.isTower) return;

    const scorer = otherTeam(target.team);

    if (target.towerKind === 'king') {
      this.crowns[scorer] = 3;
      return;
    }

    this.crowns[scorer] += 1;
    this.activateKing(target.team);

    if (this.phase === 'overtime' && !this.towerFellInOvertime) {
      this.towerFellInOvertime = true;
      this.firstTowerDown = { team: scorer, towerId: target.id };
    }
  }

  activateKing(team) {
    const king = this.towers.find(
      (tower) =>
        tower.alive && tower.team === team && tower.towerKind === 'king',
    );
    if (king) king.active = true;
  }

  addEffect(effect) {
    this.effects.push(effect);
  }

  cleanup(dt) {
    this.units = this.units.filter((unit) => unit.alive);
    this.projectiles = this.projectiles.filter((projectile) => projectile.alive);

    for (const effect of this.effects) effect.t -= dt;
    this.effects = this.effects.filter((effect) => effect.t > 0);
  }

  checkCrowns() {
    if (this.crowns.player >= 3 || this.crowns.enemy >= 3) {
      this.finish('king');
      return;
    }

    // В овертайме первая снесённая башня сразу завершает бой.
    if (this.phase === 'overtime' && this.towerFellInOvertime) {
      this.finish('overtime');
    }
  }

  lowestTowerPercent(team) {
    const towers = this.towers.filter(
      (tower) => tower.alive && tower.team === team,
    );
    if (!towers.length) return 0;
    return Math.min(...towers.map((tower) => tower.hp / tower.maxHp));
  }

  lowestLivingTower(team, kind = null) {
    let best = null;
    let bestRatio = Infinity;

    for (const tower of this.towers) {
      if (!tower.alive || tower.team !== team) continue;
      if (kind && tower.towerKind !== kind) continue;
      const ratio = tower.hp / tower.maxHp;
      if (ratio < bestRatio) {
        bestRatio = ratio;
        best = tower;
      }
    }

    return best;
  }

  finish(reason = 'time') {
    if (this.ended) return;
    this.ended = true;

    let win = this.crowns.player > this.crowns.enemy;
    let draw = this.crowns.player === this.crowns.enemy;
    let tiebreak = false;

    // Если в овертайме две башни падают одновременно, побеждает тот,
    // кто снёс первую. Короны при этом могут остаться равными.
    if (reason === 'overtime' && this.firstTowerDown) {
      win = this.firstTowerDown.team === PLAYER;
      draw = false;
    }

    if (draw && reason === 'tiebreak') {
      const playerLowest = this.lowestTowerPercent(PLAYER);
      const enemyLowest = this.lowestTowerPercent(ENEMY);

      if (playerLowest !== enemyLowest) {
        win = playerLowest > enemyLowest;
        draw = false;
        tiebreak = true;
      }
    }

    this.result = {
      win,
      draw,
      tiebreak,
      overtime: this.phase === 'overtime',
      reason,
      player: this.crowns.player,
      enemy: this.crowns.enemy,
      duration: this.elapsed,
    };

    this.onEnd?.(this.result);
  }

  cycleHand(team, index) {
    const hand = this.getHand(team);
    const queue = this.getQueue(team);
    const deck = team === PLAYER ? this.deck : this.aiDeck;
    const played = hand[index];

    hand[index] =
      queue.shift() ||
      deck[Math.floor(this.rng() * Math.max(1, deck.length))] ||
      played;
    queue.push(played);
  }

  canPlayCard(team, card, x, y) {
    if (this.ended) return { ok: false, reason: 'Бой уже завершён' };
    if (!card) return { ok: false, reason: 'Карта не найдена' };
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      return { ok: false, reason: 'Некорректная точка' };
    }

    if (card.type === 'spell') {
      return isPointInsideArena(this.world.arena, x, y)
        ? { ok: true }
        : { ok: false, reason: 'Заклинание вне арены' };
    }

    const zones = this.getDeployRects(team);
    const zone = zones.find((rect) => zoneContains(rect, x, y));
    if (!zone) {
      return {
        ok: false,
        reason:
          team === PLAYER
            ? 'Только своя половина. Линия откроется после сноса маяка'
            : 'Вне зоны деплоя',
      };
    }

    for (const tower of this.towers) {
      if (!tower.alive) continue;
      const minimum = tower.radius + card.radius + 0.08;
      if (dist({ x, y }, tower) < minimum) {
        return { ok: false, reason: 'Слишком близко к башне' };
      }
    }

    return { ok: true, zone };
  }

  /**
   * Базовые зоны плюс расширения после сноса вражеских маяков.
   * Игрок получает линию x = riverX+..princess.x, враг — зеркально.
   */
  getDeployRects(team) {
    const arena = this.world.arena;
    const rects = [];
    const half = arena.height / 2;

    if (team === PLAYER) {
      rects.push({ ...arena.deployZone, team: PLAYER, id: 'base' });

      for (const tower of this.towers) {
        if (tower.team !== ENEMY || tower.alive || tower.towerKind !== 'princess') continue;
        const top = tower.y < half;
        rects.push({
          team: PLAYER,
          id: `extension-${tower.id}`,
          xMin: arena.riverX + arena.riverWidth / 2 + 0.4,
          xMax: Math.max(arena.riverX + 1, tower.x - 0.6),
          yMin: top ? 1 : half + 0.5,
          yMax: top ? half - 0.5 : arena.height - 1,
        });
      }

      return rects;
    }

    rects.push({
      team: ENEMY,
      id: 'base',
      xMin: arena.width - arena.deployZone.xMax,
      xMax: arena.width - arena.deployZone.xMin,
      yMin: arena.deployZone.yMin,
      yMax: arena.deployZone.yMax,
    });

    for (const tower of this.towers) {
      if (tower.team !== PLAYER || tower.alive || tower.towerKind !== 'princess') continue;
      const top = tower.y < half;
      rects.push({
        team: ENEMY,
        id: `extension-${tower.id}`,
        xMin: Math.max(1, tower.x + 0.6),
        xMax: Math.min(arena.riverX - 1, arena.riverX - arena.riverWidth / 2 - 0.4),
        yMin: top ? 1 : half + 0.5,
        yMax: top ? half - 0.5 : arena.height - 1,
      });
    }

    return rects;
  }

  playCard(index, x, y, team = PLAYER) {
    if (this.ended) return { ok: false, reason: 'Бой уже завершён' };

    const hand = this.getHand(team);
    const id = hand[index];
    if (!id) return { ok: false, reason: 'Пустой слот руки' };

    const card = this.getCard(id);
    if (!card) return { ok: false, reason: 'Карта не найдена' };

    const check = this.canPlayCard(team, card, x, y);
    if (!check.ok) return check;

    if (this.elixir[team] < card.cost) {
      return { ok: false, reason: 'Не хватает искр' };
    }

    this.elixir[team] -= card.cost;
    this.deployCard(card, team, x, y);
    this.cycleHand(team, index);
    this.lastPlayed = { team, id, x, y, at: this.elapsed };

    return { ok: true, card, team, x, y };
  }

  /** Прямой розыгрыш карты по id: используется тестами и отладкой. */
  playCardById(cardId, x, y, team = PLAYER) {
    const card = this.getCard(cardId);
    if (!card) return { ok: false, reason: 'Карта не найдена' };

    const check = this.canPlayCard(team, card, x, y);
    if (!check.ok) return check;
    if (this.elixir[team] < card.cost) {
      return { ok: false, reason: 'Не хватает искр' };
    }

    this.elixir[team] -= card.cost;
    this.deployCard(card, team, x, y);
    this.lastPlayed = { team, id: cardId, x, y, at: this.elapsed };
    return { ok: true, card, team, x, y };
  }

  deployCard(card, team, x, y) {
    if (card.type === 'spell') {
      this.castSpell(card, team, x, y);
      return;
    }
    this.spawnCard(card, team, x, y);
  }

  castSpell(card, team, x, y) {
    this.pendingSpells.push({
      id: `${team}-${card.id}-${this.elapsed.toFixed(2)}`,
      card,
      team,
      x,
      y,
      radius: card.radius,
      delay: card.delay || 0,
      total: card.delay || 0,
      resolved: false,
    });
  }

  spawnCard(card, team, x, y) {
    const count =
      card.type === 'building' || card.type === 'hero'
        ? 1
        : Math.max(1, card.count || 1);

    const zones = this.getDeployRects(team);
    const zone =
      zones.find((rect) => zoneContains(rect, x, y)) || zones[0];

    const spawned = [];

    for (let i = 0; i < count; i += 1) {
      const offsetX = count === 1 ? 0 : (i - (count - 1) / 2) * 0.65;
      const offsetY = count === 1 ? 0 : i % 2 === 0 ? -0.22 : 0.22;

      const px = clamp(x + offsetX, zone.xMin, zone.xMax);
      const py = clamp(y + offsetY, zone.yMin, zone.yMax);

      const entity =
        card.type === 'building'
          ? makeBuilding(card, team, px, py)
          : makeUnit(card, team, px, py);

      this.units.push(entity);
      spawned.push(entity);
    }

    return spawned;
  }

  getHeroEntity(team = PLAYER) {
    return (
      this.units.find(
        (unit) => unit.alive && unit.isHero && unit.team === team,
      ) || null
    );
  }

  getHeroAbilityInfo(team = PLAYER) {
    const hero = this.getHeroEntity(team);
    if (!hero) {
      return {
        available: false,
        ready: false,
        reason: 'Герой не развёрнут',
        hero: null,
        ability: null,
        cooldown: 0,
      };
    }

    const card = this.getCard(hero.cardId);
    const ability = card?.ability || null;
    if (!ability) {
      return {
        available: false,
        ready: false,
        reason: 'У карты нет способности',
        hero,
        ability: null,
        cooldown: 0,
      };
    }

    const cooldown = hero.abilityCooldown;
    const affordable = this.elixir[team] >= ability.cost;
    const ready =
      !this.ended && hero.deployTimer <= 0 && cooldown <= 0 && affordable;

    return {
      available: true,
      ready,
      reason: !affordable
        ? 'Не хватает искр'
        : cooldown > 0
          ? `Перезарядка: ${Math.ceil(cooldown)} с`
          : hero.deployTimer > 0
            ? 'Герой ещё разворачивается'
            : '',
      hero,
      ability,
      cooldown,
      affordable,
    };
  }

  activateHeroAbility(team = PLAYER) {
    const state = this.getHeroAbilityInfo(team);
    if (!state.available) return { ok: false, reason: state.reason };
    if (!state.ready) return { ok: false, reason: state.reason || 'Способность недоступна' };

    const { hero, ability } = state;
    this.elixir[team] -= ability.cost;
    hero.abilityCooldown = ability.cooldown;

    const enemyTeam = otherTeam(team);
    const targets = [];

    for (const unit of this.units) {
      if (unit.alive && unit.team === enemyTeam) targets.push(unit);
    }
    for (const tower of this.towers) {
      if (tower.alive && tower.team === enemyTeam) targets.push(tower);
    }

    for (const entity of targets) {
      if (entity.isTower && ability.towersImmune) continue;
      if (dist(hero, entity) > ability.radius + entity.radius * 0.5) continue;

      if (ability.effect === 'damage' && ability.damage > 0) {
        this.damage(entity, ability.damage, hero);
      } else if (ability.effect === 'disable' && ability.duration > 0) {
        entity.stunTimer = Math.max(entity.stunTimer, ability.duration);
      }
    }

    this.addEffect({
      kind: 'ability',
      x: hero.x,
      y: hero.y,
      radius: ability.radius,
      color: '#ffd34d',
      t: 0.8,
      cardName: 'Вспышка',
    });

    return { ok: true, hero, ability };
  }
}
