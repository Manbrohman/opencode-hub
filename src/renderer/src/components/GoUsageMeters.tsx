import { useCallback, useEffect, useRef, useState } from 'react'
import type { GoUsageResult, GoUsageWindows, UsagePace, UsagePaceMap } from '@shared/types'

const REFRESH_INTERVAL_MS = 60_000

interface MeterSpec {
  key: keyof GoUsageWindows
  label: string
  title: string
}

const METERS: MeterSpec[] = [
  { key: 'rolling', label: '5H', title: '5-hour limit' },
  { key: 'weekly', label: 'WK', title: 'Weekly limit' },
  { key: 'monthly', label: 'MO', title: 'Monthly limit' }
]

// <70% neutral, 70–89% amber, >=90% (or exhausted) red.
function meterTone(percent: number, limited: boolean): { bar: string; text: string } {
  if (limited || percent >= 90) return { bar: 'var(--color-danger)', text: 'text-danger' }
  if (percent >= 70) return { bar: 'var(--color-warn)', text: 'text-warn' }
  return { bar: 'var(--color-ok)', text: 'text-ink-2' }
}

function formatPaceRate(perMinute: number): string {
  if (perMinute >= 0.1) return `+${perMinute.toFixed(2)}%/min`
  return `+${(perMinute * 60).toFixed(2)}%/h`
}

function paceLine(pace: UsagePace | null | undefined): string | null {
  if (!pace) return null
  if (pace.minutesToLimit != null) {
    return `Pace ${formatPaceRate(pace.perMinute)} → limit in ~${formatCountdown(pace.minutesToLimit * 60000)}`
  }
  if (pace.perMinute > 0) {
    return `Pace ${formatPaceRate(pace.perMinute)} → stays under limit before reset`
  }
  return 'Pace: flat (no recent burn)'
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

function formatResetAt(epochMs: number, now: number): string {
  const d = new Date(epochMs)
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  if (new Date(now).toDateString() === d.toDateString()) return time
  return `${d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })} ${time}`
}

const TOOLTIP_BASE =
  'pointer-events-none absolute left-1/2 top-full z-50 mt-2 hidden w-max -translate-x-1/2 rounded-md border border-line-strong bg-elevated px-2.5 py-1.5 text-left font-mono text-[10px] leading-[1.65] text-ink-2 shadow-xl'
const METER_TOOLTIP = `${TOOLTIP_BASE} group-hover/meter:block`
const GROUP_TOOLTIP = `${TOOLTIP_BASE} group-hover/usage:block`

export default function GoUsageMeters(): React.JSX.Element {
  const [usage, setUsage] = useState<GoUsageWindows | null>(null)
  const [pace, setPace] = useState<UsagePaceMap | null>(null)
  const [fetchedAt, setFetchedAt] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const inFlight = useRef(false)
  const alive = useRef(true)

  const refresh = useCallback(async (): Promise<void> => {
    if (inFlight.current) return
    inFlight.current = true
    setLoading(true)
    try {
      const res: GoUsageResult = await window.api.usage.get()
      if (!alive.current) return
      if (res.ok && res.usage) {
        setUsage(res.usage)
        setPace(res.pace ?? null)
        setFetchedAt(res.fetchedAt)
        setError(null)
      } else {
        setError(res.message || 'Failed to load Go usage')
      }
    } catch (err) {
      if (alive.current) setError(err instanceof Error ? err.message : String(err))
    } finally {
      inFlight.current = false
      if (alive.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    alive.current = true
    void refresh()
    const timer = setInterval(() => {
      void refresh()
    }, REFRESH_INTERVAL_MS)
    return () => {
      alive.current = false
      clearInterval(timer)
    }
  }, [refresh])

  const now = Date.now()
  const stale = !!error && !!usage

  return (
    <button
      type="button"
      onClick={() => void refresh()}
      aria-label="OpenCode Go plan usage — click to refresh"
      className={`group/usage flex items-center gap-3 rounded-md px-2 py-1.5 transition-colors hover:bg-hover ${
        error ? 'opacity-70' : ''
      }`}
    >
      <span
        className={`mr-0.5 font-mono text-[9.5px] font-semibold tracking-[0.1em] text-ink-3 ${
          loading && usage ? 'animate-pulse' : ''
        }`}
      >
        GO
      </span>

      {usage ? (
        METERS.map((spec) => {
          const meter = usage[spec.key]
          const pct = Math.max(0, Math.min(100, Math.round(meter.percent)))
          const tone = meterTone(meter.percent, meter.limited)
          return (
            <span key={spec.key} className="group/meter relative flex items-center gap-2">
              <span className="font-mono text-[9.5px] tracking-[0.06em] text-ink-3">{spec.label}</span>
              <span className="h-[6px] w-[46px] overflow-hidden rounded-full bg-line xl:w-[56px]">
                <span
                  className="block h-full rounded-full transition-[width] duration-300"
                  style={{ width: `${pct}%`, background: tone.bar }}
                />
              </span>
              <span
                className={`w-[32px] text-right font-mono text-[10.5px] font-medium tabular-nums ${tone.text}`}
              >
                {pct}%
              </span>
              <span className={METER_TOOLTIP}>
                <span className="block font-semibold text-ink">
                  {spec.title} — {pct}% used{meter.limited ? ' · limit reached' : ''}
                </span>
                <span className="block">
                  Resets in {formatCountdown(meter.resetsAt - now)} ({formatResetAt(meter.resetsAt, now)})
                </span>
                {pace && paceLine(pace[spec.key]) && (
                  <span className="block text-ink-2">{paceLine(pace[spec.key])}</span>
                )}
                {fetchedAt && (
                  <span className="block text-ink-3">
                    Updated{' '}
                    {new Date(fetchedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    {' · auto-refreshes every minute'}
                  </span>
                )}
                {stale && (
                  <span className="block text-lcars-amber">
                    Stale — {error} · click to retry
                  </span>
                )}
              </span>
            </span>
          )
        })
      ) : error ? (
        <span className="relative flex items-center">
          <span className="font-mono text-[10px] text-lcars-red">unavailable</span>
          <span className={`${GROUP_TOOLTIP} max-w-[320px] whitespace-normal`}>
            <span className="block font-semibold text-lcars-red">Go usage unavailable</span>
            <span className="block">{error}</span>
            <span className="block text-ink-3">Click to retry</span>
          </span>
        </span>
      ) : (
        <span className="font-mono text-[10px] text-ink-3">loading…</span>
      )}
    </button>
  )
}
