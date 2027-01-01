import path from 'node:path';
import { _electron as electron, expect, test } from '@playwright/test';

test('Electron host launches with context isolation, network discovery, and desktopCapturer', async () => {
  const electronApp = await electron.launch({
    executablePath: path.resolve(process.cwd(), 'node_modules/electron/dist/electron.exe'),
    args: ['--no-sandbox', path.resolve(process.cwd(), 'dist/desktop/main/main.js')],
  });

  try {
    const window = await electronApp.firstWindow();
    await expect(window).toHaveTitle('Electron host');

    // Verify Electron security: contextIsolation enabled, nodeIntegration disabled
    const securityCheck = await window.evaluate(() => ({
      hasDesktopApi: typeof window.desktopApi === 'object' && window.desktopApi !== null,
      hasNodeRequire: typeof (window as unknown as { require?: unknown }).require !== 'undefined',
      hasProcess: typeof (window as unknown as { process?: unknown }).process !== 'undefined',
    }));

    expect(securityCheck.hasDesktopApi).toBe(true);
    expect(securityCheck.hasNodeRequire).toBe(false);
    expect(securityCheck.hasProcess).toBe(false);

    // Verify real network interface discovery
    const connectivity = await window.evaluate(() => window.desktopApi.getInterfaces());
    expect(Array.isArray(connectivity.interfaces)).toBe(true);

    // Verify real Windows desktopCapturer sources
    const sources = await window.evaluate(() => window.desktopApi.getCaptureSources());
    expect(Array.isArray(sources)).toBe(true);
    expect(sources.length).toBeGreaterThan(0);
    expect(sources.some((s) => s.type === 'screen')).toBe(true);
  } finally {
    await electronApp.close();
  }
});
