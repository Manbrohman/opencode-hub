import { BrowserWindow } from 'electron'
import { basename } from 'node:path'
import { IPC } from '@shared/types'
import type { ActiveAgentRun } from '@shared/types'

// ---------------------------------------------------------------------------
// Live tracking of root orchestrator runs (the header run timer and the tray
// tooltip read this). Mirror of the phone-ping rule: only root sessions
// (no parentID) running the `orchestrator` agent count.
// ---------------------------------------------------------------------------

const ORCHESTRATOR_AGENT = 'orchestrator'

const activeRuns = new Map<string, ActiveAgentRun>()
const pendingLookup = new Set<string>()
const endedWhilePending = new Set<string>()

let trackerClient: any = null

export function setRunTrackerClient(client: any): void {
  trackerClient = client
  if (!client) {
    if (activeRuns.size > 0) {
      activeRuns.clear()
      broadcastRuns()
    }
  }
}

export function getActiveRuns(): ActiveAgentRun[] {
  return [...activeRuns.values()].sort((a, b) => a.startedAt - b.startedAt)
}

function broadcastRuns(): void {
  const runs = getActiveRuns()
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed()) w.webContents.send(IPC.runsState, runs)
  }
}

function toRun(info: any): ActiveAgentRun | null {
  if (!info || info.parentID) return null
  if ((info.agent ?? '') !== ORCHESTRATOR_AGENT) return null
  const dir = typeof info.location?.directory === 'string' ? info.location.directory : ''
  return {
    sessionId: String(info.id),
    agent: ORCHESTRATOR_AGENT,
    title: typeof info.title === 'string' ? info.title : '',
    project: dir ? basename(dir) : 'unknown project',
    directory: dir,
    startedAt: typeof info.time?.busy === 'number' ? info.time.busy : Date.now()
  }
}

function isRunning(info: any): boolean {
  const busy = info?.time?.busy
  const idle = info?.time?.idle
  if (typeof busy !== 'number') return false
  if (typeof idle !== 'number') return true
  return busy > idle
}

/** A session started executing a prompt — add it if it is a root orchestrator. */
export function onExecutionStarted(sessionID: string, getClient: () => any): void {
  if (!sessionID || activeRuns.has(sessionID) || pendingLookup.has(sessionID)) return
  const client = getClient()
  if (!client) return
  pendingLookup.add(sessionID)
  endedWhilePending.delete(sessionID)
  void (async () => {
    try {
      const info = await client.session.get({ sessionID })
      if (endedWhilePending.has(sessionID)) return
      const run = toRun(info)
      if (!run) return
      activeRuns.set(sessionID, run)
      broadcastRuns()
    } catch {
      // session may be gone already
    } finally {
      pendingLookup.delete(sessionID)
      endedWhilePending.delete(sessionID)
    }
  })()
}

/** A session finished its turn (execution end / idle) — drop it from active runs. */
export function onExecutionEnded(sessionID: string): void {
  if (!sessionID) return
  if (pendingLookup.has(sessionID)) {
    endedWhilePending.add(sessionID)
    return
  }
  if (activeRuns.delete(sessionID)) broadcastRuns()
}

/**
 * Seed from the service session list (covers runs that started before the app
 * launched) and re-validate tracked runs (covers a missed end event).
 */
export async function syncActiveRuns(client?: any): Promise<void> {
  const c = client ?? trackerClient
  if (!c) return
  try {
    if (activeRuns.size === 0) {
      const res = await c.session.list({ limit: 30, order: 'desc' })
      const seen = new Set<string>()
      let added = false
      for (const s of res?.data ?? []) {
        if (!s?.id || seen.has(s.id)) continue
        seen.add(s.id)
        if (pendingLookup.has(s.id)) continue
        const run = toRun(s)
        if (run && isRunning(s)) {
          activeRuns.set(run.sessionId, run)
          added = true
        }
      }
      if (added) broadcastRuns()
      return
    }
    // Re-validate runs we already know about.
    let changed = false
    for (const [sessionID] of [...activeRuns]) {
      try {
        const info = await c.session.get({ sessionID })
        if (!info || !isRunning(info)) {
          activeRuns.delete(sessionID)
          changed = true
        }
      } catch {
        activeRuns.delete(sessionID)
        changed = true
      }
    }
    if (changed) broadcastRuns()
  } catch {
    // service unavailable — keep whatever we have
  }
}
