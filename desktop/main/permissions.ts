import { desktopCapturer, session } from 'electron';

let pendingSourceId: string | null = null;

export function setPendingCaptureSourceId(sourceId: string | null): void {
  pendingSourceId = sourceId;
}

export function getPendingCaptureSourceId(): string | null {
  return pendingSourceId;
}

/**
 * Configures least-privilege Electron session permissions and the modern
 * setDisplayMediaRequestHandler workflow for screen capture.
 */
export function configureSessionPermissions(): void {
  const defaultSession = session.defaultSession;

  // Deny all unsolicited web permissions (camera, mic, geolocation, notifications, etc.)
  defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    const allowed = permission === 'media' || (permission as string) === 'display-capture';
    callback(allowed);
  });

  defaultSession.setPermissionCheckHandler((_webContents, permission) => {
    return permission === 'media' || (permission as string) === 'display-capture';
  });

  // Modern Electron screen capture handler invoked by navigator.mediaDevices.getDisplayMedia()
  defaultSession.setDisplayMediaRequestHandler(async (_request, callback) => {
    try {
      const sources = await desktopCapturer.getSources({
        types: ['screen', 'window'],
        thumbnailSize: { width: 1, height: 1 },
      });

      if (sources.length === 0) {
        callback({});
        return;
      }

      const selected =
        (pendingSourceId ? sources.find((s) => s.id === pendingSourceId) : null) ??
        sources.find((s) => s.id.startsWith('screen:')) ??
        sources[0];

      callback({ video: selected, audio: 'loopback' });
    } catch {
      callback({});
    }
  });
}
