import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const args = new Set(process.argv.slice(2));
const noBrowser = args.has('--no-browser');
const forceRebuild = args.has('--rebuild');

function hasCommand(cmd) {
  const probe =
    process.platform === 'win32'
      ? spawnSync('cmd.exe', ['/d', '/s', '/c', `${cmd} --version`], { stdio: 'ignore' })
      : spawnSync(cmd, ['--version'], { stdio: 'ignore' });
  return probe.status === 0;
}

function getPackageManager() {
  if (hasCommand('pnpm')) return 'pnpm';
  if (hasCommand('npm')) return 'npm';
  return null;
}

function runSyncOrExit(cmd, cmdArgs, label) {
  console.log(`\n[Bifolio] ${label}...`);
  const isNodeExe = cmd === process.execPath;
  const res =
    process.platform === 'win32' && !isNodeExe
      ? spawnSync('cmd.exe', ['/d', '/s', '/c', [cmd, ...cmdArgs].join(' ')], {
          cwd: rootDir,
          stdio: 'inherit',
        })
      : spawnSync(cmd, cmdArgs, {
          cwd: rootDir,
          stdio: 'inherit',
        });
  if (res.status !== 0) {
    console.error(`\n[Bifolio] 執行失敗（exit code ${res.status ?? 1}）：${label}`);
    process.exit(res.status ?? 1);
  }
}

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

async function waitForServerReady(port, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await probeBifolioOnPort(port)) {
      return true;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

function printBanner(url) {
  console.log('');
  console.log('==========================================================');
  console.log('  Bifolio — 原排版雙語學術論文閱讀器 已啟動');
  console.log(`  網址：${url}`);
  console.log('  提示：保持此視窗開啟即可使用，關閉視窗或按 Ctrl+C 停止');
  console.log('==========================================================');
  console.log('');
}

async function main() {
  const requestedPort = Number.parseInt(process.env.PORT || '3000', 10) || 3000;

  // 1. If Bifolio is already running on the preferred port, open it immediately!
  if (await probeBifolioOnPort(requestedPort)) {
    const existingUrl = `http://localhost:${requestedPort}`;
    console.log(`[Bifolio] 偵測到系統已在執行中，直接開啟瀏覽器：${existingUrl}`);
    openBrowser(existingUrl);
    return;
  }

  // 2. Ensure dependencies are installed on first run
  const nextBin = path.join(rootDir, 'node_modules', 'next', 'dist', 'bin', 'next');
  const pm = getPackageManager();
  if (!fs.existsSync(nextBin)) {
    if (!pm) {
      console.error('[Bifolio] 找不到 pnpm 或 npm，請先安裝 Node.js (https://nodejs.org/)。');
      process.exit(1);
    }
    runSyncOrExit(pm, ['install'], `首次啟動，正在透過 ${pm} 安裝相依套件`);
  }

  // 3. Ensure local PDF.js worker exists
  const workerPath = path.join(rootDir, 'public', 'pdf.worker.min.mjs');
  if (!fs.existsSync(workerPath)) {
    runSyncOrExit(process.execPath, [path.join(rootDir, 'scripts', 'copy-pdf-worker.mjs')], '複製 PDF.js Worker');
  }

  // 4. Build production bundle if missing or rebuild requested
  const buildIdPath = path.join(rootDir, '.next', 'BUILD_ID');
  if (forceRebuild || !fs.existsSync(buildIdPath)) {
    runSyncOrExit(
      process.execPath,
      [nextBin, 'build'],
      '首次啟動正在最佳化建置系統（僅第一次需要約 10~20 秒）'
    );
  }

  // 5. Choose a clean free port
  const port = await findAvailablePort(requestedPort);
  const url = `http://localhost:${port}`;
  console.log(`[Bifolio] 正在啟動本機閱讀伺服器（Port ${port}）...`);

  const serverChild = spawn(process.execPath, [nextBin, 'start', '-p', String(port)], {
    cwd: rootDir,
    stdio: 'inherit',
    env: { ...process.env, PORT: String(port) },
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
