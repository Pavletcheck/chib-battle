import { SpriteAnimator } from './sprites.js';
import { ArenaBackground } from './background.js';

const TEAM_COLORS = {
  player: {
    body: '#1b6f78',
    edge: '#b9fff2',
    glow: 'rgba(124, 247, 228, 0.72)',
    bar: '#3fe0c0',
    aura: 'rgba(124, 247, 228, 0.22)',
  },
  enemy: {
    body: '#a63e1f',
    edge: '#ffe0c4',
    glow: 'rgba(255, 138, 76, 0.72)',
    bar: '#ff8a4c',
    aura: 'rgba(255, 138, 76, 0.2)',
  },
};

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/**
 * Canvas 2D рендерер. Читает визуальные поля из данных (visualId, height,
 * shadowRadius, scale). Для карт с загруженным атласом рисует чиби-спрайт,
 * для остальных (и при любой ошибке спрайт-слоя) — прежние примитивы.
 */
export class Canvas2DRenderer {
  constructor(canvas, world, { sprites = null } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.sprites = sprites || null;
    this.animator = new SpriteAnimator(this.sprites);
    this.background = new ArenaBackground();
    this.spriteDebug = this.emptySpriteDebug();
    this.frameElapsed = 0;
    this.frameRealNow = 0;
    this.setWorld(world);
  }

  emptySpriteDebug() {
    return {
      sprites: 0,
      fallback: 0,
      ghosts: 0,
      fx: 0,
      byId: Object.create(null),
      states: Object.create(null),
      fxById: Object.create(null),
    };
  }

  setSprites(sprites) {
    this.sprites = sprites || null;
    this.animator.setLibrary(this.sprites);
  }

  setWorld(world) {
    this.world = world;
    this.arena = world.arena;
    this.tile = world.arena.tilePixels || world.render.tileSize || 20;
    this.width = this.arena.width * this.tile;
    this.height = this.arena.height * this.tile;
    this.dpr = 1;
    this.resize();
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.dpr = dpr;
    this.canvas.width = Math.round(this.width * dpr);
    this.canvas.height = Math.round(this.height * dpr);

    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;

    this.background?.resize({
      width: this.width,
      height: this.height,
      tile: this.tile,
      arena: this.arena,
      dpr,
    });

    // Немой кадр арены под меню/загрузкой: canvas не остаётся пустым,
    // а полупрозрачные экраны показывают стадион, а не чёрный прямоугольник.
    if (this.background?.staticLayer) {
      const now =
        typeof performance !== 'undefined'
          ? performance.now() / 1000
          : Date.now() / 1000;
      ctx.clearRect(0, 0, this.width, this.height);
      this.background.draw(ctx, now);
    }

    return { width: this.width, height: this.height, dpr };
  }

  worldToScreen(x, y) {
    return { x: x * this.tile, y: y * this.tile };
  }

  screenToWorld(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: 0, y: 0 };

    return {
      x: ((clientX - rect.left) / rect.width) * this.arena.width,
      y: ((clientY - rect.top) / rect.height) * this.arena.height,
    };
  }

  draw(battle, ui = {}) {
    const ctx = this.ctx;
    const world = battle.world || this.world;
    if (world && world !== this.world) this.setWorld(world);

    const realNow =
      typeof performance !== 'undefined'
        ? performance.now() / 1000
        : Date.now() / 1000;

    ctx.clearRect(0, 0, this.width, this.height);
    if (!this.background.draw(ctx, realNow)) {
      // Fallback без Canvas-фона (не-DOM окружение): тёмная подложка.
      ctx.fillStyle = '#081a20';
      ctx.fillRect(0, 0, this.width, this.height);
    }
    this.frameElapsed = Number.isFinite(battle.elapsed) ? battle.elapsed : 0;
    this.frameRealNow = realNow;
    this.spriteDebug = this.emptySpriteDebug();

    this.drawZones(ctx, battle);
    // Looping-зона (saltVeil) — под юнитами: туман не скрывает бойцов.
    this.drawSpellFx(ctx, battle, 'ground');
    this.drawDeployPreview(ctx, battle, ui);
    this.drawPendingSpells(ctx, battle);

    const actors = [...battle.towers, ...battle.units]
      .filter((actor) => actor.alive)
      .sort((a, b) => a.y - b.y);

    if (this.animator) {
      this.animator.beginFrame(battle, actors, {
        realNow,
        celebrate: Boolean(ui && ui.celebrate),
      });
    }

    const paintList = actors.map((actor) => ({ actor, ghost: null }));
    if (this.animator) {
      for (const ghost of this.animator.ghosts) {
        paintList.push({ actor: ghost.actor, ghost });
      }
    }
    paintList.sort((a, b) => a.actor.y - b.actor.y);

    for (const item of paintList) {
      if (item.ghost) {
        this.drawDeathGhost(ctx, item.ghost, realNow);
      } else if (item.actor.isTower) {
        this.drawTower(ctx, item.actor);
      } else if (item.actor.isBuilding) {
        this.drawBuilding(ctx, item.actor);
      } else {
        this.drawUnit(ctx, item.actor);
      }
    }

    for (const projectile of battle.projectiles) {
      this.drawProjectile(ctx, projectile);
    }

    // One-shot удары (saltSquall/thunderstrike) — над юнитами и снарядами.
    // DOM-HUD лежит выше canvas, поэтому FX физически не может его перекрыть.
    this.drawSpellFx(ctx, battle, 'overlay');

    for (const effect of battle.effects) {
      this.drawEffect(ctx, effect);
    }
  }

  /**
   * Рисует FX-атлас заклинания из assets/sprites/fx/. Кадр берётся из клипа
   * `fx`; отсутствующий атлас просто пропускается — примитивный эффект
   * drawEffect остаётся как fallback.
   */
  drawSpellFx(ctx, battle, layer) {
    const list = battle?.fx;
    if (!this.sprites || !Array.isArray(list) || list.length === 0) return;

    for (const fx of list) {
      const asset = this.sprites.get(fx.assetId);
      if (!asset || !asset.ready || !asset.image) continue;

      const meta = asset.fx || {};
      const fxLayer = meta.layer === 'ground' ? 'ground' : 'overlay';
      if (fxLayer !== layer) continue;

      const frame = this.sprites.frameFor(asset, 'fx', fx.age);
      if (!frame) continue;

      const p = this.worldToScreen(fx.x, fx.y);
      const radius = Math.max(0.2, fx.radius || 1);
      const scale = Number.isFinite(meta.scale) && meta.scale > 0 ? meta.scale : 1;
      const drawW = Math.max(8, radius * 2 * this.tile * scale);
      const k = drawW / asset.frameW;
      const drawH = asset.frameH * k;
      const dx = p.x - asset.pivot[0] * k;
      const dy = p.y - asset.pivot[1] * k;

      let alpha;
      if (fx.loop) {
        alpha = clamp(fx.age / 0.15, 0, 1) * 0.88;
      } else {
        alpha = clamp(fx.age / 0.05, 0, 1) * clamp(fx.ttl / 0.18, 0, 1) * 0.96;
      }
      if (alpha <= 0) continue;

      ctx.save();
      ctx.globalAlpha *= alpha;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(
        asset.image,
        frame.sx,
        frame.sy,
        asset.frameW,
        asset.frameH,
        dx,
        dy,
        drawW,
        drawH,
      );
      ctx.restore();

      this.spriteDebug.fx += 1;
      this.spriteDebug.fxById[fx.assetId] =
        (this.spriteDebug.fxById[fx.assetId] || 0) + 1;
    }
  }

  /** Зона разметки под выбранную карту: читается на тёмном неоне. */
  drawZones(ctx, battle) {
    for (const zone of battle.zones) {
      const p = this.worldToScreen(zone.x, zone.y);
      const r = zone.radius * this.tile;
      ctx.save();
      ctx.globalAlpha = 0.18;
      ctx.fillStyle = zone.color || '#8bd8ff';
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = zone.color || '#8bd8ff';
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 0.22;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 0.72, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawDeployPreview(ctx, battle, ui) {
    const card = ui.selectedCard;
    if (!card) return;

    const arena = this.arena;
    const tile = this.tile;

    if (card.type === 'spell') {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 201, 60, 0.62)';
      ctx.setLineDash([10, 8]);
      ctx.lineWidth = 2;
      ctx.strokeRect(3, 3, this.width - 6, this.height - 6);
      ctx.strokeStyle = 'rgba(124, 247, 228, 0.24)';
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 10]);
      ctx.strokeRect(6, 6, this.width - 12, this.height - 12);
      ctx.restore();
    } else {
      const rects = battle.getDeployRects('player');
      for (const rect of rects) {
        const x = rect.xMin * tile;
        const y = rect.yMin * tile;
        const width = (rect.xMax - rect.xMin) * tile;
        const height = (rect.yMax - rect.yMin) * tile;

        ctx.fillStyle = rect.id === 'base'
          ? 'rgba(124, 247, 228, 0.055)'
          : 'rgba(255, 201, 60, 0.09)';
        ctx.fillRect(x, y, width, height);

        ctx.strokeStyle = rect.id === 'base'
          ? 'rgba(124, 247, 228, 0.42)'
          : 'rgba(255, 201, 60, 0.68)';
        ctx.lineWidth = 2;
        ctx.setLineDash([9, 6]);
        ctx.strokeRect(x + 1, y + 1, width - 2, height - 2);
        ctx.setLineDash([]);

        // Уголки зоны: форма читается без опоры на цвет.
        ctx.strokeStyle = rect.id === 'base'
          ? 'rgba(185, 255, 242, 0.7)'
          : 'rgba(255, 226, 122, 0.85)';
        ctx.lineWidth = 3;
        const arm = Math.min(14, Math.max(6, tile * 0.55));
        for (const [cx, cy, sx, sy] of [
          [x + 3, y + 3, 1, 1],
          [x + width - 3, y + 3, -1, 1],
          [x + 3, y + height - 3, 1, -1],
          [x + width - 3, y + height - 3, -1, -1],
        ]) {
          ctx.beginPath();
          ctx.moveTo(cx, cy + sy * arm);
          ctx.lineTo(cx, cy);
          ctx.lineTo(cx + sx * arm, cy);
          ctx.stroke();
        }
      }
    }

    if (!ui.pointer) return;
    const check = battle.canPlayCard('player', card, ui.pointer.x, ui.pointer.y);
    const p = this.worldToScreen(ui.pointer.x, ui.pointer.y);
    const radius = Math.max(0.25, card.radius) * tile;

    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = check.ok ? 'rgba(87, 211, 107, 0.22)' : 'rgba(255, 90, 90, 0.2)';
    ctx.strokeStyle = check.ok ? '#57d36b' : '#ff6b6b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  drawPendingSpells(ctx, battle) {
    for (const cast of battle.pendingSpells) {
      const p = this.worldToScreen(cast.x, cast.y);
      const radius = cast.radius * this.tile;
      const progress =
        cast.total > 0 ? clamp(1 - cast.delay / cast.total, 0, 1) : 1;
      const color = cast.card?.color || '#ffd34d';

      ctx.save();
      ctx.globalAlpha = 0.16 + progress * 0.18;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 0.8;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius * progress, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawProjectile(ctx, projectile) {
    const p = this.worldToScreen(projectile.x, projectile.y);
    ctx.save();
    ctx.fillStyle = projectile.color || '#fff';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.35;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawEffect(ctx, effect) {
    const p = this.worldToScreen(effect.x, effect.y);
    const maxLife = effect.kind === 'ability' || effect.kind === 'spell' ? 0.8 : 0.5;
    const alpha = clamp(effect.t / maxLife, 0, 1);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = effect.color || '#fff';
    ctx.fillStyle = effect.color || '#fff';

    if (effect.kind === 'spell' || effect.kind === 'ability') {
      const radius = (effect.radius || 1) * this.tile;
      ctx.lineWidth = 3;
      ctx.globalAlpha = alpha * 0.7;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius * (1 - alpha * 0.35), 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = alpha * 0.16;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fill();
    } else if (effect.kind === 'elixir') {
      ctx.fillStyle = '#ffd34d';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('+1', p.x, p.y - 8 * (1 - alpha) - 6);
    } else if (effect.kind === 'death' || effect.kind === 'expire') {
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, (effect.radius || 0.5) * this.tile * (1.6 - alpha * 0.6), 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3 + (1 - alpha) * 8, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  drawTower(ctx, tower) {
    const { x, y } = this.worldToScreen(tower.x, tower.y);
    const r = tower.radius * this.tile;
    const colors = TEAM_COLORS[tower.team] || TEAM_COLORS.player;
    const facing = tower.team === 'player' ? 1 : -1;
    const lift = tower.towerKind === 'king' ? r * 0.22 : r * 0.16;

    ctx.save();
    if (!tower.active) ctx.globalAlpha = 0.72;

    // Командная аура башни: цвет + форма кольца, не только оттенок.
    ctx.fillStyle = colors.aura;
    ctx.beginPath();
    ctx.ellipse(x, y + r * 0.42, r * 1.45, r * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = colors.glow;
    ctx.lineWidth = 1.4;
    // Форма кольца тоже различает команды: у врага пунктир.
    ctx.setLineDash(tower.team === 'enemy' ? [5, 4] : []);
    ctx.beginPath();
    ctx.ellipse(x, y + r * 0.55, r * 1.18, r * 0.42, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.beginPath();
    ctx.ellipse(x, y + r * 0.62, tower.shadowRadius * this.tile, r * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Основание.
    ctx.fillStyle = colors.body;
    ctx.strokeStyle = colors.edge;
    ctx.lineWidth = 2;

    if (tower.towerKind === 'king') {
      this.roundRect(ctx, x - r * 0.86, y - r * 0.86 - lift, r * 1.72, r * 1.72, r * 0.28);
    } else {
      ctx.beginPath();
      ctx.arc(x, y - lift, r, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.stroke();

    // Башенка/ствол смотрит к реке.
    ctx.save();
    ctx.translate(x, y - lift);
    ctx.rotate(facing > 0 ? 0 : Math.PI);
    ctx.fillStyle = colors.edge;
    this.roundRect(ctx, r * 0.3, -r * 0.3, r * 0.82, r * 0.6, r * 0.16);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    this.roundRect(ctx, r * 0.42, -r * 0.18, r * 0.32, r * 0.36, r * 0.1);
    ctx.fill();
    ctx.restore();

    // Метка башни: корона у Сердца, фонарь у маяка.
    if (tower.towerKind === 'king') {
      ctx.fillStyle = '#ffd34d';
      this.star(ctx, x, y - lift - r * 0.98, r * 0.28, 5);
    } else {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.beginPath();
      ctx.arc(x, y - lift - r * 0.7, r * 0.18, 0, Math.PI * 2);
      ctx.fill();
    }

    if (!tower.active) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.beginPath();
      ctx.arc(x, y - lift, r * 1.02, 0, Math.PI * 2);
      ctx.fill();
    }

    if (tower.stunTimer > 0) {
      ctx.strokeStyle = '#ffd34d';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y - lift, r * 1.1, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();

    const barWidth = Math.max(26, r * 2);
    this.drawBar(
      ctx,
      clamp(x, barWidth / 2 + 2, this.width - barWidth / 2 - 2),
      y - r - 10,
      barWidth,
      tower.hp / tower.maxHp,
      tower.team,
      5,
    );
  }

  noteSprite(actor, state) {
    const id = actor.cardId || 'unknown';
    this.spriteDebug.sprites += 1;
    this.spriteDebug.byId[id] = (this.spriteDebug.byId[id] || 0) + 1;
    this.spriteDebug.states[id] = state;
  }

  noteFallback(actor) {
    const id = actor.cardId || 'unknown';
    this.spriteDebug.fallback += 1;
    this.spriteDebug.byId[id] = (this.spriteDebug.byId[id] || 0) + 1;
    this.spriteDebug.states[id] = 'fallback';
  }

  spriteScale(actor, asset) {
    const height = Math.max(0.3, actor.height || asset.height || 1.4);
    return (height * this.tile) / asset.frameH;
  }

  /**
   * Рисует кадр по пивоту у ног. Возвращает геометрию кадра для HP-бара.
   * Тень и кольцо команды остаются векторными, как у примитивов.
   */
  drawSpriteBody(ctx, actor, asset, view, { lift = 0, ring = false, shadow = true, alpha = 1 } = {}) {
    if (!this.sprites) return null;
    const frame = this.sprites.frameFor(asset, view.state, view.time);
    if (!frame) return null;

    const { x, y } = this.worldToScreen(actor.x, actor.y);
    const k = this.spriteScale(actor, asset);
    const drawW = asset.frameW * k;
    const drawH = asset.frameH * k;
    const dx = x - asset.pivot[0] * k;
    const dy = y - lift - asset.pivot[1] * k;
    const air = actor.movement === 'air';
    const shadowRadius = Math.max(
      3,
      (actor.shadowRadius || actor.radius || 0.3) * this.tile,
    );
    const opacity = clamp(alpha, 0, 1);

    if (shadow) {
      ctx.save();
      ctx.globalAlpha *= opacity;
      ctx.fillStyle = air ? 'rgba(0, 0, 0, 0.18)' : 'rgba(0, 0, 0, 0.3)';
      ctx.beginPath();
      ctx.ellipse(
        x,
        y + 1,
        shadowRadius * (air ? 0.7 : 1),
        Math.max(2, shadowRadius * 0.34),
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.restore();
    }

    if (ring) {
      const colors = TEAM_COLORS[actor.team] || TEAM_COLORS.player;
      ctx.save();
      ctx.globalAlpha *= opacity;
      ctx.strokeStyle = colors.glow;
      ctx.lineWidth = 1.5;
      ctx.setLineDash(actor.team === 'enemy' ? [3, 2.5] : []);
      ctx.beginPath();
      ctx.ellipse(
        x,
        y + 1,
        shadowRadius * 1.05,
        Math.max(2, shadowRadius * 0.34),
        0,
        0,
        Math.PI * 2,
      );
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    ctx.save();
    ctx.globalAlpha *= opacity;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      asset.image,
      frame.sx,
      frame.sy,
      asset.frameW,
      asset.frameH,
      dx,
      dy,
      drawW,
      drawH,
    );
    ctx.restore();

    return {
      x,
      y,
      dx,
      dy,
      drawW,
      drawH,
      k,
      air,
      shadowRadius,
      frame,
    };
  }

  drawStatusRing(ctx, actor, x, y, radiusX, radiusY) {
    if (actor.stunTimer > 0) {
      ctx.strokeStyle = '#ffd34d';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(x, y, radiusX, radiusY, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (actor.slowTimer > 0) {
      ctx.strokeStyle = 'rgba(139, 216, 255, 0.9)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(x, y, radiusX, radiusY, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  drawUnitSprite(ctx, unit) {
    if (!this.sprites || !this.animator) return false;
    const asset = this.sprites.get(unit.cardId);
    if (!asset || !asset.ready) return false;

    const view = this.animator.view(unit, this.frameElapsed, this.frameRealNow);
    if (!view) return false;

    const air = unit.movement === 'air';
    const lift = air ? Math.min(this.tile * 0.95, unit.height * this.tile * 0.42) : 0;

    ctx.save();
    if (unit.deployTimer > 0) ctx.globalAlpha = 0.5;

    const bounds = this.drawSpriteBody(ctx, unit, asset, view, {
      lift,
      ring: true,
    });
    if (!bounds) {
      ctx.restore();
      return false;
    }

    const centerY = bounds.dy + bounds.drawH * 0.45;
    this.drawStatusRing(
      ctx,
      unit,
      bounds.x,
      centerY,
      Math.max(4, bounds.drawW * 0.38),
      Math.max(3, bounds.drawH * 0.2),
    );

    if (unit.isHero) {
      ctx.fillStyle = '#ffd34d';
      this.star(ctx, bounds.x, bounds.dy - 3, Math.max(3, bounds.drawW * 0.08), 5);
    }

    ctx.restore();
    this.noteSprite(unit, view.state);

    const barWidth = Math.max(
      12,
      Math.min(34, (unit.radius || 0.3) * this.tile * 2.2),
    );
    this.drawBar(
      ctx,
      clamp(bounds.x, barWidth / 2 + 2, this.width - barWidth / 2 - 2),
      bounds.dy - 3,
      barWidth,
      unit.hp / unit.maxHp,
      unit.team,
      3,
    );

    return true;
  }

  drawBuildingSprite(ctx, building) {
    if (!this.sprites || !this.animator) return false;
    const asset = this.sprites.get(building.cardId);
    if (!asset || !asset.ready) return false;

    const view = this.animator.view(
      building,
      this.frameElapsed,
      this.frameRealNow,
    );
    if (!view) return false;

    ctx.save();
    if (building.deployTimer > 0) ctx.globalAlpha = 0.5;

    const bounds = this.drawSpriteBody(ctx, building, asset, view, {
      ring: false,
    });
    if (!bounds) {
      ctx.restore();
      return false;
    }

    const centerY = bounds.dy + bounds.drawH * 0.45;
    this.drawStatusRing(
      ctx,
      building,
      bounds.x,
      centerY,
      Math.max(5, bounds.drawW * 0.42),
      Math.max(3, bounds.drawH * 0.2),
    );

    ctx.restore();
    this.noteSprite(building, view.state);

    const barWidth = Math.max(
      18,
      Math.min(44, (building.radius || 0.8) * this.tile * 2.2),
    );
    this.drawBar(
      ctx,
      clamp(bounds.x, barWidth / 2 + 2, this.width - barWidth / 2 - 2),
      bounds.dy - 3,
      barWidth,
      building.hp / building.maxHp,
      building.team,
      3,
    );

    return true;
  }

  drawDeathGhost(ctx, ghost, realNow) {
    if (!this.sprites) return;
    const asset = this.sprites.get(ghost.cardId);
    if (!asset || !asset.ready) return;

    const age = Math.max(0, realNow - ghost.startReal);
    const fadeStart = ghost.duration;
    const alpha =
      age <= fadeStart
        ? 1
        : clamp(1 - (age - fadeStart) / 0.15, 0, 1);
    if (alpha <= 0) return;

    const bounds = this.drawSpriteBody(
      ctx,
      ghost.actor,
      asset,
      { state: 'death', time: age },
      { ring: false, shadow: true, alpha },
    );
    if (!bounds) return;

    this.spriteDebug.ghosts += 1;
    this.spriteDebug.byId[ghost.cardId] =
      (this.spriteDebug.byId[ghost.cardId] || 0) + 1;
    this.spriteDebug.states[ghost.cardId] = 'death';
  }

  drawUnit(ctx, unit) {
    if (this.drawUnitSprite(ctx, unit)) return;
    this.noteFallback(unit);

    const { x, y } = this.worldToScreen(unit.x, unit.y);
    const colors = TEAM_COLORS[unit.team] || TEAM_COLORS.player;
    const tile = this.tile;
    const air = unit.movement === 'air';
    const lift = air ? Math.min(tile * 0.95, unit.height * tile * 0.42) : 0;
    const bodyHeight = clamp(unit.height * tile * 0.55, 7, 28);
    const bodyWidth = clamp(unit.radius * tile * 1.9, 5, 18);
    const headRadius = Math.max(3, bodyWidth * 0.42);
    const shadowRadius = Math.max(3, (unit.shadowRadius || unit.radius) * tile);

    ctx.save();
    if (unit.deployTimer > 0) ctx.globalAlpha = 0.5;

    // Тень на земле; у воздуха — меньше и чуть в стороне.
    ctx.fillStyle = air ? 'rgba(0, 0, 0, 0.18)' : 'rgba(0, 0, 0, 0.3)';
    ctx.beginPath();
    ctx.ellipse(
      x,
      y + 1,
      shadowRadius * (air ? 0.7 : 1),
      Math.max(2, shadowRadius * 0.34),
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();

    // Командное кольцо у стоп: сплошное у игрока, пунктирное у врага.
    ctx.strokeStyle = colors.glow;
    ctx.lineWidth = 1.5;
    ctx.setLineDash(unit.team === 'enemy' ? [3, 2.5] : []);
    ctx.beginPath();
    ctx.ellipse(x, y + 1, shadowRadius * 0.86, Math.max(2, shadowRadius * 0.3), 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    const bodyBottom = y - lift;
    const bodyCenter = bodyBottom - bodyHeight * 0.42;
    const headY = bodyBottom - bodyHeight * 0.92;

    if (air) {
      // Крылья-витражи Дрона: два треугольника.
      ctx.fillStyle = 'rgba(180, 235, 255, 0.45)';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 1;
      for (const dir of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(x + dir * bodyWidth * 0.35, bodyCenter);
        ctx.lineTo(x + dir * bodyWidth * 1.45, bodyCenter - bodyHeight * 0.35);
        ctx.lineTo(x + dir * bodyWidth * 1.05, bodyCenter + bodyHeight * 0.18);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }

    // Тело.
    ctx.fillStyle = unit.color || colors.body;
    ctx.strokeStyle = colors.edge;
    ctx.lineWidth = 1.5;
    this.roundRect(
      ctx,
      x - bodyWidth / 2,
      bodyCenter - bodyHeight * 0.35,
      bodyWidth,
      bodyHeight * 0.72,
      bodyWidth * 0.32,
    );
    ctx.fill();
    ctx.stroke();

    // Голова чиби.
    ctx.fillStyle = unit.color || colors.body;
    ctx.beginPath();
    ctx.arc(x, headY, headRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.beginPath();
    ctx.arc(x - headRadius * 0.32, headY - headRadius * 0.12, Math.max(0.8, headRadius * 0.18), 0, Math.PI * 2);
    ctx.arc(x + headRadius * 0.32, headY - headRadius * 0.12, Math.max(0.8, headRadius * 0.18), 0, Math.PI * 2);
    ctx.fill();

    if (unit.isHero) {
      ctx.fillStyle = '#ffd34d';
      this.star(ctx, x, headY - headRadius - 5, Math.max(3, headRadius * 0.7), 5);
    }

    if (unit.stunTimer > 0) {
      ctx.strokeStyle = '#ffd34d';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, bodyCenter, bodyWidth * 0.95, 0, Math.PI * 2);
      ctx.stroke();
    } else if (unit.slowTimer > 0) {
      ctx.strokeStyle = 'rgba(139, 216, 255, 0.9)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, bodyCenter, bodyWidth * 0.95, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();

    const barWidth = Math.max(14, bodyWidth * 1.8);
    this.drawBar(
      ctx,
      clamp(x, barWidth / 2 + 2, this.width - barWidth / 2 - 2),
      headY - headRadius - (unit.isHero ? 12 : 8),
      barWidth,
      unit.hp / unit.maxHp,
      unit.team,
      3,
    );
  }

  drawBuilding(ctx, building) {
    if (this.drawBuildingSprite(ctx, building)) return;
    this.noteFallback(building);

    const { x, y } = this.worldToScreen(building.x, building.y);
    const tile = this.tile;
    const colors = TEAM_COLORS[building.team] || TEAM_COLORS.player;
    const width = Math.max(10, building.radius * tile * 1.6);
    const height = clamp(building.height * tile * 0.55, 10, 32);

    ctx.save();
    if (building.deployTimer > 0) ctx.globalAlpha = 0.5;

    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.ellipse(x, y + 2, Math.max(5, building.shadowRadius * tile), Math.max(2, width * 0.24), 0, 0, Math.PI * 2);
    ctx.fill();

    // Основание.
    ctx.fillStyle = building.color || colors.body;
    ctx.strokeStyle = colors.edge;
    ctx.lineWidth = 1.5;
    this.roundRect(ctx, x - width / 2, y - height * 0.55, width, height * 0.62, 3);
    ctx.fill();
    ctx.stroke();

    // Крыша/мачта.
    ctx.fillStyle = colors.body;
    ctx.beginPath();
    ctx.moveTo(x - width * 0.58, y - height * 0.52);
    ctx.lineTo(x, y - height * 1.02);
    ctx.lineTo(x + width * 0.58, y - height * 0.52);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (building.generate) {
      const pulse = 0.65 + Math.sin(performance.now() / 260) * 0.2;
      ctx.fillStyle = `rgba(255, 211, 77, ${pulse})`;
      ctx.beginPath();
      ctx.arc(x, y - height * 0.25, Math.max(2.5, width * 0.18), 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.beginPath();
      ctx.arc(x, y - height * 0.56, Math.max(1.5, width * 0.1), 0, Math.PI * 2);
      ctx.fill();
    }

    if (building.stunTimer > 0) {
      ctx.strokeStyle = '#ffd34d';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y - height * 0.35, width * 0.8, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();

    const barWidth = Math.max(18, width * 1.4);
    this.drawBar(
      ctx,
      clamp(x, barWidth / 2 + 2, this.width - barWidth / 2 - 2),
      y - height * 1.1 - 8,
      barWidth,
      building.hp / building.maxHp,
      building.team,
      3,
    );
  }

  drawBar(ctx, x, y, width, ratio, team, height) {
    const clamped = clamp(ratio, 0, 1);
    const colors = TEAM_COLORS[team] || TEAM_COLORS.player;

    // Тёмная подложка + светлый контур: бар не тонет в фоне.
    ctx.fillStyle = 'rgba(2, 8, 11, 0.82)';
    ctx.fillRect(x - width / 2 - 1.5, y - 1.5, width + 3, height + 3);
    ctx.fillStyle = 'rgba(185, 255, 242, 0.22)';
    ctx.fillRect(x - width / 2 - 1, y - 1, width + 2, 1);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.62)';
    ctx.fillRect(x - width / 2, y, width, height);

    ctx.fillStyle = colors.bar;
    ctx.fillRect(x - width / 2, y, width * clamped, height);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.32)';
    ctx.fillRect(x - width / 2, y, width * clamped, Math.max(1, height * 0.34));

    // Засечка 50%: форма, а не только цвет.
    ctx.fillStyle = 'rgba(2, 8, 11, 0.55)';
    ctx.fillRect(x - width / 2 + width * 0.5, y, 1, height);

    if (clamped <= 0.3) {
      ctx.fillStyle = 'rgba(255, 201, 60, 0.85)';
      ctx.fillRect(x - width / 2, y + height - 1, width * clamped, 1);
    }
  }

  star(ctx, x, y, radius, points) {
    ctx.beginPath();
    for (let i = 0; i < points * 2; i += 1) {
      const r = i % 2 === 0 ? radius : radius * 0.45;
      const angle = (Math.PI / points) * i - Math.PI / 2;
      const px = x + Math.cos(angle) * r;
      const py = y + Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }

  roundRect(ctx, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + width, y, x + width, y + height, r);
    ctx.arcTo(x + width, y + height, x, y + height, r);
    ctx.arcTo(x, y + height, x, y, r);
    ctx.arcTo(x, y, x + width, y, r);
    ctx.closePath();
  }
}
