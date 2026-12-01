import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './designer.css';
import { SoundscapeDesignerApp } from './SoundscapeDesignerApp';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SoundscapeDesignerApp />
  </StrictMode>
);
