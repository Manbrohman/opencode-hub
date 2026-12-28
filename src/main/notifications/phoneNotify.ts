import { BrowserWindow, ipcMain } from 'electron'
import { basename } from 'node:path'
import { IPC } from '@shared/types'
import type { NotifyActivity, NotifyState, PhoneNotifySettings } from '@shared/types'
import { getPhoneNotifySettings, setPhoneNotifySettings } from '../config'

// ---------------------------------------------------------------------------
// Phone pings via ntfy (https://ntfy.sh or a self-hosted server).
//
// Trigger rule: only the orchestrator confirms a prompt is done. The
// orchestrator runs in a root session (no parentID) with agent "orchestrator";
// subagent sessions go idle mid-run and must never ping. When that root
// session goes idle, the run is the period from `session.time.busy` (the user's
// prompt) to `session.time.idle`; if it lasted at least the configured
// threshold and the orchestrator is not parked on a question form or a
// permission request, we publish a ping.
// ---------------------------------------------------------------------------

const REQUEST_TIMEOUT_MS = 8000
const SETTLE_DELAY_MS = 500
const ORCHESTRATOR_AGENT = 'orchestrator'
const MAX_REMEMBERED_RUNS = 200

let lastActivity: NotifyActivity | null = null

function broadcastActivity(activity: NotifyActivity): void {
  lastActivity = activity
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed()) w.webContents.send(IPC.notifyActivity, activity)
  }
}

function isValidTopic(topic: string): boolean {
  return /^[A-Za-z0-9_-]{1,64}$/.test(topic)
}

// ntfy headers must be single-line ASCII; replace anything else so a session
// title or odd agent name can never break the request.
function headerSafe(text: string): string {
  return text
    .replace(/[^\x20-\x7e]/g, '?')
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .slice(0, 120)
}

export function formatRunDuration(ms: number): string {
  const totalMin = Math.floor(ms / 60000)
  if (totalMin < 1) return `${Math.max(1, Math.round(ms / 1000))}s`
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  if (h === 0) return `${m}m`
  return m === 0 ? `${h}h` : `${h}h ${m}m`
}

async function publishNtfy(
  settings: PhoneNotifySettings,
  input: { title: string; body: string; tags?: string; priority?: number }
): Promise<{ ok: boolean; message: string }> {
  if (!isValidTopic(settings.topic)) {
    return { ok: false, message: 'Topic is empty or contains invalid characters' }
  }
  if (!/^https?:\/\//i.test(settings.server)) {
    return { ok: false, message: 'Server URL must start with http:// or https://' }
  }

  const url = `${settings.server.replace(/\/+$/, '')}/${encodeURIComponent(settings.topic)}`
  const headers: Record<string, string> = {
    'Content-Type': 'text/plain; charset=utf-8',
    Title: headerSafe(input.title),
    Priority: String(input.priority ?? 3),
    Tags: input.tags ?? 'white_check_mark'
  }
  if (settings.token) headers.Authorization = `Bearer ${settings.token}`

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    const res = await fetch(url, { method: 'POST', headers, body: input.body, signal: controller.signal })
    if (!res.ok) {
      const detail = (await res.text().catch(() => '')).trim().slice(0, 160)
      return { ok: false, message: `ntfy returned HTTP ${res.status}${detail ? `: ${detail}` : ''}` }
    }
    return { ok: true, message: 'sent' }
  } catch (err) {
    if (controller.signal.aborted) return { ok: false, message: 'ntfy request timed out' }
    return { ok: false, message: err instanceof Error ? err.message : String(err) }
  } finally {
    clearTimeout(timer)
  }
}

// ---------------------------------------------------------------------------
// Orchestrator idle tracking
// ---------------------------------------------------------------------------

const inFlight = new Set<string>()
const notifiedRuns = new Set<string>()

function rememberRun(key: string): void {
  if (notifiedRuns.size >= MAX_REMEMBERED_RUNS) {
    const oldest = notifiedRuns.values().next().value
    if (oldest !== undefined) notifiedRuns.delete(oldest)
  }
  notifiedRuns.add(key)
}

/**
 * Called by the event bridge whenever a session goes idle. Cheap no-op unless
 * pings are enabled and a topic is set.
 */
export function onSessionIdle(sessionID: string, getClient: () => any): void {
  const settings = getPhoneNotifySettings()
  if (!settings.enabled || !isValidTopic(settings.topic)) return
  if (inFlight.has(sessionID)) return
  inFlight.add(sessionID)
  void evaluateIdle(sessionID, getClient()).finally(() => inFlight.delete(sessionID))
}

async function hasPendingUserPrompt(client: any, sessionID: string, dir: string): Promise<boolean> {
  // A pending question form or permission request means the orchestrator is
  // waiting on the user, not finished with the prompt.
  try {
    const forms = await client.form.list({ location: { directory: dir } })
    if ((forms?.data ?? []).some((f: any) => f?.sessionID === sessionID)) return true
  } catch {
    // form API unavailable — ignore
  }
  try {
    const perms = await client.permission.request.list({ location: { directory: dir } })
    if ((perms?.data ?? []).some((p: any) => p?.sessionID === sessionID)) return true
  } catch {
    // permission API unavailable — ignore
  }
  return false
}

async function evaluateIdle(sessionID: string, client: any): Promise<void> {
  if (!client) return
  // Let the service settle (idle message, pending forms) before inspecting.
  await new Promise((resolve) => setTimeout(resolve, SETTLE_DELAY_MS))
  try {
    const info = await client.session.get({ sessionID })
    if (!info) return
    if (info.parentID) return // subagent session
    if ((info.agent ?? '') !== ORCHESTRATOR_AGENT) return // only the orchestrator confirms the prompt

    const busy = typeof info.time?.busy === 'number' ? info.time.busy : null
    const idle = typeof info.time?.idle === 'number' ? info.time.idle : null
    const durationMs = busy != null && idle != null && idle > busy ? idle - busy : busy != null ? Date.now() - busy : 0

    const settings = getPhoneNotifySettings()
    if (!settings.enabled) return
    const thresholdMs = settings.thresholdMinutes * 60_000
    if (durationMs < thresholdMs) return

    const runKey = `${sessionID}:${busy ?? 'x'}:${idle ?? 'x'}`
    if (notifiedRuns.has(runKey)) return

    const dir: string | undefined = info.location?.directory
    if (dir && (await hasPendingUserPrompt(client, sessionID, dir))) return

    rememberRun(runKey)

    const project = dir ? basename(dir) : 'unknown project'
    const duration = formatRunDuration(durationMs)
    const outcome = typeof info.outcome === 'string' ? info.outcome : 'succeeded'
    const verb =
      outcome === 'failed'
        ? 'failed'
        : outcome === 'interrupted'
          ? 'interrupted'
          : outcome === 'succeeded' || !outcome
            ? 'finished'
            : outcome
    const title = `${ORCHESTRATOR_AGENT} ${verb} in ${duration}`
    const sessionTitle = typeof info.title === 'string' ? info.title.trim() : ''
    const body = sessionTitle ? `${project} — ${sessionTitle}` : project

    const res = await publishNtfy(settings, {
      title,
      body,
      tags: outcome === 'succeeded' || !outcome ? 'white_check_mark' : 'warning'
    })
    broadcastActivity({
      at: Date.now(),
      ok: res.ok,
      kind: 'auto',
      message: res.ok ? '' : res.message,
      summary: `${title} · ${project}`
    })
  } catch (err) {
    // Session may have been removed or the service restarted mid-check.
    console.error('[phoneNotify] idle evaluation failed:', err instanceof Error ? err.message : err)
  }
}

// ---------------------------------------------------------------------------
// IPC
// ---------------------------------------------------------------------------

function getState(): NotifyState {
  return { settings: getPhoneNotifySettings(), lastActivity }
}

export async function sendTestPing(): Promise<NotifyActivity> {
  const settings = getPhoneNotifySettings()
  const res = await publishNtfy(settings, {
    title: 'OpenCode Hub test ping',
    body: `Phone pings work. You will be pinged when orchestrator runs of ${settings.thresholdMinutes}+ min finish.`,
    tags: 'bell'
  })
  const activity: NotifyActivity = {
    at: Date.now(),
    ok: res.ok,
    kind: 'test',
    message: res.ok ? 'Test ping sent' : res.message,
    summary: 'OpenCode Hub test ping'
  }
  broadcastActivity(activity)
  return activity
}

/** Send a Go-usage alert (limit reached / window reset). No-op unless pings are enabled. */
export async function sendUsageAlert(input: {
  title: string
  body: string
  tags?: string
}): Promise<NotifyActivity | null> {
  const settings = getPhoneNotifySettings()
  if (!settings.enabled || !isValidTopic(settings.topic)) return null
  const res = await publishNtfy(settings, {
    title: input.title,
    body: input.body,
    tags: input.tags ?? 'warning',
    priority: 3
  })
  const activity: NotifyActivity = {
    at: Date.now(),
    ok: res.ok,
    kind: 'usage',
    message: res.ok ? '' : res.message,
    summary: `${input.title} · ${input.body}`
  }
  broadcastActivity(activity)
  return activity
}

/** Push the current settings to every window (used after changes from the tray menu too). */
export function broadcastNotifyState(): void {
  const settings = getPhoneNotifySettings()
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed()) w.webContents.send(IPC.notifyStateChanged, settings)
  }
}

export function registerNotifyHandlers(): void {
  ipcMain.handle(IPC.notifyGetState, () => getState())
  ipcMain.handle(IPC.notifySetSettings, (_e, next: PhoneNotifySettings) => {
    setPhoneNotifySettings(next)
    broadcastNotifyState()
    return getState()
  })
  ipcMain.handle(IPC.notifyTest, () => sendTestPing())
}
