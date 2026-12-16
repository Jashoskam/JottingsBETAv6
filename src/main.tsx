import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ThemeProvider } from './context/ThemeContext';
import './index.css';
import 'katex/dist/katex.min.css';
import { preloadCoreFonts } from './lib/fonts';

try {
  preloadCoreFonts();
} catch (err) {
  console.warn('Font preload notice:', err);
}

const rootElement = document.getElementById('root');
if (rootElement) {
  createRoot(rootElement).render(
    <StrictMode>
      <ThemeProvider>
        <ErrorBoundary fallbackTitle="Workspace Initialization Error">
          <App />
        </ErrorBoundary>
      </ThemeProvider>
    </StrictMode>,
  );
}
