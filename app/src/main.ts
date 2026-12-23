import {
  app,
  BrowserWindow,
  clipboard,
  globalShortcut,
  ipcMain,
  Menu,
  nativeTheme,
  screen,
  shell,
  Tray,
  type MenuItemConstructorOptions,
} from 'electron';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { cleanBundles, fetchBundle, newer } from './update';

const ROOT = path.join(__dirname, '..'); // compiled to out/, pages and images sit one level up
const SERVER: string =
  process.env.LIVEMEME_SERVER || JSON.parse(fs.readFileSync(path.join(ROOT, 'config.json'), 'utf8')).server;
const VERSION: string = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version; // of our code; app.getVersion() is the installed shell's
const REPO = 'nbardavid/livememe'; // GitHub releases = full installers
const SKIP_KEY = 'Control+Shift+X';
const PREFS_WIDTH = 380;

interface Settings {
  position: Position;
  volume: number;
  muted: boolean;
  displayId: number | null;
  token?: string;
  loginDefaultApplied?: boolean;
}

const settingsFile = path.join(app.getPath('userData'), 'settings.json');
const settings: Settings = { position: 'center', volume: 0.7, muted: false, displayId: null };
try {
  Object.assign(settings, JSON.parse(fs.readFileSync(settingsFile, 'utf8')));
} catch {}

let overlay: BrowserWindow;
let prefs: BrowserWindow;
let tray: Tray;
let link: LinkState = { state: 'connecting', code: '' };
let update: UpdateInfo | null = null; // set when a newer macOS build exists
let prefsReady = false;
let prefsWanted = false; // asked to open before the hidden window finished loading
let prefsShownOnce = false;
let showing = false; // a meme is on screen
let quitting = false;

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', openPrefs);
app.dock?.hide();
nativeTheme.themeSource = 'dark'; // dark title bar on the settings window
app.on('window-all-closed', () => {}); // live in the tray
app.on('before-quit', () => {
  quitting = true;
  flushSettings();
});
app.on('will-quit', () => globalShortcut.unregisterAll());

app.whenReady().then(() => {
  // Launch at login is on by default (first run of a packaged build); the switch can turn it off.
  if (app.isPackaged && settings.loginDefaultApplied === undefined) {
    app.setLoginItemSettings({ openAtLogin: true });
    saveSettings({ loginDefaultApplied: true });
  }

  // Transparent, click-through window over a whole screen. It exists all the time but is
  // only shown while a meme plays, so idle costs nothing and showing one is instant.
  overlay = new BrowserWindow({
    ...screen.getPrimaryDisplay().workArea,
    transparent: true,
    frame: false,
    hasShadow: false,
    focusable: false,
    skipTaskbar: true,
    resizable: false,
    show: false,
    ...(process.platform === 'darwin' && { type: 'panel' }),
    // backgroundThrottling off: memes preload while the window is still hidden.
    webPreferences: {
      autoplayPolicy: 'no-user-gesture-required',
      backgroundThrottling: false,
      preload: path.join(__dirname, 'overlay-preload.js'),
    },
    acceptFirstMouse: true, // the pigeon must take the first click
  });
  overlay.setIgnoreMouseEvents(true);
  overlay.setAlwaysOnTop(true, 'screen-saver');
  overlay.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlay.loadFile(path.join(ROOT, 'overlay.html'));
  overlay.webContents.on('did-finish-load', () => {
    applySettings();
    globalThis.bootOk?.();
    cleanBundles(VERSION);
  });
  overlay.on('page-title-updated', (e, title) => {
    e.preventDefault();
    showing = title === 'show';
    // Click-through either way; while shown, the page also sees the cursor (pigeon).
    overlay.setIgnoreMouseEvents(true, { forward: showing });
    if (showing) overlay.showInactive();
    else overlay.hide();
  });
  for (const ev of ['display-added', 'display-removed', 'display-metrics-changed'] as const) {
    screen.on(ev as 'display-added', () => {
      if (quitting) return; // the windows may be gone already
      applySettings();
      pushState();
    });
  }

  createPrefs();

  tray = new Tray(path.join(ROOT, process.platform === 'darwin' ? 'iconTemplate.png' : 'icon.png'));
  tray.setToolTip('LiveMeme');
  refreshMenu();
  connect();
  if (!globalShortcut.register(SKIP_KEY, skip)) console.error(`shortcut ${SKIP_KEY} already taken`);
  checkUpdates();
  setInterval(checkUpdates, 6 * 3600_000);
});

const run = (js: string) => overlay.webContents.executeJavaScript(js);
const skip = () => run(`skip(); pestEnd('skipped')`);

// --- Server connection ---------------------------------------------------------

type ServerMessage =
  | ({ type: 'meme' } & Meme)
  | ({ type: 'pest' } & Pest)
  | { type: 'pest-end'; id?: string }
  | { type: 'stop' }
  | { type: 'clear' }
  | { type: 'code'; code: string }
  | { type: 'linked'; token?: string }
  | { type: 'version'; version: string };

let ws: WebSocket;
function connect() {
  ws = new WebSocket(SERVER);
  ws.onopen = () => ws.send(JSON.stringify({ type: 'hello', token: settings.token, pest: true, version: VERSION }));
  ws.onmessage = (e) => {
    const data = String(e.data);
    const msg = JSON.parse(data) as ServerMessage;
    if (msg.type === 'meme') run(`play(${data})`); // server JSON is a valid JS literal
    if (msg.type === 'pest') run(`pest(${data})`);
    if (msg.type === 'pest-end') run(`pestEnd(undefined, ${JSON.stringify(msg.id)})`);
    if (msg.type === 'stop') run('skip()');
    if (msg.type === 'version') void updateCode(msg.version);
    if (msg.type === 'clear') run('clearAll()');
    if (msg.type === 'code') {
      setLink({ state: 'code', code: msg.code });
      if (!prefsShownOnce) openPrefs(); // first launch: show how to link
    }
    if (msg.type === 'linked') {
      if (msg.token) {
        saveSettings({ token: msg.token });
        flushSettings(); // the token must survive an immediate quit
      }
      setLink({ state: 'linked', code: '' });
    }
  };
  ws.onclose = () => {
    setLink({ state: 'connecting', code: '' });
    setTimeout(connect, 3000);
  };
  // ponytail: no client-side heartbeat, a half-open socket stays "connected" until the OS notices; add one if it bites.
}

function setLink(next: LinkState) {
  link = next;
  refreshMenu();
  pushState();
}

// --- Settings ------------------------------------------------------------------

// Writes are debounced: dragging the volume slider would otherwise hit the disk on every step.
let saveTimer: NodeJS.Timeout | undefined;
function saveSettings(patch: Partial<Settings>) {
  Object.assign(settings, patch);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushSettings, 300);
}

function flushSettings() {
  clearTimeout(saveTimer);
  fs.writeFileSync(settingsFile, JSON.stringify(settings));
}

function currentDisplay() {
  return screen.getAllDisplays().find((d) => d.id === settings.displayId) ?? screen.getPrimaryDisplay();
}

function applySettings() {
  overlay.setBounds(currentDisplay().workArea);
  const config: OverlayConfig = { position: settings.position, volume: settings.muted ? 0 : settings.volume };
  run(`configure(${JSON.stringify(config)})`);
}

const POSITIONS: Position[] = ['center', 'tl', 'tr', 'bl', 'br'];

function setSetting(key: SettingKey, value: unknown) {
  if (key === 'openAtLogin') app.setLoginItemSettings({ openAtLogin: !!value });
  else if (key === 'position' && POSITIONS.includes(value as Position)) saveSettings({ position: value as Position });
  else if (key === 'displayId') saveSettings({ displayId: Number(value) });
  else if (key === 'volume') saveSettings({ volume: Math.min(1, Math.max(0, Number(value))) });
  else if (key === 'muted') saveSettings({ muted: !!value });
  else return;
  applySettings();
  // The slider already shows its own value: echoing every drag step back would only cost renders.
  if (key === 'volume') return;
  refreshMenu();
  pushState();
}

// --- Tray menu -----------------------------------------------------------------

const STATUS: Record<LinkState['state'], string> = {
  connecting: 'Connexion au serveur…',
  code: 'Pas encore relié à Discord',
  linked: 'Connecté, mèmes affichés en vocal',
};

function refreshMenu() {
  const items: MenuItemConstructorOptions[] = [
    { label: STATUS[link.state], enabled: false },
    ...(link.state === 'code' ? [{ label: 'Relier à Discord…', click: openPrefs }] : []),
    { type: 'separator' },
    { label: 'Couper le mème en cours', accelerator: SKIP_KEY, click: skip },
    { label: 'Son coupé', type: 'checkbox', checked: settings.muted, click: (i) => setSetting('muted', i.checked) },
    { label: 'Réglages…', click: openPrefs },
    ...(update
      ? [{ label: update.installing ? 'Mise à jour…' : `Mettre à jour (${update.version})`, enabled: !update.installing, click: () => installUpdate() }]
      : []),
    { type: 'separator' },
    { label: 'Quitter', click: () => app.quit() },
  ];
  tray.setContextMenu(Menu.buildFromTemplate(items));
}

// --- Settings window -------------------------------------------------------------

// Created hidden at launch and never destroyed (closing only hides it), so opening it is
// instant. Costs one idle renderer process; nothing runs in it while hidden.
function createPrefs() {
  prefs = new BrowserWindow({
    width: PREFS_WIDTH,
    height: 600,
    useContentSize: true,
    show: false,
    resizable: false,
    fullscreenable: false,
    title: 'LiveMeme',
    backgroundColor: '#ffffff',
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
  });
  prefs.setMenuBarVisibility(false);
  prefs.loadFile(path.join(ROOT, 'settings.html'));
  prefs.once('ready-to-show', async () => {
    prefs.setContentSize(PREFS_WIDTH, await prefs.webContents.executeJavaScript('document.body.scrollHeight'));
    prefsReady = true;
    if (prefsWanted) openPrefs();
  });
  prefs.on('close', (e) => {
    if (quitting) return;
    e.preventDefault();
    prefs.hide();
  });
}

function openPrefs() {
  prefsShownOnce = true;
  if (!prefsReady) {
    prefsWanted = true;
    return;
  }
  prefs.show();
  prefs.focus();
  app.focus({ steal: true });
}

function state(): LmState {
  return {
    link,
    settings: { position: settings.position, volume: settings.volume, muted: settings.muted, displayId: currentDisplay().id },
    displays: screen.getAllDisplays().map((d, i) => ({
      id: d.id,
      label: (d.label || `Écran ${i + 1}`).replace('Built-in Retina Display', 'Écran intégré'),
    })),
    openAtLogin: app.getLoginItemSettings().openAtLogin,
    version: VERSION,
    update,
  };
}

function pushState() {
  prefs?.webContents.send('state', state());
}

const TEST_IMAGE =
  'data:image/svg+xml,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450"><rect width="800" height="450" fill="#ff5a36"/><text x="400" y="250" font-family="sans-serif" font-size="64" font-weight="800" fill="#fff" text-anchor="middle">LiveMeme</text></svg>`,
  );

ipcMain.handle('state', state);
ipcMain.on('set', (_, key: SettingKey, value: unknown) => setSetting(key, value));
ipcMain.on('copy', (_, text: unknown) => clipboard.writeText(String(text)));
ipcMain.on('test', () => {
  const meme: Meme = { kind: 'image', url: TEST_IMAGE, caption: 'Ça s’affichera ici', author: { name: 'Test' }, delay: 0 };
  run(`play(${JSON.stringify(meme)})`);
});
ipcMain.on('open-update', () => installUpdate());
// Catch the mouse only while it is over the pigeon.
ipcMain.on('pest-hover', (_, on: boolean) => overlay.setIgnoreMouseEvents(!on, { forward: showing }));
ipcMain.on('pest-done', (_, id: string, how: PestEnd) => {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'pest-done', id, how }));
});

// --- Updates -------------------------------------------------------------------

// Never under the user's nose: not during a meme, not while the settings are open.
function whenIdle(fn: () => void) {
  if (showing || prefs.isVisible()) return void setTimeout(() => whenIdle(fn), 5_000);
  fn();
}

// The usual path: only our code, announced by the server on connection and at each `npm run ship`.
let fetching = '';
async function updateCode(version: string) {
  if (!app.isPackaged || fetching === version || !newer(version, VERSION)) return;
  fetching = version;
  try {
    if (!(await fetchBundle(SERVER.replace(/^ws/, 'http'), version))) return;
    whenIdle(() => {
      app.relaunch();
      app.quit();
    });
  } catch (e) {
    fetching = ''; // retried at the next connection
    console.error(`update to ${version} failed:`, (e as Error).message);
  }
}

// The rare path: a whole new app (new Electron), from the GitHub release.

let winUpdaterReady = false;
function checkUpdates() {
  if (!app.isPackaged) return;
  if (process.platform === 'win32') {
    const { autoUpdater } = createRequire(path.join(app.getAppPath(), 'package.json'))('electron-updater') as typeof import('electron-updater');
    if (!winUpdaterReady) {
      winUpdaterReady = true;
      autoUpdater.on('update-downloaded', () => whenIdle(() => autoUpdater.quitAndInstall(true, true)));
    }
    return void autoUpdater.checkForUpdates().catch(() => {});
  }
  // macOS: unsigned, so no Squirrel; installUpdate() swaps the .app itself.
  fetch(`https://api.github.com/repos/${REPO}/releases/latest`)
    .then((r) => r.json())
    .then((r: { tag_name?: string; html_url: string; assets?: { name: string; browser_download_url: string }[] }) => {
      const version = r.tag_name?.replace(/^v/, '');
      if (!version || !newer(version, app.getVersion())) return;
      const dmg = r.assets?.find((a) => a.name.endsWith(`mac-${process.arch}.dmg`))?.browser_download_url;
      update = { version, url: r.html_url, dmg };
      refreshMenu();
      pushState();
      whenIdle(() => void installUpdate({ auto: true }));
    })
    .catch(() => {});
}

// macOS: download the new .dmg, then a detached shell waits for us to quit,
// swaps the .app in place and reopens it. Downloaded by the app (not a browser),
// so no quarantine flag and no Gatekeeper prompt. Falls back to the release page
// when the bundle can't be replaced (translocated or read-only location).
async function installUpdate({ auto = false } = {}) {
  if (!update || update.installing) return;
  const bundle = path.resolve(app.getPath('exe'), '../../..');
  let writable = true;
  try {
    fs.accessSync(path.dirname(bundle), fs.constants.W_OK);
  } catch {
    writable = false;
  }
  if (!update.dmg || !bundle.endsWith('.app') || bundle.includes('/AppTranslocation/') || !writable) {
    // Can't swap in place: leave the menu/settings button, open the page only on a click.
    if (!auto) shell.openExternal(update.url);
    return;
  }
  update.installing = true;
  refreshMenu();
  pushState();
  try {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'livememe-update-'));
    const dmg = path.join(dir, 'update.dmg');
    const res = await fetch(update.dmg);
    if (!res.ok) throw new Error(`download ${res.status}`);
    fs.writeFileSync(dmg, Buffer.from(await res.arrayBuffer()));
    // $1 pid, $2 temp dir, $3 dmg, $4 bundle. The old app is only removed once the new one is copied.
    const script = `
      while kill -0 "$1" 2>/dev/null; do sleep 0.2; done
      if hdiutil attach -nobrowse -readonly -mountpoint "$2/mnt" "$3" >/dev/null; then
        app=$(ls -d "$2"/mnt/*.app | head -1)
        ditto "$app" "$4.new" && rm -rf "$4" && mv "$4.new" "$4"
        hdiutil detach "$2/mnt" -quiet
      fi
      open "$4"
      rm -rf "$2"`;
    spawn('/bin/sh', ['-c', script, 'sh', String(process.pid), dir, dmg, bundle], { detached: true, stdio: 'ignore' }).unref();
    app.quit();
  } catch (e) {
    console.error('update failed:', (e as Error).message);
    update.installing = false;
    refreshMenu();
    pushState();
    if (!auto) shell.openExternal(update.url);
  }
}
