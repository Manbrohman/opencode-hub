import { app } from 'electron'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { GoUsageWindows, UsagePace, UsagePaceMap } from '@shared/types'
import { getPhoneNotifySettings } from '../config'
import { sendUsageAlert } from '../notifications/phoneNotify'

// ---------------------------------------------------------------------------
// Go usage history: persists small periodic snapshots (userData/usage-history.json)
// so the header tooltip can show a burn-rate ("hits 5H limit in ~40m") and the
// phone can be pinged when a window reaches 90% or resets.
// ---------------------------------------------------------------------------

type WindowKey = 'rolling' | 'weekly' | 'monthly'
const KEYS: WindowKey[] = ['rolling', 'weekly', 'monthly']
const LABEL: Record<WindowKey, string> = { rolling: '5H', weekly: 'WK', monthly: 'MO' }

const PACE_LOOKBACK_MS: Record<WindowKey, number> = {
  rolling: 30 * 60_000,
  weekly: 12 * 3600_000,
  monthly: 3 * 24 * 3600_000
}
const PACE_MIN_SPAN_MS: Record<WindowKey, number> = {
  rolling: 3 * 60_000,
  weekly: 30 * 60_000,
  monthly: 120 * 60_000
}
const SAMPLE_MIN_INTERVAL_MS = 55_000
const KEEP_MS = 32 * 24 * 3600_000
const MAX_SAMPLES = 8000
// Only announce a window reset if we saw the previous snapshot recently
// (avoids firing "reset" pings for stale windows after the app was closed).
const RESET_MAX_GAP_MS = 20 * 60_000

interface UsageSample {
  at: number
  rolling: number
  weekly: number
  monthly: number
}

interface UsageState {
  samples: UsageSample[]
  lastResetsAt: Partial<Record<WindowKey, number>>
  alertedResetsAt: Partial<Record<WindowKey, number>>
}

let cached: UsageState | null = null

function historyPath(): string {
  return join(app.getPath('userData'), 'usage-history.json')
}

function loadState(): UsageState {
  if (cached) return cached
  try {
    const p = historyPath()
    if (existsSync(p)) {
      const raw = JSON.parse(readFileSync(p, 'utf-8')) as Partial<UsageState>
      cached = {
        samples: Array.isArray(raw.samples) ? raw.samples : [],
        lastResetsAt: raw.lastResetsAt ?? {},
        alertedResetsAt: raw.alertedResetsAt ?? {}
      }
      return cached
    }
  } catch {
    // corrupt file — start fresh
  }
  cached = { samples: [], lastResetsAt: {}, alertedResetsAt: {} }
  return cached
}

function saveState(state: UsageState): void {
  try {
    writeFileSync(historyPath(), JSON.stringify(state), 'utf-8')
  } catch {
    // best-effort
  }
}

function formatCountdown(ms: number): string {
  if (ms <= 0) return 'now'
  const mins = Math.ceil(ms / 60000)
  const days = Math.floor(mins / 1440)
  const hours = Math.floor((mins % 1440) / 60)
  const m = mins % 60
  if (days > 0) return hours > 0 ? `${days}d ${hours}h` : `${days}d`
  if (hours > 0) return m > 0 ? `${hours}h ${m}m` : `${hours}h`
  return `${m}m`
}

function computePace(samples: UsageSample[], key: WindowKey, usage: GoUsageWindows, now: number): UsagePace | null {
  const meter = usage[key]
  const lookback = PACE_LOOKBACK_MS[key]
  // Contiguous suffix of samples within the lookback, stopping at a drop
  // (a window reset) so the slope reflects the current window only.
  const seg: UsageSample[] = []
  for (let i = samples.length - 1; i >= 0; i--) {
    const s = samples[i]
    if (now - s.at > lookback) break
    if (seg.length > 0 && s[key] > seg[0][key] + 1) break
    seg.unshift(s)
  }
  if (seg.length < 2) return null
  const spanMs = seg[seg.length - 1].at - seg[0].at
  if (spanMs < PACE_MIN_SPAN_MS[key]) return null
  const delta = seg[seg.length - 1][key] - seg[0][key]
  const perMinute = delta / (spanMs / 60000)
  const minutesToReset = Math.max(0, (meter.resetsAt - now) / 60000)
  // Anything below ~0.03%/h counts as flat (monthly windows move slowly).
  if (perMinute <= 0.0005) return { perMinute: 0, minutesToLimit: null, minutesToReset }
  const remaining = Math.max(0, 100 - meter.percent)
  const minutesToLimit = remaining / perMinute
  return {
    perMinute,
    // Only report a projection when the limit would be hit before the window resets.
    minutesToLimit: minutesToLimit < minutesToReset ? minutesToLimit : null,
    minutesToReset
  }
}

/**
 * Record the latest usage snapshot, fire 90% / reset phone alerts when enabled,
 * and return the current burn-rate pace for each window.
 */
export function recordUsageAndAnalyze(usage: GoUsageWindows): UsagePaceMap {
  const state = loadState()
  const now = Date.now()
  const last = state.samples[state.samples.length - 1]
  const prevLastAt = last ? last.at : null
  if (!last || now - last.at >= SAMPLE_MIN_INTERVAL_MS) {
    state.samples.push({
      at: now,
      rolling: usage.rolling.percent,
      weekly: usage.weekly.percent,
      monthly: usage.monthly.percent
    })
  }

  const cutoff = now - KEEP_MS
  let firstIdx = 0
  while (firstIdx < state.samples.length && state.samples[firstIdx].at < cutoff) firstIdx++
  if (firstIdx > 0) state.samples.splice(0, firstIdx)
  if (state.samples.length > MAX_SAMPLES) state.samples.splice(0, state.samples.length - MAX_SAMPLES)

  const settings = getPhoneNotifySettings()
  const watchReset = prevLastAt != null && now - prevLastAt <= RESET_MAX_GAP_MS

  for (const key of KEYS) {
    const meter = usage[key]
    const label = LABEL[key]
    const pct = Math.round(meter.percent)
    const prevReset = state.lastResetsAt[key]

    if (watchReset && prevReset != null && meter.resetsAt > prevReset + 60_000) {
      state.alertedResetsAt[key] = undefined
      if (settings.enabled && settings.usageResetAlert) {
        void sendUsageAlert({
          title: `Go ${label} window reset`,
          body: `Fresh window — ${pct}% used, resets in ${formatCountdown(meter.resetsAt - now)} · opencode-hub`,
          tags: 'arrows_counterclockwise'
        })
      }
    }

    if (settings.enabled && settings.usageLimitAlert && (meter.limited || meter.percent >= 90)) {
      if (state.alertedResetsAt[key] !== meter.resetsAt) {
        state.alertedResetsAt[key] = meter.resetsAt
        const headline =
          meter.limited || meter.percent >= 100 ? `Go ${label} limit reached` : `Go ${label} usage at ${pct}%`
        void sendUsageAlert({
          title: headline,
          body: `Resets in ${formatCountdown(meter.resetsAt - now)} · opencode-hub`,
          tags: 'warning'
        })
      }
    }

    state.lastResetsAt[key] = meter.resetsAt
  }

  saveState(state)

  return {
    rolling: computePace(state.samples, 'rolling', usage, now),
    weekly: computePace(state.samples, 'weekly', usage, now),
    monthly: computePace(state.samples, 'monthly', usage, now)
  }
}
