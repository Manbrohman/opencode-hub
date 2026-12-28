import { app, shell, BrowserWindow } from 'electron'
import { join } from 'node:path'
import appIcon from '../../resources/icon.png?asset'
import { registerProjectHandlers } from './ipc/projects'
import { registerTerminalHandlers } from './ipc/terminal'
import { registerEventHandlers, stopBridge, startBridge } from './events/agentEvents'
import { registerEmulatorHandlers } from './ipc/emulator'
import { registerUsageHandlers } from './usage/goUsage'
import { registerNotifyHandlers } from './notifications/phoneNotify'
import { applyStartWithWindows, registerSettingsHandlers } from './ipc/settings'
import { getAppSettings } from './config'
import { destroyTray, setupTray } from './tray'
import { killAll } from './terminal/ptyManager'

let mainWindow: BrowserWindow | null = null
let quitting = false

// Started by the Windows login item: stay in the tray until the user opens us.
const startHidden = process.argv.includes('--hidden') && !process.env.OPENCODE_HUB_SMOKE

function showMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow()
    return
  }
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

function toggleMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    showMainWindow()
    return
  }
  if (mainWindow.isVisible() && mainWindow.isFocused()) mainWindow.hide()
  else showMainWindow()
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1000,
    minHeight: 600,
    show: false,
    icon: appIcon,
    autoHideMenuBar: true,
    backgroundColor: '#0b0f14',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  mainWindow = win

  win.on('ready-to-show', () => {
    if (!startHidden) win.show()
  })

  // Close-to-tray: keep phone pings, the event bridge and the tray status alive.
  win.on('close', (event) => {
    if (quitting) return
    if (getAppSettings().minimizeToTray) {
      event.preventDefault()
      win.hide()
    }
  })

  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null
  })

  win.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  if (process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  // Optional smoke-test hook (OPENCODE_HUB_SMOKE=1): report load success/failure
  // and forward renderer console errors so CI/headless runs can assert cleanly.
  if (process.env.OPENCODE_HUB_SMOKE) {
    win.webContents.on('did-finish-load', () => console.log('[smoke] renderer loaded'))
    win.webContents.on('did-fail-load', (_e, code, desc) => {
      console.error('[smoke] renderer failed to load:', code, desc)
    })
    win.webContents.on('console-message', (event) => {
      const e = event as unknown as { level?: string; message?: string }
      if (e.level === 'error' || e.level === 'warning') {
        console.error(`[smoke][renderer:${e.level}]`, e.message)
      }
    })
  }
}

if (!app.requestSingleInstanceLock()) {
  // A second launch (e.g. double-clicking the desktop shortcut) just brings the
  // running instance to the front.
  app.quit()
} else {
  app.on('second-instance', () => {
    if (app.isReady()) showMainWindow()
  })

  app.whenReady().then(() => {
    applyStartWithWindows(getAppSettings().startWithWindows)

    registerProjectHandlers()
    registerTerminalHandlers()
    registerEventHandlers()
    registerEmulatorHandlers()
    registerUsageHandlers()
    registerNotifyHandlers()
    registerSettingsHandlers()
    createWindow()

    if (!process.env.OPENCODE_HUB_SMOKE) {
      setupTray({
        getWindow: () => mainWindow,
        showWindow: showMainWindow,
        toggleWindow: toggleMainWindow,
        quit: () => {
          quitting = true
          app.quit()
        }
      })

      // Auto-connect the agent event bridge so live agent activity shows up in the
      // visualizer without a manual click.
      startBridge().then((res) => {
        console.log('[bridge] auto-start:', res.ok ? 'connected' : 'failed', res.message)
      })
    }

    if (process.env.OPENCODE_HUB_SMOKE) {
      setTimeout(() => {
        console.log('[smoke] quitting app')
        quitting = true
        app.quit()
      }, 6000)
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
      else showMainWindow()
    })
  })

  app.on('before-quit', () => {
    quitting = true
    destroyTray()
  })

  app.on('window-all-closed', () => {
    // Only reached when close-to-tray is off (or the window was destroyed).
    killAll()
    stopBridge()
    if (process.platform !== 'darwin') app.quit()
  })
}
