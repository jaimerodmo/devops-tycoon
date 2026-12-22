import { BAILOUT_CONFIG } from '../data/index.ts';
import type { BailoutOptionId, GameAction, GameState } from '../engine/index.ts';
import './financialCrisisModal.css';

export interface FinancialCrisisModalProps {
  readonly gameState: GameState;
  readonly onDispatch: (action: GameAction) => void;
  readonly onReset: () => void;
}

export function FinancialCrisisModal({
  gameState,
  onDispatch,
  onReset,
}: FinancialCrisisModalProps) {
  const isCrisis = gameState.financialCrisis.active;
  const isHardcoreGameOver =
    !isCrisis && gameState.status === 'game_over';

  if (!isCrisis && !isHardcoreGameOver) {
    return null;
  }

  const eraScale = Math.max(1, gameState.currentEra);
  const loanInjection = Math.max(
    BAILOUT_CONFIG.bridgeLoanBaseCash * eraScale,
    Math.abs(Math.min(0, gameState.money)) +
      BAILOUT_CONFIG.bridgeLoanMinHeadroom * eraScale,
  );
  const loanDebt = Math.round(
    loanInjection * BAILOUT_CONFIG.bridgeLoanInterestMultiplier,
  );
  const vcInjection = Math.max(
    BAILOUT_CONFIG.vcRoundBaseCash * eraScale,
    Math.abs(Math.min(0, gameState.money)) +
      BAILOUT_CONFIG.vcRoundMinHeadroom * eraScale,
  );
  const restructuringFloor = BAILOUT_CONFIG.restructuringBaseFloor * eraScale;
  const commercialCount = gameState.contracts.activeContracts.filter(
    (c) => !c.isStarterBaseline,
  ).length;

  const chooseRescue = (option: BailoutOptionId) => {
    onDispatch({ type: 'RESOLVE_FINANCIAL_CRISIS', option });
  };

  if (isHardcoreGameOver) {
    return (
      <div
        className="fcm-backdrop"
        role="dialog"
        aria-modal="true"
        aria-labelledby="fcm-title"
        data-testid="hardcore-gameover-modal"
      >
        <section className="fcm-card fcm-card-gameover">
          <header className="fcm-header">
            <span className="fcm-badge fcm-badge-danger">
              ON-CALL HARDCORE · QUIEBRA
            </span>
            <h2 id="fcm-title" className="fcm-title">
              Cierre de Operaciones del CPD
            </h2>
            <p className="fcm-subtitle">
              Tu caja agotó el límite de sobregiro en modo Hardcore. Revisa el
              balance de la guardia antes de lanzar un nuevo despliegue.
            </p>
          </header>

          <div className="fcm-stats-grid" aria-label="Resumen de partida">
            <div className="fcm-stat">
              <span className="fcm-stat-label">Era alcanzada</span>
              <strong className="fcm-stat-value">Era {gameState.currentEra}</strong>
            </div>
            <div className="fcm-stat">
              <span className="fcm-stat-label">Ticks operados</span>
              <strong className="fcm-stat-value">{gameState.tick}t</strong>
            </div>
            <div className="fcm-stat">
              <span className="fcm-stat-label">Uptime global</span>
              <strong className="fcm-stat-value">
                {(gameState.sla.globalUptime * 100).toFixed(1)}%
              </strong>
            </div>
            <div className="fcm-stat">
              <span className="fcm-stat-label">Contratos cerrados</span>
              <strong className="fcm-stat-value">
                {gameState.contracts.completedCount}
              </strong>
            </div>
            <div className="fcm-stat">
              <span className="fcm-stat-label">Ingresos acumulados</span>
              <strong className="fcm-stat-value">
                ${Math.round(gameState.economy.totalRevenueEarned).toLocaleString()}
              </strong>
            </div>
            <div className="fcm-stat">
              <span className="fcm-stat-label">Logros</span>
              <strong className="fcm-stat-value">
                {gameState.achievements.unlocked.length}
              </strong>
            </div>
          </div>

          <div className="fcm-footer-actions">
            <button
              type="button"
              className="fcm-btn fcm-btn-primary"
              onClick={onReset}
            >
              Iniciar nueva guardia
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div
      className="fcm-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="fcm-title"
      data-testid="financial-crisis-modal"
    >
      <section className="fcm-card">
        <header className="fcm-header">
          <span className="fcm-badge fcm-badge-warn">
            COMITÉ DE CRISIS FINANCIERA · SIMULACIÓN PAUSADA
          </span>
          <h2 id="fcm-title" className="fcm-title">
            Rescate de Liquidez — Sin perder tu CPD
          </h2>
          <p className="fcm-subtitle">
            Tu tesorería ha tocado{' '}
            <strong>${Math.round(gameState.money).toLocaleString()}</strong>{' '}
            (OPEX actual ${gameState.economy.lastTickOpex.toFixed(1)}/t). Elige
            una estrategia de rescate para conservar tu Era, tu I+D y tus racks.
          </p>
        </header>

        <div className="fcm-options">
          <article className="fcm-option">
            <div className="fcm-option-head">
              <h3 className="fcm-option-title">1. Préstamo Puente Bancario</h3>
              <span className="fcm-chip fcm-chip-ok">
                +${Math.round(loanInjection).toLocaleString()}
              </span>
            </div>
            <p className="fcm-option-desc">
              Inyección inmediata de liquidez. Se amortiza automáticamente
              tomando solo un{' '}
              <strong>
                {Math.round(
                  BAILOUT_CONFIG.bridgeLoanPositiveNetRepaymentRatio * 100,
                )}
                % de los ticks con beneficio positivo
              </strong>{' '}
              (deuda ${loanDebt.toLocaleString()}; nunca te empuja a negativo).
            </p>
            <button
              type="button"
              className="fcm-btn fcm-btn-primary"
              onClick={() => chooseRescue('bridge_loan')}
            >
              Aceptar Préstamo Puente
            </button>
          </article>

          <article className="fcm-option">
            <div className="fcm-option-head">
              <h3 className="fcm-option-title">2. Ronda Puente de Capital Riesgo</h3>
              <span className="fcm-chip fcm-chip-info">
                +${Math.round(vcInjection).toLocaleString()} · 0 Deuda
              </span>
            </div>
            <p className="fcm-option-desc">
              Los inversores cubren el bache sin deuda a cambio de un hito
              temporal del consejo: mantener{' '}
              <strong>
                SLA &ge; {Math.round(BAILOUT_CONFIG.vcMilestoneTargetSla * 100)}%
              </strong>{' '}
              durante {BAILOUT_CONFIG.vcMilestoneDurationTicks}t (+
              {BAILOUT_CONFIG.vcMilestoneSuccessRep} rep si cumples,{' '}
              {BAILOUT_CONFIG.vcMilestoneFailRep} rep si fallas).
            </p>
            <button
              type="button"
              className="fcm-btn fcm-btn-secondary"
              onClick={() => chooseRescue('vc_bridge_round')}
            >
              Firmar Ronda Puente VC
            </button>
          </article>

          <article className="fcm-option">
            <div className="fcm-option-head">
              <h3 className="fcm-option-title">3. Reestructuración y Saneamiento</h3>
              <span className="fcm-chip fcm-chip-warn">
                Caja &ge; ${restructuringFloor.toLocaleString()} · Venta 75%
              </span>
            </div>
            <p className="fcm-option-desc">
              Rescinde tus {commercialCount} contratos comerciales sin multa,
              baja todo OC a Stock, activa Modo Eco, sanea tu caja y sube el
              reembolso de venta de hardware al{' '}
              <strong>
                {Math.round(BAILOUT_CONFIG.restructuringSalvageRate * 100)}%
              </strong>{' '}
              durante {BAILOUT_CONFIG.restructuringBoostDurationTicks}t.
            </p>
            <button
              type="button"
              className="fcm-btn fcm-btn-neutral"
              onClick={() => chooseRescue('restructuring')}
            >
              Aplicar Reestructuración
            </button>
          </article>
        </div>
      </section>
    </div>
  );
}
