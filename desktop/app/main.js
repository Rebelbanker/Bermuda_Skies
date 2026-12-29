// Bermuda Skies - desktop wrapper. Serves the bundled game from a private
// app:// scheme (no network port, no firewall prompt) in a single window.
const { app, BrowserWindow, protocol, net, Menu, shell, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');

const GAME = path.join(__dirname, 'game');

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } },
]);

// One copy at a time.
if (!app.requestSingleInstanceLock()) app.quit();

let win;
function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 800, minHeight: 500,
    backgroundColor: '#0a2a4a',
    title: 'Bermuda Skies',
    icon: path.join(__dirname, 'icon.png'),
    autoHideMenuBar: true,
    show: false,
    webPreferences: { contextIsolation: true, sandbox: true, backgroundThrottling: false },
  });
  // Windows: no menu bar. macOS: keep the standard app and window menus, or Cmd+Q / Cmd+H / Cmd+M and Ctrl+Cmd+F stop
  // working (the menu is where macOS looks for them). No reload item: an accidental reload would end the flight.
  if (process.platform === 'darwin') {
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      { role: 'appMenu' },
      { label: 'View', submenu: [{ role: 'togglefullscreen' }] },
      { role: 'windowMenu' },
    ]));
  } else Menu.setApplicationMenu(null);
  win.once('ready-to-show', () => win.show());
  // BS_DELAY (ms) is only used by the automated test so it can attach before the game starts.
  setTimeout(() => win.loadURL('app://game/index.html'), Number(process.env.BS_DELAY || 0));
  // Keep the game's own title, open any outside links in the real browser.
  win.on('page-title-updated', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://')) e.preventDefault(); });
  // F11 = full screen, Alt+Enter too. (The game uses F1-F6 for its views.)
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11' || (input.alt && input.key === 'Enter')) {
      win.setFullScreen(!win.isFullScreen()); e.preventDefault();
    }
    if (input.control && input.key.toLowerCase() === 'r') e.preventDefault(); // no accidental reload (F5 is the game's chase view)
  });
}

app.whenReady().then(() => {
  protocol.handle('app', (req) => {
    const u = new URL(req.url);
    let p = decodeURIComponent(u.pathname);
    if (p === '/') p = '/index.html';
    const file = path.normalize(path.join(GAME, p));
    if (!file.startsWith(GAME) || !fs.existsSync(file)) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
  createWindow();
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
});
app.on('window-all-closed', () => app.quit());
