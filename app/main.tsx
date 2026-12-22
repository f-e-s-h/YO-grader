import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { I18nProvider } from './i18n/I18nProvider';
import { LookProvider } from './hooks/useLook';
import { MotionProvider } from './hooks/useMotion';
import './index.css';
import 'katex/dist/katex.min.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider>
      <LookProvider>
        <MotionProvider>
          <App />
        </MotionProvider>
      </LookProvider>
    </I18nProvider>
  </StrictMode>
);
