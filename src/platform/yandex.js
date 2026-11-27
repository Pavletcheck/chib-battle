/**
 * Обёртка над Yandex Games SDK.
 * Если SDK недоступен (локальная разработка, адблок), игра работает в mock-режиме.
 */
let ysdk = null;
let player = null;
let initPromise = null;

function loadSdkScript() {
  return new Promise((resolve, reject) => {
    if (window.YaGames) {
      resolve();
      return;
    }

    // Локально и в file:// SDK не нужен: игра работает в mock-режиме.
    if (window.parent === window) {
      resolve();
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://yandex.ru/games/sdk/v2';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Yandex SDK script failed to load'));
    document.head.appendChild(script);
  });
}

export function initYandex() {
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      await loadSdkScript();
      if (!window.YaGames) return null;

      ysdk = await Promise.race([
        window.YaGames.init(),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('YaGames init timeout')), 4000),
        ),
      ]);

      try {
        player = await ysdk.getPlayer({ scopes: false });
      } catch (error) {
        console.warn('Yandex player unavailable:', error);
      }

      try {
        ysdk.features?.LoadingAPI?.ready?.();
      } catch {
        // не критично
      }

      try {
        ysdk.features?.GameplayAPI?.start?.();
      } catch {
        // не критично
      }

      return ysdk;
    } catch (error) {
      console.warn('Yandex SDK unavailable, mock mode:', error.message);
      return null;
    }
  })();

  return initPromise;
}

export function isYandex() {
  return Boolean(ysdk);
}

export async function cloudLoad() {
  if (!player) return null;
  try {
    return await player.getData();
  } catch {
    return null;
  }
}

export async function cloudSave(data) {
  if (!player) return;
  try {
    await player.setData(data);
  } catch {
    // сеть/права — не критично для прототипа
  }
}

export function showRewarded(onReward) {
  let done = false;
  const grant = () => {
    if (done) return;
    done = true;
    onReward();
  };

  if (ysdk?.adv?.showRewardedVideo) {
    ysdk.adv.showRewardedVideo({
      callbacks: {
        onRewarded: grant,
        onError: (error) => {
          console.warn('Rewarded ad error:', error);
          grant();
        },
        onClose: () => {
          if (!done) console.log('Rewarded closed without reward');
        },
      },
    });
    return;
  }

  grant();
}

export function showFullscreen(onClose) {
  if (ysdk?.adv?.showFullscreenAdv) {
    ysdk.adv.showFullscreenAdv({
      callbacks: {
        onClose: () => onClose?.(),
        onError: (error) => {
          console.warn('Fullscreen ad error:', error);
          onClose?.();
        },
      },
    });
    return;
  }

  onClose?.();
}
