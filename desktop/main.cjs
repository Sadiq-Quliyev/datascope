// DataScope AI masaüstü proqramı (Electron).
// Sayt proqramın içindədir (app/ qovluğu) və app://datascope/ ünvanından açılır;
// elanlar, giriş və AI söhbət internet üzərindən canlı Supabase bazası ilə işləyir.
const { app, BrowserWindow, Menu, net, protocol, shell } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.join(__dirname, 'app');
const HOST = 'datascope';

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
]);

// Proqram ikinci dəfə açılanda yeni pəncərə əvəzinə mövcud pəncərə önə gəlir
if (!app.requestSingleInstanceLock()) app.quit();

let win = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 420,
    minHeight: 560,
    backgroundColor: '#060B19',
    title: 'DataScope AI',
    icon: path.join(__dirname, 'icon.png'),
    show: false,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  win.once('ready-to-show', () => win.show());

  // Elanın mənbə linki kimi xarici linklər adi brauzerdə açılır
  const external = (url) => !url.startsWith(`app://${HOST}/`);
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:|^mailto:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (external(url)) {
      e.preventDefault();
      if (/^https?:|^mailto:/.test(url)) shell.openExternal(url);
    }
  });

  win.loadURL(`app://${HOST}/`);
}

app.on('second-instance', () => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.focus();
});

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  // app://datascope/yol → app/yol; tapılmayan səhifə ünvanları index.html-ə (tək səhifəli sayt)
  protocol.handle('app', async (request) => {
    const { pathname } = new URL(request.url);
    const rel = decodeURIComponent(pathname).replace(/^\/+/, '');
    const file = path.normalize(path.join(ROOT, rel || 'index.html'));
    if (!file.startsWith(ROOT)) return new Response('Qadağandır', { status: 403 });
    const res = await net.fetch(pathToFileURL(file).toString()).catch(() => null);
    if (res && res.ok) return res;
    if (path.extname(rel)) return new Response('Tapılmadı', { status: 404 });
    return net.fetch(pathToFileURL(path.join(ROOT, 'index.html')).toString());
  });
  createWindow();
});

app.on('window-all-closed', () => app.quit());
