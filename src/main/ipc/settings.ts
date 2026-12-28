import { app, BrowserWindow, ipcMain } from 'electron'
import { IPC } from '@shared/types'
import type { AppSettings } from '@shared/types'
import { getAppSettings, setAppSettings } from '../config'

function broadcastSettings(settings: AppSettings): void {
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed()) w.webContents.send(IPC.settingsChanged, settings)
  }
}

// electron-builder's portable target runs the app from a temp extraction dir;
// the real portable exe path is exposed in PORTABLE_EXECUTABLE_FILE. The NSIS
// build and dev runs use process.execPath.
function loginItemPath(): string {
  return process.env.PORTABLE_EXECUTABLE_FILE || process.execPath
}

function loginItemArgs(): string[] {
  if (app.isPackaged) return ['--hidden']
  return [app.getAppPath(), '--hidden']
}

export function applyStartWithWindows(enabled: boolean): void {
  try {
    app.setLoginItemSettings({
      openAtLogin: enabled,
      path: loginItemPath(),
      args: loginItemArgs()
    })
  } catch (err) {
    console.error('[settings] could not update login item:', err instanceof Error ? err.message : err)
  }
}

/** Persist + broadcast + apply side effects; used by the Settings UI and the tray menu. */
export function updateAppSettings(patch: Partial<AppSettings>): AppSettings {
  const prev = getAppSettings()
  const next = setAppSettings(patch)
  if (next.startWithWindows !== prev.startWithWindows) applyStartWithWindows(next.startWithWindows)
  broadcastSettings(next)
  return next
}

export function registerSettingsHandlers(): void {
  ipcMain.handle(IPC.settingsGet, () => getAppSettings())
  ipcMain.handle(IPC.settingsSet, (_e, patch: Partial<AppSettings>) => updateAppSettings(patch ?? {}))
}
