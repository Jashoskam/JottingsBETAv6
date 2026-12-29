import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { lazy, Suspense } from 'react';
import { toolFor } from './lib/publicTools';
const LocalBoard = lazy(() => import('./components/LocalBoard'));
const LocalLabs = lazy(() => import('./components/LocalLabs'));
const App = lazy(() => import('./App.tsx'));
const PublicTool = lazy(() => import('./components/PublicTool'));
const tool = toolFor(window.location.pathname);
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
          <Suspense fallback={<p role="status">Opening Jottings…</p>}>
            {window.location.pathname.replace(/\/$/, "") === "/labs" ? (window.location.search === "?board" ? <LocalBoard/> : <LocalLabs/>) : tool ? <PublicTool tool={tool}/> : <App />}
          </Suspense>
        </ErrorBoundary>
      </ThemeProvider>
    </StrictMode>,
  );
}
