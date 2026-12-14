import { useState, type FormEvent } from 'react';
import type { AuthActionResult } from './ProfileSheet.tsx';

export interface AuthGateProps {
  readonly isLoadingAuth: boolean;
  readonly cloudConfigured: boolean;
  readonly onSignIn: (
    email: string,
    password: string,
  ) => Promise<AuthActionResult>;
  readonly onRegister: (payload: {
    readonly username: string;
    readonly email: string;
    readonly password: string;
    readonly inviteCode: string;
  }) => Promise<AuthActionResult>;
}

type AuthTab = 'login' | 'register';

const USERNAME_PATTERN = /^[a-zA-Z0-9_-]{3,32}$/;

export function AuthGate({
  isLoadingAuth,
  cloudConfigured,
  onSignIn,
  onRegister,
}: AuthGateProps) {
  const [activeTab, setActiveTab] = useState<AuthTab>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (isLoadingAuth) {
    return (
      <main className="auth-gate-screen" aria-busy="true">
        <section
          className="auth-gate-loading"
          role="status"
          aria-live="polite"
          aria-label="Verificando sesión"
        >
          <span className="auth-gate-spinner" aria-hidden="true" />
          <h1 className="auth-gate-brand">DevOps Tycoon</h1>
          <p className="auth-gate-loading-text">Verificando sesión…</p>
        </section>
      </main>
    );
  }

  const switchTab = (tab: AuthTab) => {
    setActiveTab(tab);
    setErrorMsg(null);
  };

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setErrorMsg('Introduce un correo electrónico válido.');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('La contraseña debe tener al menos 6 caracteres.');
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await onSignIn(trimmedEmail, password);
      if (!result.ok) {
        setErrorMsg(result.error ?? 'No se pudo iniciar sesión.');
        return;
      }
      setPassword('');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const trimmedUsername = username.trim();
    const trimmedEmail = email.trim().toLowerCase();
    const trimmedInvite = inviteCode.trim();

    if (!USERNAME_PATTERN.test(trimmedUsername)) {
      setErrorMsg(
        'El usuario debe tener entre 3 y 32 caracteres (letras, números, _ o -).',
      );
      return;
    }
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setErrorMsg('Introduce un correo electrónico válido.');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('La contraseña debe tener al menos 6 caracteres.');
      return;
    }
    if (trimmedInvite.length === 0) {
      setErrorMsg('La preclave de acceso es obligatoria.');
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await onRegister({
        username: trimmedUsername,
        email: trimmedEmail,
        password,
        inviteCode: trimmedInvite,
      });
      if (!result.ok) {
        setErrorMsg(result.error ?? 'No se pudo completar el registro.');
        return;
      }
      setPassword('');
      setInviteCode('');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="auth-gate-screen">
      <section
        id="auth-gate-panel"
        className="auth-gate-card"
        aria-label="Acceso a DevOps Tycoon"
      >
        <header className="auth-gate-header">
          <span className="hud-badge hud-badge-u">ACCESO ALPHA</span>
          <h1 className="auth-gate-brand">DevOps Tycoon</h1>
          <p className="auth-gate-subtitle">
            Inicia sesión o crea tu cuenta para cargar tu infraestructura y
            guardar tu progreso en la nube.
          </p>
        </header>

        {!cloudConfigured ? (
          <div className="hud-profile-notice" role="status">
            Supabase no está configurado en este entorno. Configura las
            variables de entorno para autenticarte y jugar.
          </div>
        ) : null}

        <div
          className="hud-profile-tabs"
          role="tablist"
          aria-label="Modo de acceso"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'login'}
            className={`hud-btn hud-profile-tab ${
              activeTab === 'login' ? 'hud-btn-active' : ''
            }`}
            onClick={() => switchTab('login')}
          >
            Iniciar Sesión
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'register'}
            className={`hud-btn hud-profile-tab ${
              activeTab === 'register' ? 'hud-btn-active' : ''
            }`}
            onClick={() => switchTab('register')}
          >
            Crear Cuenta
          </button>
        </div>

        {errorMsg ? (
          <div className="hud-profile-error" role="alert">
            {errorMsg}
          </div>
        ) : null}

        {activeTab === 'login' ? (
          <form
            className="hud-profile-form"
            onSubmit={handleLoginSubmit}
            noValidate
          >
            <label className="hud-field">
              <span className="hud-field-label">Correo electrónico</span>
              <input
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect="off"
                className="hud-input"
                placeholder="devops@ejemplo.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={isSubmitting}
                required
              />
            </label>

            <label className="hud-field">
              <span className="hud-field-label">Contraseña</span>
              <input
                type="password"
                autoComplete="current-password"
                className="hud-input"
                placeholder="••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={isSubmitting}
                required
              />
            </label>

            <button
              type="submit"
              className="hud-btn hud-btn-active hud-profile-full-btn"
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Conectando…' : 'Iniciar Sesión'}
            </button>
          </form>
        ) : (
          <form
            className="hud-profile-form"
            onSubmit={handleRegisterSubmit}
            noValidate
          >
            <label className="hud-field">
              <span className="hud-field-label">Usuario</span>
              <input
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                className="hud-input"
                placeholder="sysadmin_01"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                disabled={isSubmitting}
                required
              />
            </label>

            <label className="hud-field">
              <span className="hud-field-label">Correo electrónico</span>
              <input
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect="off"
                className="hud-input"
                placeholder="devops@ejemplo.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={isSubmitting}
                required
              />
            </label>

            <label className="hud-field">
              <span className="hud-field-label">Contraseña</span>
              <input
                type="password"
                autoComplete="new-password"
                className="hud-input"
                placeholder="Mínimo 6 caracteres"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={isSubmitting}
                required
              />
            </label>

            <label className="hud-field">
              <span className="hud-field-label">Preclave de acceso *</span>
              <input
                type="text"
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                className="hud-input"
                placeholder="Código de invitación Alpha"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                disabled={isSubmitting}
                required
              />
            </label>

            <button
              type="submit"
              className="hud-btn hud-btn-active hud-profile-full-btn"
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Creando cuenta…' : 'Crear Cuenta'}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
