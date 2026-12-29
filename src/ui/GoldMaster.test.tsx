import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_AUDIO_SETTINGS } from '../audio/index.ts';
import { ALL_ACHIEVEMENTS } from '../data/index.ts';
import { applyAction, createInitialState } from '../engine/index.ts';
import { EraProgressSheet } from './EraProgressSheet.tsx';
import { ErrorBoundary } from './ErrorBoundary.tsx';
import { ProfileSheet } from './ProfileSheet.tsx';

async function readTextRelative(relPath: string): Promise<string> {
  const fsMod = (await import(/* @vite-ignore */ 'node:' + 'fs')) as {
    readonly readFileSync: (path: string, enc: 'utf8') => string;
  };
  const filePath = new URL(relPath, import.meta.url).pathname;
  return fsMod.readFileSync(filePath, 'utf8');
}

async function listTsFiles(relDir: string): Promise<readonly string[]> {
  const fsMod = (await import(/* @vite-ignore */ 'node:' + 'fs')) as {
    readonly readdirSync: (path: string) => readonly string[];
  };
  const dirPath = new URL(relDir, import.meta.url).pathname;
  return fsMod
    .readdirSync(dirPath)
    .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'));
}

describe('Phase 4 Gold Master — UI Resilience, Achievements Gallery & Studio Certification', () => {
  it('renders all 12 DevOps achievements with live progress and unlocked badges in EraProgressSheet', () => {
    let state = createInitialState({ initialBudget: 12_000 });
    state = applyAction(state, { type: 'BUY_RACK_CABINET' });

    const html = renderToStaticMarkup(
      <EraProgressSheet
        gameState={state}
        initialTab="achievements"
        onDispatch={vi.fn()}
        onOpenTech={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(html).toContain('achievements-gallery');
    expect(html).toContain('Logros (1/12)');
    expect(html).toContain('15/300 pts');
    for (const ach of ALL_ACHIEVEMENTS) {
      expect(html).toContain(ach.title);
    }
  });

  it('renders ErrorBoundary fallback cleanly with mobile scroll safety and local-save recovery CTA', () => {
    const derived = ErrorBoundary.getDerivedStateFromError(
      new Error('Simulated WebGL crash'),
    );
    expect(derived.hasError).toBe(true);
    expect(derived.error?.message).toBe('Simulated WebGL crash');

    const boundary = new ErrorBoundary({ children: null });
    boundary.state = derived;
    const fallbackHtml = renderToStaticMarkup(
      boundary.render() as React.ReactElement,
    );

    expect(fallbackHtml).toContain('Error en DevOps Tycoon');
    expect(fallbackHtml).toContain('Simulated WebGL crash');
    expect(fallbackHtml).toContain('Reintentar');
    expect(fallbackHtml).toContain('Recargar app');
    expect(fallbackHtml).toContain('Borrar guardado local y reiniciar');
    expect(fallbackHtml).toContain('eb-backdrop');
  });

  it('renders JSON save export & Procedural Audio settings inside ProfileSheet', () => {
    const html = renderToStaticMarkup(
      <ProfileSheet
        isOpen={true}
        authUser={{ id: 'u1', email: 'sre@cpd.dev', username: 'sre_gold' }}
        syncStatus="synced"
        lastCloudSaveAt="2026-12-22T06:30:00Z"
        currentTick={500}
        audioSettings={DEFAULT_AUDIO_SETTINGS}
        onUpdateAudioSettings={vi.fn()}
        onTestAudio={vi.fn()}
        onExportSave={vi.fn()}
        onClose={vi.fn()}
        onSignOut={vi.fn()}
        onManualSave={vi.fn()}
        onReset={vi.fn()}
      />,
    );

    expect(html).toContain('Exportar guardado JSON');
    expect(html).toContain('Audio Procedural');
    expect(html).toContain('Cerrar sesión');
  });

  it('certifies Gold Master tooling, CI lint, strict tsconfig.node, Vite splitting, zero :hover CSS, AuthGate catch resilience, and pure engine/data boundaries', async () => {
    // 1. CI workflow includes typecheck, lint, test, and build
    const ciYml = await readTextRelative('../../.github/workflows/ci.yml');
    expect(ciYml).toContain('npm run typecheck');
    expect(ciYml).toContain('npm run lint');
    expect(ciYml).toContain('npm test');
    expect(ciYml).toContain('npm run build');

    // 2. tsconfig.node.json enables strict: true
    const tsconfigNode = await readTextRelative('../../tsconfig.node.json');
    expect(tsconfigNode).toContain('"strict": true');

    // 3. vite.config.ts splits heavy vendor chunks cleanly
    const viteCfg = await readTextRelative('../../vite.config.ts');
    expect(viteCfg).toContain('vendor-pixi');
    expect(viteCfg).toContain('vendor-supabase');
    expect(viteCfg).toContain('vendor-react');

    // 4. AuthGate has explicit catch blocks for all async flows
    const authGateSrc = await readTextRelative('./AuthGate.tsx');
    expect((authGateSrc.match(/}\s*catch\s*\{/g) ?? []).length).toBeGreaterThanOrEqual(4);

    // 4b. ErrorBoundary external CSS preserves mobile 100dvh + safe scroll alignment
    const ebCss = await readTextRelative('./errorBoundary.css');
    expect(ebCss).toContain('min-height: 100dvh');
    expect(ebCss).toContain('align-items: flex-start');

    // 5. ZERO :hover selectors across ALL stylesheets in src/
    const cssFiles = [
      '../index.css',
      './hud.css',
      './rackFrontView.css',
      './equipmentFrontView.css',
      './debugTerminal.css',
      './worldNewsModal.css',
      './contractsPanel.css',
      './telemetryCharts.css',
      './onboardingOverlay.css',
      './eraProgressSheet.css',
      './errorBoundary.css',
      './techTreePanel.css',
      './financialCrisisModal.css',
      './runbooksPanel.css',
      './crewPanel.css',
      './postmortemModal.css',
      './shiftHandoverModal.css',
      './sprintOkrCard.css',
      './pixelLogo.css',
      '../canvas/pixiCanvas.css',
    ];
    for (const cssFile of cssFiles) {
      const content = await readTextRelative(cssFile);
      const cssNoComments = content.replace(/\/\*[\s\S]*?\*\//g, '');
      expect(cssNoComments, `${cssFile} must have zero :hover`).not.toMatch(
        /:hover\b/,
      );
    }

    // 6. 100% pure engine & data (zero React, PixiJS, DOM, Web Audio, Math.random, Date.now, or new Date)
    const forbiddenImports = [
      /from\s+['"]react['"]/,
      /from\s+['"]react-dom['"]/,
      /from\s+['"]pixi\.js['"]/,
      /\bwindow\./,
      /\bdocument\./,
      /\bAudioContext\b/,
      /\bMath\.random\s*\(/,
      /\bDate\.now\s*\(/,
      /\bnew\s+Date\s*\(/,
    ];
    for (const dir of ['../engine/', '../data/']) {
      const files = await listTsFiles(dir);
      expect(files.length).toBeGreaterThan(0);
      for (const file of files) {
        const src = await readTextRelative(`${dir}${file}`);
        for (const pattern of forbiddenImports) {
          expect(
            src,
            `${dir}${file} must remain 100% pure TypeScript`,
          ).not.toMatch(pattern);
        }
      }
    }
  });

  it('certifies Visual Refactor v3.0 Phase 4 Gold Master (self-hosted pixel font, Slate-Steel tokens, 16x16 pixel icons, logo placement & golden upgrade callout)', async () => {
    const fsMod = (await import(/* @vite-ignore */ 'node:' + 'fs')) as {
      readonly statSync: (path: string) => { readonly size: number };
    };
    for (const fontFile of [
      '../../public/fonts/silkscreen-latin-400-normal.woff2',
      '../../public/fonts/silkscreen-latin-700-normal.woff2',
    ]) {
      const fullPath = new URL(fontFile, import.meta.url).pathname;
      expect(fsMod.statSync(fullPath).size).toBeGreaterThan(1000);
    }

    const indexCss = await readTextRelative('../index.css');
    expect(indexCss).toContain("font-family: 'Silkscreen'");
    expect(indexCss).toContain('#1e3145');
    expect(indexCss).toContain('#263b52');
    expect(indexCss).toContain('#2c435c');
    expect(indexCss).toContain('--font-pixel');

    const iconsSrc = await readTextRelative('./DevOpsIcons.tsx');
    expect(iconsSrc).toContain('viewBox="0 0 16 16"');
    expect(iconsSrc).toContain('shapeRendering="crispEdges"');

    const { AuthGate } = await import('./AuthGate.tsx');
    const authHtml = renderToStaticMarkup(
      <AuthGate
        isLoadingAuth={false}
        cloudConfigured={true}
        onSignIn={vi.fn()}
        onRegister={vi.fn()}
      />,
    );
    expect(authHtml).toContain('data-testid="devops-pixel-logo"');

    const { HudOverlay } = await import('./HudOverlay.tsx');
    const wealthyState = createInitialState({ initialBudget: 50_000 });
    const hudHtml = renderToStaticMarkup(
      <HudOverlay
        gameState={wealthyState}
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
    // Logo must NOT appear in gameplay HUD top bar (Decision D3)
    expect(hudHtml).not.toContain('data-testid="devops-pixel-logo"');
    // 5 chunky dock buttons & golden ¡MEJORA! callout active when upgrade is affordable
    expect(hudHtml).toContain('TIENDA');
    expect(hudHtml).toContain('I+D');
    expect(hudHtml).toContain('OPS');
    expect(hudHtml).toContain('LOGS');
    expect(hudHtml).toContain('CAFÉ');
    expect(hudHtml).toContain('data-testid="dock-upgrade-callout"');
    expect(hudHtml).toContain('¡MEJORA!');
  });
});
