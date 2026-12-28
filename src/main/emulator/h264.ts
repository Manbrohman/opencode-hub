// Minimal Annex-B H.264 helpers for the emulator screen stream: split the
// byte stream into NAL units, group them into access units, and derive the
// WebCodecs codec string from the SPS (avc1.PPCCLL).

export interface AccessUnit {
  /** Complete Annex-B access unit (4-byte start-code prefixed NAL units). */
  data: Uint8Array
  /** True when the access unit contains an IDR slice (usable to (re)start decoding). */
  key: boolean
}

const NAL_SLICE_MIN = 1
const NAL_IDR = 5
const NAL_SEI = 6
const NAL_SPS = 7
const NAL_PPS = 8
const NAL_AUD = 9

export function nalType(nal: Uint8Array): number {
  return nal.length > 0 ? nal[0] & 0x1f : 0
}

/**
 * Splits a stream of arbitrary byte chunks into H.264 NAL units (without start
 * codes). Handles start codes split across chunk boundaries.
 */
export class AnnexBParser {
  private pending: Uint8Array = new Uint8Array(0)

  push(chunk: Uint8Array): Uint8Array[] {
    const merged = new Uint8Array(this.pending.length + chunk.length)
    merged.set(this.pending, 0)
    merged.set(chunk, this.pending.length)
    this.pending = new Uint8Array(0)

    const nals: Uint8Array[] = []
    let cur = findStartCode(merged, 0)
    if (cur === -1) {
      // Keep a short tail in case a start code spans the next chunk boundary.
      if (merged.length > 3) this.pending = merged.slice(merged.length - 3)
      else this.pending = merged
      return nals
    }

    while (cur !== -1) {
      const payloadStart = cur + 3
      const next = findStartCode(merged, payloadStart)
      if (next === -1) {
        // Incomplete NAL at the end of the buffer — retain it (with start code).
        this.pending = merged.slice(cur)
        break
      }
      // Trailing zero bytes may be the leading zero of a 4-byte start code.
      let end = next
      while (end > payloadStart && merged[end - 1] === 0) end--
      if (end > payloadStart) nals.push(merged.slice(payloadStart, end))
      cur = next
    }
    return nals
  }
}

function findStartCode(buf: Uint8Array, from: number): number {
  for (let i = from; i + 2 < buf.length; i++) {
    if (buf[i] === 0 && buf[i + 1] === 0 && buf[i + 2] === 1) return i
  }
  return -1
}

/** Builds the WebCodecs/RFC 6381 codec string from an SPS NAL (payload only). */
export function codecStringFromSps(sps: Uint8Array): string | null {
  if (sps.length < 4 || nalType(sps) !== NAL_SPS) return null
  const hex = (n: number): string => n.toString(16).toUpperCase().padStart(2, '0')
  return `avc1.${hex(sps[1])}${hex(sps[2])}${hex(sps[3])}`
}

/** first_mb_in_slice == 0: the first ue(v) bit is 1, i.e. the top bit is set. */
function firstMbIsZero(nal: Uint8Array): boolean {
  return nal.length > 1 && (nal[1] & 0x80) !== 0
}

/**
 * Groups NAL units into access units (one coded picture each) suitable for
 * `VideoDecoder.decode()` with `avc: { format: 'annexb' }`.
 */
export class AccessUnitAssembler {
  private nals: Uint8Array[] = []
  private hasVcl = false
  private hasKey = false
  private hasSps = false
  private hasPps = false
  private lastSps: Uint8Array | null = null
  private lastPps: Uint8Array | null = null

  push(nal: Uint8Array): AccessUnit[] {
    const type = nalType(nal)
    if (type === NAL_SPS) this.lastSps = nal
    else if (type === NAL_PPS) this.lastPps = nal

    const out: AccessUnit[] = []
    if (this.hasVcl && startsNewAccessUnit(type, nal)) {
      const au = this.emit()
      if (au) out.push(au)
    }

    this.nals.push(nal)
    if (type >= NAL_SLICE_MIN && type <= NAL_IDR) {
      this.hasVcl = true
      if (type === NAL_IDR) this.hasKey = true
    } else if (type === NAL_SPS) {
      this.hasSps = true
    } else if (type === NAL_PPS) {
      this.hasPps = true
    }
    return out
  }

  /** Emits whatever is pending (e.g. when the stream ends). */
  flush(): AccessUnit | null {
    return this.emit()
  }

  private emit(): AccessUnit | null {
    // Parameter-set-only pending data stays pending until its picture arrives.
    if (!this.hasVcl) return null

    const nals = this.nals
    const key = this.hasKey
    const parts: Uint8Array[] = []
    if (key) {
      // Some encoders omit parameter sets on later IDR frames; prepend the
      // latest ones so the access unit is self-contained.
      if (!this.hasSps && this.lastSps) parts.push(this.lastSps)
      if (!this.hasPps && this.lastPps) parts.push(this.lastPps)
    }
    for (const n of nals) parts.push(n)

    let total = 0
    for (const p of parts) total += 4 + p.length
    const data = new Uint8Array(total)
    let off = 0
    for (const p of parts) {
      data[off++] = 0
      data[off++] = 0
      data[off++] = 0
      data[off++] = 1
      data.set(p, off)
      off += p.length
    }

    this.nals = []
    this.hasVcl = false
    this.hasKey = false
    this.hasSps = false
    this.hasPps = false
    return { data, key }
  }
}

function startsNewAccessUnit(type: number, nal: Uint8Array): boolean {
  if (type === NAL_AUD) return true
  if (type === NAL_SPS || type === NAL_PPS || type === NAL_SEI) return true
  if (type >= NAL_SLICE_MIN && type <= NAL_IDR && firstMbIsZero(nal)) return true
  return false
}
