const KEY = 'chib-battle.save.v1';

export function defaultSave() {
  return {
    version: 1,
    wins: 0,
    losses: 0,
    draws: 0,
    trophies: 0,
    lastSeen: 0,
  };
}

export function loadLocal() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultSave();
    const data = JSON.parse(raw);
    return { ...defaultSave(), ...data };
  } catch {
    return defaultSave();
  }
}

export function saveLocal(data) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...data, lastSeen: Date.now() }));
  } catch {
    // localStorage может быть недоступен в приватном режиме — не роняем игру.
  }
}
