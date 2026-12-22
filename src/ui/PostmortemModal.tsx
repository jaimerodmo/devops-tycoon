import { POSTMORTEM_TEMPLATES_BY_TRIGGER } from '../data/index.ts';
import type { GameAction, PostmortemRecord } from '../engine/index.ts';
import { IconShield } from './DevOpsIcons.tsx';
import './postmortemModal.css';

export interface PostmortemModalProps {
  readonly record: PostmortemRecord;
  readonly resilienceBonus: number;
  readonly onDispatch: (action: GameAction) => void;
  readonly onClose: () => void;
}

export function PostmortemModal({
  record,
  resilienceBonus,
  onDispatch,
  onClose,
}: PostmortemModalProps) {
  const tpl = POSTMORTEM_TEMPLATES_BY_TRIGGER[record.triggerKind];
  const resiliencePct = Math.round(resilienceBonus * 100);

  return (
    <div
      className="pm-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Postmortem Blameless"
      data-testid="postmortem-modal"
    >
      <div className="pm-card">
        <div className="pm-head">
          <div className="pm-kicker">
            <IconShield size={15} />
            <span>Postmortem Blameless · T:{String(record.createdAtTick).padStart(4, '0')}</span>
          </div>
          <button
            type="button"
            className="pm-close"
            aria-label="Cerrar postmortem"
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        <h2 className="pm-title">{record.title}</h2>
        <p className="pm-summary">{record.summary}</p>
        <blockquote className="pm-quote">{record.satiricalQuote}</blockquote>

        <div className="pm-resilience-row">
          <span>Origen: {record.sourceLabel}</span>
          <span className="pm-badge">Resiliencia actual: +{resiliencePct}%</span>
        </div>

        <div className="pm-options">
          {(tpl?.takeaways ?? []).map((opt) => (
            <button
              key={opt.id}
              type="button"
              className="pm-option-btn"
              data-testid={`postmortem-opt-${opt.id}`}
              onClick={() => {
                onDispatch({
                  type: 'COMPLETE_POSTMORTEM',
                  postmortemId: record.id,
                  takeawayId: opt.id,
                });
                onClose();
              }}
            >
              <strong className="pm-option-label">{opt.label}</strong>
              <span className="pm-option-effect">{opt.effectLabel}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
