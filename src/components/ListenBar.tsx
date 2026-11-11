import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { Pause, Play, Square, X } from 'lucide-react'
import { chunkText, keepAwake, speakChunks, ttsSupported, voiceOptions, type VoiceOption } from '../lib/tts'
import type { ReaderHandle } from './viewTypes'

const PREFS = 'bookshelf.listen'
const RATES = [0.75, 0.9, 1, 1.15, 1.3, 1.5, 1.75, 2]

function loadPrefs(): { voiceId: string | null; rate: number } {
  try {
    return { voiceId: null, rate: 1, ...JSON.parse(localStorage.getItem(PREFS) ?? '{}') }
  } catch {
    return { voiceId: null, rate: 1 }
  }
}

/**
 * Reads the book aloud, page by page. Turning the page (by hand or automatically)
 * continues from the new page; the reading position saves as usual.
 */
export default function ListenBar({ view, location, onClose }: { view: RefObject<ReaderHandle | null>; location: string | undefined; onClose: () => void }) {
  const [voices, setVoices] = useState<VoiceOption[]>([])
  const [prefs, setPrefs] = useState(loadPrefs)
  const [playing, setPlaying] = useState(false)
  const [note, setNote] = useState('')
  const stopRef = useRef<() => void>(() => {})
  const releaseWake = useRef<() => void>(() => {})
  const emptyPages = useRef(0)
  const lastLoc = useRef<string | undefined>(undefined)

  useEffect(() => { voiceOptions().then(setVoices) }, [])
  useEffect(() => { try { localStorage.setItem(PREFS, JSON.stringify(prefs)) } catch { /* private mode */ } }, [prefs])

  const voice = voices.find((v) => v.id === prefs.voiceId) ?? voices[0]
  const hasIndian = voices.some((v) => v.indian)

  const stop = useCallback(() => {
    stopRef.current()
    stopRef.current = () => {}
    view.current?.highlight(-1, -1)
  }, [view])

  const readPage = useCallback(async () => {
    stop()
    const v = view.current
    if (!v) return
    const text = await v.getText()
    const chunks = chunkText(text)
    if (!chunks.length) {
      // Picture-only or blank page: move on, but give up if many pages in a row have no text.
      emptyPages.current++
      if (emptyPages.current > 6) {
        setPlaying(false)
        setNote('These pages have no readable text (they may be scanned images), so they can’t be read aloud.')
        return
      }
      if (v.atEnd()) { setPlaying(false); setNote('You’ve reached the end of the book.'); return }
      v.next()
      return
    }
    emptyPages.current = 0
    setNote('')
    stopRef.current = speakChunks(chunks, {
      voice: voice?.voice,
      rate: prefs.rate,
      // Live highlight: the sentence being read, plus the current word where the voice reports it.
      onChunk: (c) => view.current?.highlight(c.start, c.end),
      onWord: (c, a, b) => view.current?.highlight(c.start, c.end, a, b),
      onDone: () => {
        view.current?.highlight(-1, -1)
        if (view.current?.atEnd()) {
          setPlaying(false)
          setNote('You’ve reached the end of the book.')
        } else view.current?.next()
      },
      onError: (m) => { setPlaying(false); setNote(m) },
    })
  }, [stop, view, voice, prefs.rate])

  // Start, or continue on the new page whenever the page changes while playing.
  useEffect(() => {
    if (!playing) return
    if (location === lastLoc.current) return
    lastLoc.current = location
    const t = setTimeout(readPage, 350) // let the new page finish drawing
    return () => clearTimeout(t)
  }, [playing, location, readPage])

  // Keep the screen awake while listening; stop speaking when leaving the reader.
  useEffect(() => {
    if (!playing) { releaseWake.current(); return }
    keepAwake().then((release) => { releaseWake.current = release })
    return () => releaseWake.current()
  }, [playing])
  useEffect(() => () => { stopRef.current(); view.current?.highlight(-1, -1); releaseWake.current() }, [view])

  function toggle() {
    if (playing) {
      setPlaying(false)
      stop()
    } else {
      emptyPages.current = 0
      lastLoc.current = undefined
      setPlaying(true)
    }
  }

  function change(p: Partial<typeof prefs>) {
    setPrefs((cur) => ({ ...cur, ...p }))
    // While playing, restart the current page with the new voice or speed.
    if (playing) lastLoc.current = undefined
  }

  if (!ttsSupported()) {
    return (
      <div className="listen-bar">
        <p className="listen-note">Read-aloud isn’t supported in this browser. Try Chrome, Edge or Safari.</p>
        <button className="icon-btn" onClick={onClose} aria-label="Close read-aloud"><X size={18} /></button>
      </div>
    )
  }

  return (
    <div className="listen-bar" role="region" aria-label="Read-aloud controls">
      <button className={`listen-play ${playing ? 'on' : ''}`} onClick={toggle} aria-label={playing ? 'Pause reading' : 'Read aloud'}>
        {playing ? <Pause size={20} /> : <Play size={20} />}
      </button>
      {playing && (
        <button className="icon-btn" onClick={() => { setPlaying(false); stop() }} aria-label="Stop reading"><Square size={16} /></button>
      )}
      <label className="listen-field">
        <span className="sr-only">Voice</span>
        <select value={voice?.id ?? ''} onChange={(e) => change({ voiceId: e.target.value })} aria-label="Voice">
          {voices.length === 0 && <option value="">Default voice</option>}
          {voices.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
        </select>
      </label>
      <label className="listen-field rate">
        <span className="sr-only">Speed</span>
        <select value={prefs.rate} onChange={(e) => change({ rate: Number(e.target.value) })} aria-label="Reading speed">
          {RATES.map((r) => <option key={r} value={r}>{r}×</option>)}
        </select>
      </label>
      <button className="icon-btn" onClick={() => { setPlaying(false); stop(); onClose() }} aria-label="Close read-aloud"><X size={18} /></button>
      {(note || (voices.length > 0 && !hasIndian)) && (
        <p className="listen-note">
          {note || 'No Indian voice on this device yet. Windows: use Microsoft Edge for Neerja and Prabhat. Android: Settings → Text-to-speech → Google → install English (India).'}
        </p>
      )}
    </div>
  )
}
