// Read-aloud using the voices built into the reader's device (free, works offline on most devices).
// Prefers Indian English voices, e.g. Microsoft Neerja/Prabhat (Edge), Heera/Ravi (Windows),
// Google English (India) on Android, and Indian English voices on Apple devices.

export type VoiceOption = { id: string; label: string; voice: SpeechSynthesisVoice; indian: boolean; gender: 'female' | 'male' | 'unknown' }

const FEMALE = /neerja|heera|swara|kalpana|aditi|raveena|veena|lekha|ananya|female|woman/i
const MALE = /prabhat|ravi|madhur|hemant|rishi|male|man\b/i

export const ttsSupported = () => typeof window !== 'undefined' && 'speechSynthesis' in window

function isIndian(v: SpeechSynthesisVoice) {
  return /-IN$/i.test(v.lang) || /india|hindi|neerja|prabhat|heera|swara|madhur|ravi\b/i.test(v.name)
}

function gender(v: SpeechSynthesisVoice): VoiceOption['gender'] {
  if (FEMALE.test(v.name)) return 'female'
  if (MALE.test(v.name)) return 'male'
  return 'unknown'
}

/** Waits for the device's voice list (it loads asynchronously in most browsers). */
export function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  if (!ttsSupported()) return Promise.resolve([])
  const now = speechSynthesis.getVoices()
  if (now.length) return Promise.resolve(now)
  return new Promise((resolve) => {
    const done = () => resolve(speechSynthesis.getVoices())
    speechSynthesis.addEventListener('voiceschanged', done, { once: true })
    setTimeout(done, 1500)
  })
}

/** Voices for the picker: Indian voices first (female, then male), then other English voices. */
export async function voiceOptions(): Promise<VoiceOption[]> {
  const all = await loadVoices()
  const english = all.filter((v) => /^en/i.test(v.lang) || /^hi/i.test(v.lang))
  const opts = english.map((v) => {
    const indian = isIndian(v)
    const g = gender(v)
    const quality = /natural|online|neural|enhanced|premium/i.test(v.name) ? ' (natural)' : ''
    const who = g === 'female' ? 'Female' : g === 'male' ? 'Male' : ''
    const short = v.name.replace(/^(Microsoft|Google|Apple)\s+/i, '').replace(/\s*\(.*$/, '').replace(/\s+Online.*$/i, '').trim()
    const label = indian ? `Indian ${who ? `${who.toLowerCase()} · ` : ''}${short}${quality}` : `${short} · ${v.lang}${quality}`
    return { id: v.voiceURI || v.name, label, voice: v, indian, gender: g }
  })
  const rank = (o: VoiceOption) =>
    (o.indian ? 0 : 10) + (o.gender === 'female' ? 0 : o.gender === 'male' ? 1 : 2) + (/natural/.test(o.label) ? 0 : 0.5) + (/^hi/i.test(o.voice.lang) ? 3 : 0)
  return opts.sort((a, b) => rank(a) - rank(b))
}

export type Chunk = { text: string; start: number; end: number }

/**
 * Splits page text into sentence-sized pieces (browsers cut off very long utterances),
 * keeping each piece's position in the page text so it can be highlighted.
 */
export function chunkText(text: string, max = 220): Chunk[] {
  const out: Chunk[] = []
  const push = (start: number, end: number) => {
    while (start < end && text[start] === ' ') start++
    while (end > start && text[end - 1] === ' ') end--
    if (end > start) out.push({ text: text.slice(start, end), start, end })
  }
  const re = /[^.!?।]+[.!?।]+["')\]’”]*\s*|[^.!?।]+$/g
  let curStart = -1
  let curEnd = -1
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    const s = m.index
    const e = s + m[0].length
    if (e - s > max) {
      if (curStart >= 0) { push(curStart, curEnd); curStart = -1 }
      // Very long sentence: split at spaces.
      let p = s
      while (p < e) {
        let q = Math.min(p + max, e)
        if (q < e) {
          const sp = text.lastIndexOf(' ', q)
          if (sp > p) q = sp
        }
        push(p, q)
        p = q
      }
      continue
    }
    // One sentence per piece, so the highlight follows sentence by sentence.
    // Only very short fragments (headings, "Yes.") are joined to the next sentence.
    if (curStart < 0) { curStart = s; curEnd = e }
    else if (curEnd - curStart >= 40 || e - curStart > max) { push(curStart, curEnd); curStart = s; curEnd = e }
    else curEnd = e
  }
  if (curStart >= 0) push(curStart, curEnd)
  return out
}

/** Joins words split across lines ("manage- ment" → "management") for speech, keeping a map back to the original. */
function forSpeech(s: string) {
  let said = ''
  const map: number[] = []
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '-' && s[i + 1] === ' ' && /[a-z]/.test(s[i + 2] ?? '')) { i++; continue }
    said += s[i]
    map.push(i)
  }
  return { said, map }
}

export type SpeakEvents = {
  voice?: SpeechSynthesisVoice
  rate: number
  onDone: () => void
  onError?: (msg: string) => void
  /** A piece starts being read. */
  onChunk?: (chunk: Chunk) => void
  /** A word starts being read (only on voices that report word positions). Offsets are in page text. */
  onWord?: (chunk: Chunk, start: number, end: number) => void
}

/**
 * Speaks the pieces in order. Returns a function that stops it.
 * onDone fires only when every piece finished naturally (not when stopped).
 */
export function speakChunks(chunks: Chunk[], opts: SpeakEvents) {
  let i = 0
  let stopped = false
  const next = () => {
    if (stopped) return
    if (i >= chunks.length) return opts.onDone()
    const chunk = chunks[i++]
    const { said, map } = forSpeech(chunk.text)
    const u = new SpeechSynthesisUtterance(said)
    if (opts.voice) {
      u.voice = opts.voice
      u.lang = opts.voice.lang
    } else u.lang = 'en-IN'
    u.rate = opts.rate
    u.onstart = () => { if (!stopped) opts.onChunk?.(chunk) }
    u.onboundary = (e) => {
      if (stopped || (e.name && e.name !== 'word')) return
      const from = e.charIndex
      const len = e.charLength || (said.slice(from).match(/^\S+/)?.[0].length ?? 0)
      if (!len || from >= map.length) return
      const a = chunk.start + map[from]
      const b = chunk.start + map[Math.min(from + len - 1, map.length - 1)] + 1
      opts.onWord?.(chunk, a, b)
    }
    u.onend = () => next()
    u.onerror = (e) => {
      if (stopped || e.error === 'interrupted' || e.error === 'canceled') return
      opts.onError?.('Your device could not play this voice. Try another voice.')
    }
    speechSynthesis.speak(u)
  }
  speechSynthesis.cancel()
  next()
  return () => {
    stopped = true
    speechSynthesis.cancel()
  }
}

/** Keeps a phone screen on while listening (where supported). */
export async function keepAwake(): Promise<() => void> {
  try {
    const lock = await (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request('screen')
    return () => { lock?.release().catch(() => {}) }
  } catch {
    return () => {}
  }
}
