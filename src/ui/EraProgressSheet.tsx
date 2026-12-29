import { useState } from 'react';
import {
  ALL_ACHIEVEMENTS,
  ERAS_BY_ID,
  MAX_ACHIEVEMENT_POINTS,
  ROOM_TIERS_BY_TIER,
  TECH_BY_ID,
  getDevOpsRankForPoints,
} from '../data/index.ts';
import type { RoomTier } from '../data/index.ts';
import { IconResearch } from './DevOpsIcons.tsx';
import { DevOpsPixelLogo } from './DevOpsPixelLogo.tsx';
import {
  getAchievementProgress,
  getNextEraRequirement,
} from '../engine/index.ts';
import type { GameAction, GameState } from '../engine/index.ts';
import './eraProgressSheet.css';

export type EraSheetTab = 'era' | 'achievements';

interface EraProgressSheetProps {
  readonly gameState: GameState;
  readonly initialTab?: EraSheetTab;
  readonly onDispatch: (action: GameAction) => void;
  readonly onOpenTech: () => void;
  readonly onClose: () => void;
}

export function EraProgressSheet({
  gameState,
  initialTab = 'era',
  onDispatch,
  onOpenTech,
  onClose,
}: EraProgressSheetProps) {
  const [activeTab, setActiveTab] = useState<EraSheetTab>(initialTab);
  const { currentEra, eraProgress, room, sla, money, research, achievements } =
    gameState;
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
  const milestoneBonus =
    eraProgress.targetEra === 2
      ? 2000
      : eraProgress.targetEra === 3
        ? 5000
        : 8000;

  const unlockedById = new Map(
    achievements.unlocked.map((entry) => [entry.id, entry.unlockedAtTick]),
  );
  const unlockedCount = achievements.unlocked.length;
  const totalAchievements = ALL_ACHIEVEMENTS.length;
  const rank = getDevOpsRankForPoints(achievements.totalPoints);
  const pointsPct =
    MAX_ACHIEVEMENT_POINTS > 0
      ? Math.min(
          100,
          Math.round((achievements.totalPoints / MAX_ACHIEVEMENT_POINTS) * 100),
        )
      : 100;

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
      aria-label="Progreso de Era y Logros DevOps"
      data-testid="era-progress-sheet"
    >
      <header className="era-sheet-header">
        <div className="era-sheet-title-wrap">
          <div className="era-sheet-title-row">
            <DevOpsPixelLogo size="compact" />
            <div>
              <span className="era-sheet-kicker">EVOLUCIÓN Y LOGROS</span>
              <h3 className="era-sheet-title">
                {activeTab === 'achievements'
                  ? `🏅 ${rank.title}`
                  : `🏆 ${currentEraDef.name}`}
              </h3>
            </div>
          </div>
        </div>
        <button
          type="button"
          className="era-sheet-close"
          aria-label="Cerrar progreso de Era y Logros"
          onClick={onClose}
        >
          ✕
        </button>
      </header>

      <div
        className="era-tabs"
        role="tablist"
        aria-label="Secciones de progreso y logros"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'era'}
          className={`era-tab-btn ${activeTab === 'era' ? 'era-tab-active' : ''}`}
          onClick={() => setActiveTab('era')}
        >
          🏛 Era {currentEra}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'achievements'}
          className={`era-tab-btn ${activeTab === 'achievements' ? 'era-tab-active' : ''}`}
          onClick={() => setActiveTab('achievements')}
        >
          🏅 Logros ({unlockedCount}/{totalAchievements})
        </button>
      </div>

      <div className="era-sheet-body">
        {activeTab === 'achievements' ? (
          <div className="ach-gallery" data-testid="achievements-gallery">
            <div className="ach-summary-card">
              <div className="ach-summary-top">
                <strong>Rango: {rank.title}</strong>
                <span className="ach-points-pill">
                  {achievements.totalPoints}/{MAX_ACHIEVEMENT_POINTS} pts
                </span>
              </div>
              <div className="era-bar">
                <div
                  className="era-bar-fill ach-bar-gold"
                  style={{ width: `${pointsPct}%` }}
                />
              </div>
              <span className="ach-summary-sub">
                {unlockedCount} de {totalAchievements} hitos DevOps completados
              </span>
            </div>

            <ul className="ach-list">
              {ALL_ACHIEVEMENTS.map((ach) => {
                const unlockedTick = unlockedById.get(ach.id);
                const isUnlocked = unlockedTick !== undefined;
                const progress = getAchievementProgress(ach.id, gameState);
                return (
                  <li
                    key={ach.id}
                    className={`ach-card ${isUnlocked ? 'ach-card-unlocked' : 'ach-card-locked'}`}
                  >
                    <div className="ach-card-head">
                      <span className="ach-icon" aria-hidden="true">
                        {ach.icon}
                      </span>
                      <div className="ach-head-text">
                        <strong className="ach-title">
                          {ach.title}
                          {ach.cosmeticBadge ? ` [${ach.cosmeticBadge}]` : ''}
                        </strong>
                        <span className="ach-desc">{ach.description}</span>
                        {ach.rewardLabel ? (
                          <span className="ach-desc">{ach.rewardLabel}</span>
                        ) : null}
                      </div>
                      <span
                        className={`ach-pts-badge ${isUnlocked ? 'ach-pts-unlocked' : ''}`}
                      >
                        {isUnlocked ? `✓ +${ach.points}` : `+${ach.points}`}
                      </span>
                    </div>

                    {isUnlocked ? (
                      <div className="ach-unlocked-foot">
                        <span className="ach-quote">{ach.flavorQuote}</span>
                        <span className="ach-tick-tag">
                          Tick #{unlockedTick}
                        </span>
                      </div>
                    ) : (
                      <div className="ach-progress-wrap">
                        <div className="era-bar">
                          <div
                            className="era-bar-fill"
                            style={{
                              width: `${Math.round(progress.ratio * 100)}%`,
                            }}
                          />
                        </div>
                        <span className="ach-progress-label">
                          {progress.label}
                        </span>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ) : (
          <>
            {/* Current Room Tier Capacities */}
            <div className="era-tier-card">
              <div className="era-tier-head">
                <strong>{currentTierCfg.name}</strong>
                <span className="era-tier-badge">TIER {room.roomTier}</span>
              </div>
              <p className="era-tier-summary">{currentEraDef.summary}</p>
              <div className="era-tier-caps">
                <span>
                  🗄 {gameState.racks.length}/{currentTierCfg.maxCabinets} Racks
                </span>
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
                  <span className="era-bonus-pill">
                    Bono +${milestoneBonus.toLocaleString()}
                  </span>
                </div>
                <p className="era-next-unlock">
                  Expande sala a <strong>{nextTierCfg.name}</strong> (
                  {nextTierCfg.maxCabinets} racks, {nextTierCfg.maxCoolingSlots}{' '}
                  A/C, {nextTierCfg.maxActiveContracts} contratos simultáneos).
                </p>

                <ul className="era-checklist">
                  <li
                    className={
                      eraProgress.sustainedRpsMet ? 'era-item-done' : ''
                    }
                  >
                    <div className="era-item-row">
                      <span>
                        {eraProgress.sustainedRpsMet ? '✅' : '⏳'} RPS
                        sostenidos ≥ {nextReq.sustainedRpsThreshold}
                      </span>
                      <strong>
                        {Math.round(eraProgress.rollingServedRps)} rps ·{' '}
                        {eraProgress.sustainedRpsTicks}/{nextReq.sustainedTicks}
                        t
                      </strong>
                    </div>
                    <div className="era-bar">
                      <div
                        className="era-bar-fill"
                        style={{ width: `${rpsPct}%` }}
                      />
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

                  <li
                    className={eraProgress.reputationMet ? 'era-item-done' : ''}
                  >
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
                      <div
                        className="era-bar-fill"
                        style={{ width: `${repPct}%` }}
                      />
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
                      <div
                        className="era-bar-fill"
                        style={{ width: `${budgetPct}%` }}
                      />
                    </div>
                  </li>

                  <li
                    className={
                      eraProgress.capstoneCompleted ? 'era-item-done' : ''
                    }
                  >
                    <div className="era-item-row">
                      <span>
                        {eraProgress.capstoneCompleted ? '✅' : '🔬'} I+D
                        Capstone: {capstoneTech?.name ?? nextReq.requiredTechId}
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
                        <IconResearch size={14} /> Abrir Árbol I+D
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
              <div className="era-max-card" data-testid="prestige-panel">
                <strong>🏛 Campus Hyperscaler (Era 4 · Prestigio #{gameState.prestige.campusCount})</strong>
                <p>
                  Tu CPD opera en la cumbre tecnológica (IaC, GitOps &amp; IA).
                  Puedes inaugurar un Nuevo Campus para obtener{' '}
                  <strong>+10% ingresos y velocidad I+D permanente</strong>{' '}
                  (máx. +50%) conservando todos tus logros.
                </p>
                <button
                  type="button"
                  className="era-advance-cta era-advance-ready"
                  data-testid="prestige-new-campus-btn"
                  onClick={() => {
                    onDispatch({ type: 'PRESTIGE_NEW_CAMPUS' });
                    onClose();
                  }}
                >
                  🚀 Nuevo Campus (Prestigio +10%)
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
