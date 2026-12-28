<p align="center">
  <img src="docs/images/logo.svg" width="120" height="120" alt="OpenCode Hub logo" />
</p>

<h1 align="center">OpenCode Hub</h1>

Standalone Windows desktop app (Electron) to manage your project folders, run
**OpenCode** in an embedded terminal, stream an Android emulator, visualize
active OpenCode agents in real time, keep an eye on your OpenCode Go plan
usage, get a phone ping via **ntfy** when the orchestrator finishes a long run,
and live in the tray with a live run timer, theme presets and project quick
actions.

![OpenCode Hub — projects sidebar, embedded terminal, live Android emulator panel and agent visualizer](docs/images/hub-overview.png)

> **New here? Follow the [Setup guide](docs/SETUP.md)** — download or build the app, install OpenCode, and set up phone pings, the Android emulator panel and every optional feature, step by step.

## Architecture

```
opencode-hub/
├── electron.vite.config.ts      # main / preload / renderer build config
├── electron-builder.yml         # Windows installer + portable packaging
├── docs/
│   ├── SETUP.md                 # step-by-step setup guide (start here)
│   └── images/                  # logo, screenshots, social preview
├── mockups/                     # static HTML mockup, logo concepts + design tokens/motion notes
├── resources/                   # app/installer icon (icon.ico, icon.png, icon.svg master)
├── scripts/                     # node-pty patch/rebuild + smoke/diagnostic helpers
├── src/
│   ├── shared/types.ts          # IPC channel names + shared types (main ↔ renderer)
│   ├── main/                    # Electron main process (Node)
│   │   ├── index.ts             # window creation, handler registration, lifecycle
│   │   ├── config.ts            # persisted settings (userData/config.json)
│   │   ├── agentRuns.ts         # active root-orchestrator run tracker (timer / tray)
│   │   ├── tray.ts              # tray icon, live-status tooltip, tray menu
│   │   ├── ipc/projects.ts      # folder scan (+ git files/remote), folder picker, quick actions
│   │   ├── ipc/settings.ts      # app settings IPC + Windows login item
│   │   ├── ipc/terminal.ts      # PTY spawn / write / resize / kill handlers
│   │   ├── ipc/emulator.ts      # emulator status / launch / stream / input handlers
│   │   ├── terminal/ptyManager.ts    # node-pty session management
│   │   ├── events/agentEvents.ts     # @opencode/client event bridge
│   │   ├── notifications/phoneNotify.ts  # ntfy phone pings for long orchestrator runs
│   │   ├── emulator/emulatorManager.ts  # adb/AVD detection, launch, H.264 screen streaming, input
│   │   ├── emulator/h264.ts          # Annex-B parser, access-unit assembler, SPS → codec string
│   │   ├── usage/goUsage.ts          # OpenCode Go usage via the service's active credential
│   │   └── usage/usageHistory.ts     # usage snapshots, burn-rate pace, 90% / reset alerts
│   ├── preload/
│   │   ├── index.ts             # contextBridge API (window.api)
│   │   └── index.d.ts
│   └── renderer/                # React + TS + Tailwind (dark, LCARS-tinted)
│       └── src/
│           ├── App.tsx          # header (usage meters, run timer, settings) + 4-pane layout
│           ├── index.css        # Tailwind theme variables + theme presets
│           ├── lib/simulate.ts
│           ├── lib/popover.ts
│           └── components/
│               ├── ProjectsSidebar.tsx
│               ├── TerminalPane.tsx
│               ├── EmulatorPanel.tsx
│               ├── AgentVisualizer.tsx
│               ├── AgentGraph.tsx
│               ├── GoUsageMeters.tsx
│               ├── RunTimer.tsx
│               └── SettingsMenu.tsx
└── opencode-plugin/             # starter OpenCode V2 plugin (extension point)
```

Run `npm run dev` to launch the app in development mode.

## Quick start

1. **Get the app** — download `OpenCode.Hub-0.1.0-portable.exe` or the installer from the [latest release](https://github.com/Manbrohman/opencode-hub/releases/latest), or build it from source:

   ```bash
   git clone https://github.com/Manbrohman/opencode-hub.git
   cd opencode-hub
   npm install       # installs deps + rebuilds node-pty for Electron (postinstall)
   npm run dev       # launch the app in dev mode
   ```

2. **Install OpenCode** (the CLI the Hub drives) — follow <https://opencode.ai/docs/> and sign in to a provider inside `opencode` with `/connect`.
3. **Launch OpenCode Hub**, click **Select Root** and pick the folder that contains your projects.

Phone pings (ntfy), Go usage meters, the Android emulator panel, themes, prerequisites for building from source and troubleshooting are all covered in the **[full setup guide](docs/SETUP.md)**.

`npm install` runs `scripts/patch-node-pty.js` and `electron-rebuild -f -w node-pty` via `postinstall`. If you change the Electron version later, re-run `npm run rebuild`.

## Packaging

```bash
npm run dist      # electron-vite build + electron-builder (NSIS installer + portable .exe)
```

Output lands in `dist/`. Both an NSIS installer and a portable executable are
produced for Windows. Close any running instance of the app first
(electron-builder can't overwrite a locked output file).

## Features

- **Projects sidebar** — scans `PROJECTS_ROOT` (default `C:\Projects`, editable
  via the native *Select Root* dialog and persisted). Shows each folder's name,
  path, `AGENTS.md` presence, and a clickable git pill (`⎇ branch · N changes`
  / `clean`). Clicking the pill opens a working-tree popover listing changed
  files (colour-coded status) with Explorer / VS Code / Open on GitHub buttons.
  Each row also has quick-action icons: open in Explorer, VS Code, Windows
  Terminal, and the origin remote in the browser (when a remote exists).
- **Embedded terminal** — real `node-pty` PowerShell/cmd sessions over IPC, one
  tab per project, auto-run `opencode` toggle, resizes with the pane.
- **Android emulator panel** — appears automatically when the active project
  looks like an Android project. Lists connected devices and local AVDs, can
  launch an AVD, and streams the device screen as H.264 (`adb exec-out
  screenrecord --output-format=h264`) decoded in the renderer with WebCodecs.
  The phone frame keeps the device's exact aspect ratio (capped at 380 px wide,
  shrinking to fit short windows) and forwards mouse/keys as `adb shell input`
  (tap, swipe, text, keyevents). Streams automatically restart after
  screenrecord's ~3 minute limit.
- **Agent visualizer** — color-coded agent cards or a delegation graph plus a
  scrolling activity feed, with *Simulate Events* and *Reconnect* controls.
- **OpenCode Go usage meters** — header widget (`GO 5H / WK / MO`) showing the
  rolling 5-hour, weekly and monthly allowance percentages used, with bars
  (neutral <70%, amber ≥70%, red ≥90%) and a hover tooltip with each window's
  reset countdown and burn-rate line, e.g. `Pace +0.16%/min → stays under
  limit before reset` or `Pace +0.21%/h → limit in ~12d 12h` (computed from
  persisted snapshots in `userData/usage-history.json`; flat when nothing
  changed recently). Click to refresh; auto-refreshes every 60 s and keeps
  stale values dimmed on failure. When phone pings are enabled, the app can
  also ping you once per window at ≥90% (or limit reached) and when a window
  resets (toggles in Settings → Phone pings → Go usage alerts).
- **Live run timer** — header chip showing the active root orchestrator run
  (`● RUNNING 07:42 · project`), counted from the prompt (`session.time.busy`).
  It turns amber once the run is long enough to trigger a phone ping; click it
  for a popover with each active run's project, title, elapsed time and ping
  countdown. Idle shows a muted `IDLE` chip. Subagent sessions are ignored.
- **Phone pings (ntfy)** — header bell button opens Settings on the *Phone
  pings* tab (enable, minimum run length, ntfy topic/server/token, Go usage
  alerts, *Test ping*). When an orchestrator run lasts at least the threshold
  (default 10 min) and then finishes, the main process publishes a message to
  `https://ntfy.sh/<topic>` (or a self-hosted server) so the ntfy app on your
  Android phone buzzes, e.g. *"orchestrator finished in 14m"* /
  *"opencode-hub — Fix the build"*. Only root `orchestrator` sessions count
  (subagent sessions going idle are ignored), and runs parked on a question
  form or permission request are not reported as finished. A fresh random
  topic is generated on first launch. The desktop app (and the PC) must be
  running/awake to send pings.
- **Settings, themes, tray & startup** — the gear button opens Settings with
  three tabs: *Appearance* (theme presets: Nebula, Voyager, Emerald, Nova —
  applied instantly and saved), *Startup* (start with Windows hidden in the
  tray, keep running in the tray on window close), *Phone pings*. The app
  lives in the system tray: left-click shows/hides the window, right-click
  opens a menu (status, start with Windows, tray mode, phone pings, quit) and
  the tooltip shows the live orchestrator run timer. Closing the window hides
  it to the tray by default; only a second launch brings the running instance
  to the front (single-instance lock).

## How OpenCode integration works

OpenCode V2 is client/server. The `opencode` TUI you run in the embedded terminal
is one client of a shared background *service* that owns sessions, config,
plugins, permissions, and tools. The app connects to that same service with
`@opencode/client` and subscribes to its event stream, so the visualizer reflects
whatever the TUI (and its agents) are doing — **no custom HTTP bridge or
forwarding plugin required**. The same connection is used to read credentials
for the Go usage meters.

The Go usage meters take the active `opencode-go` credential from the service's
credential store (in the main process only) and call
`GET https://opencode.ai/zen/go/v1/usage`, which returns the same
`rolling` / `weekly` / `monthly` percentages and reset times as the Go console.
(The service's `/api/experimental/usage/limits` endpoint returned `data: null`
during testing.)

Phone pings listen to the same event stream: on a root `orchestrator`
session's `session.execution.succeeded` / `.failed` / `.interrupted` (this
service version does not emit `session.idle` for a finished turn), the app
reads the session back (`parentID`, `agent`, `time.busy` → `time.idle`,
pending forms/permissions) and only pings when the run really finished after
the configured duration.

Agent plugins such as `oh-my-opencode-slim` are ordinary OpenCode config. Because
the app just runs `opencode`, all of its agents, skills, and MCP servers load
automatically; the visualizer keys off the *actual* running session events rather
than re-parsing that config.

The `opencode-plugin/` directory is a starter plugin for custom extension points
(RPC events, custom tools/hooks) — see its README.

## Notes

- `@opencode/client` is lazy-loaded in the main process (dynamic import) so the app
  still runs if OpenCode/the service isn't installed; the *Simulate Events* button
  exercises the visualizer in that case. When the service is reachable the agent
  bridge auto-starts on launch.
- Requires Windows Build Tools (MSVC) for the `node-pty` native module. node-pty's
  build enables Spectre mitigation by default, which needs the "Spectre-mitigated
  libraries" VS component; `scripts/patch-node-pty.js` (run automatically before
  every rebuild) disables it so a stock MSVC toolchain works.
- Run `scripts/smoke-pty.cjs` (`npx electron scripts/smoke-pty.cjs`) to verify the
  native module, or set `OPENCODE_HUB_SMOKE=1` and launch to auto-quit after load.
