import { useEffect, useRef, useState } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'
import type { ProjectInfo, ShellKind } from '@shared/types'

interface TabMeta {
  id: string
  title: string
  projectPath: string
  shell: ShellKind
  autoRunOpenCode: boolean
}

// One xterm instance per tab. The PTY is created *after* the terminal is fitted,
// so it starts at the exact display size (fixes top-anchored/dead-space TUI bugs).
function TabTerminal({
  tab,
  active,
  onExit
}: {
  tab: TabMeta
  active: boolean
  onExit: () => void
}): React.JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null)
  const termRef = useRef<Terminal | null>(null)
  const fitRef = useRef<FitAddon | null>(null)
  const ptyIdRef = useRef<string | null>(null)
  const activeRef = useRef(active)
  activeRef.current = active

  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    const term = new Terminal({
      convertEol: false,
      cursorBlink: true,
      smoothScrollDuration: 0,
      fontFamily: '"Cascadia Mono", Consolas, "Courier New", monospace',
      fontSize: 14,
      lineHeight: 1.0,
      letterSpacing: 0,
      scrollback: 5000,
      theme: {
        background: '#080808',
        foreground: '#d4d4d4',
        cursor:
          getComputedStyle(document.documentElement).getPropertyValue('--color-lcars-amber').trim() ||
          '#f5a623',
        selectionBackground: '#264f78'
      }
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.open(el)
    termRef.current = term
    fitRef.current = fit
    fit.fit()

    // Wire I/O now; the ptyId is filled in once the PTY is created below.
    const offInput = term.onData((data) => {
      if (ptyIdRef.current) window.api.terminal.write(ptyIdRef.current, data)
    })
    const offData = window.api.terminal.onData(({ id, data }) => {
      if (id === ptyIdRef.current) term.write(data)
    })
    const offExit = window.api.terminal.onExit(({ id }) => {
      if (id === ptyIdRef.current) onExit()
    })

    // Create the PTY at the already-fitted size.
    window.api.terminal
      .create({
        cwd: tab.projectPath,
        shell: tab.shell,
        autoRunOpenCode: tab.autoRunOpenCode,
        cols: term.cols,
        rows: term.rows
      })
      .then((id) => {
        ptyIdRef.current = id
      })
      .catch(() => {
        /* PTY failed to spawn; tab stays empty */
      })

    let lastCols = -1
    let lastRows = -1
    let resizeTimer: ReturnType<typeof setTimeout> | null = null

    const refit = (): void => {
      if (!activeRef.current) return
      fit.fit()
      const { cols, rows } = term
      if (cols === lastCols && rows === lastRows) return
      lastCols = cols
      lastRows = rows
      if (resizeTimer) clearTimeout(resizeTimer)
      resizeTimer = setTimeout(() => {
        if (ptyIdRef.current) window.api.terminal.resize(ptyIdRef.current, cols, rows)
      }, 100)
    }
    window.addEventListener('resize', refit)
    const ro = new ResizeObserver(refit)
    ro.observe(el)

    return () => {
      offInput.dispose()
      offData()
      offExit()
      window.removeEventListener('resize', refit)
      ro.disconnect()
      if (resizeTimer) clearTimeout(resizeTimer)
      if (ptyIdRef.current) window.api.terminal.kill(ptyIdRef.current)
      term.dispose()
      termRef.current = null
      fitRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab.id])

  useEffect(() => {
    if (!active) return
    const term = termRef.current
    const fit = fitRef.current
    if (term && fit) {
      fit.fit()
      if (ptyIdRef.current) window.api.terminal.resize(ptyIdRef.current, term.cols, term.rows)
    }
  }, [active, tab.id])

  return <div ref={containerRef} className={active ? 'absolute inset-0' : 'hidden'} />
}

export default function TerminalPane({ project }: { project: ProjectInfo | null }): React.JSX.Element {
  const [tabs, setTabs] = useState<TabMeta[]>([])
  const [activeTabId, setActiveTabId] = useState<string | null>(null)
  const [autoOpenCode, setAutoOpenCode] = useState(true)
  const [shell, setShell] = useState<ShellKind>('powershell')

  const tabsRef = useRef<TabMeta[]>([])
  const activeRef = useRef<string | null>(null)
  const shellRef = useRef(shell)
  const autoRef = useRef(autoOpenCode)
  const idCounter = useRef(0)

  tabsRef.current = tabs
  activeRef.current = activeTabId
  shellRef.current = shell
  autoRef.current = autoOpenCode

  const openProject = (p: ProjectInfo): void => {
    const existing = tabsRef.current.find((t) => t.projectPath === p.path)
    if (existing) {
      activeRef.current = existing.id
      setActiveTabId(existing.id)
      return
    }
    const tab: TabMeta = {
      id: `tab-${++idCounter.current}`,
      title: p.name,
      projectPath: p.path,
      shell: shellRef.current,
      autoRunOpenCode: autoRef.current
    }
    tabsRef.current = [...tabsRef.current, tab]
    setTabs(tabsRef.current)
    activeRef.current = tab.id
    setActiveTabId(tab.id)
  }

  useEffect(() => {
    if (project) openProject(project)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project])

  const removeTab = (id: string): void => {
    const next = tabsRef.current.filter((t) => t.id !== id)
    tabsRef.current = next
    setTabs(next)
    if (activeRef.current === id) {
      const newActive = next.length > 0 ? next[next.length - 1].id : null
      activeRef.current = newActive
      setActiveTabId(newActive)
    }
  }

  const currentPath = project?.path ?? null
  const visibleTabs = tabs.filter((t) => t.projectPath === currentPath)

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-terminal">
      <div className="flex h-[45px] items-stretch justify-between border-b border-line bg-panel pr-3">
        <div className="flex min-w-0 items-stretch">
          {visibleTabs.map((t) => (
            <div
              key={t.id}
              onClick={() => {
                activeRef.current = t.id
                setActiveTabId(t.id)
              }}
              className={`relative flex cursor-pointer select-none items-center gap-[9px] border-r border-line px-[15px] text-[12.5px] ${
                t.id === activeTabId ? 'bg-terminal text-ink' : 'text-ink-3 hover:bg-hover'
              }`}
            >
              {t.id === activeTabId && (
                <span className="absolute left-3 right-3 top-0 h-[2px] rounded-b-[3px] bg-lcars-amber" />
              )}
              <span className="h-1.5 w-1.5 rounded-full bg-lcars-teal" />
              <span className="truncate">{t.title}</span>
              <span
                onClick={(e) => {
                  e.stopPropagation()
                  removeTab(t.id)
                }}
                className="rounded px-0.5 text-sm leading-none text-ink-3 hover:bg-line hover:text-ink"
              >
                ×
              </span>
            </div>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <select
            value={shell}
            onChange={(e) => setShell(e.target.value as ShellKind)}
            className="rounded-md border border-line bg-elevated px-2.5 py-1 font-mono text-[11px] text-ink-2 outline-none focus:border-line-strong"
          >
            <option value="powershell">PowerShell</option>
            <option value="cmd">Command Prompt</option>
          </select>
          <label className="flex cursor-pointer select-none items-center gap-[7px] text-[11.5px] text-ink-2">
            <input
              type="checkbox"
              checked={autoOpenCode}
              onChange={(e) => setAutoOpenCode(e.target.checked)}
              className="h-[13px] w-[13px] accent-lcars-amber"
            />
            auto-run opencode
          </label>
        </div>
      </div>

      <div className="relative min-h-0 flex-1 bg-terminal">
        {tabs.map((t) => (
          <TabTerminal
            key={t.id}
            tab={t}
            active={t.projectPath === currentPath && t.id === activeTabId}
            onExit={() => removeTab(t.id)}
          />
        ))}
      </div>
    </div>
  )
}
