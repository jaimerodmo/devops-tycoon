// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ALL_ACHIEVEMENTS } from '../data/index.ts';
import { createInitialState } from '../engine/index.ts';
import type { GameAction } from '../engine/index.ts';
import { EraProgressSheet } from './EraProgressSheet.tsx';
import { ProfileSheet } from './ProfileSheet.tsx';
import { ShiftHandoverModal } from './ShiftHandoverModal.tsx';
import { SprintOkrCard } from './SprintOkrCard.tsx';

afterEach(() => {
  cleanup();
});

describe('Phase 4 Gold Master v2.0 UI — ShiftHandoverModal, SprintOkrCard, Prestige & Achievement Rewards', () => {
  it('renders ShiftHandoverModal and triggers onDismiss on click', () => {
    const onDismiss = vi.fn();
    render(
      <ShiftHandoverModal
        report={{
          elapsedSeconds: 7200,
          shiftTicks: 120,
          efficiencyRatio: 0.65,
          moneyEarned: 1450,
          researchTicksAdvanced: 60,
          completedTechName: 'Blueprints IaC',
          incidentsPrevented: 0,
        }}
        onDismiss={onDismiss}
      />,
    );

    expect(screen.getByTestId('shift-handover-modal')).toBeTruthy();
    expect(screen.getByText('Parte de Cambio de Turno')).toBeTruthy();
    expect(screen.getByText('Blueprints IaC')).toBeTruthy();
    fireEvent.click(screen.getByTestId('shift-handover-dismiss'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('handles SprintOkrCard real clicks for SKIP_OKR and CLAIM_OKR_REWARD', () => {
    const onDispatch = vi.fn<(action: GameAction) => void>();
    const { rerender } = render(
      <SprintOkrCard
        okrs={{
          activeOkr: {
            okrId: 'okr_sla_steady_30',
            progress: 12,
            target: 30,
            completed: false,
            startedAtTick: 0,
            baselineValue: 0,
          },
          completedCount: 0,
          completedIds: [],
        }}
        onDispatch={onDispatch}
      />,
    );

    fireEvent.click(screen.getByTestId('okr-skip-btn'));
    expect(onDispatch).toHaveBeenCalledWith({ type: 'SKIP_OKR' });

    onDispatch.mockClear();
    rerender(
      <SprintOkrCard
        okrs={{
          activeOkr: {
            okrId: 'okr_sla_steady_30',
            progress: 30,
            target: 30,
            completed: true,
            startedAtTick: 0,
            baselineValue: 0,
          },
          completedCount: 0,
          completedIds: [],
        }}
        onDispatch={onDispatch}
      />,
    );
    fireEvent.click(screen.getByTestId('okr-claim-btn'));
    expect(onDispatch).toHaveBeenCalledWith({ type: 'CLAIM_OKR_REWARD' });
  });

  it('renders Era 4 Prestige CTA and dispatches PRESTIGE_NEW_CAMPUS on click', () => {
    const onDispatch = vi.fn<(action: GameAction) => void>();
    const onClose = vi.fn();
    const base = createInitialState({ seed: 99 });
    const era4State = {
      ...base,
      currentEra: 4 as const,
      room: { ...base.room, roomTier: 4 as const },
      eraProgress: {
        ...base.eraProgress,
        targetEra: null,
        canAdvance: false,
      },
    };

    render(
      <EraProgressSheet
        gameState={era4State}
        initialTab="era"
        onDispatch={onDispatch}
        onOpenTech={vi.fn()}
        onClose={onClose}
      />,
    );

    expect(screen.getByTestId('prestige-panel')).toBeTruthy();
    fireEvent.click(screen.getByTestId('prestige-new-campus-btn'));
    expect(onDispatch).toHaveBeenCalledWith({ type: 'PRESTIGE_NEW_CAMPUS' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('displays cosmetic badges and passive reward labels on all 12 achievements', () => {
    const base = createInitialState({ seed: 100 });
    render(
      <EraProgressSheet
        gameState={base}
        initialTab="achievements"
        onDispatch={vi.fn()}
        onOpenTech={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    for (const ach of ALL_ACHIEVEMENTS) {
      expect(ach.cosmeticBadge).toBeTruthy();
      expect(ach.rewardLabel).toBeTruthy();
      expect(screen.getByText(ach.rewardLabel!)).toBeTruthy();
    }
  });

  it('triggers Relevo de turno from ProfileSheet with clear inline feedback when ineligible and closes when accepted', () => {
    const onClose = vi.fn();
    const onTrigger = vi
      .fn()
      .mockReturnValueOnce({
        ok: false,
        message: 'Tiempo insuficiente desde el último relevo: espera 45s más.',
      })
      .mockReturnValueOnce({
        ok: true,
        message: 'Relevo aplicado: +$350 en 5t.',
      });

    render(
      <ProfileSheet
        isOpen
        authUser={{ id: 'u-1', email: 'qa@devops.test', username: 'qa' }}
        syncStatus="synced"
        lastCloudSaveAt="2026-12-26T10:00:00.000Z"
        currentTick={42}
        onTriggerShiftHandover={onTrigger}
        onClose={onClose}
        onSignOut={vi.fn(async () => {})}
        onManualSave={vi.fn(async () => {})}
        onReset={vi.fn()}
      />,
    );

    const btn = screen.getByTestId('shift-handover-trigger');
    expect(btn.style.minHeight).toBe('44px');

    fireEvent.click(btn);
    expect(onTrigger).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByTestId('shift-handover-feedback').textContent).toContain(
      'espera 45s',
    );

    fireEvent.click(btn);
    expect(onTrigger).toHaveBeenCalledTimes(2);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
