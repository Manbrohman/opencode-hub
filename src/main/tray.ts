import { Menu, Tray, nativeImage } from 'electron'
import type { BrowserWindow } from 'electron'
import { getAppSettings, getPhoneNotifySettings, setPhoneNotifySettings } from './config'
import { getActiveRuns, syncActiveRuns } from './agentRuns'
import { broadcastNotifyState } from './notifications/phoneNotify'
import { updateAppSettings } from './ipc/settings'

// Delegation Hub mark, generated from docs/images/logo.svg and embedded so the
// tray icon needs no packaging changes: 16×16 @1x (bolder small-size variant)
// and 32×32 @2x (standard mark).
const TRAY_ICON_16_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAB8ElEQVR4nKRSTUhUURT+zn3vOTwnK6kwCiOnKDJaGdmioNq10qBIikBdJSGYkauIQGhRFEUFQdMiqTYSFjhJULlQQQZ/FgoqOk9xJSouxHGc4b17vHfEYZR5gnoeh/fdc+859/vOuQK7NNNv40JzosRi2aqxJ8XN3mf2VK5zwq+AwXwboDLtJLgK22VAwFQu7MvgSLSm+OT49cD6uqco/8epmea/2jVej7++xfarquXirOLA8Z571cQIQ2IRee6Z4Vi0goGXRNir95mxSJCNn9qd9pSIjxJEARPVNn21W9IMVHIDERnqKzzcFRhwGR908vS8B2fWg8ZJabybwK9BIrFfXWvoglkSuJ6ZHVpGd+XCXKcpYA5Nuyh7soTyp0voc1wEDLZDR7/8S3G8SzFy4FFdRkK2xb+fqFS/Nl3g2vN4OtbRFMT5ULrfN4J3Yj+x1RQMkRryPEueO2aKtodBuB6vJTNLsjDgO4XMNApfpFpjoX4pgUunTVwptaBxZKSkLxF+xJvPb5BwoONbNRifjaQrHkz+rn1cFA3q+P9oeeLs6OXwHjKkanjNwT/3W3IyUJNoIEFC2hbellbsy787+V77xbGrhwrIVLepNwk0+kpQA6tXWh0FIwuB5McMs5W8N6rzEQY7glDnK2EnJrBLWwUAAP//4/3JYAAAAAZJREFUAwBwnbWylEtoDAAAAABJRU5ErkJggg=='
const TRAY_ICON_32_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAADtUlEQVR4nNxXa2gUVxQ+506Sxoh5bLak7Q8fGyM0idXqUjWJuNDallYqSBNqklICLY0UVJKWlP5pfpX2h0V/qaCImESJiFHJQxCUiCGBrEZRwXcgxgdo1Dw2u9mZezx3ycRZ3WzGUYj6wcK55557zjfncWdWwDRDwDQjARxiRS25hAiuU3JQJjf5a/EBOACCA3z2D2Um6IFLCJil1gR0PyRT8p2QcFSCRD1QbAZXUHKyGC0HB5j2HnBGQMJRzrs+sWY5LEULOICjHlAo/DswW+87dpCjE85e+0Nn7YxecADHBBSWflHeoAj4T9SXgUO8WffAnK4f5wkddyBRAQF088NtvrWy7nysg8EDngU7u297kI3PVHhykstuXotlt6V8bJEEfSv3iZfHtQOFqPxj34xbMQkIHfZwTVYBoqqNjytUz+p8q83Ifo+XnW03JHp/XtIX0RmAV0caPF2IclPK+t4uq71B4XpEzFMO2euXRLQHIr7HY1qN2WYxRCvycmpLPeYyUDd3OU8AB0AvvABcRlJ0BOqyC01N6bf1nkhwK4iiYkRfxYQXOeiEAxwgmXoary/9vOxURnLoqA5nN2mIE6TvPZYgJcBHrnEV7+lE+3zfFG8bCiWtvRJs8c3Xi+SshPctD8oxLIjKgK5hDde+nVkOM5sOw4XrUMJKduyfkx6s0gTONW0rdo7Awj8HYdFfQxHZBNvMm58xWsXZ7DYIi2YJt3pfdHDZhvnXznKNNabtMeTaV3KGtiv5/hMD8muGLMcJLv6bClnpZiZow8z1N3fY8evsbUgxeCOBE9i+B9CQPaasnnTNp4mKSWSt5Kw0LabtlH7tGlIjaAHd02mdgBeaMGII/pTEG8uwhKfTBuxnQDlE2MBzLE3dB5wJa/DxvV/tBn8pAgoFu4oGq9ty9eExHH1+byikjfx+/OOxFXsLBuAlYJtAbm5xUiLKQ/67aZf7+sPZCPQ938JVkR/LvXfC2d396TeSDDrk8/lsN/eUPeBqqVsuhCh0t573zrzU/52h63k9pw70xrJdvLo0RyPR87XIOrwZF5zjc2cyW3/pdEzA1dpQJRC2mOv37j5q7q/4bU28MydX/9e2UEv/6lkAqs5sq/x/MnsRnx1ttK5DH2asgsZGbTJ7Km7U8kVaYZQOcCPEwRv+TYjYFK2gZigpmXTE8KDaw+boI9QEcRC3Wx8OJlS7U8NH2OkSiXBhwMhohyngFqGfBoyk3RLxE16edae64p55pW/C14G39H/Bu0TgKQAAAP//O2iM6QAAAAZJREFUAwBrvVFZJtTzagAAAABJRU5ErkJggg=='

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
    const icon = nativeImage.createEmpty()
    icon.addRepresentation({
      scaleFactor: 1,
      width: 16,
      height: 16,
      buffer: Buffer.from(TRAY_ICON_16_BASE64, 'base64')
    })
    icon.addRepresentation({
      scaleFactor: 2,
      width: 32,
      height: 32,
      buffer: Buffer.from(TRAY_ICON_32_BASE64, 'base64')
    })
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
