import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { initTheme } from './theme.js';
import './styles.css';
import './v4.css';

initTheme();                                           // before the first paint: no flash of the other theme
document.documentElement.dataset.car = 'off';           // no garage light until the stage puts a car on screen (B3)
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
