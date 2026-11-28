import { loadGameData } from './data/loadData.js';
import { createRuntimeData } from './game/dataAdapter.js';
import { setWorld } from './game/runtime.js';
import { Canvas2DRenderer } from './game/renderer.js';
import { SpriteLibrary } from './game/sprites.js';
import { Battle } from './game/battle.js';
import { HUD } from './ui/hud.js';
import { MetaScreens } from './ui/metaScreens.js';
import { TutorialUI } from './ui/tutorial.js';
import { setInert } from './ui/focus.js';
import { createLoop } from './core/loop.js';
import { bindPointer } from './core/input.js';
import { initYandex, cloudLoad, cloudSave, showFullscreen } from './platform/yandex.js';
import { loadLocal, saveLocal } from './platform/storage.js';
import {
  REWARDS,
  buyOffer,
  claimArenaReward,
  claimQuest,
  completeTutorial,
  ensureValidDeck,
  getArenaState,
  getBuffs,
  getDailyOffers,
  getQuestBoard,
  getTutorialBattleConfig,
  normalizeSave,
  recordBattle,
  resetTutorial,
  setDeck,
  setTutorialStep,
  shouldShowTutorial,
  startTutorial,
  unlockCard,
  validateDeck,
} from './meta/profile.js';

const canvas = document.getElementById('game');
const menuEl = document.getElementById('menu');
const subtitleEl = document.getElementById('menu-subtitle');
const loadingEl = document.getElementById('loading');
const errorEl = document.getElementById('load-error');
const errorTextEl = document.getElementById('load-error-text');
const playBtn = document.getElementById('play-btn');
const deckMenuBtn = document.getElementById('deck-menu-btn');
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
 * Обычный бой идёт колодой из профиля (сейв v4). Если сохранённая колода
 * невалидна (повреждённый сейв, закрытая карта), она чинится безопасным
 * дефолтом. Учебный бой берёт фиксированную колоду из getTutorialBattleConfig
 * и не вызывает ensureValidDeck. Отладочный setDeck на localhost тоже проходит
 * через setDeck и сохраняется, поэтому скрытой подмены колоды нет.
 */
let save = loadLocal();
let world = null;
let renderer = null;
let hud = null;
let metaScreens = null;
let tutorialUI = null;
let battle = null;
let loop = null;
let sprites = null;
let matches = 0;
let pointer = null;
let paused = false;
let tutorialBattle = false;

function persistProfile({ saved = false } = {}) {
  saveLocal(save);
  cloudSave(save);
  metaScreens?.renderProfile({ saved });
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

  const resolved = ensureValidDeck(save, world.cardsById);
  if (resolved.repaired) {
    // Чиним сейв сразу, чтобы следующий запуск начался с валидной колоды.
    persistProfile({ saved: true });
  }
  return resolved.deck;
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
  tutorialBattle = false;
  tutorialUI?.stopBattle();
  hud?.setPaused(false);
  hud?.hideBanner();
  pointer = null;
  menuEl.classList.remove('hidden');
  // Меню лежит поверх HUD: пока оно открыто, карты и кнопки боя
  // не должны получать фокус (P1 — невидимые остановки Tab).
  setInert(bottomEl, true);
  metaScreens?.renderProfile();
  deckMenuBtn?.focus?.({ preventScroll: true });
  // Если обучение ещё не завершено, вход «Первые 5 минут» снова доступен.
  tutorialUI?.openIntroIfNeeded();
}

/** Запуск первого боя: состояние шагов уже готово в сейве v4. */
function beginTutorial({ reset = false } = {}) {
  if (!world || !hud) return null;
  if (reset) resetTutorial(save);
  const started = startTutorial(save);
  if (!started.ok) {
    hud.showToast(started.message || 'Не удалось начать обучение');
    return started;
  }

  persistProfile({ saved: true });
  tutorialUI?.closeIntro();
  startBattle({ tutorial: true });
  return started;
}

/** Подсказка шага меняет только сейв и UI; бой и правила не затрагиваются. */
function advanceTutorial(step) {
  if (!tutorialBattle) return { ok: false, code: 'not_in_tutorial' };
  const result = setTutorialStep(save, step);
  if (result.ok) {
    persistProfile({ saved: true });
    tutorialUI?.syncStep(result.step);
  }
  return result;
}

/** Пропуск закрывает награду навсегда и возвращает в меню без монет. */
function skipTutorial() {
  tutorialBattle = false;
  if (loop) loop.stop();
  const outcome = completeTutorial(save, { skipped: true });
  persistProfile({ saved: true });
  returnToMenu();
  hud?.showToast('Обучение пропущено', 'info');
  return outcome;
}

function startBattle({ tutorial = false } = {}) {
  if (!world || !hud) return;
  if (loop) loop.stop();

  menuEl.classList.add('hidden');
  hud.hideBanner();
  paused = false;
  hud.setPaused(false);
  pointer = null;
  tutorialBattle = Boolean(tutorial);

  const options = { world, onEnd: onBattleEnd };
  if (tutorial) {
    // Учебный бой не берёт колоду профиля и не вызывает ensureValidDeck.
    options.tutorial = getTutorialBattleConfig(save);
  } else {
    options.deck = selectedDeck();
  }
  battle = new Battle(options);
  hud.setBattle(battle);

  if (tutorial) {
    tutorialUI?.startBattle(battle);
  } else {
    tutorialUI?.stopBattle();
  }

  loop = createLoop(
    (dt) => {
      if (battle && !battle.ended && !paused) battle.update(dt);
    },
    () => {
      if (!battle) return;
      hud.update();
      tutorialUI?.update();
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

  // Учебный бой не начисляет кубки и не трогает recordBattle. Награда
  // онбординга начисляется только победой и только один раз.
  if (tutorialBattle) {
    tutorialBattle = false;
    if (battle) renderer?.draw(battle, { celebrate: true });

    if (result.win) {
      const outcome = completeTutorial(save);
      persistProfile({ saved: true });
      tutorialUI?.showResult('win', outcome);
    } else {
      tutorialUI?.showResult('loss', { coins: save.profile.coins });
    }

    matches += 1;
    return;
  }

  // Единственное место, где бой меняет экономику профиля.
  const reward = recordBattle(save, result);

  persistProfile({ saved: true });
  // Бустер мог сгореть на победе: индикатор в бою обновляем сразу,
  // не дожидаясь следующего кадра (loop уже остановлен).
  hud?.renderBooster();

  // Последний кадр: победители успевают показать win-клип, если он есть.
  if (battle) renderer?.draw(battle, { celebrate: true });

  const scoreLine =
    `Короны: ${result.player} : ${result.enemy}` +
    (result.tiebreak ? ' · тайбрейк по HP' : result.overtime ? ' · овертайм' : '');

  hud.showBanner(
    result.win ? 'Победа!' : result.draw ? 'Ничья' : 'Поражение',
    scoreLine,
    { reward },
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
    tutorialUI?.notifyPlay(result);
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
    getBuffs: () => getBuffs(save),
    sprites,
    onRestart: () => startBattle(),
    onTogglePause: () => setPaused(!paused),
    onExit: () => returnToMenu(),
    onDeck: () => {
      returnToMenu();
      metaScreens?.openDeck(deckMenuBtn);
    },
    onHeroAbility: () => {
      if (!battle || paused) return;
      const result = battle.activateHeroAbility('player');
      if (!result.ok) hud.showToast(result.reason || 'Способность недоступна');
    },
  });

  metaScreens = new MetaScreens({
    getSave: () => save,
    getWorld: () => world,
    onUnlock: (cardId) => {
      const result = unlockCard(save, cardId, world?.cardsById);
      if (result.ok) persistProfile({ saved: true });
      return result;
    },
    onSaveDeck: (deck) => {
      const result = setDeck(save, deck, world?.cardsById);
      if (result.saved) persistProfile({ saved: true });
      return result;
    },
    onClaimArena: (arenaId) => {
      const result = claimArenaReward(save, arenaId);
      if (result.ok) persistProfile({ saved: true });
      return result;
    },
    onClaimQuest: (questId) => {
      const result = claimQuest(save, questId);
      if (result.ok) persistProfile({ saved: true });
      return result;
    },
    onBuyOffer: (offerId) => {
      const result = buyOffer(save, offerId);
      if (result.ok) persistProfile({ saved: true });
      return result;
    },
    showToast: (message, kind) => hud?.showToast(message, kind),
    onPlay: () => startBattle(),
    onTutorial: () => beginTutorial({ reset: true }),
  });

  tutorialUI = new TutorialUI({
    getSave: () => save,
    onStart: () => beginTutorial(),
    onAdvance: (step) => advanceTutorial(step),
    onSkipConfirm: () => skipTutorial(),
    onResultMenu: () => returnToMenu(),
    onResultAgain: () => beginTutorial(),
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

  subtitleEl.textContent =
    `Landscape 16:9 · ${world.cards.length} карт · ` +
    `колода ${world.match.deckSize}, рука ${world.match.handSize} · версия данных ${world.version}`;

  loadingEl.classList.add('hidden');
  menuEl.classList.remove('hidden');
  setInert(bottomEl, true);
  playBtn.disabled = false;
  metaScreens.renderProfile();
  if (shouldShowTutorial(save)) tutorialUI.openIntroIfNeeded();

  initYandex().then(async () => {
    const cloud = await cloudLoad();
    if (!cloud || typeof cloud !== 'object') return;

    // Облако может хранить как v2, так и старый v1: normalizeSave умеет и то и то.
    const cloudData = normalizeSave(cloud);
    if ((cloudData.lastSeen || 0) > (save.lastSeen || 0)) {
      save = cloudData;
      saveLocal(save);
      metaScreens?.refresh();
      tutorialUI?.refreshIntro();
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
      get save() {
        return save;
      },
      get profile() {
        return save.profile;
      },
      hud,
      renderer,
      get ui() {
        return metaScreens;
      },
      get tutorialUI() {
        return tutorialUI;
      },
      get tutorialBattle() {
        return tutorialBattle;
      },
      get sprites() {
        return sprites;
      },
      startBattle,
      beginTutorial,
      advanceTutorial: (step) => advanceTutorial(step),
      skipTutorial: () => skipTutorial(),
      setPaused,
      pause: () => setPaused(true),
      resume: () => setPaused(false),
      exitToMenu: returnToMenu,
      openCollection: () => metaScreens?.openCollection(document.getElementById('collection-btn')),
      openDeck: () => metaScreens?.openDeck(deckMenuBtn),
      openArenas: () => metaScreens?.openArenas(document.getElementById('arenas-btn')),
      openQuests: () => metaScreens?.openQuests(document.getElementById('quests-btn')),
      openShop: () => metaScreens?.openShop(document.getElementById('shop-btn')),
      playCardById: (id, x, y, team = 'player') =>
        battle?.playCardById(id, x, y, team) || { ok: false, reason: 'Бой не запущен' },
      // Отладочная колода сохраняется как обычная: второго пути в бой нет.
      setDeck: (ids) => {
        const result = setDeck(save, ids, world?.cardsById);
        if (result.saved) persistProfile({ saved: true });
        return result;
      },
      meta: {
        rewards: REWARDS,
        validateDeck: (deck) =>
          validateDeck(deck, {
            ownedCards: new Set(save.profile.ownedCards),
            cardsById: world?.cardsById,
          }),
        ensureDeck: () => ensureValidDeck(save, world?.cardsById),
        saveDeck: (deck) => {
          const result = setDeck(save, deck, world?.cardsById);
          if (result.saved) persistProfile({ saved: true });
          return result;
        },
        unlockCard: (id) => {
          const result = unlockCard(save, id, world?.cardsById);
          if (result.ok) persistProfile({ saved: true });
          return result;
        },
        recordBattle: (result) => {
          const summary = recordBattle(save, result);
          if (summary.ok) persistProfile({ saved: true });
          return summary;
        },
        arenaState: () => getArenaState(save),
        questBoard: () => getQuestBoard(save),
        dailyOffers: () => getDailyOffers(save),
        buffs: () => getBuffs(save),
        claimArena: (arenaId) => {
          const result = claimArenaReward(save, arenaId);
          if (result.ok) persistProfile({ saved: true });
          return result;
        },
        claimQuest: (questId) => {
          const result = claimQuest(save, questId);
          if (result.ok) persistProfile({ saved: true });
          return result;
        },
        buyOffer: (offerId) => {
          const result = buyOffer(save, offerId);
          if (result.ok) persistProfile({ saved: true });
          return result;
        },
      },
    };
  }
}

boot();
