import fs from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, ipcMain, Menu } from 'electron';
import { NetworkManager } from './networkManager';
import { configureSessionPermissions, setPendingCaptureSourceId } from './permissions';
import { listCaptureSources } from './screenCapture';
import { SessionManager } from './sessionManager';
import type {
  ConnectionMode,
  ConnectionState,
  HostSettings,
  QualityProfileId,
  SignalingMessage,
  ViewerStreamStats,
} from '../../shared/types';

let mainWindow: BrowserWindow | null = null;
const networkManager = new NetworkManager();
let sessionManager: SessionManager;

function sendToRenderer(channel: string, payload?: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function resolveBuildAsset(filename: string): string {
  const fromDist = path.resolve(__dirname, '..', '..', '..', 'build', filename);
  if (fs.existsSync(fromDist)) return fromDist;
  return path.join(app.getAppPath(), 'build', filename);
}

function createMainWindow(): void {
  Menu.setApplicationMenu(null);
  const iconPath = resolveBuildAsset('icon-dark.png');
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 820,
    minWidth: 960,
    minHeight: 680,
    title: 'Electron host',
    icon: iconPath,
    backgroundColor: '#060913',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  });

  // Restrict external navigation and popup windows
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const devUrl = process.env.VITE_DEV_SERVER_URL;
    if (devUrl && url.startsWith(devUrl)) return;
    if (url.startsWith('file://')) return;
    event.preventDefault();
  });

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    void mainWindow.loadURL(devServerUrl);
  } else {
    const rendererIndex = path.resolve(__dirname, '..', '..', 'renderer', 'index.html');
    void mainWindow.loadFile(rendererIndex);
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerIpcHandlers(): void {
  ipcMain.handle('network:getInterfaces', () => {
    return networkManager.getStatus();
  });

  ipcMain.handle('network:checkInternet', () => {
    return networkManager.checkInternet();
  });

  ipcMain.handle('network:openHotspotSettings', async () => {
    await networkManager.openWindowsHotspotSettings();
  });

  ipcMain.handle('network:checkFirewall', () => {
    return networkManager.checkFirewallRule();
  });

  ipcMain.handle('network:allowFirewall', () => {
    return networkManager.allowInFirewall();
  });

  ipcMain.handle('app:setThemeIcon', (_event, theme: unknown) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const filename = theme === 'light' ? 'icon-light.png' : 'icon-dark.png';
    const nextIcon = resolveBuildAsset(filename);
    if (fs.existsSync(nextIcon)) {
      mainWindow.setIcon(nextIcon);
    }
  });

  ipcMain.handle('capture:getSources', () => {
    return listCaptureSources();
  });

  ipcMain.handle('capture:selectSource', (_event, sourceId: unknown) => {
    if (typeof sourceId !== 'string' || sourceId.length === 0 || sourceId.length > 256) {
      throw new Error('Invalid capture source ID');
    }
    setPendingCaptureSourceId(sourceId);
  });

  ipcMain.handle(
    'session:start',
    async (
      _event,
      options: {
        interfaceAddress: string;
        mode: ConnectionMode;
        port?: number;
        maxViewers?: number;
        qualityProfile?: QualityProfileId;
        relayUrl?: string;
      }
    ) => {
      if (!options || typeof options.interfaceAddress !== 'string') {
        throw new Error('Invalid interfaceAddress');
      }
      return sessionManager.startSession(options);
    }
  );

  ipcMain.handle('session:stop', async () => {
    setPendingCaptureSourceId(null);
    await sessionManager.stopSession();
  });

  ipcMain.handle('session:kickViewer', (_event, viewerId: unknown) => {
    if (typeof viewerId !== 'string' || viewerId.length === 0) {
      throw new Error('Invalid viewerId');
    }
    sessionManager.kickViewer(viewerId);
  });

  ipcMain.handle('signaling:send', (_event, message: SignalingMessage) => {
    if (!message || typeof message.type !== 'string') {
      throw new Error('Invalid signaling message');
    }
    sessionManager.sendSignaling(message);
  });

  ipcMain.handle(
    'viewer:updateStats',
    (
      _event,
      payload: { viewerId: string; stats: ViewerStreamStats; profile: QualityProfileId }
    ) => {
      if (!payload || typeof payload.viewerId !== 'string') return;
      sessionManager.updateViewerStats(payload.viewerId, payload.stats, payload.profile);
    }
  );

  ipcMain.handle(
    'viewer:updateState',
    (_event, payload: { viewerId: string; state: ConnectionState }) => {
      if (!payload || typeof payload.viewerId !== 'string') return;
      sessionManager.updateViewerState(payload.viewerId, payload.state);
    }
  );

  ipcMain.handle('settings:get', () => {
    return sessionManager.getSettings();
  });

  ipcMain.handle('settings:save', (_event, partial: Partial<HostSettings>) => {
    return sessionManager.saveSettings(partial ?? {});
  });
}

void app.whenReady().then(() => {
  configureSessionPermissions();

  sessionManager = new SessionManager(
    networkManager,
    {
      onSignalingMessage: (msg) => sendToRenderer('signaling:message', msg),
      onViewerJoined: (viewer) => sendToRenderer('viewer:joined', viewer),
      onViewerLeft: (viewerId) => sendToRenderer('viewer:left', viewerId),
      onSessionExpired: () => sendToRenderer('session:expired'),
    },
    app.getAppPath()
  );

  registerIpcHandlers();
  createMainWindow();

  networkManager.startMonitoring((status) => {
    sendToRenderer('network:changed', status);
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', async () => {
  networkManager.stopMonitoring();
  if (sessionManager) {
    await sessionManager.stopSession();
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
