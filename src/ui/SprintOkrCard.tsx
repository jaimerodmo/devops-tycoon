import { SPRINT_OKRS_BY_ID } from '../data/index.ts';
import type { GameAction, SprintOkrsState } from '../engine/index.ts';
import './sprintOkrCard.css';

interface SprintOkrCardProps {
  readonly okrs: SprintOkrsState;
  readonly onDispatch: (action: GameAction) => void;
}

export function SprintOkrCard({ okrs, onDispatch }: SprintOkrCardProps) {
  const active = okrs.activeOkr;
  if (!active) return null;
  const def = SPRINT_OKRS_BY_ID[active.okrId];
  if (!def) return null;

  const pct =
    active.target > 0
      ? Math.min(100, Math.round((active.progress / active.target) * 100))
      : 100;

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
