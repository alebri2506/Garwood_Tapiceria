import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { router } from './app/router';
import { AuthProvider } from './app/auth/AuthProvider';
import './shared/styles/tokens.css';
import './shared/styles/base.css';
import './shared/styles/ui.css';
import { iniciarTema } from './shared/tema/tema';

iniciarTema();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>
  </StrictMode>,
);
