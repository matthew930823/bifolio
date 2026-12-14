import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));

// CLI arguments
const argv = process.argv.slice(2);
function getArg(prefix, fallback) {
  const found = argv.find((a) => a.startsWith(prefix));
  return found ? found.slice(prefix.length) : fallback;
}
const skipBuild = argv.includes('--skip-build');
const version = getArg('--version=', pkg.version).replace(/^v/, '');
const nodeVersion = getArg('--node-version=', 'v22.24.0');
const requestedTargets = getArg('--targets=', 'win-x64,macos-arm64,macos-x64,linux-x64')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const TARGETS = {
  'win-x64': {
    nodeFile: `node-${nodeVersion}-win-x64.zip`,
    nodeInnerBin: `node-${nodeVersion}-win-x64/node.exe`,
    nodeInnerLicense: `node-${nodeVersion}-win-x64/LICENSE`,
    runtimeBinRel: 'runtime/node.exe',
    archiveExt: 'zip',
    launcherName: 'Start-Bifolio.bat',
    launcherExec: false,
    platformLabel: 'Windows (64-bit)',
  },
  'macos-arm64': {
    nodeFile: `node-${nodeVersion}-darwin-arm64.tar.gz`,
    nodeInnerBin: `node-${nodeVersion}-darwin-arm64/bin/node`,
    nodeInnerLicense: `node-${nodeVersion}-darwin-arm64/LICENSE`,
    runtimeBinRel: 'runtime/bin/node',
    archiveExt: 'zip',
    launcherName: 'Start-Bifolio.command',
    launcherExec: true,
    platformLabel: 'macOS (Apple Silicon M1/M2/M3/M4)',
  },
  'macos-x64': {
    nodeFile: `node-${nodeVersion}-darwin-x64.tar.gz`,
    nodeInnerBin: `node-${nodeVersion}-darwin-x64/bin/node`,
    nodeInnerLicense: `node-${nodeVersion}-darwin-x64/LICENSE`,
    runtimeBinRel: 'runtime/bin/node',
    archiveExt: 'zip',
    launcherName: 'Start-Bifolio.command',
    launcherExec: true,
    platformLabel: 'macOS (Intel)',
  },
  'linux-x64': {
    nodeFile: `node-${nodeVersion}-linux-x64.tar.gz`,
    nodeInnerBin: `node-${nodeVersion}-linux-x64/bin/node`,
    nodeInnerLicense: `node-${nodeVersion}-linux-x64/LICENSE`,
    runtimeBinRel: 'runtime/bin/node',
    archiveExt: 'tar.gz',
    launcherName: 'start-bifolio.sh',
    launcherExec: true,
    platformLabel: 'Linux (x64)',
  },
};

const cacheDir = path.join(rootDir, '.release-cache');
const distDir = path.join(rootDir, 'release-dist');
const stagingRoot = path.join(distDir, '_staging');

// ============================================================================
// CRC32 + Pure-Node ZIP (with UNIX POSIX 0755/0644 permissions!)
// ============================================================================
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function toDosTimeDate(date) {
  const year = Math.max(1980, date.getFullYear());
  const dosDate = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  const dosTime = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  return { dosTime, dosDate };
}

function walkFiles(baseDir, prefix = '') {
  const entries = [];
  const items = fs.readdirSync(baseDir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name)
  );
  for (const item of items) {
    const absPath = path.join(baseDir, item.name);
    const relPath = prefix ? `${prefix}/${item.name}` : item.name;
    if (item.isDirectory()) {
      entries.push({ absPath, relPath: `${relPath}/`, isDir: true });
      entries.push(...walkFiles(absPath, relPath));
    } else if (item.isFile()) {
      entries.push({ absPath, relPath, isDir: false });
    }
  }
  return entries;
}

function writeZipArchive(sourceDir, topFolderName, outputZipPath, execRelSet) {
  const entries = [
    { absPath: sourceDir, relPath: '', isDir: true },
    ...walkFiles(sourceDir),
  ];

  const fd = fs.openSync(outputZipPath, 'w');
  const centralRecords = [];
  let offset = 0;

  try {
    for (const entry of entries) {
      const zipRel = entry.relPath ? `${topFolderName}/${entry.relPath}` : `${topFolderName}/`;
      const nameBuf = Buffer.from(zipRel, 'utf8');
      const stat = fs.statSync(entry.absPath);
      const { dosTime, dosDate } = toDosTimeDate(stat.mtime);

      let dataBuf = Buffer.alloc(0);
      let compBuf = Buffer.alloc(0);
      let method = 0;
      let crc = 0;

      if (!entry.isDir) {
        dataBuf = fs.readFileSync(entry.absPath);
        crc = crc32(dataBuf);
        if (dataBuf.length > 0) {
          const deflated = zlib.deflateRawSync(dataBuf, { level: 6 });
          if (deflated.length < dataBuf.length) {
            compBuf = deflated;
            method = 8;
          } else {
            compBuf = dataBuf;
            method = 0;
          }
        }
      }

      const localHeader = Buffer.alloc(30);
      localHeader.writeUInt32LE(0x04034b50, 0);
      localHeader.writeUInt16LE(20, 4); // version needed
      localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
      localHeader.writeUInt16LE(method, 8);
      localHeader.writeUInt16LE(dosTime, 10);
      localHeader.writeUInt16LE(dosDate, 12);
      localHeader.writeUInt32LE(crc, 14);
      localHeader.writeUInt32LE(compBuf.length, 18);
      localHeader.writeUInt32LE(dataBuf.length, 22);
      localHeader.writeUInt16LE(nameBuf.length, 26);
      localHeader.writeUInt16LE(0, 28);

      fs.writeSync(fd, localHeader);
      fs.writeSync(fd, nameBuf);
      if (compBuf.length > 0) {
        fs.writeSync(fd, compBuf);
      }

      const isExec = !entry.isDir && execRelSet.has(entry.relPath);
      const unixMode = entry.isDir ? 0o040755 : isExec ? 0o100755 : 0o100644;
      const dosAttr = entry.isDir ? 0x10 : 0x20;
      const externalAttr = (((unixMode << 16) | dosAttr) >>> 0);

      const cdHeader = Buffer.alloc(46);
      cdHeader.writeUInt32LE(0x02014b50, 0);
      cdHeader.writeUInt16LE((3 << 8) | 20, 4); // version made by: UNIX (3), 2.0
      cdHeader.writeUInt16LE(20, 6);
      cdHeader.writeUInt16LE(0x0800, 8);
      cdHeader.writeUInt16LE(method, 10);
      cdHeader.writeUInt16LE(dosTime, 12);
      cdHeader.writeUInt16LE(dosDate, 14);
      cdHeader.writeUInt32LE(crc, 16);
      cdHeader.writeUInt32LE(compBuf.length, 20);
      cdHeader.writeUInt32LE(dataBuf.length, 24);
      cdHeader.writeUInt16LE(nameBuf.length, 28);
      cdHeader.writeUInt16LE(0, 30);
      cdHeader.writeUInt16LE(0, 32);
      cdHeader.writeUInt16LE(0, 34);
      cdHeader.writeUInt16LE(0, 36);
      cdHeader.writeUInt32LE(externalAttr, 38);
      cdHeader.writeUInt32LE(offset, 42);

      centralRecords.push(Buffer.concat([cdHeader, nameBuf]));
      offset += localHeader.length + nameBuf.length + compBuf.length;
    }

    const cdOffset = offset;
    let cdSize = 0;
    for (const rec of centralRecords) {
      fs.writeSync(fd, rec);
      cdSize += rec.length;
    }

    if (centralRecords.length >= 65535 || cdOffset >= 0xffffffff) {
      throw new Error(
        `Archive exceeds ZIP32 limits (entries=${centralRecords.length}, offset=${cdOffset})`
      );
    }

    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(0, 4);
    eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(centralRecords.length, 8);
    eocd.writeUInt16LE(centralRecords.length, 10);
    eocd.writeUInt32LE(cdSize, 12);
    eocd.writeUInt32LE(cdOffset, 16);
    eocd.writeUInt16LE(0, 20);
    fs.writeSync(fd, eocd);
  } finally {
    fs.closeSync(fd);
  }
}

// ============================================================================
// Pure-Node PAX-aware TAR.GZ Writer (exact POSIX 0755/0644 + arbitrary paths!)
// ============================================================================
function buildTarHeader({ name, mode, size, mtimeSec, typeflag }) {
  const header = Buffer.alloc(512, 0);
  const nameBytes = Buffer.from(name, 'utf8');
  nameBytes.copy(header, 0, 0, Math.min(100, nameBytes.length));

  const writeOctal = (val, start, len) => {
    const str = val.toString(8).padStart(len - 1, '0') + '\0';
    header.write(str, start, len, 'ascii');
  };

  writeOctal(mode, 100, 8);
  writeOctal(0, 108, 8); // uid
  writeOctal(0, 116, 8); // gid
  writeOctal(size, 124, 12);
  writeOctal(mtimeSec, 136, 12);
  header.fill(0x20, 148, 156); // checksum placeholder spaces
  header.write(typeflag, 156, 1, 'ascii');
  header.write('ustar\0', 257, 6, 'ascii');
  header.write('00', 263, 2, 'ascii');

  let sum = 0;
  for (let i = 0; i < 512; i++) sum += header[i];
  const chkStr = sum.toString(8).padStart(6, '0') + '\0 ';
  header.write(chkStr, 148, 8, 'ascii');
  return header;
}

function buildPaxRecord(key, value) {
  const payload = ` ${key}=${value}\n`;
  let totalLen = Buffer.byteLength(payload, 'utf8') + 1;
  while (true) {
    const lenStr = String(totalLen);
    const actual = Buffer.byteLength(lenStr, 'ascii') + Buffer.byteLength(payload, 'utf8');
    if (actual === totalLen) {
      return Buffer.from(lenStr + payload, 'utf8');
    }
    totalLen = actual;
  }
}

function writeStreamChunk(stream, chunk) {
  if (stream.write(chunk)) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const onDrain = () => {
      stream.off('error', onErr);
      resolve();
    };
    const onErr = (err) => {
      stream.off('drain', onDrain);
      reject(err);
    };
    stream.once('drain', onDrain);
    stream.once('error', onErr);
  });
}

async function writeTarGzArchive(sourceDir, topFolderName, outputTarGzPath, execRelSet) {
  const entries = [
    { absPath: sourceDir, relPath: '', isDir: true },
    ...walkFiles(sourceDir),
  ];

  const out = fs.createWriteStream(outputTarGzPath);
  const gzip = zlib.createGzip({ level: 6 });
  const done = new Promise((resolve, reject) => {
    gzip.on('error', reject);
    out.on('error', reject);
    out.on('finish', resolve);
  });
  gzip.pipe(out);

  for (const entry of entries) {
    const tarRel = entry.relPath ? `${topFolderName}/${entry.relPath}` : `${topFolderName}/`;
    const stat = fs.statSync(entry.absPath);
    const mtimeSec = Math.floor(stat.mtimeMs / 1000);
    const dataBuf = entry.isDir ? Buffer.alloc(0) : fs.readFileSync(entry.absPath);
    const isExec = !entry.isDir && execRelSet.has(entry.relPath);
    const mode = entry.isDir ? 0o755 : isExec ? 0o755 : 0o644;
    const typeflag = entry.isDir ? '5' : '0';

    const relBytes = Buffer.from(tarRel, 'utf8');
    const needsPax = relBytes.length > 99 || /[^\x20-\x7e]/.test(tarRel);
    let shortName = tarRel;
    if (needsPax) {
      const paxData = buildPaxRecord('path', tarRel);
      const paxHeader = buildTarHeader({
        name: `PaxHeader/${path.basename(tarRel).slice(0, 80)}`,
        mode: 0o644,
        size: paxData.length,
        mtimeSec,
        typeflag: 'x',
      });
      await writeStreamChunk(gzip, paxHeader);
      await writeStreamChunk(gzip, paxData);
      const paxPad = (512 - (paxData.length % 512)) % 512;
      if (paxPad > 0) await writeStreamChunk(gzip, Buffer.alloc(paxPad, 0));
      shortName = tarRel.replace(/[^\x20-\x7e]/g, '_').slice(0, 99);
    }

    const header = buildTarHeader({
      name: shortName,
      mode,
      size: dataBuf.length,
      mtimeSec,
      typeflag,
    });
    await writeStreamChunk(gzip, header);
    if (dataBuf.length > 0) {
      await writeStreamChunk(gzip, dataBuf);
      const pad = (512 - (dataBuf.length % 512)) % 512;
      if (pad > 0) await writeStreamChunk(gzip, Buffer.alloc(pad, 0));
    }
  }

  // Standard EOF marker: two 512-byte zero blocks
  await writeStreamChunk(gzip, Buffer.alloc(1024, 0));
  gzip.end();
  await done;
}

// ============================================================================
// Helpers: Download + SHA-256 verification + Node extraction
// ============================================================================
function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

async function fetchNodeChecksums() {
  const url = `https://nodejs.org/dist/${nodeVersion}/SHASUMS256.txt`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`無法下載 Node.js 校驗檔 ${url} (HTTP ${res.status})`);
  }
  const text = await res.text();
  const map = new Map();
  for (const line of text.split(/\r?\n/)) {
    const m = line.trim().match(/^([0-9a-f]{64})\s+(.+)$/i);
    if (m) map.set(m[2].trim(), m[1].toLowerCase());
  }
  return map;
}

async function ensureNodeRuntimeArchive(filename, checksumMap) {
  fs.mkdirSync(cacheDir, { recursive: true });
  const localPath = path.join(cacheDir, filename);
  const expectedSha = checksumMap.get(filename);
  if (!expectedSha) {
    throw new Error(`在 Node.js ${nodeVersion} SHASUMS256.txt 中找不到 ${filename}`);
  }

  if (fs.existsSync(localPath)) {
    const actual = sha256File(localPath);
    if (actual === expectedSha) {
      console.log(`[packager] 使用快取的 Node.js 執行環境：${filename} (SHA-256 已驗證)`);
      return localPath;
    }
    console.warn(`[packager] 快取雜湊不符，重新下載 ${filename}...`);
    fs.unlinkSync(localPath);
  }

  const url = `https://nodejs.org/dist/${nodeVersion}/${filename}`;
  console.log(`[packager] 正在下載官方 Node.js 執行環境：${url}`);
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`下載失敗 ${url} (HTTP ${res.status})`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(localPath, buf);

  const actual = sha256File(localPath);
  if (actual !== expectedSha) {
    fs.unlinkSync(localPath);
    throw new Error(`SHA-256 驗證失敗 (${filename})：預期 ${expectedSha}，實得 ${actual}`);
  }
  console.log(`[packager] 下載並驗證 SHA-256 完成：${filename}`);
  return localPath;
}

function extractMembersFromArchive(archivePath, members, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  const isZip = archivePath.endsWith('.zip');
  let res;
  if (isZip && process.platform === 'linux') {
    res = spawnSync('unzip', ['-q', '-o', archivePath, ...members, '-d', destDir], {
      stdio: 'inherit',
    });
  } else if (isZip) {
    // Windows 10/11 and macOS both ship bsdtar which supports .zip natively
    res = spawnSync('tar', ['-xf', archivePath, '-C', destDir, ...members], {
      stdio: 'inherit',
    });
  } else {
    res = spawnSync('tar', ['-xzf', archivePath, '-C', destDir, ...members], {
      stdio: 'inherit',
    });
  }
  if (res.status !== 0) {
    throw new Error(`解壓縮 ${path.basename(archivePath)} 失敗 (exit code ${res.status ?? 1})`);
  }
}

// ============================================================================
// Platform Launchers & Portable README
// ============================================================================
function buildWinLauncher() {
  // Pure ASCII + CRLF to avoid cmd.exe UTF-8 seek bugs even inside Chinese folder paths
  return [
    '@echo off',
    'setlocal',
    'title Bifolio Paper Reader',
    'cd /d "%~dp0"',
    'chcp 65001 >nul',
    '',
    'if not exist "%~dp0runtime\\node.exe" (',
    '  echo.',
    '  echo [Bifolio] Missing runtime\\node.exe.',
    '  echo Please extract the entire ZIP archive before running Start-Bifolio.bat.',
    '  echo.',
    '  pause',
    '  exit /b 1',
    ')',
    '',
    '"%~dp0runtime\\node.exe" "%~dp0scripts\\launch-portable.mjs" %*',
    'if errorlevel 1 (',
    '  echo.',
    '  echo [Bifolio] Startup failed. See details above.',
    '  pause',
    ')',
    '',
  ].join('\r\n');
}

function buildMacLauncher() {
  return [
    '#!/usr/bin/env bash',
    'set -euo pipefail',
    '',
    'DIR="$(cd "$(dirname "$0")" && pwd)"',
    'cd "$DIR"',
    '',
    'if [ ! -x "$DIR/runtime/bin/node" ]; then',
    '  chmod +x "$DIR/runtime/bin/node" 2>/dev/null || true',
    'fi',
    '',
    'exec "$DIR/runtime/bin/node" "$DIR/scripts/launch-portable.mjs" "$@"',
    '',
  ].join('\n');
}

function buildLinuxLauncher() {
  return [
    '#!/usr/bin/env bash',
    'set -euo pipefail',
    '',
    'DIR="$(cd "$(dirname "$0")" && pwd)"',
    'cd "$DIR"',
    '',
    'if [ ! -x "$DIR/runtime/bin/node" ]; then',
    '  chmod +x "$DIR/runtime/bin/node" 2>/dev/null || true',
    'fi',
    '',
    'exec "$DIR/runtime/bin/node" "$DIR/scripts/launch-portable.mjs" "$@"',
    '',
  ].join('\n');
}

function buildPortableReadme(targetKey, spec) {
  const isWin = targetKey === 'win-x64';
  const isMac = targetKey.startsWith('macos-');

  const lines = [
    `Bifolio v${version} — 免安裝攜帶版 (${spec.platformLabel})`,
    '============================================================',
    '',
    '【快速啟動】',
  ];

  if (isWin) {
    lines.push(
      '1. 請先將整個 ZIP 完整解壓縮到任一資料夾（不要在壓縮檔預覽內直接點開）。',
      '2. 雙擊「Start-Bifolio.bat」，等待 1～2 秒便會自動開啟瀏覽器。',
      '3. 使用期間請保持黑色視窗開啟；結束時關閉視窗或按 Ctrl+C 即可停止。',
      '4. 無需另外安裝 Node.js、Git 或任何外掛。'
    );
  } else if (isMac) {
    lines.push(
      '1. 解壓縮後，雙擊「Start-Bifolio.command」即可自動啟動並開啟瀏覽器。',
      '2. 若首次開啟時 macOS 提示無法驗證開發者：',
      '   - 方法一：對「Start-Bifolio.command」按右鍵 →「打開」；或',
      '   - 方法二：在終端機執行一次：xattr -cr <解壓後的 Bifolio 資料夾路徑>',
      '3. 使用期間請保持終端機視窗開啟；結束時按 Ctrl+C 即可停止。'
    );
  } else {
    lines.push(
      '1. 解壓縮後於終端機執行：./start-bifolio.sh',
      '2. 啟動完成會自動開啟瀏覽器（預設 http://localhost:3000，若被佔用將自動換埠）。',
      '3. 結束時按 Ctrl+C 即可停止。'
    );
  }

  lines.push(
    '',
    '【資料與隱私說明】',
    '- 本機優先：您的 PDF、翻譯快取、螢光標記、筆記、術語表與 API Key 皆儲存在瀏覽器本機（IndexedDB / localStorage）。',
    '- 升級新版本時，只要繼續使用同一台電腦與瀏覽器（預設 Port 3000），既有書架與筆記都會完整保留。',
    '- 預設免費引擎免填 API Key 即可翻譯；若需更高品質精譯，可在右上角「翻譯設定」填入 Gemini / OpenAI / DeepSeek / Claude / 本機 Ollama。',
    '',
    '【內含元件授權】',
    '- Bifolio：MIT License（詳見本資料夾 LICENSE）',
    `- 內建 Node.js ${nodeVersion} 官方執行環境：MIT License（詳見 runtime/NODE-LICENSE.txt）`,
    '',
    '【原始碼與更新】',
    'https://github.com/matthew930823/bifolio',
    ''
  );

  return lines.join(isWin ? '\r\n' : '\n');
}

// ============================================================================
// Verification Gate: Assert standalone app contains ZERO OS-specific binaries
// ============================================================================
function assertPureJsStandalone(standaloneDir) {
  const badExt = new Set(['.node', '.dll', '.so', '.dylib', '.exe']);
  const found = [];

  function scan(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        scan(full);
      } else if (entry.isFile()) {
        if (badExt.has(path.extname(entry.name).toLowerCase())) {
          found.push(path.relative(standaloneDir, full));
        }
      }
    }
  }
  scan(standaloneDir);

  if (found.length > 0) {
    throw new Error(
      `Standalone 輸出包含平台相依原生二進位檔，無法跨平台打包：\n  - ${found.join('\n  - ')}`
    );
  }
}

// ============================================================================
// Main Pipeline
// ============================================================================
async function main() {
  for (const t of requestedTargets) {
    if (!TARGETS[t]) {
      throw new Error(`不支援的目標平台：${t}（可用：${Object.keys(TARGETS).join(', ')}）`);
    }
  }

  // 1. Build Next.js standalone bundle
  if (!skipBuild) {
    console.log('[packager] 正在複製 PDF.js Worker...');
    const workerRes = spawnSync(process.execPath, [path.join(rootDir, 'scripts', 'copy-pdf-worker.mjs')], {
      cwd: rootDir,
      stdio: 'inherit',
    });
    if (workerRes.status !== 0) process.exit(workerRes.status ?? 1);

    console.log('[packager] 正在以 standalone 模式建置 Bifolio...');
    const nextBin = path.join(rootDir, 'node_modules', 'next', 'dist', 'bin', 'next');
    const buildRes = spawnSync(process.execPath, [nextBin, 'build'], {
      cwd: rootDir,
      stdio: 'inherit',
      env: { ...process.env, BIFOLIO_STANDALONE: '1' },
    });
    if (buildRes.status !== 0) process.exit(buildRes.status ?? 1);
  }

  const standaloneDir = path.join(rootDir, '.next', 'standalone');
  const staticDir = path.join(rootDir, '.next', 'static');
  const publicDir = path.join(rootDir, 'public');
  const workerPath = path.join(publicDir, 'pdf.worker.min.mjs');

  if (!fs.existsSync(path.join(standaloneDir, 'server.js'))) {
    throw new Error('找不到 .next/standalone/server.js，請先執行 standalone 建置。');
  }
  if (!fs.existsSync(workerPath)) {
    throw new Error('找不到 public/pdf.worker.min.mjs，請先執行 scripts/copy-pdf-worker.mjs。');
  }

  assertPureJsStandalone(standaloneDir);
  console.log('[packager] 已驗證 .next/standalone 為 100% 純 JS（零平台原生二進位檔）');

  // 2. Fetch official Node.js SHA-256 checksums
  const checksumMap = await fetchNodeChecksums();
  fs.mkdirSync(distDir, { recursive: true });
  fs.rmSync(stagingRoot, { recursive: true, force: true });

  const outputs = [];

  for (const targetKey of requestedTargets) {
    const spec = TARGETS[targetKey];
    const folderName = `Bifolio-v${version}-${targetKey}`;
    const stageDir = path.join(stagingRoot, folderName);
    const nodeExtractDir = path.join(stagingRoot, `_node_${targetKey}`);

    console.log(`\n[packager] === 打包 ${folderName} ===`);
    const nodeArchivePath = await ensureNodeRuntimeArchive(spec.nodeFile, checksumMap);

    // Extract ONLY node binary + LICENSE
    extractMembersFromArchive(
      nodeArchivePath,
      [spec.nodeInnerBin, spec.nodeInnerLicense],
      nodeExtractDir
    );

    // Assemble portable folder
    fs.mkdirSync(stageDir, { recursive: true });

    // a) runtime/
    const dstNodeBin = path.join(stageDir, ...spec.runtimeBinRel.split('/'));
    fs.mkdirSync(path.dirname(dstNodeBin), { recursive: true });
    fs.copyFileSync(path.join(nodeExtractDir, ...spec.nodeInnerBin.split('/')), dstNodeBin);
    fs.copyFileSync(
      path.join(nodeExtractDir, ...spec.nodeInnerLicense.split('/')),
      path.join(stageDir, 'runtime', 'NODE-LICENSE.txt')
    );

    // b) app/ (standalone server + static assets + public assets)
    const appDir = path.join(stageDir, 'app');
    fs.cpSync(standaloneDir, appDir, { recursive: true });
    fs.cpSync(staticDir, path.join(appDir, '.next', 'static'), { recursive: true });
    fs.cpSync(publicDir, path.join(appDir, 'public'), { recursive: true });

    // c) scripts/launch-portable.mjs
    const scriptsDst = path.join(stageDir, 'scripts');
    fs.mkdirSync(scriptsDst, { recursive: true });
    fs.copyFileSync(
      path.join(rootDir, 'scripts', 'launch-portable.mjs'),
      path.join(scriptsDst, 'launch-portable.mjs')
    );

    // d) Top-level launcher, LICENSE, README.txt
    const launcherContent =
      targetKey === 'win-x64'
        ? buildWinLauncher()
        : targetKey.startsWith('macos-')
          ? buildMacLauncher()
          : buildLinuxLauncher();
    fs.writeFileSync(path.join(stageDir, spec.launcherName), launcherContent, 'utf8');
    fs.copyFileSync(path.join(rootDir, 'LICENSE'), path.join(stageDir, 'LICENSE'));
    fs.writeFileSync(
      path.join(stageDir, 'README.txt'),
      buildPortableReadme(targetKey, spec),
      'utf8'
    );

    // e) Package archive with exact POSIX executable bits
    const execSet = new Set();
    if (spec.launcherExec) {
      execSet.add(spec.launcherName);
      execSet.add(spec.runtimeBinRel);
    }

    const archiveFilename = `${folderName}.${spec.archiveExt}`;
    const archivePath = path.join(distDir, archiveFilename);
    if (spec.archiveExt === 'zip') {
      writeZipArchive(stageDir, folderName, archivePath, execSet);
    } else {
      await writeTarGzArchive(stageDir, folderName, archivePath, execSet);
    }

    const sizeMb = (fs.statSync(archivePath).size / (1024 * 1024)).toFixed(2);
    const digest = sha256File(archivePath);
    outputs.push({ filename: archiveFilename, sizeMb, digest });
    console.log(`[packager] 完成：${archiveFilename} (${sizeMb} MB, SHA-256: ${digest.slice(0, 12)}...)`);
  }

  // Clean staging dir
  fs.rmSync(stagingRoot, { recursive: true, force: true });

  // Write SHA256SUMS.txt
  const sumsContent = outputs.map((o) => `${o.digest}  ${o.filename}`).join('\n') + '\n';
  fs.writeFileSync(path.join(distDir, 'SHA256SUMS.txt'), sumsContent, 'utf8');

  console.log('\n[packager] 全部平台攜帶版打包完成！輸出位置：');
  for (const o of outputs) {
    console.log(`  - ${path.join(distDir, o.filename)} (${o.sizeMb} MB)`);
  }
  console.log(`  - ${path.join(distDir, 'SHA256SUMS.txt')}`);
}

main().catch((err) => {
  console.error('\n[packager] 打包失敗：', err);
  process.exit(1);
});
