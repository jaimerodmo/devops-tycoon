import type { GameState, TelemetrySample } from '../engine/index.ts';
import { IconBolt, IconCash, IconCharts, IconThermo } from './DevOpsIcons.tsx';
import './telemetryCharts.css';

interface TelemetryChartsProps {
  readonly gameState: GameState;
}

interface ChartPoint {
  readonly x: number;
  readonly y: number;
}

const CHART_W = 160;
const CHART_H = 62;
const PAD_X = 6;
const PAD_Y = 7;

function buildSeriesGeometry(
  values: readonly number[],
  minBound: number,
  maxBound: number,
): {
  readonly linePoints: string;
  readonly areaPath: string;
  readonly yForValue: (val: number) => number;
  readonly lastPoint: ChartPoint;
} {
  const safeValues = values.length > 0 ? values : [0];
  const minVal = Math.min(minBound, ...safeValues);
  const maxVal = Math.max(maxBound, ...safeValues);
  const span = Math.max(1e-3, maxVal - minVal);
  const plotW = CHART_W - PAD_X * 2;
  const plotH = CHART_H - PAD_Y * 2;

  const yForValue = (val: number): number => {
    const clamped = Math.max(minVal, Math.min(maxVal, val));
    const ratio = (clamped - minVal) / span;
    return Number((PAD_Y + plotH * (1 - ratio)).toFixed(1));
  };

  const points: ChartPoint[] =
    safeValues.length === 1
      ? [
          { x: PAD_X, y: yForValue(safeValues[0]) },
          { x: CHART_W - PAD_X, y: yForValue(safeValues[0]) },
        ]
      : safeValues.map((val, idx) => ({
          x: Number(
            (PAD_X + (idx / (safeValues.length - 1)) * plotW).toFixed(1),
          ),
          y: yForValue(val),
        }));

  const linePoints = points.map((p) => `${p.x},${p.y}`).join(' ');
  const bottomY = CHART_H - PAD_Y;
  const areaPath =
    `M ${points[0].x} ${bottomY} ` +
    points.map((p) => `L ${p.x} ${p.y}`).join(' ') +
    ` L ${points[points.length - 1].x} ${bottomY} Z`;

  return {
    linePoints,
    areaPath,
    yForValue,
    lastPoint: points[points.length - 1],
  };
}

function resolveSamples(gameState: GameState): readonly TelemetrySample[] {
  if (gameState.telemetryHistory.length > 0) {
    return gameState.telemetryHistory;
  }
  return [
    {
      tick: gameState.tick,
      money: gameState.money,
      watts: gameState.room.currentPowerWatts,
      contractedWatts: gameState.room.contractedGridWatts,
      tempC: gameState.room.temperatureC,
      sla: Math.round(gameState.sla.rollingSla * 1000) / 10,
      servedRps: gameState.traffic.servedRps,
      netIncome: gameState.economy.lastTickNetIncome,
    },
  ];
}

/**
 * Pure inline SVG 4-sparkline telemetry panel (Dinero, Potencia, Temperatura, SLA).
 * Zero external charting libraries; responsive 2x2 grid (1x4 < 360px).
 */
export function TelemetryCharts({ gameState }: TelemetryChartsProps) {
  const samples = resolveSamples(gameState);
  const latest = samples[samples.length - 1];
  const spanTicks =
    samples.length > 1 ? latest.tick - samples[0].tick : gameState.tick;

  // 1. Caja ($)
  const moneyValues = samples.map((s) => s.money);
  const moneyMin = Math.min(0, ...moneyValues) - 100;
  const moneyMax = Math.max(500, ...moneyValues) * 1.08;
  const moneyGeom = buildSeriesGeometry(moneyValues, moneyMin, moneyMax);
  const moneyZeroY = moneyGeom.yForValue(0);
  const moneyPositive = gameState.money >= 0;
  const moneyStroke = moneyPositive ? '#22c55e' : '#ef4444';
  const netTick = gameState.economy.lastTickNetIncome;

  // 2. Potencia (W vs contractedGridWatts)
  const wattValues = samples.map((s) => s.watts);
  const contractedW = Math.max(100, gameState.room.contractedGridWatts);
  const wattMax = Math.max(contractedW * 1.15, ...wattValues);
  const wattGeom = buildSeriesGeometry(wattValues, 0, wattMax);
  const contractedY = wattGeom.yForValue(contractedW);
  const wattOverload = gameState.room.currentPowerWatts > contractedW;
  const wattStroke = wattOverload ? '#ef4444' : '#f59e0b';

  // 3. Temperatura (°C vs 36°C throttling & 45°C shutdown)
  const tempValues = samples.map((s) => s.tempC);
  const tempGeom = buildSeriesGeometry(tempValues, 18, Math.max(48, ...tempValues));
  const throttleY = tempGeom.yForValue(36);
  const shutdownY = tempGeom.yForValue(45);
  const currTemp = gameState.room.temperatureC;
  const tempStroke =
    currTemp >= 45
      ? '#ef4444'
      : currTemp >= 36
        ? '#f97316'
        : currTemp >= 30
          ? '#f59e0b'
          : '#38bdf8';

  // 4. SLA (% vs strictest active contract or 95%)
  const slaValues = samples.map((s) => s.sla);
  const strictestContractSla = gameState.contracts.activeContracts.reduce(
    (max, c) => Math.max(max, c.targetSla * 100),
    95,
  );
  const slaMin = Math.min(80, ...slaValues);
  const slaGeom = buildSeriesGeometry(slaValues, slaMin, 100);
  const slaTargetY = slaGeom.yForValue(strictestContractSla);
  const currSlaPct = gameState.sla.rollingSla * 100;
  const slaStroke =
    currSlaPct >= strictestContractSla
      ? '#22c55e'
      : currSlaPct >= 90
        ? '#f59e0b'
        : '#ef4444';

  return (
    <section
      className="telemetry-charts"
      aria-label="Histórico de telemetría del CPD"
      data-testid="telemetry-charts"
    >
      <div className="telemetry-header-row">
        <span className="telemetry-title">HISTÓRICO EN VIVO</span>
        <span className="telemetry-window">
          {samples.length} muestras · últimos {spanTicks}t
        </span>
      </div>

      <div className="telemetry-grid">
        {/* Card 1: Caja ($) */}
        <article className="telemetry-card" data-chart="money">
          <header className="telemetry-card-head">
            <span className="telemetry-card-label">
              <IconCash size={13} /> Caja
            </span>
            <strong
              className={`telemetry-card-val ${moneyPositive ? 'tone-good' : 'tone-bad'}`}
            >
              ${Math.round(gameState.money).toLocaleString()}
            </strong>
          </header>
          <svg
            viewBox={`0 0 ${CHART_W} ${CHART_H}`}
            className="telemetry-svg"
            role="img"
            aria-label={`Evolución de caja: $${Math.round(gameState.money)}`}
          >
            <line
              x1={PAD_X}
              y1={moneyZeroY}
              x2={CHART_W - PAD_X}
              y2={moneyZeroY}
              stroke="rgba(148,163,184,0.45)"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
            <path d={moneyGeom.areaPath} fill={moneyStroke} fillOpacity="0.14" />
            <polyline
              points={moneyGeom.linePoints}
              fill="none"
              stroke={moneyStroke}
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <circle
              cx={moneyGeom.lastPoint.x}
              cy={moneyGeom.lastPoint.y}
              r="2.8"
              fill={moneyStroke}
            />
          </svg>
          <footer className="telemetry-card-foot">
            <span>Base $0</span>
            <span className={netTick >= 0 ? 'tone-good' : 'tone-bad'}>
              {netTick >= 0 ? '+' : ''}
              ${netTick.toFixed(1)}/t
            </span>
          </footer>
        </article>

        {/* Card 2: Potencia (W) */}
        <article className="telemetry-card" data-chart="power">
          <header className="telemetry-card-head">
            <span className="telemetry-card-label">
              <IconBolt size={13} /> Potencia
            </span>
            <strong
              className={`telemetry-card-val ${wattOverload ? 'tone-bad' : 'tone-warn'}`}
            >
              {Math.round(gameState.room.currentPowerWatts)}W
            </strong>
          </header>
          <svg
            viewBox={`0 0 ${CHART_W} ${CHART_H}`}
            className="telemetry-svg"
            role="img"
            aria-label={`Evolución de potencia: ${Math.round(gameState.room.currentPowerWatts)}W de ${contractedW}W`}
          >
            <line
              x1={PAD_X}
              y1={contractedY}
              x2={CHART_W - PAD_X}
              y2={contractedY}
              stroke="#ef4444"
              strokeOpacity="0.7"
              strokeWidth="1.2"
              strokeDasharray="4 3"
            />
            <path d={wattGeom.areaPath} fill={wattStroke} fillOpacity="0.16" />
            <polyline
              points={wattGeom.linePoints}
              fill="none"
              stroke={wattStroke}
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <circle
              cx={wattGeom.lastPoint.x}
              cy={wattGeom.lastPoint.y}
              r="2.8"
              fill={wattStroke}
            />
          </svg>
          <footer className="telemetry-card-foot">
            <span>Límite {(contractedW / 1000).toFixed(1)}kW</span>
            <span>PUE {gameState.room.pue.toFixed(2)}</span>
          </footer>
        </article>

        {/* Card 3: Temperatura (°C) */}
        <article className="telemetry-card" data-chart="temperature">
          <header className="telemetry-card-head">
            <span className="telemetry-card-label">
              <IconThermo size={13} /> Temp
            </span>
            <strong
              className={`telemetry-card-val ${currTemp >= 36 ? 'tone-bad' : currTemp >= 30 ? 'tone-warn' : 'tone-cool'}`}
            >
              {currTemp.toFixed(1)}°C
            </strong>
          </header>
          <svg
            viewBox={`0 0 ${CHART_W} ${CHART_H}`}
            className="telemetry-svg"
            role="img"
            aria-label={`Evolución térmica: ${currTemp.toFixed(1)} grados`}
          >
            <line
              x1={PAD_X}
              y1={shutdownY}
              x2={CHART_W - PAD_X}
              y2={shutdownY}
              stroke="#ef4444"
              strokeOpacity="0.65"
              strokeWidth="1"
              strokeDasharray="3 2"
            />
            <line
              x1={PAD_X}
              y1={throttleY}
              x2={CHART_W - PAD_X}
              y2={throttleY}
              stroke="#f59e0b"
              strokeOpacity="0.65"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
            <path d={tempGeom.areaPath} fill={tempStroke} fillOpacity="0.15" />
            <polyline
              points={tempGeom.linePoints}
              fill="none"
              stroke={tempStroke}
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <circle
              cx={tempGeom.lastPoint.x}
              cy={tempGeom.lastPoint.y}
              r="2.8"
              fill={tempStroke}
            />
          </svg>
          <footer className="telemetry-card-foot">
            <span>36° Throt</span>
            <span>45° Apagado</span>
          </footer>
        </article>

        {/* Card 4: SLA (%) */}
        <article className="telemetry-card" data-chart="sla">
          <header className="telemetry-card-head">
            <span className="telemetry-card-label">
              <IconCharts size={13} /> SLA
            </span>
            <strong
              className={`telemetry-card-val ${currSlaPct >= strictestContractSla ? 'tone-good' : 'tone-bad'}`}
            >
              {currSlaPct.toFixed(1)}%
            </strong>
          </header>
          <svg
            viewBox={`0 0 ${CHART_W} ${CHART_H}`}
            className="telemetry-svg"
            role="img"
            aria-label={`Evolución de SLA: ${currSlaPct.toFixed(1)} por ciento`}
          >
            <line
              x1={PAD_X}
              y1={slaTargetY}
              x2={CHART_W - PAD_X}
              y2={slaTargetY}
              stroke="#22c55e"
              strokeOpacity="0.65"
              strokeWidth="1"
              strokeDasharray="4 3"
            />
            <path d={slaGeom.areaPath} fill={slaStroke} fillOpacity="0.15" />
            <polyline
              points={slaGeom.linePoints}
              fill="none"
              stroke={slaStroke}
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <circle
              cx={slaGeom.lastPoint.x}
              cy={slaGeom.lastPoint.y}
              r="2.8"
              fill={slaStroke}
            />
          </svg>
          <footer className="telemetry-card-foot">
            <span>Meta {strictestContractSla.toFixed(1)}%</span>
            <span>{Math.round(gameState.traffic.servedRps)} rps</span>
          </footer>
        </article>
      </div>
    </section>
  );
}
