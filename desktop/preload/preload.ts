import { contextBridge, ipcRenderer } from 'electron';
import type { DesktopBridgeApi } from '../../shared/types';

function subscribe<T>(channel: string, callback: (payload: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, payload: T) => {
    callback(payload);
  };
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

const desktopApi: DesktopBridgeApi = {
  getInterfaces: () => ipcRenderer.invoke('network:getInterfaces'),
  checkInternet: () => ipcRenderer.invoke('network:checkInternet'),
  getCaptureSources: () => ipcRenderer.invoke('capture:getSources'),
  selectCaptureSource: (sourceId) => ipcRenderer.invoke('capture:selectSource', sourceId),
  startSession: (options) => ipcRenderer.invoke('session:start', options),
  stopSession: () => ipcRenderer.invoke('session:stop'),
  kickViewer: (viewerId) => ipcRenderer.invoke('session:kickViewer', viewerId),
  sendSignaling: (message) => ipcRenderer.invoke('signaling:send', message),
  updateViewerStats: (viewerId, stats, profile) =>
    ipcRenderer.invoke('viewer:updateStats', { viewerId, stats, profile }),
  updateViewerState: (viewerId, state) =>
    ipcRenderer.invoke('viewer:updateState', { viewerId, state }),
  openHotspotSettings: () => ipcRenderer.invoke('network:openHotspotSettings'),
  checkFirewall: () => ipcRenderer.invoke('network:checkFirewall'),
  allowFirewall: () => ipcRenderer.invoke('network:allowFirewall'),
  setThemeIcon: (theme) => ipcRenderer.invoke('app:setThemeIcon', theme),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (settings) => ipcRenderer.invoke('settings:save', settings),
  onSignalingMessage: (cb) => subscribe('signaling:message', cb),
  onViewerJoined: (cb) => subscribe('viewer:joined', cb),
  onViewerLeft: (cb) => subscribe('viewer:left', cb),
  onNetworkChanged: (cb) => subscribe('network:changed', cb),
  onSessionExpired: (cb) => subscribe('session:expired', cb),
};

contextBridge.exposeInMainWorld('desktopApi', desktopApi);
