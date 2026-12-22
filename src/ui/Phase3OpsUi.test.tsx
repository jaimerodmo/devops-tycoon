// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_AUDIO_SETTINGS } from '../audio/index.ts';
import { createInitialState } from '../engine/index.ts';
import type { GameState } from '../engine/index.ts';
import { ContractsPanel } from './ContractsPanel.tsx';
import { CrewPanel } from './CrewPanel.tsx';
import { PostmortemModal } from './PostmortemModal.tsx';
import { ProfileSheet } from './ProfileSheet.tsx';
import { RunbooksPanel } from './RunbooksPanel.tsx';

afterEach(() => {
  cleanup();
});

describe('Phase 3 Ops UI — Runbooks, Crew, Postmortems, VIP Trust & Lo-Fi Audio Controls', () => {
  it('toggles and reorders Runbooks rules via real clicks in RunbooksPanel', () => {
    const state = createInitialState({ initialBudget: 5000 });
    const onDispatch = vi.fn();
    render(<RunbooksPanel gameState={state} onDispatch={onDispatch} onOpenTech={vi.fn()} />);

    expect(screen.getByTestId('runbooks-panel')).toBeTruthy();

    const firstCard = screen.getByTestId('runbook-card-rb_temp_ac_turbo');
    fireEvent.click(within(firstCard).getByRole('button', { name: 'ACTIVAR' }));
    expect(onDispatch).toHaveBeenCalledWith({
      type: 'TOGGLE_RUNBOOK_RULE',
      ruleId: 'rb_temp_ac_turbo',
      enabled: true,
    });

    fireEvent.click(
      within(firstCard).getByRole('button', { name: /Bajar prioridad/i }),
    );
    expect(onDispatch).toHaveBeenCalledWith({
      type: 'REORDER_RUNBOOK_RULE',
      ruleId: 'rb_temp_ac_turbo',
      direction: 'down',
    });
  });

  it('hires a specialist, toggles rest shift, and fires them in CrewPanel', () => {
    const onDispatch = vi.fn();
    const base = createInitialState({ initialBudget: 5000 });
    render(<CrewPanel gameState={base} onDispatch={onDispatch} />);

    const cand = screen.getByTestId('crew-candidate-junior_ops');
    fireEvent.click(within(cand).getByRole('button', { name: /Contratar/i }));
    expect(onDispatch).toHaveBeenCalledWith({
      type: 'HIRE_CREW_MEMBER',
      roleId: 'junior_ops',
    });

    cleanup();
    onDispatch.mockClear();

    const withCrew: GameState = {
      ...base,
      crew: {
        totalSalariesPaid: 0,
        members: [
          {
            id: 'crew_1',
            roleId: 'junior_ops',
            name: 'Alex "Ctrl+C" Vega',
            hiredAtTick: 10,
            shiftMode: 'active',
            fatigue: 24,
            onBreakTicks: 0,
            activeTaskKind: null,
            activeTaskLabel: 'Patrullando sala',
            taskRemainingTicks: 0,
            targetHardwareId: null,
          },
        ],
      },
    };
    render(<CrewPanel gameState={withCrew} onDispatch={onDispatch} />);
    const card = screen.getByTestId('crew-member-junior_ops');
    fireEvent.click(within(card).getByRole('button', { name: /Descanso/i }));
    expect(onDispatch).toHaveBeenCalledWith({
      type: 'SET_CREW_SHIFT',
      memberId: 'crew_1',
      shiftMode: 'rest',
    });
    fireEvent.click(within(card).getByRole('button', { name: /Despedir/i }));
    expect(onDispatch).toHaveBeenCalledWith({
      type: 'FIRE_CREW_MEMBER',
      memberId: 'crew_1',
    });
  });

  it('dispatches COMPLETE_POSTMORTEM when selecting a Blameless Postmortem takeaway', () => {
    const onDispatch = vi.fn();
    const onClose = vi.fn();
    render(
      <PostmortemModal
        record={{
          id: 'pm_test_1',
          triggerKind: 'blackout_recovery',
          title: 'Postmortem: Apagón General',
          summary: 'Saltaron los plomos.',
          satiricalQuote: '"Todo bien."',
          sourceLabel: 'Cuadro Eléctrico',
          createdAtTick: 50,
          chosenTakeawayId: null,
        }}
        resilienceBonus={0.04}
        onDispatch={onDispatch}
        onClose={onClose}
      />,
    );

    fireEvent.click(screen.getByTestId('postmortem-opt-hardening'));
    expect(onDispatch).toHaveBeenCalledWith({
      type: 'COMPLETE_POSTMORTEM',
      postmortemId: 'pm_test_1',
      takeawayId: 'hardening',
    });
    expect(onClose).toHaveBeenCalled();
  });

  it('displays VIP Client Trust star badges inside ContractsPanel and Lo-Fi/Haptics toggles in ProfileSheet', () => {
    const base = createInitialState({ seed: 2026 });
    const firstOffer = base.contracts.availableOffers[0];
    const vipState: GameState = {
      ...base,
      contracts: {
        ...base.contracts,
        clientTrust: { [firstOffer.templateId]: 2 },
        availableOffers: [
          { ...firstOffer, clientTrustLevel: 2 },
          ...base.contracts.availableOffers.slice(1),
        ],
      },
    };
    render(<ContractsPanel gameState={vipState} onDispatch={vi.fn()} />);
    expect(screen.getByTestId('offer-vip-badge').textContent).toContain('+16% VIP');

    cleanup();
    const onUpdateAudio = vi.fn();
    render(
      <ProfileSheet
        isOpen={true}
        authUser={{ id: 'u1', email: 'sre@cpd.dev', username: 'sre' }}
        syncStatus="synced"
        lastCloudSaveAt={null}
        currentTick={100}
        audioSettings={DEFAULT_AUDIO_SETTINGS}
        onUpdateAudioSettings={onUpdateAudio}
        onClose={vi.fn()}
        onSignOut={vi.fn()}
        onManualSave={vi.fn()}
        onReset={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Música Lo-Fi/i }));
    expect(onUpdateAudio).toHaveBeenCalledWith({ musicEnabled: false });
    fireEvent.click(screen.getByRole('button', { name: /Háptica móvil/i }));
    expect(onUpdateAudio).toHaveBeenCalledWith({ hapticsEnabled: false });
  });
});
