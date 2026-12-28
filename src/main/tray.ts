import { Menu, Tray, nativeImage } from 'electron'
import type { BrowserWindow } from 'electron'
import { getAppSettings, getPhoneNotifySettings, setPhoneNotifySettings } from './config'
import { getActiveRuns, syncActiveRuns } from './agentRuns'
import { broadcastNotifyState } from './notifications/phoneNotify'
import { updateAppSettings } from './ipc/settings'

// 32×32 LCARS-style motif (amber elbow + blue/violet/teal bars), generated once
// and embedded so the tray icon needs no packaging changes.
const TRAY_ICON_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAW0lEQVR42mNgGAWDBXxdpgzC/+mEsTrgPz3xqANGHTC0HECvcmDUAUPDAdZN3/5TA486YNQBQ9cBo+XAgDugO+bbf1IwTJ/IjmX/kfGoA0YdMCgdwDCgDhixAADLsu0DBpNLzQAAAABJRU5ErkJggg=='

interface TrayOptions {
  getWindow: () => BrowserWindow | null
  showWindow: () => void
  toggleWindow: () => void
  quit: () => void
}

let tray: Tray | null = null
let tickTimer: NodeJS.Timeout | null = null
let tick = 0
let lastTooltip = ''

function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const pad = (n: number): string => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`
}

function buildTooltip(): string {
  const runs = getActiveRuns()
  if (runs.length === 0) return 'OpenCode Hub — idle'
  const now = Date.now()
  const first = runs[0]
  const base = `OpenCode Hub — ${first.agent} · ${formatElapsed(now - first.startedAt)} · ${first.project}`
  return runs.length > 1 ? `${base} (+${runs.length - 1} more)` : base
}

function buildMenu(opts: TrayOptions): Menu {
  const win = opts.getWindow()
  const visible = !!win && !win.isDestroyed() && win.isVisible()
  const settings = getAppSettings()
  const notify = getPhoneNotifySettings()
  const runs = getActiveRuns()

  return Menu.buildFromTemplate([
    {
      label: visible ? 'Hide to Tray' : 'Show OpenCode Hub',
      click: () => opts.toggleWindow()
    },
    { type: 'separator' },
    {
      label: runs.length > 0 ? `${runs.length} orchestrator run${runs.length > 1 ? 's' : ''} active` : 'No orchestrator run active',
      enabled: false
    },
    { type: 'separator' },
    {
      label: 'Start with Windows',
      type: 'checkbox',
      checked: settings.startWithWindows,
      click: () => updateAppSettings({ startWithWindows: !settings.startWithWindows })
    },
    {
      label: 'Keep running in tray when window closes',
      type: 'checkbox',
      checked: settings.minimizeToTray,
      click: () => updateAppSettings({ minimizeToTray: !settings.minimizeToTray })
    },
    {
      label: 'Phone pings',
      type: 'checkbox',
      checked: notify.enabled,
      click: () => {
        setPhoneNotifySettings({ ...notify, enabled: !notify.enabled })
        broadcastNotifyState()
      }
    },
    { type: 'separator' },
    {
      label: 'Quit OpenCode Hub',
      click: () => opts.quit()
    }
  ])
}

export function setupTray(opts: TrayOptions): void {
  if (tray) return
  try {
    const icon = nativeImage.createFromBuffer(Buffer.from(TRAY_ICON_BASE64, 'base64'))
    tray = new Tray(icon)
    tray.setToolTip('OpenCode Hub — idle')
    tray.on('click', () => opts.toggleWindow())
    tray.on('right-click', () => {
      if (tray) tray.popUpContextMenu(buildMenu(opts))
    })
    tray.on('double-click', () => opts.showWindow())

    tickTimer = setInterval(() => {
      tick += 1
      const tip = buildTooltip()
      if (tip !== lastTooltip && tray) {
        lastTooltip = tip
        tray.setToolTip(tip)
      }
      // Periodically re-validate active runs against the service in case an
      // end-of-turn event was missed.
      if (tick % 15 === 0) void syncActiveRuns()
    }, 1000)
  } catch (err) {
    console.error('[tray] setup failed:', err instanceof Error ? err.message : err)
    tray = null
  }
}

export function destroyTray(): void {
  if (tickTimer) {
    clearInterval(tickTimer)
    tickTimer = null
  }
  if (tray) {
    tray.destroy()
    tray = null
  }
}
