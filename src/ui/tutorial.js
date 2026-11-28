/**
 * UI-слой первого запуска: вход «Первые 5 минут», подсказки шагов, подсветка
 * руки и арены, подтверждение пропуска и экран награды.
 *
 * Модуль не меняет сейв и не знает правил боя. Все переходы состояния
 * (startTutorial/setTutorialStep/completeTutorial) и запись на диск делает
 * main.js через src/meta/profile.js; здесь только DOM, фокус и разметка.
 */
import { focusElement, setInert, trapFocus } from './focus.js';
import { shouldShowTutorial, tutorialSnapshot } from '../meta/profile.js';

const STEP_COPY = Object.freeze({
  'select-card': {
    index: 1,
    title: 'Выбери карту',
    text: 'Возьми «Слэма» в руке — у него хватает искр.',
    action: 'Дальше',
  },
  deploy: {
    index: 2,
    title: 'Поставь карту на свою половину',
    text: 'Коснись левой половины арены. Карта встанет в выбранную точку.',
    action: 'Дальше',
  },
  'destroy-tower': {
    index: 3,
    title: 'Снеси башню',
    text: 'Два «Слэма» в верхнюю линию ломают маяк, а затем и Сердце.',
    action: 'Понятно',
  },
});

const TUTORIAL_CARD_ID = 'giant';

function element(id) {
  return document.getElementById(id);
}

export class TutorialUI {
  constructor({
    getSave,
    onStart,
    onAdvance,
    onSkipConfirm,
    onResultMenu,
    onResultAgain,
  }) {
    this.getSave = getSave;
    this.onStart = onStart;
    this.onAdvance = onAdvance;
    this.onSkipConfirm = onSkipConfirm;
    this.onResultMenu = onResultMenu;
    this.onResultAgain = onResultAgain;

    this.menuEl = element('menu');
    this.bottomEl = element('bottom');
    this.handEl = element('hand');
    this.handWrapEl = element('hand-wrap');

    this.introEl = element('tutorial-intro');
    this.startBtn = element('tutorial-start');
    this.introSkipBtn = element('tutorial-intro-skip');

    this.skipEl = element('tutorial-skip-screen');
    this.skipConfirmBtn = element('tutorial-skip-confirm');
    this.skipCancelBtn = element('tutorial-skip-cancel');

    this.resultEl = element('tutorial-result');
    this.resultKickerEl = element('tutorial-result-kicker');
    this.resultTitleEl = element('tutorial-result-title');
    this.resultTextEl = element('tutorial-result-text');
    this.resultRewardEl = element('tutorial-result-reward');
    this.resultNoteEl = element('tutorial-result-note');
    this.resultMenuBtn = element('tutorial-result-menu');
    this.resultAgainBtn = element('tutorial-result-again');

    this.layerEl = element('tutorial-layer');
    this.hintEl = element('tutorial-hint');
    this.hintIndexEl = element('tutorial-step-index');
    this.hintTitleEl = element('tutorial-hint-title');
    this.hintTextEl = element('tutorial-hint-text');
    this.hintNextBtn = element('tutorial-next');
    this.hintSkipBtn = element('tutorial-skip-btn');

    this.arenaEl = element('tutorial-arena');
    this.zoneEl = element('tutorial-zone');
    this.towersEl = element('tutorial-towers');

    this.introTrap = null;
    this.skipTrap = null;
    this.resultTrap = null;

    this.introOpen = false;
    this.skipOrigin = 'intro';
    this.skipOpener = null;

    this.step = null;
    this.battle = null;
    this.dismissedStep = null;
    this.towerMarkers = [];
    this.markerBattle = null;

    this.startBtn?.addEventListener('click', () => {
      this.closeIntro();
      this.onStart?.();
    });
    this.introSkipBtn?.addEventListener('click', () => this.openSkip('intro'));
    this.hintSkipBtn?.addEventListener('click', () => this.openSkip('battle'));
    this.skipConfirmBtn?.addEventListener('click', () => this.confirmSkip());
    this.skipCancelBtn?.addEventListener('click', () => this.cancelSkip());
    this.resultMenuBtn?.addEventListener('click', () => this.resultToMenu());
    this.resultAgainBtn?.addEventListener('click', () => this.resultAgain());
    this.hintNextBtn?.addEventListener('click', () => this.nextHint());

    // Выбор карты в руке сам переводит подсказку на шаг постановки.
    // Клик HUD успевает выставить selectedIndex до всплытия на #hand.
    this.handEl?.addEventListener('click', (event) => {
      if (this.step !== 'select-card') return;
      if (!this.battle || this.battle.ended) return;
      const button = event.target?.closest?.('.card');
      if (!button || button.disabled) return;
      this.dismissedStep = null;
      this.onAdvance?.('deploy');
    });
  }

  get save() {
    return this.getSave?.() || null;
  }

  get tutorial() {
    return this.save ? tutorialSnapshot(this.save) : null;
  }

  // ------------------------------------------------------------ первый вход

  openIntroIfNeeded() {
    if (!this.save || !shouldShowTutorial(this.save)) return false;
    if (this.battle && !this.battle.ended) return false;
    if (this.resultEl && !this.resultEl.classList.contains('hidden')) return false;
    if (this.skipEl && !this.skipEl.classList.contains('hidden')) return false;
    return this.openIntro();
  }

  openIntro() {
    if (!this.introEl) return false;
    this.hideSkip({ restore: false });
    this.hideResult();

    this.introEl.classList.remove('hidden');
    this.introEl.removeAttribute('inert');
    this.introOpen = true;
    setInert(this.menuEl, true);
    setInert(this.bottomEl, true);

    this.introTrap?.release();
    this.introTrap = trapFocus(this.introEl, {
      initialFocus: this.startBtn,
      onEscape: () => this.openSkip('intro'),
    });
    return true;
  }

  closeIntro() {
    const wasOpen = this.introOpen;
    this.introTrap?.release();
    this.introTrap = null;
    this.introOpen = false;
    this.introEl?.classList.add('hidden');
    this.introEl?.removeAttribute('inert');
    // После старта боя меню скрыто, но inert с него нужно снять, иначе
    // следующий возврат в меню оставит кнопки недоступными.
    if (wasOpen) setInert(this.menuEl, false);
  }

  /** Облачная загрузка могла завершить обучение: обновляем первый экран. */
  refreshIntro() {
    if (!this.save) return;
    if (this.battle && !this.battle.ended) return;

    if (shouldShowTutorial(this.save)) {
      if (!this.introOpen) this.openIntroIfNeeded();
      return;
    }

    if (this.introOpen) this.closeIntro();
  }

  // -------------------------------------------------------------- пропуск

  openSkip(origin = 'intro') {
    if (!this.skipEl) return;
    this.skipOrigin = origin;
    this.skipOpener = document.activeElement;

    if (origin === 'intro') {
      this.introTrap?.release();
      this.introTrap = null;
      setInert(this.introEl, true);
      setInert(this.menuEl, true);
    } else {
      setInert(this.bottomEl, true);
    }

    this.skipEl.classList.remove('hidden');
    this.skipEl.removeAttribute('inert');
    this.skipTrap?.release();
    this.skipTrap = trapFocus(this.skipEl, {
      initialFocus: this.skipConfirmBtn,
      returnFocus: this.skipOpener,
      onEscape: () => this.cancelSkip(),
    });
  }

  cancelSkip() {
    this.skipTrap?.release({ restore: true });
    this.skipTrap = null;
    this.skipEl?.classList.add('hidden');
    this.skipEl?.removeAttribute('inert');

    if (this.skipOrigin === 'intro') {
      setInert(this.introEl, false);
      setInert(this.menuEl, true);
      this.introTrap = trapFocus(this.introEl, {
        initialFocus: this.introSkipBtn,
        onEscape: () => this.openSkip('intro'),
      });
      return;
    }

    if (this.battle && !this.battle.ended) setInert(this.bottomEl, false);
    focusElement(this.hintSkipBtn);
  }

  confirmSkip() {
    this.closeAllForSkip();
    this.onSkipConfirm?.();
  }

  hideSkip({ restore = false } = {}) {
    this.skipTrap?.release({ restore });
    this.skipTrap = null;
    this.skipEl?.classList.add('hidden');
    this.skipEl?.removeAttribute('inert');
  }

  closeAllForSkip() {
    this.introTrap?.release();
    this.introTrap = null;
    this.introOpen = false;
    this.introEl?.classList.add('hidden');
    this.introEl?.removeAttribute('inert');
    this.hideSkip();

    this.resultTrap?.release();
    this.resultTrap = null;
    this.resultEl?.classList.add('hidden');
    this.resultEl?.removeAttribute('inert');

    this.battle = null;
    this.step = null;
    this.hideHint();
    this.clearHighlights();
    setInert(this.menuEl, false);
  }

  // --------------------------------------------------------------- подсказки

  startBattle(battle) {
    this.closeIntro();
    this.hideSkip();
    this.hideResult();

    this.battle = battle || null;
    this.dismissedStep = null;
    this.towerMarkers = [];
    this.markerBattle = null;

    const step = this.tutorial?.step || 'select-card';
    this.syncStep(step);
  }

  stopBattle() {
    this.battle = null;
    this.step = null;
    this.dismissedStep = null;
    this.hideHint();
    this.clearHighlights();
  }

  syncStep(step) {
    this.step = step;

    if (!this.battle || this.battle.ended || step === 'done') {
      this.hideHint();
      this.clearHighlights();
      return;
    }

    if (this.dismissedStep === step) {
      this.hideHint();
    } else {
      this.showHint(step);
    }
    this.renderHighlights(step);
  }

  showHint(step) {
    const copy = STEP_COPY[step];
    if (!copy || !this.layerEl) {
      this.hideHint();
      return;
    }

    if (this.hintIndexEl) this.hintIndexEl.textContent = String(copy.index);
    if (this.hintTitleEl) this.hintTitleEl.textContent = copy.title;
    if (this.hintTextEl) this.hintTextEl.textContent = copy.text;
    if (this.hintNextBtn) this.hintNextBtn.textContent = copy.action;
    this.layerEl.classList.remove('hidden');
  }

  hideHint() {
    this.layerEl?.classList.add('hidden');
  }

  nextHint() {
    if (!this.battle || this.battle.ended) return;

    if (this.step === 'select-card') {
      this.onAdvance?.('deploy');
      return;
    }
    if (this.step === 'deploy') {
      this.onAdvance?.('destroy-tower');
      return;
    }

    // Финальную подсказку можно закрыть, не завершая бой: награда
    // начисляется только победой, а подсветка башен остаётся на арене.
    if (this.step === 'destroy-tower') {
      this.dismissedStep = 'destroy-tower';
      this.hideHint();
    }
  }

  /** Успешная постановка карты переводит подсказку на шаг сноса башни. */
  notifyPlay(result) {
    if (!result?.ok || !this.battle || this.battle.ended) return;
    if (this.step !== 'deploy') return;
    this.dismissedStep = null;
    this.onAdvance?.('destroy-tower');
  }

  // ------------------------------------------------------------ подсветка

  renderHighlights(step) {
    const hasZone = step === 'deploy' || step === 'destroy-tower';
    this.arenaEl?.classList.toggle('hidden', !hasZone);

    if (this.zoneEl) {
      this.zoneEl.classList.toggle('is-left', step === 'deploy');
      this.zoneEl.classList.toggle('is-right', step === 'destroy-tower');
    }

    this.applyHandHighlight(step === 'select-card');

    if (step === 'destroy-tower') {
      this.buildTowerMarkers();
      this.updateTowerMarkers();
    } else {
      this.clearTowerMarkers();
    }
  }

  clearHighlights() {
    this.arenaEl?.classList.add('hidden');
    this.zoneEl?.classList.remove('is-left', 'is-right');
    this.applyHandHighlight(false);
    this.clearTowerMarkers();
  }

  applyHandHighlight(active) {
    const on = Boolean(active && this.battle && !this.battle.ended);
    this.handWrapEl?.classList.toggle('tutorial-hand', on);

    const cards = this.handEl?.querySelectorAll?.('.card') || [];
    for (const card of cards) {
      card.classList.toggle(
        'tutorial-card',
        on && card.dataset?.card === TUTORIAL_CARD_ID,
      );
    }
  }

  buildTowerMarkers() {
    if (!this.towersEl || !this.battle) return;
    if (this.markerBattle === this.battle && this.towerMarkers.length > 0) return;

    this.clearTowerMarkers();
    this.markerBattle = this.battle;

    const arena = this.battle.world?.arena;
    const width = Number(arena?.width) || 32;
    const height = Number(arena?.height) || 18;
    const towers = this.battle.towers.filter((tower) => tower.team === 'enemy');

    for (const tower of towers) {
      const marker = document.createElement('div');
      marker.className = 'tutorial-tower';
      marker.style.left = `${(tower.x / width) * 100}%`;
      marker.style.top = `${(tower.y / height) * 100}%`;
      marker.dataset.alive = 'true';
      this.towersEl.appendChild(marker);
      this.towerMarkers.push({ el: marker, tower });
    }
  }

  updateTowerMarkers() {
    for (const marker of this.towerMarkers) {
      const alive = Boolean(marker.tower?.alive) && marker.tower.hp > 0;
      const value = alive ? 'true' : 'false';
      if (marker.el.dataset.alive !== value) marker.el.dataset.alive = value;
    }
  }

  clearTowerMarkers() {
    this.towerMarkers = [];
    this.markerBattle = null;
    if (this.towersEl) this.towersEl.textContent = '';
  }

  /** Кадровое обновление: рука перерисовывается HUD, маркеры живут по HP башен. */
  update() {
    if (!this.battle || this.battle.ended) return;
    if (this.step === 'select-card') this.applyHandHighlight(true);
    if (this.step === 'destroy-tower') this.updateTowerMarkers();
  }

  // ---------------------------------------------------------------- награда

  showResult(kind, outcome = {}) {
    if (!this.resultEl) return;

    this.closeIntro();
    this.hideSkip();
    this.battle = null;
    this.hideHint();
    this.clearHighlights();

    const win = kind === 'win';
    const reward = Number(outcome.reward) || 0;
    const coins = Number.isFinite(Number(outcome.coins))
      ? Number(outcome.coins)
      : Number(this.save?.profile?.coins) || 0;
    const rewardClaimed = this.tutorial?.rewardClaimed === true;

    this.resultEl.dataset.result = win ? 'win' : 'loss';
    if (this.resultKickerEl) {
      this.resultKickerEl.textContent = win
        ? 'CHIB ARENA · ПЕРВЫЙ БОЙ'
        : 'CHIB ARENA · ОБУЧЕНИЕ';
    }
    if (this.resultTitleEl) this.resultTitleEl.textContent = win ? 'Победа!' : 'Поражение';

    if (win) {
      if (this.resultTextEl) {
        this.resultTextEl.textContent = 'Ты снёс вражескую башню и прошёл обучение.';
      }
      if (this.resultRewardEl) {
        this.resultRewardEl.hidden = reward <= 0;
        this.resultRewardEl.textContent = reward > 0 ? `+${reward} монет` : '';
      }
      if (this.resultNoteEl) {
        this.resultNoteEl.textContent =
          reward > 0
            ? `Баланс: ${coins} монет.`
            : rewardClaimed
              ? 'Повтор без награды: 100 монет уже получены.'
              : `Баланс: ${coins} монет.`;
      }
    } else {
      if (this.resultTextEl) {
        this.resultTextEl.textContent =
          'Башня устояла. Попробуй ещё раз — подсказки останутся.';
      }
      if (this.resultRewardEl) {
        this.resultRewardEl.hidden = true;
        this.resultRewardEl.textContent = '';
      }
      if (this.resultNoteEl) {
        this.resultNoteEl.textContent = rewardClaimed
          ? 'Награда за обучение уже получена.'
          : 'Награда за первый бой ещё не получена.';
      }
    }

    this.resultEl.classList.remove('hidden');
    this.resultEl.removeAttribute('inert');
    setInert(this.bottomEl, true);

    this.resultTrap?.release();
    this.resultTrap = trapFocus(this.resultEl, {
      initialFocus: this.resultMenuBtn,
      returnFocus: this.resultMenuBtn,
      onEscape: () => this.resultToMenu(),
    });
  }

  hideResult() {
    this.resultTrap?.release();
    this.resultTrap = null;
    this.resultEl?.classList.add('hidden');
    this.resultEl?.removeAttribute('inert');
  }

  resultToMenu() {
    this.hideResult();
    this.onResultMenu?.();
  }

  resultAgain() {
    this.hideResult();
    this.onResultAgain?.();
  }
}
