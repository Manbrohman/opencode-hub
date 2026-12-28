import { useEffect, useRef, useState } from 'react'
import type { EmulatorStatus } from '@shared/types'

// Annex-B H.264: a NAL unit with type 5 is an IDR slice (key frame).
function isKeyFrame(chunk: Uint8Array): boolean {
  for (let i = 0; i + 2 < chunk.length; i++) {
    if (chunk[i] === 0 && chunk[i + 1] === 0 && chunk[i + 2] === 1) {
      const payload = i + 3
      if (payload < chunk.length && (chunk[payload] & 0x1f) === 5) return true
      i = payload - 1
    }
  }
  return false
}

function ScreenView({
  device,
  onInfo
}: {
  device: string
  onInfo?: (size: { width: number; height: number } | null) => void
}): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const pressRef = useRef<{ x: number; y: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const onInfoRef = useRef(onInfo)
  onInfoRef.current = onInfo

  useEffect(() => {
    let cancelled = false
    let decoder: VideoDecoder | null = null
    let waitingKey = true
    let timestamp = 0
    const queue: Uint8Array[] = []
    const MAX_QUEUE = 120

    const drawFrame = (frame: VideoFrame): void => {
      const canvas = canvasRef.current
      if (canvas) {
        const w = frame.displayWidth || frame.codedWidth
        const h = frame.displayHeight || frame.codedHeight
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w
          canvas.height = h
        }
        canvas.getContext('2d')?.drawImage(frame, 0, 0, w, h)
      }
      frame.close()
    }

    const resetDecoder = (): void => {
      const dec = decoder
      decoder = null
      waitingKey = true
      if (dec) {
        try {
          dec.close()
        } catch {
          // already closed
        }
      }
    }

    const ensureDecoder = (codec: string, width: number, height: number): void => {
      if (decoder) return
      const dec = new VideoDecoder({
        output: drawFrame,
        error: (err) => {
          if (cancelled) return
          console.error('[emulator] video decoder error:', err.message)
          resetDecoder()
        }
      })
      try {
        dec.configure({
          codec,
          codedWidth: width,
          codedHeight: height,
          avc: { format: 'annexb' },
          optimizeForLatency: true
        } as VideoDecoderConfig)
      } catch (err) {
        console.error(
          '[emulator] video decoder configure failed:',
          err instanceof Error ? err.message : String(err)
        )
        try {
          dec.close()
        } catch {
          // ignore
        }
        return
      }
      decoder = dec
      waitingKey = true
    }

    const pump = (): void => {
      while (decoder && decoder.state === 'configured' && queue.length > 0) {
        const chunk = queue.shift()!
        const key = isKeyFrame(chunk)
        if (waitingKey) {
          if (!key) continue
          waitingKey = false
        }
        try {
          decoder.decode(
            new EncodedVideoChunk({
              type: key ? 'key' : 'delta',
              timestamp: (timestamp += 33333),
              data: chunk as unknown as BufferSource
            })
          )
        } catch (err) {
          console.error(
            '[emulator] video decode failed:',
            err instanceof Error ? err.message : String(err)
          )
          resetDecoder()
          return
        }
      }
    }

    // Subscribe before starting the stream so early access units are buffered
    // until the codec metadata resolves.
    const offFrame = window.api.emulator.onFrame((data) => {
      if (cancelled) return
      if (queue.length >= MAX_QUEUE) {
        // Decoder stalled — drop everything and resync on the next key frame.
        queue.length = 0
        waitingKey = true
      }
      queue.push(data)
      pump()
    })

    window.api.emulator
      .startStream(device)
      .then((info) => {
        if (cancelled) return
        if (!info.ok || !info.codec) {
          setError(info.message || 'Failed to start emulator stream')
          return
        }
        setError(null)
        const width = info.width ?? 0
        const height = info.height ?? 0
        onInfoRef.current?.(width > 0 && height > 0 ? { width, height } : null)
        ensureDecoder(info.codec, width || 1080, height || 2400)
        pump()
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err))
      })

    return () => {
      cancelled = true
      offFrame()
      queue.length = 0
      resetDecoder()
      window.api.emulator.stopStream()
    }
  }, [device])

  const toDevice = (e: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } => {
    const canvas = canvasRef.current
    if (!canvas) return { x: 0, y: 0 }
    const rect = canvas.getBoundingClientRect()
    const cw = canvas.width || 1
    const ch = canvas.height || 1
    // The canvas is rendered with object-contain; map into the drawn content box.
    const scale = Math.min(rect.width / cw, rect.height / ch)
    const dispW = cw * scale
    const dispH = ch * scale
    const offX = rect.left + (rect.width - dispW) / 2
    const offY = rect.top + (rect.height - dispH) / 2
    const x = Math.round(((e.clientX - offX) / dispW) * cw)
    const y = Math.round(((e.clientY - offY) / dispH) * ch)
    return {
      x: Math.max(0, Math.min(cw, x)),
      y: Math.max(0, Math.min(ch, y))
    }
  }

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    pressRef.current = toDevice(e)
    canvasRef.current?.setPointerCapture(e.pointerId)
  }

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    const start = pressRef.current
    pressRef.current = null
    if (!start) return
    const end = toDevice(e)
    const dx = Math.abs(end.x - start.x)
    const dy = Math.abs(end.y - start.y)
    if (dx < 8 && dy < 8) {
      window.api.emulator.input(device, 'tap', String(end.x), String(end.y))
    } else {
      window.api.emulator.input(
        device,
        'swipe',
        String(start.x),
        String(start.y),
        String(end.x),
        String(end.y),
        '150'
      )
    }
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLCanvasElement>): void => {
    if (e.key === 'Enter') {
      window.api.emulator.input(device, 'keyevent', '66')
    } else if (e.key === 'Backspace') {
      window.api.emulator.input(device, 'keyevent', '67')
    } else if (e.key === 'Escape') {
      window.api.emulator.input(device, 'keyevent', '4')
    } else if (e.key.length === 1) {
      const text = e.key === ' ' ? '%s' : e.key
      window.api.emulator.input(device, 'text', text)
    }
  }

  return (
    <div className="relative h-full w-full">
      <canvas
        ref={canvasRef}
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onKeyDown={onKeyDown}
        className="block h-full w-full cursor-crosshair object-contain outline-none"
        style={{ touchAction: 'none' }}
      />
      {error && (
        <div className="absolute inset-x-2 bottom-2 rounded border border-lcars-red/30 bg-void/85 px-2 py-1 text-center font-mono text-[10px] text-lcars-red">
          {error}
        </div>
      )}
    </div>
  )
}

export default function EmulatorPanel({
  projectPath
}: {
  projectPath: string | null
}): React.JSX.Element | null {
  const [status, setStatus] = useState<EmulatorStatus | null>(null)
  const [hidden, setHidden] = useState(false)
  const [launching, setLaunching] = useState(false)
  const [avd, setAvd] = useState('')
  const [screenSize, setScreenSize] = useState<{ width: number; height: number } | null>(null)

  useEffect(() => {
    setHidden(false)
    setStatus(null)
    setAvd('')
    setScreenSize(null)
    if (!projectPath) return
    window.api.emulator.status(projectPath).then(setStatus)
  }, [projectPath])

  if (hidden || !status || !status.isAndroidProject) return null

  const device = status.devices[0] ?? null

  // The phone frame is exactly the device screen: cap it at 380px wide while
  // keeping the device aspect ratio, and shrink it to fit shorter windows.
  const screenW = screenSize?.width ?? 9
  const screenH = screenSize?.height ?? 20
  const frameHeightCap = Math.round(380 * (screenH / screenW))

  const launch = async (target: string): Promise<void> => {
    setLaunching(true)
    await window.api.emulator.launch(target)
    setLaunching(false)
    if (projectPath) window.api.emulator.status(projectPath).then(setStatus)
  }

  const refresh = (): void => {
    if (projectPath) window.api.emulator.status(projectPath).then(setStatus)
  }

  return (
    <aside className="relative flex w-[520px] shrink-0 flex-col border-l border-line bg-panel">
      <div className="absolute right-0 top-0 h-1 w-[42px] rounded-bl-[4px] bg-lcars-teal" />

      <div className="flex items-center justify-between px-4 pb-2.5 pt-[15px]">
        <div className="flex items-center gap-2.5 text-[13px] font-semibold tracking-[0.08em] text-ink">
          <span className="h-[9px] w-[22px] rounded-[5px] bg-lcars-teal" />
          EMULATOR
        </div>
        <button
          onClick={() => setHidden(true)}
          className="rounded px-1.5 py-0.5 text-base leading-none text-ink-3 hover:bg-hover hover:text-ink"
        >
          ✕
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 border-b border-line-subtle px-4 pb-3">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-1 font-mono text-[10.5px] ${
            status.running
              ? 'border-lcars-green/25 bg-lcars-green/[0.07] text-lcars-green'
              : 'border-line bg-elevated text-ink-3'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${status.running ? 'bg-lcars-green' : 'bg-ink-3'}`}
            style={
              status.running
                ? { animation: 'softPulse 1.4s cubic-bezier(0.4,0,0.2,1) infinite' }
                : undefined
            }
          />
          {status.running ? 'streaming' : 'no device'}
        </span>
        {device && <span className="truncate font-mono text-[10.5px] text-ink-3">{device}</span>}
        <button onClick={refresh} className="btn btn-sm ml-auto">
          Refresh
        </button>
      </div>

      <div className="flex min-h-0 flex-1 items-center justify-center px-5 py-4">
        <div
          className="flex flex-col overflow-hidden rounded-[24px] border border-line-strong bg-terminal shadow-lg"
          style={{
            aspectRatio: `${screenW} / ${screenH}`,
            height: `min(100%, ${frameHeightCap}px)`
          }}
        >
          <div className="flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden">
            {device ? (
              <ScreenView device={device} onInfo={setScreenSize} />
            ) : status.running ? (
              <div className="flex flex-col items-center gap-3 px-6 text-center">
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-lcars-teal/25 border-t-lcars-teal" />
                <div className="text-xs text-ink-2">Waiting for device…</div>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-3 px-6 text-center">
                <div className="font-mono text-2xl text-ink-4">📱</div>
                <div className="text-xs text-ink-2">No device connected</div>
                <div className="font-mono text-[10px] text-ink-3">Launch an emulator to get started</div>
                {status.avds.length > 0 ? (
                  <div className="mt-1 flex w-full flex-col gap-1.5">
                    <select
                      value={avd}
                      onChange={(e) => setAvd(e.target.value)}
                      className="w-full rounded-md border border-line bg-elevated px-2 py-1.5 font-mono text-[11px] text-ink-2 outline-none focus:border-line-strong"
                    >
                      <option value="">Select AVD…</option>
                      {status.avds.map((a) => (
                        <option key={a} value={a}>
                          {a}
                        </option>
                      ))}
                    </select>
                    <button
                      onClick={() => avd && launch(avd)}
                      disabled={!avd || launching}
                      className="rounded-md bg-lcars-teal px-2 py-1.5 text-xs font-medium text-black transition hover:brightness-110 disabled:opacity-50"
                    >
                      {launching ? 'Launching…' : 'Launch Emulator'}
                    </button>
                  </div>
                ) : (
                  <div className="font-mono text-[10px] text-ink-4">no AVDs found</div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between border-t border-line-subtle px-4 py-2.5 font-mono text-[10px] text-ink-3">
        <span>{status.adbAvailable ? 'adb connected' : 'adb not found'}</span>
        <div className="flex gap-2.5 text-sm">
          <span className="cursor-pointer hover:text-ink" title="Power">
            ⏻
          </span>
          <span className="cursor-pointer hover:text-ink" title="Rotate">
            ⟳
          </span>
        </div>
      </div>
    </aside>
  )
}
