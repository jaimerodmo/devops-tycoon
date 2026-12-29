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

    // 1. Phase 3 — Crew, Engineer, Courier with cart & diegetic bubbles
    await cdp.send('Page.navigate', { url: `${BASE_URL}/?visualShowcase=phase3_crew` });
    await waitForShowcaseReady(cdp);
    await sleep(350);
    await cdp.eval("window.__DEVOPS_VISUAL_QA__.stagePhase3Showcase('crew')");
    const atlasStats = await cdp.eval('window.__DEVOPS_VISUAL_QA__.getAtlasStats()');
    console.log('[visual-qa] atlas stats:', JSON.stringify(atlasStats));
    await sleep(450);
    await saveScreenshot(cdp, 'phase3-crew-and-bubbles.png');

    // 2. Phase 3 — Close zoom on DevOps Office with seated Engineer in Debug mode
    await cdp.send('Page.navigate', { url: `${BASE_URL}/?visualShowcase=phase3_debug` });
    await waitForShowcaseReady(cdp);
    await sleep(350);
    await cdp.eval("window.__DEVOPS_VISUAL_QA__.stagePhase3Showcase('debug')");
    await sleep(450);
    await saveScreenshot(cdp, 'phase3-zoom-office-debug.png');

    // 3. Phase 3 — Blackout emergency atmosphere, pixel flames/smoke & OC2 particles
    await cdp.send('Page.navigate', { url: `${BASE_URL}/?visualShowcase=phase3_blackout` });
    await waitForShowcaseReady(cdp);
    await sleep(350);
    await cdp.eval("window.__DEVOPS_VISUAL_QA__.stagePhase3Showcase('blackout')");
    await sleep(450);
    await saveScreenshot(cdp, 'phase3-blackout-and-faults.png');

    // 4. Phase 3 — Pixel-art Bayer-dithered thermal tactical lens + 0.25 tray auto-fade
    await cdp.send('Page.navigate', { url: `${BASE_URL}/?visualShowcase=phase3_thermal` });
    await waitForShowcaseReady(cdp);
    await sleep(350);
    await cdp.eval("window.__DEVOPS_VISUAL_QA__.stagePhase3Showcase('thermal')");
    await sleep(450);
    await saveScreenshot(cdp, 'phase3-thermal-lens.png');

    if (cdp.errors.length > 0) {
      console.error('[visual-qa] Browser errors detected:\n' + cdp.errors.join('\n'));
      process.exitCode = 1;
    } else {
      console.log('[visual-qa] All 4 Phase 3 captures completed with 0 browser errors.');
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
    process.exit(process.exitCode ?? 0);
  }
}

main().catch((err) => {
  console.error('[visual-qa] FAILED:', err);
  process.exit(1);
});
