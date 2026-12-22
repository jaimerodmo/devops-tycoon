import { useState } from 'react';
import type { AudioSettings } from '../audio/index.ts';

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
  readonly audioSettings?: AudioSettings;
  readonly onUpdateAudioSettings?: (patch: Partial<AudioSettings>) => void;
  readonly onTestAudio?: () => void;
  readonly onExportSave?: () => void;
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
  audioSettings,
  onUpdateAudioSettings,
  onTestAudio,
  onExportSave,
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

  const masterPct = Math.round((audioSettings?.masterVolume ?? 0.65) * 100);
  const sfxPct = Math.round((audioSettings?.sfxVolume ?? 0.8) * 100);
  const ambiencePct = Math.round((audioSettings?.ambienceVolume ?? 0.45) * 100);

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
        aria-label="Perfil, audio y guardado en la nube"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="hud-sheet-handle" aria-hidden="true" />

        <div className="hud-drawer-header">
          <h2 className="hud-drawer-title">Perfil y Ajustes</h2>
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

          {audioSettings && onUpdateAudioSettings ? (
            <div
              className="hud-card hud-audio-card"
              role="region"
              aria-label="Audio Procedural del CPD"
            >
              <div className="hud-audio-header">
                <span className="hud-card-title">🔊 Audio Procedural</span>
                <span
                  className={`hud-badge ${
                    audioSettings.muted ? 'hud-badge-err' : 'hud-badge-ok'
                  }`}
                >
                  {audioSettings.muted ? 'SILENCIADO' : 'ACTIVO'}
                </span>
              </div>

              <div className="hud-audio-controls-row">
                <button
                  type="button"
                  className={`hud-btn ${
                    audioSettings.muted ? 'hud-btn-danger' : 'hud-btn-active'
                  }`}
                  aria-pressed={audioSettings.muted}
                  onClick={() =>
                    onUpdateAudioSettings({ muted: !audioSettings.muted })
                  }
                >
                  {audioSettings.muted ? '🔇 Silenciado' : '🔊 Sonido ON'}
                </button>
                {onTestAudio ? (
                  <button
                    type="button"
                    className="hud-btn"
                    disabled={audioSettings.muted}
                    onClick={onTestAudio}
                  >
                    ♪ Probar
                  </button>
                ) : null}
              </div>

              <div className="hud-audio-sliders">
                <label className="hud-audio-slider-row">
                  <span className="hud-audio-slider-label">
                    <span>General</span>
                    <span className="hud-audio-slider-val">{masterPct}%</span>
                  </span>
                  <input
                    type="range"
                    className="hud-audio-slider"
                    aria-label="Volumen general"
                    min={0}
                    max={100}
                    step={5}
                    value={masterPct}
                    disabled={audioSettings.muted}
                    onChange={(e) =>
                      onUpdateAudioSettings({
                        masterVolume: Number(e.target.value) / 100,
                      })
                    }
                  />
                </label>

                <label className="hud-audio-slider-row">
                  <span className="hud-audio-slider-label">
                    <span>Efectos SFX</span>
                    <span className="hud-audio-slider-val">{sfxPct}%</span>
                  </span>
                  <input
                    type="range"
                    className="hud-audio-slider"
                    aria-label="Volumen de efectos SFX"
                    min={0}
                    max={100}
                    step={5}
                    value={sfxPct}
                    disabled={audioSettings.muted}
                    onChange={(e) =>
                      onUpdateAudioSettings({
                        sfxVolume: Number(e.target.value) / 100,
                      })
                    }
                  />
                </label>

                <label className="hud-audio-slider-row">
                  <span className="hud-audio-slider-label">
                    <span>Ambiente CPD</span>
                    <span className="hud-audio-slider-val">{ambiencePct}%</span>
                  </span>
                  <input
                    type="range"
                    className="hud-audio-slider"
                    aria-label="Volumen de ambiente de sala"
                    min={0}
                    max={100}
                    step={5}
                    value={ambiencePct}
                    disabled={audioSettings.muted}
                    onChange={(e) =>
                      onUpdateAudioSettings({
                        ambienceVolume: Number(e.target.value) / 100,
                      })
                    }
                  />
                </label>
              </div>
            </div>
          ) : null}

          <div className="hud-profile-actions">
            <button
              type="button"
              className="hud-btn hud-btn-active hud-profile-full-btn"
              disabled={syncStatus === 'syncing'}
              onClick={() => void onManualSave()}
            >
              {syncStatus === 'syncing' ? 'Guardando…' : 'Guardar ahora'}
            </button>

            {onExportSave ? (
              <button
                type="button"
                className="hud-btn hud-profile-full-btn"
                onClick={onExportSave}
              >
                ⬇ Exportar guardado JSON
              </button>
            ) : null}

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
