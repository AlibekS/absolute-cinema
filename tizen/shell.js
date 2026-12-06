/*
 * Оболочка Absolute Cinema для Tizen. Только ES5 — здесь нет сборки.
 *
 * 1. Открывает ТВ-интерфейс (APP_URL) во весь экран.
 * 2. Регистрирует медиа- и цветные кнопки пульта, чтобы они доходили до интерфейса.
 * 3. Закрывает приложение, когда интерфейс присылает команду выхода.
 */
(function () {
  'use strict';

  // Подставляется скриптом `npm run tv:package` (переменная TV_APP_URL).
  var APP_URL = '__TV_APP_URL__';
  var LOAD_TIMEOUT_MS = 30000;
  var KEY_BACK = 10009;
  var KEY_ENTER = 13;
  var MEDIA_KEYS = [
    'MediaPlayPause', 'MediaPlay', 'MediaPause', 'MediaStop',
    'MediaFastForward', 'MediaRewind', 'MediaTrackPrevious', 'MediaTrackNext',
    'ColorF0Red', 'ColorF1Green', 'ColorF2Yellow', 'ColorF3Blue'
  ];

  var frame = document.getElementById('app');
  var splash = document.getElementById('splash');
  var errorBox = document.getElementById('error');
  var appOrigin = APP_URL.replace(/^(https?:\/\/[^\/]+).*$/, '$1');
  var isReady = false;
  var timeoutId = null;

  function registerKeys() {
    if (!window.tizen || !window.tizen.tvinputdevice) return;
    for (var i = 0; i < MEDIA_KEYS.length; i += 1) {
      try {
        window.tizen.tvinputdevice.registerKey(MEDIA_KEYS[i]);
      } catch (e) {
        // кнопки может не быть на этой модели пульта
      }
    }
  }

  function exitApp() {
    try {
      window.tizen.application.getCurrentApplication().exit();
    } catch (e) {
      window.close();
    }
  }

  function focusFrame() {
    try {
      frame.focus();
      if (frame.contentWindow) frame.contentWindow.focus();
    } catch (e) {
      // ignore
    }
  }

  function showError() {
    if (isReady) return;
    splash.className = 'overlay hidden';
    errorBox.className = 'overlay';
    window.focus();
  }

  function load() {
    isReady = false;
    errorBox.className = 'overlay hidden';
    splash.className = 'overlay';
    if (timeoutId) clearTimeout(timeoutId);
    timeoutId = setTimeout(showError, LOAD_TIMEOUT_MS);
    frame.src = APP_URL;
  }

  window.addEventListener('message', function (event) {
    if (event.source !== frame.contentWindow || event.origin !== appOrigin) return;
    var data = event.data || {};
    if (data.type === 'ac-tv:ready') {
      isReady = true;
      if (timeoutId) clearTimeout(timeoutId);
      splash.className = 'overlay hidden';
      errorBox.className = 'overlay hidden';
      focusFrame();
    } else if (data.type === 'ac-tv:exit') {
      exitApp();
    }
  });

  // Нажатия сюда попадают, только пока интерфейс не загрузился (заставка / ошибка)
  document.addEventListener('keydown', function (event) {
    if (event.keyCode === KEY_BACK) {
      exitApp();
    } else if (event.keyCode === KEY_ENTER && errorBox.className.indexOf('hidden') < 0) {
      load();
    } else if (isReady) {
      focusFrame();
    }
  });

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && isReady) focusFrame();
  });

  registerKeys();
  load();
})();
