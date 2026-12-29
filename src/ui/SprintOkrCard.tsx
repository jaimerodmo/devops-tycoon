import { SPRINT_OKRS_BY_ID } from '../data/index.ts';
import type { GameAction, SprintOkrsState } from '../engine/index.ts';
import { IconClipboard } from './DevOpsIcons.tsx';
import './sprintOkrCard.css';

interface SprintOkrCardProps {
  readonly okrs: SprintOkrsState;
  readonly onDispatch: (action: GameAction) => void;
  readonly variant?: 'full' | 'hud';
  readonly onOpenOps?: () => void;
}

export function SprintOkrCard({
  okrs,
  onDispatch,
  variant = 'full',
  onOpenOps,
}: SprintOkrCardProps) {
  const active = okrs.activeOkr;
  if (!active) return null;
  const def = SPRINT_OKRS_BY_ID[active.okrId];
  if (!def) return null;

  const pct =
    active.target > 0
      ? Math.min(100, Math.round((active.progress / active.target) * 100))
      : 100;

  if (variant === 'hud') {
    const handleHudTap = () => {
      if (active.completed) {
        onDispatch({ type: 'CLAIM_OKR_REWARD' });
      } else {
        onOpenOps?.();
      }
    };

    return (
      <button
        type="button"
        className={`okr-hud-card ${active.completed ? 'okr-hud-card-done' : ''}`}
        aria-label={
          active.completed
            ? `Cobrar OKR completado: ${def.title} (+$${def.rewardMoney})`
            : `Objetivo activo: ${def.title} (${pct}%). Tocar para ver detalles`
        }
        data-testid="hud-okr-card"
        onClick={handleHudTap}
      >
        <span className="okr-hud-icon" aria-hidden="true">
          <IconClipboard size={20} />
        </span>
        <span className="okr-hud-body">
          <span className="okr-hud-kicker">
            {active.completed
              ? `¡COBRAR +$${def.rewardMoney}!`
              : `OKR #${okrs.completedCount + 1}`}
          </span>
          <span className="okr-hud-title">
            {def.title} <span className="okr-hud-pct">({pct}%)</span>
          </span>
          <span className="okr-hud-track" aria-hidden="true">
            <span className="okr-hud-fill" style={{ width: `${pct}%` }} />
          </span>
        </span>
      </button>
    );
  }

  return (
    <section
      className={`okr-card ${active.completed ? 'okr-card-done' : ''}`}
      aria-label="OKR de Sprint opcional"
      data-testid="sprint-okr-card"
    >
      <div className="okr-head">
        <div>
          <span className="okr-kicker">
            OKR DE SPRINT (OPCIONAL) · #{okrs.completedCount + 1}
          </span>
          <h4 className="okr-title">{def.title}</h4>
        </div>
        <span className="okr-reward-pill">
          +${def.rewardMoney} · +{def.rewardReputation} rep
        </span>
      </div>

      <p className="okr-desc">{def.description}</p>

      <div className="okr-progress-track" aria-hidden="true">
        <div className="okr-progress-fill" style={{ width: `${pct}%` }} />
      </div>

      <div className="okr-footer">
        <span className="okr-count">
          Progreso: {active.progress}/{active.target} ({pct}%)
        </span>
        <div className="okr-btn-row">
          {active.completed ? (
            <button
              type="button"
              className="okr-btn okr-btn-claim"
              onClick={() => onDispatch({ type: 'CLAIM_OKR_REWARD' })}
              data-testid="okr-claim-btn"
            >
              Cobrar Recompensa
            </button>
          ) : (
            <button
              type="button"
              className="okr-btn"
              onClick={() => onDispatch({ type: 'SKIP_OKR' })}
              data-testid="okr-skip-btn"
            >
              Cambiar OKR
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
