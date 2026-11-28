/**
 * Утилиты клавиатурной доступности: inert-изоляция фоновых слоёв и
 * ловушка фокуса для модальных диалогов (пауза, результат).
 *
 * Ничего не знает о геймплее: только DOM, фокус и Tab/Escape.
 */

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'iframe',
  'audio[controls]',
  'video[controls]',
  '[contenteditable="true"]',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

const inertSupported =
  typeof HTMLElement !== 'undefined' && 'inert' in HTMLElement.prototype;

/** Резервное состояние tabindex для браузеров без inert. */
const inertFallback = new WeakMap();

function isRendered(el) {
  if (!el) return false;
  if (el.hidden) return false;
  if (el.getAttribute('aria-hidden') === 'true') return false;
  if (typeof el.getClientRects === 'function' && el.getClientRects().length === 0) {
    return false;
  }
  const style = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;
  if (style && (style.display === 'none' || style.visibility === 'hidden')) return false;
  return true;
}

/** Видимые и реально доступные элементы внутри контейнера, в порядке DOM. */
export function getFocusable(container) {
  if (!container) return [];
  return Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter((el) => {
    if (el.disabled) return false;
    if (el.closest('[inert]')) return false;
    return isRendered(el);
  });
}

/**
 * Делает поддерево недоступным для Tab и скринридеров.
 * В Chromium используется нативный inert; остальным браузерам — aria-hidden
 * и tabindex="-1" на всех интерактивных потомках.
 */
export function setInert(element, value) {
  if (!element) return;

  const next = Boolean(value);
  if (inertSupported) {
    element.inert = next;
    if (next) element.setAttribute('inert', '');
    else element.removeAttribute('inert');
    return;
  }

  if (next) {
    if (inertFallback.has(element)) return;
    const items = Array.from(element.querySelectorAll(FOCUSABLE_SELECTOR));
    inertFallback.set(
      element,
      items.map((item) => [item, item.getAttribute('tabindex')]),
    );
    for (const item of items) item.setAttribute('tabindex', '-1');
    element.setAttribute('aria-hidden', 'true');
    return;
  }

  const saved = inertFallback.get(element);
  if (saved) {
    for (const [item, tabindex] of saved) {
      if (tabindex == null) item.removeAttribute('tabindex');
      else item.setAttribute('tabindex', tabindex);
    }
    inertFallback.delete(element);
  }
  element.removeAttribute('aria-hidden');
}

export function focusElement(element) {
  if (!element || typeof element.focus !== 'function') return false;
  if (!isRendered(element)) return false;
  element.focus({ preventScroll: true });
  return document.activeElement === element;
}

/**
 * Удерживает Tab внутри контейнера и вызывает onEscape по Escape.
 * Возвращает объект с release({ restore }).
 */
export function trapFocus(container, { initialFocus, onEscape, returnFocus } = {}) {
  if (!container) return { release() {} };

  const previous = returnFocus || document.activeElement;

  const handleKeydown = (event) => {
    if (event.key === 'Escape') {
      if (!onEscape) return;
      event.preventDefault();
      onEscape(event);
      return;
    }
    if (event.key !== 'Tab') return;

    const items = getFocusable(container);
    if (items.length === 0) {
      event.preventDefault();
      return;
    }

    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;

    if (!container.contains(active)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus({ preventScroll: true });
      return;
    }
    if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus({ preventScroll: true });
      return;
    }
    if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus({ preventScroll: true });
    }
  };

  document.addEventListener('keydown', handleKeydown, true);

  const target = initialFocus && container.contains(initialFocus)
    ? initialFocus
    : getFocusable(container)[0];
  focusElement(target);

  let released = false;
  return {
    release({ restore = false } = {}) {
      if (released) return;
      released = true;
      document.removeEventListener('keydown', handleKeydown, true);
      if (restore) focusElement(previous);
    },
  };
}
