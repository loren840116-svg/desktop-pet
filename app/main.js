const { app, BrowserWindow, ipcMain, screen, Tray, Menu, nativeImage, shell } = require('electron');
const path = require('path');
const updater = require('./updater');

const RELEASES = 'https://github.com/loren840116-svg/desktop-pet/releases/latest';
const CHECK_EVERY = Number(process.env.PET_UPDATE_EVERY_MS) || 30 * 60 * 1000;

if (!app.requestSingleInstanceLock()) { app.quit(); }
let win, tray;
let running = updater.currentWebDir();   // { dir, version } of the game files being shown
let pending = null;                       // a downloaded newer version waiting for a calm moment
let reinstallNotice = false;

function loadGame(target) {
  running = target;
  win.loadFile(path.join(target.dir, 'index.html'));
  buildTrayMenu();
}

function createWindow() {
  const { x, y, width, height } = screen.getPrimaryDisplay().workArea;
  win = new BrowserWindow({
    x, y, width, height,
    transparent: true, frame: false, resizable: false, movable: false,
    alwaysOnTop: true, skipTaskbar: true, hasShadow: false, fullscreenable: false,
    backgroundColor: '#00000000',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false },
  });
  win.setAlwaysOnTop(true, 'floating');
  if (process.platform === 'darwin') win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setIgnoreMouseEvents(true, { forward: true });
  // the game never opens other pages or windows
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  loadGame(running);
  screen.on('display-metrics-changed', () => { const a = screen.getPrimaryDisplay().workArea; win.setBounds(a); });
}

function buildTrayMenu() {
  if (!tray) return;
  const send = (c) => () => win && win.webContents.send('cmd', c);
  const items = [
    { label: '🥫 餵罐頭', click: send('feed') },
    { label: '🎾 丟球', click: send('ball') },
    { label: '🛁 洗澡', click: send('bath') },
    { label: '🧹 全部清乾淨', click: send('clean') },
    { label: '🐾 跟著滑鼠（開／關）', click: send('follow') },
    { label: '🔄 換狗狗（coco／lolo）', click: send('switch') },
    { type: 'separator' },
    { label: `版本 v${running.version}　檢查更新`, click: () => checkNow(true) },
  ];
  if (reinstallNotice) items.push({ label: '⬇️ 有新版 App，點這裡下載', click: () => shell.openExternal(RELEASES) });
  items.push(
    { label: '開機自動啟動', type: 'checkbox', checked: app.getLoginItemSettings().openAtLogin,
      click: (m) => app.setLoginItemSettings({ openAtLogin: m.checked }) },
    { label: '結束', click: () => app.quit() },
  );
  tray.setContextMenu(Menu.buildFromTemplate(items));
}

function createTray() {
  const icon = nativeImage.createFromPath(path.join(__dirname, 'tray.png')).resize({ width: 20, height: 20 });
  tray = new Tray(icon);
  tray.setToolTip('桌面寵物');
  buildTrayMenu();
}

let checking = false;
async function checkNow(manual) {
  if (checking) return; checking = true;
  try {
    const r = await updater.checkForUpdate();
    if (r && r.needsReinstall) { reinstallNotice = true; buildTrayMenu(); }
    else if (r && r.dir) {
      pending = r;
      // ask the game to say when it's a good moment (not mid-bath, not being dragged)
      if (win) win.webContents.send('update-ready', r.version);
    }
    else if (manual && tray) tray.setToolTip(`桌面寵物 v${running.version}（已是最新）`);
  } finally { checking = false; }
}

ipcMain.on('capture', (_e, on) => { if (win) win.setIgnoreMouseEvents(!on, { forward: true }); });
ipcMain.on('quit', () => app.quit());
ipcMain.on('apply-update', () => {
  if (!pending || !win) return;
  const next = pending; pending = null;
  win.setIgnoreMouseEvents(true, { forward: true });
  loadGame(next);
});
ipcMain.handle('version', () => running.version);

app.whenReady().then(() => {
  if (process.platform === 'darwin' && app.dock) app.dock.hide();
  createWindow(); createTray();
  setTimeout(() => checkNow(false), 3000);
  setInterval(() => checkNow(false), CHECK_EVERY);
});
app.on('window-all-closed', () => app.quit());

// exposed for automated tests only
if (process.env.PET_TEST) global.__petMain = { get running() { return running; }, get pending() { return pending; }, checkNow };
