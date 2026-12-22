import type { ActiveIncident, HardwareInstance } from '../engine/index.ts';

/**
 * Returns true if the active incident or hardware status leaves the host down/unreachable.
 */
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
