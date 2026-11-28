/**
 * Runtime-слой чиби-спрайтов.
 *
 * Загружает только PNG-атласы из assets/sprites/chibi/ по компактному
 * runtime-манифесту. Если манифест или отдельный PNG недоступны, библиотека
 * не бросает исключение: конкретный id просто остаётся без спрайта, и
 * рендерер рисует для него прежние примитивы.
 *
 * Модуль не знает о бое, уроне и таймингах: он отдаёт кадр атласа и
 * нормализованные клипы, а решение «что играть» принимает SpriteAnimator.
 */
export const DEFAULT_SPRITE_MANIFEST = 'assets/sprites/chibi/manifest.json';
export const REQUIRED_CLIPS = Object.freeze([
  'idle',
  'walk',
  'attack',
  'hit',
  'death',
  'win',
]);

const MOVE_EPSILON = 0.008;
const WALK_HOLD = 0.18;
const GHOST_FADE = 0.15;

function resolveUrl(path, baseUrl) {
  if (!path) return path;
  try {
    const base =
      baseUrl || (typeof document !== 'undefined' ? document.baseURI : undefined);
    return base ? new URL(path, base).href : path;
  } catch {
    return path;
  }
}

function positiveNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

function positiveInteger(value) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
}

function makeClip(raw) {
  if (!raw || typeof raw.name !== 'string' || !raw.name) return null;
  const row = Number.isInteger(raw.row) ? raw.row : 0;
  const frames = positiveInteger(raw.frames);
  const duration = positiveNumber(raw.duration);
  if (!frames || !duration || row < 0) return null;

  return {
    name: raw.name,
    row,
    col: Number.isInteger(raw.col) && raw.col >= 0 ? raw.col : 0,
    frames,
    duration,
    loop: raw.loop !== false,
    impact: Number.isFinite(raw.impact) ? raw.impact : null,
    alias: typeof raw.alias === 'string' && raw.alias ? raw.alias : null,
  };
}

/**
 * Принимает и компактный runtime-манифест (clips[].row), и исходный
 * assets/models/chibi/manifest.json (sprites.rowOrder + clipFrames + clips).
 * Это позволяет позже переключить путь без переписывания загрузчика.
 */
export function parseSpriteManifest(raw, manifestUrl = '') {
  const errors = [];
  const assets = new Map();

  if (!raw || !Array.isArray(raw.assets)) {
    return { assets, errors: ['manifest.assets: ожидается непустой массив'] };
  }

  for (const entry of raw.assets) {
    if (!entry || typeof entry.id !== 'string' || !entry.id) {
      errors.push('asset без строкового id');
      continue;
    }

    const sprite = entry.sprites || entry.sprite || {};
    const frameW = positiveInteger(sprite.frameW ?? entry.frameW);
    const frameH = positiveInteger(sprite.frameH ?? entry.frameH);
    const columns = positiveInteger(sprite.columns ?? entry.columns);
    const rows = positiveInteger(sprite.rows ?? entry.rows);
    const file = typeof sprite.file === 'string' ? sprite.file : entry.file;
    const pivot = Array.isArray(sprite.pivot)
      ? sprite.pivot
      : Array.isArray(entry.pivot)
        ? entry.pivot
        : [frameW ? frameW / 2 : 0, frameH || 0];

    if (!frameW || !frameH || !columns || !rows || !file) {
      errors.push(`${entry.id}: неполные размеры кадра или путь к файлу`);
      continue;
    }

    const clips = new Map();

    if (Array.isArray(sprite.clips) && sprite.clips.length > 0) {
      for (const rawClip of sprite.clips) {
        const clip = makeClip(rawClip);
        if (clip) clips.set(clip.name, clip);
      }
    } else if (
      Array.isArray(entry.clips) &&
      entry.clips.some((clip) => Number.isInteger(clip?.row))
    ) {
      for (const rawClip of entry.clips) {
        const clip = makeClip(rawClip);
        if (clip) clips.set(clip.name, clip);
      }
    } else {
      const rowOrder = Array.isArray(sprite.rowOrder) ? sprite.rowOrder : [];
      const clipFrames =
        sprite.clipFrames && typeof sprite.clipFrames === 'object'
          ? sprite.clipFrames
          : {};
      const sourceClips = new Map(
        (Array.isArray(entry.clips) ? entry.clips : [])
          .filter((clip) => clip && typeof clip.name === 'string')
          .map((clip) => [clip.name, clip]),
      );

      rowOrder.forEach((name, row) => {
        const source = sourceClips.get(name);
        const frames = positiveInteger(clipFrames[name] ?? source?.sourceFrames);
        if (!frames) return;
        const clip = makeClip({
          name,
          row,
          frames,
          duration: source?.duration ?? frames / 8,
          loop: source?.loop ?? (name === 'idle' || name === 'walk'),
          impact: source?.impact,
        });
        if (clip) clips.set(name, clip);
      });

      // Алиасы зданий (walk/win → idle) в rowOrder отсутствуют.
      for (const [name, source] of sourceClips) {
        if (clips.has(name) || !source.alias) continue;
        const target = clips.get(source.alias);
        if (!target) continue;
        const clip = makeClip({
          ...target,
          name,
          duration: source.duration || target.duration,
          loop: source.loop ?? target.loop,
          alias: target.name,
        });
        if (clip) clips.set(name, clip);
      }
    }

    if (!clips.has('idle')) {
      const first = clips.values().next().value;
      if (first) clips.set('idle', { ...first, name: 'idle', loop: true });
    }
    if (clips.size === 0) {
      errors.push(`${entry.id}: в манифесте нет валидных клипов`);
      continue;
    }

    const pivotX = Number.isFinite(pivot[0]) ? pivot[0] : frameW / 2;
    const pivotY = Number.isFinite(pivot[1]) ? pivot[1] : frameH;

    // FX-атласы (снаряды заклинаний) адресуются отдельным блоком: слой,
    // привязка к земле и множитель размера относительно радиуса карты.
    const rawFx = sprite.fx && typeof sprite.fx === 'object'
      ? sprite.fx
      : entry.fx && typeof entry.fx === 'object'
        ? entry.fx
        : null;
    const fx = rawFx
      ? {
          anchor: rawFx.anchor === 'bottom' ? 'bottom' : 'center',
          layer: rawFx.layer === 'ground' ? 'ground' : 'overlay',
          loop: rawFx.loop === true,
          scale: positiveNumber(rawFx.scale) || 1,
        }
      : null;
    const portraitFrame = Number.isInteger(sprite.portraitFrame)
      ? Math.max(0, sprite.portraitFrame)
      : Number.isInteger(entry.portraitFrame)
        ? Math.max(0, entry.portraitFrame)
        : 0;

    assets.set(entry.id, {
      id: entry.id,
      kind: typeof entry.kind === 'string' ? entry.kind : 'character',
      height: positiveNumber(entry.height) || 1.4,
      frameW,
      frameH,
      columns,
      rows,
      pivot: [pivotX, pivotY],
      clips,
      fx,
      portraitFrame,
      file,
      url: resolveUrl(file, manifestUrl),
      atlasWidth: positiveInteger(sprite.atlasWidth ?? entry.atlasWidth) || frameW * columns,
      atlasHeight: positiveInteger(sprite.atlasHeight ?? entry.atlasHeight) || frameH * rows,
      image: null,
      ready: false,
      error: null,
    });
  }

  return { assets, errors };
}

function loadImageElement(url, timeoutMs) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    let settled = false;
    let timer = null;

    const finish = (error) => {
      if (settled) return;
      settled = true;
      if (timer !== null) clearTimeout(timer);
      image.onload = null;
      image.onerror = null;
      if (error) reject(error);
      else resolve(image);
    };

    if (timeoutMs > 0) {
      timer = setTimeout(() => finish(new Error(`timeout: ${url}`)), timeoutMs);
    }
    image.onload = () => finish(null);
    image.onerror = () => finish(new Error(`image error: ${url}`));
    image.decoding = 'async';
    image.src = url;
  });
}

export class SpriteLibrary {
  constructor({
    manifestUrl = DEFAULT_SPRITE_MANIFEST,
    baseUrl = null,
    // 12 атласов — около 3,4 МБ. На медленном мобильном канале загрузка может
    // идти дольше 5 с; меню её не ждёт, поэтому таймаут запасной, не блокирующий.
    timeout = 30000,
    fetchImpl = null,
    imageLoader = null,
  } = {}) {
    this.manifestUrl = resolveUrl(manifestUrl, baseUrl);
    this.timeout = timeout;
    this.fetchImpl =
      fetchImpl || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
    this.imageLoader = imageLoader || loadImageElement;
    this.assets = new Map();
    // Растёт с каждым загруженным атласом: HUD по нему понимает, что пора
    // перерисовать руку и заменить иконки на портреты без перезагрузки страницы.
    this.revision = 0;
    this.failures = [];
    this.errors = [];
    this.ok = false;
    this.error = null;
    this._loadPromise = null;
    this._portraits = new Map();
    this._alphaBounds = new Map();
  }

  load() {
    if (!this._loadPromise) this._loadPromise = this._load();
    return this._loadPromise;
  }

  async _load() {
    this.ok = false;
    this.error = null;

    if (!this.fetchImpl) {
      this.error = new Error('fetch недоступен');
      return this;
    }
    if (typeof Image === 'undefined') {
      this.error = new Error('Image недоступен (нет DOM)');
      return this;
    }

    let raw;
    try {
      const response = await this.fetchImpl(this.manifestUrl, { cache: 'no-cache' });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} для ${this.manifestUrl}`);
      }
      raw = await response.json();
    } catch (error) {
      this.error = error instanceof Error ? error : new Error(String(error));
      return this;
    }

    const parsed = parseSpriteManifest(raw, this.manifestUrl);
    this.errors = parsed.errors;

    await Promise.allSettled(
      Array.from(parsed.assets.values()).map(async (asset) => {
        try {
          asset.image = await this.imageLoader(asset.url, this.timeout);
          asset.ready = Boolean(asset.image);
          if (!asset.ready) throw new Error(`пустое изображение: ${asset.url}`);
          this.assets.set(asset.id, asset);
          this.revision += 1;
        } catch (error) {
          asset.error = error instanceof Error ? error.message : String(error);
          this.failures.push({ id: asset.id, url: asset.url, error: asset.error });
        }
      }),
    );

    this.ok = this.assets.size > 0;
    if (!this.ok) {
      this.error = new Error(
        `ни один спрайт не загружен (${this.failures.length} ошибок)`,
      );
    }
    return this;
  }

  has(id) {
    const asset = this.assets.get(id);
    return Boolean(asset && asset.ready && asset.image);
  }

  get(id) {
    return this.assets.get(id) || null;
  }

  ids() {
    return Array.from(this.assets.keys());
  }

  /**
   * Клип по имени: отсутствующий клип падает в idle, а у FX-атласа без idle —
   * в первый доступный клип. Алиасы (walk/win зданий) разворачиваются в цель.
   */
  clip(assetOrId, state = 'idle') {
    const asset =
      typeof assetOrId === 'string' ? this.get(assetOrId) : assetOrId;
    if (!asset) return null;

    let clip = asset.clips.get(state) || null;
    const seen = new Set();
    while (clip && clip.alias && !seen.has(clip.name)) {
      seen.add(clip.name);
      clip = asset.clips.get(clip.alias) || clip;
    }
    if (!clip) clip = asset.clips.get('idle') || null;
    if (!clip) clip = asset.clips.values().next().value || null;
    return clip;
  }

  /** Кадр атласа для состояния и времени клипа (секунды). */
  frameFor(assetOrId, state, time) {
    const asset =
      typeof assetOrId === 'string' ? this.get(assetOrId) : assetOrId;
    const clip = this.clip(asset, state);
    if (!asset || !clip) return null;

    const duration = Math.max(0.0001, clip.duration);
    const elapsed = Number.isFinite(time) ? Math.max(0, time) : 0;
    let index;
    if (clip.loop) {
      index = Math.floor((elapsed / duration) * clip.frames) % clip.frames;
    } else {
      index = Math.min(
        clip.frames - 1,
        Math.floor((elapsed / duration) * clip.frames),
      );
    }

    return {
      clip,
      index,
      sx: (clip.col + index) * asset.frameW,
      sy: clip.row * asset.frameH,
      sw: asset.frameW,
      sh: asset.frameH,
    };
  }

  /**
   * Кадр для портрета: idle у персонажей/зданий, fx у заклинаний.
   * portraitFrame из манифеста выбирает выразительный кадр FX (по умолчанию 0).
   */
  portraitFrameFor(asset) {
    if (!asset) return null;
    const clip =
      asset.clips.get('idle') ||
      asset.clips.get('fx') ||
      asset.clips.values().next().value ||
      null;
    if (!clip) return null;
    const index = Math.min(
      Math.max(0, Number.isInteger(asset.portraitFrame) ? asset.portraitFrame : 0),
      clip.frames - 1,
    );
    return {
      clip,
      index,
      sx: (clip.col + index) * asset.frameW,
      sy: clip.row * asset.frameH,
      sw: asset.frameW,
      sh: asset.frameH,
    };
  }

  /** Bounding box непрозрачных пикселей кадра: убирает пустые поля атласа. */
  alphaBounds(asset, frame) {
    if (typeof document === 'undefined' || !asset?.image) return null;
    const key = `${asset.id}:${frame.sx}:${frame.sy}`;
    if (this._alphaBounds.has(key)) return this._alphaBounds.get(key);

    try {
      const canvas = document.createElement('canvas');
      canvas.width = asset.frameW;
      canvas.height = asset.frameH;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return null;
      ctx.drawImage(
        asset.image,
        frame.sx,
        frame.sy,
        asset.frameW,
        asset.frameH,
        0,
        0,
        asset.frameW,
        asset.frameH,
      );
      const data = ctx.getImageData(0, 0, asset.frameW, asset.frameH).data;
      let minX = asset.frameW;
      let minY = asset.frameH;
      let maxX = -1;
      let maxY = -1;
      for (let y = 0; y < asset.frameH; y += 1) {
        for (let x = 0; x < asset.frameW; x += 1) {
          if (data[(y * asset.frameW + x) * 4 + 3] <= 8) continue;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
      const bounds =
        maxX < minX || maxY < minY
          ? null
          : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
      this._alphaBounds.set(key, bounds);
      return bounds;
    } catch {
      return null;
    }
  }

  /**
   * Кадр-портрет как data URL для HUD. Вне браузера возвращает null.
   * Кэшируется по id/размеру и не влияет на бой.
   */
  portraitDataUrl(id, size = 64) {
    const key = `${id}@${size}`;
    if (this._portraits.has(key)) return this._portraits.get(key);

    if (typeof document === 'undefined' || !this.has(id)) return null;

    const asset = this.get(id);
    const frame = this.portraitFrameFor(asset);
    if (!frame) return null;

    try {
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      const full = { x: 0, y: 0, w: asset.frameW, h: asset.frameH };
      const bounds = this.alphaBounds(asset, frame) || full;
      const pad = Math.max(1, Math.round(size * 0.06));
      const box = Math.max(1, size - pad * 2);
      const scale = Math.min(box / bounds.w, box / bounds.h);
      const drawW = Math.max(1, bounds.w * scale);
      const drawH = Math.max(1, bounds.h * scale);
      const dx = (size - drawW) / 2;
      const dy = (size - drawH) / 2;

      ctx.drawImage(
        asset.image,
        frame.sx + bounds.x,
        frame.sy + bounds.y,
        bounds.w,
        bounds.h,
        dx,
        dy,
        drawW,
        drawH,
      );
      const url = canvas.toDataURL('image/png');
      this._portraits.set(key, url);
      return url;
    } catch {
      return null;
    }
  }

  summary() {
    return {
      ok: this.ok,
      error: this.error ? String(this.error.message || this.error) : null,
      manifestUrl: this.manifestUrl,
      loaded: this.ids(),
      failures: this.failures.map((failure) => ({ ...failure })),
      errors: [...this.errors],
    };
  }
}

/**
 * Визуальные состояния актёров. Не читает и не меняет статы: на вход идут
 * только позиция, флаги события attack/hit и elapsed боя.
 */
export class SpriteAnimator {
  constructor(library = null) {
    this.library = library || null;
    this.battle = null;
    this.states = new Map();
    this.ghosts = [];
    this.celebrateTeam = null;
    this.celebrateStart = null;
  }

  setLibrary(library) {
    this.library = library || null;
    this.reset();
  }

  reset() {
    this.battle = null;
    this.states.clear();
    this.ghosts = [];
    this.celebrateTeam = null;
    this.celebrateStart = null;
  }

  beginFrame(battle, actors, { realNow = 0, celebrate = false } = {}) {
    if (!this.library) return;

    if (battle !== this.battle) {
      this.battle = battle;
      this.states.clear();
      this.ghosts = [];
      this.celebrateStart = null;
    }

    const elapsed = Number.isFinite(battle?.elapsed) ? battle.elapsed : 0;

    this.celebrateTeam = null;
    if (celebrate && battle?.ended && battle.result && !battle.result.draw) {
      this.celebrateTeam = battle.result.win ? 'player' : 'enemy';
      if (this.celebrateStart === null) this.celebrateStart = realNow;
    }

    const seen = new Set();

    for (const actor of actors) {
      if (!actor || actor.id == null) continue;
      seen.add(actor.id);

      const previous = this.states.get(actor.id) || {
        x: actor.x,
        y: actor.y,
        movedAt: Number.NEGATIVE_INFINITY,
        snapshot: null,
      };

      const dx = actor.x - previous.x;
      const dy = actor.y - previous.y;
      if (Math.hypot(dx, dy) > MOVE_EPSILON) previous.movedAt = elapsed;

      previous.x = actor.x;
      previous.y = actor.y;
      previous.snapshot = {
        id: actor.id,
        cardId: actor.cardId,
        team: actor.team,
        x: actor.x,
        y: actor.y,
        height: actor.height,
        shadowRadius: actor.shadowRadius,
        radius: actor.radius,
        movement: actor.movement,
        isHero: actor.isHero,
        isBuilding: actor.isBuilding,
        color: actor.color,
      };
      this.states.set(actor.id, previous);
    }

    // Юнит исчез из списка живых — доигрываем death как визуальный ghost.
    for (const [id, previous] of this.states) {
      if (seen.has(id)) continue;
      this.states.delete(id);

      const snapshot = previous.snapshot;
      if (!snapshot || !this.library.has(snapshot.cardId)) continue;
      const asset = this.library.get(snapshot.cardId);
      if (!asset || !asset.clips.has('death')) continue;

      this.ghosts.push({
        actor: snapshot,
        cardId: snapshot.cardId,
        startReal: realNow,
        duration: asset.clips.get('death').duration,
      });
    }

    this.ghosts = this.ghosts.filter(
      (ghost) => realNow - ghost.startReal < ghost.duration + GHOST_FADE,
    );
  }

  /** Состояние без учёта отсутствующих клипов: их подменит library.clip(). */
  stateFor(actor, elapsed) {
    if (!this.library || !actor || !this.library.has(actor.cardId)) return null;

    const asset = this.library.get(actor.cardId);
    const hit = asset.clips.has('hit') ? this.clipDuration(asset, 'hit') : 0;
    const attack = asset.clips.has('attack')
      ? this.clipDuration(asset, 'attack')
      : 0;
    const previous = this.states.get(actor.id);

    // Победа важнее последнего attack/hit: иначе на финальном кадре
    // победитель остаётся в боевой позе, а win-клип не успевает начаться.
    if (
      this.celebrateTeam &&
      actor.team === this.celebrateTeam &&
      asset.kind !== 'building' &&
      asset.clips.has('win')
    ) {
      return 'win';
    }

    if (
      hit > 0 &&
      Number.isFinite(actor.animHitAt) &&
      elapsed - actor.animHitAt >= 0 &&
      elapsed - actor.animHitAt < hit
    ) {
      return 'hit';
    }

    if (
      attack > 0 &&
      Number.isFinite(actor.animAttackAt) &&
      elapsed - actor.animAttackAt >= 0 &&
      elapsed - actor.animAttackAt < attack
    ) {
      return 'attack';
    }

    if (
      asset.kind !== 'building' &&
      asset.clips.has('walk') &&
      previous &&
      elapsed - previous.movedAt < WALK_HOLD
    ) {
      return 'walk';
    }

    return 'idle';
  }

  clipDuration(asset, name) {
    const clip = this.library?.clip(asset, name);
    return clip ? clip.duration : 0;
  }

  /** Время внутри клипа: событийные клипы — от метки, циклы — от elapsed. */
  timeFor(actor, state, elapsed, realNow) {
    if (state === 'attack' && Number.isFinite(actor.animAttackAt)) {
      return Math.max(0, elapsed - actor.animAttackAt);
    }
    if (state === 'hit' && Number.isFinite(actor.animHitAt)) {
      return Math.max(0, elapsed - actor.animHitAt);
    }
    if (state === 'win') {
      return this.celebrateStart === null
        ? 0
        : Math.max(0, realNow - this.celebrateStart);
    }

    const offset = ((actor.id || 0) % 7) * 0.09;
    if (state === 'walk') {
      const rate = Math.max(0.8, Math.min(1.4, actor.speed || 1));
      return elapsed * rate + offset;
    }
    return Math.max(0, elapsed + offset);
  }

  view(actor, elapsed, realNow) {
    const state = this.stateFor(actor, elapsed);
    if (!state) return null;
    return {
      state,
      time: this.timeFor(actor, state, elapsed, realNow),
    };
  }
}
