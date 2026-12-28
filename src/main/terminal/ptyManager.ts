import * as os from 'node:os'
import * as pty from 'node-pty'
import { BrowserWindow } from 'electron'
import { IPC } from '@shared/types'
import type { TerminalCreateOptions, ShellKind } from '@shared/types'

interface PtyEntry {
  pty: pty.IPty
  win: BrowserWindow
}

const sessions = new Map<string, PtyEntry>()
let nextId = 1

function shellCommand(shell: ShellKind): { file: string; args: string[] } {
  if (shell === 'cmd') {
    return { file: process.env.COMSPEC || 'cmd.exe', args: [] }
  }
  // Prefer PowerShell 7 (pwsh) when available, fall back to Windows PowerShell.
  if (os.platform() === 'win32') {
    return { file: 'powershell.exe', args: ['-NoLogo'] }
  }
  return { file: 'powershell.exe', args: ['-NoLogo'] }
}

export function createSession(win: BrowserWindow, opts: TerminalCreateOptions): string {
  const id = `term-${nextId++}`
  const { file, args } = shellCommand(opts.shell)

  const term = pty.spawn(file, args, {
    name: 'xterm-256color',
    cols: opts.cols || 120,
    rows: opts.rows || 30,
    cwd: opts.cwd,
    env: {
      ...(process.env as Record<string, string>),
      OPENCODE_CLI_CONFIG_CONTENT: JSON.stringify({ session: { sidebar: 'hide' } })
    },
    useConpty: true
  })

  sessions.set(id, { pty: term, win })

  term.onData((data) => {
    if (!win.isDestroyed()) {
      win.webContents.send(IPC.terminalData, { id, data })
    }
  })

  term.onExit(({ exitCode, signal }) => {
    sessions.delete(id)
    if (!win.isDestroyed()) {
      win.webContents.send(IPC.terminalExit, { id, exitCode, signal })
    }
  })

  if (opts.autoRunOpenCode) {
    // Give the shell a moment to initialize, then start the full OpenCode TUI
    // (alternate-screen, so the prompt is anchored to the bottom of the pane).
    setTimeout(() => {
      term.write('opencode\r')
    }, 500)
  }

  return id
}

export function write(id: string, data: string): void {
  sessions.get(id)?.pty.write(data)
}

export function resize(id: string, cols: number, rows: number): void {
  sessions.get(id)?.pty.resize(cols, rows)
}

export function kill(id: string): void {
  sessions.get(id)?.pty.kill()
}

export function killAll(): void {
  for (const [, entry] of sessions) {
    try {
      entry.pty.kill()
    } catch {
      // ignore
    }
  }
  sessions.clear()
}
