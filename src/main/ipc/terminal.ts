import { ipcMain, BrowserWindow } from 'electron'
import { IPC } from '@shared/types'
import type { TerminalCreateOptions } from '@shared/types'
import { createSession, write, resize, kill } from '../terminal/ptyManager'

export function registerTerminalHandlers(): void {
  ipcMain.handle(IPC.terminalCreate, (event, opts: TerminalCreateOptions) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win) throw new Error('No window for terminal session')
    return createSession(win, opts)
  })

  ipcMain.on(IPC.terminalWrite, (_e, { id, data }: { id: string; data: string }) => {
    write(id, data)
  })

  ipcMain.on(IPC.terminalResize, (_e, { id, cols, rows }: { id: string; cols: number; rows: number }) => {
    resize(id, cols, rows)
  })

  ipcMain.on(IPC.terminalKill, (_e, { id }: { id: string }) => {
    kill(id)
  })
}
