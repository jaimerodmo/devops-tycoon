import {
  HARDWARE_BY_ID,
  POWER_CONFIG,
  TECH_BY_ID,
} from '../data/index.ts';
import { IconBolt, IconLeaf, IconResearch, IconShield } from './DevOpsIcons.tsx';
import {
  getGridTierDefinition,
  getNextGridTierDefinition,
  getOverclockProfile,
} from '../engine/index.ts';
import type { GameAction, GameState } from '../engine/index.ts';
import {
  formatMarketMultiplier,
  getNewsSectionKicker,
  getWorldEventCategory,
} from './worldNewsHelpers.ts';

interface PowerPanelSheetProps {
  readonly gameState: GameState;
  readonly onClose: () => void;
  readonly onOpenShop: () => void;
  readonly onOpenTech?: () => void;
  readonly onOpenNews?: () => void;
  readonly onDispatch: (action: GameAction) => void;
}

function formatKw(watts: number): string {
  const kw = watts / 1000;
  return Number.isInteger(kw) ? `${kw.toFixed(0)} kW` : `${kw.toFixed(1)} kW`;
}

export function PowerPanelSheet({
  gameState,
  onClose,
  onOpenShop,
  onOpenTech,
  onOpenNews,
  onDispatch,
}: PowerPanelSheetProps) {
  const { room, activeWorldEvent } = gameState;
  const elecMarket = formatMarketMultiplier(
    activeWorldEvent.electricityMultiplier,
  );
  const hwMarket = formatMarketMultiplier(
    activeWorldEvent.hardwarePriceMultiplier,
  );
  const newsKicker = getNewsSectionKicker(
    getWorldEventCategory(activeWorldEvent),
  );
  const currentGridTier = getGridTierDefinition(room.gridTierId);
  const nextGridTier = getNextGridTierDefinition(room.gridTierId);

  // Power load bar breakdown (purely derived from engine room telemetry)
  const contractedWatts = Math.max(1, room.contractedGridWatts);
  const totalWatts = Math.max(0, room.totalPowerWatts);
  const itWatts = Math.max(0, room.itAndCoolingWatts);
  const puePenaltyWatts = Math.max(0, totalWatts - itWatts);
  const upsDischargingWatts = Math.max(0, room.upsDischargingWatts);
  const upsChargingWatts = Math.max(0, room.upsChargingWatts);
  const installedMaxWatts = Math.max(0, room.installedMaxWatts);
  const isUnderprovisioned =
    installedMaxWatts > room.contractedGridWatts + 1e-6;
  const overprovisionPct = Math.round(
    (installedMaxWatts / contractedWatts) * 100,
  );

  const totalPct = Math.round((totalWatts / contractedWatts) * 100);
  const barCapWatts = Math.max(contractedWatts, totalWatts);
  const itBarPct = Math.min(100, (itWatts / barCapWatts) * 100);
  const pueBarPct = Math.min(
    Math.max(0, 100 - itBarPct),
    (puePenaltyWatts / barCapWatts) * 100,
  );
  const limitMarkerPct =
    totalWatts > contractedWatts
      ? Math.max(10, Math.min(96, (contractedWatts / barCapWatts) * 100))
      : 100;

  const isOverloaded =
    !room.isBreakerTripped && totalWatts > room.contractedGridWatts + 1e-6;
  const isWarning =
    !room.isBreakerTripped &&
    !isOverloaded &&
    room.powerLoadRatio >= POWER_CONFIG.warningLoadRatio;

  // Estimate Eco Mode W, $/t savings and RPS cut from active compute servers
  // including active Overclock multipliers (Eco suppresses OC to 1.0x) and excluding OFFLINE_FAULT / POWER_OUTAGE
  let estimatedItSavedWatts = 0;
  let estimatedRpsCut = 0;
  let baselineComputeRps = 0;
  for (const unit of gameState.hardware) {
    if (unit.category !== 'compute') continue;
    if (
      !unit.isPoweredOn ||
      unit.status === 'AWAITING_INSTALL' ||
      unit.status === 'INSTALLING' ||
      unit.status === 'OFFLINE_MANUAL' ||
      unit.status === 'OFFLINE_BROKEN' ||
      unit.status === 'OFFLINE_FAULT' ||
      unit.status === 'POWER_OUTAGE' ||
      unit.status === 'REBOOTING' ||
      unit.status === 'THERMAL_SHUTDOWN'
    ) {
      continue;
    }
    const spec = HARDWARE_BY_ID[unit.hardwareId];
    const ocProfile = getOverclockProfile(unit.overclockTier);
    const clampedLoad = Math.max(0, Math.min(1, unit.cpuLoadRatio));
    const maxWattsWithOc = spec.powerDrawWatts * ocProfile.powerMultiplier;
    const idleWattsWithOc = maxWattsWithOc * POWER_CONFIG.serverIdlePowerRatio;
    const activeNormalWatts =
      idleWattsWithOc + (maxWattsWithOc - idleWattsWithOc) * clampedLoad;

    const ecoMaxWatts = spec.powerDrawWatts * POWER_CONFIG.ecoModePowerMultiplier;
    const ecoIdleWatts = ecoMaxWatts * POWER_CONFIG.serverIdlePowerRatio;
    const activeEcoWatts =
      ecoIdleWatts + (ecoMaxWatts - ecoIdleWatts) * clampedLoad;

    estimatedItSavedWatts += Math.max(0, activeNormalWatts - activeEcoWatts);
    if (spec.specs.kind === 'compute') {
      const normalRps = spec.specs.nominalRps * ocProfile.rpsMultiplier;
      const ecoRps = spec.specs.nominalRps * POWER_CONFIG.ecoModeRpsMultiplier;
      baselineComputeRps += normalRps;
      estimatedRpsCut += Math.max(0, normalRps - ecoRps);
    }
  }

  const estimatedSavedWatts = estimatedItSavedWatts * room.pue;
  const estimatedSavedCostPerTick =
    (estimatedSavedWatts / 1000) *
    POWER_CONFIG.electricityCostPerKwTick *
    activeWorldEvent.electricityMultiplier;
  const ecoRpsCutPct =
    baselineComputeRps > 0
      ? Math.round((estimatedRpsCut / baselineComputeRps) * 100)
      : Math.round((1 - POWER_CONFIG.ecoModeRpsMultiplier) * 100);

  // UPS battery status
  const hasUps = room.upsBatteryCapacityWh > 0;
  const upsPct = Math.max(0, Math.min(100, Math.round(room.upsBatteryPercent)));
  const upsStatus: {
    readonly label: string;
    readonly detail: string;
    readonly badgeClass: string;
  } = !hasUps
    ? {
        label: 'Sin SAIs',
        detail: 'Instala un SAI para absorber picos y micro-cortes.',
        badgeClass: 'hud-badge-warn',
      }
    : upsDischargingWatts > 0.01
      ? {
          label: 'Absorbiendo pico',
          detail: `Aportando -${Math.round(upsDischargingWatts)}W a la red del CPD`,
          badgeClass: 'hud-badge-ups',
        }
      : upsChargingWatts > 0.01
        ? {
            label: 'Cargando',
            detail: `Recargando +${Math.round(upsChargingWatts)}W con excedente`,
            badgeClass: 'hud-badge-u',
          }
        : {
            label: 'En reposo',
            detail: 'Baterías listas ante sobrecargas o micro-cortes.',
            badgeClass: 'hud-badge-ok',
          };

  const upsFillClass =
    upsPct < 20
      ? 'hud-power-fill-err'
      : upsPct < 50
        ? 'hud-power-fill-warn'
        : 'hud-power-fill-ok';

  // Grid tier upgrade eligibility
  const nextTierTechLocked =
    nextGridTier !== null &&
    nextGridTier.requiredTechId !== null &&
    !gameState.research.completedTechIds.includes(nextGridTier.requiredTechId);
  const canAffordNextTier =
    nextGridTier !== null && gameState.money >= nextGridTier.upgradeCost;

  return (
    <section
      id="power-panel-sheet"
      className="hud-drawer hud-power-sheet"
      aria-label="Cuadro Eléctrico y Energía"
    >
      <div className="hud-sheet-handle" aria-hidden="true" />
      <div className="hud-drawer-header">
        <h2 className="hud-drawer-title">
          <IconBolt size={16} /> Cuadro Eléctrico y Energía
        </h2>
        <button
          type="button"
          className="hud-btn"
          aria-label="Cerrar Cuadro Eléctrico"
          onClick={onClose}
        >
          ✕
        </button>
      </div>

      <div className="hud-list">
        {room.isBreakerTripped ? (
          <div className="hud-card hud-power-tripped-card" role="alert">
            <div className="hud-card-meta">
              <span className="hud-card-title">
                🚨 ¡Plomos saltados! CPD sin corriente
              </span>
              <span className="hud-card-sub">
                Reduce consumo (activa Modo Eco) o contrata más potencia antes
                de rearmar el cuadro.
              </span>
            </div>
            <button
              type="button"
              className="hud-btn hud-btn-breaker"
              onClick={() => onDispatch({ type: 'RESET_BREAKER' })}
            >
              ⚡ Rearmar Cuadro
            </button>
          </div>
        ) : null}

        {/* 1. Barra de carga eléctrica y desglose */}
        <div
          className={`hud-card hud-power-card ${
            isOverloaded
              ? 'hud-power-card-err'
              : isWarning
                ? 'hud-power-card-warn'
                : ''
          }`}
        >
          <div className="hud-card-meta">
            <div className="hud-traffic-stage-row">
              <span className="hud-card-title">Carga Eléctrica</span>
              <span
                className={`hud-card-sub hud-power-readout ${
                  room.isBreakerTripped || isOverloaded
                    ? 'hud-val-err'
                    : isWarning
                      ? 'hud-val-warn'
                      : 'hud-val-ok'
                }`}
              >
                {Math.round(totalWatts)}W / {Math.round(room.contractedGridWatts)}W (
                {totalPct}%)
              </span>
            </div>

            <div className="hud-power-meter" aria-hidden="true">
              <div
                className={`hud-power-seg hud-power-seg-it ${
                  isOverloaded ? 'hud-power-seg-overload' : ''
                }`}
                style={{ width: `${itBarPct}%` }}
              />
              <div
                className="hud-power-seg hud-power-seg-pue"
                style={{ width: `${pueBarPct}%` }}
              />
              {totalWatts > contractedWatts ? (
                <div
                  className="hud-power-limit-marker"
                  style={{ left: `${limitMarkerPct}%` }}
                />
              ) : null}
            </div>

            <div className="hud-power-breakdown-grid">
              <div className="hud-power-breakdown-item">
                <span className="hud-power-dot hud-power-dot-it" />
                <span className="hud-power-breakdown-label">Consumo IT</span>
                <strong className="hud-power-breakdown-val">
                  {Math.round(itWatts)}W
                </strong>
              </div>
              <div className="hud-power-breakdown-item">
                <span className="hud-power-dot hud-power-dot-pue" />
                <span className="hud-power-breakdown-label">
                  Penalización PUE (x{room.pue.toFixed(2)})
                </span>
                <strong className="hud-power-breakdown-val">
                  +{Math.round(puePenaltyWatts)}W
                </strong>
              </div>
              <div className="hud-power-breakdown-item">
                <span className="hud-power-dot hud-power-dot-ups" />
                <span className="hud-power-breakdown-label">
                  Aporte Baterías SAI
                </span>
                <strong className="hud-power-breakdown-val">
                  {upsDischargingWatts > 0.01
                    ? `-${Math.round(upsDischargingWatts)}W`
                    : upsChargingWatts > 0.01
                      ? `+${Math.round(upsChargingWatts)}W carga`
                      : '0W'}
                </strong>
              </div>
            </div>

            <div
              className={`hud-power-provision-box ${
                isUnderprovisioned ? 'hud-power-provision-warn' : ''
              }`}
              role={isUnderprovisioned ? 'status' : undefined}
            >
              <div className="hud-power-provision-row">
                <span>
                  Instalado: {Math.round(installedMaxWatts)}W /{' '}
                  {Math.round(room.contractedGridWatts)}W contratados
                </span>
                <span
                  className={`hud-badge ${
                    isUnderprovisioned ? 'hud-badge-warn' : 'hud-badge-ok'
                  }`}
                >
                  {isUnderprovisioned
                    ? `⚠ Infraprovisionado (${overprovisionPct}%)`
                    : `✓ ${overprovisionPct}%`}
                </span>
              </div>
              {isUnderprovisioned ? (
                <span className="hud-power-provision-note">
                  Potencia pico instalada superior a la acometida: a plena carga
                  o con OC puede saltar el diferencial.
                </span>
              ) : null}
            </div>

            <div className="hud-badge-row">
              <span className="hud-badge">
                Red: {Math.round(room.gridPowerDrawWatts)}W
              </span>
              <span className="hud-badge">
                Coste luz: -${gameState.energyCostPerTick.toFixed(2)}/t
              </span>
              {room.powerOverloadActive && room.overloadCountdownTicks > 0 ? (
                <span className="hud-badge hud-badge-err">
                  ⚠ Sobrecarga · Plomos en {room.overloadCountdownTicks}t
                </span>
              ) : room.gridOutageRemainingTicks > 0 ? (
                <span className="hud-badge hud-badge-err">
                  ⚡ Micro-corte exterior ({room.gridOutageRemainingTicks}t)
                </span>
              ) : null}
            </div>
          </div>
        </div>

        {/* 2. Botón rápido "🌿 Modo Eco" + Protección Auto-Sobrecarga y Reset OC Global */}
        <button
          type="button"
          className={`hud-eco-toggle ${room.ecoModeActive ? 'hud-eco-toggle-on' : ''}`}
          aria-pressed={room.ecoModeActive}
          onClick={() => onDispatch({ type: 'TOGGLE_ECO_MODE' })}
        >
          <div className="hud-eco-toggle-top">
            <span className="hud-eco-toggle-title">
              <IconLeaf size={14} /> Modo Eco
            </span>
            <span
              className={`hud-eco-switch-pill ${
                room.ecoModeActive ? 'hud-eco-switch-on' : ''
              }`}
            >
              {room.ecoModeActive ? 'ACTIVO' : 'INACTIVO'}
            </span>
          </div>
          <div className="hud-eco-toggle-metrics">
            <span className="hud-eco-metric-save">
              {room.ecoModeActive ? 'Ahorrando' : 'Ahorro est.'}: -
              {Math.round(estimatedSavedWatts)}W (-$
              {estimatedSavedCostPerTick.toFixed(2)}/t)
            </span>
            <span className="hud-eco-metric-cut">
              Recorte: -{Math.round(estimatedRpsCut)} RPS (-{ecoRpsCutPct}%)
            </span>
          </div>
        </button>

        <div className="hud-power-bulk-row">
          <button
            type="button"
            className={`hud-btn hud-power-bulk-btn ${
              room.autoLoadSheddingEnabled ? 'hud-btn-active' : ''
            }`}
            aria-pressed={room.autoLoadSheddingEnabled}
            onClick={() => onDispatch({ type: 'TOGGLE_AUTO_LOAD_SHEDDING' })}
          >
            <IconShield size={13} /> Auto Load-Shedding:{' '}
            {room.autoLoadSheddingEnabled ? 'ON' : 'OFF'}
          </button>
          {gameState.hardware.some(
            (u) => u.category === 'compute' && u.overclockTier > 0,
          ) ? (
            <button
              type="button"
              className="hud-btn hud-power-bulk-btn"
              onClick={() => onDispatch({ type: 'RESET_ALL_OVERCLOCK' })}
            >
              <IconBolt size={13} /> OC 1.0x Global
            </button>
          ) : null}
        </div>

        {/* 3. Noticia Económica Activa (pulsable para abrir El Diario del Silicio) */}
        <button
          type="button"
          className="hud-power-news-btn"
          aria-label={`Noticia económica activa: ${activeWorldEvent.headline}. Coste eléctrico ${elecMarket.multiplierText} (${elecMarket.percentText}). Toca para abrir el periódico`}
          onClick={() => onOpenNews?.()}
        >
          <div className="hud-power-news-head">
            <span className="hud-power-news-kicker">
              📰 Noticia Económica · {newsKicker}
            </span>
            <span className="hud-power-news-cta">Abrir diario →</span>
          </div>

          <span className="hud-power-news-headline">
            {activeWorldEvent.headline}
          </span>

          <div className="hud-power-news-badges">
            <span
              className={`hud-power-news-chip hud-power-news-chip-${elecMarket.tone}`}
            >
              ⚡ Luz: {elecMarket.multiplierText} ({elecMarket.percentText})
            </span>
            <span
              className={`hud-power-news-chip hud-power-news-chip-${hwMarket.tone}`}
            >
              🛒 Tienda: {hwMarket.multiplierText} ({hwMarket.percentText})
            </span>
            <span className="hud-power-news-chip">
              ⏳ {activeWorldEvent.remainingTicks}t restantes
            </span>
          </div>
          {gameState.upcomingWorldEvent ? (
            <div className="hud-power-forecast-row">
              <span>
                🔮 Previsión en {activeWorldEvent.remainingTicks}t:{' '}
                <strong>{gameState.upcomingWorldEvent.headline}</strong> (Luz{' '}
                {
                  formatMarketMultiplier(
                    gameState.upcomingWorldEvent.electricityMultiplier,
                  ).percentText
                }
                )
              </span>
            </div>
          ) : null}
        </button>

        {/* 4. Estado de SAIs (Baterías) */}
        <div className="hud-card hud-power-card">
          <div className="hud-card-meta">
            <div className="hud-traffic-stage-row">
              <span className="hud-card-title">🔋 Baterías SAI</span>
              <span className={`hud-badge ${upsStatus.badgeClass}`}>
                {upsStatus.label}
              </span>
            </div>

            <div className="hud-traffic-stage-row">
              <span className="hud-card-sub">
                Reserva total: <strong>{upsPct}%</strong>
                {hasUps
                  ? ` (${Math.round(room.upsBatteryWh)} / ${Math.round(room.upsBatteryCapacityWh)} Wh)`
                  : ''}
              </span>
            </div>

            <div className="hud-traffic-bar hud-power-ups-bar" aria-hidden="true">
              <div
                className={`hud-traffic-fill ${upsFillClass}`}
                style={{ width: `${hasUps ? upsPct : 0}%` }}
              />
            </div>

            <span className="hud-card-sub">{upsStatus.detail}</span>
          </div>
          {!hasUps ? (
            <button
              type="button"
              className="hud-btn hud-btn-active"
              onClick={onOpenShop}
            >
              Comprar SAI
            </button>
          ) : null}
        </div>

        {/* 5. Mejora de Acometida */}
        <div className="hud-card hud-power-card hud-grid-upgrade-card">
          <div className="hud-card-meta">
            <div className="hud-traffic-stage-row">
              <span className="hud-card-title">🔌 Mejora de Acometida</span>
              <span className="hud-badge hud-badge-u">
                Actual: {formatKw(currentGridTier.contractedGridWatts)}
              </span>
            </div>

            {nextGridTier ? (
              <>
                <span className="hud-card-title hud-grid-next-name">
                  Siguiente: {nextGridTier.name}
                </span>
                <div className="hud-badge-row">
                  <span className="hud-badge hud-badge-ok">
                    Nueva potencia máxima:{' '}
                    {formatKw(nextGridTier.contractedGridWatts)}
                  </span>
                  <span className="hud-badge hud-badge-warn">
                    Nuevo coste fijo: $
                    {nextGridTier.gridFixedCostPerTick.toFixed(2)}/t
                  </span>
                </div>
                <span className="hud-card-sub">{nextGridTier.description}</span>
                {nextTierTechLocked && nextGridTier.requiredTechId ? (
                  <span className="hud-badge hud-badge-warn">
                    Requiere I+D: {TECH_BY_ID[nextGridTier.requiredTechId].name}
                  </span>
                ) : !canAffordNextTier ? (
                  <span className="hud-badge hud-badge-warn">
                    Fondos insuficientes (necesitas ${nextGridTier.upgradeCost})
                  </span>
                ) : null}
              </>
            ) : (
              <span className="hud-card-sub">
                ✓ Acometida máxima contratada (
                {formatKw(currentGridTier.contractedGridWatts)} · Fijo $
                {currentGridTier.gridFixedCostPerTick.toFixed(2)}/t).
              </span>
            )}
          </div>

          {nextGridTier ? (
            <div className="hud-grid-cta-row">
              {nextTierTechLocked && onOpenTech ? (
                <button
                  type="button"
                  className="hud-btn hud-btn-tech-link"
                  onClick={() => {
                    onClose();
                    onOpenTech();
                  }}
                >
                  <IconResearch size={13} /> Ir a I+D
                </button>
              ) : null}
              <button
                type="button"
                className="hud-btn hud-btn-active hud-grid-contract-btn"
                disabled={!canAffordNextTier || nextTierTechLocked}
                onClick={() =>
                  onDispatch({
                    type: 'UPGRADE_GRID_TIER',
                    tierId: nextGridTier.id,
                  })
                }
              >
                Contratar (${nextGridTier.upgradeCost})
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
