import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const OUT_DIR = path.resolve(process.cwd(), 'tmp/visual-qa');
const VIEWPORT_W = 375;
const VIEWPORT_H = 812;
const DEV_PORT = 4179;
const BASE_URL = process.env.VISUAL_QA_URL || `http://127.0.0.1:${DEV_PORT}`;

function findChromeBinary() {
  const candidates = [
    process.env.CHROME_PATH,
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  for (const bin of candidates) {
    if (fs.existsSync(bin)) {
      return bin;
    }
  }
  throw new Error(
    `No Chromium/Chrome binary found. Checked: ${candidates.join(', ')}`,
  );
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForHttp(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Server starting up
    }
    await sleep(250);
  }
  throw new Error(`Timed out waiting for server at ${url}`);
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.errors = [];
    this.readyPromise = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', () => resolve());
      this.ws.addEventListener('error', (err) => reject(err));
    });
    this.ws.addEventListener('message', (event) => {
      const msg = JSON.parse(String(event.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
        return;
      }
      if (msg.method === 'Runtime.exceptionThrown') {
        const detail = msg.params?.exceptionDetails;
        const text =
          detail?.exception?.description || detail?.text || 'Unknown exception';
        this.errors.push(`Runtime.exceptionThrown: ${text}`);
      } else if (
        msg.method === 'Runtime.consoleAPICalled' &&
        msg.params?.type === 'error'
      ) {
        const text = (msg.params?.args || [])
          .map((a) => a.value ?? a.description ?? '')
          .join(' ');
        if (text) this.errors.push(`console.error: ${text}`);
      }
    });
  }

  async waitOpen() {
    await this.readyPromise;
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      throw new Error(
        `Evaluate failed: ${res.exceptionDetails.text} ${res.exceptionDetails.exception?.description ?? ''}`,
      );
    }
    return res.result?.value;
  }

  close() {
    try {
      this.ws.close();
    } catch {
      // Ignore close errors
    }
  }
}

async function waitForShowcaseReady(cdp, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const ok = await cdp.eval(
      'Boolean(window.__DEVOPS_VISUAL_QA__ && window.__DEVOPS_VISUAL_QA__.isReady())',
    );
    if (ok) return;
    await sleep(200);
  }
  throw new Error('Timed out waiting for window.__DEVOPS_VISUAL_QA__.isReady()');
}

async function waitForSelector(cdp, selector, timeoutMs = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const ok = await cdp.eval(`Boolean(document.querySelector(${JSON.stringify(selector)}))`);
    if (ok) return;
    await sleep(150);
  }
  throw new Error(`Timed out waiting for selector: ${selector}`);
}

async function runLayoutAudit(cdp, label) {
  const metrics = await cdp.eval(`(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const overflowX = document.documentElement.scrollWidth > vw || document.body.scrollWidth > vw;
    const rect = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    };
    const overlaps = (a, b) => a && b && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    const topHud = rect('.hud-top');
    const okr = rect('[data-testid="hud-okr-card"]');
    const camDock = rect('.pixi-camera-dock');
    const bottomDock = rect('.hud-dock');
    const topH = topHud ? topHud.bottom : 0;
    const botH = bottomDock ? (vh - bottomDock.top) : 0;
    const freeCanvasRatio = ((vh - topH - botH) / vh);
    const minDockBtn = Math.min(
      ...Array.from(document.querySelectorAll('.hud-dock-btn')).map((el) => {
        const r = el.getBoundingClientRect();
        return Math.min(r.width, r.height);
      }),
    );
    const minHudBtn = Math.min(
      ...Array.from(document.querySelectorAll('.hud-top button, .pixi-cam-btn'))
        .map((el) => el.getBoundingClientRect())
        .filter((r) => r.width > 0 && r.height > 0)
        .map((r) => Math.min(r.width, r.height)),
    );
    return {
      vw,
      vh,
      overflowX,
      topHudH: topHud ? Math.round(topHud.height) : 0,
      bottomDockH: bottomDock ? Math.round(bottomDock.height) : 0,
      freeCanvasPct: Math.round(freeCanvasRatio * 1000) / 10,
      okrOverlapsCam: Boolean(overlaps(okr, camDock)),
      okrOverlapsTop: Boolean(overlaps(okr, topHud)),
      camOverlapsTop: Boolean(overlaps(camDock, topHud)),
      hasUpgradeCallout: Boolean(document.querySelector('[data-testid="dock-upgrade-callout"]')),
      minDockBtn: Number.isFinite(minDockBtn) ? Math.round(minDockBtn) : 0,
      minHudBtn: Number.isFinite(minHudBtn) ? Math.round(minHudBtn) : 0,
    };
  })()`);
  console.log(`[visual-qa] layout(${label}):`, JSON.stringify(metrics));
  return metrics;
}

async function saveScreenshot(cdp, fileName) {
  const outPath = path.join(OUT_DIR, fileName);
  const res = await cdp.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(outPath, Buffer.from(res.data, 'base64'));
  console.log(`[visual-qa] saved ${outPath}`);
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const chromeBin = findChromeBinary();
  const useExternalUrl = Boolean(process.env.VISUAL_QA_URL);
  const tempProfile = fs.mkdtempSync(path.join(os.tmpdir(), 'devops-visual-qa-'));

  let viteProc = null;
  let chromeProc = null;
  let cdp = null;

  try {
    if (!useExternalUrl) {
      viteProc = spawn(
        'npx',
        ['vite', '--host', '127.0.0.1', '--port', String(DEV_PORT), '--strictPort'],
        {
          stdio: ['ignore', 'pipe', 'pipe'],
          env: { ...process.env },
        },
      );
      await waitForHttp(BASE_URL);
    } else {
      await waitForHttp(BASE_URL);
    }

    chromeProc = spawn(
      chromeBin,
      [
        '--headless=new',
        '--no-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu-sandbox',
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
        '--enable-webgl',
        '--ignore-gpu-blocklist',
        '--remote-debugging-port=0',
        `--user-data-dir=${tempProfile}`,
        `--window-size=${VIEWPORT_W},${VIEWPORT_H}`,
        'about:blank',
      ],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    );

    const wsBasePort = await new Promise((resolve, reject) => {
      let stderrBuf = '';
      const timer = setTimeout(() => {
        reject(new Error(`Chrome DevTools port timeout. stderr:\n${stderrBuf}`));
      }, 15000);
      chromeProc.stderr.on('data', (chunk) => {
        stderrBuf += String(chunk);
        const match = stderrBuf.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//);
        if (match) {
          clearTimeout(timer);
          resolve(match[1]);
        }
      });
      chromeProc.on('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`Chrome exited early (${code}). stderr:\n${stderrBuf}`));
      });
    });

    const targets = await (await fetch(`http://127.0.0.1:${wsBasePort}/json/list`)).json();
    const pageTarget = targets.find((t) => t.type === 'page') ?? targets[0];
    if (!pageTarget?.webSocketDebuggerUrl) {
      throw new Error('Could not find Chrome page target webSocketDebuggerUrl');
    }

    cdp = new CdpClient(pageTarget.webSocketDebuggerUrl);
    await cdp.waitOpen();
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: VIEWPORT_W,
      height: VIEWPORT_H,
      deviceScaleFactor: 2,
      mobile: true,
    });

    // 1. Phase 4 — Full Gameplay 375x812 (HUD + OKR + Pixel Canvas + 5-button dock + ¡MEJORA!)
    await cdp.send('Page.navigate', { url: `${BASE_URL}/?visualShowcase=phase4_gameplay` });
    await waitForShowcaseReady(cdp);
    await sleep(450);
    await cdp.eval("window.__DEVOPS_VISUAL_QA__.stagePhase3Showcase('crew')");
    const atlasStats = await cdp.eval('window.__DEVOPS_VISUAL_QA__.getAtlasStats()');
    console.log('[visual-qa] atlas stats:', JSON.stringify(atlasStats));
    await sleep(500);
    const m375 = await runLayoutAudit(cdp, '375x812');
    await saveScreenshot(cdp, 'phase4-gameplay-375.png');

    // Also audit geometry at 390x844
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await sleep(300);
    const m390 = await runLayoutAudit(cdp, '390x844');

    // Restore 375x812 critical narrow viewport for remaining captures
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: VIEWPORT_W,
      height: VIEWPORT_H,
      deviceScaleFactor: 2,
      mobile: true,
    });

    // 2. Phase 4 — AuthGate with hero pixel-art logo `devops Tycoon`
    await cdp.send('Page.navigate', { url: `${BASE_URL}/?visualShowcase=phase4_auth` });
    await waitForSelector(cdp, '#auth-gate-panel');
    await sleep(500);
    await saveScreenshot(cdp, 'phase4-authgate-logo.png');

    // 3. Phase 4 — 5U Rack Front View open with power/OC controls
    await cdp.send('Page.navigate', { url: `${BASE_URL}/?visualShowcase=phase4_rack` });
    await waitForShowcaseReady(cdp);
    await waitForSelector(cdp, '.rfv-sheet');
    await sleep(500);
    await saveScreenshot(cdp, 'phase4-shop-and-rack.png');

    // 4. Phase 4 — SSH Debug Terminal open (monospace mobile legibility)
    await cdp.send('Page.navigate', { url: `${BASE_URL}/?visualShowcase=phase4_ssh` });
    await waitForShowcaseReady(cdp);
    await waitForSelector(cdp, '.dbg-modal');
    await sleep(300);
    await cdp.eval(`(() => {
      const btn = Array.from(document.querySelectorAll('.dbg-cmd-btn')).find((b) => b.textContent && b.textContent.includes('ipmitool'));
      if (btn && !btn.disabled) btn.click();
    })()`);
    await sleep(600);
    await saveScreenshot(cdp, 'phase4-ssh-terminal.png');

    // 5. Phase 4 — World News (`El Diario del Silicio`) open inside Slate-Steel bezel
    await cdp.send('Page.navigate', { url: `${BASE_URL}/?visualShowcase=phase4_news` });
    await waitForShowcaseReady(cdp);
    await waitForSelector(cdp, '#world-news-modal');
    await sleep(500);
    await saveScreenshot(cdp, 'phase4-world-news.png');

    const auditFailed =
      m375.overflowX ||
      m390.overflowX ||
      m375.okrOverlapsCam ||
      m375.okrOverlapsTop ||
      m375.camOverlapsTop ||
      m375.freeCanvasPct <= 70 ||
      m390.freeCanvasPct <= 70 ||
      m375.minDockBtn < 44 ||
      m375.minHudBtn < 44 ||
      !m375.hasUpgradeCallout;

    if (cdp.errors.length > 0 || auditFailed) {
      if (cdp.errors.length > 0) {
        console.error('[visual-qa] Browser errors detected:\n' + cdp.errors.join('\n'));
      }
      if (auditFailed) {
        console.error('[visual-qa] Layout audit assertions failed!');
      }
      process.exitCode = 1;
    } else {
      console.log('[visual-qa] All 5 Phase 4 captures & 375/390 geometry audits PASSED with 0 browser errors.');
    }
  } finally {
    if (cdp) cdp.close();
    if (chromeProc) chromeProc.kill('SIGKILL');
    if (viteProc) viteProc.kill('SIGTERM');
    try {
      fs.rmSync(tempProfile, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }
  }
  process.exit(process.exitCode ?? 0);
}

main().catch((err) => {
  console.error('[visual-qa] FAILED:', err);
  process.exit(1);
});
