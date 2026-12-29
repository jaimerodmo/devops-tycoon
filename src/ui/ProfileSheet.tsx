import { useState } from 'react';
import {
  DEFAULT_AUDIO_SETTINGS,
  type AudioSettings,
} from '../audio/index.ts';
import { DIFFICULTY_PROFILES } from '../data/index.ts';
import type { DifficultyId } from '../data/index.ts';
import { IconSoundOff, IconSoundOn } from './DevOpsIcons.tsx';
import { DevOpsPixelLogo } from './DevOpsPixelLogo.tsx';
import type { UxPreferences } from './uxPreferences.ts';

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

export interface ShiftHandoverTriggerResult {
  readonly ok: boolean;
  readonly message: string;
}

export interface ProfileSheetProps {
  readonly isOpen: boolean;
  readonly authUser: AuthUserSummary | null;
  readonly syncStatus: CloudSyncStatus;
  readonly lastCloudSaveAt: string | null;
  readonly currentTick: number;
  readonly difficulty?: DifficultyId;
  readonly onChangeDifficulty?: (difficulty: DifficultyId) => void;
  readonly uxPrefs?: UxPreferences;
  readonly onUpdateUxPrefs?: (patch: Partial<UxPreferences>) => void;
  readonly audioSettings?: AudioSettings;
  readonly onUpdateAudioSettings?: (patch: Partial<AudioSettings>) => void;
  readonly onTestAudio?: () => void;
  readonly onExportSave?: () => void;
  readonly onTriggerShiftHandover?: () => ShiftHandoverTriggerResult;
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
  difficulty = 'standard',
  onChangeDifficulty,
  uxPrefs,
  onUpdateUxPrefs,
  audioSettings,
  onUpdateAudioSettings,
  onTestAudio,
  onExportSave,
  onTriggerShiftHandover,
  onClose,
  onSignOut,
  onManualSave,
  onReset,
}: ProfileSheetProps) {
  const [confirmReset, setConfirmReset] = useState(false);
  const [handoverFeedback, setHandoverFeedback] =
    useState<ShiftHandoverTriggerResult | null>(null);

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
    setHandoverFeedback(null);
    onClose();
  };

  const masterPct = Math.round(
    (audioSettings?.masterVolume ?? DEFAULT_AUDIO_SETTINGS.masterVolume) * 100,
  );
  const sfxPct = Math.round(
    (audioSettings?.sfxVolume ?? DEFAULT_AUDIO_SETTINGS.sfxVolume) * 100,
  );
  const ambiencePct = Math.round(
    (audioSettings?.ambienceVolume ?? DEFAULT_AUDIO_SETTINGS.ambienceVolume) * 100,
  );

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
          <div className="hud-profile-title-wrap">
            <DevOpsPixelLogo size="compact" />
            <h2 className="hud-drawer-title">Perfil y Ajustes</h2>
          </div>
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

          {onChangeDifficulty ? (
            <div
              className="hud-card hud-pace-card"
              role="region"
              aria-label="Perfil de ritmo y dificultad"
            >
              <div className="hud-audio-header">
                <span className="hud-card-title">🎚 Perfil de Ritmo</span>
                <span className="hud-badge hud-badge-ok">
                  {DIFFICULTY_PROFILES.find((p) => p.id === difficulty)?.shortLabel ??
                    'Estándar'}
                </span>
              </div>
              <div className="hud-pace-grid" role="group" aria-label="Selector de dificultad">
                {DIFFICULTY_PROFILES.map((prof) => {
                  const selected = prof.id === difficulty;
                  return (
                    <button
                      key={prof.id}
                      type="button"
                      className={`hud-btn hud-pace-btn ${selected ? 'hud-btn-active' : ''}`}
                      aria-pressed={selected}
                      onClick={() => onChangeDifficulty(prof.id)}
                    >
                      {prof.shortLabel}
                    </button>
                  );
                })}
              </div>
              <span className="hud-card-sub">
                {DIFFICULTY_PROFILES.find((p) => p.id === difficulty)?.description}
              </span>
            </div>
          ) : null}

          {uxPrefs && onUpdateUxPrefs ? (
            <div
              className="hud-card hud-autopause-card"
              role="region"
              aria-label="Auto-Pausa Inteligente"
            >
              <span className="hud-card-title">⏸ Auto-Pausa Inteligente</span>
              <div className="hud-autopause-list">
                <button
                  type="button"
                  className={`hud-btn hud-autopause-toggle ${uxPrefs.autoPauseOnModals ? 'hud-btn-active' : ''}`}
                  aria-pressed={uxPrefs.autoPauseOnModals}
                  onClick={() =>
                    onUpdateUxPrefs({
                      autoPauseOnModals: !uxPrefs.autoPauseOnModals,
                    })
                  }
                >
                  Pausar al abrir paneles / diario:{' '}
                  <strong>{uxPrefs.autoPauseOnModals ? 'ON' : 'OFF'}</strong>
                </button>
                <button
                  type="button"
                  className={`hud-btn hud-autopause-toggle ${uxPrefs.autoPauseOnTabHide ? 'hud-btn-active' : ''}`}
                  aria-pressed={uxPrefs.autoPauseOnTabHide}
                  onClick={() =>
                    onUpdateUxPrefs({
                      autoPauseOnTabHide: !uxPrefs.autoPauseOnTabHide,
                    })
                  }
                >
                  Pausar al cambiar de pestaña:{' '}
                  <strong>{uxPrefs.autoPauseOnTabHide ? 'ON' : 'OFF'}</strong>
                </button>
                <button
                  type="button"
                  className={`hud-btn hud-autopause-toggle ${uxPrefs.tacticalPauseOnCritical ? 'hud-btn-active' : ''}`}
                  aria-pressed={uxPrefs.tacticalPauseOnCritical}
                  onClick={() =>
                    onUpdateUxPrefs({
                      tacticalPauseOnCritical: !uxPrefs.tacticalPauseOnCritical,
                    })
                  }
                >
                  Pausa táctica ante alerta crítica:{' '}
                  <strong>{uxPrefs.tacticalPauseOnCritical ? 'ON' : 'OFF'}</strong>
                </button>
              </div>
            </div>
          ) : null}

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
                  {audioSettings.muted ? (
                    <>
                      <IconSoundOff size={14} /> Silenciado
                    </>
                  ) : (
                    <>
                      <IconSoundOn size={14} /> Sonido ON
                    </>
                  )}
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

                <label className="hud-audio-slider-row">
                  <span className="hud-audio-slider-label">
                    <span>Música Lo-Fi Ops</span>
                    <span className="hud-audio-slider-val">
                      {audioSettings.musicEnabled
                        ? `${Math.round((audioSettings.musicVolume ?? 0.38) * 100)}%`
                        : 'OFF'}
                    </span>
                  </span>
                  <input
                    type="range"
                    className="hud-audio-slider"
                    aria-label="Volumen de música Lo-Fi Ops"
                    min={0}
                    max={100}
                    step={5}
                    value={Math.round((audioSettings.musicVolume ?? 0.38) * 100)}
                    disabled={audioSettings.muted || !audioSettings.musicEnabled}
                    onChange={(e) =>
                      onUpdateAudioSettings({
                        musicVolume: Number(e.target.value) / 100,
                      })
                    }
                  />
                </label>
              </div>

              <div className="hud-audio-controls-row">
                <button
                  type="button"
                  className={`hud-btn ${
                    audioSettings.musicEnabled ? 'hud-btn-active' : ''
                  }`}
                  aria-pressed={audioSettings.musicEnabled}
                  onClick={() =>
                    onUpdateAudioSettings({
                      musicEnabled: !audioSettings.musicEnabled,
                    })
                  }
                >
                  Música Lo-Fi: <strong>{audioSettings.musicEnabled ? 'ON' : 'OFF'}</strong>
                </button>
                <button
                  type="button"
                  className={`hud-btn ${
                    audioSettings.hapticsEnabled ? 'hud-btn-active' : ''
                  }`}
                  aria-pressed={audioSettings.hapticsEnabled}
                  onClick={() =>
                    onUpdateAudioSettings({
                      hapticsEnabled: !audioSettings.hapticsEnabled,
                    })
                  }
                >
                  Háptica móvil: <strong>{audioSettings.hapticsEnabled ? 'ON' : 'OFF'}</strong>
                </button>
              </div>
            </div>
          ) : null}

          <div className="hud-profile-actions">
            {onTriggerShiftHandover ? (
              <>
                <button
                  type="button"
                  className="hud-btn hud-profile-full-btn"
                  style={{ minHeight: '44px' }}
                  data-testid="shift-handover-trigger"
                  onClick={() => {
                    const result = onTriggerShiftHandover();
                    setHandoverFeedback(result);
                    if (result.ok) {
                      setConfirmReset(false);
                      onClose();
                    }
                  }}
                >
                  Relevo de turno (offline)
                </button>
                {handoverFeedback ? (
                  <p
                    role="status"
                    aria-live="polite"
                    className="hud-card-sub"
                    data-testid="shift-handover-feedback"
                  >
                    {handoverFeedback.message}
                  </p>
                ) : null}
              </>
            ) : null}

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

            {authUser ? (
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
            ) : null}
          </div>
        </div>
      </section>
    </div>
  );
}
