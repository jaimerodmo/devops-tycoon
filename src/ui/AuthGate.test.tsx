import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../App.tsx';
import { AuthGate } from './AuthGate.tsx';
import { ProfileSheet, type AuthUserSummary } from './ProfileSheet.tsx';

const MOCK_USER: AuthUserSummary = {
  id: 'usr-mock-001',
  email: 'devops@tycoon.test',
  username: 'devops_mock',
};

describe('AuthGate & Mandatory Session Gate', () => {
  it('renders a clean loading screen while auth session is being verified', () => {
    const html = renderToStaticMarkup(
      <AuthGate
        isLoadingAuth={true}
        cloudConfigured={true}
        onSignIn={vi.fn()}
        onRegister={vi.fn()}
      />,
    );

    expect(html).toContain('Verificando sesión…');
    expect(html).not.toContain('Iniciar Sesión');
    expect(html).not.toContain('Crear Cuenta');
  });

  it('renders login and invite-code registration tabs without any guest bypass', () => {
    const html = renderToStaticMarkup(
      <AuthGate
        isLoadingAuth={false}
        cloudConfigured={true}
        onSignIn={vi.fn()}
        onRegister={vi.fn()}
      />,
    );

    expect(html).toContain('auth-gate-panel');
    expect(html).toContain('Iniciar Sesión');
    expect(html).toContain('Crear Cuenta');
    expect(html).toContain('Correo electrónico');
    expect(html).toContain('Contraseña');
    expect(html).not.toContain('Invitado');
    expect(html).not.toContain('solo local');
  });

  it('blocks game rendering in App when unauthenticated or loading, and unlocks with mocked session', () => {
    const loadingHtml = renderToStaticMarkup(
      <App initialLoadingAuth={true} initialAuthUser={null} />,
    );
    expect(loadingHtml).toContain('Verificando sesión…');
    expect(loadingHtml).not.toContain('hud-root');

    const unauthHtml = renderToStaticMarkup(
      <App initialLoadingAuth={false} initialAuthUser={null} />,
    );
    expect(unauthHtml).toContain('auth-gate-panel');
    expect(unauthHtml).not.toContain('hud-root');
    expect(unauthHtml).not.toContain('Invitado');

    const authedHtml = renderToStaticMarkup(
      <App initialLoadingAuth={false} initialAuthUser={MOCK_USER} />,
    );
    expect(authedHtml).not.toContain('auth-gate-panel');
    expect(authedHtml).toContain('hud-root');
    expect(authedHtml).toContain('devops_mock');
  });

  it('renders ProfileSheet only for authenticated users with sign-out and no guest mode', () => {
    const closedOrUnauth = renderToStaticMarkup(
      <ProfileSheet
        isOpen={true}
        authUser={null}
        syncStatus="local"
        lastCloudSaveAt={null}
        currentTick={0}
        onClose={vi.fn()}
        onSignOut={vi.fn()}
        onManualSave={vi.fn()}
        onReset={vi.fn()}
      />,
    );
    expect(closedOrUnauth).toBe('');

    const authedSheet = renderToStaticMarkup(
      <ProfileSheet
        isOpen={true}
        authUser={MOCK_USER}
        syncStatus="synced"
        lastCloudSaveAt="2026-12-14T08:00:00.000Z"
        currentTick={42}
        onClose={vi.fn()}
        onSignOut={vi.fn()}
        onManualSave={vi.fn()}
        onReset={vi.fn()}
      />,
    );
    expect(authedSheet).toContain('devops_mock');
    expect(authedSheet).toContain('Cerrar sesión');
    expect(authedSheet).not.toContain('Invitado');
  });
});
