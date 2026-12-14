import { useState, type FormEvent } from 'react';

export interface AuthUserSummary {
  readonly id: string;
  readonly email: string;
  readonly username: string;
}

export type CloudSyncStatus = 'local' | 'syncing' | 'synced' | 'error';

export interface AuthActionResult {
  readonly ok: boolean;
  readonly error?: string;
}

export interface ProfileSheetProps {
  readonly isOpen: boolean;
  readonly cloudConfigured: boolean;
  readonly authUser: AuthUserSummary | null;
  readonly syncStatus: CloudSyncStatus;
  readonly lastCloudSaveAt: string | null;
  readonly currentTick: number;
  readonly onClose: () => void;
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
  readonly onSignOut: () => Promise<void>;
  readonly onManualSave: () => Promise<void>;
  readonly onReset: () => void;
}

type AuthTab = 'login' | 'register';

const USERNAME_PATTERN = /^[a-zA-Z0-9_-]{3,32}$/;

function formatSaveTime(iso: string | null): string {
  if (!iso) return 'Sin guardado aún';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return 'Sin guardado aún';
  return new Date(ts).toLocaleTimeString('es-ES', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function ProfileSheet({
  isOpen,
  cloudConfigured,
  authUser,
  syncStatus,
  lastCloudSaveAt,
  currentTick,
  onClose,
  onSignIn,
  onRegister,
  onSignOut,
  onManualSave,
  onReset,
}: ProfileSheetProps) {
  const [activeTab, setActiveTab] = useState<AuthTab>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  if (!isOpen) {
    return null;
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

  const handleResetTap = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    setConfirmReset(false);
    onReset();
    onClose();
  };

  const handleClose = () => {
    setConfirmReset(false);
    setErrorMsg(null);
    onClose();
  };

  return (
    <div
      className="hud-sheet-backdrop"
      role="presentation"
      onClick={handleClose}
    >
      <section
        id="profile-auth-sheet"
        className="hud-profile-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Perfil y guardado en la nube"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="hud-sheet-handle" aria-hidden="true" />

        <div className="hud-drawer-header">
          <h2 className="hud-drawer-title">
            {authUser ? 'Perfil y Nube' : 'Cuenta y Guardado'}
          </h2>
          <button
            type="button"
            className="hud-btn"
            aria-label="Cerrar panel de perfil"
            onClick={handleClose}
          >
            Cerrar
          </button>
        </div>

        {authUser ? (
          <div className="hud-profile-body">
            <div className="hud-card hud-profile-summary">
              <div className="hud-card-meta">
                <div className="hud-badge-row">
                  <span className="hud-card-title">{authUser.username}</span>
                  <span
                    className={`hud-badge ${
                      syncStatus === 'synced'
                        ? 'hud-badge-ok'
                        : syncStatus === 'error'
                          ? 'hud-badge-err'
                          : 'hud-badge-u'
                    }`}
                  >
                    {syncStatus === 'syncing'
                      ? 'Sincronizando…'
                      : syncStatus === 'synced'
                        ? 'Nube al día'
                        : syncStatus === 'error'
                          ? 'Error de nube'
                          : 'Solo local'}
                  </span>
                </div>
                <span className="hud-card-sub">{authUser.email}</span>
                <span className="hud-card-sub">
                  Último autoguardado en la nube:{' '}
                  <strong>{formatSaveTime(lastCloudSaveAt)}</strong> · Tick{' '}
                  {currentTick}
                </span>
              </div>
            </div>

            <div className="hud-profile-actions">
              <button
                type="button"
                className="hud-btn hud-btn-active hud-profile-full-btn"
                disabled={syncStatus === 'syncing'}
                onClick={() => void onManualSave()}
              >
                {syncStatus === 'syncing' ? 'Guardando…' : 'Guardar ahora'}
              </button>

              <button
                type="button"
                className={`hud-btn hud-profile-full-btn ${
                  confirmReset ? 'hud-btn-danger' : ''
                }`}
                onClick={handleResetTap}
              >
                {confirmReset
                  ? '¿Confirmar reinicio? (Toca otra vez)'
                  : 'Reiniciar partida'}
              </button>

              {confirmReset ? (
                <button
                  type="button"
                  className="hud-btn hud-profile-full-btn"
                  onClick={() => setConfirmReset(false)}
                >
                  Cancelar reinicio
                </button>
              ) : null}

              <button
                type="button"
                className="hud-btn hud-btn-ghost hud-profile-full-btn"
                onClick={() => {
                  setConfirmReset(false);
                  void onSignOut();
                }}
              >
                Cerrar sesión
              </button>
            </div>
          </div>
        ) : (
          <div className="hud-profile-body">
            {!cloudConfigured ? (
              <div className="hud-profile-notice" role="status">
                Sincronización en la nube no configurada en este entorno. Tu
                progreso se guarda automáticamente en este dispositivo.
              </div>
            ) : null}

            <div className="hud-profile-tabs" role="tablist" aria-label="Modo de acceso">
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
              <form className="hud-profile-form" onSubmit={handleLoginSubmit} noValidate>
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
              <form className="hud-profile-form" onSubmit={handleRegisterSubmit} noValidate>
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

            <div className="hud-profile-guest-row">
              <button
                type="button"
                className="hud-btn hud-btn-ghost hud-profile-full-btn"
                onClick={handleClose}
              >
                Seguir como Invitado (solo local)
              </button>

              <button
                type="button"
                className={`hud-btn hud-profile-full-btn ${
                  confirmReset ? 'hud-btn-danger' : ''
                }`}
                onClick={handleResetTap}
              >
                {confirmReset
                  ? '¿Confirmar reinicio local? (Toca otra vez)'
                  : 'Reiniciar partida local'}
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
