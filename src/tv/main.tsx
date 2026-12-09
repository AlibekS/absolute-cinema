// Полифиллы должны выполниться раньше остальных модулей.
import './polyfills';
import { createRoot } from 'react-dom/client';
import { TvApp } from './TvApp';
import './tv.css';

createRoot(document.getElementById('root')!).render(<TvApp />);
