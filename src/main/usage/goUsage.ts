import { ipcMain } from 'electron'
import { IPC } from '@shared/types'
import type { GoUsageResult, GoUsageWindows, UsageMeter } from '@shared/types'
import { recordUsageAndAnalyze } from './usageHistory'

// The OpenCode Go usage endpoint mirrors what the Go console shows. It takes
// the active `opencode-go` API key, which lives in the shared OpenCode service
// credential store — we read it in the main process and never expose it to the
// renderer.
const GO_USAGE_URL = 'https://opencode.ai/zen/go/v1/usage'
const REQUEST_TIMEOUT_MS = 10000

// @opencode/client is ESM-only while the main process is bundled as CJS.
const dynamicImport = new Function('m', 'return import(m)') as (m: string) => Promise<any>

function toMeter(raw: any): UsageMeter | null {
  if (!raw || typeof raw.percent !== 'number' || !Number.isFinite(raw.percent)) return null
  const resetsAt =
    typeof raw.resetsAt === 'string'
      ? Date.parse(raw.resetsAt)
      : typeof raw.resetsAt === 'number'
        ? raw.resetsAt
        : NaN
  if (!Number.isFinite(resetsAt)) return null
  return {
    percent: Math.max(0, Math.min(100, raw.percent)),
    limited: raw.status !== 'ok' || raw.percent >= 100,
    resetsAt
  }
}

export async function getGoUsage(): Promise<GoUsageResult> {
  const fetchedAt = Date.now()
  try {
    const clientMod = await dynamicImport('@opencode/client')
    const serviceMod = await dynamicImport('@opencode/client/service')
    const endpoint = await serviceMod.Service.ensure()
    const client = clientMod.OpenCode.make({
      baseUrl: endpoint.url,
      headers: serviceMod.Service.headers(endpoint)
    })

    const credentials: any[] = await client.credential.list()
    const goCredentials = (Array.isArray(credentials) ? credentials : []).filter(
      (c) => c?.integrationID === 'opencode-go'
    )
    const credential = goCredentials.find((c) => c.active) ?? goCredentials[0]
    const key =
      credential?.value?.type === 'key' && typeof credential.value.key === 'string'
        ? credential.value.key
        : null
    if (!key) {
      return { ok: false, message: 'No OpenCode Go credential found in the OpenCode service', fetchedAt }
    }

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
    let res: Response
    try {
      res = await fetch(GO_USAGE_URL, {
        headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
        signal: controller.signal
      })
    } finally {
      clearTimeout(timer)
    }

    if (!res.ok) {
      const body = await res.text().catch(() => '')
      const detail = body.trim().slice(0, 160)
      return {
        ok: false,
        message: `Go usage request failed (HTTP ${res.status})${detail ? `: ${detail}` : ''}`,
        fetchedAt
      }
    }

    const json: any = await res.json()
    const raw = json?.usage ?? {}
    const rolling = toMeter(raw.rolling)
    const weekly = toMeter(raw.weekly)
    const monthly = toMeter(raw.monthly)
    if (!rolling || !weekly || !monthly) {
      return { ok: false, message: 'Unexpected Go usage response shape', fetchedAt }
    }

    const windows: GoUsageWindows = { rolling, weekly, monthly }
    let pace
    try {
      pace = recordUsageAndAnalyze(windows)
    } catch (err) {
      console.error('[usage] history/alert failed:', err instanceof Error ? err.message : err)
    }

    return { ok: true, message: '', fetchedAt, usage: windows, pace }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    return { ok: false, message, fetchedAt }
  }
}

export function registerUsageHandlers(): void {
  ipcMain.handle(IPC.usageGet, () => getGoUsage())
}
