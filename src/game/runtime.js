/**
 * Модульная ссылка на загруженную runtime-модель.
 *
 * Нужна только тонким обёрткам и отладочным инструментам. Бой всегда получает
 * world явно через конструктор, поэтому его можно запускать headless в Node.
 */
let currentWorld = null;

export function setWorld(world) {
  currentWorld = world;
}

export function getWorld() {
  if (!currentWorld) {
    throw new Error('Данные игры не загружены: вызовите loadGameData() и setWorld() до старта боя.');
  }
  return currentWorld;
}

export function hasWorld() {
  return currentWorld !== null;
}
