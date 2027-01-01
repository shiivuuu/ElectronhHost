import path from 'node:path';
import { expect, test } from '@playwright/test';
import { LocalServer } from '../../server/localServer';
import { SessionService } from '../../server/sessionService';

test('viewer page rejects wrong PIN and joins with valid PIN via short URL', async ({ page }) => {
  const sessionService = new SessionService();
  const server = new LocalServer(sessionService);
  const joinedIds: string[] = [];

  const bound = await server.start({
    hostAddress: '127.0.0.1',
    port: 0,
    viewerDistPath: path.resolve(process.cwd(), 'dist/viewer'),
    getDefaultQualityProfile: () => 'text-clarity',
    onViewerJoined: (v) => {
      joinedIds.push(v.viewerId);
    },
    onViewerLeft: () => {},
    onViewerMessage: () => {},
  });

  const session = await sessionService.createSession({
    hostAddress: bound.address,
    port: bound.port,
    mode: 'wifi',
  });

  try {
    await page.goto(session.viewerUrl);
    await expect(page.getByRole('heading', { name: 'View Shared Screen' })).toBeVisible();

    // Try wrong PIN
    await page.locator('#session-pin').fill('000000');
    await page.getByRole('button', { name: 'Watch Screen' }).click();
    await expect(page.locator('.error-box')).toContainText('Incorrect PIN');

    // Enter valid PIN (even with a space like "123 456")
    const formattedPin = `${session.pin.slice(0, 3)} ${session.pin.slice(3)}`;
    await page.locator('#session-pin').fill(formattedPin);
    await page.getByRole('button', { name: 'Watch Screen' }).click();

    await expect.poll(() => joinedIds.length).toBe(1);
  } finally {
    await server.stop();
  }
});

test('viewer auto-connects directly without PIN prompt when QR token is in URL', async ({ page }) => {
  const sessionService = new SessionService();
  const server = new LocalServer(sessionService);
  const joinedIds: string[] = [];

  const bound = await server.start({
    hostAddress: '127.0.0.1',
    port: 0,
    viewerDistPath: path.resolve(process.cwd(), 'dist/viewer'),
    getDefaultQualityProfile: () => 'text-clarity',
    onViewerJoined: (v) => {
      joinedIds.push(v.viewerId);
    },
    onViewerLeft: () => {},
    onViewerMessage: () => {},
  });

  const session = await sessionService.createSession({
    hostAddress: bound.address,
    port: bound.port,
    mode: 'wifi',
  });

  try {
    await page.goto(
      `${session.viewerUrl}/?session=${encodeURIComponent(session.sessionId)}&qt=${encodeURIComponent(session.qrToken)}`
    );
    await expect.poll(() => joinedIds.length).toBe(1);
  } finally {
    await server.stop();
  }
});
