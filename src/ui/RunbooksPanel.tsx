import {
  ALL_RUNBOOK_IDS,
  RUNBOOKS_BY_ID,
  TECH_BY_ID,
} from '../data/index.ts';
import { isRunbookUnlocked } from '../engine/index.ts';
import type { GameAction, GameState } from '../engine/index.ts';
import { IconAutomation, IconResearch } from './DevOpsIcons.tsx';
import './runbooksPanel.css';

export interface RunbooksPanelProps {
  readonly gameState: GameState;
  readonly onDispatch: (action: GameAction) => void;
  readonly onOpenTech?: () => void;
}

export function RunbooksPanel({
  gameState,
  onDispatch,
  onOpenTech,
}: RunbooksPanelProps) {
  const { automation, currentEra, research } = gameState;
  const order =
    automation.rulePriorityOrder.length > 0
      ? automation.rulePriorityOrder
      : ALL_RUNBOOK_IDS;
  const enabledSet = new Set(automation.enabledRuleIds);

  return (
    <div className="rb-panel" data-testid="runbooks-panel">
      <div className="rb-summary">
        <div className="rb-summary-title">
          <IconAutomation size={15} />
          <strong>Runbooks IF-THEN</strong>
        </div>
        <div className="rb-summary-pills">
          <span className="rb-pill rb-pill-cyan">
            {automation.enabledRuleIds.length}/{ALL_RUNBOOK_IDS.length} activos
          </span>
          <span className="rb-pill rb-pill-emerald">
            {automation.totalAutoExecutions} ejec. auto
          </span>
        </div>
      </div>

      <div className="rb-list">
        {order.map((ruleId, idx) => {
          const def = RUNBOOKS_BY_ID[ruleId];
          if (!def) return null;
          const unlocked = isRunbookUnlocked(
            ruleId,
            currentEra,
            research.completedTechIds,
          );
          const enabled = unlocked && enabledSet.has(ruleId);
          const cooldown = automation.cooldownsByRule[ruleId] ?? 0;
          const reqTechName =
            def.requiredTechId !== null
              ? (TECH_BY_ID[def.requiredTechId]?.name ?? def.requiredTechId)
              : null;

          return (
            <article
              key={ruleId}
              className={`rb-card ${enabled ? 'rb-card-active' : ''} ${!unlocked ? 'rb-card-locked' : ''}`}
              data-testid={`runbook-card-${ruleId}`}
            >
              <div className="rb-card-head">
                <div className="rb-card-meta">
                  <div className="rb-card-title-row">
                    <span className="rb-order-badge">#{idx + 1}</span>
                    <strong className="rb-card-title">{def.name}</strong>
                    {cooldown > 0 ? (
                      <span className="rb-pill rb-pill-amber">CD {cooldown}t</span>
                    ) : null}
                  </div>
                  <div className="rb-logic-row">
                    <span className="rb-chip rb-chip-if">{def.conditionLabel}</span>
                    <span className="rb-arrow" aria-hidden="true">
                      →
                    </span>
                    <span className="rb-chip rb-chip-then">{def.actionLabel}</span>
                  </div>
                </div>
              </div>

              <p className="rb-card-desc">{def.description}</p>

              <div className="rb-card-actions">
                <div className="rb-reorder-group">
                  <button
                    type="button"
                    className="rb-btn rb-btn-icon"
                    aria-label={`Subir prioridad de ${def.name}`}
                    disabled={idx === 0}
                    onClick={() =>
                      onDispatch({
                        type: 'REORDER_RUNBOOK_RULE',
                        ruleId,
                        direction: 'up',
                      })
                    }
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="rb-btn rb-btn-icon"
                    aria-label={`Bajar prioridad de ${def.name}`}
                    disabled={idx === order.length - 1}
                    onClick={() =>
                      onDispatch({
                        type: 'REORDER_RUNBOOK_RULE',
                        ruleId,
                        direction: 'down',
                      })
                    }
                  >
                    ↓
                  </button>
                </div>

                {unlocked ? (
                  <button
                    type="button"
                    className={`rb-btn rb-btn-toggle ${enabled ? 'rb-btn-on' : ''}`}
                    aria-pressed={enabled}
                    onClick={() =>
                      onDispatch({
                        type: 'TOGGLE_RUNBOOK_RULE',
                        ruleId,
                        enabled: !enabled,
                      })
                    }
                  >
                    {enabled ? 'ACTIVO' : 'ACTIVAR'}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="rb-btn rb-btn-tech"
                    onClick={() => onOpenTech?.()}
                  >
                    <IconResearch size={13} />
                    <span>I+D: {reqTechName ?? `Era ${def.minEra}`}</span>
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {automation.executionLog.length > 0 ? (
        <div className="rb-log-box" aria-label="Historial reciente de runbooks">
          <h4 className="rb-log-title">Ejecuciones automáticas recientes</h4>
          <ul className="rb-log-list">
            {automation.executionLog.slice(0, 5).map((entry, i) => (
              <li key={`${entry.tick}-${entry.ruleId}-${i}`} className="rb-log-item">
                <span className="rb-log-tick">[T:{String(entry.tick).padStart(4, '0')}]</span>{' '}
                <span>{entry.summary}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
