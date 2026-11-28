/**
 * Локальное сохранение CHIB Battle.
 *
 * v2 — единственный актуальный формат. Старый ключ v1 читается только для
 * миграции: статистика и кубки переносятся, после успешной записи v2 старый
 * ключ удаляется. Битый JSON никогда не роняет игру — возвращается дефолт.
 */
import {
  LEGACY_SAVE_KEY,
  SAVE_KEY,
  createDefaultSave,
  normalizeSave,
  serializeSave,
} from '../meta/profile.js';

export { LEGACY_SAVE_KEY, SAVE_KEY };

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
 * Читает v2. Если v2 нет — мигрирует v1. Если v2 повреждён — пробует v1,
 * затем отдаёт безопасный дефолт.
 */
export function loadLocal(storage = null, now = Date.now()) {
  const store = storage || getStorage();
  if (!store) return createDefaultSave(now);

  const rawV2 = readText(store, SAVE_KEY);
  if (rawV2 != null) {
    try {
      return normalizeSave(JSON.parse(rawV2), now);
    } catch {
      // Повреждённый v2: ниже попробуем v1, иначе вернём дефолт.
    }
  }

  const rawV1 = readText(store, LEGACY_SAVE_KEY);
  if (rawV1 != null) {
    let migrated;
    try {
      migrated = normalizeSave(JSON.parse(rawV1), now);
    } catch {
      migrated = createDefaultSave(now);
    }

    const text = serializeSave(migrated, now);
    if (writeText(store, SAVE_KEY, text)) removeKey(store, LEGACY_SAVE_KEY);
    return migrated;
  }

  return createDefaultSave(now);
}

/** Пишет v2 и обновляет lastSeen в переданном объекте. */
export function saveLocal(save, storage = null, now = Date.now()) {
  const data = save && typeof save === 'object' ? save : createDefaultSave(now);
  data.lastSeen = now;

  const store = storage || getStorage();
  if (!store) return data;

  // normalize внутри serializeSave не даст записать мусор из отладочного кода.
  writeText(store, SAVE_KEY, serializeSave(data, now));
  return data;
}
