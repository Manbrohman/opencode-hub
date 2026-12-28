# OpenCode Hub — Visual Mockup

Open `index.html` directly in any modern browser. No build step, bundler, or external JavaScript required. Space Grotesk and JetBrains Mono load from Google Fonts when online and fall back to Segoe UI / Cascadia Mono offline.

## Layout

- **Top bar (46px):** amber LCARS header cap, app title, agent panel visibility toggle, and desktop window chrome.
- **Left — Projects (280px):** root path `C:\Projects`, root actions, scrollable folder list with branch / clean-dirty chips and amber `AGENTS` badges.
- **Center — Terminal (flex):** session tabs, PowerShell selector, `auto-run opencode` checkbox, mocked OpenCode TUI with tool diff output, prompt input with blinking block cursor, and status line.
- **Third pane — Emulator (410px, immediately right of Terminal):** separate hairline-bordered surface with its own teal LCARS accent, `Pixel 7 · API 34` label, pulsing teal `streaming` chip, enlarged 9:19 portrait phone preview (up to 680px tall to fill the wider pane), and bottom device toolbar. Closable via its own `✕`.
- **Far right — Agents (360px):** header with a segmented **Cards / Graph** view switch (Cards is the default), connection controls, either the 2-column card grid or the delegation node graph, and the shared live activity feed below. Closable from the panel `✕` or toggled via **Hide Agents / Show Agents**.
- **Interactions included:** Cards ⇄ Graph toggle swaps the panel body while preserving the activity feed; Simulate Events updates card states and appends feed lines; Reconnect briefly shows an amber reconnecting state; project tabs switch / close; project rows toggle emulator visibility; the emulator rotate button gives visual feedback.

## Feature 1 — Agent graph view

Clicking **Graph** in the Agents header hides the card grid and shows `#graphCanvas` (an inline SVG edge layer plus positioned HTML nodes, no external graph library). Clicking **Cards** restores the grid. The `ACTIVE SWARM · 6` sublabel changes to `DELEGATION TOPOLOGY` in Graph mode.

- **Canvas:** `#070b10` flow surface with a 16px radial-gradient dot grid (`#263244` dots) and a 1px `--line-border` frame.
- **Topology:** `orchestrator` sits center-left with a stronger amber border (`rgba(245,166,35,.5)`); `explorer`, `oracle`, `designer`, `fixer`, and `observer` fan out vertically on the right. Each node shows a status dot, agent name, and model label.
- **Edges:** curved cubic Bézier paths in each target agent's accent color (blue, violet, pink, teal, green) ending in arrowheads pointing into the subagent nodes. A small amber pill reading `delegates` sits above the central edges.
- **Live status:** orchestrator (`thinking`, amber) and explorer (`reading`, blue) dots pulse; the remaining nodes are dim/idle and static.

## Feature 2 — Auto-detected Android emulator panel

The Emulator sits in the third workspace column (Projects → Terminal → Emulator → Agents), immediately beside the terminal. It is an independent pane rather than a tab inside Agents, so it reads like a detachable satellite panel (teal top rail + header pill, subtle left drop shadow, `--bg-panel` fill, hairline left border).

- **Auto-detection rule (mocked):** `project1` is the Android project (Pulse / `pulse-tracker` fitness app, `C:\Projects\project1`). It is the only sidebar row with `data-android="true"` and carries the green/teal dot + `emulator` badge next to its git tags.
- **Project row hook:** clicking any non-Android project row moves the active highlight and collapses the emulator track (`.workspace.emu-hidden`, grid column `0px`). Clicking `project1` again brings it back. The panel `✕` also hides it until an Android project is selected. The other projects (`api-gateway`, `mission-ui`, etc.) have no Android marker, so they do not trigger the panel in a full implementation either.
- **Phone frame:** 9:19 portrait ratio (`aspect-ratio: 9 / 19`, height capped to the stage so it fits short viewports), dark bezel, speaker/camera dot, Android status bar (`21:42`, 5G, battery), and gesture bar.
- **Pulse app UI (non-Material, mission-control styling):** `Pulse_` wordmark + `LIVE SYNC` micro-pill; oversized `8,432 steps` count with teal→blue goal progress bar; heart-rate card (`72 bpm`, pink left rail + inline SVG ECG sparkline); `KCAL` / `DISTANCE` mini-stats; and a teal-outlined `▶ Start Workout` button anchored at the bottom.
- **Toolbar:** `⏻ Power`, `↻` rotate, and a teal-dot `adb connected` indicator.

## Four-pane grid behavior

Default CSS grid tracks: `280px minmax(360px, 1fr) 410px 360px` (Projects · Terminal · Emulator · Agents). The terminal flexes and is the first area to compress. Independent state classes (`agents-hidden`, `emu-hidden`) collapse either right-hand track to `0px` without leaving gaps (`agents-hidden` zeroes the fourth track; `emu-hidden` zeroes the third). Responsive breakpoints use `250px / minmax(320px,1fr) / 370px / 330px` below 1380px and `230px / minmax(300px,1fr) / 350px / 310px` below 1180px.

## Palette tokens

All tokens live in `:root` on `index.html` so they can map directly to Tailwind `theme.colors`.

| CSS custom property | Hex | Purpose |
|---|---|---|
| `--bg-void` | `#05070a` | Deepest app background |
| `--bg-panel` | `#0a0e14` | Sidebar, tab bar, and Agents panel surface |
| `--bg-elevated` | `#0f151e` | Buttons and agent cards |
| `--bg-terminal` | `#06080c` | Embedded terminal canvas |
| `--bg-hover` | `#131b27` | Row and button hover fill |
| `--bg-active` | `#17202d` | Selected project row |
| `--line-subtle` | `#141c27` | Section dividers |
| `--line-border` | `#1e2938` | Standard 1px hairline borders |
| `--line-strong` | `#2e3d52` | Focused input / hover outlines |
| `--text-primary` | `#eef2f7` | Headings and primary labels |
| `--text-secondary` | `#9aa7b8` | Secondary UI and terminal status |
| `--text-muted` | `#5d6b7e` | Paths, timestamps, idle status dots |
| `--text-faint` | `#3b4656` | Log timestamps and separators |
| `--lcars-amber` | `#f5a623` | Primary LCARS accent, active project rail, cursor, `thinking` |
| `--lcars-amber-dim` | `#3a2a10` | Dark amber fill companion |
| `--lcars-blue` | `#3b82f6` | `reading` status, user message rail, folder icons |
| `--lcars-violet` | `#8b5cf6` | Agents header pill and Oracle accent |
| `--lcars-teal` | `#14b8a6` | `clean` git tags and healthy shell indicator |
| `--lcars-pink` | `#ec4899` | Designer agent card accent |
| `--lcars-green` | `#22c55e` | Connected chip and connection light |
| `--lcars-red` | `#ef4444` | Reserved for error / dirty failure states |

## Typography

- `--font-ui`: `'Space Grotesk', 'Segoe UI', sans-serif` — geometric UI labels, project names, agent names, assistant prose.
- `--font-mono`: `'JetBrains Mono', 'Cascadia Mono', Consolas, monospace` — paths, branch chips, statuses, terminal, models, timestamps.
- Panel headers use compact 10–13px sizes with restrained tracking (`.06em–.12em`) rather than oversized display type.

## Motion specifications

| Element | Timing / easing | Behavior |
|---|---|---|
| Active agent status dot | `1.4s` · `cubic-bezier(0.4, 0, 0.2, 1)` · infinite | Opacity pulses `1 → 0.28 → 1`, paired with a soft `10px` glow of the agent's status color. |
| Idle / waiting / done dot | Static | Opacity `0.42`, no animation, muted dot color (`#5d6b7e`). |
| Connected chip light | `1.4s` · `cubic-bezier(0.4, 0, 0.2, 1)` · infinite | Shares the exact gentle pulse with active agent dots so only a few lights breathe at once. |
| Terminal block cursor | `1.06s` · `steps(2, start)` · infinite | Hard-step on/off blink (50% duty cycle), amber `#f5a623`. |
| Thinking spinner | `1s` linear infinite | Continuous 360° rotation inside the assistant status line. |
| Agents panel toggle | `0.2s ease` | Grid third track collapses to `0px` and the right pane hides cleanly. |
| Reduced motion | `prefers-reduced-motion: reduce` | Disables all CSS animations and transitions. |

### New feature tokens and motion notes

Both features deliberately reuse the existing palette tokens rather than adding off-palette hues:

- **Graph canvas:** `#070b10` background with `#263244` dot-grid points; edges use `--lcars-blue` (`#3b82f6`), `--lcars-violet` (`#8b5cf6`), `--lcars-pink` (`#ec4899`), `--lcars-teal` (`#14b8a6`), and `--lcars-green` (`#22c55e` — observer's graph accent, matching its requested green node identity). Node cards use `--bg-elevated` (`#0f151e`) at 96% opacity.
- **Graph motion:** active graph dots use the same `softPulse` animation (`1.4s cubic-bezier(0.4, 0, 0.2, 1)` infinite) as active card dots; edges and nodes themselves stay still so the diagram remains legible.
- **Emulator accents:** header cap/pill, `streaming` chip, `streaming` light, progress fill, and `adb connected` dot all use `--lcars-teal` (`#14b8a6`). The `streaming` light reuses `softPulse` (`1.4s`) for visual consistency with `connected`. The heart-rate sparkline and left rail use `--lcars-pink` (`#ec4899`) to distinguish cardiac telemetry from activity telemetry. Phone bezel is `#111722` with a `#344256` rim; screen gradient runs `#080d13 → #0b1219`.

### Port note for Tailwind

Keep state logic semantic: a card gets `is-active` only for working states (`thinking`, `reading`, `editing`, `running_cmd`). The pulse animation should live on the dot element itself (or a small scoped utility class) rather than Tailwind's default `animate-pulse`, which fades card containers too aggressively.

## Logo concepts (`logo.html`)

Open `logo.html` (same folder, standalone, no build step) to compare six logo directions for the app:

- **A — Delegation Hub:** amber orchestrator ring with the five subagent satellites in their graph colours (explorer blue, oracle violet, designer pink, fixer teal, observer green) connected by spokes.
- **B — LCARS H:** monogram from LCARS bars — amber H, right spine split into blue / teal segments.
- **C — Prompt Tile:** solid amber LCARS tile (double-rounded top-right corner, echoing the header cap) with a dark `>_`.
- **D — Orbit Relay:** amber orbit arc + blue/teal inner arcs around an amber core (telemetry / run timer).
- **E — Agent Ring:** the six agent accents as a segmented ring around an amber core.
- **F — Converge:** blue / violet / teal streams merging into the amber hub node.

Each card shows the mark large, a mock 46 px header lockup at actual size, app-icon tiles (56 / 36 / 26 px), tray / favicon sizes (24 / 16 px on dark and light), plus "why it fits / watch" notes. Selecting a card highlights it, updates the wordmark-pairing previews and the bottom bar; `logo.html#c-c` deep-links to a pre-selected concept. The **Header theme** picker (Nebula / Voyager / Emerald / Nova) reskins only the mock header chrome — the marks keep fixed brand colours.

All marks are inline SVG `<symbol>` sprites at the top of the file (`#mark-a` … `#mark-f`, 64×64 viewBox) using the palette tokens above. Wordmark samples use Space Grotesk 600.

**Picked: A — Delegation Hub.** It now ships as the app logo: `docs/images/logo.svg` (mark master), `resources/icon.svg` → `resources/icon.png` + `resources/icon.ico` (16–256 px, bold small-size variant ≤ 32 px), the header `BrandMark.tsx` in `App.tsx`, the tray icon in `src/main/tray.ts` (16 px + 32 px @2x), and `docs/images/social-preview.png` / `github-avatar.png` for GitHub.
