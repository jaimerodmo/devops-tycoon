import { useState } from 'react';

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
  readonly authUser: AuthUserSummary | null;
  readonly syncStatus: CloudSyncStatus;
  readonly lastCloudSaveAt: string | null;
  readonly currentTick: number;
  readonly onClose: () => void;
  readonly onSignOut: () => Promise<void>;
  readonly onManualSave: () => Promise<void>;
  readonly onReset: () => void;
}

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
  authUser,
  syncStatus,
  lastCloudSaveAt,
  currentTick,
  onClose,
  onSignOut,
  onManualSave,
  onReset,
}: ProfileSheetProps) {
  const [confirmReset, setConfirmReset] = useState(false);

  if (!isOpen || !authUser) {
    return null;
  }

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
          <h2 className="hud-drawer-title">Perfil y Nube</h2>
          <button
            type="button"
            className="hud-btn"
            aria-label="Cerrar panel de perfil"
            onClick={handleClose}
          >
            Cerrar
          </button>
        </div>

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
      </section>
    </div>
  );
}
