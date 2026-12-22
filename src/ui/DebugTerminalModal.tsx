import { useEffect, useRef, useState } from 'react';
import type { SoundEffectId } from '../audio/index.ts';
import { HARDWARE_BY_ID, INCIDENT_CONFIG } from '../data/index.ts';
import type {
  ActiveIncident,
  DiagnosticCommand,
  GameAction,
  GameState,
  HardwareInstance,
  IncidentFixType,
} from '../engine/index.ts';
import './debugTerminal.css';

export interface DebugTerminalModalProps {
  readonly gameState: GameState;
  readonly incidentId: string;
  readonly hardwareId: string;
  readonly fallbackHostname: string;
  readonly onDispatch: (action: GameAction) => void;
  readonly onClose: () => void;
  readonly onPlaySfx?: (id: SoundEffectId) => void;
}

type ConsoleTone = 'prompt' | 'info' | 'ok' | 'warn' | 'err';

interface ConsoleEntry {
  readonly id: number;
  readonly tone: ConsoleTone;
  readonly command?: string;
  readonly lines: readonly string[];
}

interface PendingInteraction {
  readonly kind: 'cmd' | 'fix';
  readonly commandLabel: string;
  readonly cmd?: DiagnosticCommand;
  readonly fixType?: IncidentFixType;
}

const DIAGNOSTIC_COMMANDS: readonly {
  readonly cmd: DiagnosticCommand;
  readonly label: string;
  readonly cli: string;
  readonly requiresPowerOn: boolean;
}[] = [
  { cmd: 'top', label: '[ top ]', cli: 'top -bn1 | head -n 5', requiresPowerOn: true },
  { cmd: 'df', label: '[ df -h ]', cli: 'df -h /var/log', requiresPowerOn: true },
  { cmd: 'sensors', label: '[ sensors ]', cli: 'sensors', requiresPowerOn: true },
  {
    cmd: 'ipmi',
    label: '[ ipmitool sel ]',
    cli: 'ipmitool sel list | tail -n 2',
    requiresPowerOn: false,
  },
];

const FIX_ACTIONS: readonly {
  readonly fixType: IncidentFixType;
  readonly label: string;
  readonly cli: string;
  readonly cost?: number;
}[] = [
  {
    fixType: 'PURGE_LOGS',
    label: 'Purgar Logs',
    cli: 'rm -rf /var/log/*.old && systemctl reload rsyslog',
  },
  {
    fixType: 'RESTART_OOM',
    label: 'Reiniciar / OOM',
    cli: 'systemctl restart app-worker && sync',
  },
  {
    fixType: 'COOL_SERVER',
    label: 'Enfriar CPU',
    cli: 'cpd-vent --emergency-boost --target=cpu',
  },
  {
    fixType: 'REPLACE_PART',
    label: `Cambiar Pieza ($${INCIDENT_CONFIG.replacePartMoneyCost})`,
    cli: 'hw-swap --replace-faulty-part',
    cost: INCIDENT_CONFIG.replacePartMoneyCost,
  },
];

export function isServerHostDown(
  incident: ActiveIncident | null,
  unit: HardwareInstance | null,
): boolean {
  if (incident?.isPowerOff) return true;
  if (!unit) return false;
  return (
    unit.status === 'OFFLINE_FAULT' ||
    unit.status === 'OFFLINE_BROKEN' ||
    unit.status === 'THERMAL_SHUTDOWN' ||
    unit.status === 'OFFLINE_MANUAL' ||
    unit.status === 'POWER_OUTAGE'
  );
}

function buildDiskBar(pct: number): string {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  const filled = Math.round(clamped / 10);
  return `[${'█'.repeat(filled)}${'░'.repeat(10 - filled)}] ${clamped}%`;
}

function formatDiagnosticLines(
  cmd: DiagnosticCommand,
  rawOutput: string,
  unit: HardwareInstance | null,
  roomTempC: number,
): { readonly lines: readonly string[]; readonly tone: ConsoleTone } {
  const isAlert =
    rawOutput.includes('ALERT:') ||
    rawOutput.includes('HARDWARE_POST_ERROR') ||
    rawOutput.includes('THERMAL_SHUTDOWN') ||
    rawOutput.includes('THERMAL_THROTTLE_WARNING');

  if (cmd === 'top') {
    const cpuMatch = rawOutput.match(/CPU:\s*(\d+)%/);
    const ramMatch = rawOutput.match(/RAM:\s*(\d+)%\s*\(([^)]+)\)/);
    const cpuPct = cpuMatch ? Number(cpuMatch[1]) : Math.round((unit?.cpuLoadRatio ?? 0) * 100);
    const ramPct = ramMatch ? Number(ramMatch[1]) : Math.round((unit?.ramUsedRatio ?? 0) * 100);
    const ramDetail = ramMatch ? ramMatch[2] : `${ramPct}%`;
    const statusLine = isAlert
      ? '⚠ ALERT: OOM / memory leak thrashing detected'
      : '✓ OK: Memory usage nominal';

    return {
      tone: isAlert ? 'err' : 'ok',
      lines: [
        'PID  USER  %CPU %MEM CMD',
        `412  app   ${String(cpuPct).padStart(3, ' ')}% ${String(ramPct).padStart(3, ' ')}% worker-svc`,
        ' 89  root    2%   1% systemd-journald',
        `MEM: ${ramDetail} (${ramPct}%)`,
        statusLine,
      ],
    };
  }

  if (cmd === 'df') {
    const dfMatch = rawOutput.match(/\/var\/log:\s*(\d+)%\s*\(([^)]+)\)/);
    const diskPct = dfMatch ? Number(dfMatch[1]) : Math.round((unit?.diskUsedRatio ?? 0) * 100);
    const spec = unit ? HARDWARE_BY_ID[unit.hardwareId] : null;
    const totalGb = spec?.specs.kind === 'compute' ? spec.specs.diskGb : 0;
    const usedDetail = dfMatch
      ? dfMatch[2]
      : `${(unit?.diskUsedGb ?? 0).toFixed(1)}/${totalGb} GB`;
    const statusLine = isAlert
      ? '⚠ ALERT: /var/log 100% ENOSPC (disk full)'
      : '✓ OK: Filesystem /var/log nominal';

    return {
      tone: isAlert ? 'err' : 'ok',
      lines: [
        'FILESYSTEM   USED/SIZE      MOUNT',
        `/dev/sda1    ${usedDetail.padEnd(14, ' ')} /var/log`,
        `USE: ${buildDiskBar(diskPct)}`,
        statusLine,
      ],
    };
  }

  if (cmd === 'sensors') {
    const roomMatch = rawOutput.match(/Room:\s*([0-9.]+)/);
    const cpuMatch = rawOutput.match(/CPU:\s*([0-9.]+)/);
    const parsedRoom = roomMatch ? roomMatch[1] : roomTempC.toFixed(1);
    const parsedCpu = cpuMatch ? cpuMatch[1] : (roomTempC + 24).toFixed(1);
    const statusLine = isAlert
      ? '⚠ ALERT: Thermal throttling active'
      : '✓ OK: CPU thermal sensors nominal';

    return {
      tone: isAlert ? 'err' : 'ok',
      lines: [
        'coretemp-isa-0000',
        `Room Ambient : +${parsedRoom}°C`,
        `CPU Package  : +${parsedCpu}°C (crit +88.0°C)`,
        statusLine,
      ],
    };
  }

  // ipmitool sel
  const powerMatch = rawOutput.match(/Power:\s*(\w+)/);
  const bmcMatch = rawOutput.match(/BMC Event:\s*(.+)$/);
  const powerStr = powerMatch ? powerMatch[1] : 'UNKNOWN';
  const bmcStr = bmcMatch ? bmcMatch[1] : rawOutput;

  return {
    tone: isAlert ? 'err' : 'warn',
    lines: [
      `01 | Chassis Power | ${powerStr}`,
      `02 | BMC SEL Event | ${bmcStr}`,
    ],
  };
}

export function DebugTerminalModal({
  gameState,
  incidentId,
  hardwareId,
  fallbackHostname,
  onDispatch,
  onClose,
  onPlaySfx,
}: DebugTerminalModalProps) {
  const nodeIncidents = gameState.activeIncidents.filter(
    (inc) => inc.targetHardwareId === hardwareId && inc.rootCause !== null,
  );
  const incident =
    nodeIncidents.find((inc) => inc.id === incidentId) ??
    nodeIncidents[0] ??
    gameState.activeIncidents.find((inc) => inc.id === incidentId) ??
    null;
  const activeIncidentId = incident?.id ?? incidentId;
  const targetUnit =
    gameState.hardware.find((h) => h.id === hardwareId) ?? null;
  const hostname = targetUnit?.hostname ?? fallbackHostname;
  const hostDown =
    nodeIncidents.some((inc) => isServerHostDown(inc, targetUnit)) ||
    isServerHostDown(incident, targetUnit);
  const engineerLockedOut = gameState.engineer.lockoutRemainingTicks > 0;

  const entryIdRef = useRef(1);
  const pendingRef = useRef<PendingInteraction | null>(null);
  const lastProcessedResultRef = useRef(gameState.lastActionResult);
  const outputEndRef = useRef<HTMLDivElement | null>(null);

  const [resolvedExternally, setResolvedExternally] = useState(false);
  const [resolvedByFix, setResolvedByFix] = useState(false);
  const [entries, setEntries] = useState<readonly ConsoleEntry[]>(() => {
    const initialLines = hostDown
      ? [
          `ssh: connect to host ${hostname} port 22: Connection timed out`,
          'HOST DOWN — SSH no responde. Usa [ ipmitool sel ] (out-of-band BMC).',
        ]
      : [
          `Connected to ${hostname} (${
            gameState.currentEra === 1
              ? 'Era 1 · Bare Metal Linux 5.15'
              : gameState.currentEra === 2
                ? 'Era 2 · Hypervisor KVM / Virtualización'
                : gameState.currentEra === 3
                  ? 'Era 3 · Kubernetes Worker Node'
                  : 'Era 4 · GitOps Immutable Host'
          })`,
          `[ALERTA] ${incident?.symptomText ?? 'Anomalía detectada'} — ejecuta diagnósticos.`,
        ];
    return [
      {
        id: 1,
        tone: hostDown ? 'err' : 'info',
        command: `ssh root@${hostname}`,
        lines: initialLines,
      },
    ];
  });

  // Process engine ActionResult immediately after dispatching RUN_DIAGNOSTIC_CMD or APPLY_INCIDENT_FIX
  useEffect(() => {
    const result = gameState.lastActionResult;
    if (result === null || result === lastProcessedResultRef.current) {
      return;
    }
    lastProcessedResultRef.current = result;

    if (
      result.actionType !== 'RUN_DIAGNOSTIC_CMD' &&
      result.actionType !== 'APPLY_INCIDENT_FIX'
    ) {
      return;
    }

    const pending = pendingRef.current;
    pendingRef.current = null;
    const nextId = ++entryIdRef.current;

    if (result.actionType === 'RUN_DIAGNOSTIC_CMD') {
      const cmd = pending?.cmd ?? 'ipmi';
      const cmdLabel = pending?.commandLabel ?? cmd;
      if (!result.accepted) {
        const msg =
          result.terminalOutput ??
          result.reason ??
          'Error ejecutando comando de diagnóstico.';
        setEntries((prev) => [
          ...prev,
          {
            id: nextId,
            tone: 'err',
            command: cmdLabel,
            lines: [`✗ ${msg}`],
          },
        ]);
        return;
      }

      const raw = result.terminalOutput ?? '';
      const formatted = formatDiagnosticLines(
        cmd,
        raw,
        targetUnit,
        gameState.room.temperatureC,
      );
      setEntries((prev) => [
        ...prev,
        {
          id: nextId,
          tone: formatted.tone,
          command: cmdLabel,
          lines: formatted.lines,
        },
      ]);
      return;
    }

    // APPLY_INCIDENT_FIX feedback
    const fixLabel = pending?.commandLabel ?? 'apply-fix';
    if (result.accepted) {
      const hasRemainingOnNode = gameState.activeIncidents.some(
        (inc) => inc.targetHardwareId === hardwareId && inc.rootCause !== null,
      );
      if (hasRemainingOnNode) {
        const warnText =
          result.terminalOutput ??
          `⚠️ Incidencia solventada, pero ${hostname} sigue DEGRADADO: quedan otras incidencias activas.`;
        setEntries((prev) => [
          ...prev,
          {
            id: nextId,
            tone: 'warn',
            command: fixLabel,
            lines: [warnText],
          },
        ]);
      } else {
        setResolvedByFix(true);
        const okText =
          result.terminalOutput ??
          `✓ Incidente resuelto. ${hostname} vuelve a ONLINE.`;
        setEntries((prev) => [
          ...prev,
          {
            id: nextId,
            tone: 'ok',
            command: fixLabel,
            lines: [`✓ ${okText}`],
          },
        ]);
      }
    } else {
      const errText =
        result.terminalOutput ??
        result.reason ??
        'Fix incorrecto: revisa los comandos de diagnóstico.';
      setEntries((prev) => [
        ...prev,
        {
          id: nextId,
          tone: 'err',
          command: fixLabel,
          lines: [`✗ ${errText}`],
        },
      ]);
    }
  }, [
    gameState.activeIncidents,
    gameState.lastActionResult,
    gameState.room.temperatureC,
    hardwareId,
    hostname,
    targetUnit,
  ]);

  // Detect if all incidents on this node cleared externally (e.g. target hardware was sold/removed)
  useEffect(() => {
    if (
      nodeIncidents.length === 0 &&
      incident === null &&
      !resolvedByFix &&
      !resolvedExternally
    ) {
      setResolvedExternally(true);
      const nextId = ++entryIdRef.current;
      setEntries((prev) => [
        ...prev,
        {
          id: nextId,
          tone: 'ok',
          lines: [
            `[INFO] Incidente en ${hostname} resuelto — el nodo vuelve a estado operativo.`,
          ],
        },
      ]);
    }
  }, [
    incident,
    nodeIncidents.length,
    resolvedByFix,
    resolvedExternally,
    hostname,
  ]);

  // Auto-scroll console log to latest line
  useEffect(() => {
    outputEndRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'end' });
  }, [entries.length]);

  const isResolved =
    nodeIncidents.length === 0 &&
    (incident === null || resolvedByFix || resolvedExternally);
  const discoveredClues =
    nodeIncidents.length > 0
      ? Array.from(new Set(nodeIncidents.flatMap((inc) => inc.discoveredClues)))
      : (incident?.discoveredClues ?? []);

  const handleRunCmd = (cmd: DiagnosticCommand, cli: string): void => {
    if (isResolved || engineerLockedOut) return;
    onPlaySfx?.('ssh_key');
    pendingRef.current = {
      kind: 'cmd',
      commandLabel: cli,
      cmd,
    };
    onDispatch({
      type: 'RUN_DIAGNOSTIC_CMD',
      incidentId: activeIncidentId,
      cmd,
    });
  };

  const handleApplyFix = (fixType: IncidentFixType, cli: string): void => {
    if (isResolved || engineerLockedOut) return;
    onPlaySfx?.('ssh_key');
    pendingRef.current = {
      kind: 'fix',
      commandLabel: cli,
      fixType,
    };
    onDispatch({
      type: 'APPLY_INCIDENT_FIX',
      incidentId: activeIncidentId,
      fixType,
    });
  };

  return (
    <section
      className="dbg-modal"
      role="dialog"
      aria-label={`Terminal de diagnóstico ssh root@${hostname}`}
    >
      {/* CRT / DevOps Monitor Header */}
      <header className="dbg-header">
        <div className="dbg-header-title-wrap">
          <div className="dbg-ssh-row">
            <span className="dbg-prompt-icon" aria-hidden="true">
              &gt;_
            </span>
            <span className="dbg-ssh-target">ssh root@{hostname}</span>
          </div>
          <span
            className={`dbg-conn-badge ${
              isResolved
                ? 'dbg-conn-ok'
                : hostDown
                  ? 'dbg-conn-down'
                  : nodeIncidents.length > 1
                    ? 'dbg-conn-warn'
                    : 'dbg-conn-ok'
            }`}
          >
            <span className="dbg-conn-dot" aria-hidden="true" />
            {isResolved
              ? 'RESOLVED · ONLINE'
              : hostDown
                ? nodeIncidents.length > 1
                  ? `HOST DOWN · ${nodeIncidents.length} fallos`
                  : 'CONNECTION TIMED OUT (HOST DOWN)'
                : nodeIncidents.length > 1
                  ? `DEGRADADO · ${nodeIncidents.length} fallos`
                  : 'CONNECTED'}
          </span>
        </div>

        <button
          type="button"
          className="dbg-close-btn"
          aria-label="Cerrar terminal de diagnóstico"
          onClick={onClose}
        >
          ✕
        </button>
      </header>

      {/* Scrollable Terminal Output Screen */}
      <div
        className="dbg-screen"
        role="log"
        aria-live="polite"
        aria-label="Salida de consola de diagnóstico"
      >
        {entries.map((entry) => (
          <div key={entry.id} className="dbg-entry">
            {entry.command ? (
              <div className="dbg-cmd-echo">
                <span className="dbg-cmd-prefix">root@devops:~$</span>{' '}
                <span>{entry.command}</span>
              </div>
            ) : null}
            <div className={`dbg-entry-lines dbg-tone-${entry.tone}`}>
              {entry.lines.map((line, idx) => (
                <div key={idx} className="dbg-line">
                  {line}
                </div>
              ))}
            </div>
          </div>
        ))}
        {engineerLockedOut ? (
          <div className="dbg-entry">
            <div className="dbg-entry-lines dbg-tone-warn">
              <div className="dbg-line">
                ⚠ Ingeniero en burnout lockout ({gameState.engineer.lockoutRemainingTicks}t). Espera para operar.
              </div>
            </div>
          </div>
        ) : null}
        <div ref={outputEndRef} />
      </div>

      {/* Tactile Controls Area: Diagnostic Commands + Repair Actions */}
      {isResolved ? (
        <div className="dbg-resolved-footer">
          <button
            type="button"
            className="dbg-done-btn"
            onClick={onClose}
          >
            ✓ Volver al CPD
          </button>
        </div>
      ) : (
        <div className="dbg-controls">
          <div className="dbg-section-label">DIAGNÓSTICO</div>
          <div
            className="dbg-cmd-grid"
            role="group"
            aria-label="Comandos de diagnóstico"
          >
            {DIAGNOSTIC_COMMANDS.map((item) => {
              const disabledByHost = item.requiresPowerOn && hostDown;
              const disabled = disabledByHost || engineerLockedOut;
              const alreadyRan = discoveredClues.includes(item.cmd);

              return (
                <button
                  key={item.cmd}
                  type="button"
                  className={`dbg-cmd-btn ${
                    item.cmd === 'ipmi' ? 'dbg-cmd-btn-ipmi' : ''
                  } ${alreadyRan ? 'dbg-cmd-btn-ran' : ''}`}
                  disabled={disabled}
                  aria-label={
                    disabledByHost
                      ? `${item.label} no disponible (host apagado)`
                      : `Ejecutar ${item.label}`
                  }
                  onClick={() => handleRunCmd(item.cmd, item.cli)}
                >
                  <span>{item.label}</span>
                  {alreadyRan ? (
                    <span className="dbg-ran-dot" aria-hidden="true">
                      ✓
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          <div className="dbg-section-label">ACCIONES DE REPARACIÓN</div>
          <div
            className="dbg-fix-grid"
            role="group"
            aria-label="Acciones de reparación"
          >
            {FIX_ACTIONS.map((fix) => {
              const cannotAfford =
                fix.cost !== undefined && gameState.money < fix.cost;
              const disabled = engineerLockedOut || cannotAfford;
              return (
                <button
                  key={fix.fixType}
                  type="button"
                  className={`dbg-fix-btn ${
                    fix.fixType === 'REPLACE_PART' ? 'dbg-fix-btn-cost' : ''
                  }`}
                  disabled={disabled}
                  aria-label={
                    cannotAfford
                      ? `${fix.label} — fondos insuficientes`
                      : `Aplicar reparación: ${fix.label}`
                  }
                  onClick={() => handleApplyFix(fix.fixType, fix.cli)}
                >
                  {fix.label}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
