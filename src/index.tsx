import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, HashRouter } from 'react-router-dom';
import { ErrorBoundary } from 'react-error-boundary';
import { ErrorFallback } from '@/components/ErrorFallback';
import { AuthProvider } from '@/lib/auth-provider';
import App from './app';
import './index.css';
import 'katex/dist/katex.min.css';

const isDesktopShell = !/^http/i.test(window.location.protocol);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      {isDesktopShell ? (
        <HashRouter>
          <ErrorBoundary FallbackComponent={ErrorFallback}>
            <App />
          </ErrorBoundary>
        </HashRouter>
      ) : (
        <BrowserRouter basename={import.meta.env.MIAODA_CLIENT_BASE_PATH || '/'}>
          <ErrorBoundary FallbackComponent={ErrorFallback}>
            <App />
          </ErrorBoundary>
        </BrowserRouter>
      )}
    </AuthProvider>
  </StrictMode>,
);
