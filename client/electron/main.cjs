const { app, BrowserWindow, ipcMain, net, shell } = require('electron');
const { execFile, spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { promisify } = require('node:util');

// Maximize WebGL2/ANGLE hardware throughput on Windows Electron (dedicated GPU + zero-copy rasterization)
if (process.platform === 'win32') {
  app.commandLine.appendSwitch('force_high_performance_gpu');
  app.commandLine.appendSwitch('enable-gpu-rasterization');
  app.commandLine.appendSwitch('enable-zero-copy');
  app.commandLine.appendSwitch('ignore-gpu-blocklist');
}

const execFileAsync = promisify(execFile);

const GITHUB_RELEASES_API =
  'https://api.github.com/repos/averageomen/TimberTower/releases?per_page=8';
const GITHUB_RELEASE_API =
  'https://api.github.com/repos/averageomen/TimberTower/releases/latest';
const GITHUB_COMPARE_API_PREFIX =
  'https://api.github.com/repos/averageomen/TimberTower/compare/';
const GITHUB_RELEASES_PAGE =
  'https://github.com/averageomen/TimberTower/releases';

let mainWindow = null;

function compareSemver(a, b) {
  const cleanA = String(a).replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const cleanB = String(b).replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(cleanA.length, cleanB.length, 3);
  for (let i = 0; i < len; i++) {
    const partA = cleanA[i] ?? 0;
    const partB = cleanB[i] ?? 0;
    if (partA > partB) return 1;
    if (partA < partB) return -1;
  }
  return 0;
}

function selectAssetForCurrentMode(assets) {
  if (!Array.isArray(assets)) return null;

  if (process.platform === 'darwin') {
    const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
    const archRegex = new RegExp(`(mac|darwin|osx).*${arch}|${arch}.*(mac|darwin|osx)`, 'i');

    // Prefer .zip for seamless in-place .app bundle self-update on macOS
    const archZip = assets.find(
      (a) => /\.zip$/i.test(a.name || '') && archRegex.test(a.name || '')
    );
    if (archZip) return archZip;

    const universalZip = assets.find(
      (a) => /\.zip$/i.test(a.name || '') && /(universal|mac|darwin|osx)/i.test(a.name || '')
    );
    if (universalZip) return universalZip;

    const anyZip = assets.find((a) => /\.zip$/i.test(a.name || ''));
    if (anyZip) return anyZip;

    // Fallback to .dmg installer
    const archDmg = assets.find(
      (a) => /\.dmg$/i.test(a.name || '') && archRegex.test(a.name || '')
    );
    if (archDmg) return archDmg;

    return assets.find((a) => /\.dmg$/i.test(a.name || '')) ?? null;
  }

  const isPortable = Boolean(process.env.PORTABLE_EXECUTABLE_FILE);

  if (isPortable) {
    const portableAsset = assets.find((asset) =>
      /portable.*\.exe$/i.test(asset.name || '')
    );
    if (portableAsset) return portableAsset;
  } else {
    const setupAsset = assets.find((asset) =>
      /setup.*\.exe$/i.test(asset.name || '')
    );
    if (setupAsset) return setupAsset;
  }

  return (
    assets.find((asset) => /\.exe$/i.test(asset.name || '')) ?? null
  );
}

function findAppBundleInDir(dirPath) {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory() && entry.name.endsWith('.app')) {
      return path.join(dirPath, entry.name);
    }
  }
  for (const entry of entries) {
    if (entry.isDirectory() && !entry.name.startsWith('.')) {
      const nested = findAppBundleInDir(path.join(dirPath, entry.name));
      if (nested) return nested;
    }
  }
  return null;
}

function resolveCurrentMacAppBundlePath() {
  // process.execPath on macOS is `<AppName>.app/Contents/MacOS/<Executable>`
  const marker = '.app/Contents/MacOS/';
  const idx = process.execPath.indexOf(marker);
  if (idx !== -1) {
    return process.execPath.slice(0, idx + 4);
  }
  return null;
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    fullscreen: true,
    title: 'Timber Stack — 3D Multiplayer Jenga',
    autoHideMenuBar: process.platform !== 'darwin',
    backgroundColor: '#16110d',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });

  // Auto-grant pointerLock & fullscreen permissions for seamless Standoff FPS aiming
  mainWindow.webContents.session.setPermissionRequestHandler((_wc, permission, callback) => {
    if (permission === 'pointerLock' || permission === 'fullscreen') {
      callback(true);
      return;
    }
    callback(false);
  });
  mainWindow.webContents.session.setPermissionCheckHandler((_wc, permission) => {
    if (permission === 'pointerLock' || permission === 'fullscreen') {
      return true;
    }
    return false;
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

ipcMain.handle('updater:get-version', () => app.getVersion());

function getAiLearningFilePath() {
  return path.join(app.getPath('userData'), 'ai-learning-data.json');
}

ipcMain.handle('ai:load-data', async () => {
  try {
    const filePath = getAiLearningFilePath();
    if (!fs.existsSync(filePath)) return null;
    return await fs.promises.readFile(filePath, 'utf8');
  } catch {
    return null;
  }
});

ipcMain.handle('ai:save-data', async (_event, jsonStr) => {
  try {
    if (typeof jsonStr !== 'string' || jsonStr.length > 8_000_000) return false;
    const filePath = getAiLearningFilePath();
    await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
    const tmpPath = `${filePath}.tmp`;
    await fs.promises.writeFile(tmpPath, jsonStr, 'utf8');
    await fs.promises.rename(tmpPath, filePath);
    return true;
  } catch {
    return false;
  }
});

function getReplaysDirPath() {
  return path.join(app.getPath('userData'), 'replays');
}

function getReplaysIndexPath() {
  return path.join(getReplaysDirPath(), 'index.json');
}

function sanitizeReplayId(id) {
  return String(id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
}

async function readReplayIndex() {
  try {
    const idxPath = getReplaysIndexPath();
    if (!fs.existsSync(idxPath)) return [];
    const raw = await fs.promises.readFile(idxPath, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeReplayIndex(entries) {
  const dir = getReplaysDirPath();
  await fs.promises.mkdir(dir, { recursive: true });
  const idxPath = getReplaysIndexPath();
  const tmpPath = `${idxPath}.tmp`;
  await fs.promises.writeFile(tmpPath, JSON.stringify(entries), 'utf8');
  await fs.promises.rename(tmpPath, idxPath);
}

ipcMain.handle('replays:list', async () => {
  return await readReplayIndex();
});

ipcMain.handle('replays:save', async (_event, meta, payloadJson) => {
  try {
    const safeId = sanitizeReplayId(meta && meta.id);
    if (!safeId || typeof payloadJson !== 'string' || payloadJson.length > 60_000_000) {
      return false;
    }
    const dir = getReplaysDirPath();
    await fs.promises.mkdir(dir, { recursive: true });
    const filePath = path.join(dir, `${safeId}.json`);
    const tmpPath = `${filePath}.tmp`;
    await fs.promises.writeFile(tmpPath, payloadJson, 'utf8');
    await fs.promises.rename(tmpPath, filePath);

    const list = await readReplayIndex();
    const filtered = list.filter((item) => item && item.id !== safeId);
    filtered.unshift({ ...meta, id: safeId });
    await writeReplayIndex(filtered.slice(0, 80));
    return true;
  } catch {
    return false;
  }
});

ipcMain.handle('replays:load', async (_event, id) => {
  try {
    const safeId = sanitizeReplayId(id);
    if (!safeId) return null;
    const filePath = path.join(getReplaysDirPath(), `${safeId}.json`);
    if (!fs.existsSync(filePath)) return null;
    return await fs.promises.readFile(filePath, 'utf8');
  } catch {
    return null;
  }
});

ipcMain.handle('replays:rename', async (_event, id, newName) => {
  try {
    const safeId = sanitizeReplayId(id);
    const trimmed = String(newName || '').trim().slice(0, 80);
    if (!safeId || !trimmed) return false;
    const list = await readReplayIndex();
    const next = list.map((item) =>
      item && item.id === safeId ? { ...item, name: trimmed } : item
    );
    await writeReplayIndex(next);

    const filePath = path.join(getReplaysDirPath(), `${safeId}.json`);
    if (fs.existsSync(filePath)) {
      try {
        const raw = await fs.promises.readFile(filePath, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && parsed.meta) {
          parsed.meta.name = trimmed;
          const tmpPath = `${filePath}.tmp`;
          await fs.promises.writeFile(tmpPath, JSON.stringify(parsed), 'utf8');
          await fs.promises.rename(tmpPath, filePath);
        }
      } catch {
        // Metadata index already updated
      }
    }
    return true;
  } catch {
    return false;
  }
});

ipcMain.handle('replays:delete', async (_event, id) => {
  try {
    const safeId = sanitizeReplayId(id);
    if (!safeId) return false;
    const list = await readReplayIndex();
    const next = list.filter((item) => item && item.id !== safeId);
    await writeReplayIndex(next);
    const filePath = path.join(getReplaysDirPath(), `${safeId}.json`);
    if (fs.existsSync(filePath)) {
      await fs.promises.unlink(filePath).catch(() => {});
    }
    return true;
  } catch {
    return false;
  }
});

ipcMain.handle('window:lock-pointer', async (event) => {
  try {
    // Execute with userGesture=true so Standoff auto-locks pointer immediately without requiring a click
    await event.sender.executeJavaScript(
      '(() => { try { const c = document.querySelector("canvas"); if (c && document.pointerLockElement !== c) { const p = c.requestPointerLock?.(); if (p && typeof p.catch === "function") p.catch(() => {}); } } catch {} })()',
      true
    );
    return true;
  } catch {
    return false;
  }
});

function isCompareLinkOnlyBody(body) {
  const trimmed = String(body || '').trim();
  if (!trimmed) return true;
  const nonEmptyLines = trimmed
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  return (
    nonEmptyLines.length > 0 &&
    nonEmptyLines.every((line) =>
      /^\*\*Full Changelog\*\*:|^Full Changelog:|^https?:\/\/github\.com\/.+\/compare\//i.test(
        line
      )
    )
  );
}

async function enrichReleaseBodyFromCompare(rawBody, tagName, previousTagName) {
  const trimmed = String(rawBody || '').trim();
  if (!isCompareLinkOnlyBody(trimmed)) {
    return trimmed;
  }

  let compareRange = null;
  const match = trimmed.match(/\/compare\/([^\s)]+)/i);
  if (match && match[1]) {
    compareRange = match[1];
  } else if (previousTagName && tagName) {
    compareRange = `${previousTagName}...${tagName}`;
  }

  if (!compareRange) return trimmed;

  try {
    const res = await net.fetch(`${GITHUB_COMPARE_API_PREFIX}${compareRange}`, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'TimberStack-Jenga-Updater',
      },
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return trimmed;
    const data = await res.json();
    const bullets = [];
    for (const item of Array.isArray(data.commits) ? data.commits : []) {
      const msg = String(item?.commit?.message || '').trim();
      if (!msg) continue;
      const lines = msg
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      const subject = lines[0];
      if (!subject || /^merge\b/i.test(subject)) continue;
      bullets.push(`- ${subject}`);
      for (const extra of lines.slice(1)) {
        if (/^[-*•]\s+/.test(extra)) {
          bullets.push(`  - ${extra.replace(/^[-*•]\s+/, '')}`);
        }
      }
    }
    if (bullets.length > 0) {
      return `### What's Changed\n${bullets.join('\n')}`;
    }
  } catch {
    // Keep original body if compare fetch fails
  }

  return trimmed;
}

async function buildPatchNotes(releases, currentVersion) {
  const published = releases.filter((r) => r && !r.draft && !r.prerelease && r.tag_name);
  if (published.length === 0) return [];

  const newer = published.filter((r) => {
    const ver = String(r.tag_name || '').replace(/^v/i, '');
    return compareSemver(ver, currentVersion) > 0;
  });

  const selected = (newer.length > 0 ? newer : [published[0]]).slice(0, 6);
  return Promise.all(
    selected.map(async (rel) => {
      const idx = published.indexOf(rel);
      const prevRel = idx >= 0 ? published[idx + 1] : undefined;
      const tag = String(rel.tag_name || '');
      const version = tag.replace(/^v/i, '');
      const body = await enrichReleaseBodyFromCompare(
        rel.body || '',
        tag,
        prevRel?.tag_name
      );
      return {
        version,
        title: String(rel.name || tag || `v${version}`),
        publishedAt: String(rel.published_at || ''),
        body,
        url: String(rel.html_url || GITHUB_RELEASES_PAGE),
      };
    })
  );
}

ipcMain.handle('updater:check', async () => {
  const currentVersion = app.getVersion();
  try {
    let releases = [];
    const listResponse = await net.fetch(GITHUB_RELEASES_API, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'TimberStack-Jenga-Updater',
      },
      signal: AbortSignal.timeout(4500),
    });

    if (listResponse.ok) {
      const json = await listResponse.json();
      if (Array.isArray(json)) {
        releases = json.filter((r) => r && !r.draft && !r.prerelease);
      }
    }

    if (releases.length === 0) {
      const response = await net.fetch(GITHUB_RELEASE_API, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'TimberStack-Jenga-Updater',
        },
        signal: AbortSignal.timeout(4500),
      });

      if (!response.ok) {
        return {
          updateAvailable: false,
          currentVersion,
          latestVersion: currentVersion,
          downloadUrl: null,
          releaseNotes: '',
          patchNotes: [],
          releasePageUrl: GITHUB_RELEASES_PAGE,
        };
      }

      releases = [await response.json()];
    }

    const release = releases[0];
    const latestTag = String(release.tag_name || currentVersion);
    const latestVersion = latestTag.replace(/^v/i, '');
    const asset = selectAssetForCurrentMode(release.assets);
    const isNewer = compareSemver(latestVersion, currentVersion) > 0;
    const patchNotes = await buildPatchNotes(releases, currentVersion);
    const primaryNotes = patchNotes[0]?.body || String(release.body || '');

    return {
      updateAvailable: Boolean(isNewer && asset?.browser_download_url),
      currentVersion,
      latestVersion,
      downloadUrl: asset?.browser_download_url ?? null,
      releaseNotes: primaryNotes,
      patchNotes,
      releasePageUrl: String(release.html_url || GITHUB_RELEASES_PAGE),
    };
  } catch {
    return {
      updateAvailable: false,
      currentVersion,
      latestVersion: currentVersion,
      downloadUrl: null,
      releaseNotes: '',
      patchNotes: [],
      releasePageUrl: GITHUB_RELEASES_PAGE,
    };
  }
});

ipcMain.handle('updater:find-version', async (_event, targetVersion) => {
  const cleanVer = String(targetVersion || '').trim().replace(/^v/i, '');
  if (!cleanVer) {
    return {
      found: false,
      version: '',
      downloadUrl: null,
      releaseNotes: '',
      releasePageUrl: GITHUB_RELEASES_PAGE,
    };
  }

  const tagCandidates = [`v${cleanVer}`, cleanVer];
  for (const tag of tagCandidates) {
    try {
      const url = `https://api.github.com/repos/averageomen/TimberTower/releases/tags/${encodeURIComponent(tag)}`;
      const res = await net.fetch(url, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'TimberStack-Jenga-Updater',
        },
        signal: AbortSignal.timeout(4500),
      });
      if (!res.ok) continue;
      const release = await res.json();
      if (!release || release.draft) continue;
      const asset = selectAssetForCurrentMode(release.assets);
      return {
        found: Boolean(asset?.browser_download_url),
        version: cleanVer,
        downloadUrl: asset?.browser_download_url ?? null,
        releaseNotes: String(release.body || ''),
        releasePageUrl: String(release.html_url || GITHUB_RELEASES_PAGE),
      };
    } catch {
      // Try next candidate
    }
  }

  return {
    found: false,
    version: cleanVer,
    downloadUrl: null,
    releaseNotes: '',
    releasePageUrl: GITHUB_RELEASES_PAGE,
  };
});

ipcMain.handle('updater:start', async (_event, downloadUrl) => {
  if (!downloadUrl || typeof downloadUrl !== 'string') {
    throw new Error('Missing update download URL.');
  }

  const sendProgress = (pct) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('updater:progress', pct);
    }
  };

  try {
    sendProgress(0);
    const response = await net.fetch(downloadUrl, {
      headers: { 'User-Agent': 'TimberStack-Jenga-Updater' },
    });

    if (!response.ok || !response.body) {
      throw new Error(`Failed to download update (HTTP ${response.status}).`);
    }

    const totalBytes = Number(response.headers.get('content-length') || '0');
    const tempDir = app.getPath('temp');
    const isMac = process.platform === 'darwin';
    const isPortable = Boolean(process.env.PORTABLE_EXECUTABLE_FILE);
    const urlPath = new URL(downloadUrl).pathname.toLowerCase();
    const isZip = urlPath.endsWith('.zip');
    const isDmg = urlPath.endsWith('.dmg');

    const downloadedFileName = isMac
      ? `TimberStack-Jenga-Update-${Date.now()}${isZip ? '.zip' : isDmg ? '.dmg' : '.pkg'}`
      : isPortable
        ? `TimberStack-Jenga-Update-${Date.now()}.exe`
        : `TimberStack-Jenga-Setup-Update-${Date.now()}.exe`;
    const downloadedFilePath = path.join(tempDir, downloadedFileName);

    const fileStream = fs.createWriteStream(downloadedFilePath);
    const reader = response.body.getReader();
    let receivedBytes = 0;
    let lastReportedPct = -1;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        receivedBytes += value.byteLength;
        await new Promise((resolve, reject) => {
          if (!fileStream.write(Buffer.from(value))) {
            fileStream.once('drain', resolve);
            fileStream.once('error', reject);
          } else {
            resolve();
          }
        });
        if (totalBytes > 0) {
          const pct = Math.min(99, Math.floor((receivedBytes / totalBytes) * 100));
          if (pct !== lastReportedPct) {
            lastReportedPct = pct;
            sendProgress(pct);
          }
        }
      }
    }

    await new Promise((resolve, reject) => {
      fileStream.on('finish', resolve);
      fileStream.on('error', reject);
      fileStream.end();
    });

    sendProgress(100);

    if (isMac) {
      if (isZip) {
        const extractDir = path.join(tempDir, `jenga-mac-update-${Date.now()}`);
        fs.mkdirSync(extractDir, { recursive: true });
        await execFileAsync('/usr/bin/ditto', ['-x', '-k', downloadedFilePath, extractDir]);

        const extractedAppPath = findAppBundleInDir(extractDir);
        if (!extractedAppPath) {
          throw new Error('Could not find .app bundle inside downloaded macOS update archive.');
        }

        await execFileAsync('/usr/bin/xattr', ['-cr', extractedAppPath]).catch(() => undefined);

        const currentAppPath = resolveCurrentMacAppBundlePath();
        const targetAppPath =
          currentAppPath && !currentAppPath.startsWith('/Volumes/')
            ? currentAppPath
            : path.join('/Applications', path.basename(extractedAppPath));

        const scriptPath = path.join(tempDir, `jenga-self-update-${Date.now()}.sh`);
        const script = [
          '#!/bin/sh',
          'sleep 2',
          `rm -rf "${targetAppPath}"`,
          `mv "${extractedAppPath}" "${targetAppPath}"`,
          `/usr/bin/xattr -cr "${targetAppPath}" 2>/dev/null || true`,
          `open -n "${targetAppPath}"`,
          `rm -rf "${extractDir}" "${downloadedFilePath}" "$0"`,
        ].join('\n');
        fs.writeFileSync(scriptPath, script, { encoding: 'utf8', mode: 0o755 });

        const child = spawn('/bin/sh', [scriptPath], {
          detached: true,
          stdio: 'ignore',
        });
        child.unref();

        app.quit();
        return;
      }

      // Fallback for .dmg on macOS: clear quarantine & mount/open the disk image
      await execFileAsync('/usr/bin/xattr', ['-cr', downloadedFilePath]).catch(() => undefined);
      await shell.openPath(downloadedFilePath);
      app.quit();
      return;
    }

    const scriptPath = path.join(tempDir, `jenga-self-update-${Date.now()}.cmd`);
    if (isPortable && process.env.PORTABLE_EXECUTABLE_FILE) {
      const targetExe = process.env.PORTABLE_EXECUTABLE_FILE;
      const script = [
        '@echo off',
        'setlocal',
        'set count=0',
        ':retry',
        'ping 127.0.0.1 -n 2 > nul',
        `move /Y "${downloadedFilePath}" "${targetExe}" > nul 2>&1`,
        'if errorlevel 1 (',
        '  set /a count+=1',
        '  if %count% GEQ 30 exit /b 1',
        '  goto retry',
        ')',
        `start "" "${targetExe}"`,
        'del "%~f0"',
      ].join('\r\n');
      fs.writeFileSync(scriptPath, script, 'utf8');
    } else {
      const installedExe = process.execPath;
      const script = [
        '@echo off',
        'ping 127.0.0.1 -n 3 > nul',
        `start /wait "" "${downloadedFilePath}" /S`,
        `start "" "${installedExe}"`,
        `del "${downloadedFilePath}" > nul 2>&1`,
        'del "%~f0"',
      ].join('\r\n');
      fs.writeFileSync(scriptPath, script, 'utf8');
    }

    const child = spawn('cmd.exe', ['/c', scriptPath], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.unref();

    app.quit();
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Update download failed.';
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('updater:error', message);
    }
    throw error;
  }
});

app.whenReady().then(() => {
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
