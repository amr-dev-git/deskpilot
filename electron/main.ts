import { app, BrowserWindow, Menu, Tray, globalShortcut, ipcMain, nativeImage } from 'electron';
import type { Server } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function getAppRoot(): string {
  try {
    return app.getAppPath() || path.resolve(__dirname, '../..');
  } catch {
    return path.resolve(__dirname, '../..');
  }
}

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let httpServer: Server | null = null;
let isQuitting = false;
let embeddedPort = 3000;

function getIconPath(): string {
  return path.join(getAppRoot(), 'assets', process.platform === 'win32' ? 'deskpilot-icon.ico' : 'deskpilot-icon.png');
}

async function bootEmbeddedBackend(): Promise<number> {
  if (process.env.DESKPILOT_DEV_URL) {
    return Number(new URL(process.env.DESKPILOT_DEV_URL).port || 3000);
  }
  process.env.DESKPILOT_EMBEDDED = '1';
  process.env.DESKPILOT_RUNTIME = 'electron';
  process.env.DESKPILOT_APP_ROOT = getAppRoot();
  process.env.DESKPILOT_DATA_DIR = path.join(app.getPath('userData'), 'data');
  if (app.isPackaged) {
    process.env.NODE_ENV = 'production';
  }

  const { startServer } = await import('../server.js');
  const preferredPort = app.isPackaged ? 0 : Number(process.env.PORT || 3000);
  const started = await startServer({ host: '127.0.0.1', port: preferredPort });
  httpServer = started.server;
  embeddedPort = started.port;
  return started.port;
}

function showMainWindow() {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function createWindow(port: number) {
  const icon = nativeImage.createFromPath(getIconPath());
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    title: 'DeskPilot — Voice & Vision AI Co-Pilot',
    backgroundColor: '#0B0E14',
    icon: icon.isEmpty() ? undefined : icon,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  const targetUrl = process.env.DESKPILOT_DEV_URL || `http://127.0.0.1:${port}/`;
  void mainWindow.loadURL(targetUrl);

  mainWindow.on('close', (e) => {
    if (!isQuitting && tray) {
      e.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function createTray() {
  const trayIconPath = path.join(getAppRoot(), 'assets', 'deskpilot-icon.png');
  const image = nativeImage.createFromPath(trayIconPath);
  if (image.isEmpty()) return;

  tray = new Tray(image.resize({ width: 16, height: 16 }));
  tray.setToolTip('DeskPilot — Windows AI Co-Pilot');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Open DeskPilot', click: () => showMainWindow() },
      {
        label: 'Voice Prompt (Ctrl+Shift+Space)',
        click: () => {
          showMainWindow();
          mainWindow?.webContents.send('deskpilot:focus-voice');
        },
      },
      { type: 'separator' },
      {
        label: 'Emergency Stop (Ctrl+Shift+Esc)',
        click: async () => {
          const { triggerEmergencyStop } = await import('../lib/windows-driver.js');
          await triggerEmergencyStop();
          mainWindow?.webContents.send('deskpilot:killed');
        },
      },
      { type: 'separator' },
      {
        label: 'Quit DeskPilot',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]),
  );
  tray.on('double-click', () => showMainWindow());
}

function registerShortcuts() {
  globalShortcut.register('CommandOrControl+Shift+Space', () => {
    showMainWindow();
    mainWindow?.webContents.send('deskpilot:focus-voice');
  });

  globalShortcut.register('CommandOrControl+Shift+Escape', async () => {
    const { triggerEmergencyStop } = await import('../lib/windows-driver.js');
    await triggerEmergencyStop();
    mainWindow?.webContents.send('deskpilot:killed');
  });
}

ipcMain.handle('deskpilot:platform', () => ({
  platform: process.platform,
  arch: process.arch,
  app: 'DeskPilot',
  version: app.getVersion(),
  packaged: app.isPackaged,
  port: embeddedPort,
  dataDir: process.env.DESKPILOT_DATA_DIR || path.join(app.getPath('userData'), 'data'),
}));

ipcMain.handle('deskpilot:kill', async () => {
  const { triggerEmergencyStop } = await import('../lib/windows-driver.js');
  return triggerEmergencyStop();
});

const singleLock = app.requestSingleInstanceLock();
if (!singleLock) {
  app.quit();
} else {
  app.on('second-instance', () => showMainWindow());

  app.whenReady().then(async () => {
    const port = await bootEmbeddedBackend();
    createWindow(port);
    createTray();
    registerShortcuts();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow(embeddedPort);
      } else {
        showMainWindow();
      }
    });
  });

  app.on('before-quit', () => {
    isQuitting = true;
    globalShortcut.unregisterAll();
    if (httpServer) {
      httpServer.close();
      httpServer = null;
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' && !tray) {
      app.quit();
    }
  });
}
