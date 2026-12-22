import type { OfflineHandoverReport } from '../engine/index.ts';
import './shiftHandoverModal.css';

interface ShiftHandoverModalProps {
  readonly report: OfflineHandoverReport;
  readonly onDismiss: () => void;
}

function formatAwayDuration(seconds: number): string {
  if (seconds < 3600) {
    const mins = Math.max(1, Math.round(seconds / 60));
    return `${mins} min`;
  }
  const hours = Math.floor(seconds / 3600);
  const mins = Math.round((seconds % 3600) / 60);
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}

export function ShiftHandoverModal({
  report,
  onDismiss,
}: ShiftHandoverModalProps) {
  return (
    <div
      className="shift-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Parte de Cambio de Turno"
      data-testid="shift-handover-modal"
    >
      <div className="shift-modal">
        <div>
          <div className="shift-kicker">RELEVO DE GUARDIA · OFFLINE</div>
          <h2 className="shift-title">Parte de Cambio de Turno</h2>
        </div>

        <p className="shift-sub">
          Mientras descansabas ({formatAwayDuration(report.elapsedSeconds)}), tu
          CPD operó en modo seguro sin estrés ni penalizaciones.
        </p>

        <div className="shift-stats-grid">
          <div className="shift-stat-card">
            <span className="shift-stat-label">Ingresos netos</span>
            <span className="shift-stat-value shift-stat-value-ok">
              +${Math.round(report.moneyEarned).toLocaleString()}
            </span>
          </div>
          <div className="shift-stat-card">
            <span className="shift-stat-label">Eficiencia turno</span>
            <span className="shift-stat-value">
              {Math.round(report.efficiencyRatio * 100)}% · {report.shiftTicks}t
            </span>
          </div>
          <div className="shift-stat-card">
            <span className="shift-stat-label">Progreso I+D</span>
            <span className="shift-stat-value">
              {report.researchTicksAdvanced > 0
                ? `-${report.researchTicksAdvanced}t`
                : 'Sin I+D activa'}
            </span>
          </div>
          <div className="shift-stat-card">
            <span className="shift-stat-label">Incidentes críticos</span>
            <span className="shift-stat-value shift-stat-value-ok">
              {report.incidentsPrevented} (Garantía)
            </span>
          </div>
        </div>

        {report.completedTechName ? (
          <div className="shift-guarantee">
            Investigación completada durante el relevo:{' '}
            <strong>{report.completedTechName}</strong>.
          </div>
        ) : (
          <div className="shift-guarantee">
            0 incidentes críticos, 0 apagones y 0 caída de SLA durante tu
            ausencia.
          </div>
        )}

        <button
          type="button"
          className="shift-cta"
          onClick={onDismiss}
          data-testid="shift-handover-dismiss"
        >
          Asumir el Turno
        </button>
      </div>
    </div>
  );
}
