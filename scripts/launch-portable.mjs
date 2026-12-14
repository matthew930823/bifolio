import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const appDir = path.join(rootDir, 'app');
const serverEntry = path.join(appDir, 'server.js');
const args = new Set(process.argv.slice(2));
const noBrowser = args.has('--no-browser');

function probeBifolioOnPort(port) {
  return new Promise((resolve) => {
    const req = http.get(
      { host: '127.0.0.1', port, path: '/', timeout: 700 },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          body += chunk;
          if (body.length > 4096) res.destroy();
        });
        res.on('end', () => {
          resolve(res.statusCode === 200 && body.includes('Bifolio'));
        });
        res.on('close', () => {
          resolve(res.statusCode === 200 && body.includes('Bifolio'));
        });
      }
    );
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

function isPortFree(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.unref();
    server.on('error', () => resolve(false));
    server.listen(port, '127.0.0.1', () => {
      server.close(() => resolve(true));
    });
  });
}

async function findAvailablePort(startPort = 3000, maxAttempts = 20) {
  for (let p = startPort; p < startPort + maxAttempts; p++) {
    if (await isPortFree(p)) return p;
  }
  return startPort;
}

function openBrowser(url) {
  if (noBrowser) return;
  try {
    if (process.platform === 'win32') {
      spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch {
    console.log(`[Bifolio] 請手動開啟瀏覽器前往：${url}`);
  }
}

async function waitForServerReady(port, timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await probeBifolioOnPort(port)) {
      return true;
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  return false;
}

function printBanner(url) {
  console.log('');
  console.log('==========================================================');
  console.log('  Bifolio — 原排版雙語學術論文閱讀器（免安裝攜帶版）已啟動');
  console.log(`  網址：${url}`);
  console.log('  提示：保持此視窗開啟即可使用，關閉視窗或按 Ctrl+C 停止');
  console.log('==========================================================');
  console.log('');
}

async function main() {
  if (!fs.existsSync(serverEntry)) {
    console.error(`[Bifolio] 找不到伺服器檔案：${serverEntry}`);
    console.error('[Bifolio] 請確認壓縮包已完整解壓縮後再執行。');
    process.exit(1);
  }

  const requestedPort = Number.parseInt(process.env.PORT || '3000', 10) || 3000;

  // 1. Reuse existing running instance on the preferred port
  if (await probeBifolioOnPort(requestedPort)) {
    const existingUrl = `http://localhost:${requestedPort}`;
    console.log(`[Bifolio] 偵測到系統已在執行中，直接開啟瀏覽器：${existingUrl}`);
    openBrowser(existingUrl);
    return;
  }

  // 2. Pick a free loopback port (127.0.0.1 avoids Windows Firewall prompts)
  const port = await findAvailablePort(requestedPort);
  const url = `http://localhost:${port}`;
  console.log(`[Bifolio] 正在啟動本機閱讀伺服器（Port ${port}）...`);

  const serverChild = spawn(process.execPath, [serverEntry], {
    cwd: appDir,
    stdio: 'inherit',
    env: {
      ...process.env,
      NODE_ENV: 'production',
      HOSTNAME: '127.0.0.1',
      PORT: String(port),
    },
  });

  const cleanup = () => {
    if (!serverChild.killed) {
      serverChild.kill();
    }
  };
  process.on('SIGINT', () => {
    cleanup();
    process.exit(0);
  });
  process.on('SIGTERM', () => {
    cleanup();
    process.exit(0);
  });

  serverChild.on('exit', (code) => {
    process.exit(code ?? 0);
  });

  const ready = await waitForServerReady(port);
  if (ready) {
    printBanner(url);
    openBrowser(url);
  } else {
    console.warn(`[Bifolio] 伺服器啟動較慢，請稍後手動開啟瀏覽器前往：${url}`);
  }
}

main().catch((err) => {
  console.error('[Bifolio] 啟動時發生未預期錯誤：', err);
  process.exit(1);
});
