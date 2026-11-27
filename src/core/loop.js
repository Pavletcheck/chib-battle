/**
 * Простой игровой цикл с фиксированным шагом.
 * Физика/бой считаются шагами по 1/60, рендер — каждый кадр.
 */
export function createLoop(update, render) {
  const STEP = 1 / 60;
  let raf = 0;
  let last = 0;
  let acc = 0;

  function frame(now) {
    if (!last) last = now;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    acc += dt;

    let guard = 0;
    while (acc >= STEP && guard < 5) {
      update(STEP);
      acc -= STEP;
      guard += 1;
    }

    render();
    raf = requestAnimationFrame(frame);
  }

  return {
    start() {
      if (raf) return;
      last = 0;
      acc = 0;
      raf = requestAnimationFrame(frame);
    },
    stop() {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    },
  };
}
