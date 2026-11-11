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

/** Splits text into short pieces; browsers cut off very long utterances. */
export function chunkText(text: string, max = 220): string[] {
  const clean = text.replace(/\s+/g, ' ').replace(/-\s(?=[a-z])/g, '').trim()
  if (!clean) return []
  const sentences = clean.match(/[^.!?।]+[.!?।]+["')\]]*\s*|[^.!?।]+$/g) ?? [clean]
  const out: string[] = []
  let cur = ''
  for (const s of sentences) {
    if ((cur + s).length > max && cur) {
      out.push(cur.trim())
      cur = ''
    }
    if (s.length > max) {
      for (const part of s.match(new RegExp(`.{1,${max}}(\\s|$)`, 'g')) ?? [s]) out.push(part.trim())
    } else cur += s
  }
  if (cur.trim()) out.push(cur.trim())
  return out.filter(Boolean)
}

/**
 * Speaks a list of text pieces in order. Returns a function that stops it.
 * onDone fires only when every piece finished naturally (not when stopped).
 */
export function speakChunks(
  chunks: string[],
  opts: { voice?: SpeechSynthesisVoice; rate: number; onDone: () => void; onError?: (msg: string) => void },
) {
  let i = 0
  let stopped = false
  const next = () => {
    if (stopped) return
    if (i >= chunks.length) return opts.onDone()
    const u = new SpeechSynthesisUtterance(chunks[i++])
    if (opts.voice) {
      u.voice = opts.voice
      u.lang = opts.voice.lang
    } else u.lang = 'en-IN'
    u.rate = opts.rate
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
