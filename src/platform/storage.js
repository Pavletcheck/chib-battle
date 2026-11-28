/**
 * Локальное сохранение CHIB Battle.
 *
 * v3 — единственный актуальный формат. Старые ключи v2 и v1 читаются только
 * для миграции: профиль (монеты, кубки, карты, колода, статистика) переносится
 * без потери, блок meta создаётся дефолтным. После успешной записи v3 старые
 * ключи удаляются. Битый JSON никогда не роняет игру — возвращается дефолт.
 */
import {
  LEGACY_SAVE_KEY,
  LEGACY_V1_SAVE_KEY,
  SAVE_KEY,
  createDefaultSave,
  normalizeSave,
  serializeSave,
} from '../meta/profile.js';

export { LEGACY_SAVE_KEY, LEGACY_V1_SAVE_KEY, SAVE_KEY };

/** Порядок важен: сначала актуальный формат, затем v2, затем v1. */
const READ_KEYS = [SAVE_KEY, LEGACY_SAVE_KEY, LEGACY_V1_SAVE_KEY];

function getStorage() {
  try {
    return globalThis.localStorage || null;
  } catch {
    // Приватный режим или запрет доступа к localStorage.
    return null;
  }
}

function readText(storage, key) {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function writeText(storage, key, value) {
  try {
    storage?.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function removeKey(storage, key) {
  try {
    storage?.removeItem(key);
  } catch {
    // не критично
  }
}

/** Совместимость с прежним API: главный экран ожидал defaultSave(). */
export function defaultSave(now = Date.now()) {
  return createDefaultSave(now);
}

/**
 * Читает v3. Если v3 нет или он повреждён — пробует v2, затем v1.
 * Успешная миграция сразу пишется в v3, старые ключи удаляются.
 */
export function loadLocal(storage = null, now = Date.now()) {
  const store = storage || getStorage();
  if (!store) return createDefaultSave(now);

  for (const key of READ_KEYS) {
    const raw = readText(store, key);
    if (raw == null) continue;

    let loaded;
    try {
      loaded = normalizeSave(JSON.parse(raw), now);
    } catch {
      // Повреждённый формат: пробуем следующий по старшинству ключ.
      continue;
    }

    if (key !== SAVE_KEY) {
      const text = serializeSave(loaded, now);
      if (writeText(store, SAVE_KEY, text)) {
        for (const legacyKey of READ_KEYS) {
          if (legacyKey !== SAVE_KEY) removeKey(store, legacyKey);
        }
      }
    }
    return loaded;
  }

  return createDefaultSave(now);
}

/** Пишет v3 и обновляет lastSeen в переданном объекте. */
export function saveLocal(save, storage = null, now = Date.now()) {
  const data = save && typeof save === 'object' ? save : createDefaultSave(now);
  data.lastSeen = now;

  const store = storage || getStorage();
  if (!store) return data;

  // normalize внутри serializeSave не даст записать мусор из отладочного кода.
  writeText(store, SAVE_KEY, serializeSave(data, now));
  return data;
}
