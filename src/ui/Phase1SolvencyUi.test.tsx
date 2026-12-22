// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_AUDIO_SETTINGS } from '../audio/index.ts';
import { WORLD_EVENTS_BY_ID } from '../data/index.ts';
import { createInitialState } from '../engine/index.ts';
import type { GameState } from '../engine/index.ts';
import { FinancialCrisisModal } from './FinancialCrisisModal.tsx';
import { HudOverlay } from './HudOverlay.tsx';
import { PowerPanelSheet } from './PowerPanelSheet.tsx';
import { ProfileSheet } from './ProfileSheet.tsx';
import { getDefaultUxPreferences } from './uxPreferences.ts';
import { WorldNewsModal } from './WorldNewsModal.tsx';

afterEach(() => {
  cleanup();
});

function makeCrisisState(): GameState {
  const base = createInitialState({ seed: 2026, difficulty: 'standard' });
  return {
    ...base,
    status: 'paused',
    money: -640,
    financialCrisis: {
      ...base.financialCrisis,
      active: true,
      triggeredAtTick: 180,
    },
  };
}

describe('Phase 1 v2.0 — Real Interactive DOM Tests (happy-dom + Testing Library)', () => {
  it('renders FinancialCrisisModal with 3 rescue paths and dispatches exact RESOLVE_FINANCIAL_CRISIS actions on click', () => {
    const onDispatch = vi.fn();
    const onReset = vi.fn();

    render(
      <FinancialCrisisModal
        gameState={makeCrisisState()}
        onDispatch={onDispatch}
        onReset={onReset}
      />,
    );

    expect(screen.getByTestId('financial-crisis-modal')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Aceptar Préstamo Puente/i }));
    expect(onDispatch).toHaveBeenLastCalledWith({
      type: 'RESOLVE_FINANCIAL_CRISIS',
      option: 'bridge_loan',
    });

    fireEvent.click(screen.getByRole('button', { name: /Firmar Ronda Puente VC/i }));
    expect(onDispatch).toHaveBeenLastCalledWith({
      type: 'RESOLVE_FINANCIAL_CRISIS',
      option: 'vc_bridge_round',
    });

    fireEvent.click(screen.getByRole('button', { name: /Aplicar Reestructuración/i }));
    expect(onDispatch).toHaveBeenLastCalledWith({
      type: 'RESOLVE_FINANCIAL_CRISIS',
      option: 'restructuring',
    });
  });

  it('renders Hardcore Game Over modal and fires onReset when clicking Nueva Partida', () => {
    const onDispatch = vi.fn();
    const onReset = vi.fn();
    const base = createInitialState({ seed: 99, difficulty: 'hardcore' });
    const gameOverState: GameState = {
      ...base,
      status: 'game_over',
      gameOverReason: 'bankruptcy',
    };

    render(
      <FinancialCrisisModal
        gameState={gameOverState}
        onDispatch={onDispatch}
        onReset={onReset}
      />,
    );

    expect(screen.getByTestId('hardcore-gameover-modal')).toBeTruthy();
    const resetBtn = screen.getByRole('button', { name: /Iniciar nueva guardia/i });
    fireEvent.click(resetBtn);
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it('toggles Quick Mute in 1 tap from HudOverlay Row 1 and displays Smart Auto-Pause banner', () => {
    const onUpdateAudioSettings = vi.fn();
    const onDispatch = vi.fn();
    const state = createInitialState({ seed: 42 });

    render(
      <HudOverlay
        gameState={state}
        selectedHardwareId={null}
        selectedRackId={null}
        authUser={null}
        syncStatus="local"
        lastCloudSaveAt={null}
        isAutoPaused={true}
        audioSettings={{ ...DEFAULT_AUDIO_SETTINGS, muted: false }}
        onUpdateAudioSettings={onUpdateAudioSettings}
        onSelectHardware={vi.fn()}
        onSelectRack={vi.fn()}
        onDispatch={onDispatch}
        onReset={vi.fn()}
        onSignOut={vi.fn()}
        onManualSave={vi.fn()}
      />,
    );

    // Smart Auto-Pause banner visible when isAutoPaused is true
    expect(document.body.textContent).toContain('Auto-pausa activa');

    // Quick Mute button in Row 1 toggles audio muted state in 1 tap
    const muteBtn = screen.getByRole('button', {
      name: /Silenciar sonido rápidamente/i,
    });
    fireEvent.click(muteBtn);
    expect(onUpdateAudioSettings).toHaveBeenCalledWith({ muted: true });
  });

  it('switches difficulty profiles and Smart Auto-Pause preferences interactively in ProfileSheet', () => {
    const onChangeDifficulty = vi.fn();
    const onUpdateUxPrefs = vi.fn();
    const defaults = getDefaultUxPreferences('standard');

    render(
      <ProfileSheet
        isOpen={true}
        authUser={{
          id: 'usr-1',
          email: 'sre@devops-tycoon.dev',
          username: 'sre_lead',
        }}
        syncStatus="synced"
        lastCloudSaveAt={null}
        currentTick={120}
        difficulty="standard"
        onChangeDifficulty={onChangeDifficulty}
        uxPrefs={defaults}
        onUpdateUxPrefs={onUpdateUxPrefs}
        audioSettings={DEFAULT_AUDIO_SETTINGS}
        onUpdateAudioSettings={vi.fn()}
        onClose={vi.fn()}
        onSignOut={vi.fn()}
        onManualSave={vi.fn()}
        onReset={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Cozy/i }));
    expect(onChangeDifficulty).toHaveBeenCalledWith('cozy');

    fireEvent.click(screen.getByRole('button', { name: /Hardcore/i }));
    expect(onChangeDifficulty).toHaveBeenCalledWith('hardcore');

    // Toggle Smart Auto-Pause in modals
    const autoPauseModalBtn = screen.getByRole('button', {
      name: /Pausar al abrir paneles/i,
    });
    fireEvent.click(autoPauseModalBtn);
    expect(onUpdateUxPrefs).toHaveBeenCalledWith({
      autoPauseOnModals: !defaults.autoPauseOnModals,
    });
  });

  it('toggles Auto Load-Shedding, triggers Global OC Reset, and renders upcoming World Event forecast in PowerPanelSheet & WorldNewsModal', () => {
    const onDispatch = vi.fn();
    const base = createInitialState({ seed: 777 });
    const heatEvt = WORLD_EVENTS_BY_ID.evt_extreme_heatwave;
    const stateWithOcAndForecast: GameState = {
      ...base,
      hardware: base.hardware.map((h) =>
        h.category === 'compute' ? { ...h, overclockTier: 2 as const } : h,
      ),
      activeWorldEvent: {
        ...base.activeWorldEvent,
        remainingTicks: 18,
      },
      upcomingWorldEvent: {
        id: heatEvt.id,
        headline: heatEvt.headline,
        electricityMultiplier: heatEvt.electricityMultiplier,
        hardwarePriceMultiplier: heatEvt.hardwarePriceMultiplier,
        trafficMultiplier: heatEvt.trafficMultiplier,
        durationTicks: 60,
      },
    };

    const { unmount } = render(
      <PowerPanelSheet
        gameState={stateWithOcAndForecast}
        onClose={vi.fn()}
        onOpenShop={vi.fn()}
        onOpenNews={vi.fn()}
        onDispatch={onDispatch}
      />,
    );

    // Auto Load-Shedding toggle dispatches TOGGLE_AUTO_LOAD_SHEDDING
    const shedBtn = screen.getByRole('button', { name: /Auto Load-Shedding/i });
    fireEvent.click(shedBtn);
    expect(onDispatch).toHaveBeenCalledWith({
      type: 'TOGGLE_AUTO_LOAD_SHEDDING',
    });

    // Bulk OC Reset dispatches RESET_ALL_OVERCLOCK
    const resetOcBtn = screen.getByRole('button', { name: /OC 1\.0x Global/i });
    fireEvent.click(resetOcBtn);
    expect(onDispatch).toHaveBeenCalledWith({
      type: 'RESET_ALL_OVERCLOCK',
    });

    // Upcoming edition forecast visible in PowerPanelSheet
    expect(document.body.textContent).toContain('Previsión en');
    expect(document.body.textContent).toContain(heatEvt.headline);

    unmount();

    // Also visible in WorldNewsModal
    render(<WorldNewsModal gameState={stateWithOcAndForecast} onClose={vi.fn()} />);
    expect(document.body.textContent).toContain('AVANCE PRÓXIMA EDICIÓN');
    expect(document.body.textContent).toContain(heatEvt.headline);
  });
});
