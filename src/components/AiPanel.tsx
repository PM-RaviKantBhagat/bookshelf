import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { MessageCircleQuestion, Send, Sparkles, X } from 'lucide-react'
import { api, type Book, type Summary } from '../lib/api'

type Tab = 'summary' | 'ask'
type QA = { q: string; a: string; sources?: { label: string; snippet: string }[]; error?: boolean }

/** Turns "(p. 12)" references into buttons that jump to that page (PDF only). */
function withPageLinks(text: string, onPage?: (page: string) => void): ReactNode[] {
  if (!onPage) return [text]
  const parts: ReactNode[] = []
  const re = /\(?p(?:age|\.)\s?(\d{1,4})\)?/gi
  let last = 0
  let m: RegExpExecArray | null
  let k = 0
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index))
    const page = m[1]
    parts.push(<button key={k++} className="page-ref" onClick={() => onPage(page)} title={`Go to page ${page}`}>p. {page}</button>)
    last = m.index + m[0].length
  }
  if (last < text.length) parts.push(text.slice(last))
  return parts
}

/** Renders AI text: "Heading:" lines in bold, "- " lines as bullets. */
function Rich({ text, onPage }: { text: string; onPage?: (page: string) => void }) {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean)
  const out: ReactNode[] = []
  let bullets: string[] = []
  const flush = () => {
    if (bullets.length) out.push(<ul key={out.length}>{bullets.map((b, i) => <li key={i}>{withPageLinks(b, onPage)}</li>)}</ul>)
    bullets = []
  }
  for (const l of lines) {
    if (/^[-*•]\s+/.test(l) || /^\d+[.)]\s+/.test(l)) { bullets.push(l.replace(/^[-*•]\s+|^\d+[.)]\s+/, '').replace(/\*\*/g, '')); continue }
    flush()
    const h = l.replace(/\*\*/g, '').match(/^([A-Z][^:]{2,40}):\s*(.*)$/)
    if (h) out.push(<p key={out.length}><strong>{h[1]}:</strong> {withPageLinks(h[2], onPage)}</p>)
    else out.push(<p key={out.length}>{withPageLinks(l.replace(/\*\*/g, ''), onPage)}</p>)
  }
  flush()
  return <div className="ai-rich">{out}</div>
}

export default function AiPanel({ book, onPage, onClose }: { book: Book; onPage?: (page: string) => void; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('summary')
  const [summary, setSummary] = useState<Summary | null>(null)
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')
  const [chat, setChat] = useState<QA[]>([])
  const [q, setQ] = useState('')
  const [asking, setAsking] = useState(false)
  const stopRef = useRef(false)
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    stopRef.current = false
    api.summary(book.id).then(setSummary).catch((e) => setError(e.message))
    return () => { stopRef.current = true }
  }, [book.id])

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [chat, asking])

  async function makeSummary() {
    setWorking(true)
    setError('')
    try {
      let s = await api.summaryStep(book.id)
      setSummary(s)
      while (s.status !== 'ready' && !stopRef.current) {
        s = await api.summaryStep(book.id)
        setSummary(s)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not make the summary.')
    } finally {
      setWorking(false)
    }
  }

  async function submit(e?: FormEvent, preset?: string) {
    e?.preventDefault()
    const question = (preset ?? q).trim()
    if (!question || asking) return
    setQ('')
    setAsking(true)
    const history = chat.filter((c) => !c.error).slice(-3).map((c) => ({ q: c.q, a: c.a }))
    try {
      const res = await api.ask(book.id, question, history)
      setChat((c) => [...c, { q: question, a: res.answer, sources: res.sources }])
    } catch (err) {
      setChat((c) => [...c, { q: question, a: err instanceof Error ? err.message : 'Something went wrong.', error: true }])
    } finally {
      setAsking(false)
    }
  }

  const status = summary?.text_status ?? book.text_status
  const notReady = status === 'none' || status === 'processing'
  const noText = status === 'empty'

  return (
    <aside className="bookmarks ai-panel" aria-label="AI summary and questions">
      <div className="row between">
        <div className="tabs ai-tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'summary'} className={tab === 'summary' ? 'active' : ''} onClick={() => setTab('summary')}><Sparkles size={15} /> Summary</button>
          <button role="tab" aria-selected={tab === 'ask'} className={tab === 'ask' ? 'active' : ''} onClick={() => setTab('ask')}><MessageCircleQuestion size={15} /> Ask</button>
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="Close AI panel"><X size={18} /></button>
      </div>

      {noText ? (
        <p className="muted">This book has no readable text (it may be scanned images), so AI summaries and questions aren’t available for it.</p>
      ) : notReady ? (
        <p className="muted">This book is still being prepared for AI. Please check back in a little while.</p>
      ) : tab === 'summary' ? (
        <div className="ai-body">
          {!summary ? (
            <p className="muted">Loading…</p>
          ) : summary.status === 'none' && !working ? (
            <div className="ai-empty">
              <Sparkles className="ai-empty-icon" />
              <p>Get a simple summary: what the book is about, its key ideas, and a short note on each part.</p>
              <button className="btn-accent" onClick={makeSummary}><Sparkles size={17} /> Create summary</button>
              <p className="fineprint">Made once and saved, so it’s instant for everyone afterwards. AI can make mistakes.</p>
            </div>
          ) : (
            <>
              {summary.overview ? <Rich text={summary.overview} /> : (
                <p className="ai-progress"><span className="spinner" aria-hidden />
                  {summary.parts_done < summary.parts_total ? `Reading part ${summary.parts_done + 1} of ${summary.parts_total}…` : 'Writing the overview…'}
                </p>
              )}
              {summary.status === 'partial' && !working && (
                <button className="btn-primary small" onClick={makeSummary}>Continue summary</button>
              )}
              {summary.sections.length > 0 && (
                <div className="ai-sections">
                  <h3>Part by part</h3>
                  {summary.sections.map((s, i) => (
                    <details key={i} open={!summary.overview && i === summary.sections.length - 1}>
                      <summary><span className="part-no">{i + 1}</span> {s.title}</summary>
                      <ul>{s.points.map((p, j) => <li key={j}>{p}</li>)}</ul>
                    </details>
                  ))}
                </div>
              )}
              {summary.overview && <p className="fineprint">AI-generated from the book’s text. It can miss details or make mistakes.</p>}
            </>
          )}
          {error && <p className="error">{error}</p>}
        </div>
      ) : (
        <div className="ai-body ai-chat">
          {chat.length === 0 && (
            <div className="ai-empty">
              <MessageCircleQuestion className="ai-empty-icon" />
              <p>Ask anything about this book. Answers come only from the book, with page references.</p>
              <div className="suggest">
                {['What is this book about?', 'What are the main lessons?', 'Explain the hardest idea simply'].map((s) => (
                  <button key={s} className="chip" onClick={() => submit(undefined, s)}>{s}</button>
                ))}
              </div>
            </div>
          )}
          {chat.map((c, i) => (
            <div key={i} className="qa">
              <p className="q">{c.q}</p>
              <div className={`a ${c.error ? 'err' : ''}`}>
                {c.error ? c.a : <Rich text={c.a} onPage={book.format === 'pdf' ? onPage : undefined} />}
                {!!c.sources?.length && (
                  <details className="sources">
                    <summary>From {[...new Set(c.sources.map((s) => s.label).filter(Boolean))].slice(0, 4).join(', ') || 'the book'}</summary>
                    {c.sources.map((s, j) => <p key={j}><strong>{s.label}</strong> “{s.snippet}…”</p>)}
                  </details>
                )}
              </div>
            </div>
          ))}
          {asking && <p className="ai-progress"><span className="spinner" aria-hidden /> Looking through the book…</p>}
          <div ref={endRef} />
          <form className="ask-form" onSubmit={submit}>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask a question about this book" maxLength={500} aria-label="Your question" />
            <button className="btn-accent small" disabled={asking || q.trim().length < 3} aria-label="Ask"><Send size={16} /></button>
          </form>
          <p className="fineprint">AI answers can be wrong. Check the page it points to.</p>
        </div>
      )}
    </aside>
  )
}
