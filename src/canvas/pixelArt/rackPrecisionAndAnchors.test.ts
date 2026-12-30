import { describe, expect, it } from 'vitest';
import {
  CANONICAL_WING_UNLOCK_ORDER,
  HARDWARE_BY_ID,
} from '../../data/index.ts';
import type { HardwareId, OverclockTier } from '../../data/index.ts';
import type {
  HardwareInstance,
  HardwareStatus,
  RackCabinetInstance,
} from '../../engine/index.ts';
import {
  computeAdjacentRackFlankGapPx,
  FIREWALL_ROOF_ELEVATION,
  getCampusLayout,
  getRoofGrommetAnchor,
  HALF_TILE_H,
  HALF_TILE_W,
  isoToScreen,
  OVERHEAD_TRAY_CONFIG,
  RACK_CABINET_HEIGHT,
} from '../isoMath.ts';
import { computeRackSlotOccupancy } from '../hardwareSprites.ts';
import {
  buildRackCabinet5uShellBuffer,
  buildRackModuleFaceplateBuffer,
  RACK_BAY_LOCAL_X,
  RACK_BAY_TOP_LOCAL_Y,
  RACK_BAY_WIDTH,
  RACK_MODULE_ISO_RISE,
  RACK_SHELL_BASE_CX,
  RACK_SHELL_BASE_CY,
  RACK_SHELL_HALF_H,
  RACK_SHELL_HALF_W,
  RACK_SLOT_PITCH_PX,
} from './hardwareBakery.ts';
import { rgbaToHex } from './pixelBuffer.ts';
import {
  DROP_CHUTE_GROMMET_Y,
  RISER_GROMMET_Y,
} from './roomBakery.ts';

function makeUnit(
  id: string,
  hardwareId: HardwareId,
  rackId: string,
  opts: {
    status?: HardwareStatus;
    isPoweredOn?: boolean;
    overclockTier?: OverclockTier;
  } = {},
): HardwareInstance {
  const spec = HARDWARE_BY_ID[hardwareId];
  return {
    id,
    hardwareId,
    category: spec.category,
    rackId,
    hostname: id,
    status: opts.status ?? 'ONLINE',
    purchasedAtTick: 1,
    installedAtTick: 2,
    uptimeTicks: 100,
    diskUsedGb: 0,
    diskUsedRatio: 0,
    ramUsedRatio: 0.4,
    memoryLeakRatio: 0,
    cpuLoadRatio: 0.5,
    effectiveRps: 100,
    servedRps: 100,
    dropped503Rps: 0,
    rebootRemainingTicks: 0,
    diskWarningLogged: false,
    ramWarningLogged: false,
    maintenanceCooldownRemaining: 0,
    maintenanceBoostRemainingTicks: 0,
    batteryWh: 0,
    batteryChargeRatio: 0,
    filterHealth: 1,
    turboMode: false,
    isPoweredOn: opts.isPoweredOn ?? true,
    overclockTier: opts.overclockTier ?? 0,
    powerToggleCooldownRemaining: 0,
  };
}

function makeRack(
  id: string,
  torSwitchId: string | null,
  installedHardwareIds: readonly string[],
  payloadUsedU: number,
): RackCabinetInstance {
  const torUsedU = torSwitchId ? 1 : 0;
  return {
    id,
    cabinetId: 'hw_rack_cabinet_5u',
    name: id,
    totalU: 10,
    usedU: torUsedU + payloadUsedU,
    freeU: Math.max(0, 10 - torUsedU - payloadUsedU),
    torCapacityU: 1,
    torUsedU,
    torFreeU: 1 - torUsedU,
    torSwitchId,
    hasOperationalTor: torSwitchId !== null,
    payloadCapacityU: 9,
    payloadUsedU,
    payloadFreeU: Math.max(0, 9 - payloadUsedU),
    installedHardwareIds,
    purchasedAtTick: 1,
    ecoModeActive: false,
  };
}

describe('Visual v3 Precision — Flush Racks, Empty/1U/2U Slots, Roof Anchors & Sprite Sharpness', () => {
  it('places adjacent racks flush side-by-side (0px lateral flank gap) in every wing while keeping 2-tile cold aisles', () => {
    expect(RACK_SHELL_HALF_W).toBe(HALF_TILE_W);
    expect(RACK_SHELL_HALF_H).toBe(HALF_TILE_H);

    const layout = getCampusLayout(CANONICAL_WING_UNLOCK_ORDER);
    expect(layout.aisleClusters).toHaveLength(4);

    for (const cluster of layout.aisleClusters) {
      // Wide 2-tile cold aisle preserved between facing rows
      expect(cluster.frontRowGx - cluster.backRowGx).toBe(3);

      const backSlots = cluster.backRowSlotIds
        .map((id) => layout.rackSlots.find((s) => s.id === id)!)
        .sort((a, b) => a.gy - b.gy);
      const frontSlots = cluster.frontRowSlotIds
        .map((id) => layout.rackSlots.find((s) => s.id === id)!)
        .sort((a, b) => a.gy - b.gy);

      for (const row of [backSlots, frontSlots]) {
        for (let i = 0; i < row.length - 1; i++) {
          const gap = computeAdjacentRackFlankGapPx(row[i], row[i + 1]);
          expect(gap).toBe(0);
        }
      }
    }

    // Zero-Shift invariant: core rack coordinates identical before & after unlocking all wings
    const coreOnly = getCampusLayout(['wing_core']);
    for (const slot of coreOnly.rackSlots) {
      const expanded = layout.rackSlots.find((s) => s.id === slot.id);
      expect(expanded).toBeDefined();
      expect(expanded!.gx).toBe(slot.gx);
      expect(expanded!.gy).toBe(slot.gy);
    }
  });

  it('computes dynamic roof grommet anchors with 0px gap for racks, firewalls, and custom spriteMetrics', () => {
    const layout = getCampusLayout(['wing_core']);

    for (const slot of layout.rackSlots) {
      const anchor = getRoofGrommetAnchor({ kind: 'rack10u', gx: slot.gx, gy: slot.gy });
      const expectedRoof = isoToScreen(
        slot.gx + OVERHEAD_TRAY_CONFIG.rowGxOffset,
        slot.gy,
        RACK_CABINET_HEIGHT,
      );
      expect(Math.hypot(anchor.roofPoint.x - expectedRoof.x, anchor.roofPoint.y - expectedRoof.y)).toBe(0);
      expect(anchor.verticalSpanPx).toBe(OVERHEAD_TRAY_CONFIG.rackTrayElevation - RACK_CABINET_HEIGHT);
      expect(anchor.verticalSpanPx).toBe(DROP_CHUTE_GROMMET_Y - 1);
      expect(anchor.trayAttachPoint.y).toBeLessThan(anchor.roofPoint.y);
    }

    for (const fw of layout.networkSlots) {
      const anchor = getRoofGrommetAnchor({ kind: 'firewall_edge', gx: fw.gx, gy: fw.gy });
      const expectedRoof = isoToScreen(fw.gx, fw.gy, FIREWALL_ROOF_ELEVATION);
      expect(Math.hypot(anchor.roofPoint.x - expectedRoof.x, anchor.roofPoint.y - expectedRoof.y)).toBe(0);
      expect(anchor.verticalSpanPx).toBe(OVERHEAD_TRAY_CONFIG.rackTrayElevation - FIREWALL_ROOF_ELEVATION);
      expect(anchor.verticalSpanPx).toBe(RISER_GROMMET_Y - 1);
      expect(anchor.trayAttachPoint.y).toBeLessThan(anchor.roofPoint.y);
    }

    // Custom spriteMetrics dynamically shift roof landing elevation without hardcoded constants
    const customAnchor = getRoofGrommetAnchor({
      kind: 'firewall_edge',
      gx: 0,
      gy: 1,
      spriteMetrics: {
        spriteHeight: 80,
        anchorY: 70,
        roofCenterPxFromTop: 10,
        roofOffsetX: 3,
      },
    });
    expect(customAnchor.roofElevation).toBe(60);
    expect(customAnchor.verticalSpanPx).toBe(OVERHEAD_TRAY_CONFIG.rackTrayElevation - 60);
  });

  it('renders visibly empty 10U rack shell (zero LEDs) and maps exact 1U vs 2U slot occupancy & states', () => {
    const emptyShell = buildRackCabinet5uShellBuffer('normal');
    const bayX0 = RACK_SHELL_BASE_CX + RACK_BAY_LOCAL_X;
    const bayY0 = RACK_SHELL_BASE_CY + RACK_BAY_TOP_LOCAL_Y;
    const ledHexes = new Set([0x22c55e, 0x4ade80, 0x38bdf8, 0xef4444, 0xfbbf24, 0xff5252]);

    let ledPixelsInEmptyBay = 0;
    for (let u = 0; u < RACK_BAY_WIDTH; u++) {
      const dy = -Math.floor((u + 1) / 2);
      for (let v = 0; v < RACK_SLOT_PITCH_PX * 10; v++) {
        const px = emptyShell.getPixel(bayX0 + u, bayY0 + dy + v);
        if (((px >>> 24) & 0xff) > 0 && ledHexes.has(rgbaToHex(px))) {
          ledPixelsInEmptyBay += 1;
        }
      }
    }
    expect(ledPixelsInEmptyBay).toBe(0);

    // 1U vs 2U exact pixel heights
    const fp1u = buildRackModuleFaceplateBuffer('rack_1u', 'on');
    const fp2u = buildRackModuleFaceplateBuffer('rack_2u_ent', 'on');
    expect(fp1u.width).toBe(RACK_BAY_WIDTH);
    expect(fp2u.width).toBe(RACK_BAY_WIDTH);
    expect(fp1u.height).toBe(RACK_MODULE_ISO_RISE + RACK_SLOT_PITCH_PX); // 18px (5px fascia)
    expect(fp2u.height).toBe(RACK_MODULE_ISO_RISE + RACK_SLOT_PITCH_PX * 2); // 23px (10px fascia)

    // 0/10U empty rack
    const occ0 = computeRackSlotOccupancy(makeRack('r1', null, [], 0), []);
    expect(occ0.occupiedSlots).toHaveLength(0);
    expect(occ0.emptySlotIndices).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(occ0.occupiedU).toBe(0);

    // 2x 1U rack
    const r2Units = [makeUnit('u1', 'hw_rack_1u', 'r2'), makeUnit('u2', 'hw_rack_1u', 'r2')];
    const occ2 = computeRackSlotOccupancy(makeRack('r2', null, ['u1', 'u2'], 2), r2Units);
    expect(occ2.occupiedSlots.map((s) => ({ slot: s.slotIndex, span: s.spanU }))).toEqual([
      { slot: 1, span: 1 },
      { slot: 2, span: 1 },
    ]);
    expect(occ2.occupiedU).toBe(2);
    expect(occ2.emptySlotIndices).toEqual([0, 3, 4, 5, 6, 7, 8, 9]);

    // 2x 2U + 1x 1U rack
    const r3Units = [
      makeUnit('a', 'hw_rack_2u_ent', 'r3'),
      makeUnit('b', 'hw_rack_2u_ent', 'r3'),
      makeUnit('c', 'hw_rack_1u', 'r3'),
    ];
    const occ3 = computeRackSlotOccupancy(makeRack('r3', null, ['a', 'b', 'c'], 5), r3Units);
    expect(occ3.occupiedSlots.map((s) => ({ slot: s.slotIndex, span: s.spanU }))).toEqual([
      { slot: 1, span: 2 },
      { slot: 3, span: 2 },
      { slot: 5, span: 1 },
    ]);
    expect(occ3.occupiedU).toBe(5);
    expect(occ3.emptySlotIndices).toEqual([0, 6, 7, 8, 9]);

    // 10/10U full rack with ON / OC1 / OC2 / OFF / FAULT
    const r4Units = [
      makeUnit('tor', 'hw_switch_gigabit', 'r4'),
      makeUnit('db', 'hw_rack_2u_ent', 'r4'),
      makeUnit('bl', 'hw_blade_hypervisor', 'r4', { overclockTier: 1 }),
      makeUnit('k8', 'hw_k8s_worker_node', 'r4', { overclockTier: 2 }),
      makeUnit('off', 'hw_rack_1u', 'r4', { status: 'OFFLINE_MANUAL', isPoweredOn: false }),
      makeUnit('err', 'hw_rack_1u', 'r4', { status: 'DISK_FULL' }),
      makeUnit('on', 'hw_rack_1u', 'r4'),
    ];
    const occ4 = computeRackSlotOccupancy(
      makeRack('r4', 'tor', ['tor', 'db', 'bl', 'k8', 'off', 'err', 'on'], 9),
      r4Units,
    );
    expect(occ4.occupiedU).toBe(10);
    expect(occ4.emptySlotIndices).toEqual([]);
    expect(occ4.occupiedSlots.map((s) => s.state)).toEqual([
      'on',
      'on',
      'oc1',
      'oc2',
      'off',
      'fault',
      'on',
    ]);
  });

  it('enforces binary alpha (0 semi-transparent pixels) and crisp quantized palette on all external PNG sprites', async () => {
    const cpMod = (await import(/* @vite-ignore */ 'node:' + 'child_process')) as {
      readonly execFileSync: (
        file: string,
        args: readonly string[],
        options: { readonly encoding: 'utf8' },
      ) => string;
    };
    const out = cpMod.execFileSync(
      'python3',
      [
        '-c',
        `
import os, json
from PIL import Image
d = 'public/assets/sprites'
report = []
for f in sorted(os.listdir(d)):
    if not f.endswith('.png'):
        continue
    im = Image.open(os.path.join(d, f)).convert('RGBA')
    px = list(im.getdata())
    semi = sum(1 for r,g,b,a in px if 0 < a < 255)
    colors = len(set((r,g,b) for r,g,b,a in px if a > 0))
    report.append({'file': f, 'semi': semi, 'colors': colors})
print(json.dumps(report))
`,
      ],
      { encoding: 'utf8' },
    );
    const report = JSON.parse(out) as readonly { file: string; semi: number; colors: number }[];
    expect(report.length).toBeGreaterThanOrEqual(10);
    for (const entry of report) {
      expect(entry.semi, `Semi-alpha pixels found in ${entry.file}`).toBe(0);
      expect(entry.colors, `Too many colors in ${entry.file}`).toBeLessThanOrEqual(32);
    }
  });
});
