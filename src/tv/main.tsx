import { createRoot } from 'react-dom/client';
import { init } from '@noriginmedia/norigin-spatial-navigation';
import { TvApp } from './TvApp';
import './tv.css';

// Навигация стрелками пульта между элементами интерфейса.
// throttle ограничивает скорость при зажатой стрелке — на слабых ТВ так плавнее.
init({
  debug: false,
  visualDebug: false,
  throttle: 90,
  throttleKeypresses: true,
});

// Плеер и браузер на ТВ не должны прокручивать страницу стрелками сами по себе
window.addEventListener(
  'keydown',
  (event) => {
    if (event.keyCode >= 37 && event.keyCode <= 40) {
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag !== 'INPUT' && tag !== 'TEXTAREA') event.preventDefault();
    }
  },
  { passive: false }
);

createRoot(document.getElementById('root')!).render(<TvApp />);
