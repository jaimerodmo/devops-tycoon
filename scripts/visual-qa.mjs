import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const OUT_DIR = path.resolve(process.cwd(), 'tmp/visual-qa');
const VIEWPORT_W = 390;
const VIEWPORT_H = 844;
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

    // 1. Full CPD wide-aisles view with Nano Banana sprites & zero glass containment (390x844)
    await cdp.send('Page.navigate', { url: `${BASE_URL}/?visualShowcase=nb_full_cpd` });
    await waitForShowcaseReady(cdp);
    await cdp.eval(`window.__DEVOPS_VISUAL_QA__.stageNanoBananaShowcase('full_cpd')`);
    await sleep(600);
    const atlasStats = await cdp.eval('window.__DEVOPS_VISUAL_QA__.getAtlasStats()');
    console.log('[visual-qa] atlas stats:', JSON.stringify(atlasStats));
    const m0 = await runLayoutAudit(cdp, 'nb-full-cpd-390x844');
    await saveScreenshot(cdp, 'nb-full-cpd-wide-aisles.png');

    // 2. Close-up 2.5x scale check: DevOps Engineer right next to Rack 10U (~1.43x ratio)
    await cdp.send('Page.navigate', { url: `${BASE_URL}/?visualShowcase=nb_scale_check` });
    await waitForShowcaseReady(cdp);
    await cdp.eval(`window.__DEVOPS_VISUAL_QA__.stageNanoBananaShowcase('scale_check')`);
    await sleep(550);
    await saveScreenshot(cdp, 'nb-scale-rack-vs-devops.png');

    // 3. Sprites gallery zoom: yellow generators, A/C CRAC, towers, firewalls, office, engineer
    await cdp.send('Page.navigate', { url: `${BASE_URL}/?visualShowcase=nb_sprites_gallery` });
    await waitForShowcaseReady(cdp);
    await cdp.eval(`window.__DEVOPS_VISUAL_QA__.stageNanoBananaShowcase('sprites_gallery')`);
    await sleep(550);
    await saveScreenshot(cdp, 'nb-sprites-gallery.png');

    // 4. 10U Rack Front View Modal open at 375x812 with ON/OFF/OC1/OC2/FAULT servers
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 375,
      height: 812,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await cdp.send('Page.navigate', { url: `${BASE_URL}/?visualShowcase=nb_rack_10u_modal` });
    await waitForShowcaseReady(cdp);
    await sleep(600);
    await saveScreenshot(cdp, 'nb-rack-10u-modal.png');

    // 5. Full 2x2 wings expansion view verifying wide-aisle continuity & zero shift (390x844)
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: VIEWPORT_W,
      height: VIEWPORT_H,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await cdp.send('Page.navigate', { url: `${BASE_URL}/?visualShowcase=nb_wings_expansion` });
    await waitForShowcaseReady(cdp);
    await cdp.eval(`window.__DEVOPS_VISUAL_QA__.stageNanoBananaShowcase('wings_expansion')`);
    await sleep(650);
    const m3 = await runLayoutAudit(cdp, 'nb-wings-expansion-390x844');
    await saveScreenshot(cdp, 'nb-wings-expansion.png');

    const auditFailed =
      m0.overflowX ||
      m3.overflowX ||
      m0.okrOverlapsCam ||
      m3.okrOverlapsCam ||
      m0.okrOverlapsTop ||
      m0.camOverlapsTop ||
      m0.minDockBtn < 44 ||
      m0.minHudBtn < 44;

    if (cdp.errors.length > 0 || auditFailed) {
      if (cdp.errors.length > 0) {
        console.error('[visual-qa] Browser errors detected:\n' + cdp.errors.join('\n'));
      }
      if (auditFailed) {
        console.error('[visual-qa] Layout audit assertions failed!');
      }
      process.exitCode = 1;
    } else {
      console.log('[visual-qa] All 5 visual QA captures & 390x844 geometry audits PASSED with 0 browser errors.');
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
