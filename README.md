# Electron host

A reliable, offline-first screen mirroring and sharing application for **Windows 11** (Electron host) and **Android Chrome / Desktop Chrome & Edge** (browser viewers) over local Wi-Fi or Windows Mobile Hotspot — with **zero internet connection** and **zero cloud dependencies**.

---

## Download for Windows (Ready-to-Run Installer)

Any Windows 10/11 (64-bit) user can download and run the installer directly without installing Node.js:

- **[Download `Electron-host-Setup-1.0.0.exe`](downloads/Electron-host-Setup-1.0.0.exe)**

Double-click the `.exe` to install and launch **Electron host**. When Windows Defender Firewall prompts on first launch, allow access on **Private networks**.

---

## Architecture Overview

```text
offline-screen-mirror/
├── desktop/
│   ├── main/            # Electron main process (IPC, desktopCapturer, permissions, session lifecycle)
│   ├── preload/         # Context-isolated preload bridge (contextBridge)
│   └── renderer/        # React + TypeScript host UI (dashboard, source picker, QR/PIN, live stats)
├── viewer/              # Offline-bundled React + TypeScript browser viewer (QR/PIN join, WebRTC stage)
├── server/              # Fastify local HTTP server + WebSocket signaling + SessionService + network discovery
├── networking/          # Modular connection providers (wifi, hotspot, wifi-direct placeholder)
├── streaming/           # ManagedPeerConnection, AdaptiveQualityController, ReconnectManager, getStats parser
├── shared/              # Shared TypeScript types and constants
└── tests/               # Vitest unit/integration tests and Playwright E2E tests
```

### Key Design Decisions
- **100% Local & Offline**: All frontend assets, QR generation (`qrcode`), Fastify HTTP server, and `ws` WebSocket signaling run locally on the host. No CDNs, external fonts, or cloud databases are used.
- **Direct Local WebRTC**: `OFFLINE_RTC_CONFIG` sets `iceServers: []` so WebRTC gathers local host ICE candidates without contacting external STUN/TURN servers.
- **Modern Electron Screen Capture**: Uses `session.defaultSession.setDisplayMediaRequestHandler` + `desktopCapturer` with `navigator.mediaDevices.getDisplayMedia()`, avoiding deprecated constraints.
- **Adaptive Quality Engine**: Uses `RTCRtpSender.getParameters()` / `setParameters()` (`degradationPreference: 'maintain-resolution'`) and `RTCPeerConnection.getStats()` with hysteresis and cooldowns across three profiles:
  - **Text Clarity** (`1080p`, `10 FPS`, `1.5 Mbps`)
  - **Balanced** (`1080p`, `18 FPS`, `2.5 Mbps`)
  - **Low Bandwidth** (`720p`, `10 FPS`, `750 kbps`)
- **Session Security**: Cryptographically random session IDs and 6-digit PINs, constant-time comparison, per-IP PIN rate limiting (5 attempts -> 60s lockout), WebSocket origin validation, and Electron `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, and restrictive CSP.

---

## System Prerequisites

- **Host OS**: Windows 11 (or Windows 10) x64
- **Node.js**: v20+ (tested on Node v24.19.0)
- **npm**: v10+ (tested on npm 11.17.0)
- **Viewer Devices**:
  - Android phone with Google Chrome
  - Windows laptop with Chrome or Microsoft Edge

---

## Installation & Development Commands

```powershell
# 1. Install dependencies
npm install

# 2. Typecheck main + web projects
npm run typecheck

# 3. Build Electron main, host renderer, and browser viewer
npm run build

# 4. Run the Electron host application
npm start
```

### Running Automated Tests

```powershell
# Unit & integration tests (Vitest)
npm test

# End-to-end browser viewer tests (Playwright)
npm run test:e2e
```

### Building the Windows Installer

```powershell
# Builds all bundles and packages the NSIS Windows installer into release/
npm run package:win
```

---

## How to Use Offline

### Mode 1: Existing Wi-Fi (No Internet Required)
1. Connect your Windows host laptop and your Android phone (or second laptop) to the same Wi-Fi router. The router does **not** need an internet connection.
2. Launch **Offline Screen Mirror** (`npm start` or the installed app).
3. Go to **Start Sharing**, select **Mode 1: Existing Wi-Fi**, and verify your Wi-Fi IPv4 address is selected.
4. Select a **Display** or **Application Window** and click **Start Sharing**.
5. Scan the **QR code** with Android Chrome (or open the **Viewer URL** in Chrome/Edge on another laptop) and enter the 6-digit **Session PIN**.

### Mode 2: Host Wi-Fi Hotspot (No Router Required)
1. On Windows 11, click **Open Windows Hotspot Settings** in the app (or open **Settings → Network & internet → Mobile hotspot**) and turn **Mobile hotspot** on.
2. Connect your Android phone or second laptop to the Windows Mobile Hotspot Wi-Fi network.
3. Click **Refresh** in **Start Sharing**, select **Mode 2: Host Wi-Fi Hotspot**, and select the `192.168.137.x` hotspot adapter.
4. Choose your screen/window and click **Start Sharing**, then scan the QR code and enter the PIN.

### Mode 3: Direct Stream (Internet / Anywhere via UDP/TCP P2P)
Share your screen with viewers on **any network** (different Wi-Fi or mobile data) with **zero data storage**:
1. Start the stateless signaling relay (`npm run start:relay` or deploy `relay/relayServer.ts` to Render, Railway, Fly.io, or your own VPS). The relay only forwards WebRTC handshake JSON in RAM — it stores zero video, zero logs, and zero user data.
2. In **Electron host**, open **Share Screen** (or **Preferences**), select **Direct Stream (Internet / Anywhere via UDP/TCP P2P)**, and enter your Relay URL (e.g. `https://your-relay.example.com`).
3. Click **Start Sharing**, then send the **Viewer Link** + **6-digit code** (or **QR code** for instant 1-tap connect) to any viewer. Video streams directly peer-to-peer over DTLS-SRTP encrypted **UDP** (with automatic **TCP** fallback).

---

## Troubleshooting

### Windows Firewall Blocking Viewer Connections
If the viewer cannot load the QR URL or WebSocket connection times out:
1. Ensure your active Wi-Fi network profile in Windows is set to **Private** (not Public).
2. When Windows Defender Firewall prompts on first launch of **Offline Screen Mirror** / **Electron**, allow access on **Private networks**.
3. Verify the configured port (default `47821`) is not blocked by third-party security software.

### Wi-Fi Router AP / Client Isolation
Many public, hotel, or guest Wi-Fi routers enable **AP Isolation** (Client Isolation), which blocks device-to-device traffic on the same SSID.
- **Fix**: Switch to **Mode 2: Host Wi-Fi Hotspot** (Windows Mobile Hotspot) so the host and viewer communicate directly without router isolation.

### Verifying Completely Offline Operation
The application displays **Local Network** and **Internet** as two independent statuses:
- When **Internet** shows `Offline (OK)`, local screen sharing continues normally as long as **Local Network** is `Ready`.
- No internet DNS, cloud authentication, or external STUN/TURN servers are used.
