/**
 * Ввод указателя: переводит координаты в тайлы арены.
 * Размеры берутся у view (renderer) из runtime-данных, без захардкоженной арены.
 */
export function bindPointer(canvas, handler, view = null, options = {}) {
  function toGame(event) {
    if (view && typeof view.screenToWorld === 'function') {
      return view.screenToWorld(event.clientX, event.clientY);
    }

    const rect = canvas.getBoundingClientRect();
    const arena = view?.arena;
    if (!arena) return { x: 0, y: 0 };
    return {
      x: ((event.clientX - rect.left) / rect.width) * arena.width,
      y: ((event.clientY - rect.top) / rect.height) * arena.height,
    };
  }

  function insideArena(point) {
    const arena = view?.arena;
    if (!arena) return true;
    return (
      Number.isFinite(point.x) &&
      Number.isFinite(point.y) &&
      point.x >= 0 &&
      point.y >= 0 &&
      point.x <= arena.width &&
      point.y <= arena.height
    );
  }

  canvas.addEventListener(
    'pointerdown',
    (event) => {
      event.preventDefault();

      const point = toGame(event);
      if (!insideArena(point)) return;

      handler(point, event);
    },
    { passive: false },
  );

  canvas.addEventListener(
    'pointermove',
    (event) => {
      if (!options.onMove) return;
      const point = toGame(event);
      if (!insideArena(point)) {
        options.onLeave?.();
        return;
      }
      options.onMove(point, event);
    },
    { passive: true },
  );

  canvas.addEventListener(
    'pointerleave',
    () => {
      options.onLeave?.();
    },
    { passive: true },
  );

  canvas.addEventListener(
    'pointercancel',
    () => {
      options.onLeave?.();
    },
    { passive: true },
  );
}
