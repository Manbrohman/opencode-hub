import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  AppSettings,
  NotifyActivity,
  NotifyState,
  PhoneNotifySettings,
  ThemeId
} from '@shared/types'
import { announcePopover, onOtherPopover } from '../lib/popover'

// ---------------------------------------------------------------------------
// Themes (Settings → Appearance). Values mirror the CSS overrides in index.css;
// the swatches here are only for the preview tiles.
// ---------------------------------------------------------------------------
export const THEME_OPTIONS: { id: ThemeId; name: string; blurb: string; swatch: string[] }[] = [
  {
    id: 'nebula',
    name: 'Nebula',
    blurb: 'SpaceX dark · amber / blue',
    swatch: ['#f5a623', '#3b82f6', '#8b5cf6', '#14b8a6', '#0a0e14']
  },
  {
    id: 'voyager',
    name: 'Voyager',
    blurb: 'Indigo · violet / sky',
    swatch: ['#a78bfa', '#38bdf8', '#818cf8', '#2dd4bf', '#0b0d1b']
  },
  {
    id: 'emerald',
    name: 'Emerald',
    blurb: 'Deep green · teal / jade',
    swatch: ['#2dd4bf', '#38bdf8', '#34d399', '#a78bfa', '#08110e']
  },
  {
    id: 'nova',
    name: 'Nova',
    blurb: 'Plum · pink / cyan',
    swatch: ['#f472b6', '#22d3ee', '#c084fc', '#2dd4bf', '#100a18']
  }
]

export function applyTheme(theme: ThemeId): void {
  document.documentElement.dataset.theme = theme
}

const TOPIC_RE = /^[A-Za-z0-9_-]{1,64}$/
const TOPIC_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'

function randomTopic(): string {
  const bytes = new Uint8Array(12)
  crypto.getRandomValues(bytes)
  let s = ''
  for (const b of bytes) s += TOPIC_ALPHABET[b % TOPIC_ALPHABET.length]
  return `ochub-${s}`
}

function validate(s: PhoneNotifySettings): string | null {
  if (!/^https?:\/\/[^\s/]+/i.test(s.server.trim())) return 'Server URL must start with http:// or https://'
  if (!TOPIC_RE.test(s.topic.trim())) return 'Topic must be 1–64 letters, digits, - or _'
  const n = Number(s.thresholdMinutes)
  if (!Number.isFinite(n) || n < 1 || n > 720) return 'Threshold must be between 1 and 720 minutes'
  return null
}

function fmtTime(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

type SettingsTab = 'appearance' | 'startup' | 'pings'

const TABS: { id: SettingsTab; label: string; hint: string }[] = [
  { id: 'appearance', label: 'APPEARANCE', hint: 'THEME PRESETS' },
  { id: 'startup', label: 'STARTUP', hint: 'STARTUP & TRAY' },
  { id: 'pings', label: 'PHONE PINGS', hint: 'NTFY → ANDROID' }
]

const INPUT =
  'w-full rounded-md border border-line bg-void px-2.5 py-1.5 font-mono text-[11px] text-ink outline-none placeholder:text-ink-4 focus:border-line-strong'
const LABEL = 'mb-1 block font-mono text-[9.5px] tracking-[0.08em] text-ink-3'

export default function SettingsMenu(): React.JSX.Element {
  const [openTab, setOpenTab] = useState<SettingsTab | null>(null)
  const [state, setState] = useState<NotifyState | null>(null)
  const [draft, setDraft] = useState<PhoneNotifySettings | null>(null)
  const [dirty, setDirty] = useState(false)
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [busy, setBusy] = useState<'save' | 'test' | null>(null)
  const [notice, setNotice] = useState<{ tone: 'ok' | 'err' | 'info'; text: string } | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const dirtyRef = useRef(false)
  dirtyRef.current = dirty

  const loadAll = useCallback(async (): Promise<void> => {
    try {
      const [n, s] = await Promise.all([window.api.notify.getState(), window.api.settings.get()])
      setState(n)
      setDraft(n.settings)
      setDirty(false)
      setSettings(s)
      applyTheme(s.theme)
    } catch (err) {
      setNotice({ tone: 'err', text: err instanceof Error ? err.message : String(err) })
    }
  }, [])

  useEffect(() => {
    void loadAll()
    const offActivity = window.api.notify.onActivity((a: NotifyActivity) => {
      setState((prev) => (prev ? { ...prev, lastActivity: a } : prev))
    })
    const offNotifyState = window.api.notify.onStateChanged((settings) => {
      setState((prev) => (prev ? { ...prev, settings } : prev))
      // Keep the draft in sync unless the user has unsaved edits.
      if (!dirtyRef.current) setDraft(settings)
    })
    const offSettings = window.api.settings.onChanged((s) => {
      setSettings(s)
      applyTheme(s.theme)
    })
    return () => {
      offActivity()
      offNotifyState()
      offSettings()
    }
  }, [loadAll])

  useEffect(() => onOtherPopover('settings', () => setOpenTab(null)), [])

  useEffect(() => {
    if (!openTab) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpenTab(null)
    }
    const onDown = (e: MouseEvent): void => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpenTab(null)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mousedown', onDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mousedown', onDown)
    }
  }, [openTab])

  const toggleTab = (tab: SettingsTab): void => {
    setNotice(null)
    if (openTab === null) void loadAll()
    if (openTab !== tab) announcePopover('settings')
    setOpenTab((cur) => (cur === tab ? null : tab))
  }

  // ----- Phone pings --------------------------------------------------------
  const patch = (p: Partial<PhoneNotifySettings>): void => {
    setDraft((d) => (d ? { ...d, ...p } : d))
    setDirty(true)
    setNotice(null)
  }

  const save = useCallback(async (): Promise<boolean> => {
    if (!draft) return false
    const err = validate(draft)
    if (err) {
      setNotice({ tone: 'err', text: err })
      return false
    }
    setBusy('save')
    try {
      const s = await window.api.notify.setSettings({
        ...draft,
        server: draft.server.trim(),
        topic: draft.topic.trim(),
        token: draft.token.trim()
      })
      setState(s)
      setDraft(s.settings)
      setDirty(false)
      setNotice({ tone: 'ok', text: 'Settings saved' })
      return true
    } catch (e) {
      setNotice({ tone: 'err', text: e instanceof Error ? e.message : String(e) })
      return false
    } finally {
      setBusy(null)
    }
  }, [draft])

  const test = async (): Promise<void> => {
    if (!draft) return
    const ok = await save()
    if (!ok) return
    setBusy('test')
    try {
      const a = await window.api.notify.test()
      setState((prev) => (prev ? { ...prev, lastActivity: a } : prev))
      setNotice(
        a.ok
          ? { tone: 'ok', text: 'Test ping sent — check your phone' }
          : { tone: 'err', text: a.message || 'Test ping failed' }
      )
    } catch (e) {
      setNotice({ tone: 'err', text: e instanceof Error ? e.message : String(e) })
    } finally {
      setBusy(null)
    }
  }

  const copyTopic = async (): Promise<void> => {
    if (!draft?.topic) return
    try {
      await navigator.clipboard.writeText(draft.topic)
      setNotice({ tone: 'ok', text: 'Topic copied to clipboard' })
    } catch {
      setNotice({ tone: 'err', text: 'Could not copy to clipboard' })
    }
  }

  // ----- Appearance / startup ------------------------------------------------
  const chooseTheme = async (theme: ThemeId): Promise<void> => {
    applyTheme(theme)
    try {
      const s = await window.api.settings.set({ theme })
      setSettings(s)
      applyTheme(s.theme)
      const name = THEME_OPTIONS.find((t) => t.id === s.theme)?.name ?? s.theme
      setNotice({ tone: 'ok', text: `${name} theme applied` })
    } catch (e) {
      setNotice({ tone: 'err', text: e instanceof Error ? e.message : String(e) })
    }
  }

  const toggleSetting = async (p: Partial<AppSettings>): Promise<void> => {
    try {
      const s = await window.api.settings.set(p)
      setSettings(s)
      applyTheme(s.theme)
      if (p.startWithWindows !== undefined) {
        setNotice({ tone: 'ok', text: s.startWithWindows ? 'Will start with Windows' : 'Start with Windows disabled' })
      } else if (p.minimizeToTray !== undefined) {
        setNotice({ tone: 'ok', text: s.minimizeToTray ? 'Close button now hides to the tray' : 'Close button now quits the app' })
      }
    } catch (e) {
      setNotice({ tone: 'err', text: e instanceof Error ? e.message : String(e) })
    }
  }

  const enabled = state?.settings.enabled ?? false
  const last = state?.lastActivity ?? null
  const validation = draft ? validate(draft) : null
  const activeTab = openTab ? TABS.find((t) => t.id === openTab) : null

  return (
    <div ref={rootRef} className="relative flex items-center gap-1.5">
      <button
        type="button"
        onClick={() => toggleTab('pings')}
        aria-label="Phone pings (ntfy)"
        title={`Phone pings: ${enabled ? 'on' : 'off'}`}
        className={`btn btn-sm relative px-2 ${openTab === 'pings' ? 'border-line-strong bg-hover text-ink' : ''}`}
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        <span
          className="absolute -right-0.5 -top-0.5 h-[7px] w-[7px] rounded-full border border-panel"
          style={{
            background: enabled ? 'var(--color-lcars-green)' : 'var(--color-ink-3)',
            boxShadow: enabled ? '0 0 6px color-mix(in srgb, var(--color-lcars-green) 70%, transparent)' : undefined
          }}
        />
      </button>

      <button
        type="button"
        onClick={() => toggleTab('appearance')}
        aria-label="Settings"
        title="Settings — appearance, startup & tray"
        className={`btn btn-sm px-2 ${openTab && openTab !== 'pings' ? 'border-line-strong bg-hover text-ink' : ''}`}
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      </button>

      {openTab && activeTab && (
        <div className="absolute right-0 top-[calc(100%+8px)] z-50 max-h-[calc(100vh-70px)] w-[382px] overflow-y-auto rounded-lg border border-line-strong bg-panel p-4 shadow-2xl">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5 text-[12.5px] font-semibold tracking-[0.08em] text-ink">
              <span className="h-[9px] w-[22px] rounded-[5px] bg-lcars-amber" />
              SETTINGS
            </div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-[9.5px] tracking-[0.06em] text-ink-3">{activeTab.hint}</span>
              <button
                type="button"
                onClick={() => setOpenTab(null)}
                className="rounded px-1.5 py-0.5 text-base leading-none text-ink-3 hover:bg-hover hover:text-ink"
                aria-label="Close settings"
              >
                ✕
              </button>
            </div>
          </div>

          <div className="mt-3 flex rounded-md border border-line bg-elevated p-0.5">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setNotice(null)
                  setOpenTab(t.id)
                }}
                className={`flex-1 rounded px-2 py-1 font-mono text-[9.5px] tracking-[0.06em] transition-colors ${
                  openTab === t.id ? 'bg-active text-ink' : 'text-ink-3 hover:text-ink'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {openTab === 'appearance' && (
            <>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {THEME_OPTIONS.map((t) => {
                  const active = settings?.theme === t.id
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => void chooseTheme(t.id)}
                      className={`rounded-md border px-3 py-2.5 text-left transition-colors ${
                        active
                          ? 'border-lcars-amber bg-lcars-amber/[0.07]'
                          : 'border-line bg-elevated hover:border-line-strong'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[12px] font-semibold text-ink">{t.name}</span>
                        {active && <span className="font-mono text-[9px] text-lcars-amber">ACTIVE</span>}
                      </div>
                      <div className="mt-2 flex items-center gap-1">
                        {t.swatch.map((c, i) => (
                          <span
                            key={i}
                            className="h-3.5 w-3.5 rounded-[4px] border border-black/30"
                            style={{ background: c }}
                          />
                        ))}
                      </div>
                      <div className="mt-1.5 font-mono text-[9px] text-ink-3">{t.blurb}</div>
                    </button>
                  )
                })}
              </div>
              <div className="mt-2 font-mono text-[9.5px] leading-[1.55] text-ink-3">
                Themes re-map the LCARS palette and dark surfaces. Applied instantly and remembered
                across launches.
              </div>
            </>
          )}

          {openTab === 'startup' && settings && (
            <>
              <label className="mt-3 flex cursor-pointer items-center justify-between gap-3 rounded-md border border-line bg-elevated px-3 py-2">
                <span className="min-w-0">
                  <span className="block text-[12px] font-semibold text-ink">
                    Start OpenCode Hub when I sign in
                  </span>
                  <span className="mt-0.5 block font-mono text-[9.5px] leading-[1.5] text-ink-3">
                    Launches hidden in the tray so phone pings keep working without opening a window.
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={settings.startWithWindows}
                  onChange={(e) => void toggleSetting({ startWithWindows: e.target.checked })}
                  className="h-4 w-4 shrink-0 accent-lcars-amber"
                />
              </label>

              <label className="mt-2 flex cursor-pointer items-center justify-between gap-3 rounded-md border border-line bg-elevated px-3 py-2">
                <span className="min-w-0">
                  <span className="block text-[12px] font-semibold text-ink">
                    Keep running in the tray when I close the window
                  </span>
                  <span className="mt-0.5 block font-mono text-[9.5px] leading-[1.5] text-ink-3">
                    Closing hides the Hub; the event bridge, run tracker and phone pings keep
                    running. Turn off to make ✕ quit the app.
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={settings.minimizeToTray}
                  onChange={(e) => void toggleSetting({ minimizeToTray: e.target.checked })}
                  className="h-4 w-4 shrink-0 accent-lcars-amber"
                />
              </label>

              <div className="mt-3 rounded-md border border-line-subtle bg-void px-3 py-2 font-mono text-[9.5px] leading-[1.6] text-ink-3">
                <span className="text-ink-2">Tray icon:</span> left-click shows / hides the window,
                right-click opens the menu (status, start with Windows, tray mode, phone pings, quit).
                The tooltip shows the live orchestrator run timer.
              </div>
            </>
          )}

          {openTab === 'pings' && draft && (
            <>
              <label className="mt-3 flex cursor-pointer items-center justify-between gap-3 rounded-md border border-line bg-elevated px-3 py-2">
                <span className="min-w-0">
                  <span className="block text-[12px] font-semibold text-ink">
                    Ping me when the orchestrator is done
                  </span>
                  <span className="mt-0.5 block font-mono text-[9.5px] leading-[1.5] text-ink-3">
                    Only root orchestrator runs of ≥ threshold. Subagents going idle or questions
                    waiting for you never ping.
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={draft.enabled}
                  onChange={(e) => patch({ enabled: e.target.checked })}
                  className="h-4 w-4 shrink-0 accent-lcars-amber"
                />
              </label>

              <div className="mt-3 flex items-end gap-3">
                <div className="w-[150px]">
                  <label htmlFor="notify-threshold" className={LABEL}>
                    MIN RUN LENGTH (MIN)
                  </label>
                  <input
                    id="notify-threshold"
                    type="number"
                    min={1}
                    max={720}
                    step={1}
                    value={draft.thresholdMinutes}
                    onChange={(e) => patch({ thresholdMinutes: Number(e.target.value) })}
                    className={INPUT}
                  />
                </div>
                <div className="flex-1 font-mono text-[9.5px] leading-[1.55] text-ink-3">
                  A finished orchestrator run pings only if it lasted at least this long.
                </div>
              </div>

              <div className="mt-3">
                <label htmlFor="notify-topic" className={LABEL}>
                  TOPIC (YOUR PHONE SUBSCRIBES TO THIS)
                </label>
                <div className="flex gap-1.5">
                  <input
                    id="notify-topic"
                    type="text"
                    value={draft.topic}
                    onChange={(e) => patch({ topic: e.target.value })}
                    spellCheck={false}
                    className={INPUT}
                  />
                  <button
                    type="button"
                    onClick={() => patch({ topic: randomTopic() })}
                    className="btn btn-sm shrink-0"
                  >
                    New
                  </button>
                  <button type="button" onClick={() => void copyTopic()} className="btn btn-sm shrink-0">
                    Copy
                  </button>
                </div>
                <div className="mt-1 font-mono text-[9.5px] leading-[1.5] text-ink-3">
                  Anyone who knows the topic can read it on ntfy.sh — keep it long and random.
                </div>
              </div>

              <div className="mt-3 grid grid-cols-[1fr_130px] gap-2">
                <div>
                  <label htmlFor="notify-server" className={LABEL}>
                    NTFY SERVER
                  </label>
                  <input
                    id="notify-server"
                    type="text"
                    value={draft.server}
                    onChange={(e) => patch({ server: e.target.value })}
                    spellCheck={false}
                    className={INPUT}
                  />
                </div>
                <div>
                  <label htmlFor="notify-token" className={LABEL}>
                    TOKEN (OPTIONAL)
                  </label>
                  <input
                    id="notify-token"
                    type="password"
                    value={draft.token}
                    onChange={(e) => patch({ token: e.target.value })}
                    autoComplete="off"
                    placeholder="none"
                    className={INPUT}
                  />
                </div>
              </div>

              <ol className="mt-3 list-decimal space-y-1 rounded-md border border-line-subtle bg-void px-3 py-2 pl-7 font-mono text-[9.5px] leading-[1.6] text-ink-2">
                <li>
                  Install <span className="text-ink">ntfy</span> on your Android phone (Play Store).
                </li>
                <li>
                  In ntfy tap <span className="text-ink">+</span> → subscribe to the topic above.
                </li>
                <li>
                  Tap <span className="text-ink">Test ping</span> — your phone should buzz.
                </li>
              </ol>

              <div className="mt-3 rounded-md border border-line bg-elevated px-3 py-2">
                <div className="font-mono text-[9.5px] tracking-[0.08em] text-ink-3">
                  GO USAGE ALERTS
                </div>
                <label className="mt-1.5 flex cursor-pointer items-center gap-2 text-[11.5px] text-ink-2">
                  <input
                    type="checkbox"
                    checked={draft.usageLimitAlert}
                    onChange={(e) => patch({ usageLimitAlert: e.target.checked })}
                    className="h-3.5 w-3.5 shrink-0 accent-lcars-amber"
                  />
                  Ping when a Go window hits 90% (or its limit)
                </label>
                <label className="mt-1 flex cursor-pointer items-center gap-2 text-[11.5px] text-ink-2">
                  <input
                    type="checkbox"
                    checked={draft.usageResetAlert}
                    onChange={(e) => patch({ usageResetAlert: e.target.checked })}
                    className="h-3.5 w-3.5 shrink-0 accent-lcars-amber"
                  />
                  Ping when a Go window resets
                </label>
                <div className="mt-1.5 font-mono text-[9.5px] leading-[1.5] text-ink-3">
                  Uses the same ntfy topic; only sent while “Ping me when the orchestrator is done” is
                  enabled.
                </div>
              </div>

              {validation && (
                <div className="mt-2 font-mono text-[10px] text-danger">{validation}</div>
              )}
              {notice && (
                <div
                  className={`mt-2 font-mono text-[10px] ${
                    notice.tone === 'err'
                      ? 'text-danger'
                      : notice.tone === 'ok'
                        ? 'text-lcars-green'
                        : 'text-ink-2'
                  }`}
                >
                  {notice.text}
                </div>
              )}

              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void save()}
                  disabled={!dirty || busy !== null || validation !== null}
                  className="btn btn-sm disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {busy === 'save' ? 'Saving…' : 'Save'}
                </button>
                <button
                  type="button"
                  onClick={() => void test()}
                  disabled={busy !== null || validation !== null}
                  className="btn btn-sm btn-amber ml-auto disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {busy === 'test' ? 'Sending…' : 'Test ping'}
                </button>
              </div>

              {last && (
                <div
                  className={`mt-3 border-t border-line-subtle pt-2 font-mono text-[9.5px] leading-[1.55] ${
                    last.ok ? 'text-ink-3' : 'text-danger'
                  }`}
                >
                  Last {last.kind === 'test' ? 'test' : last.kind === 'usage' ? 'usage alert' : 'ping'}{' '}
                  {fmtTime(last.at)} · {last.ok ? `sent — ${last.summary}` : last.message}
                </div>
              )}
            </>
          )}

          {openTab !== 'pings' && notice && (
            <div
              className={`mt-3 font-mono text-[10px] ${
                notice.tone === 'err' ? 'text-danger' : 'text-lcars-green'
              }`}
            >
              {notice.text}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
