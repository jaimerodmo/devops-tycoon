import {
  ERAS_BY_ID,
  ROOM_TIERS_BY_TIER,
  TECH_BY_ID,
} from '../data/index.ts';
import type { RoomTier } from '../data/index.ts';
import { getNextEraRequirement } from '../engine/index.ts';
import type { GameAction, GameState } from '../engine/index.ts';
import './eraProgressSheet.css';

interface EraProgressSheetProps {
  readonly gameState: GameState;
  readonly onDispatch: (action: GameAction) => void;
  readonly onOpenTech: () => void;
  readonly onClose: () => void;
}

export function EraProgressSheet({
  gameState,
  onDispatch,
  onOpenTech,
  onClose,
}: EraProgressSheetProps) {
  const { currentEra, eraProgress, room, sla, money, research } = gameState;
  const currentEraDef = ERAS_BY_ID[currentEra];
  const currentTierCfg = ROOM_TIERS_BY_TIER[room.roomTier];
  const nextReq = getNextEraRequirement(currentEra);
  const nextEraDef =
    eraProgress.targetEra !== null ? ERAS_BY_ID[eraProgress.targetEra] : null;
  const nextTierNum =
    eraProgress.targetEra !== null
      ? (Math.max(room.roomTier, eraProgress.targetEra) as RoomTier)
      : room.roomTier;
  const nextTierCfg = ROOM_TIERS_BY_TIER[nextTierNum];
  const capstoneTech = nextReq ? TECH_BY_ID[nextReq.requiredTechId] : null;
  const isResearchingCapstone =
    nextReq !== null && research.activeResearch?.techId === nextReq.requiredTechId;
  const milestoneBonus = eraProgress.targetEra === 2 ? 1500 : 3500;

  const rpsPct =
    eraProgress.sustainedTicksRequired > 0
      ? Math.min(
          100,
          Math.round(
            (eraProgress.sustainedRpsTicks /
              eraProgress.sustainedTicksRequired) *
              100,
          ),
        )
      : 100;
  const slaPctVal = sla.rollingSla * 100;
  const slaTargetVal = nextReq ? nextReq.minRollingSla * 100 : 100;
  const repPct = nextReq
    ? Math.min(100, Math.round((sla.reputation / nextReq.minReputation) * 100))
    : 100;
  const budgetPct = nextReq
    ? Math.min(100, Math.max(0, Math.round((money / nextReq.minBudget) * 100)))
    : 100;

  return (
    <section
      id="era-progress-sheet"
      className="era-sheet"
      role="dialog"
      aria-label="Progreso de Era y Capacidad del CPD"
      data-testid="era-progress-sheet"
    >
      <header className="era-sheet-header">
        <div className="era-sheet-title-wrap">
          <span className="era-sheet-kicker">EVOLUCIÓN DEL CPD</span>
          <h3 className="era-sheet-title">🏆 {currentEraDef.name}</h3>
        </div>
        <button
          type="button"
          className="era-sheet-close"
          aria-label="Cerrar progreso de Era"
          onClick={onClose}
        >
          ✕
        </button>
      </header>

      <div className="era-sheet-body">
        {/* Current Room Tier Capacities */}
        <div className="era-tier-card">
          <div className="era-tier-head">
            <strong>{currentTierCfg.name}</strong>
            <span className="era-tier-badge">TIER {room.roomTier}</span>
          </div>
          <p className="era-tier-summary">{currentEraDef.summary}</p>
          <div className="era-tier-caps">
            <span>🗄 {gameState.racks.length}/{currentTierCfg.maxCabinets} Racks</span>
            <span>❄️ Máx {currentTierCfg.maxCoolingSlots} A/C</span>
            <span>🖥 Máx {currentTierCfg.maxFloorTowers} Torres</span>
            <span>🔋 Máx {currentTierCfg.maxFloorUps} SAIs</span>
            <span>📑 Máx {currentTierCfg.maxActiveContracts} Contratos</span>
          </div>
        </div>

        {/* Next Era Checklist */}
        {nextReq && nextEraDef ? (
          <div className="era-next-block">
            <div className="era-next-head">
              <h4>Hitos hacia {nextEraDef.name}</h4>
              <span className="era-bonus-pill">Bono +${milestoneBonus.toLocaleString()}</span>
            </div>
            <p className="era-next-unlock">
              Expande sala a <strong>{nextTierCfg.name}</strong> ({nextTierCfg.maxCabinets}{' '}
              racks, {nextTierCfg.maxCoolingSlots} A/C, {nextTierCfg.maxActiveContracts}{' '}
              contratos simultáneos).
            </p>

            <ul className="era-checklist">
              <li className={eraProgress.sustainedRpsMet ? 'era-item-done' : ''}>
                <div className="era-item-row">
                  <span>
                    {eraProgress.sustainedRpsMet ? '✅' : '⏳'} RPS sostenidos ≥{' '}
                    {nextReq.sustainedRpsThreshold}
                  </span>
                  <strong>
                    {Math.round(eraProgress.rollingServedRps)} rps ·{' '}
                    {eraProgress.sustainedRpsTicks}/{nextReq.sustainedTicks}t
                  </strong>
                </div>
                <div className="era-bar">
                  <div className="era-bar-fill" style={{ width: `${rpsPct}%` }} />
                </div>
              </li>

              <li className={eraProgress.slaMet ? 'era-item-done' : ''}>
                <div className="era-item-row">
                  <span>
                    {eraProgress.slaMet ? '✅' : '⏳'} SLA Rolling ≥{' '}
                    {slaTargetVal.toFixed(1)}%
                  </span>
                  <strong>{slaPctVal.toFixed(2)}%</strong>
                </div>
              </li>

              <li className={eraProgress.reputationMet ? 'era-item-done' : ''}>
                <div className="era-item-row">
                  <span>
                    {eraProgress.reputationMet ? '✅' : '⏳'} Reputación ≥{' '}
                    {nextReq.minReputation}
                  </span>
                  <strong>
                    {Math.round(sla.reputation)}/{nextReq.minReputation}
                  </strong>
                </div>
                <div className="era-bar">
                  <div className="era-bar-fill" style={{ width: `${repPct}%` }} />
                </div>
              </li>

              <li className={eraProgress.budgetMet ? 'era-item-done' : ''}>
                <div className="era-item-row">
                  <span>
                    {eraProgress.budgetMet ? '✅' : '⏳'} Caja ≥ $
                    {nextReq.minBudget.toLocaleString()}
                  </span>
                  <strong>${Math.round(money).toLocaleString()}</strong>
                </div>
                <div className="era-bar">
                  <div className="era-bar-fill" style={{ width: `${budgetPct}%` }} />
                </div>
              </li>

              <li className={eraProgress.capstoneCompleted ? 'era-item-done' : ''}>
                <div className="era-item-row">
                  <span>
                    {eraProgress.capstoneCompleted ? '✅' : '🔬'} I+D Capstone:{' '}
                    {capstoneTech?.name ?? nextReq.requiredTechId}
                  </span>
                  <strong>
                    {eraProgress.capstoneCompleted
                      ? 'Completada'
                      : isResearchingCapstone
                        ? `En curso (${research.activeResearch?.remainingTicks}t)`
                        : 'Pendiente'}
                  </strong>
                </div>
                {!eraProgress.capstoneCompleted ? (
                  <button
                    type="button"
                    className="era-tech-link-btn"
                    onClick={() => {
                      onClose();
                      onOpenTech();
                    }}
                  >
                    🔬 Abrir Árbol I+D
                  </button>
                ) : null}
              </li>
            </ul>

            <button
              type="button"
              className={`era-advance-cta ${eraProgress.canAdvance ? 'era-advance-ready' : ''}`}
              disabled={!eraProgress.canAdvance}
              onClick={() => {
                onDispatch({ type: 'ADVANCE_ERA' });
                onClose();
              }}
            >
              {eraProgress.canAdvance
                ? `🚀 Avanzar a ${nextEraDef.name} (+$${milestoneBonus.toLocaleString()})`
                : `Completa los hitos para avanzar a Era ${eraProgress.targetEra}`}
            </button>
          </div>
        ) : (
          <div className="era-max-card">
            <strong>🏛 Máxima Era Implementada Alcanzada</strong>
            <p>
              Tu CPD opera en la cumbre tecnológica actual. Sigue optimizando
              contratos SLA, refrigeración y eficiencia eléctrica.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
