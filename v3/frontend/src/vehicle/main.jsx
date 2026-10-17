import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import VehicleApp from './VehicleApp.jsx';
import '../styles.css';
import '../v4.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <VehicleApp />
  </StrictMode>,
);
