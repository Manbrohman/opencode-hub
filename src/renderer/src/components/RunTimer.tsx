import { useEffect, useRef, useState } from 'react'
import type { ActiveAgentRun } from '@shared/types'
import { announcePopover, onOtherPopover } from '../lib/popover'

function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const pad = (n: number): string => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`
}

function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

/**
 * Header chip showing the live orchestrator run timer (from session.time.busy).
 * Turns amber once the run is long enough to trigger a phone ping, and opens a
 * popover with per-run details / ping status.
 */
export default function RunTimer(): React.JSX.Element {
  const [runs, setRuns] = useState<ActiveAgentRun[]>([])
  const [now, setNow] = useState<number>(() => Date.now())
  const [thresholdMin, setThresholdMin] = useState(10)
  const [pingsEnabled, setPingsEnabled] = useState(false)
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let alive = true
    const loadNotify = (): void => {
      window.api.notify
        .getState()
        .then((s) => {
          if (!alive) return
          setThresholdMin(s.settings.thresholdMinutes)
          setPingsEnabled(s.settings.enabled)
        })
        .catch(() => {
          /* ignore */
        })
    }

    loadNotify()
    window.api.runs
      .getActive()
      .then((r) => {
        if (alive) setRuns(r)
      })
      .catch(() => {
        /* ignore */
      })
    const offRuns = window.api.runs.onState((r) => {
      setRuns(r)
      loadNotify()
    })
    const offActivity = window.api.notify.onActivity(() => loadNotify())
    const offNotifyState = window.api.notify.onStateChanged((s) => {
      if (!alive) return
      setThresholdMin(s.thresholdMinutes)
      setPingsEnabled(s.enabled)
    })
    const offSettings = window.api.settings.onChanged(() => loadNotify())
    const timer = setInterval(() => setNow(Date.now()), 1000)

    return () => {
      alive = false
      offRuns()
      offActivity()
      offNotifyState()
      offSettings()
      clearInterval(timer)
    }
  }, [])

  useEffect(() => onOtherPopover('runtimer', () => setOpen(false)), [])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false)
    }
    const onDown = (e: MouseEvent): void => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mousedown', onDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mousedown', onDown)
    }
  }, [open])

  const thresholdMs = Math.max(1, thresholdMin) * 60_000
  const primary = runs[0] ?? null
  const primaryElapsed = primary ? Math.max(0, now - primary.startedAt) : 0
  const armed = !!primary && pingsEnabled && primaryElapsed >= thresholdMs
  const running = runs.length > 0

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => {
          setNow(Date.now())
          if (!open) announcePopover('runtimer')
          setOpen((v) => !v)
        }}
        aria-label="Orchestrator run timer"
        title={running ? `${primary.agent} running on ${primary.project}` : 'No orchestrator run active'}
        className={`flex items-center gap-[7px] rounded-md border px-2 py-1 font-mono text-[10.5px] tabular-nums transition-colors ${
          running
            ? armed
              ? 'border-warn/45 bg-warn/[0.08] text-warn'
              : 'border-lcars-teal/30 bg-lcars-teal/[0.07] text-ink-2'
            : 'border-line bg-elevated text-ink-3 hover:border-line-strong hover:text-ink-2'
        }`}
      >
        <span
          className="h-1.5 w-1.5 shrink-0 rounded-full"
          style={
            running
              ? {
                  background: armed ? 'var(--color-warn)' : 'var(--color-lcars-teal)',
                  animation: 'softPulse 1.4s cubic-bezier(0.4,0,0.2,1) infinite',
                  boxShadow: armed ? '0 0 7px var(--color-warn)' : '0 0 7px var(--color-lcars-teal)'
                }
              : { background: 'var(--color-ink-4)' }
          }
        />
        <span className="hidden text-[9px] tracking-[0.08em] text-ink-3 xl:inline">
          {running ? 'RUNNING' : 'IDLE'}
        </span>
        {running && (
          <span className={armed ? 'text-warn' : 'text-ink'}>
            {formatElapsed(primaryElapsed)}
            {runs.length > 1 && <span className="ml-1 text-[9.5px] text-ink-3">+{runs.length - 1}</span>}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute left-0 top-[calc(100%+8px)] z-50 w-[330px] rounded-lg border border-line-strong bg-panel p-3.5 shadow-2xl">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-[11.5px] font-semibold tracking-[0.08em] text-ink">
              <span className="h-[8px] w-[18px] rounded-[4px] bg-lcars-teal" />
              ORCHESTRATOR RUNS
              <span className="font-mono text-[9.5px] font-normal tracking-normal text-ink-3">
                {runs.length} active
              </span>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close run timer details"
              className="rounded px-1.5 py-0.5 text-base leading-none text-ink-3 hover:bg-hover hover:text-ink"
            >
              ✕
            </button>
          </div>

          {runs.length === 0 ? (
            <div className="mt-3 font-mono text-[10.5px] leading-[1.6] text-ink-3">
              No orchestrator run active.
              <br />
              Phone pings are {pingsEnabled ? 'armed' : 'off'} · threshold {thresholdMin} min.
            </div>
          ) : (
            <div className="mt-3 space-y-2">
              {runs.map((run) => {
                const elapsed = Math.max(0, now - run.startedAt)
                const willPing = elapsed >= thresholdMs
                return (
                  <div key={run.sessionId} className="rounded-md border border-line bg-elevated px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[12px] font-semibold text-ink">{run.project}</span>
                      <span
                        className={`shrink-0 font-mono text-[11px] tabular-nums ${
                          pingsEnabled && willPing ? 'text-warn' : 'text-ink'
                        }`}
                      >
                        {formatElapsed(elapsed)}
                      </span>
                    </div>
                    {run.title && (
                      <div className="mt-0.5 truncate font-mono text-[10px] text-ink-2" title={run.title}>
                        {run.title}
                      </div>
                    )}
                    <div className="mt-1 font-mono text-[9.5px] text-ink-3">
                      {!pingsEnabled
                        ? 'phone pings are off'
                        : willPing
                          ? `will ping when finished (≥ ${thresholdMin} min reached)`
                          : `pings in ${formatCountdown(thresholdMs - elapsed)} (threshold ${thresholdMin} min)`}
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          <div className="mt-3 border-t border-line-subtle pt-2 font-mono text-[9.5px] leading-[1.55] text-ink-3">
            Timer counts from the prompt (session.time.busy). Only root orchestrator runs count —
            subagent sessions never trigger pings.
          </div>
        </div>
      )}
    </div>
  )
}
