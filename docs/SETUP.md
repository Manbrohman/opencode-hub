# Setup guide

This guide walks you through everything needed to get **OpenCode Hub** running on your Windows PC — from a fresh machine to a fully working setup with OpenCode, phone pings, Go usage meters and the Android emulator panel.

OpenCode Hub is a companion desktop app for [OpenCode](https://opencode.ai/docs/): it does not replace OpenCode, it gives it a control room — project folders, an embedded terminal, live agent visualisation, emulator streaming, usage meters and phone notifications.

![OpenCode Hub — projects sidebar, embedded terminal, live Android emulator panel and agent visualizer](images/hub-overview.png)

*Four panes from left to right: project folders, the embedded terminal, the phone-framed Android emulator stream and the live agent panel.*

**Time needed:** about 5 minutes if you download the ready-made app, 20–30 minutes if you build from source.

**Contents**

1. [Requirements](#1-requirements)
2. [Install the Hub](#2-install-the-hub) — [Option A: download a release](#option-a--download-a-release-recommended) · [Option B: build from source](#option-b--build-from-source)
3. [Install and sign in to OpenCode](#3-install-and-sign-in-to-opencode)
4. [First run of the Hub](#4-first-run-of-the-hub)
5. [Optional features](#5-optional-features) — [Phone pings](#phone-pings-ntfy) · [Go usage meters](#go-usage-meters) · [Android emulator](#android-emulator-panel) · [Quick actions](#sidebar-quick-actions) · [Tray, startup & themes](#tray-startup-and-themes)
6. [Troubleshooting](#6-troubleshooting)
7. [Where your data lives / uninstall](#7-where-your-data-lives--uninstall)

---

## 1. Requirements

| | Needed for | Notes |
|---|---|---|
| **Windows 10 or 11 (x64)** | The app itself | OpenCode Hub is Windows-only. |
| **[OpenCode CLI](https://opencode.ai/docs/)** | Agents, terminal auto-run, phone pings, Go usage | Free and open source; install it separately (see [section 3](#3-install-and-sign-in-to-opencode)). |
| **An LLM provider or OpenCode Go plan** | Actually running agents | Configured inside OpenCode; see the OpenCode docs. The Go usage meters only light up with an OpenCode Go credential, but everything else works with any provider. |
| **Node.js + Visual Studio Build Tools** | Only for [Option B (build from source)](#option-b--build-from-source) | Not needed when you download a release. |

Everything else is optional and covered in [section 5](#5-optional-features): the [ntfy](https://ntfy.sh) phone app for pings, the Android SDK for the emulator panel, VS Code / Windows Terminal for quick actions, and Git for the git badges.

---

## 2. Install the Hub

Pick one option.

### Option A — Download a release (recommended)

1. Open the [latest release](https://github.com/Manbrohman/opencode-hub/releases/latest) page.
2. Download one of the two Windows files:

   | File | What it is | Best for |
   |---|---|---|
   | `OpenCode.Hub-0.1.0-portable.exe` | Single portable executable. No installation; each launch unpacks to a temp folder, so the first start takes a few seconds longer. | Trying it out, USB sticks, keeping the machine clean. |
   | `OpenCode.Hub.Setup.0.1.0.exe` | Standard installer. Lets you choose the install folder and creates Desktop + Start Menu shortcuts. | Everyday use. |

   (GitHub replaces spaces in asset names with dots, so the files on the release page use the dotted names above.)

3. Run it. The build is **not code-signed**, so Windows SmartScreen will probably show *"Windows protected your PC"*:
   - Click **More info**, then **Run anyway**.
4. Continue to [section 3](#3-install-and-sign-in-to-opencode).

> [!NOTE]
> The portable and installer builds are the same app. The portable exe re-extracts itself on every launch — that's normal for Electron portable builds.

### Option B — Build from source

Use this if you want to develop the Hub or don't trust a binary.

**Prerequisites**

- [Git for Windows](https://git-scm.com/download/win)
- [Node.js](https://nodejs.org/) LTS (includes npm)
- **Python 3** (node-gyp uses it when compiling native modules)
- **Visual Studio Build Tools 2022** with the **Desktop development with C++** workload (MSVC v143 + Windows 10/11 SDK)

**Steps**

```powershell
git clone https://github.com/Manbrohman/opencode-hub.git
cd opencode-hub
npm install      # installs dependencies and rebuilds node-pty for Electron
npm run dev      # launches the app in development mode
```

`npm install` runs `scripts/patch-node-pty.js` and `electron-rebuild -f -w node-pty` automatically. The patch disables node-pty's Spectre-mitigation requirement, so the "Spectre-mitigated libraries" VS component is **not** needed.

**Useful scripts**

| Command | What it does |
|---|---|
| `npm run dev` | Run the app in development mode. |
| `npm run typecheck` | TypeScript check for main/preload and renderer. |
| `npm run build` | Compile main, preload and renderer into `out/`. |
| `npm run dist` | Build and package `dist\OpenCode Hub Setup 0.1.0.exe` + `dist\OpenCode Hub-0.1.0-portable.exe`. **Close the running app first** — electron-builder hangs if an output file is locked. |
| `npm run rebuild` | Rebuild `node-pty` after changing the Electron version. |
| `npx electron scripts/smoke-pty.cjs` | Smoke-test the native terminal module inside Electron. |

> [!TIP]
> If `npm install` fails while compiling `node-pty`, install the VS Build Tools C++ workload and Python 3, then run `npm run rebuild`.

Continue to [section 3](#3-install-and-sign-in-to-opencode).

---

## 3. Install and sign in to OpenCode

OpenCode Hub talks to the shared OpenCode background service. You only need to install and sign in to OpenCode once — the Hub finds the service automatically.

1. **Install OpenCode** by following the official guide: **<https://opencode.ai/docs/>**.
   - On Windows, download the standalone x64 CLI zip ([`opencode-windows-x64.zip`](https://opencode.ai/update/api/latest/cli/opencode/opencode-windows-x64.zip)) and extract it to a folder such as `%LOCALAPPDATA%\Programs\opencode`, then add that folder to your `Path` environment variable.
   - Or, if you already have Node.js: `npm install -g @opencode/cli`.
   - Windows package managers (winget/scoop/choco) are not supported by the official installer.
2. **Check it works.** Open a new PowerShell window and run:

   ```powershell
   opencode --version
   ```

3. **Sign in.** Run `opencode` in any folder once and use `/connect` inside the TUI to connect a provider (or your OpenCode Go plan). See the *Connect* section of the [OpenCode docs](https://opencode.ai/docs/) for the provider list and how to subscribe to OpenCode Go.
4. Close the TUI (or leave it open — the Hub can connect while it runs).

> [!NOTE]
> You don't need to start any server yourself. OpenCode V2 starts a shared background service on demand; OpenCode Hub connects to that same service and listens to its event stream. If OpenCode is not installed yet, the Hub still opens and shows the *Simulate Events* demo in the Agents panel.

**Want the Go usage meters?** They read the active `opencode-go` credential from OpenCode. Connect an OpenCode Go plan in OpenCode and the meters appear automatically (see [Go usage meters](#go-usage-meters)).

**Want phone pings?** That needs the optional [ntfy app](#phone-pings-ntfy) — you can set it up now or later.

---

## 4. First run of the Hub

1. **Launch OpenCode Hub.** On first launch the sidebar points at `C:\Projects` (you can change it in the next step). The **Agents** panel should show a green **connected** chip if OpenCode is installed.

   ![OpenCode Hub with a project open — sidebar, terminal and agents panel](images/main-window.png)
2. **Pick your projects root.** Click **Select Root** in the sidebar and choose the folder that contains your project folders (for example `C:\Projects`). Every folder inside it appears in **LOCAL FOLDERS**; cache/tool folders such as `__pycache__`, `node_modules`, `venv` and hidden dot-folders are skipped automatically.

   ![Sidebar folder cards](images/sidebar-folders.png)

   Each folder is a card showing:
   - the folder name, its path, and an **AGENTS** badge when it contains an `AGENTS.md`;
   - a clickable **git pill** (`⎇ main · 2 changes` or `⎇ main · clean`, or *not a repo*);
   - small **quick-action buttons** — Explorer, VS Code, Windows Terminal, and your remote repository in the browser (when an `origin` remote exists).

3. **Click a folder card** to open a terminal tab in that folder. The embedded terminal is a real PowerShell (or Command Prompt — pick it in the terminal header) session:
   - **auto-run opencode** is checked by default: about half a second after the tab opens it types `opencode` for you. Uncheck it if you'd rather type commands yourself.
   - Tabs are per project; close one with **×**.

4. **Explore the Agents panel** on the right:
   - **Cards** shows each agent with its model and live status; **Graph** draws the orchestrator → subagent delegation graph; below is the shared activity feed.
   - **Simulate Events** plays fake agent activity so you can see the visualiser without running OpenCode.
   - **Reconnect** reconnects the event bridge if the service was restarted.
   - The bridge chip shows *connected* / *not connected* / *error*.

5. **Watch the run timer.** The chip in the header shows **IDLE** when nothing is running, or **● RUNNING 07:42** while a root orchestrator run is in progress (counted from the prompt). Click it for a popover with each active run's project, title, elapsed time and ping countdown. It turns amber once the run has lasted long enough to trigger a phone ping.

6. **Check git changes and quick actions.** Click the git pill on a folder card to open the working-tree popover — changed files with colour-coded status (`M`, `A`, `D`, `??`, `R`) and buttons to open the folder in Explorer / VS Code or the repository on GitHub.

   ![Working tree popover](images/working-tree.png)

7. **Settings** (gear button in the header) has three tabs:
   - **APPEARANCE** — theme presets (see [themes](#tray-startup-and-themes)).
   - **STARTUP** — start with Windows, keep running in the tray.
   - **PHONE PINGS** — ntfy setup and Go usage alerts (also reachable with the bell button).

   The window can be hidden with **Hide Projects** / **Hide Agents** buttons in the header. Closing the window hides the Hub to the system tray by default — it keeps running in the background.

That's the core setup complete. Everything below is optional.

---

## 5. Optional features

### Phone pings (ntfy)

Get a push notification on your phone when the orchestrator finishes a long run — so you can walk away from the desk.

**What triggers a ping**

- Only a **root orchestrator run** counts — the `orchestrator` session that completes *all* tasks from your prompt. Subagents (explorer, fixer, designer…) going idle never ping.
- The run must last at least the **minimum run length** (default **10 minutes**), measured from your prompt (`session.time.busy`) to the end of the turn (`session.time.idle`).
- No ping while the orchestrator is waiting on you (a question form or a permission request). If you answer later and the run completes, the ping fires then.
- One ping per finished run.
- Message format: **"orchestrator finished in 14m"** with body **"opencode-hub — Fix the build"**.

**Set it up**

1. Install the **ntfy** app on your phone (Play Store on Android — the free app works on iOS too).
2. In OpenCode Hub open **Settings → PHONE PINGS** (bell button or gear → tab).

   ![Phone pings settings](images/settings-phone-pings.png)

3. **Topic** — the Hub generates a long random topic like `ochub-…` on first launch. In the ntfy app, tap **+** and subscribe to exactly that topic name. You can tap **New** to generate another one or **Copy** to copy it.
   > Anyone who knows the topic can read its messages on the public `ntfy.sh` server, so keep the random topic private. For a private setup, point **NTFY SERVER** at your own ntfy instance and add an access **TOKEN** if it requires one.
4. Tick **"Ping me when the orchestrator is done"**, set **MIN RUN LENGTH (MIN)** to your threshold, and click **Save**.
5. Click **Test ping** — your phone should buzz within a second or two. The result appears under the button ("Last test 18:20 · sent — OpenCode Hub test ping", or the error message if something went wrong).

**Go usage alerts**

When phone pings are enabled, the Hub can also ping you:

- **Ping when a Go window hits 90% (or its limit)** — once per window.
- **Ping when a Go window resets** — when a new 5-hour / weekly / monthly period begins.

Both are on by default and only use the same ntfy topic.

**Keep pings coming while you're away**

Pings are sent by the Hub on your PC, so the PC must be **on and awake**, and the Hub must be running:

- In **Settings → STARTUP**, enable **"Start OpenCode Hub when I sign in"** — it launches hidden in the tray.
- Leave the app running in the tray. Closing the window only hides it; quit from the tray menu.
- OpenCode Hub does **not** prevent the PC from sleeping yet — disable sleep in Windows power settings (or set a long timeout) if runs take longer than your sleep timer.

### Go usage meters

The header shows your OpenCode Go plan usage as three meters: **5H** (rolling 5-hour), **WK** (weekly) and **MO** (monthly) — percentages used, with bars that turn amber at 70% and red at 90%/limit reached.

- **Requirement:** an active `opencode-go` credential inside OpenCode (an OpenCode Go subscription connected in OpenCode). The Hub reads it in its main process and calls OpenCode's usage API; the key is never shown in the UI.
- **Without a Go credential** the widget shows `GO unavailable` and `unavailable` — your other provider still works fine.
- Click the meters to refresh; they also auto-refresh every minute. If a refresh fails, the last values stay visible dimmed.
- **Hover a meter** for a tooltip with:
  - the percentage used and the reset countdown (`Resets in 3h 32m (09:58 PM)`),
  - a **pace** line computed from the last 30 minutes / 12 hours / 3 days of snapshots: e.g. `Pace +0.16%/min → stays under limit before reset`, `Pace +0.21%/h → limit in ~12d 12h`, or `Pace: flat (no recent burn)`.
- Snapshots are stored locally in `%APPDATA%\opencode-hub\usage-history.json`.
- The 90% / reset alerts are configured under **Settings → PHONE PINGS → GO USAGE ALERTS** (see above).

### Android emulator panel

When the active project looks like an Android project, an **EMULATOR** panel appears between the terminal and the Agents panel.

**Requirements**

- Android SDK with **platform-tools** (`adb.exe`) and the **emulator** (`emulator.exe`). The Hub looks in `%ANDROID_HOME%`, `%ANDROID_SDK_ROOT%`, `%LOCALAPPDATA%\Android\Sdk` and `C:\Android\Sdk` (first one with `platform-tools\adb.exe` wins).
- At least one AVD (Android Virtual Device), created in Android Studio's Device Manager or with `avdmanager`.
- A project detected as Android: the folder contains any of `build.gradle`, `build.gradle.kts`, `settings.gradle`, `settings.gradle.kts`, `gradlew`, `gradlew.bat`, `local.properties`, an `android/` folder, an `app/` folder, or `app/build.gradle(.kts)`.

**Using it**

1. Click an Android project card in the sidebar. The **EMULATOR** panel opens.
2. Pick an AVD in **Select AVD…** and click **Launch Emulator** (or start an emulator/device yourself — anything visible to `adb devices` works). Use the panel's **Refresh** button after a device connects or disconnects; the list is not polled automatically.
3. When a device is connected the chip switches to **streaming** and the live screen appears inside the phone frame (H.264 stream over `adb exec-out screenrecord`, decoded with WebCodecs).

   ![Emulator panel streaming the device screen](images/emulator-panel.png)

   - **Tap** = click on the screen. **Swipe** = drag. Keys: **Enter** (keyevent 66), **Backspace** (67), **Esc** (Back), printable keys are sent as text input.
   - The frame keeps the device's exact aspect ratio (from `adb shell wm size`) and shrinks to fit short windows.
   - Only one device is shown at a time (the first reported by `adb devices`).
   - The Power and Rotate icons in the emulator footer are placeholders today.
   - Switching to a non-Android project removes the panel and stops screenrecord on the device.

**Don't have the SDK?** Install Android Studio (it bundles the SDK) or the command-line tools, then in Android Studio open *Device Manager → Create Device* to make an AVD.

### Sidebar quick actions

Each project card has up to four icon buttons next to the git pill:

| Icon | Action | Requirement |
|---|---|---|
| Folder | Open in Explorer | Built into Windows |
| `</>` | Open in VS Code | VS Code installed in `%LOCALAPPDATA%\Programs\Microsoft VS Code` (or the `vscode://` URL handler registered). Hidden? The button falls back to the URL handler. |
| `>_` | Open in Windows Terminal | `wt.exe` on PATH; falls back to a new PowerShell window in the folder. |
| Link | Open the origin remote in your browser | A git `origin` remote (GitHub, GitLab, etc.). Hidden when there is no remote. |

### Tray, startup and themes

**Tray**

- The Hub lives in the system tray with the **Delegation Hub** mark: an amber orchestrator ring surrounded by the five subagent colours.
- **Left-click** shows/hides the window. **Double-click** shows it. **Right-click** opens a menu: show/hide, active run count, *Start with Windows*, *Keep running in tray when window closes*, *Phone pings* on/off, **Quit OpenCode Hub**.
- The tooltip shows live status: `OpenCode Hub — orchestrator · 07:42 · my-app` (+ `N more`) or `OpenCode Hub — idle`.
- **Closing the window hides the Hub to the tray** (default). To really exit, use the tray menu → **Quit OpenCode Hub**, or turn off **"Keep running in the tray when I close the window"** in Settings → STARTUP so the window's ✕ quits.
- Only one instance runs at a time — launching the app again brings the existing window to the front.

**Start with Windows**

- Settings → STARTUP → **"Start OpenCode Hub when I sign in"**. The Hub starts hidden in the tray, so pings and the event bridge are ready without a window. Turn it off again to remove the login item.

**Themes**

Open **Settings → APPEARANCE** (gear button) and pick a theme — it applies instantly and is remembered:

![Theme presets in Settings](images/settings-appearance.png)

| Theme | Look |
|---|---|
| **Nebula** (default) | SpaceX dark with amber primary accent and blue secondary. |
| **Voyager** | Indigo surfaces, violet primary, sky-blue secondary. |
| **Emerald** | Deep green surfaces, teal primary. |
| **Nova** | Plum surfaces, pink primary with cyan secondary. |

---

## 6. Troubleshooting

| Problem | Fix |
|---|---|
| **Windows SmartScreen blocks the exe** ("Windows protected your PC") | The release binaries are unsigned. Click **More info → Run anyway**. |
| **I closed the window and can't find the app** | It's in the system tray (next to the clock). Left-click the tray icon, or right-click → *Show OpenCode Hub*. |
| **Agents panel says "not connected" / "error"** | OpenCode isn't installed, isn't on `PATH`, or its service isn't running. Run `opencode --version` in a new terminal; run `opencode` once; then click **Reconnect**. The bridge auto-connects on launch too. |
| **Usage widget shows "GO unavailable"** | No active `opencode-go` credential in OpenCode. Connect an OpenCode Go plan in OpenCode (`/connect`), then click the meters to retry. Other providers work regardless. |
| **No ping on my phone** | Check, in order: (1) **Test ping** in Settings → PHONE PINGS shows *sent*? If it shows an error, that's the ntfy problem. (2) Does the topic in ntfy match exactly? (3) Are notifications allowed for ntfy on the phone? (4) Is the app running (tray) and the PC awake? (5) Did the run last at least the minimum length, and was it a root orchestrator run that actually finished (not waiting on a question/permission)? |
| **"Phone pings are off" in the run-timer popover** | Enable **"Ping me when the orchestrator is done"** in Settings → PHONE PINGS and click **Save**. |
| **`npm install` fails compiling `node-pty`** | Install Visual Studio Build Tools with the **Desktop development with C++** workload and Python 3, then run `npm run rebuild`. |
| **`npm run dist` hangs on the portable target / "output file is locked"** | Close any running Hub instance — including `OpenCode Hub-0.1.0-portable.exe` and `OpenCode Hub.exe` from the tray — then run it again. |
| **Emulator panel doesn't appear** | The selected folder must look like an Android project (see [requirements](#android-emulator-panel)) and the Android SDK must be found (`ANDROID_HOME`, `ANDROID_SDK_ROOT`, `%LOCALAPPDATA%\Android\Sdk` or `C:\Android\Sdk` with `platform-tools\adb.exe`). |
| **Emulator panel says "no device"** | Start an emulator or connect a device, then click **Refresh** in the panel. Check `adb devices` shows it. |
| **A cache folder appears in LOCAL FOLDERS** | Folders starting with `.` or `__` (like `__pycache__`), plus `node_modules`, `venv`, `System Volume Information` and `$RECYCLE.BIN` are hidden automatically. Other folders appear — click **Refresh** after changing the root. |
| **Quick action for VS Code / Windows Terminal does nothing** | Install VS Code (default location) / make sure `wt.exe` is available; the Terminal button falls back to PowerShell. |
| **I deleted the portable exe but "Start with Windows" was on** | Turn the toggle off first in Settings → STARTUP (so the login item is removed), or delete the stale `OpenCode Hub` entry in Task Manager → Startup apps. |
| **I want to see `opencode` start in the terminal again** | Tick **auto-run opencode** in the terminal header, then open the project (or type `opencode` in the terminal). |

---

## 7. Where your data lives / uninstall

OpenCode Hub stores its settings in `%APPDATA%\opencode-hub\`:

| File | Contents |
|---|---|
| `config.json` | Projects root, theme, startup/tray settings, phone-ping settings (ntfy server, topic, token, threshold, usage alert toggles). **Contains your ntfy topic/token — don't share this file.** |
| `usage-history.json` | Local Go usage snapshots used for the pace calculation and 90%/reset alerts. |

OpenCode itself keeps its own configuration and sessions in your OpenCode config directory (see the OpenCode docs).

**Uninstall**

1. Open the tray menu → **Quit OpenCode Hub**.
2. If you enabled *Start with Windows*, turn it off in Settings → STARTUP first.
3. Delete the app: the portable exe, or *Settings → Apps* for the installer version.
4. Optionally delete `%APPDATA%\opencode-hub` to remove settings and history.

---

## Links

- [OpenCode documentation](https://opencode.ai/docs/)
- [OpenCode Go console](https://opencode.ai/console/go)
- [ntfy](https://ntfy.sh) — push notifications for your phone
- [Android Studio / Android SDK](https://developer.android.com/studio)
- [OpenCode Hub on GitHub](https://github.com/Manbrohman/opencode-hub) · [Report an issue](https://github.com/Manbrohman/opencode-hub/issues)
