import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  HARDWARE_BY_ID,
  WORLD_EVENTS,
  WORLD_EVENTS_BY_ID,
} from '../data/index.ts';
import {
  createInitialState,
  getEffectiveHardwarePrice,
} from '../engine/index.ts';
import type { GameState } from '../engine/index.ts';
import { HudOverlay } from './HudOverlay.tsx';
import { NewsEngravingSvg } from './NewsEngravingSvg.tsx';
import { WorldNewsModal } from './WorldNewsModal.tsx';

function makeNewsState(
  eventId: keyof typeof WORLD_EVENTS_BY_ID,
  overrides?: {
    readonly tick?: number;
    readonly remainingTicks?: number;
    readonly totalTicks?: number;
    readonly withHistory?: boolean;
  },
): GameState {
  const base = createInitialState();
  const def = WORLD_EVENTS_BY_ID[eventId];
  const totalTicks = overrides?.totalTicks ?? 60;
  const remainingTicks = overrides?.remainingTicks ?? 42;
  return {
    ...base,
    tick: overrides?.tick ?? 120,
    activeWorldEvent: {
      id: def.id,
      headline: def.headline,
      subheadline: def.subheadline,
      illustrationKey: def.illustrationKey,
      electricityMultiplier: def.electricityMultiplier,
      hardwarePriceMultiplier: def.hardwarePriceMultiplier,
      remainingTicks,
      totalTicks,
    },
    worldEventHistory: overrides?.withHistory
      ? [
          {
            id: WORLD_EVENTS_BY_ID.evt_quiet_day.id,
            headline: WORLD_EVENTS_BY_ID.evt_quiet_day.headline,
            subheadline: WORLD_EVENTS_BY_ID.evt_quiet_day.subheadline,
            illustrationKey: WORLD_EVENTS_BY_ID.evt_quiet_day.illustrationKey,
            electricityMultiplier: 1.0,
            hardwarePriceMultiplier: 1.0,
            startedAtTick: 0,
            endedAtTick: 60,
            totalTicks: 60,
          },
        ]
      : [],
  };
}

describe('World News HUD Pill, Newspaper Modal, B&W Engraving SVG & Shop Modifiers', () => {
  it('renders Top HUD Press/Market pill next to Watts pill with green drop and red spike indicators', () => {
    const cheapState = makeNewsState('evt_oil_roundabout');
    const htmlCheap = renderToStaticMarkup(
      <HudOverlay
        gameState={cheapState}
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

    expect(htmlCheap).toContain('aria-controls="world-news-modal"');
    expect(htmlCheap).toContain('📰');
    expect(htmlCheap).toContain('hud-pill-news-good');
    expect(htmlCheap).toContain('-40%');

    const spikeState = makeNewsState('evt_extreme_heatwave');
    const htmlSpike = renderToStaticMarkup(
      <HudOverlay
        gameState={spikeState}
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

    expect(htmlSpike).toContain('hud-pill-news-bad');
    expect(htmlSpike).toContain('+65%');
  });

  it('renders classic printed newspaper modal with masthead, two-column body, B&W engraving, market cards, and ticks remaining', () => {
    const state = makeNewsState('evt_oil_roundabout', {
      tick: 128,
      remainingTicks: 37,
      totalTicks: 60,
      withHistory: true,
    });
    const html = renderToStaticMarkup(
      <WorldNewsModal gameState={state} onClose={vi.fn()} />,
    );

    expect(html).toContain('EL DIARIO DEL SILICIO');
    expect(html).toContain('EDICIÓN Nº 2');
    expect(html).toContain('TICK 0128');
    expect(html).toContain(WORLD_EVENTS_BY_ID.evt_oil_roundabout.headline);
    expect(html).toContain(WORLD_EVENTS_BY_ID.evt_oil_roundabout.subheadline);
    expect(html).toContain('news-columns');
    expect(html).toContain('data-illustration="oil_roundabout"');
    expect(html).toContain('⚡ Coste Eléctrico');
    expect(html).toContain('x0.60 (-40%)');
    expect(html).toContain('🛒 Precio Hardware');
    expect(html).toContain('x0.95 (-5%)');
    expect(html).toContain('37 / 60 ticks restantes');
    expect(html).toContain('HEMEROTECA RECIENTE');
  });

  it('renders distinct pure monochrome B&W procedural SVG engravings for all 12 world event scenes', () => {
    const renderedScenes = new Set<string>();
    const chromaticHexPattern = /#[0-9a-fA-F]{6}/g;
    const allowedMonoPalette = new Set([
      '#111827',
      '#1f2937',
      '#f4f1ea',
      '#ebe6d9',
      '#e6e0d2',
      '#e2dccb',
      '#efebe0',
      '#d6d0c2',
    ]);

    for (const evt of WORLD_EVENTS) {
      const svgHtml = renderToStaticMarkup(
        <NewsEngravingSvg illustrationKey={evt.illustrationKey} />,
      );
      expect(svgHtml).toContain(`data-illustration="${evt.illustrationKey}"`);
      expect(svgHtml).toContain('<pattern');
      renderedScenes.add(svgHtml.replace(/id="[^"]+"/g, '').replace(/url\(#[^)]+\)/g, ''));

      const hexColors = svgHtml.match(chromaticHexPattern) ?? [];
      for (const hex of hexColors) {
        expect(allowedMonoPalette.has(hex.toLowerCase())).toBe(true);
      }
    }

    expect(renderedScenes.size).toBe(WORLD_EVENTS.length);
  });

  it('reflects active hardware price discounts and surcharges in the Shop drawer with strikethrough base prices', () => {
    const bubbleState = makeNewsState('evt_ai_bubble_pop');
    const htmlDiscount = renderToStaticMarkup(
      <HudOverlay
        gameState={bubbleState}
        selectedHardwareId={null}
        selectedRackId={null}
        authUser={null}
        syncStatus="local"
        lastCloudSaveAt={null}
        initialOpenTab="shop"
        onSelectHardware={vi.fn()}
        onSelectRack={vi.fn()}
        onDispatch={vi.fn()}
        onReset={vi.fn()}
        onSignOut={vi.fn()}
        onManualSave={vi.fn()}
      />,
    );

    const base1u = HARDWARE_BY_ID.hw_rack_1u.purchaseCost;
    const discounted1u = getEffectiveHardwarePrice(
      base1u,
      bubbleState.activeWorldEvent,
    );

    expect(htmlDiscount).toContain('hud-shop-market-good');
    expect(htmlDiscount).toContain('-20%');
    expect(htmlDiscount).toContain(`hud-price-strike">$${base1u}</s>`);
    expect(htmlDiscount).toContain(`$${discounted1u}`);

    const cargoState = makeNewsState('evt_cargo_ship_drift');
    const htmlSurcharge = renderToStaticMarkup(
      <HudOverlay
        gameState={cargoState}
        selectedHardwareId={null}
        selectedRackId={null}
        authUser={null}
        syncStatus="local"
        lastCloudSaveAt={null}
        initialOpenTab="shop"
        onSelectHardware={vi.fn()}
        onSelectRack={vi.fn()}
        onDispatch={vi.fn()}
        onReset={vi.fn()}
        onSignOut={vi.fn()}
        onManualSave={vi.fn()}
      />,
    );

    const inflated1u = getEffectiveHardwarePrice(
      base1u,
      cargoState.activeWorldEvent,
    );

    expect(htmlSurcharge).toContain('hud-shop-market-bad');
    expect(htmlSurcharge).toContain('+18%');
    expect(htmlSurcharge).toContain(`hud-price-strike">$${base1u}</s>`);
    expect(htmlSurcharge).toContain(`$${inflated1u}`);
  });

  it('validates all 16 bespoke correspondent columns, 5 pure monochrome ClientPortraitSvg portraits, hardware-only HUD badge, and Black Friday traffic surge card', async () => {
    const { ClientPortraitSvg } = await import('./ClientPortraitSvg.tsx');
    const { getNewspaperSecondColumnCopy, getNewsHudBadge } = await import(
      './worldNewsHelpers.ts'
    );

    // 1. All 16 World Events have strictly unique second editorial columns
    expect(WORLD_EVENTS.length).toBeGreaterThanOrEqual(16);
    const secondCols = new Set(
      WORLD_EVENTS.map((evt) =>
        getNewspaperSecondColumnCopy({
          id: evt.id,
          electricityMultiplier: evt.electricityMultiplier,
          hardwarePriceMultiplier: evt.hardwarePriceMultiplier,
        }),
      ),
    );
    expect(secondCols.size).toBe(WORLD_EVENTS.length);

    // 2. All 5 ClientPortraitSvg archetypes strictly honor the pure monochrome woodcut palette
    const archetypes = [
      'starter_smb',
      'startup',
      'ecommerce',
      'fintech',
      'enterprise_stream',
    ] as const;
    const allowedMonoPalette = new Set([
      '#111827',
      '#1f2937',
      '#f4f1ea',
      '#ebe6d9',
      '#e6e0d2',
      '#e2dccb',
      '#efebe0',
      '#d6d0c2',
    ]);
    const portraits = new Set<string>();
    for (const arch of archetypes) {
      const svgHtml = renderToStaticMarkup(
        <ClientPortraitSvg archetype={arch} />,
      );
      expect(svgHtml).toContain(`data-client-portrait="${arch}"`);
      portraits.add(
        svgHtml.replace(/id="[^"]+"/g, '').replace(/url\(#[^)]+\)/g, ''),
      );
      const hexColors = svgHtml.match(/#[0-9a-fA-F]{6}/g) ?? [];
      for (const hex of hexColors) {
        expect(allowedMonoPalette.has(hex.toLowerCase())).toBe(true);
      }
    }
    expect(portraits.size).toBe(archetypes.length);

    // 3. Hardware-only event (evt_microwave_recycle) surfaces 🛒 -15% on the Top HUD pill instead of 0%
    const hwOnlyState = makeNewsState('evt_microwave_recycle');
    const badge = getNewsHudBadge(hwOnlyState.activeWorldEvent);
    expect(badge.icon).toBe('🛒');
    expect(badge.text).toBe('-15%');
    expect(badge.tone).toBe('good');

    const hwOnlyHudHtml = renderToStaticMarkup(
      <HudOverlay
        gameState={hwOnlyState}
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
    expect(hwOnlyHudHtml).toContain('hud-pill-news-good');
    expect(hwOnlyHudHtml).toContain('🛒-15%');

    // 4. Black Friday edition renders 3rd impact card (📈 Tráfico Web +25%) and interactive Hemeroteca buttons
    const bfDef = WORLD_EVENTS_BY_ID.evt_black_friday_hype;
    const bfBase = makeNewsState('evt_black_friday_hype', {
      withHistory: true,
    });
    const bfState: GameState = {
      ...bfBase,
      activeWorldEvent: {
        ...bfBase.activeWorldEvent,
        trafficMultiplier: bfDef.trafficMultiplier,
      },
    };
    const bfModalHtml = renderToStaticMarkup(
      <WorldNewsModal gameState={bfState} onClose={vi.fn()} />,
    );
    expect(bfModalHtml).toContain('📈 Tráfico Web');
    expect(bfModalHtml).toContain('x1.25 (+25%)');
    expect(bfModalHtml).toContain('class="news-archive-item');
    expect(bfModalHtml).toContain('Toca una edición para releerla');
  });
});
