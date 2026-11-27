/**
 * Процедурный фон арены CHIB Arena.
 *
 * Модуль ничего не знает о правилах боя: получает размеры поля и рисует
 * стадион в двух слоях.
 *
 *  1. Статический слой — один раз на resize в offscreen-canvas:
 *     тёмный неоновый пол, сетка, трибуны, LED-борта, река и мосты,
 *     боковые экраны, виньетка.
 *  2. Анимированный слой — 3–5 прожекторов, пульс реки и бортов,
 *     редкие огни трибун. Рисуется каждый кадр, но только лёгкими
 *     drawImage/линиями, без создания градиентов и фильтров.
 *
 * Фон всегда рисуется до юнитов, башен, HP-баров и зон деплоя, поэтому
 * не перекрывает игровую информацию. При отсутствии DOM модуль молча
 * отключается: рендерер продолжает работать с заливкой по умолчанию.
 */

const TAU = Math.PI * 2;

const NEON = Object.freeze({
  cyan: '124, 247, 228',
  teal: '47, 182, 176',
  gold: '255, 201, 60',
  rust: '255, 138, 76',
});

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function rgba(rgb, alpha) {
  return `rgba(${rgb}, ${clamp(alpha, 0, 1)})`;
}

/** Детерминированный PRNG: трибуны выглядят одинаково между кадрами. */
function makeRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function hasDocument() {
  return typeof document !== 'undefined' && Boolean(document.createElement);
}

export class ArenaBackground {
  constructor({ reducedMotion = null } = {}) {
    this.staticLayer = null;
    this.width = 0;
    this.height = 0;
    this.tile = 20;
    this.dpr = 1;
    this.arena = null;
    this.layout = null;
    this.reducedMotion =
      reducedMotion !== null
        ? Boolean(reducedMotion)
        : typeof matchMedia === 'function'
          ? matchMedia('(prefers-reduced-motion: reduce)').matches
          : false;

    this.beamCyan = null;
    this.beamWarm = null;
    this.glowCyan = null;
    this.glowWarm = null;
    this.bankGlow = null;
    this.twinkles = [];
    this.screenRects = [];
    this.river = null;
    this.bridges = [];

    if (typeof matchMedia === 'function') {
      const query = matchMedia('(prefers-reduced-motion: reduce)');
      query.addEventListener?.('change', (event) => {
        this.reducedMotion = Boolean(event.matches);
      });
    }
  }

  /**
   * Пересобирает статический слой. Вызывается из renderer.resize().
   * Возвращает false, если Canvas недоступен (например, в Node).
   */
  resize({ width, height, tile = 20, arena = null, dpr = 1 } = {}) {
    if (!hasDocument() || !width || !height) return false;

    const nextDpr = clamp(Number(dpr) || 1, 1, 2.5);
    const same =
      this.staticLayer &&
      this.width === width &&
      this.height === height &&
      this.tile === tile &&
      this.dpr === nextDpr &&
      this.arena === arena;
    if (same) return true;

    this.width = width;
    this.height = height;
    this.tile = tile;
    this.dpr = nextDpr;
    this.arena = arena;

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * nextDpr));
    canvas.height = Math.max(1, Math.round(height * nextDpr));
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;

    ctx.setTransform(nextDpr, 0, 0, nextDpr, 0, 0);
    this.staticLayer = { canvas, ctx };
    this.renderStatic(ctx);

    this.buildAnimatedAssets();
    return true;
  }

  /** Рисует фон. timeSeconds — общее время в секундах (performance.now()/1000). */
  draw(ctx, timeSeconds = 0) {
    if (!this.staticLayer) return false;

    const layer = this.staticLayer.canvas;
    ctx.drawImage(layer, 0, 0, layer.width, layer.height, 0, 0, this.width, this.height);
    this.drawAnimated(ctx, this.reducedMotion ? 0 : timeSeconds);
    return true;
  }

  // ---------------------------------------------------------------- static

  renderStatic(ctx) {
    const w = this.width;
    const h = this.height;
    const tile = this.tile;
    const arena = this.arena || { width: 32, height: 18, riverX: 16, riverWidth: 1, bridges: [] };

    this.layout = {
      w,
      h,
      tile,
      standBand: clamp(tile * 0.7, 12, 17),
      riverX: (arena.riverX ?? 16) * tile,
      riverWidth: Math.max(tile * 0.7, (arena.riverWidth ?? 1) * tile),
      sideRail: clamp(tile * 0.44, 7, 11),
    };

    const floor = ctx.createLinearGradient(0, 0, 0, h);
    floor.addColorStop(0, '#071820');
    floor.addColorStop(0.45, '#0a2229');
    floor.addColorStop(0.72, '#091b23');
    floor.addColorStop(1, '#050f15');
    ctx.fillStyle = floor;
    ctx.fillRect(0, 0, w, h);

    // Домашняя и гостевая половины: едва заметный цветовой код.
    const left = ctx.createRadialGradient(w * 0.2, h * 0.48, 0, w * 0.2, h * 0.48, w * 0.55);
    left.addColorStop(0, rgba(NEON.teal, 0.2));
    left.addColorStop(0.55, rgba(NEON.teal, 0.065));
    left.addColorStop(1, rgba(NEON.teal, 0));
    ctx.fillStyle = left;
    ctx.fillRect(0, 0, w, h);

    const right = ctx.createRadialGradient(w * 0.8, h * 0.52, 0, w * 0.8, h * 0.52, w * 0.55);
    right.addColorStop(0, rgba(NEON.rust, 0.17));
    right.addColorStop(0.55, rgba(NEON.rust, 0.055));
    right.addColorStop(1, rgba(NEON.rust, 0));
    ctx.fillStyle = right;
    ctx.fillRect(0, 0, w, h);

    this.drawCourtLines(ctx);
    this.drawKeyArcs(ctx);
    this.drawStands(ctx);
    this.drawRiver(ctx);
    this.drawBridges(ctx);
    this.drawPerimeterScreens(ctx);
    this.drawVignette(ctx);
  }

  drawCourtLines(ctx) {
    const { w, h, tile } = this.layout;

    ctx.save();
    ctx.lineWidth = 1;

    for (let x = 0; x <= w / tile; x += 1) {
      if (x % 2 !== 0) continue;
      ctx.strokeStyle = rgba(NEON.cyan, x === 16 ? 0.1 : 0.045);
      ctx.beginPath();
      ctx.moveTo(x * tile + 0.5, 0);
      ctx.lineTo(x * tile + 0.5, h);
      ctx.stroke();
    }
    for (let y = 0; y <= h / tile; y += 1) {
      if (y % 2 !== 0) continue;
      ctx.strokeStyle = rgba(NEON.cyan, 0.045);
      ctx.beginPath();
      ctx.moveTo(0, y * tile + 0.5);
      ctx.lineTo(w, y * tile + 0.5);
      ctx.stroke();
    }

    // Спортивная разметка: центральный круг и поперечные засечки.
    ctx.strokeStyle = rgba(NEON.gold, 0.13);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, tile * 2.3, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = rgba(NEON.cyan, 0.1);
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, tile * 0.75, 0, TAU);
    ctx.stroke();

    // Угловые шевроны — простая «арена-графика» без текста.
    const inset = tile * 0.7;
    const arm = tile * 0.9;
    ctx.strokeStyle = rgba(NEON.cyan, 0.18);
    ctx.lineWidth = 2;
    const corners = [
      [inset, inset, 1, 1],
      [w - inset, inset, -1, 1],
      [inset, h - inset, 1, -1],
      [w - inset, h - inset, -1, -1],
    ];
    for (const [x, y, sx, sy] of corners) {
      ctx.beginPath();
      ctx.moveTo(x, y + sy * arm);
      ctx.lineTo(x, y);
      ctx.lineTo(x + sx * arm, y);
      ctx.stroke();
    }

    // Соль-крапинки, статичные.
    const rng = makeRng(0xc41b);
    for (let i = 0; i < 46; i += 1) {
      const x = rng() * w;
      const y = rng() * h;
      const a = 0.035 + rng() * 0.04;
      ctx.fillStyle = rgba(NEON.cyan, a);
      ctx.fillRect(x, y, rng() > 0.7 ? 2 : 1, 1);
    }
    ctx.restore();
  }

  drawKeyArcs(ctx) {
    const { w, h, tile } = this.layout;
    const midY = h / 2;

    ctx.save();
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 7]);
    ctx.strokeStyle = rgba(NEON.teal, 0.28);
    ctx.beginPath();
    ctx.arc(tile * 5.5, midY, tile * 3.15, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = rgba(NEON.rust, 0.24);
    ctx.beginPath();
    ctx.arc(w - tile * 5.5, midY, tile * 3.15, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  drawStands(ctx) {
    const { w, h, tile, standBand } = this.layout;
    const rng = makeRng(0x51a7);

    const drawBand = (top) => {
      const y0 = top ? 0 : h - standBand;
      const gradient = ctx.createLinearGradient(0, y0, 0, y0 + standBand);
      if (top) {
        gradient.addColorStop(0, '#050c11');
        gradient.addColorStop(1, '#0a1a20');
      } else {
        gradient.addColorStop(0, '#0a1a20');
        gradient.addColorStop(1, '#050c11');
      }
      ctx.fillStyle = gradient;
      ctx.fillRect(0, y0, w, standBand);

      // Силуэты зрителей: голова + плечи, два ряда. Тёмные, но с rim-светом,
      // чтобы трибуна читалась как трибуна, а не как пустая полоса.
      const row1 = top ? y0 + standBand * 0.34 : y0 + standBand * 0.66;
      const row2 = top ? y0 + standBand * 0.66 : y0 + standBand * 0.34;
      const drawCrowdRow = (rowY, step, radius, shoulderW, alpha, rimAlpha) => {
        ctx.fillStyle = `rgba(1, 5, 7, ${alpha})`;
        for (let x = 4; x < w - 3; x += step) {
          const jitter = (rng() - 0.5) * 2.2;
          const px = x + jitter;
          ctx.beginPath();
          ctx.arc(px, rowY, radius + rng() * 0.8, 0, TAU);
          ctx.fill();
          ctx.fillRect(px - shoulderW / 2, rowY + radius * 0.7, shoulderW, 2.2);
          if (((x / step) | 0) % 4 === 0) {
            ctx.fillStyle = rgba(NEON.cyan, rimAlpha);
            ctx.fillRect(px - radius, rowY - radius - 0.6, radius * 2, 0.8);
            ctx.fillStyle = `rgba(1, 5, 7, ${alpha})`;
          }
        }
      };
      drawCrowdRow(row1, 7, 2.2, 5.2, 0.94, 0.2);
      drawCrowdRow(row2, 9, 1.8, 4.2, 0.84, 0.14);

      // LED-борт по внутренней кромке трибуны.
      const ribbonY = top ? y0 + standBand - 3 : y0 + 1;
      ctx.fillStyle = '#021014';
      ctx.fillRect(0, ribbonY, w, 3);
      for (let x = 0; x < w; x += 8) {
        const phase = Math.floor(x / 8) % 7;
        const color =
          phase === 0 ? NEON.gold : phase === 2 || phase === 5 ? NEON.rust : NEON.cyan;
        ctx.fillStyle = rgba(color, 0.42 + (phase === 0 ? 0.18 : 0));
        ctx.fillRect(x + 1, ribbonY + 0.6, 5.2, 1.5);
      }

      // Пара тусклых огней в толпе.
      for (let i = 0; i < 8; i += 1) {
        const x = (i + 0.5) * (w / 8) + (rng() - 0.5) * 12;
        const y = top ? y0 + standBand * 0.52 : y0 + standBand * 0.48;
        ctx.fillStyle = rgba(i % 3 === 0 ? NEON.gold : NEON.cyan, 0.22);
        ctx.fillRect(x, y, 1.3, 1.3);
      }

      // Тонкий неоновый кант.
      ctx.fillStyle = rgba(NEON.cyan, 0.16);
      ctx.fillRect(0, top ? standBand - 0.6 : y0 + standBand - 0.6, w, 0.6);
    };

    drawBand(true);
    drawBand(false);
  }

  drawRiver(ctx) {
    const { w, h, tile, riverX, riverWidth } = this.layout;
    const half = riverWidth / 2;
    const left = riverX - half;
    const right = riverX + half;

    // Внешнее свечение берегов.
    const bankGlow = ctx.createLinearGradient(left - tile * 0.7, 0, right + tile * 0.7, 0);
    bankGlow.addColorStop(0, rgba(NEON.cyan, 0));
    bankGlow.addColorStop(0.32, rgba(NEON.cyan, 0.14));
    bankGlow.addColorStop(0.5, rgba(NEON.teal, 0.06));
    bankGlow.addColorStop(0.68, rgba(NEON.cyan, 0.14));
    bankGlow.addColorStop(1, rgba(NEON.cyan, 0));
    ctx.fillStyle = bankGlow;
    ctx.fillRect(left - tile * 0.7, 0, riverWidth + tile * 1.4, h);

    // Тёмная вода.
    const water = ctx.createLinearGradient(left, 0, right, 0);
    water.addColorStop(0, '#03141c');
    water.addColorStop(0.3, '#062732');
    water.addColorStop(0.5, '#083542');
    water.addColorStop(0.7, '#062732');
    water.addColorStop(1, '#03141c');
    ctx.fillStyle = water;
    ctx.fillRect(left, 0, riverWidth, h);

    // Глубинные полосы.
    ctx.save();
    ctx.globalAlpha = 0.3;
    for (let i = 0; i < 5; i += 1) {
      const x = left + ((i + 0.5) / 5) * riverWidth;
      ctx.strokeStyle = rgba(NEON.teal, i % 2 === 0 ? 0.5 : 0.25);
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      for (let y = 0; y <= h; y += 24) {
        ctx.lineTo(x + Math.sin(y * 0.035 + i) * 1.4, y);
      }
      ctx.stroke();
    }
    ctx.restore();

    // Яркие берега + пунктир энергии.
    ctx.fillStyle = rgba(NEON.cyan, 0.5);
    ctx.fillRect(left - 1, 0, 1.6, h);
    ctx.fillRect(right - 0.6, 0, 1.6, h);
    ctx.fillStyle = rgba(NEON.cyan, 0.09);
    ctx.fillRect(left - 5, 0, 5, h);
    ctx.fillRect(right, 0, 5, h);

    // Ромбы-маркеры на воде.
    ctx.fillStyle = rgba(NEON.gold, 0.25);
    for (let y = tile * 2; y < h; y += tile * 4.5) {
      ctx.beginPath();
      ctx.moveTo(riverX, y - 2.4);
      ctx.lineTo(riverX + 1.8, y);
      ctx.lineTo(riverX, y + 2.4);
      ctx.lineTo(riverX - 1.8, y);
      ctx.closePath();
      ctx.fill();
    }

    this.river = { left, right, center: riverX, width: riverWidth };
  }

  drawBridges(ctx) {
    const { tile } = this.layout;
    const bridges = this.arena?.bridges || [];
    this.bridges = [];

    for (const bridge of bridges) {
      const bx = bridge.x * tile;
      const by = bridge.y * tile;
      const bw = Math.max(tile * 1.1, (bridge.width || 1.1) * tile);
      const bh = Math.max(tile * 1.7, (bridge.height || 1.9) * tile);
      const x0 = bx - bw / 2;
      const y0 = by - bh / 2;

      this.bridges.push({ x: bx, y: by, w: bw, h: bh });

      // Свечение под мостом.
      ctx.fillStyle = rgba(NEON.gold, 0.08);
      ctx.fillRect(x0 - 6, y0 - 4, bw + 12, bh + 8);

      // Настил.
      const deck = ctx.createLinearGradient(x0, 0, x0 + bw, 0);
      deck.addColorStop(0, '#14262c');
      deck.addColorStop(0.22, '#20383d');
      deck.addColorStop(0.5, '#29454a');
      deck.addColorStop(0.78, '#20383d');
      deck.addColorStop(1, '#14262c');
      ctx.fillStyle = deck;
      ctx.fillRect(x0, y0, bw, bh);

      // Поперечные планки.
      ctx.strokeStyle = 'rgba(4, 12, 15, 0.55)';
      ctx.lineWidth = 1;
      for (let x = x0 + 3; x < x0 + bw; x += 4) {
        ctx.beginPath();
        ctx.moveTo(x, y0 + 2);
        ctx.lineTo(x, y0 + bh - 2);
        ctx.stroke();
      }

      // Перила и неоновая кромка.
      ctx.fillStyle = rgba(NEON.gold, 0.55);
      ctx.fillRect(x0, y0, bw, 2);
      ctx.fillRect(x0, y0 + bh - 2, bw, 2);
      ctx.fillStyle = rgba(NEON.cyan, 0.26);
      ctx.fillRect(x0 + 2, y0 + 3, 1.4, bh - 6);
      ctx.fillRect(x0 + bw - 3.4, y0 + 3, 1.4, bh - 6);

      // Шевроны входа на мост.
      ctx.fillStyle = rgba(NEON.cyan, 0.38);
      for (const side of [-1, 1]) {
        const cx = side < 0 ? x0 + bw * 0.24 : x0 + bw * 0.76;
        ctx.beginPath();
        ctx.moveTo(cx - side * 3, by - 5);
        ctx.lineTo(cx + side * 1.5, by);
        ctx.lineTo(cx - side * 3, by + 5);
        ctx.closePath();
        ctx.fill();
      }

      // Блик на настиле.
      ctx.fillStyle = 'rgba(247, 241, 227, 0.055)';
      ctx.fillRect(x0 + 2, y0 + 4, bw - 4, 3);
    }
  }

  drawPerimeterScreens(ctx) {
    const { w, h, sideRail } = this.layout;
    this.screenRects = [];

    const drawRail = (x, color, flip) => {
      const gradient = ctx.createLinearGradient(x, 0, x + sideRail, 0);
      gradient.addColorStop(0, '#050d12');
      gradient.addColorStop(0.55, '#0a1b21');
      gradient.addColorStop(1, '#050d12');
      ctx.fillStyle = gradient;
      ctx.fillRect(x, 0, sideRail, h);

      ctx.fillStyle = rgba(color, 0.18);
      ctx.fillRect(flip ? x : x + sideRail - 1.2, 0, 1.2, h);

      // Сегменты LED-экрана.
      for (let y = 10; y < h - 10; y += 13) {
        const strong = ((y / 13) | 0) % 4 === 0;
        ctx.fillStyle = rgba(strong ? NEON.gold : color, strong ? 0.6 : 0.32);
        ctx.fillRect(x + sideRail * 0.3, y, sideRail * 0.4, 5.5);
      }
      this.screenRects.push({ x, w: sideRail, color, flip });
    };

    drawRail(0, NEON.cyan, false);
    drawRail(w - sideRail, NEON.rust, true);
  }

  drawVignette(ctx) {
    const { w, h } = this.layout;
    const vignette = ctx.createRadialGradient(
      w * 0.5,
      h * 0.47,
      Math.min(w, h) * 0.22,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.7,
    );
    vignette.addColorStop(0, 'rgba(2, 8, 11, 0.05)');
    vignette.addColorStop(0.58, 'rgba(2, 8, 11, 0.12)');
    vignette.addColorStop(1, 'rgba(1, 5, 8, 0.68)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, w, h);

    // Мягкое затемнение центра, чтобы спрайты и HP-бары не спорили с фоном.
    const center = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w * 0.42);
    center.addColorStop(0, 'rgba(2, 9, 12, 0.09)');
    center.addColorStop(1, 'rgba(2, 9, 12, 0)');
    ctx.fillStyle = center;
    ctx.fillRect(0, 0, w, h);

    // Рамка арены.
    ctx.strokeStyle = rgba(NEON.cyan, 0.18);
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
  }

  // --------------------------------------------------------------- animated

  buildAnimatedAssets() {
    this.beamCyan = this.makeBeam(NEON.cyan);
    this.beamWarm = this.makeBeam(NEON.rust);
    this.glowCyan = this.makeGlow(NEON.teal);
    this.glowWarm = this.makeGlow(NEON.rust);
    this.bankGlow = this.makeBankGlow(NEON.cyan);

    const rng = makeRng(0x77aa);
    this.twinkles = [];
    const { w, h, standBand } = this.layout;
    for (let i = 0; i < 18; i += 1) {
      const top = i % 2 === 0;
      this.twinkles.push({
        x: (i + 0.35) * (w / 18) + (rng() - 0.5) * 8,
        y: top ? standBand * (0.3 + rng() * 0.5) : h - standBand * (0.3 + rng() * 0.5),
        phase: rng() * TAU,
        speed: 0.7 + rng() * 0.9,
        color: i % 5 === 0 ? NEON.gold : i % 3 === 0 ? NEON.rust : NEON.cyan,
      });
    }
  }

  makeBeam(rgb) {
    const canvas = document.createElement('canvas');
    canvas.width = 192;
    canvas.height = 320;
    const ctx = canvas.getContext('2d');
    if (!ctx) return canvas;

    const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
    gradient.addColorStop(0, rgba(rgb, 0.34));
    gradient.addColorStop(0.45, rgba(rgb, 0.12));
    gradient.addColorStop(0.8, rgba(rgb, 0.03));
    gradient.addColorStop(1, rgba(rgb, 0));
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.moveTo(canvas.width / 2, 0);
    ctx.lineTo(canvas.width, canvas.height);
    ctx.lineTo(0, canvas.height);
    ctx.closePath();
    ctx.fill();
    return canvas;
  }

  makeGlow(rgb) {
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 96;
    const ctx = canvas.getContext('2d');
    if (!ctx) return canvas;

    const gradient = ctx.createRadialGradient(80, 48, 2, 80, 48, 78);
    gradient.addColorStop(0, rgba(rgb, 0.55));
    gradient.addColorStop(0.5, rgba(rgb, 0.18));
    gradient.addColorStop(1, rgba(rgb, 0));
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    return canvas;
  }

  /** Горизонтальное свечение берегов: готовим один раз, тянем по высоте. */
  makeBankGlow(rgb) {
    const canvas = document.createElement('canvas');
    canvas.width = 96;
    canvas.height = 8;
    const ctx = canvas.getContext('2d');
    if (!ctx) return canvas;

    const gradient = ctx.createLinearGradient(0, 0, canvas.width, 0);
    gradient.addColorStop(0, rgba(rgb, 0));
    gradient.addColorStop(0.22, rgba(rgb, 0.5));
    gradient.addColorStop(0.5, rgba(rgb, 0.08));
    gradient.addColorStop(0.78, rgba(rgb, 0.5));
    gradient.addColorStop(1, rgba(rgb, 0));
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    return canvas;
  }

  drawBeam(ctx, image, x, y, angle, alpha, scale = 1) {
    if (!image) return;
    const w = image.width * scale;
    const h = image.height * scale;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.globalAlpha = alpha;
    ctx.drawImage(image, -w / 2, 0, w, h);
    ctx.restore();
  }

  drawAnimated(ctx, t) {
    const { w, h, tile, standBand } = this.layout;
    const time = t || 0;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Прожекторы: 4 луча, очень медленный ход.
    const sway = Math.sin(time * 0.22) * 0.09;
    const pulse = 0.86 + Math.sin(time * 0.85) * 0.14;
    this.drawBeam(ctx, this.beamCyan, w * 0.13, -8, 0.34 + sway, 0.24 * pulse, 1.18);
    this.drawBeam(ctx, this.beamWarm, w * 0.87, -8, -0.34 - sway * 0.85, 0.22 * pulse, 1.18);
    this.drawBeam(ctx, this.beamCyan, w * 0.05, h + 8, -0.22 - sway * 0.6, 0.1 * pulse, 0.9);
    this.drawBeam(ctx, this.beamWarm, w * 0.95, h + 8, 0.22 + sway * 0.6, 0.09 * pulse, 0.9);

    // Пятна света на полу у верхней и нижней линии.
    const glow = 0.1 + Math.sin(time * 0.9) * 0.035;
    ctx.globalAlpha = glow;
    ctx.drawImage(this.glowCyan, w * 0.2 - 80, h * 0.15 - 24, 160, 96);
    ctx.drawImage(this.glowWarm, w * 0.8 - 80, h * 0.15 - 24, 160, 96);
    ctx.drawImage(this.glowCyan, w * 0.2 - 80, h * 0.78 - 24, 160, 96);
    ctx.drawImage(this.glowWarm, w * 0.8 - 80, h * 0.78 - 24, 160, 96);

    // Пульс реки у берегов.
    if (this.river && this.bankGlow) {
      ctx.globalAlpha = 0.16 + Math.sin(time * 1.1) * 0.05;
      ctx.drawImage(
        this.bankGlow,
        this.river.left - 18,
        0,
        this.river.width + 36,
        h,
      );
    }

    ctx.restore();

    // Энергия реки: пунктир, бегущий по течению.
    if (this.river) {
      ctx.save();
      ctx.strokeStyle = rgba(NEON.cyan, 0.3);
      ctx.lineWidth = 1;
      ctx.setLineDash([9, 15]);
      ctx.lineDashOffset = -(time * 14) % 24;
      for (const x of [this.river.left + 3.2, this.river.right - 3.2]) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Световая волна по LED-бортам и боковым экранам.
    const sweep = ((time * 46) % (w + 160)) - 80;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const y of [standBand - 3, h - standBand + 1]) {
      ctx.fillStyle = rgba(NEON.cyan, 0.11);
      ctx.fillRect(sweep, y, 64, 2.2);
    }
    for (const screen of this.screenRects) {
      const sy = ((time * 28 + (screen.flip ? 80 : 0)) % (h + 80)) - 40;
      ctx.fillStyle = rgba(screen.color, 0.14);
      ctx.fillRect(screen.x + screen.w * 0.25, sy, screen.w * 0.5, 12);
    }
    ctx.restore();

    // Огни трибун.
    for (const dot of this.twinkles) {
      const alpha = 0.1 + (0.5 + 0.5 * Math.sin(time * dot.speed + dot.phase)) * 0.28;
      ctx.fillStyle = rgba(dot.color, alpha);
      ctx.fillRect(dot.x, dot.y, 1.6, 1.6);
    }

    // Пульс настила мостов.
    for (const bridge of this.bridges) {
      const a = 0.25 + (0.5 + 0.5 * Math.sin(time * 1.4 + bridge.y * 0.05)) * 0.22;
      ctx.fillStyle = rgba(NEON.gold, a * 0.35);
      ctx.fillRect(bridge.x - bridge.w / 2, bridge.y - bridge.h / 2, bridge.w, 1.2);
    }

    // Лёгкая тряска света на рамке — не больше 2 px, без теней.
    if (!this.reducedMotion) {
      const frameAlpha = 0.05 + (0.5 + 0.5 * Math.sin(time * 0.7)) * 0.05;
      ctx.strokeStyle = rgba(NEON.cyan, frameAlpha);
      ctx.lineWidth = 1;
      ctx.strokeRect(1.5, 1.5, w - 3, h - 3);
    }

    // Верхняя/нижняя кромка для читаемости HUD-зоны.
    ctx.fillStyle = 'rgba(2, 8, 11, 0.18)';
    ctx.fillRect(0, 0, w, 1);
    ctx.fillRect(0, h - 1, w, 1);
  }
}
