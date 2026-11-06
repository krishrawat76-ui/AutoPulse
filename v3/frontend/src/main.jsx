import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { initTheme } from './theme.js';
import { mark } from './lib/timing.js';
import './styles.css';
import './v4.css';
import './term.css';
import './glass.css';
import './debug.css';
import { applyDebugFlags } from './lib/debugFlags.js';
import { GLASS_MODE } from './lib/engine.js';
import { startPerfOverlay } from './lib/perfOverlay.js';

mark('boot');
initTheme();                                           // before the first paint: no flash of the other theme
applyDebugFlags();                                     // spec 5B bisect switches (dev / ?debug only)
document.documentElement.classList.add(`glass-${GLASS_MODE}`);   // 5B: solid glass in WebKit (lib/engine.js)
document.documentElement.dataset.car = 'off';           // no garage light until the stage puts a car on screen (B3)
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
startPerfOverlay();                                    // spec 5M: ?perf=1 only
