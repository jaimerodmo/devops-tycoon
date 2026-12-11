import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import type { Application } from 'pixi.js';
import { HARDWARE_BY_ID } from '../data/index.ts';
import type { GameState, HardwareInstance } from '../engine/index.ts';

interface Point2D {
  x: number;
  y: number;
}

interface TrafficParticle {
  readonly graphic: Graphics;
  progress: number;
  speed: number;
  routeIndex: number;
  isError: boolean;
}

interface LayoutMetrics {
  readonly width: number;
  readonly height: number;
  readonly isCompact: boolean;
  readonly rackX: number;
  readonly rackY: number;
  readonly rackW: number;
  readonly rackH: number;
  readonly uplinkPos: Point2D;
  readonly acPos: Point2D;
  readonly acW: number;
  readonly acH: number;
}

const MAX_TRAFFIC_PARTICLES = 24;

const COLORS = {
  bg: 0x0f172a,
  grid: 0x1e293b,
  gridAccent: 0x334155,
  rackFrame: 0x111827,
  rackInner: 0x0b1220,
  rackBorder: 0x334155,
  chassisBg: 0x1e293b,
  chassisSelected: 0x38bdf8,
  chassisIncident: 0xef4444,
  chassisBorder: 0x475569,
  computeAccent: 0x38bdf8,
  networkAccent: 0x10b981,
  coolingAccent: 0x60a5fa,
  powerAccent: 0xf59e0b,
  ledGreen: 0x22c55e,
  ledAmber: 0xf59e0b,
  ledRed: 0xef4444,
  ledOff: 0x475569,
  trafficOk: 0x38bdf8,
  trafficErr: 0xef4444,
  cable: 0x22d3ee,
  cableBroken: 0xef4444,
} as const;

function getHardwareAccentColor(category: HardwareInstance['category']): number {
  switch (category) {
    case 'network':
      return COLORS.networkAccent;
    case 'cooling':
      return COLORS.coolingAccent;
    case 'power':
      return COLORS.powerAccent;
    case 'compute':
    default:
      return COLORS.computeAccent;
  }
}

function getLedColors(unit: HardwareInstance, hasIncident: boolean): [number, number, number, number] {
  if (
    unit.status === 'OFFLINE_MANUAL' ||
    unit.status === 'AWAITING_INSTALL' ||
    unit.status === 'INSTALLING'
  ) {
    return [COLORS.ledOff, COLORS.ledOff, COLORS.ledOff, COLORS.ledOff];
  }

  if (unit.status === 'OFFLINE_BROKEN' || unit.status === 'THERMAL_SHUTDOWN') {
    return [COLORS.ledRed, COLORS.ledOff, COLORS.ledOff, COLORS.ledOff];
  }

  const pwr = unit.status === 'REBOOTING' ? COLORS.ledAmber : COLORS.ledGreen;
  const cpu =
    unit.status === 'HUNG'
      ? COLORS.ledAmber
      : unit.status === 'THERMAL_THROTTLED'
        ? COLORS.ledRed
        : unit.ramUsedRatio >= 0.9 || unit.cpuLoadRatio >= 0.85
          ? COLORS.ledAmber
          : COLORS.ledGreen;
  const disk =
    unit.status === 'DISK_FULL'
      ? COLORS.ledRed
      : unit.diskUsedRatio >= 0.85
        ? COLORS.ledAmber
        : COLORS.ledGreen;
  const net =
    unit.status === 'NETWORK_ISOLATED'
      ? COLORS.ledRed
      : hasIncident || unit.dropped503Rps > 0.1
        ? COLORS.ledAmber
        : COLORS.ledGreen;

  return [pwr, cpu, disk, net];
}

function getThermalTint(tempC: number): { color: number; alpha: number; label: string; badgeColor: number } {
  if (tempC >= 45) {
    return { color: 0xef4444, alpha: 0.16, label: 'APAGADO TÉRMICO', badgeColor: 0xef4444 };
  }
  if (tempC >= 36) {
    return { color: 0xef4444, alpha: 0.1, label: 'THROTTLING', badgeColor: 0xf97316 };
  }
  if (tempC >= 28) {
    return { color: 0xf59e0b, alpha: 0.06, label: 'CALIENTE', badgeColor: 0xf59e0b };
  }
  return { color: 0x38bdf8, alpha: 0.03, label: 'ÓPTIMO', badgeColor: 0x22c55e };
}

/**
 * Responsive 2.5D front-view PixiJS scene for Era 1 (Bare Metal) server room.
 * Reuses pooled particles and redraws structural geometry only on state/resize updates
 * to stay cool and 60fps on mobile GPUs.
 */
export class ServerRoomScene {
  private readonly app: Application;
  private readonly onSelectHardware: (id: string | null) => void;

  private readonly root = new Container();
  private readonly backgroundLayer = new Graphics();
  private readonly thermalOverlay = new Graphics();
  private readonly rackLayer = new Graphics();
  private readonly cableLayer = new Graphics();
  private readonly hardwareLayer = new Container();
  private readonly particleLayer = new Container();
  private readonly labelLayer = new Container();

  private readonly particles: TrafficParticle[] = [];
  private readonly titleStyle: TextStyle;
  private readonly labelStyle: TextStyle;
  private readonly monoStyle: TextStyle;
  private readonly smallMonoStyle: TextStyle;

  private state: GameState | null = null;
  private selectedHardwareId: string | null = null;
  private layout: LayoutMetrics;
  private serverTargets: Point2D[] = [];
  private switchTarget: Point2D = { x: 0, y: 0 };
  private animClock = 0;
  private destroyed = false;

  constructor(
    app: Application,
    onSelectHardware: (id: string | null) => void,
  ) {
    this.app = app;
    this.onSelectHardware = onSelectHardware;

    this.titleStyle = new TextStyle({
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      fontSize: 12,
      fontWeight: '700',
      fill: 0x94a3b8,
      letterSpacing: 1,
    });

    this.labelStyle = new TextStyle({
      fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
      fontSize: 12,
      fontWeight: '600',
      fill: 0xf8fafc,
    });

    this.monoStyle = new TextStyle({
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      fontSize: 11,
      fill: 0x94a3b8,
    });

    this.smallMonoStyle = new TextStyle({
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      fontSize: 10,
      fill: 0x64748b,
    });

    this.root.addChild(
      this.backgroundLayer,
      this.thermalOverlay,
      this.rackLayer,
      this.cableLayer,
      this.hardwareLayer,
      this.particleLayer,
      this.labelLayer,
    );

    this.app.stage.addChild(this.root);

    this.layout = this.computeLayout(
      Math.max(1, app.renderer.width),
      Math.max(1, app.renderer.height),
    );

    this.initParticlePool();
    this.app.ticker.add(this.handleTick);
  }

  private initParticlePool(): void {
    for (let i = 0; i < MAX_TRAFFIC_PARTICLES; i++) {
      const graphic = new Graphics();
      graphic.circle(0, 0, 3.2).fill({ color: COLORS.trafficOk });
      graphic.visible = false;
      this.particleLayer.addChild(graphic);
      this.particles.push({
        graphic,
        progress: (i / MAX_TRAFFIC_PARTICLES) % 1,
        speed: 0.35 + (i % 5) * 0.06,
        routeIndex: i,
        isError: false,
      });
    }
  }

  private computeLayout(width: number, height: number): LayoutMetrics {
    const isCompact = width < 700;
    // Leave comfortable safe bands for the top telemetry HUD and bottom action dock
    const topBand = isCompact ? 116 : 84;
    const bottomBand = isCompact ? 92 : 84;
    const usableH = Math.max(220, height - topBand - bottomBand);
    const sidePad = isCompact ? 16 : 36;

    if (isCompact) {
      const rackW = Math.min(352, Math.max(260, width - sidePad * 2));
      const topCardH = 54;
      const gap = 12;
      const rackH = Math.min(480, Math.max(220, usableH - topCardH - gap));
      const totalH = topCardH + gap + rackH;
      const startY = topBand + Math.max(0, (usableH - totalH) * 0.45);
      const rackX = Math.round((width - rackW) / 2);
      const halfW = Math.floor((rackW - 10) / 2);

      return {
        width,
        height,
        isCompact,
        rackX,
        rackY: Math.round(startY + topCardH + gap),
        rackW,
        rackH,
        uplinkPos: { x: rackX + Math.round(halfW / 2), y: Math.round(startY + topCardH) },
        acPos: { x: rackX + halfW + 10, y: Math.round(startY) },
        acW: halfW,
        acH: topCardH,
      };
    }

    const rackW = Math.min(460, Math.max(320, Math.round(width * 0.42)));
    const rackH = Math.min(520, Math.max(300, Math.round(usableH * 0.88)));
    const rackX = Math.round((width - rackW) / 2);
    const rackY = Math.round(topBand + (usableH - rackH) / 2);
    const sideCardW = Math.min(184, Math.max(132, rackX - sidePad * 2));
    const uplinkBoxRight = Math.round(Math.max(sidePad + sideCardW, rackX - 24));

    return {
      width,
      height,
      isCompact,
      rackX,
      rackY,
      rackW,
      rackH,
      uplinkPos: {
        x: uplinkBoxRight,
        y: Math.round(rackY + 72),
      },
      acPos: {
        x: Math.round(rackX + rackW + 24),
        y: Math.round(rackY + 18),
      },
      acW: sideCardW,
      acH: 132,
    };
  }

  public resize(width: number, height: number): void {
    if (this.destroyed || width <= 0 || height <= 0) return;
    this.layout = this.computeLayout(width, height);
    this.redrawAll();
  }

  public updateState(state: GameState, selectedHardwareId: string | null): void {
    if (this.destroyed) return;
    this.state = state;
    this.selectedHardwareId = selectedHardwareId;
    this.redrawAll();
  }

  private redrawAll(): void {
    this.drawBackground();
    this.drawRoomAndRack();
    this.drawHardwareAndLabels();
  }

  private drawBackground(): void {
    const { width, height } = this.layout;
    const g = this.backgroundLayer;
    g.clear();

    g.rect(0, 0, width, height).fill({ color: COLORS.bg });

    // Subtle blueprint grid
    const spacing = this.layout.isCompact ? 28 : 36;
    for (let x = 0; x <= width; x += spacing) {
      g.moveTo(x, 0).lineTo(x, height).stroke({ color: COLORS.grid, width: 1, alpha: 0.55 });
    }
    for (let y = 0; y <= height; y += spacing) {
      g.moveTo(0, y).lineTo(width, y).stroke({ color: COLORS.grid, width: 1, alpha: 0.55 });
    }

    // Technical floor horizon line below the rack
    const floorY = this.layout.rackY + this.layout.rackH + 10;
    g.moveTo(0, floorY)
      .lineTo(width, floorY)
      .stroke({ color: COLORS.gridAccent, width: 1.5, alpha: 0.8 });

    // Thermal ambient room tint
    const thermal = getThermalTint(this.state?.room.temperatureC ?? 22);
    this.thermalOverlay.clear();
    this.thermalOverlay
      .rect(0, 0, width, height)
      .fill({ color: thermal.color, alpha: thermal.alpha });
  }

  private drawRoomAndRack(): void {
    const { rackX, rackY, rackW, rackH, isCompact, uplinkPos, acPos, acW, acH } =
      this.layout;
    const g = this.rackLayer;
    g.clear();

    // Outer 12U Rack Cabinet
    g.roundRect(rackX, rackY, rackW, rackH, 12)
      .fill({ color: COLORS.rackFrame })
      .stroke({ color: COLORS.rackBorder, width: 2 });

    // Inner mounting bay
    const railW = 24;
    const headerH = 26;
    const innerX = rackX + railW;
    const innerY = rackY + headerH;
    const innerW = rackW - railW * 2;
    const innerH = rackH - headerH - 12;

    g.roundRect(innerX, innerY, innerW, innerH, 6)
      .fill({ color: COLORS.rackInner })
      .stroke({ color: 0x1e293b, width: 1 });

    // 12U rack rail tick marks
    const totalU = this.state?.room.maxRackUnits ?? 12;
    const uHeight = innerH / totalU;
    for (let i = 1; i < totalU; i++) {
      const y = innerY + i * uHeight;
      g.moveTo(rackX + 6, y)
        .lineTo(innerX - 4, y)
        .stroke({ color: 0x334155, width: 1 });
      g.moveTo(innerX + innerW + 4, y)
        .lineTo(rackX + rackW - 6, y)
        .stroke({ color: 0x334155, width: 1 });
    }

    // Rack mounting screw holes on side rails
    for (let i = 0; i < totalU; i++) {
      const cy = innerY + i * uHeight + uHeight / 2;
      g.circle(rackX + 12, cy, 2).fill({ color: 0x475569 });
      g.circle(rackX + rackW - 12, cy, 2).fill({ color: 0x475569 });
    }

    // Uplink / Fiber Ingress module
    if (isCompact) {
      const uplinkW = acW;
      const uplinkX = rackX;
      const uplinkY = acPos.y;
      g.roundRect(uplinkX, uplinkY, uplinkW, acH, 10)
        .fill({ color: 0x111827 })
        .stroke({ color: 0x0284c7, width: 1.5 });
    } else {
      const boxW = acW;
      const boxH = 92;
      g.roundRect(uplinkPos.x - boxW, uplinkPos.y - boxH / 2, boxW, boxH, 10)
        .fill({ color: 0x111827 })
        .stroke({ color: 0x0284c7, width: 1.5 });
    }

    // Wall A/C & Room Thermometer panel
    const thermal = getThermalTint(this.state?.room.temperatureC ?? 22);
    g.roundRect(acPos.x, acPos.y, acW, acH, 10)
      .fill({ color: 0x111827 })
      .stroke({ color: thermal.badgeColor, width: 1.5 });
  }

  private drawHardwareAndLabels(): void {
    // Destroy previous dynamic text/chassis nodes cleanly before rebuilding on state/resize change
    for (const child of this.hardwareLayer.removeChildren()) {
      child.destroy({ children: true });
    }
    for (const child of this.labelLayer.removeChildren()) {
      child.destroy({ children: true });
    }
    this.cableLayer.clear();
    this.serverTargets = [];

    const { rackX, rackY, rackW, rackH, isCompact, uplinkPos, acPos, acW } =
      this.layout;
    const state = this.state;

    // Rack header text
    const usedU = state?.room.usedRackUnits ?? 0;
    const maxU = state?.room.maxRackUnits ?? 12;
    const rackHeader = new Text({
      text: `RACK-01 · ${usedU}/${maxU}U · ${Math.round(state?.room.currentPowerWatts ?? 0)}W`,
      style: this.titleStyle,
    });
    rackHeader.position.set(rackX + 14, rackY + 6);
    this.labelLayer.addChild(rackHeader);

    // Uplink label
    const incomingRps = state?.traffic.incomingRps ?? 0;
    const servedRps = state?.traffic.servedRps ?? 0;
    const uplinkTitle = new Text({
      text: 'FIBRA / INGRESS',
      style: this.smallMonoStyle,
    });
    const uplinkMetric = new Text({
      text: `${incomingRps.toFixed(1)} req/s`,
      style: new TextStyle({
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: isCompact ? 13 : 15,
        fontWeight: '700',
        fill: 0x38bdf8,
      }),
    });
    const uplinkSub = new Text({
      text: `OK ${servedRps.toFixed(1)} rps`,
      style: this.smallMonoStyle,
    });

    if (isCompact) {
      uplinkTitle.position.set(rackX + 10, acPos.y + 6);
      uplinkMetric.position.set(rackX + 10, acPos.y + 20);
      uplinkSub.position.set(rackX + 10, acPos.y + 37);
    } else {
      const boxLeft = uplinkPos.x - acW + 12;
      const boxTop = uplinkPos.y - 46;
      uplinkTitle.position.set(boxLeft, boxTop + 10);
      uplinkMetric.position.set(boxLeft, boxTop + 30);
      uplinkSub.position.set(boxLeft, boxTop + 56);
    }
    this.labelLayer.addChild(uplinkTitle, uplinkMetric, uplinkSub);

    // Thermal / AC wall panel labels
    const tempC = state?.room.temperatureC ?? 22;
    const thermal = getThermalTint(tempC);
    const coolingUnits =
      state?.hardware.filter((h) => h.category === 'cooling' && h.status === 'ONLINE')
        .length ?? 0;

    const acTitle = new Text({
      text: isCompact ? `SALA · A/C:${coolingUnits}` : 'CLIMA / SALA',
      style: this.smallMonoStyle,
    });
    const tempText = new Text({
      text: `${tempC.toFixed(1)} °C`,
      style: new TextStyle({
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: isCompact ? 13 : 18,
        fontWeight: '700',
        fill: thermal.badgeColor,
      }),
    });
    const thermalStateText = new Text({
      text: isCompact ? thermal.label : `${thermal.label}\nA/C activos: ${coolingUnits}/2`,
      style: this.smallMonoStyle,
    });

    acTitle.position.set(acPos.x + 10, acPos.y + 6);
    tempText.position.set(acPos.x + 10, acPos.y + (isCompact ? 20 : 28));
    thermalStateText.position.set(acPos.x + 10, acPos.y + (isCompact ? 37 : 60));
    this.labelLayer.addChild(acTitle, tempText, thermalStateText);

    if (!state) return;

    // Sort rack-mounted hardware: network switches at top, compute in middle, power at bottom
    const rackHardware = state.hardware
      .filter((unit) => unit.category !== 'cooling')
      .slice()
      .sort((a, b) => {
        const rank = (cat: HardwareInstance['category']): number => {
          if (cat === 'network') return 0;
          if (cat === 'compute') return 1;
          return 2;
        };
        return rank(a.category) - rank(b.category);
      });

    const incidentHardwareIds = new Set(
      state.activeIncidents
        .map((inc) => inc.targetHardwareId)
        .filter((id): id is string => id !== null),
    );

    const railW = 24;
    const innerX = rackX + railW + 6;
    const innerY = rackY + 32;
    const innerW = rackW - (railW + 6) * 2;
    const innerH = rackH - 46;
    const slotGap = 8;

    // Default switch target at top of rack if no switch exists
    this.switchTarget = { x: innerX + innerW / 2, y: innerY + 24 };

    let cursorY = innerY;

    for (const unit of rackHardware) {
      const itemDef = HARDWARE_BY_ID[unit.hardwareId];
      // Guarantee touch-friendly >= 46px height for each interactive hardware chassis
      const baseHeight = unit.category === 'network' ? 48 : itemDef.rackUnits >= 2 ? 64 : 52;
      const remainingSpace = innerY + innerH - cursorY;
      if (remainingSpace < 42) break;
      const slotH = Math.min(baseHeight, remainingSpace);

      const hasIncident = incidentHardwareIds.has(unit.id);
      const isSelected = unit.id === this.selectedHardwareId;

      const unitContainer = new Container();
      unitContainer.position.set(innerX, cursorY);
      unitContainer.eventMode = 'static';
      unitContainer.cursor = 'pointer';
      unitContainer.on('pointertap', () => {
        this.onSelectHardware(unit.id);
      });

      const chassis = new Graphics();
      const borderColor = isSelected
        ? COLORS.chassisSelected
        : hasIncident
          ? COLORS.chassisIncident
          : COLORS.chassisBorder;
      const borderWidth = isSelected || hasIncident ? 2 : 1;

      chassis
        .roundRect(0, 0, innerW, slotH, 6)
        .fill({ color: COLORS.chassisBg })
        .stroke({ color: borderColor, width: borderWidth });

      // Left category accent stripe
      chassis
        .roundRect(2, 2, 5, slotH - 4, 3)
        .fill({ color: getHardwareAccentColor(unit.category) });

      // Subtle ventilation grill lines on the right
      const grillX = innerW - 58;
      for (let gIdx = 0; gIdx < 4; gIdx++) {
        const gy = 10 + gIdx * 6;
        if (gy < slotH - 8) {
          chassis
            .moveTo(grillX, gy)
            .lineTo(innerW - 12, gy)
            .stroke({ color: 0x334155, width: 1.5 });
        }
      }

      // 4 live status LEDs (PWR, CPU, DISK, NET)
      const leds = getLedColors(unit, hasIncident);
      const ledStartX = innerW - 56;
      const ledY = slotH - 11;
      for (let lIdx = 0; lIdx < leds.length; lIdx++) {
        chassis.circle(ledStartX + lIdx * 13, ledY, 3.3).fill({ color: leds[lIdx] });
      }

      unitContainer.addChild(chassis);

      // Hostname & status/RPS telemetry text
      const nameText = new Text({
        text: unit.hostname,
        style: this.labelStyle,
      });
      nameText.position.set(14, 7);
      unitContainer.addChild(nameText);

      const subtitle =
        unit.category === 'network'
          ? `SWITCH · ${Math.round(state.traffic.routedRps)}/${state.traffic.switchCapacityRps} rps`
          : unit.category === 'compute'
            ? `${unit.servedRps.toFixed(0)}/${unit.effectiveRps.toFixed(0)} rps · D:${Math.round(unit.diskUsedRatio * 100)}%`
            : `${itemDef.name.slice(0, 22)} · ${unit.status}`;

      const subText = new Text({
        text: hasIncident ? `⚠ ${unit.status} · Toca para resolver` : subtitle,
        style: hasIncident
          ? new TextStyle({
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
              fontSize: 10,
              fontWeight: '700',
              fill: 0xfca5a5,
            })
          : this.monoStyle,
      });
      subText.position.set(14, 25);
      unitContainer.addChild(subText);

      this.hardwareLayer.addChild(unitContainer);

      const centerPoint: Point2D = {
        x: innerX + innerW / 2,
        y: cursorY + slotH / 2,
      };
      if (unit.category === 'network') {
        this.switchTarget = { x: innerX + 20, y: cursorY + slotH / 2 };
      } else if (unit.category === 'compute' && unit.status !== 'OFFLINE_MANUAL') {
        this.serverTargets.push(centerPoint);
      }

      cursorY += slotH + slotGap;
    }

    // Render pending deliveries as holographic dashed silhouettes inside free rack space
    for (const delivery of state.pendingDeliveries) {
      const remainingSpace = innerY + innerH - cursorY;
      if (remainingSpace < 38) break;
      const slotH = Math.min(44, remainingSpace);
      const item = HARDWARE_BY_ID[delivery.hardwareId];
      const pct = Math.max(
        0,
        Math.min(1, 1 - delivery.remainingTicks / Math.max(1, delivery.totalDeliveryTicks)),
      );

      const ghost = new Graphics();
      ghost
        .roundRect(innerX, cursorY, innerW, slotH, 6)
        .fill({ color: 0x0ea5e9, alpha: 0.08 })
        .stroke({ color: 0x38bdf8, width: 1.5, alpha: 0.55 });
      ghost
        .roundRect(innerX + 10, cursorY + slotH - 10, (innerW - 20) * pct, 4, 2)
        .fill({ color: 0x38bdf8 });
      this.hardwareLayer.addChild(ghost);

      const ghostLabel = new Text({
        text: `ENVÍO: ${item.name} (${delivery.remainingTicks}t)`,
        style: this.smallMonoStyle,
      });
      ghostLabel.position.set(innerX + 10, cursorY + 8);
      this.labelLayer.addChild(ghostLabel);

      cursorY += slotH + slotGap;
    }

    // Draw uplink → switch → server cable paths
    this.cableLayer
      .moveTo(uplinkPos.x, uplinkPos.y)
      .lineTo(this.switchTarget.x, this.switchTarget.y)
      .stroke({
        color: state.traffic.networkDroppedRps > 0.1 ? COLORS.cableBroken : COLORS.cable,
        width: 2,
        alpha: 0.65,
      });

    for (const target of this.serverTargets) {
      this.cableLayer
        .moveTo(this.switchTarget.x, this.switchTarget.y)
        .lineTo(target.x - innerW * 0.38, target.y)
        .stroke({ color: COLORS.cable, width: 1.5, alpha: 0.35 });
    }
  }

  private readonly handleTick = (): void => {
    if (this.destroyed || !this.state) return;

    const dt = Math.min(0.05, this.app.ticker.deltaMS / 1000);
    this.animClock += dt;

    const { incomingRps, droppedRps } = this.state.traffic;
    const isPaused = this.state.speed === 0 || this.state.status !== 'running';
    const activeCount = Math.min(
      MAX_TRAFFIC_PARTICLES,
      Math.max(4, Math.round(incomingRps / 4)),
    );
    const dropRatio = incomingRps > 0 ? droppedRps / incomingRps : 0;
    const speedFactor = isPaused ? 0.15 : 0.7 + this.state.speed * 0.35;

    const origin = this.layout.uplinkPos;
    const mid = this.switchTarget;
    const targets = this.serverTargets;

    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (i >= activeCount) {
        p.graphic.visible = false;
        continue;
      }

      p.graphic.visible = true;
      p.progress = (p.progress + dt * p.speed * speedFactor) % 1;

      const shouldError = dropRatio > 0.05 && i % Math.max(2, Math.round(1 / dropRatio)) === 0;
      if (p.isError !== shouldError) {
        p.isError = shouldError;
        p.graphic.clear();
        p.graphic
          .circle(0, 0, shouldError ? 3.8 : 3.0)
          .fill({ color: shouldError ? COLORS.trafficErr : COLORS.trafficOk });
      }

      if (p.progress < 0.45 || targets.length === 0) {
        const seg = Math.min(1, p.progress / 0.45);
        p.graphic.position.set(
          origin.x + (mid.x - origin.x) * seg,
          origin.y + (mid.y - origin.y) * seg,
        );
      } else {
        const target = targets[p.routeIndex % targets.length];
        const seg = (p.progress - 0.45) / 0.55;
        const bounceOffset = p.isError ? Math.sin(seg * Math.PI) * -22 : 0;
        p.graphic.position.set(
          mid.x + (target.x - mid.x) * seg,
          mid.y + (target.y - mid.y) * seg + bounceOffset,
        );
      }
    }

    // Subtle breathing alpha on thermal overlay when room is hot
    if (this.state.room.temperatureC >= 36) {
      this.thermalOverlay.alpha = 0.7 + Math.sin(this.animClock * 4) * 0.3;
    } else {
      this.thermalOverlay.alpha = 1;
    }
  };

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.app.ticker.remove(this.handleTick);
    this.root.destroy({ children: true });
  }
}
