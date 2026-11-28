/**
 * HUD: рука 4 из 8, следующая карта, эликсир, таймер, короны,
 * кнопка способности героя и короткие сообщения об ошибках постановки.
 * Карты читаются из runtime-модели боя, а не из захардкоженного списка.
 */
import { focusElement, setInert, trapFocus } from './focus.js';

const ROLE_META = Object.freeze({
  ground: { key: 'ground', icon: '⬟', label: 'земля' },
  air: { key: 'air', icon: '△', label: 'воздух' },
  all: { key: 'all', icon: '✦', label: 'все' },
  buildings: { key: 'buildings', icon: '▣', label: 'здания' },
  spell: { key: 'spell', icon: '◎', label: 'зона' },
  generate: { key: 'generate', icon: '◆', label: 'эликсир' },
  defense: { key: 'defense', icon: '⬢', label: 'защита' },
});

/** Утверждённые отображаемые имена карт: одинаковы на карточке, в title и aria-label. */
const DISPLAY_NAMES = Object.freeze({
  knight: 'Блок',
  archer: 'Оптика',
  goblins: 'Трио',
  giant: 'Слэм',
  glasswing: 'Дрон',
  riveter: 'Молот',
  saltSquall: 'Пульс',
  thunderstrike: 'Импакт',
  saltVeil: 'Глитч',
  lightningRod: 'Турель',
  saltWell: 'Генератор',
  lighthouseKeeper: 'Тренер',
});

function pluralRu(count, one, few, many) {
  const abs = Math.abs(count) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return many;
  if (last > 1 && last < 5) return few;
  if (last === 1) return one;
  return many;
}

function sparkLabel(count) {
  return `${count} ${pluralRu(count, 'искра', 'искры', 'искр')}`;
}

function displayCardName(card) {
  return DISPLAY_NAMES[card.id] || card.name;
}

function roleMeta(card) {
  if (card.type === 'spell') {
    return { ...ROLE_META.spell, label: `зона ${card.radius}` };
  }
  if (card.type === 'building') {
    return card.generate ? ROLE_META.generate : ROLE_META.defense;
  }
  if (card.targets === 'buildings') return ROLE_META.buildings;
  if (card.targets === 'air') return ROLE_META.air;
  if (card.targets === 'ground+air') return ROLE_META.all;
  return ROLE_META.ground;
}

export class HUD {
  constructor({
    handEl,
    elixirFill,
    elixirText,
    timerEl,
    playerCrownsEl,
    enemyCrownsEl,
    bannerEl,
    bannerTitleEl,
    bannerSubEl,
    nextCardEl,
    heroAbilityEl,
    toastEl,
    pauseButtonEl,
    pauseOverlayEl,
    resumeButtonEl,
    pauseMenuButtonEl,
    deckButtonEl,
    getBuffs,
    sprites,
    onRestart,
    onHeroAbility,
    onTogglePause,
    onExit,
    onDeck,
  }) {
    this.handEl = handEl;
    this.elixirFill = elixirFill;
    this.elixirText = elixirText;
    this.timerEl = timerEl;
    this.playerCrownsEl = playerCrownsEl;
    this.enemyCrownsEl = enemyCrownsEl;
    this.bannerEl = bannerEl;
    this.bannerTitleEl = bannerTitleEl;
    this.bannerSubEl = bannerSubEl;
    this.nextCardEl = nextCardEl;
    this.heroAbilityEl = heroAbilityEl;
    this.toastEl = toastEl;
    this.pauseButtonEl = pauseButtonEl;
    this.pauseOverlayEl = pauseOverlayEl;
    this.resumeButtonEl = resumeButtonEl;
    this.pauseMenuButtonEl = pauseMenuButtonEl;
    this.deckButtonEl = deckButtonEl;
    this.getBuffs = getBuffs || null;
    this.boosterEl = document.getElementById('battle-booster') || null;
    this.againButtonEl = document.getElementById('again-btn') || null;
    this.rewardEl = document.getElementById('banner-reward');
    this.rewardBaseEl = document.getElementById('reward-base');
    this.rewardBonusRowEl = document.getElementById('reward-bonus-row');
    this.rewardBonusEl = document.getElementById('reward-bonus');
    this.rewardBoosterRowEl = document.getElementById('reward-booster-row');
    this.rewardBoosterLabelEl = document.getElementById('reward-booster-label');
    this.rewardBoosterEl = document.getElementById('reward-booster');
    this.rewardCoinsEl = document.getElementById('reward-coins');
    this.rewardTrophiesEl = document.getElementById('reward-trophies');
    this.rewardArenaRowEl = document.getElementById('reward-arena-row');
    this.rewardArenaLabelEl = document.getElementById('reward-arena-label');
    this.rewardArenaEl = document.getElementById('reward-arena');
    this.rewardQuestsRowEl = document.getElementById('reward-quests-row');
    this.rewardQuestsEl = document.getElementById('reward-quests');
    this.rewardBalanceEl = document.getElementById('reward-balance');
    this.bottomEl = pauseButtonEl?.closest('#bottom') || null;
    this.sprites = sprites || null;
    this.elixirMeterEl = elixirFill?.closest('#elixir') || null;
    this.pauseIconEl = pauseButtonEl?.querySelector('.pause-icon') || null;
    this.playerCrownPips = playerCrownsEl
      ? Array.from(playerCrownsEl.querySelectorAll('.crown-pips i'))
      : [];
    this.enemyCrownPips = enemyCrownsEl
      ? Array.from(enemyCrownsEl.querySelectorAll('.crown-pips i'))
      : [];
    this.playerCrownValue = playerCrownsEl?.querySelector('.crown-value') || null;
    this.enemyCrownValue = enemyCrownsEl?.querySelector('.crown-value') || null;
    this.onRestart = onRestart;
    this.onHeroAbility = onHeroAbility;
    this.onTogglePause = onTogglePause;
    this.onExit = onExit;
    this.onDeck = onDeck;

    this.battle = null;
    this.selectedIndex = null;
    this.paused = false;
    this.handSignature = '';
    this.spriteRevision = -1;
    this.pauseTrap = null;
    this.resultTrap = null;

    this.lastElixirPercent = -1;
    this.lastElixirFloor = -1;
    this.lastTimer = '';
    this.lastOvertime = false;
    this.lastCrowns = '';
    this.lastHeroSignature = '';
    this.lastBoosterSignature = null;
    this.toastTimer = 0;

    this.againButtonEl?.addEventListener('click', () => {
      this.onRestart?.();
    });
    this.deckButtonEl?.addEventListener('click', () => {
      (this.onDeck || this.onExit)?.();
    });

    this.pauseButtonEl?.addEventListener('click', () => {
      this.onTogglePause?.();
    });

    this.resumeButtonEl?.addEventListener('click', () => {
      this.onTogglePause?.();
    });

    this.pauseMenuButtonEl?.addEventListener('click', () => {
      this.onExit?.();
    });

    this.heroAbilityEl?.addEventListener('click', () => {
      if (!this.battle || this.heroAbilityEl.disabled) return;
      this.onHeroAbility?.();
    });

    this.setPaused(false);
  }

  setBattle(battle) {
    this.battle = battle;
    this.selectedIndex = null;
    this.handSignature = '';
    this.lastElixirPercent = -1;
    this.lastElixirFloor = -1;
    this.lastTimer = '';
    this.lastOvertime = false;
    this.lastCrowns = '';
    this.lastHeroSignature = '';
    this.lastBoosterSignature = null;
    this.setPaused(false);
    this.renderHand();
    this.renderBooster();
    this.focusBattleStart();
  }

  /** HUD можно трогать только в активном бою; в меню, паузе и результате — нет. */
  setHudInert(value) {
    setInert(this.bottomEl, Boolean(value));
  }

  /** После старта боя и рестарта фокус остаётся на видимом HUD. */
  focusBattleStart() {
    focusElement(this.pauseButtonEl);
  }

  setPaused(paused) {
    const active = Boolean(paused);
    const wasPaused = this.paused;
    this.paused = active;

    this.pauseButtonEl?.classList.toggle('paused', active);
    this.pauseButtonEl?.setAttribute('aria-pressed', active ? 'true' : 'false');
    if (this.pauseButtonEl) {
      this.pauseButtonEl.setAttribute('aria-label', active ? 'Продолжить' : 'Пауза');
      this.pauseButtonEl.title = active ? 'Продолжить' : 'Пауза';
    }
    if (this.pauseIconEl) this.pauseIconEl.textContent = active ? '▶' : '❚❚';
    this.pauseOverlayEl?.classList.toggle('hidden', !active);

    if (active) {
      this.setHudInert(true);
      if (!this.pauseTrap) {
        this.pauseTrap = trapFocus(this.pauseOverlayEl, {
          initialFocus: this.resumeButtonEl,
          returnFocus: this.pauseButtonEl,
          onEscape: () => {
            // Закрываем паузу штатным переключателем, чтобы main.js
            // остановил/снял паузу и вернул фокус на кнопку паузы.
            this.pauseTrap?.release();
            this.pauseTrap = null;
            this.onTogglePause?.();
          },
        });
      }
    } else {
      const hadTrap = Boolean(this.pauseTrap);
      this.pauseTrap?.release();
      this.pauseTrap = null;

      if (this.battle && !this.battle.ended) {
        this.setHudInert(false);
        if (wasPaused || hadTrap) focusElement(this.pauseButtonEl);
      }
    }
  }

  selectedCard() {
    if (!this.battle || this.selectedIndex == null) return null;
    const id = this.battle.hand[this.selectedIndex];
    return id ? this.battle.getCard(id) : null;
  }

  roleLabel(card) {
    if (card.type === 'spell') return `радиус ${card.radius}`;
    if (card.type === 'building') {
      return card.generate ? 'эликсир' : 'защита';
    }
    if (card.targets === 'buildings') return 'здания';
    if (card.targets === 'air') return 'воздух';
    if (card.targets === 'ground+air') return 'земля+воздух';
    return 'земля';
  }

  renderHand() {
    if (!this.battle) return;

    // Атласы догружаются в фоне: как только появился новый спрайт, пересобираем
    // руку, чтобы заменить иконки на портреты без ожидания следующего цикла колоды.
    const spriteRevision = this.sprites?.revision ?? 0;
    if (spriteRevision !== this.spriteRevision) {
      this.spriteRevision = spriteRevision;
      this.handSignature = '';
    }

    const signature = `${this.battle.hand.join('|')}>${this.battle.nextCardId}`;
    if (signature !== this.handSignature) {
      this.handSignature = signature;
      this.handEl.innerHTML = '';

      this.battle.hand.forEach((id, index) => {
        const card = this.battle.getCard(id);
        if (!card) return;

        const meta = roleMeta(card);
        const name = displayCardName(card);
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'card';
        button.dataset.index = String(index);
        button.dataset.card = card.id;
        button.dataset.role = meta.key;
        button.style.setProperty('--card-color', card.color);
        button.setAttribute(
          'aria-label',
          `${name}, ${card.typeLabel}, ${sparkLabel(card.cost)}, цель: ${this.roleLabel(card)}`,
        );
        button.title = `${name}. ${card.description || ''}`.trim();
        // Все 12 карт получают кадр-портрет из атласа (idle / первый кадр FX).
        // Если атлас не загрузился, остаётся иконка типа и цветная подложка.
        let portrait = null;
        if (this.sprites?.has(card.id)) {
          portrait = this.sprites.portraitDataUrl(card.id, 64);
        }
        if (portrait) {
          button.classList.add('card--sprite');
          button.style.setProperty('--card-portrait', `url("${portrait}")`);
          button.dataset.sprite = 'portrait';
        } else {
          button.dataset.sprite = 'icon';
        }
        // Длинные имена («Генератор») на 640×360 чуть уже колонки: отдельный
        // класс уменьшает кегль и трекинг, не затрагивая остальные 11 имён.
        const nameClass = name.length >= 9 ? 'card-name card-name--long' : 'card-name';
        button.innerHTML =
          `<span class="card-cost">${card.cost}</span>` +
          `<span class="card-icon" aria-hidden="true">${card.typeIcon}</span>` +
          `<span class="${nameClass}">${name}</span>` +
          `<span class="card-role" aria-hidden="true">` +
          `<span class="card-role-icon">${meta.icon}</span>${meta.label}</span>`;

        button.addEventListener('click', () => {
          if (button.disabled || this.paused) return;
          this.selectedIndex = this.selectedIndex === index ? null : index;
          this.updateStates();
        });

        this.handEl.appendChild(button);
      });

      if (this.nextCardEl) {
        const next = this.battle.nextCardId
          ? this.battle.getCard(this.battle.nextCardId)
          : null;
        this.nextCardEl.textContent = next
          ? `Далее: ${displayCardName(next)} · ${next.cost}`
          : 'Далее: —';
        this.nextCardEl.dataset.type = next?.type || '';
      }
    }

    this.updateStates();
  }

  updateStates() {
    if (!this.battle) return;

    const elixir = this.battle.elixir.player;
    const max = this.battle.elixirMax || 10;
    const percent = Math.max(0, Math.min(100, (elixir / max) * 100));
    const rounded = Math.round(percent);
    const floor = Math.floor(elixir);

    if (rounded !== this.lastElixirPercent) {
      this.lastElixirPercent = rounded;
      this.elixirFill.style.width = `${rounded}%`;
    }

    if (floor !== this.lastElixirFloor) {
      this.lastElixirFloor = floor;
      this.elixirText.textContent = String(floor);
      if (this.elixirMeterEl) {
        this.elixirMeterEl.setAttribute('aria-valuenow', String(floor));
        this.elixirMeterEl.setAttribute('aria-label', `Искры: ${floor} из ${max}`);
      }
    }

    Array.from(this.handEl.children).forEach((button, index) => {
      const id = this.battle.hand[index];
      const card = id ? this.battle.getCard(id) : null;
      if (!card) return;

      const affordable = !this.battle.ended && card.cost <= elixir;
      if (button.disabled === affordable) button.disabled = !affordable;

      const selected = this.selectedIndex === index && affordable;
      if (button.classList.contains('selected') !== selected) {
        button.classList.toggle('selected', selected);
      }
      button.setAttribute('aria-pressed', selected ? 'true' : 'false');
    });

    if (this.selectedIndex != null) {
      const selectedCard = this.selectedCard();
      if (!selectedCard || selectedCard.cost > elixir || this.battle.ended) {
        this.selectedIndex = null;
      }
    }

    this.updateHeroAbility();
  }

  /**
   * Короны = лучи. Показываем число, три пипса-короны и словесную метку
   * команды: состояние читается не только цветом.
   */
  renderCrowns(player, enemy) {
    const max = 3;
    const setSide = (el, pips, valueEl, count, teamLabel) => {
      const safe = Math.max(0, Math.min(max, Number(count) || 0));
      pips.forEach((pip, index) => {
        pip.classList.toggle('on', index < safe);
      });
      if (valueEl) valueEl.textContent = String(safe);
      el?.setAttribute('aria-label', `Короны ${teamLabel}: ${safe} из ${max}`);
    };

    setSide(this.playerCrownsEl, this.playerCrownPips, this.playerCrownValue, player, 'игрока');
    setSide(this.enemyCrownsEl, this.enemyCrownPips, this.enemyCrownValue, enemy, 'врага');
  }

  /**
   * Бустер в бою: напоминание до победы. После победы recordBattle
   * списывает баф, и main.js вызывает renderBooster() ещё раз.
   */
  renderBooster() {
    if (!this.boosterEl) return;

    let buffs = { doubleCoins: false, coinSurge: false };
    try {
      buffs = this.getBuffs?.() || buffs;
    } catch {
      // Индикатор не должен ломать бой.
    }

    const parts = [];
    if (buffs.doubleCoins) parts.push('×2 монеты');
    if (buffs.coinSurge) parts.push('+75 монет');
    const signature = parts.join('|');

    if (signature === this.lastBoosterSignature) return;
    this.lastBoosterSignature = signature;

    if (parts.length === 0) {
      this.boosterEl.hidden = true;
      this.boosterEl.textContent = '';
      return;
    }

    this.boosterEl.hidden = false;
    this.boosterEl.textContent = `Бустер: ${parts.join(' · ')}`;
    this.boosterEl.title = 'Следующая победа усилит награду';
    this.boosterEl.setAttribute(
      'aria-label',
      `Активный бустер на следующую победу: ${parts.join(' и ')}`,
    );
  }

  updateHeroAbility() {
    if (!this.heroAbilityEl || !this.battle) return;

    const state = this.battle.getHeroAbilityInfo('player');
    const signature = `${state.available}|${state.ready}|${Math.ceil(state.cooldown)}|${state.ability?.cost ?? ''}|${state.reason}`;
    if (signature === this.lastHeroSignature) return;
    this.lastHeroSignature = signature;

    this.heroAbilityEl.classList.toggle('ready', Boolean(state.ready));
    this.heroAbilityEl.classList.toggle('no-hero', !state.available);
    this.heroAbilityEl.disabled = !state.ready;

    if (!state.available || !state.ability) {
      this.heroAbilityEl.textContent = '★';
      this.heroAbilityEl.title = state.reason || 'Герой не развёрнут';
      this.heroAbilityEl.setAttribute('aria-label', `Способность героя: ${this.heroAbilityEl.title}`);
      return;
    }

    const ability = state.ability;
    this.heroAbilityEl.textContent =
      state.cooldown > 0 ? `⏳${Math.ceil(state.cooldown)}` : `★ ${ability.cost}`;
    this.heroAbilityEl.title =
      `Вспышка: ${sparkLabel(ability.cost)}, радиус ${ability.radius}, ` +
      `КД ${ability.cooldown} с` +
      (state.reason ? ` · ${state.reason}` : '');
    this.heroAbilityEl.setAttribute(
      'aria-label',
      state.ready
        ? `Вспышка, ${sparkLabel(ability.cost)}: активировать`
        : state.cooldown > 0
          ? `Вспышка перезаряжается: ${Math.ceil(state.cooldown)} с`
          : `Вспышка недоступна: ${state.reason || 'нет условий'}`,
    );
  }

  clearSelection() {
    this.selectedIndex = null;
    this.updateStates();
  }

  showToast(message, kind = 'error') {
    if (!this.toastEl || !message) return;
    this.toastEl.textContent = message;
    this.toastEl.dataset.kind = kind;
    this.toastEl.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toastEl.classList.remove('show');
    }, 1800);
  }

  update() {
    if (!this.battle) return;

    this.renderHand();

    const seconds = Math.max(0, Math.ceil(this.battle.time));
    const timerText =
      `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    if (timerText !== this.lastTimer) {
      this.lastTimer = timerText;
      this.timerEl.textContent = timerText;
      this.timerEl.setAttribute('aria-label', `Таймер боя: ${timerText}`);
    }

    const overtime = this.battle.phase === 'overtime';
    if (overtime !== this.lastOvertime) {
      this.lastOvertime = overtime;
      this.timerEl.classList.toggle('overtime', overtime);
    }

    const crowns = `${this.battle.crowns.player}:${this.battle.crowns.enemy}`;
    if (crowns !== this.lastCrowns) {
      this.lastCrowns = crowns;
      this.renderCrowns(this.battle.crowns.player, this.battle.crowns.enemy);
    }

    this.renderBooster();
  }

  /** Разбивка награды: база, бонус дня, бустер, итоги, арена и задания. */
  renderReward(reward) {
    if (!this.rewardEl) return;
    if (!reward || !reward.ok) {
      this.rewardEl.hidden = true;
      return;
    }

    const signed = (value) => (value > 0 ? `+${value}` : value < 0 ? `${value}` : '0');
    if (this.rewardBaseEl) this.rewardBaseEl.textContent = signed(reward.coinsBase);
    if (this.rewardCoinsEl) this.rewardCoinsEl.textContent = signed(reward.coins);
    if (this.rewardTrophiesEl) this.rewardTrophiesEl.textContent = signed(reward.trophies);
    if (this.rewardBonusRowEl) this.rewardBonusRowEl.hidden = !reward.firstWin;
    if (this.rewardBonusEl) {
      this.rewardBonusEl.textContent = signed(reward.firstWin ? reward.firstWinBonus : 0);
    }

    const boosters = Array.isArray(reward.boosters) ? reward.boosters : [];
    if (this.rewardBoosterRowEl) {
      this.rewardBoosterRowEl.hidden = !(reward.boosterBonus > 0);
    }
    if (this.rewardBoosterLabelEl && reward.boosterBonus > 0) {
      const labels = boosters.map((booster) =>
        booster.id === 'double-coins' ? 'Бустер ×2' : 'Бустер +75',
      );
      this.rewardBoosterLabelEl.textContent =
        labels.length > 0 ? labels.join(' + ') : 'Бустер';
    }
    if (this.rewardBoosterEl) {
      this.rewardBoosterEl.textContent = signed(reward.boosterBonus || 0);
    }

    const arena = reward.arena;
    if (this.rewardArenaRowEl) {
      this.rewardArenaRowEl.hidden = !arena?.current;
    }
    if (arena?.current) {
      if (this.rewardArenaLabelEl) {
        this.rewardArenaLabelEl.textContent = arena.changed ? 'Новая арена' : 'Арена';
      }
      if (this.rewardArenaEl) {
        const claim = arena.canClaim?.[0];
        this.rewardArenaEl.textContent =
          arena.current.name + (claim ? ` · заберите +${claim.reward}` : '');
      }
    }

    if (this.rewardQuestsRowEl) {
      const quests = reward.quests?.quests || [];
      this.rewardQuestsRowEl.hidden = quests.length === 0;
      if (this.rewardQuestsEl && quests.length > 0) {
        const short = {
          'win-1': 'Победа',
          'play-3': 'Бои',
          'earn-150': 'Монеты',
        };
        const parts = quests.map(
          (quest) =>
            `${short[quest.id] || quest.title} ${quest.progress}/${quest.target}`,
        );
        const ready = quests.filter((quest) => quest.completed && !quest.claimed).length;
        this.rewardQuestsEl.textContent =
          parts.join(' · ') + (ready > 0 ? ` · награда: ${ready}` : '');
      }
    }

    if (this.rewardBalanceEl) {
      this.rewardBalanceEl.textContent =
        `Баланс: ${reward.coinsAfter} монет · ${reward.trophiesAfter} кубков`;
    }
    this.rewardEl.hidden = false;
  }

  showBanner(title, subtitle, { reward = null } = {}) {
    const normalized = String(title || '').toLowerCase();
    const result = normalized.includes('победа')
      ? 'win'
      : normalized.includes('пораж')
        ? 'loss'
        : 'draw';
    this.bannerEl.dataset.result = result;
    this.bannerEl.setAttribute(
      'aria-label',
      `${title}. ${subtitle || ''}`.trim(),
    );
    this.bannerTitleEl.textContent = title;
    this.bannerSubEl.textContent = subtitle;
    this.renderReward(reward);
    this.bannerEl.classList.remove('hidden');
    this.bannerEl.classList.toggle('banner--win', result === 'win');
    this.bannerEl.classList.toggle('banner--loss', result === 'loss');
    this.bannerEl.classList.toggle('banner--draw', result === 'draw');

    // Результат — модальный диалог: HUD под ним недоступен, первый фокус
    // на «Ещё бой», Tab ходит только между кнопками баннера.
    this.setHudInert(true);
    this.resultTrap?.release();
    this.resultTrap = trapFocus(this.bannerEl, {
      initialFocus: this.againButtonEl,
      returnFocus: this.againButtonEl,
    });
  }

  hideBanner() {
    this.resultTrap?.release();
    this.resultTrap = null;
    this.bannerEl.classList.add('hidden');
  }
}
