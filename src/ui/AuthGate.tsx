import { useState, type FormEvent } from 'react';
import { DevOpsPixelLogo } from './DevOpsPixelLogo.tsx';
import type { AuthActionResult } from './ProfileSheet.tsx';

export interface AuthGateProps {
  readonly isLoadingAuth: boolean;
  readonly isPasswordRecovery?: boolean;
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
  readonly onRequestPasswordReset?: (
    email: string,
  ) => Promise<AuthActionResult>;
  readonly onUpdatePassword?: (password: string) => Promise<AuthActionResult>;
}

type AuthView = 'login' | 'register' | 'forgot';

const USERNAME_PATTERN = /^[a-zA-Z0-9_-]{3,32}$/;

export function AuthGate({
  isLoadingAuth,
  isPasswordRecovery = false,
  cloudConfigured,
  onSignIn,
  onRegister,
  onRequestPasswordReset,
  onUpdatePassword,
}: AuthGateProps) {
  const [activeView, setActiveView] = useState<AuthView>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [username, setUsername] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState(false);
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
          <DevOpsPixelLogo size="compact" headingLevel="h1" />
          <p className="auth-gate-loading-text">Verificando sesión…</p>
        </section>
      </main>
    );
  }

  const switchView = (view: AuthView) => {
    setActiveView(view);
    setErrorMsg(null);
    setResetSent(false);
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
    } catch {
      setErrorMsg('Error inesperado de conexión. Inténtalo de nuevo.');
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
    } catch {
      setErrorMsg('Error inesperado al registrar la cuenta. Reintenta en unos segundos.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setErrorMsg('Introduce un correo electrónico válido.');
      return;
    }

    if (!onRequestPasswordReset) {
      setErrorMsg('La recuperación de contraseña no está disponible.');
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await onRequestPasswordReset(trimmedEmail);
      if (!result.ok) {
        setErrorMsg(
          result.error ?? 'No se pudo enviar el enlace de recuperación.',
        );
        return;
      }
      setResetSent(true);
    } catch {
      setErrorMsg('No se pudo contactar con el servidor de recuperación.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdatePasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (newPassword.length < 6) {
      setErrorMsg('La contraseña debe tener al menos 6 caracteres.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('Las contraseñas no coinciden.');
      return;
    }

    if (!onUpdatePassword) {
      setErrorMsg('La actualización de contraseña no está disponible.');
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await onUpdatePassword(newPassword);
      if (!result.ok) {
        setErrorMsg(
          result.error ?? 'No se pudo actualizar la contraseña.',
        );
        return;
      }
      setNewPassword('');
      setConfirmPassword('');
    } catch {
      setErrorMsg('Error inesperado al actualizar la contraseña.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isPasswordRecovery) {
    return (
      <main className="auth-gate-screen">
        <section
          id="auth-gate-panel"
          className="auth-gate-card"
          aria-label="Restablecer contraseña de DevOps Tycoon"
        >
          <header className="auth-gate-header">
            <span className="hud-badge hud-badge-u">RECUPERACIÓN</span>
            <h1 className="auth-gate-brand">Nueva contraseña</h1>
            <p className="auth-gate-subtitle">
              Introduce y confirma tu nueva contraseña (mínimo 6 caracteres)
              para acceder a tu partida.
            </p>
          </header>

          {errorMsg ? (
            <div className="hud-profile-error" role="alert">
              {errorMsg}
            </div>
          ) : null}

          <form
            className="hud-profile-form"
            onSubmit={handleUpdatePasswordSubmit}
            noValidate
          >
            <label className="hud-field">
              <span className="hud-field-label">Nueva contraseña</span>
              <input
                type="password"
                autoComplete="new-password"
                className="hud-input"
                placeholder="Mínimo 6 caracteres"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                disabled={isSubmitting}
                minLength={6}
                required
              />
            </label>

            <label className="hud-field">
              <span className="hud-field-label">Confirmar contraseña</span>
              <input
                type="password"
                autoComplete="new-password"
                className="hud-input"
                placeholder="Repite la nueva contraseña"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                disabled={isSubmitting}
                minLength={6}
                required
              />
            </label>

            <button
              type="submit"
              className="hud-btn hud-btn-active hud-profile-full-btn"
              disabled={isSubmitting}
            >
              {isSubmitting
                ? 'Actualizando contraseña…'
                : 'Guardar nueva contraseña'}
            </button>
          </form>
        </section>
      </main>
    );
  }

  return (
    <main className="auth-gate-screen">
      <section
        id="auth-gate-panel"
        className="auth-gate-card"
        aria-label="Acceso a DevOps Tycoon"
      >
        <header className="auth-gate-header">
          <DevOpsPixelLogo size="hero" headingLevel="h1" />
          <span className="hud-badge hud-badge-u">ACCESO ALPHA</span>
          <p className="auth-gate-subtitle">
            {activeView === 'forgot'
              ? 'Introduce tu correo electrónico y te enviaremos un enlace para restablecer tu contraseña.'
              : 'Inicia sesión o crea tu cuenta para cargar tu infraestructura y guardar tu progreso en la nube.'}
          </p>
        </header>

        {!cloudConfigured ? (
          <div className="hud-profile-notice" role="status">
            Supabase no está configurado en este entorno. Configura las
            variables de entorno para autenticarte y jugar.
          </div>
        ) : null}

        {activeView !== 'forgot' ? (
          <div
            className="hud-profile-tabs"
            role="tablist"
            aria-label="Modo de acceso"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeView === 'login'}
              className={`hud-btn hud-profile-tab ${
                activeView === 'login' ? 'hud-btn-active' : ''
              }`}
              onClick={() => switchView('login')}
            >
              Iniciar Sesión
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeView === 'register'}
              className={`hud-btn hud-profile-tab ${
                activeView === 'register' ? 'hud-btn-active' : ''
              }`}
              onClick={() => switchView('register')}
            >
              Crear Cuenta
            </button>
          </div>
        ) : null}

        {errorMsg ? (
          <div className="hud-profile-error" role="alert">
            {errorMsg}
          </div>
        ) : null}

        {activeView === 'login' ? (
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

            <button
              type="button"
              className="hud-btn hud-btn-ghost auth-gate-link-btn"
              onClick={() => switchView('forgot')}
              disabled={isSubmitting}
            >
              ¿Has olvidado tu contraseña?
            </button>
          </form>
        ) : activeView === 'forgot' ? (
          resetSent ? (
            <div className="hud-profile-form">
              <div className="hud-profile-success" role="status">
                Si el correo está registrado, recibirás un enlace para
                restablecer tu contraseña.
              </div>
              <button
                type="button"
                className="hud-btn hud-btn-active hud-profile-full-btn"
                onClick={() => switchView('login')}
              >
                Volver a Iniciar Sesión
              </button>
            </div>
          ) : (
            <form
              className="hud-profile-form"
              onSubmit={handleForgotSubmit}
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

              <button
                type="submit"
                className="hud-btn hud-btn-active hud-profile-full-btn"
                disabled={isSubmitting}
              >
                {isSubmitting
                  ? 'Enviando enlace…'
                  : 'Enviar enlace de recuperación'}
              </button>

              <button
                type="button"
                className="hud-btn hud-btn-ghost hud-profile-full-btn"
                onClick={() => switchView('login')}
                disabled={isSubmitting}
              >
                Volver a Iniciar Sesión
              </button>
            </form>
          )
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

