/**
 * Экраны мета-слоя CHIB Arena: профиль в меню, коллекция и конструктор колоды.
 *
 * Модуль знает только DOM и переданные колбэки. Экономику, валидацию и
 * сохранение выполняет main.js через src/meta/profile.js — второй источник
 * правды не создаётся. Все диалоги удерживают фокус, закрываются по Escape
 * и возвращают фокус на кнопку, которая их открыла.
 */
import { focusElement, setInert, trapFocus } from './focus.js';
import { cardState, hasFirstWinBonus, validateDeck } from '../meta/profile.js';

const RARITY_LABELS = Object.freeze({
  common: 'обычная',
  rare: 'редкая',
  epic: 'эпическая',
  legendary: 'легендарная',
  champion: 'чемпион',
});

/** Роли карт — человеческие подписи, id ролей приходят из cards.json. */
const ROLE_LABELS = Object.freeze({
  tank: 'танк',
  ranged: 'дальник',
  swarm: 'рой',
  winCondition: 'победа',
  air: 'воздух',
  tankKiller: 'убийца танков',
  splash: 'сплэш',
  heavySplash: 'тяжёлый сплэш',
  control: 'контроль',
  defense: 'защита',
  economy: 'экономика',
  support: 'поддержка',
});

const TYPE_LABELS = Object.freeze({
  troop: 'войско',
  spell: 'заклинание',
  building: 'здание',
  hero: 'герой',
});

function roleLabel(card) {
  return ROLE_LABELS[card.role] || card.role || 'карта';
}

function rarityLabel(card) {
  return RARITY_LABELS[card.rarity] || card.rarity || 'обычная';
}

function typeLabel(card) {
  return card.typeLabel || TYPE_LABELS[card.type] || card.type || 'карта';
}

function pluralRu(count, one, few, many) {
  const abs = Math.abs(count) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return many;
  if (last > 1 && last < 5) return few;
  if (last === 1) return one;
  return many;
}

function coinLabel(count) {
  return `${count} ${pluralRu(count, 'монета', 'монеты', 'монет')}`;
}

function sparkLabel(count) {
  return `${count} ${pluralRu(count, 'искра', 'искры', 'искр')}`;
}

function make(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

export class MetaScreens {
  constructor({ getSave, getWorld, onUnlock, onSaveDeck, showToast, onPlay }) {
    this.getSave = getSave;
    this.getWorld = getWorld;
    this.onUnlock = onUnlock;
    this.onSaveDeck = onSaveDeck;
    this.showToast = showToast;
    this.onPlay = onPlay;

    this.menuEl = document.getElementById('menu');
    this.bottomEl = document.getElementById('bottom');

    this.profileNameEl = document.getElementById('profile-name');
    this.avatarEl = document.getElementById('profile-avatar');
    this.coinsEl = document.getElementById('profile-coins');
    this.trophiesEl = document.getElementById('profile-trophies');
    this.winsEl = document.getElementById('profile-wins');
    this.lossesEl = document.getElementById('profile-losses');
    this.drawsEl = document.getElementById('profile-draws');
    this.winrateEl = document.getElementById('profile-winrate');
    this.dailyHintEl = document.getElementById('daily-hint');
    this.saveIndicatorEl = document.getElementById('save-indicator');
    this.saveIndicatorTextEl = document.getElementById('save-indicator-text');

    this.playBtn = document.getElementById('play-btn');
    this.deckBtn = document.getElementById('deck-menu-btn');
    this.collectionBtn = document.getElementById('collection-btn');

    this.collectionEl = document.getElementById('collection');
    this.collectionGridEl = document.getElementById('collection-grid');
    this.collectionDetailEl = document.getElementById('collection-detail');
    this.collectionDetailBodyEl = document.getElementById('collection-detail-body');
    this.collectionBackBtn = document.getElementById('collection-back');
    this.collectionCloseBtn = document.getElementById('collection-close');
    this.collectionCoinsEl = document.getElementById('collection-coins-text');
    this.collectionOwnedEl = document.getElementById('collection-owned');

    this.deckEl = document.getElementById('deck');
    this.deckSlotsEl = document.getElementById('deck-slots');
    this.deckPoolEl = document.getElementById('deck-pool');
    this.deckCounterEl = document.getElementById('deck-counter');
    this.deckErrorEl = document.getElementById('deck-error');
    this.deckSaveBtn = document.getElementById('deck-save');
    this.deckCancelBtn = document.getElementById('deck-cancel');
    this.deckCloseBtn = document.getElementById('deck-close');

    this.collectionTrap = null;
    this.deckTrap = null;
    this.collectionOpener = null;
    this.deckOpener = null;
    this.collectionDetailOpen = false;
    this.collectionSelectedId = null;
    this.draft = [];
    this.saveFlashTimer = 0;

    this.playBtn?.addEventListener('click', () => this.onPlay?.());
    this.collectionBtn?.addEventListener('click', () => this.openCollection(this.collectionBtn));
    this.deckBtn?.addEventListener('click', () => this.openDeck(this.deckBtn));

    this.collectionCloseBtn?.addEventListener('click', () => this.closeCollection());
    this.collectionBackBtn?.addEventListener('click', () => this.backToCollectionGrid());
    this.deckCloseBtn?.addEventListener('click', () => this.closeDeck());
    this.deckCancelBtn?.addEventListener('click', () => this.closeDeck());
    this.deckSaveBtn?.addEventListener('click', () => this.saveDeck());

    this.renderProfile();
  }

  // ------------------------------------------------------------ профиль

  renderProfile({ saved = false } = {}) {
    const save = this.getSave();
    if (!save?.profile) return;
    const profile = save.profile;
    const name = String(profile.name || 'Игрок').trim() || 'Игрок';

    if (this.profileNameEl) this.profileNameEl.textContent = name;
    if (this.avatarEl) this.avatarEl.textContent = name.charAt(0).toUpperCase();
    if (this.coinsEl) this.coinsEl.textContent = String(profile.coins);
    if (this.trophiesEl) this.trophiesEl.textContent = String(profile.trophies);
    if (this.winsEl) this.winsEl.textContent = String(profile.wins);
    if (this.lossesEl) this.lossesEl.textContent = String(profile.losses);
    if (this.drawsEl) this.drawsEl.textContent = String(profile.draws);

    const matches = profile.wins + profile.losses + profile.draws;
    const winrate = matches > 0 ? `${Math.round((profile.wins / matches) * 100)}%` : '—';
    if (this.winrateEl) this.winrateEl.textContent = winrate;

    const bonusAvailable = hasFirstWinBonus(save);
    if (this.dailyHintEl) {
      this.dailyHintEl.textContent = bonusAvailable
        ? 'Сегодняшняя победа принесёт +100 монет'
        : 'Бонус дня получен — возвращайтесь завтра';
      this.dailyHintEl.classList.toggle('daily-hint--used', !bonusAvailable);
    }

    if (saved) this.indicateSaved();
  }

  indicateSaved() {
    if (!this.saveIndicatorEl) return;
    if (this.saveIndicatorTextEl) this.saveIndicatorTextEl.textContent = 'Сохранено';
    this.saveIndicatorEl.classList.remove('is-flash');
    // Перезапуск CSS-анимации даже при повторном сохранении подряд.
    void this.saveIndicatorEl.offsetWidth;
    this.saveIndicatorEl.classList.add('is-flash');
    clearTimeout(this.saveFlashTimer);
    this.saveFlashTimer = setTimeout(() => {
      this.saveIndicatorEl?.classList.remove('is-flash');
    }, 1800);
  }

  /** Полное обновление после облачной загрузки или боя. */
  refresh() {
    this.renderProfile();
    if (!this.collectionEl?.classList.contains('hidden')) {
      this.renderCollection();
      if (this.collectionDetailOpen && this.collectionSelectedId) {
        this.renderCollectionDetail(this.collectionSelectedId, { focusBack: false });
      }
    }
    if (!this.deckEl?.classList.contains('hidden')) {
      this.renderDeck();
    }
  }

  // ---------------------------------------------------------- коллекция

  openCollection(opener = this.collectionBtn) {
    if (!this.getWorld()) return;
    this.collectionOpener = opener || document.activeElement;
    this.collectionDetailOpen = false;
    this.collectionSelectedId = null;
    this.renderCollection();
    this.showCollectionGrid();

    this.collectionEl.classList.remove('hidden');
    setInert(this.menuEl, true);
    setInert(this.bottomEl, true);

    this.collectionTrap?.release();
    this.collectionTrap = trapFocus(this.collectionEl, {
      initialFocus: this.collectionCloseBtn,
      returnFocus: this.collectionOpener,
      onEscape: () => {
        if (this.collectionDetailOpen) this.backToCollectionGrid();
        else this.closeCollection();
      },
    });
  }

  closeCollection() {
    const opener = this.collectionOpener;
    this.collectionTrap?.release({ restore: true });
    this.collectionTrap = null;
    this.collectionDetailOpen = false;
    this.collectionEl.classList.add('hidden');
    setInert(this.menuEl, false);
    setInert(this.bottomEl, true);
    focusElement(opener) || focusElement(this.playBtn);
  }

  renderCollection() {
    const save = this.getSave();
    const world = this.getWorld();
    if (!save || !world || !this.collectionGridEl) return;

    const ownedCount = world.cards.filter((card) =>
      save.profile.ownedCards.includes(card.id),
    ).length;
    if (this.collectionCoinsEl) this.collectionCoinsEl.textContent = coinLabel(save.profile.coins);
    if (this.collectionOwnedEl) {
      this.collectionOwnedEl.textContent = `${ownedCount} / ${world.cards.length}`;
    }

    this.collectionGridEl.textContent = '';
    for (const card of world.cards) {
      const state = cardState(save, card.id);
      this.collectionGridEl.appendChild(this.createCollectionCard(card, state));
    }
  }

  createCollectionCard(card, state) {
    const button = make('button', 'coll-card');
    button.type = 'button';
    button.dataset.card = card.id;
    button.dataset.owned = state.owned ? 'true' : 'false';
    button.dataset.rarity = card.rarity || 'common';
    button.style.setProperty('--card-color', card.color || '#24424a');

    const cost = make('span', 'coll-cost', String(card.cost));
    cost.setAttribute('aria-hidden', 'true');
    button.appendChild(cost);

    const status = make(
      'span',
      `coll-status ${state.locked ? 'coll-status--locked' : 'coll-status--owned'}`,
      state.locked ? 'Закрыта' : 'Открыта',
    );
    button.appendChild(status);

    button.appendChild(make('span', 'coll-name', card.name));
    button.appendChild(
      make('span', 'coll-meta', `${roleLabel(card)} · ${rarityLabel(card)}`),
    );
    if (state.locked) {
      const price = make('span', 'coll-price', `${state.cost} ◈`);
      price.setAttribute('aria-hidden', 'true');
      button.appendChild(price);
    }

    const lockText = state.locked
      ? `Закрыта, цена ${coinLabel(state.cost)}`
      : 'Открыта';
    button.setAttribute(
      'aria-label',
      `${card.name}. ${typeLabel(card)}, ${roleLabel(card)}, ${rarityLabel(card)}. ` +
        `${sparkLabel(card.cost)}. ${lockText}. Открыть описание.`,
    );
    button.addEventListener('click', () => this.openCollectionDetail(card.id));
    return button;
  }

  openCollectionDetail(cardId, { focus = true } = {}) {
    this.collectionSelectedId = cardId;
    this.collectionDetailOpen = true;
    this.collectionGridEl.setAttribute('hidden', '');
    this.collectionDetailEl.removeAttribute('hidden');
    this.renderCollectionDetail(cardId, { focusBack: focus });
  }

  backToCollectionGrid() {
    if (!this.collectionDetailOpen) return;
    const cardId = this.collectionSelectedId;
    this.collectionDetailOpen = false;
    this.collectionDetailEl.setAttribute('hidden', '');
    this.collectionGridEl.removeAttribute('hidden');
    this.renderCollection();
    const card = this.collectionGridEl.querySelector(`[data-card="${cardId}"]`);
    focusElement(card) || focusElement(this.collectionCloseBtn);
  }

  showCollectionGrid() {
    this.collectionDetailEl?.setAttribute('hidden', '');
    this.collectionGridEl?.removeAttribute('hidden');
  }

  renderCollectionDetail(cardId, { focusBack = true } = {}) {
    const save = this.getSave();
    const world = this.getWorld();
    if (!save || !world || !this.collectionDetailBodyEl) return;
    const card = world.cardsById?.[cardId];
    if (!card) return;

    const state = cardState(save, cardId);
    this.collectionDetailBodyEl.textContent = '';

    const head = make('div', 'detail-head');
    const title = make('h3', 'detail-title', card.name);
    title.id = 'collection-detail-title';
    head.appendChild(title);
    const chips = make('div', 'detail-chips');
    chips.appendChild(make('span', 'meta-chip', typeLabel(card)));
    chips.appendChild(make('span', `meta-chip meta-chip--${card.rarity || 'common'}`, rarityLabel(card)));
    chips.appendChild(make('span', 'meta-chip', roleLabel(card)));
    chips.appendChild(make('span', 'meta-chip meta-chip--cost', sparkLabel(card.cost)));
    head.appendChild(chips);
    this.collectionDetailBodyEl.appendChild(head);

    const desc = make('p', 'detail-desc', card.description || '');
    this.collectionDetailBodyEl.appendChild(desc);

    const stats = make('dl', 'detail-stats');
    const addStat = (label, value) => {
      const row = make('div', 'detail-stat');
      row.appendChild(make('dt', '', label));
      row.appendChild(make('dd', '', value));
      stats.appendChild(row);
    };
    addStat('Тип', typeLabel(card));
    addStat('Роль', roleLabel(card));
    addStat('Редкость', rarityLabel(card));
    addStat('Стоимость', sparkLabel(card.cost));
    addStat('Статус', state.owned ? 'Открыта' : 'Закрыта');
    if (state.locked) addStat('Цена', coinLabel(state.cost));
    this.collectionDetailBodyEl.appendChild(stats);

    const actions = make('div', 'detail-actions');
    const error = make('p', 'meta-error');
    error.setAttribute('role', 'alert');
    error.hidden = true;

    if (state.locked) {
      const unlock = make('button', 'primary', `Открыть за ${state.cost} ◈`);
      unlock.type = 'button';
      unlock.dataset.action = 'unlock';
      unlock.setAttribute(
        'aria-label',
        `Открыть карту «${card.name}» за ${coinLabel(state.cost)}`,
      );
      unlock.addEventListener('click', () => this.unlockCard(card.id));
      actions.appendChild(unlock);

      const balance = make(
        'p',
        'detail-balance',
        `На балансе: ${coinLabel(save.profile.coins)}`,
      );
      actions.appendChild(balance);
    } else {
      actions.appendChild(make('p', 'detail-owned', 'Карта уже в коллекции'));
    }

    this.collectionDetailBodyEl.appendChild(actions);
    this.collectionDetailBodyEl.appendChild(error);
    this.detailErrorEl = error;

    if (focusBack) focusElement(this.collectionBackBtn);
  }

  unlockCard(cardId) {
    const result = this.onUnlock?.(cardId);
    if (!result) return;
    if (result.ok) {
      this.showToast?.(
        `Карта «${result.name}» открыта за ${result.cost} монет`,
        'success',
      );
      this.renderCollection();
      this.renderCollectionDetail(cardId, { focusBack: true });
      return;
    }

    const message = result.message || 'Не удалось открыть карту.';
    if (this.detailErrorEl) {
      this.detailErrorEl.textContent = message;
      this.detailErrorEl.hidden = false;
    }
    this.showToast?.(message, 'error');
  }

  // -------------------------------------------------------- конструктор

  openDeck(opener = this.deckBtn) {
    const save = this.getSave();
    const world = this.getWorld();
    if (!save || !world) return;

    const saved = Array.isArray(save.profile.deck) ? save.profile.deck.slice(0, 8) : [];
    this.draft = [];
    for (let index = 0; index < 8; index += 1) {
      const id = saved[index];
      this.draft.push(typeof id === 'string' && id ? id : null);
    }

    this.deckOpener = opener || document.activeElement;
    this.clearDeckError();
    this.renderDeck();

    this.deckEl.classList.remove('hidden');
    setInert(this.menuEl, true);
    setInert(this.bottomEl, true);

    this.deckTrap?.release();
    this.deckTrap = trapFocus(this.deckEl, {
      initialFocus: this.deckSlotsEl?.querySelector('.slot:not(:disabled)') || this.deckSaveBtn,
      returnFocus: this.deckOpener,
      onEscape: () => this.closeDeck(),
    });
  }

  closeDeck({ restoreFocus = true } = {}) {
    const opener = this.deckOpener;
    this.deckTrap?.release({ restore: restoreFocus });
    this.deckTrap = null;
    this.deckEl.classList.add('hidden');
    this.clearDeckError();
    setInert(this.menuEl, false);
    setInert(this.bottomEl, true);
    if (restoreFocus) focusElement(opener) || focusElement(this.playBtn);
  }

  renderDeck() {
    const save = this.getSave();
    const world = this.getWorld();
    if (!save || !world) return;

    const filled = this.draft.filter(Boolean).length;
    if (this.deckCounterEl) {
      this.deckCounterEl.textContent = `${filled}/8`;
      this.deckCounterEl.dataset.complete = filled === 8 ? 'true' : 'false';
    }

    this.renderDeckSlots();
    this.renderDeckPool();
  }

  renderDeckSlots() {
    if (!this.deckSlotsEl) return;
    const world = this.getWorld();
    this.deckSlotsEl.textContent = '';

    this.draft.forEach((id, index) => {
      const card = id ? world.cardsById?.[id] : null;
      const slot = make('button', `slot ${card ? 'slot--filled' : 'slot--empty'}`);
      slot.type = 'button';
      slot.dataset.slot = String(index);
      if (card) slot.dataset.card = card.id;
      slot.style.setProperty('--card-color', card?.color || '#24424a');

      slot.appendChild(make('span', 'slot-index', String(index + 1)));
      if (card) {
        slot.appendChild(make('span', 'slot-name', card.name));
        slot.appendChild(
          make('span', 'slot-meta', `${roleLabel(card)} · ${sparkLabel(card.cost)}`),
        );
        slot.appendChild(make('span', 'slot-remove', '✕'));
        slot.setAttribute(
          'aria-label',
          `Слот ${index + 1}: ${card.name}. Убрать карту из колоды`,
        );
        slot.addEventListener('click', () => this.removeFromDeck(index));
      } else {
        slot.appendChild(make('span', 'slot-name', 'Пусто'));
        slot.disabled = true;
        slot.setAttribute('aria-label', `Слот ${index + 1}: пусто`);
      }
      this.deckSlotsEl.appendChild(slot);
    });
  }

  renderDeckPool() {
    if (!this.deckPoolEl) return;
    const save = this.getSave();
    const world = this.getWorld();
    this.deckPoolEl.textContent = '';

    const owned = world.cards.filter((card) => save.profile.ownedCards.includes(card.id));
    for (const card of owned) {
      const inDeck = this.draft.includes(card.id);
      const button = make('button', `pool-card ${inDeck ? 'pool-card--active' : ''}`);
      button.type = 'button';
      button.dataset.card = card.id;
      button.dataset.type = card.type;
      button.style.setProperty('--card-color', card.color || '#24424a');
      button.setAttribute('aria-pressed', inDeck ? 'true' : 'false');
      button.setAttribute(
        'aria-label',
        `${card.name}. ${typeLabel(card)}, ${roleLabel(card)}, ${sparkLabel(card.cost)}. ` +
          `${inDeck ? 'В колоде, нажмите чтобы убрать' : 'Нажмите чтобы добавить в колоду'}`,
      );

      const top = make('span', 'pool-top');
      top.appendChild(make('span', 'pool-cost', String(card.cost)));
      if (card.type === 'hero') top.appendChild(make('span', 'pool-hero', 'герой'));
      if (inDeck) top.appendChild(make('span', 'pool-check', '✓'));
      button.appendChild(top);
      button.appendChild(make('span', 'pool-name', card.name));
      button.appendChild(make('span', 'pool-meta', roleLabel(card)));

      button.addEventListener('click', () => this.toggleDeckCard(card.id));
      this.deckPoolEl.appendChild(button);
    }
  }

  toggleDeckCard(cardId) {
    const index = this.draft.indexOf(cardId);
    if (index >= 0) {
      this.removeFromDeck(index);
      return;
    }

    const empty = this.draft.indexOf(null);
    if (empty < 0) {
      this.showDeckError('Все 8 слотов заняты. Уберите карту из колоды.');
      this.focusPoolCard(cardId);
      return;
    }

    const next = this.draft.slice();
    next[empty] = cardId;
    const heroError = this.heroLimitError(next);
    if (heroError) {
      this.showDeckError(heroError);
      this.focusPoolCard(cardId);
      return;
    }

    this.draft = next;
    this.clearDeckError();
    this.renderDeck();
    this.focusPoolCard(cardId);
  }

  removeFromDeck(index) {
    const id = this.draft[index];
    if (!id) return;
    this.draft[index] = null;
    this.clearDeckError();
    this.renderDeck();
    this.focusPoolCard(id);
  }

  /** Берём конкретное сообщение валидатора, а не общий текст. */
  heroLimitError(deck) {
    const save = this.getSave();
    const world = this.getWorld();
    const validation = validateDeck(deck.filter(Boolean), {
      ownedCards: new Set(save.profile.ownedCards),
      cardsById: world.cardsById,
    });
    return validation.errors.find((error) => error.code === 'hero_limit')?.message || '';
  }

  focusPoolCard(cardId) {
    const target = this.deckPoolEl?.querySelector(`[data-card="${cardId}"]`);
    focusElement(target);
  }

  saveDeck() {
    const deck = this.draft.filter(Boolean);
    const result = this.onSaveDeck?.(deck);
    if (!result) return;

    if (result.saved) {
      this.closeDeck({ restoreFocus: true });
      this.showToast?.('Колода сохранена · 8/8', 'success');
      return;
    }

    const messages = (result.errors || [])
      .map((error) => error.message)
      .filter(Boolean);
    this.showDeckError(messages.join('\n') || result.message || 'Колода не сохранена.');
  }

  showDeckError(message) {
    if (!this.deckErrorEl) return;
    this.deckErrorEl.textContent = message;
    this.deckErrorEl.hidden = false;
    focusElement(this.deckErrorEl);
  }

  clearDeckError() {
    if (!this.deckErrorEl) return;
    this.deckErrorEl.textContent = '';
    this.deckErrorEl.hidden = true;
  }

  get collectionOpen() {
    return Boolean(this.collectionEl && !this.collectionEl.classList.contains('hidden'));
  }

  get deckOpen() {
    return Boolean(this.deckEl && !this.deckEl.classList.contains('hidden'));
  }
}
