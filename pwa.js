(() => {
  'use strict';

  // iOS Safari may ignore the viewport's zoom limit. Keep one-finger
  // scrolling available inside the shop, menus and score list.
  const cancel = event => { if (event.cancelable) event.preventDefault(); };
  const options = { passive: false };
  for (const event of ['gesturestart', 'gesturechange', 'dblclick']) {
    document.addEventListener(event, cancel, options);
  }
  document.addEventListener('touchstart', event => {
    if (event.touches.length > 1) cancel(event);
  }, options);
  document.addEventListener('touchmove', event => {
    if (event.touches.length > 1 || !event.target.closest('#goods, dialog, .modal-card, .dialog')) cancel(event);
  }, options);

  if (window.isSecureContext && 'serviceWorker' in navigator && location.protocol !== 'file:') {
    const script = new URL(document.currentScript.src);
    const worker = new URL('./sw.js' + script.search, script);
    navigator.serviceWorker.register(worker, { updateViaCache: 'none' })
      .catch(error => console.warn('离线缓存不可用', error));
  }
})();
