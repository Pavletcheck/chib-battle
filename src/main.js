import { loadGameData } from './data/loadData.js';
import { createRuntimeData } from './game/dataAdapter.js';
import { setWorld } from './game/runtime.js';
import { Canvas2DRenderer } from './game/renderer.js';
import { SpriteLibrary } from './game/sprites.js';
import { Battle } from './game/battle.js';
import { HUD } from './ui/hud.js';
import { setInert } from './ui/focus.js';
import { createLoop } from './core/loop.js';
import { bindPointer } from './core/input.js';
import { initYandex, cloudLoad, cloudSave, showFullscreen } from './platform/yandex.js';
import { loadLocal, saveLocal } from './platform/storage.js';

const canvas = document.getElementById('game');
const menuEl = document.getElementById('menu');
const statsEl = document.getElementById('stats');
const subtitleEl = document.getElementById('menu-subtitle');
const loadingEl = document.getElementById('loading');
const errorEl = document.getElementById('load-error');
const errorTextEl = document.getElementById('load-error-text');
const playBtn = document.getElementById('play-btn');
const deckSelect = document.getElementById('deck-select');
const bottomEl = document.getElementById('bottom');

document.getElementById('retry-btn')?.addEventListener('click', () => {
  window.location.reload();
});

/**
 * Текст ошибки загрузки полностью на русском: браузерные сообщения
 * (Failed to fetch, NetworkError и т.п.) не показываем пользователю.
 */
function localizeLoadError(error) {
  const raw = String(error?.message || '');
  const file = error?.file || raw.match(/([\w-]+\.json)/)?.[1] || 'данные боя';
  const status = raw.match(/HTTP\s+(\d{3})/)?.[1];

  if (status) {
    return `Не удалось загрузить ${file}: сервер вернул ошибку ${status}. Повторите попытку.`;
  }
  if (/JSON/i.test(raw) && /некорректн|поврежд/i.test(raw)) {
    return `Файл ${file} повреждён: не удалось прочитать данные. Повторите попытку.`;
  }
  if (/fetch недоступен/i.test(raw)) {
    return `Не удалось загрузить ${file}: браузер не поддерживает загрузку данных. Обновите браузер.`;
  }
  if (/сетевая ошибка|Failed to fetch|NetworkError|Load failed|ERR_/i.test(raw)) {
    return `Не удалось загрузить ${file}: нет связи с сервером. Проверьте соединение и повторите попытку.`;
  }
  return `Не удалось загрузить ${file}. Повторите попытку.`;
}

/**
 * Стартовая колода приходит из balance.json. Вторая колода — тестовый пресет
 * проекта: в ней есть герой, заклинания и здание. Вместе две колоды покрывают
 * все 12 карт, при этом герой не дублируется (maxInDeck = 1).
 */
const DECK_PRESETS = Object.freeze({
  starter: null,
  heroSpells: Object.freeze([
    'lighthouseKeeper',
    'glasswing',
    'giant',
    'archer',
    'goblins',
    'saltVeil',
    'thunderstrike',
    'saltWell',
  ]),
});

let save = loadLocal();
let world = null;
let renderer = null;
let hud = null;
let battle = null;
let loop = null;
let sprites = null;
let matches = 0;
let pointer = null;
let customDeck = null;
let paused = false;

function renderStats() {
  statsEl.textContent =
    `Победы: ${save.wins} · Поражения: ${save.losses} · Ничья: ${save.draws} · Кубки: ${save.trophies}`;
}

function showLoadError(error) {
  loadingEl.classList.add('hidden');
  menuEl.classList.add('hidden');
  errorEl.classList.remove('hidden');
  // HUD под экраном ошибки не должен ловить Tab и попадать в дерево доступности.
  setInert(bottomEl, true);
  errorTextEl.textContent = localizeLoadError(error);
  if (error) console.error('Не удалось загрузить данные игры:', error);
}

function selectedDeck() {
  if (!world) return [];
  if (deckSelect?.value === 'debug' && customDeck) {
    return [...customDeck];
  }
  const preset = DECK_PRESETS[deckSelect?.value];
  if (!preset) return [...world.deck];

  const ids = preset.filter((id) => Boolean(world.cardsById[id]));
  for (const id of world.deck) {
    if (ids.length >= world.match.deckSize) break;
    if (!ids.includes(id)) ids.push(id);
  }
  return ids.slice(0, world.match.deckSize);
}

function setPaused(value) {
  if (!battle || battle.ended) return;
  const next = Boolean(value);
  if (paused === next) return;
  paused = next;
  hud?.setPaused(paused);
}

function returnToMenu() {
  paused = false;
  if (loop) loop.stop();
  hud?.setPaused(false);
  hud?.hideBanner();
  pointer = null;
  menuEl.classList.remove('hidden');
  // Меню лежит поверх HUD: пока оно открыто, карты и кнопки боя
  // не должны получать фокус (P1 — невидимые остановки Tab).
  setInert(bottomEl, true);
  renderStats();
  deckSelect?.focus?.({ preventScroll: true });
}

function startBattle() {
  if (!world || !hud) return;
  if (loop) loop.stop();

  menuEl.classList.add('hidden');
  hud.hideBanner();
  paused = false;
  hud.setPaused(false);
  pointer = null;

  battle = new Battle({
    world,
    deck: selectedDeck(),
    onEnd: onBattleEnd,
  });
  hud.setBattle(battle);

  loop = createLoop(
    (dt) => {
      if (battle && !battle.ended && !paused) battle.update(dt);
    },
    () => {
      if (!battle) return;
      hud.update();
      renderer.draw(battle, {
        selectedCard: hud.selectedCard(),
        pointer,
        celebrate: Boolean(battle.ended),
      });
    },
  );
  loop.start();
}

function onBattleEnd(result) {
  if (loop) loop.stop();
  // loop.stop() из update не может отменить уже запланированный rAF;
  // микрозадача гарантирует остановку сразу после текущего кадра.
  queueMicrotask(() => loop?.stop());

  paused = false;
  hud?.setPaused(false);

  if (result.win) {
    save.wins += 1;
    save.trophies += 30;
  } else if (result.draw) {
    save.draws += 1;
  } else {
    save.losses += 1;
    save.trophies = Math.max(0, save.trophies - 20);
  }

  saveLocal(save);
  cloudSave(save);
  renderStats();

  // Последний кадр: победители успевают показать win-клип, если он есть.
  if (battle) renderer?.draw(battle, { celebrate: true });

  hud.showBanner(
    result.win ? 'Победа!' : result.draw ? 'Ничья' : 'Поражение',
    `Короны: ${result.player} : ${result.enemy}` +
      (result.tiebreak ? ' · тайбрейк по HP' : result.overtime ? ' · овертайм' : ''),
  );

  matches += 1;
  if (matches % 2 === 0) {
    showFullscreen(() => {});
  }
}

function onPointerDown({ x, y }) {
  if (!battle || battle.ended || paused) return;
  if (hud.selectedIndex == null) {
    hud.showToast('Сначала выберите карту');
    return;
  }

  const result = battle.playCard(hud.selectedIndex, x, y);
  if (result.ok) {
    hud.clearSelection();
  } else {
    hud.showToast(result.reason || 'Здесь нельзя ставить карту');
  }
}

async function boot() {
  loadingEl.classList.remove('hidden');
  errorEl.classList.add('hidden');
  menuEl.classList.add('hidden');
  setInert(bottomEl, true);
  if (playBtn) playBtn.disabled = true;

  try {
    sprites = new SpriteLibrary();
    // Атласы грузятся в фоне: меню не ждёт 3,4 МБ PNG. HUD перерисует руку,
    // когда SpriteLibrary.revision вырастет; до этого остаются иконки-заглушки.
    // Ошибка спрайтов не должна останавливать игру: остаётся primitive fallback.
    sprites.load().catch((error) => {
      console.warn('Спрайты недоступны, используется fallback:', error);
      return null;
    });
    const raw = await loadGameData('./src/data/');
    world = createRuntimeData(raw);
    setWorld(world);
  } catch (error) {
    showLoadError(error);
    return;
  }

  renderer = new Canvas2DRenderer(canvas, world, { sprites });
  hud = new HUD({
    handEl: document.getElementById('hand'),
    elixirFill: document.getElementById('elixir-fill'),
    elixirText: document.getElementById('elixir-text'),
    timerEl: document.getElementById('timer'),
    playerCrownsEl: document.getElementById('player-crowns'),
    enemyCrownsEl: document.getElementById('enemy-crowns'),
    bannerEl: document.getElementById('banner'),
    bannerTitleEl: document.getElementById('banner-title'),
    bannerSubEl: document.getElementById('banner-sub'),
    nextCardEl: document.getElementById('next-card'),
    heroAbilityEl: document.getElementById('hero-ability'),
    toastEl: document.getElementById('toast'),
    pauseButtonEl: document.getElementById('pause-btn'),
    pauseOverlayEl: document.getElementById('pause-overlay'),
    resumeButtonEl: document.getElementById('resume-btn'),
    pauseMenuButtonEl: document.getElementById('pause-menu-btn'),
    deckButtonEl: document.getElementById('deck-btn'),
    sprites,
    onRestart: () => startBattle(),
    onTogglePause: () => setPaused(!paused),
    onExit: () => returnToMenu(),
    onHeroAbility: () => {
      if (!battle || paused) return;
      const result = battle.activateHeroAbility('player');
      if (!result.ok) hud.showToast(result.reason || 'Способность недоступна');
    },
  });

  bindPointer(canvas, onPointerDown, renderer, {
    onMove: (point) => {
      pointer = point;
    },
    onLeave: () => {
      pointer = null;
    },
  });

  window.addEventListener('resize', () => renderer.resize());
  window.visualViewport?.addEventListener('resize', () => renderer.resize());

  document.addEventListener('visibilitychange', () => {
    if (
      document.hidden &&
      battle &&
      !battle.ended &&
      !paused &&
      menuEl.classList.contains('hidden')
    ) {
      setPaused(true);
    }
  });

  playBtn.addEventListener('click', startBattle);

  subtitleEl.textContent =
    `Landscape 16:9 · ${world.cards.length} карт · ` +
    `колода ${world.match.deckSize}, рука ${world.match.handSize} · версия данных ${world.version}`;

  loadingEl.classList.add('hidden');
  menuEl.classList.remove('hidden');
  setInert(bottomEl, true);
  playBtn.disabled = false;
  renderStats();

  initYandex().then(async () => {
    const cloud = await cloudLoad();
    if (cloud && typeof cloud === 'object' && (cloud.lastSeen || 0) > (save.lastSeen || 0)) {
      save = { ...save, ...cloud };
      saveLocal(save);
      renderStats();
    }
  });

  // Отладочный доступ только для локальной разработки.
  if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') {
    window.__chibBattle = {
      get world() {
        return world;
      },
      get battle() {
        return battle;
      },
      hud,
      renderer,
      get sprites() {
        return sprites;
      },
      startBattle,
      setPaused,
      pause: () => setPaused(true),
      resume: () => setPaused(false),
      exitToMenu: returnToMenu,
      playCardById: (id, x, y, team = 'player') =>
        battle?.playCardById(id, x, y, team) || { ok: false, reason: 'Бой не запущен' },
      setDeck: (ids) => {
        customDeck = [...ids];
        if (deckSelect) {
          let option = deckSelect.querySelector('option[value="debug"]');
          if (!option) {
            option = document.createElement('option');
            option.value = 'debug';
            option.textContent = 'Отладочная колода';
            deckSelect.appendChild(option);
          }
          deckSelect.value = 'debug';
        }
        return [...customDeck];
      },
    };
  }
}

boot();
