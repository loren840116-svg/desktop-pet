// Auto-update for the game files (web/). The desktop shell itself only changes when you reinstall.
//
// How it works
//  - The game files are published in this GitHub repo under web/, with web/manifest.json listing
//    a version number and the sha256 of every file.
//  - On start, and every 30 minutes, the app fetches manifest.json. If its version is newer, every
//    file is downloaded into  <userData>/web-cache/v<version>/ , each one checked against its sha256.
//    Only when all files check out is the new version switched on; a failed or partial download is
//    thrown away and the app keeps running what it had.
//  - Offline, the app runs the newest version it already has (the cache, or the copy bundled in the app).
//  - Saves live in localStorage and are not touched by updates.
const { app, net } = require('electron');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');

const SHELL_VERSION = 1;   // bump when main.js / preload.js change in a way older game files can't handle
const BASE = (process.env.PET_UPDATE_BASE || 'https://raw.githubusercontent.com/loren840116-svg/desktop-pet/main/web/').replace(/\/?$/, '/');
const BUNDLED = path.join(__dirname, 'web');
const cacheRoot = () => path.join(app.getPath('userData'), 'web-cache');
const pointerFile = () => path.join(cacheRoot(), 'current.json');

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const readJSON = (p) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return null; } };
const log = (...a) => { if (process.env.PET_UPDATE_LOG) console.log('[updater]', ...a); };

function bundledVersion() { const m = readJSON(path.join(BUNDLED, 'manifest.json')); return m ? m.version : 0; }

// The folder the window should load right now: the newest complete version we have.
function currentWebDir() {
  const ptr = readJSON(pointerFile());
  if (ptr && ptr.version > bundledVersion() && fs.existsSync(path.join(ptr.dir, 'index.html'))) return { dir: ptr.dir, version: ptr.version };
  return { dir: BUNDLED, version: bundledVersion() };
}

async function fetchBuf(url) {
  const res = await net.fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return Buffer.from(await res.arrayBuffer());
}

// Returns { version, dir } when a newer version is now ready, null otherwise.
async function checkForUpdate() {
  const have = currentWebDir();
  let manifest;
  try { manifest = JSON.parse((await fetchBuf(BASE + 'manifest.json?t=' + Date.now())).toString('utf8')); }
  catch (e) { log('offline or no manifest:', e.message); return null; }
  if (!manifest || !Number.isInteger(manifest.version) || !Array.isArray(manifest.files)) return null;
  if (manifest.version <= have.version) { log('up to date', have.version); return null; }
  if ((manifest.minShell || 1) > SHELL_VERSION) { log('needs a newer app install'); return { needsReinstall: true, version: manifest.version }; }

  const dest = path.join(cacheRoot(), 'v' + manifest.version);
  const tmp = dest + '.part-' + process.pid;
  await fsp.rm(tmp, { recursive: true, force: true });
  try {
    for (const f of manifest.files) {
      if (typeof f.path !== 'string' || f.path.includes('..') || path.isAbsolute(f.path)) throw new Error('bad path ' + f.path);
      const out = path.join(tmp, f.path);
      await fsp.mkdir(path.dirname(out), { recursive: true });
      // reuse an identical file we already have instead of downloading it again
      let buf = null;
      for (const src of [have.dir, BUNDLED]) {
        try { const b = await fsp.readFile(path.join(src, f.path)); if (sha256(b) === f.sha256) { buf = b; break; } } catch (e) {}
      }
      if (!buf) {
        buf = await fetchBuf(BASE + f.path.split('/').map(encodeURIComponent).join('/') + '?v=' + manifest.version);
        if (sha256(buf) !== f.sha256) throw new Error('checksum mismatch for ' + f.path);
      }
      await fsp.writeFile(out, buf);
    }
    await fsp.rm(dest, { recursive: true, force: true });
    await fsp.rename(tmp, dest);
    await fsp.writeFile(pointerFile(), JSON.stringify({ version: manifest.version, dir: dest }));
    // keep only the version now in use
    for (const name of await fsp.readdir(cacheRoot())) {
      const p = path.join(cacheRoot(), name);
      if (name.startsWith('v') && p !== dest) await fsp.rm(p, { recursive: true, force: true }).catch(() => {});
    }
    log('ready', manifest.version);
    return { version: manifest.version, dir: dest };
  } catch (e) {
    log('update failed:', e.message);
    await fsp.rm(tmp, { recursive: true, force: true }).catch(() => {});
    return null;
  }
}

module.exports = { checkForUpdate, currentWebDir, SHELL_VERSION, BASE };
