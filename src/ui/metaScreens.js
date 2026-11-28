/**
 * Экраны мета-слоя CHIB Arena: профиль в меню, коллекция и конструктор колоды.
 *
 * Модуль знает только DOM и переданные колбэки. Экономику, валидацию и
 * сохранение выполняет main.js через src/meta/profile.js — второй источник
 * правды не создаётся. Все диалоги удерживают фокус, закрываются по Escape
 * и возвращают фокус на кнопку, которая их открыла.
 */
import { focusElement, setInert, trapFocus } from './focus.js';
import {
  cardState,
  getArenaState,
  getBuffs,
  getDailyOffers,
  getQuestBoard,
  hasFirstWinBonus,
  trophiesToNextArena,
  validateDeck,
} from '../meta/profile.js';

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

/** YYYY-MM-DD → ДД.ММ.ГГГГ без сдвига часового пояса. */
function formatDateKey(key) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''));
  return match ? `${match[3]}.${match[2]}.${match[1]}` : '';
}

function percentOf(value, target) {
  const safeTarget = Number(target) || 0;
  if (safeTarget <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((Number(value) / safeTarget) * 100)));
}

const OFFER_REASONS = Object.freeze({
  already_purchased: 'Уже куплено',
  already_owned: 'Карта уже открыта',
  already_active: 'Бустер уже активен',
  not_enough_coins: 'Не хватает монет',
});

const BOOSTER_TITLES = Object.freeze({
  'double-coins': 'Двойные монеты',
  'coin-surge': 'Прилив монет',
});

/** Витрина и меню говорят об одном и том же эффекте одними словами. */
function boosterEffect(booster) {
  if (booster === 'double-coins') return 'Следующая победа: ×2 монеты';
  if (booster === 'coin-surge') return 'Следующая победа: +75 монет';
  return '';
}

function make(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

export class MetaScreens {
  constructor({
    getSave,
    getWorld,
    onUnlock,
    onSaveDeck,
    onClaimArena,
    onClaimQuest,
    onBuyOffer,
    showToast,
    onPlay,
    onTutorial,
  }) {
    this.getSave = getSave;
    this.getWorld = getWorld;
    this.onUnlock = onUnlock;
    this.onSaveDeck = onSaveDeck;
    this.onClaimArena = onClaimArena;
    this.onClaimQuest = onClaimQuest;
    this.onBuyOffer = onBuyOffer;
    this.showToast = showToast;
    this.onPlay = onPlay;
    this.onTutorial = onTutorial;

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
    this.menuBoosterEl = document.getElementById('menu-booster');
    this.saveIndicatorEl = document.getElementById('save-indicator');
    this.saveIndicatorTextEl = document.getElementById('save-indicator-text');

    this.playBtn = document.getElementById('play-btn');
    this.deckBtn = document.getElementById('deck-menu-btn');
    this.collectionBtn = document.getElementById('collection-btn');

    this.arenasBtn = document.getElementById('arenas-btn');
    this.questsBtn = document.getElementById('quests-btn');
    this.shopBtn = document.getElementById('shop-btn');
    this.tutorialBtn = document.getElementById('tutorial-btn');
    this.arenasBadgeEl = document.getElementById('arenas-badge');
    this.questsBadgeEl = document.getElementById('quests-badge');
    this.shopBadgeEl = document.getElementById('shop-badge');

    this.arenasEl = document.getElementById('arenas');
    this.arenasProgressEl = document.getElementById('arenas-progress');
    this.arenasListEl = document.getElementById('arenas-list');
    this.arenasCoinsEl = document.getElementById('arenas-coins-text');
    this.arenasCloseBtn = document.getElementById('arenas-close');

    this.questsEl = document.getElementById('quests');
    this.questsListEl = document.getElementById('quests-list');
    this.questsBonusEl = document.getElementById('quests-bonus');
    this.questsDateEl = document.getElementById('quests-date');
    this.questsStreakEl = document.getElementById('quests-streak');
    this.questsCloseBtn = document.getElementById('quests-close');

    this.shopEl = document.getElementById('shop');
    this.shopListEl = document.getElementById('shop-list');
    this.shopBuffsEl = document.getElementById('shop-buffs');
    this.shopDateEl = document.getElementById('shop-date');
    this.shopCoinsEl = document.getElementById('shop-coins-text');
    this.shopCloseBtn = document.getElementById('shop-close');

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
    this.arenasTrap = null;
    this.questsTrap = null;
    this.shopTrap = null;
    this.collectionOpener = null;
    this.deckOpener = null;
    this.arenasOpener = null;
    this.questsOpener = null;
    this.shopOpener = null;
    this.collectionDetailOpen = false;
    this.collectionSelectedId = null;
    this.draft = [];
    this.saveFlashTimer = 0;

    this.playBtn?.addEventListener('click', () => this.onPlay?.());
    this.collectionBtn?.addEventListener('click', () => this.openCollection(this.collectionBtn));
    this.deckBtn?.addEventListener('click', () => this.openDeck(this.deckBtn));
    this.arenasBtn?.addEventListener('click', () => this.openArenas(this.arenasBtn));
    this.questsBtn?.addEventListener('click', () => this.openQuests(this.questsBtn));
    this.shopBtn?.addEventListener('click', () => this.openShop(this.shopBtn));
    this.tutorialBtn?.addEventListener('click', () => this.onTutorial?.());

    this.collectionCloseBtn?.addEventListener('click', () => this.closeCollection());
    this.collectionBackBtn?.addEventListener('click', () => this.backToCollectionGrid());
    this.deckCloseBtn?.addEventListener('click', () => this.closeDeck());
    this.deckCancelBtn?.addEventListener('click', () => this.closeDeck());
    this.deckSaveBtn?.addEventListener('click', () => this.saveDeck());
    this.arenasCloseBtn?.addEventListener('click', () => this.closeArenas());
    this.questsCloseBtn?.addEventListener('click', () => this.closeQuests());
    this.shopCloseBtn?.addEventListener('click', () => this.closeShop());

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

    this.renderMenuBooster();
    this.updateBadges();

    if (saved) this.indicateSaved();
  }

  /** Активный бустер виден в меню до следующей победы. */
  renderMenuBooster() {
    if (!this.menuBoosterEl) return;
    const save = this.getSave();
    if (!save?.profile) {
      this.menuBoosterEl.hidden = true;
      return;
    }

    const buffs = getBuffs(save);
    const parts = [];
    if (buffs.doubleCoins) parts.push('×2 монеты');
    if (buffs.coinSurge) parts.push('+75 монет');
    if (parts.length === 0) {
      this.menuBoosterEl.hidden = true;
      this.menuBoosterEl.textContent = '';
      return;
    }

    this.menuBoosterEl.hidden = false;
    this.menuBoosterEl.textContent = `Следующая победа: ${parts.join(' · ')}`;
    this.menuBoosterEl.title = 'Бустер сгорает только на победе';
  }

  /** Бейджи разделов: награды арен, незабранные задания, бесплатный оффер. */
  updateBadges() {
    const save = this.getSave();
    if (!save?.profile) return;

    let arenaCount = 0;
    let questCount = 0;
    let freeCount = 0;

    try {
      arenaCount = getArenaState(save).arenas.filter((arena) => arena.canClaim).length;
      questCount = getQuestBoard(save).quests.filter(
        (quest) => quest.completed && !quest.claimed,
      ).length;
      freeCount = getDailyOffers(save).offers.filter(
        (offer) => offer.price === 0 && offer.canBuy,
      ).length;
    } catch {
      // Бейдж — подсказка, а не источник правды: сбой данных не должен
      // ломать меню.
    }

    this.setNavBadge(
      this.arenasBadgeEl,
      this.arenasBtn,
      arenaCount,
      'Арены',
      'Доступных наград арен',
    );
    this.setNavBadge(
      this.questsBadgeEl,
      this.questsBtn,
      questCount,
      'Задания',
      'Заданий готовы к награде',
    );
    this.setNavBadge(
      this.shopBadgeEl,
      this.shopBtn,
      freeCount,
      'Магазин',
      'Бесплатных офферов',
    );
  }

  setNavBadge(badgeEl, buttonEl, count, label, ariaPrefix) {
    const value = Math.max(0, Number(count) || 0);
    if (badgeEl) {
      badgeEl.textContent = String(value);
      badgeEl.hidden = value === 0;
    }
    if (buttonEl) {
      buttonEl.setAttribute(
        'aria-label',
        value > 0 ? `${label}. ${ariaPrefix}: ${value}` : label,
      );
      buttonEl.dataset.badge = value > 0 ? String(value) : '';
    }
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
    if (this.arenasOpen) this.renderArenas();
    if (this.questsOpen) this.renderQuests();
    if (this.shopOpen) this.renderShop();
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

  // -------------------------------------------------------------- арены

  openArenas(opener = this.arenasBtn) {
    if (!this.getSave()) return;
    this.arenasOpener = opener || document.activeElement;
    this.renderArenas();
    this.arenasEl.classList.remove('hidden');
    setInert(this.menuEl, true);
    setInert(this.bottomEl, true);

    this.arenasTrap?.release();
    this.arenasTrap = trapFocus(this.arenasEl, {
      initialFocus: this.arenasCloseBtn,
      returnFocus: this.arenasOpener,
      onEscape: () => this.closeArenas(),
    });
  }

  closeArenas() {
    const opener = this.arenasOpener;
    this.arenasTrap?.release({ restore: true });
    this.arenasTrap = null;
    this.arenasEl.classList.add('hidden');
    setInert(this.menuEl, false);
    setInert(this.bottomEl, true);
    focusElement(opener) || focusElement(this.playBtn);
  }

  renderArenas() {
    const save = this.getSave();
    if (!save?.profile) return;

    const state = getArenaState(save);
    const next = trophiesToNextArena(state.trophies);
    if (this.arenasCoinsEl) {
      this.arenasCoinsEl.textContent = coinLabel(save.profile.coins);
    }

    if (this.arenasProgressEl) {
      this.arenasProgressEl.textContent = '';

      const head = make('div', 'arena-progress-head');
      const main = make('div', 'arena-progress-main');
      main.appendChild(make('p', 'card-kicker', 'Текущая арена'));
      main.appendChild(make('h3', 'arena-progress-title', state.current.name));
      main.appendChild(
        make(
          'p',
          'card-meta',
          `${state.trophies} кубков · награда +${state.current.reward} ◈`,
        ),
      );
      head.appendChild(main);

      const nextChip = make(
        'span',
        `card-status ${next.id ? 'card-status--info' : 'card-status--done'}`,
        next.id ? `До следующей: ${next.left}` : 'Максимум',
      );
      head.appendChild(nextChip);
      this.arenasProgressEl.appendChild(head);

      const percent = next.id
        ? percentOf(
            state.trophies - state.current.minTrophies,
            next.required - state.current.minTrophies,
          )
        : 100;

      const row = make('div', 'arena-progress-row');
      row.appendChild(
        make(
          'span',
          'arena-progress-label',
          next.id
            ? `До «${next.name}»: ${next.left} ${pluralRu(next.left, 'кубок', 'кубка', 'кубков')}`
            : 'Все арены достигнуты',
        ),
      );
      row.appendChild(make('span', 'arena-progress-value', `${percent}%`));
      this.arenasProgressEl.appendChild(row);

      const bar = make('div', 'arena-bar');
      bar.setAttribute('role', 'progressbar');
      bar.setAttribute('aria-valuemin', '0');
      bar.setAttribute('aria-valuemax', '100');
      bar.setAttribute('aria-valuenow', String(percent));
      bar.setAttribute(
        'aria-label',
        next.id
          ? `Прогресс до арены «${next.name}»: ${percent} процентов`
          : 'Все арены достигнуты',
      );
      const fill = make('i');
      fill.style.width = `${percent}%`;
      bar.appendChild(fill);
      this.arenasProgressEl.appendChild(bar);
    }

    if (!this.arenasListEl) return;
    this.arenasListEl.textContent = '';

    for (const arena of state.arenas) {
      const card = make('article', 'card-row arena-card');
      const isCurrent = arena.id === state.current.id;
      card.dataset.arena = arena.id;
      card.dataset.state = arena.claimed
        ? 'claimed'
        : arena.canClaim
          ? 'available'
          : 'locked';
      card.classList.toggle('card-row--current', isCurrent);
      card.setAttribute('aria-labelledby', `arena-name-${arena.id}`);

      const main = make('div', 'card-main');
      const range = arena.maxTrophies == null
        ? `${arena.minTrophies}+ кубков`
        : `${arena.minTrophies}–${arena.maxTrophies} кубков`;
      const kicker = make('p', 'card-kicker', `Порог ${range}`);
      if (isCurrent) {
        const chip = make('span', 'card-current', 'Текущая');
        kicker.appendChild(chip);
      }
      main.appendChild(kicker);

      const title = make('h3', 'card-title', arena.name);
      title.id = `arena-name-${arena.id}`;
      main.appendChild(title);

      const missing = Math.max(0, arena.minTrophies - state.trophies);
      const note = arena.claimed
        ? 'Награда получена'
        : arena.canClaim
          ? 'Награда доступна'
          : `Нужно ещё ${missing} ${pluralRu(missing, 'кубок', 'кубка', 'кубков')}`;
      main.appendChild(make('p', 'card-meta', note));

      const side = make('div', 'card-side');
      side.appendChild(make('span', 'card-reward', `+${arena.reward} ◈`));

      if (arena.canClaim) {
        const button = make('button', 'primary card-action', `Забрать +${arena.reward}`);
        button.type = 'button';
        button.dataset.action = 'claim-arena';
        button.dataset.arena = arena.id;
        button.setAttribute(
          'aria-label',
          `Забрать награду арены «${arena.name}»: ${arena.reward} монет`,
        );
        button.addEventListener('click', () => this.claimArenaReward(arena.id));
        side.appendChild(button);
      } else {
        const status = make(
          'span',
          `card-status ${arena.claimed ? 'card-status--done' : 'card-status--locked'}`,
          arena.claimed ? 'Получено' : 'Закрыто',
        );
        side.appendChild(status);
      }

      card.appendChild(main);
      card.appendChild(side);
      this.arenasListEl.appendChild(card);
    }
  }

  claimArenaReward(arenaId) {
    const result = this.onClaimArena?.(arenaId);
    if (!result) return;

    if (!result.ok) {
      this.showToast?.(result.message || 'Не удалось забрать награду арены.', 'error');
      this.renderArenas();
      return;
    }

    this.showToast?.(
      `Арена «${result.name}»: +${result.reward} монет`,
      'success',
    );
    this.renderArenas();
  }

  // ------------------------------------------------------------ задания

  openQuests(opener = this.questsBtn) {
    if (!this.getSave()) return;
    this.questsOpener = opener || document.activeElement;
    this.renderQuests();
    this.questsEl.classList.remove('hidden');
    setInert(this.menuEl, true);
    setInert(this.bottomEl, true);

    this.questsTrap?.release();
    this.questsTrap = trapFocus(this.questsEl, {
      initialFocus: this.questsCloseBtn,
      returnFocus: this.questsOpener,
      onEscape: () => this.closeQuests(),
    });
  }

  closeQuests() {
    const opener = this.questsOpener;
    this.questsTrap?.release({ restore: true });
    this.questsTrap = null;
    this.questsEl.classList.add('hidden');
    setInert(this.menuEl, false);
    setInert(this.bottomEl, true);
    focusElement(opener) || focusElement(this.playBtn);
  }

  renderQuests() {
    const save = this.getSave();
    if (!save?.profile) return;

    const board = getQuestBoard(save);

    if (this.questsStreakEl) {
      this.questsStreakEl.textContent =
        `Серия: ${board.streak} ${pluralRu(board.streak, 'день', 'дня', 'дней')}`;
      this.questsStreakEl.title =
        `Текущая серия: ${board.streak}. Лучшая серия: ${board.maxStreak}.`;
      this.questsStreakEl.setAttribute(
        'aria-label',
        `Текущая серия ${board.streak}, лучшая серия ${board.maxStreak}`,
      );
    }

    if (this.questsBonusEl) {
      this.questsBonusEl.textContent = '';
      this.questsBonusEl.dataset.paid = board.bonusPaid ? 'true' : 'false';

      const main = make('div', 'quest-bonus-main');
      main.appendChild(make('span', 'quest-bonus-label', `Бонус серии +${board.bonus}`));
      main.appendChild(
        make(
          'span',
          `card-status ${board.bonusPaid ? 'card-status--done' : 'card-status--info'}`,
          board.bonusPaid ? 'Получен' : 'За все три задания',
        ),
      );
      this.questsBonusEl.appendChild(main);
      this.questsBonusEl.appendChild(
        make(
          'p',
          'quest-bonus-note',
          board.bonusPaid
            ? `Серия ${board.streak} ${pluralRu(board.streak, 'день', 'дня', 'дней')}, лучшая — ${board.maxStreak}.`
            : 'Заберите награды всех трёх заданий, чтобы получить бонус серии.',
        ),
      );
    }

    if (this.questsDateEl) {
      const formatted = formatDateKey(board.date);
      this.questsDateEl.textContent = formatted
        ? `Прогресс за ${formatted}. В новый день задания сбрасываются.`
        : 'Прогресс сбрасывается по локальной дате игрока.';
    }

    if (!this.questsListEl) return;
    this.questsListEl.textContent = '';

    for (const quest of board.quests) {
      const card = make('article', 'card-row quest-card');
      card.dataset.quest = quest.id;
      card.dataset.state = quest.claimed
        ? 'claimed'
        : quest.completed
          ? 'completed'
          : 'active';
      card.setAttribute('aria-labelledby', `quest-name-${quest.id}`);

      const main = make('div', 'card-main');
      main.appendChild(make('p', 'card-kicker', 'Задание дня'));

      const title = make('h3', 'card-title', quest.title);
      title.id = `quest-name-${quest.id}`;
      main.appendChild(title);
      main.appendChild(make('p', 'card-meta', quest.description));

      const percent = percentOf(quest.progress, quest.target);
      const bar = make('div', 'quest-progress');
      bar.setAttribute('role', 'progressbar');
      bar.setAttribute('aria-valuemin', '0');
      bar.setAttribute('aria-valuemax', String(quest.target));
      bar.setAttribute('aria-valuenow', String(quest.progress));
      bar.setAttribute(
        'aria-label',
        `${quest.title}: ${quest.progress} из ${quest.target}`,
      );
      const fill = make('i');
      fill.style.width = `${percent}%`;
      bar.appendChild(fill);
      main.appendChild(bar);

      const foot = make('div', 'card-foot');
      foot.appendChild(make('span', 'card-progress', `${quest.progress} / ${quest.target}`));
      foot.appendChild(
        make(
          'span',
          `card-status ${quest.claimed ? 'card-status--done' : quest.completed ? 'card-status--ready' : 'card-status--locked'}`,
          quest.claimed ? 'Забрано' : quest.completed ? 'Готово' : 'В процессе',
        ),
      );
      main.appendChild(foot);

      const side = make('div', 'card-side');
      side.appendChild(make('span', 'card-reward', `+${quest.reward} ◈`));

      if (quest.completed && !quest.claimed) {
        const button = make('button', 'primary card-action', `Забрать +${quest.reward}`);
        button.type = 'button';
        button.dataset.action = 'claim-quest';
        button.dataset.quest = quest.id;
        button.setAttribute(
          'aria-label',
          `Забрать награду задания «${quest.title}»: ${quest.reward} монет`,
        );
        button.addEventListener('click', () => this.claimQuestReward(quest.id));
        side.appendChild(button);
      } else {
        side.appendChild(
          make(
            'span',
            `card-status ${quest.claimed ? 'card-status--done' : 'card-status--locked'}`,
            quest.claimed
              ? 'Получено'
              : `Ещё ${Math.max(0, quest.target - quest.progress)}`,
          ),
        );
      }

      card.appendChild(main);
      card.appendChild(side);
      this.questsListEl.appendChild(card);
    }
  }

  claimQuestReward(questId) {
    const result = this.onClaimQuest?.(questId);
    if (!result) return;

    if (!result.ok) {
      this.showToast?.(result.message || 'Не удалось забрать награду задания.', 'error');
      this.renderQuests();
      return;
    }

    const bonus = result.bonus > 0 ? ` и бонус серии +${result.bonus}` : '';
    this.showToast?.(`Задание выполнено: +${result.reward} монет${bonus}`, 'success');
    this.renderQuests();
  }

  // ------------------------------------------------------------- магазин

  openShop(opener = this.shopBtn) {
    if (!this.getSave()) return;
    this.shopOpener = opener || document.activeElement;
    this.renderShop();
    this.shopEl.classList.remove('hidden');
    setInert(this.menuEl, true);
    setInert(this.bottomEl, true);

    this.shopTrap?.release();
    this.shopTrap = trapFocus(this.shopEl, {
      initialFocus: this.shopCloseBtn,
      returnFocus: this.shopOpener,
      onEscape: () => this.closeShop(),
    });
  }

  closeShop() {
    const opener = this.shopOpener;
    this.shopTrap?.release({ restore: true });
    this.shopTrap = null;
    this.shopEl.classList.add('hidden');
    setInert(this.menuEl, false);
    setInert(this.bottomEl, true);
    focusElement(opener) || focusElement(this.playBtn);
  }

  offerTitle(offer) {
    const world = this.getWorld();
    if (offer.type === 'card') {
      return world?.cardsById?.[offer.cardId]?.name || offer.cardId;
    }
    if (offer.type === 'booster') {
      return BOOSTER_TITLES[offer.booster] || offer.booster;
    }
    return 'Ежедневный сундук';
  }

  offerEffect(offer) {
    if (offer.type === 'card') {
      return 'Открывает карту со скидкой 20%';
    }
    if (offer.type === 'booster') return boosterEffect(offer.booster);
    return `Бесплатно: +${offer.coins} монет`;
  }

  renderShop() {
    const save = this.getSave();
    if (!save?.profile) return;

    const shop = getDailyOffers(save);
    if (this.shopCoinsEl) this.shopCoinsEl.textContent = coinLabel(shop.coins);

    if (this.shopBuffsEl) {
      const active = [];
      if (shop.buffs.doubleCoins) active.push('×2 монеты');
      if (shop.buffs.coinSurge) active.push('+75 монет');
      this.shopBuffsEl.textContent = active.length
        ? `Активно до победы: ${active.join(' · ')}`
        : 'Активных бустеров нет';
      this.shopBuffsEl.dataset.active = active.length ? 'true' : 'false';
    }

    if (this.shopDateEl) {
      const formatted = formatDateKey(shop.date);
      this.shopDateEl.textContent = formatted
        ? `Офферы на ${formatted}. Набор обновится завтра.`
        : 'Набор офферов обновится завтра.';
    }

    if (!this.shopListEl) return;
    this.shopListEl.textContent = '';

    for (const offer of shop.offers) {
      const titleText = this.offerTitle(offer);
      const card = make('article', 'card-row shop-card');
      card.dataset.offer = offer.id;
      card.dataset.type = offer.type;
      card.dataset.state = offer.purchased
        ? 'purchased'
        : offer.canBuy
          ? 'available'
          : 'blocked';
      card.setAttribute('aria-labelledby', `offer-name-${offer.id}`);

      const main = make('div', 'card-main');
      const typeLabel =
        offer.type === 'card'
          ? 'Карта со скидкой'
          : offer.type === 'booster'
            ? 'Бустер'
            : 'Бесплатный сундук';
      main.appendChild(make('p', 'card-kicker', typeLabel));

      const title = make('h3', 'card-title', titleText);
      title.id = `offer-name-${offer.id}`;
      main.appendChild(title);
      main.appendChild(make('p', 'card-meta', this.offerEffect(offer)));

      const price = make('p', 'card-price');
      if (offer.type === 'card') {
        price.appendChild(make('span', 'card-old', `${offer.basePrice} ◈`));
        price.appendChild(make('span', 'card-discount', `−${offer.discount}%`));
        price.appendChild(make('strong', '', `${offer.price} ◈`));
      } else if (offer.price === 0) {
        price.appendChild(make('strong', '', 'Бесплатно'));
      } else {
        price.appendChild(make('strong', '', `${offer.price} ◈`));
      }
      main.appendChild(price);

      const side = make('div', 'card-side');
      const reason = offer.reason;
      let reasonText = '';
      if (reason === 'not_enough_coins') {
        reasonText = `Не хватает ${Math.max(0, offer.price - shop.coins)}`;
      } else if (reason) {
        reasonText = OFFER_REASONS[reason] || 'Недоступно';
      }

      if (offer.canBuy) {
        const label =
          offer.type === 'chest' ? 'Забрать' : `Купить за ${offer.price}`;
        const button = make('button', 'primary card-action', label);
        button.type = 'button';
        button.dataset.action = 'buy-offer';
        button.dataset.offer = offer.id;
        button.setAttribute(
          'aria-label',
          offer.type === 'chest'
            ? `Забрать бесплатный сундук: ${offer.coins} монет`
            : `Купить «${titleText}» за ${offer.price} монет: ${this.offerEffect(offer)}`,
        );
        button.addEventListener('click', () => this.buyOffer(offer));
        side.appendChild(button);
      } else {
        const done = reason === 'already_purchased' || reason === 'already_owned';
        const button = make(
          'button',
          'secondary card-action card-action--disabled',
          done ? (offer.type === 'chest' ? 'Получено' : 'Куплено') : reasonText || 'Недоступно',
        );
        button.type = 'button';
        button.disabled = true;
        button.dataset.action = 'buy-offer-blocked';
        button.setAttribute(
          'aria-label',
          `${titleText}: ${reasonText || 'недоступно'}`,
        );
        side.appendChild(button);
        if (reasonText) side.appendChild(make('span', 'card-status card-status--locked', reasonText));
      }

      card.appendChild(main);
      card.appendChild(side);
      this.shopListEl.appendChild(card);
    }
  }

  buyOffer(offer) {
    const result = this.onBuyOffer?.(offer.id);
    if (!result) return;

    if (!result.ok) {
      this.showToast?.(result.message || 'Покупка не удалась.', 'error');
      this.renderShop();
      return;
    }

    if (result.type === 'card') {
      const name = this.getWorld()?.cardsById?.[result.cardId]?.name || result.cardId;
      this.showToast?.(`Карта «${name}» открыта за ${result.coinsSpent} монет`, 'success');
    } else if (result.type === 'booster') {
      const name = BOOSTER_TITLES[result.booster] || result.booster;
      this.showToast?.(`Бустер «${name}» активен до следующей победы`, 'success');
    } else {
      this.showToast?.(`Сундук: +${result.coinsGained} монет`, 'success');
    }
    this.renderShop();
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

  get arenasOpen() {
    return Boolean(this.arenasEl && !this.arenasEl.classList.contains('hidden'));
  }

  get questsOpen() {
    return Boolean(this.questsEl && !this.questsEl.classList.contains('hidden'));
  }

  get shopOpen() {
    return Boolean(this.shopEl && !this.shopEl.classList.contains('hidden'));
  }
}
