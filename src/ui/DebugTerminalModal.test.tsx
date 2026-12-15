import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { INCIDENT_CONFIG } from '../data/index.ts';
import { createInitialState } from '../engine/index.ts';
import type { ActiveIncident, GameState, HardwareInstance } from '../engine/index.ts';
import { DebugTerminalModal } from './DebugTerminalModal.tsx';
import { EquipmentFrontView } from './EquipmentFrontView.tsx';
import { HudOverlay } from './HudOverlay.tsx';
import { RackFrontView } from './RackFrontView.tsx';

function makeIncident(overrides: Partial<ActiveIncident> = {}): ActiveIncident {
  return {
    id: 'inc_101',
    incidentId: 'inc_disk_full_logs',
    targetHardwareId: 'hw_1',
    startedAtTick: 25,
    remainingTicks: null,
    trafficMultiplier: null,
    availabilitySum: 0,
    availabilitySamples: 0,
    watchdogTriggered: false,
    rootCause: 'DISK_FULL',
    isPowerOff: false,
    discoveredClues: [],
    symptomText: 'Caída de RPS detectada',
    ...overrides,
  };
}

function makeStateWithServerAndIncident(params: {
  readonly serverHardwareId: 'hw_tower_recycled' | 'hw_rack_1u' | 'hw_rack_2u_ent';
  readonly hostname: string;
  readonly rackId: string | null;
  readonly status: HardwareInstance['status'];
  readonly incident: ActiveIncident;
}): { readonly state: GameState; readonly server: HardwareInstance } {
  const base = createInitialState();
  const baseCompute = base.hardware.find((h) => h.category === 'compute')!;
  const server: HardwareInstance = {
    ...baseCompute,
    id: 'srv_target_1',
    hardwareId: params.serverHardwareId,
    rackId: params.rackId,
    hostname: params.hostname,
    status: params.status,
  };
  const racks =
    params.rackId !== null
      ? [
          {
            id: params.rackId,
            cabinetId: 'hw_rack_cabinet_5u' as const,
            name: 'Rack R1',
            totalU: 5,
            usedU: params.serverHardwareId === 'hw_rack_2u_ent' ? 2 : 1,
            freeU: params.serverHardwareId === 'hw_rack_2u_ent' ? 3 : 4,
            torCapacityU: 1,
            torUsedU: 0,
            torFreeU: 1,
            torSwitchId: null,
            hasOperationalTor: true,
            payloadCapacityU: 4,
            payloadUsedU: params.serverHardwareId === 'hw_rack_2u_ent' ? 2 : 1,
            payloadFreeU: params.serverHardwareId === 'hw_rack_2u_ent' ? 2 : 3,
            installedHardwareIds: [server.id],
            purchasedAtTick: 0,
            ecoModeActive: false,
          },
        ]
      : base.racks;

  const state: GameState = {
    ...base,
    racks,
    hardware: [...base.hardware.filter((h) => h.id !== baseCompute.id), server],
    activeIncidents: [{ ...params.incident, targetHardwareId: server.id }],
  };
  return { state, server };
}

describe('Blind Incident Alert Banner, >_ Debug Buttons & DebugTerminalModal', () => {
  it('renders blind RPS drop symptom + Ir al nodo without revealing root cause', () => {
    const { state } = makeStateWithServerAndIncident({
      serverHardwareId: 'hw_rack_1u',
      hostname: 'srv-rack1u-03',
      rackId: 'rack_1',
      status: 'DEGRADED',
      incident: makeIncident({
        incidentId: 'inc_disk_full_logs',
        rootCause: 'DISK_FULL',
        isPowerOff: false,
      }),
    });

    const html = renderToStaticMarkup(
      <HudOverlay
        gameState={state}
        selectedHardwareId={null}
        selectedRackId={null}
        authUser={null}
        syncStatus="local"
        lastCloudSaveAt={null}
        onSelectHardware={vi.fn()}
        onSelectRack={vi.fn()}
        onDispatch={vi.fn()}
        onReset={vi.fn()}
        onSignOut={vi.fn()}
        onManualSave={vi.fn()}
      />,
    );

    expect(html).toContain('⚠️ Caída de RPS en srv-rack1u-03');
    expect(html).toContain('Ir al nodo');
    expect(html).not.toContain('DISK_FULL');
    expect(html).not.toContain('DISCO 100%');
  });

  it('renders blind host-down symptom + Ir al nodo when server is powered off', () => {
    const { state } = makeStateWithServerAndIncident({
      serverHardwareId: 'hw_rack_1u',
      hostname: 'srv-rack1u-03',
      rackId: 'rack_1',
      status: 'OFFLINE_FAULT',
      incident: makeIncident({
        incidentId: 'inc_psu_burnout',
        rootCause: 'HARDWARE_FAULT',
        isPowerOff: true,
        symptomText: 'Host inaccesible (0 RPS)',
      }),
    });

    const html = renderToStaticMarkup(
      <HudOverlay
        gameState={state}
        selectedHardwareId={null}
        selectedRackId={null}
        authUser={null}
        syncStatus="local"
        lastCloudSaveAt={null}
        onSelectHardware={vi.fn()}
        onSelectRack={vi.fn()}
        onDispatch={vi.fn()}
        onReset={vi.fn()}
        onSignOut={vi.fn()}
        onManualSave={vi.fn()}
      />,
    );

    expect(html).toContain('🔴 srv-rack1u-03 no responde');
    expect(html).toContain('Ir al nodo');
    expect(html).not.toContain('HARDWARE_FAULT');
    expect(html).not.toContain('PSU');
  });

  it('shows prominent >_ Debug button without legacy FIX/Reparar button on 1U, 2U, and Tower servers with active incidents', () => {
    const onOpenDebug = vi.fn();
    const onDispatch = vi.fn();

    const { state: state1u } = makeStateWithServerAndIncident({
      serverHardwareId: 'hw_rack_1u',
      hostname: 'srv-rack1u-01',
      rackId: 'rack_1',
      status: 'DEGRADED',
      incident: makeIncident({ rootCause: 'OOM', incidentId: 'inc_memory_leak_hang' }),
    });
    const html1u = renderToStaticMarkup(
      <RackFrontView
        gameState={state1u}
        rack={state1u.racks[0]}
        rackIndex={0}
        onSelectRack={vi.fn()}
        onClose={vi.fn()}
        onOpenTech={vi.fn()}
        onOpenDebug={onOpenDebug}
        onDispatch={onDispatch}
      />,
    );
    expect(html1u).toContain('&gt;_ Debug');
    expect(html1u).toContain('DEGRADADO');
    expect(html1u).toContain('Retirar srv-rack1u-01');
    expect(html1u).not.toContain('rfv-act-alert');
    expect(html1u).not.toContain('>FIX<');
    expect(onDispatch).not.toHaveBeenCalled();

    const { state: state2u } = makeStateWithServerAndIncident({
      serverHardwareId: 'hw_rack_2u_ent',
      hostname: 'srv-rack2u-01',
      rackId: 'rack_1',
      status: 'OFFLINE_FAULT',
      incident: makeIncident({
        rootCause: 'HARDWARE_FAULT',
        incidentId: 'inc_psu_burnout',
        isPowerOff: true,
      }),
    });
    const html2u = renderToStaticMarkup(
      <RackFrontView
        gameState={state2u}
        rack={state2u.racks[0]}
        rackIndex={0}
        onSelectRack={vi.fn()}
        onClose={vi.fn()}
        onOpenTech={vi.fn()}
        onOpenDebug={onOpenDebug}
        onDispatch={onDispatch}
      />,
    );
    expect(html2u).toContain('&gt;_ Debug');
    expect(html2u).toContain('SIN RESP.');
    expect(html2u).toContain('Retirar srv-rack2u-01');
    expect(html2u).not.toContain('rfv-act-alert');
    expect(html2u).not.toContain('>FIX<');

    const { state: stateTower, server: tower } = makeStateWithServerAndIncident({
      serverHardwareId: 'hw_tower_recycled',
      hostname: 'tower-01',
      rackId: null,
      status: 'THERMAL_THROTTLED',
      incident: makeIncident({ rootCause: 'OVERHEAT', incidentId: 'inc_overheating' }),
    });
    const htmlTower = renderToStaticMarkup(
      <EquipmentFrontView
        gameState={stateTower}
        unit={tower}
        onSelectHardware={vi.fn()}
        onClose={vi.fn()}
        onOpenDebug={onOpenDebug}
        onDispatch={onDispatch}
      />,
    );
    expect(htmlTower).toContain('&gt;_ Debug');
    expect(htmlTower).toContain('DEGRADADO');
    expect(htmlTower).toContain('Retirar tower-01');
    expect(htmlTower).not.toContain('CALIENTE');
    expect(htmlTower).not.toContain('efv-btn-alert');
    expect(htmlTower).not.toContain('Reparar');
    expect(onDispatch).not.toHaveBeenCalled();
  });

  it('renders DebugTerminalModal CONNECTED state with all 4 commands and 4 repair actions enabled', () => {
    const { state, server } = makeStateWithServerAndIncident({
      serverHardwareId: 'hw_rack_1u',
      hostname: 'srv-rack1u-03',
      rackId: 'rack_1',
      status: 'DEGRADED',
      incident: makeIncident({ id: 'inc_online_1', rootCause: 'OOM', isPowerOff: false }),
    });

    const html = renderToStaticMarkup(
      <DebugTerminalModal
        gameState={state}
        incidentId="inc_online_1"
        hardwareId={server.id}
        fallbackHostname={server.hostname}
        onDispatch={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(html).toContain('ssh root@srv-rack1u-03');
    expect(html).toContain('CONNECTED');
    expect(html).toContain('[ top ]');
    expect(html).toContain('[ df -h ]');
    expect(html).toContain('[ sensors ]');
    expect(html).toContain('[ ipmitool sel ]');
    expect(html).toContain('Purgar Logs');
    expect(html).toContain('Reiniciar / OOM');
    expect(html).toContain('Enfriar CPU');
    expect(html).toContain(`Cambiar Pieza ($${INCIDENT_CONFIG.replacePartMoneyCost})`);
    expect(html).not.toContain('disabled="" aria-label="[ top ]');
  });

  it('renders DebugTerminalModal HOST DOWN state disabling SSH commands while keeping ipmitool sel active', () => {
    const { state, server } = makeStateWithServerAndIncident({
      serverHardwareId: 'hw_rack_1u',
      hostname: 'srv-rack1u-03',
      rackId: 'rack_1',
      status: 'OFFLINE_FAULT',
      incident: makeIncident({
        id: 'inc_down_1',
        incidentId: 'inc_psu_burnout',
        rootCause: 'HARDWARE_FAULT',
        isPowerOff: true,
      }),
    });

    const html = renderToStaticMarkup(
      <DebugTerminalModal
        gameState={state}
        incidentId="inc_down_1"
        hardwareId={server.id}
        fallbackHostname={server.hostname}
        onDispatch={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(html).toContain('ssh root@srv-rack1u-03');
    expect(html).toContain('CONNECTION TIMED OUT (HOST DOWN)');
    expect(html).toContain('disabled="" aria-label="[ top ] no disponible (host apagado)"');
    expect(html).toContain('disabled="" aria-label="[ df -h ] no disponible (host apagado)"');
    expect(html).toContain('disabled="" aria-label="[ sensors ] no disponible (host apagado)"');
    expect(html).toContain('aria-label="Ejecutar [ ipmitool sel ]"');
    expect(html).not.toContain('disabled="" aria-label="Ejecutar [ ipmitool sel ]"');
  });

  it('renders DEGRADADO · 2 fallos indicator in DebugTerminalModal header when server has 2 active incidents', () => {
    const { state, server } = makeStateWithServerAndIncident({
      serverHardwareId: 'hw_rack_1u',
      hostname: 'srv-rack1u-03',
      rackId: 'rack_1',
      status: 'DEGRADED',
      incident: makeIncident({
        id: 'inc_multi_1',
        incidentId: 'inc_memory_leak_hang',
        rootCause: 'OOM',
        isPowerOff: false,
      }),
    });
    const multiState: GameState = {
      ...state,
      activeIncidents: [
        ...state.activeIncidents,
        makeIncident({
          id: 'inc_multi_2',
          incidentId: 'inc_disk_full_logs',
          targetHardwareId: server.id,
          rootCause: 'DISK_FULL',
          isPowerOff: false,
        }),
      ],
    };

    const html = renderToStaticMarkup(
      <DebugTerminalModal
        gameState={multiState}
        incidentId="inc_multi_1"
        hardwareId={server.id}
        fallbackHostname={server.hostname}
        onDispatch={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(html).toContain('DEGRADADO · 2 fallos');
    expect(html).toContain('dbg-conn-warn');
    expect(html).not.toContain('RESOLVED · ONLINE');
  });
});
