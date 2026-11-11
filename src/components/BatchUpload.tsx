import { useRef, useState, type DragEvent } from 'react'
import { api, MAX_FILE_MB, type Genre } from '../lib/api'
import { fmtSize, formatFromFilename, titleFromFilename } from '../lib/format'
import { useAuth } from '../lib/auth'
import { X, UploadCloud } from 'lucide-react'

type Item = {
  key: string
  file: File
  title: string
  author: string
  genre: string
  status: 'ready' | 'uploading' | 'done' | 'error'
  error?: string
}

export default function BatchUpload({ genres, onClose, onDone }: { genres: Genre[]; onClose: () => void; onDone: () => void }) {
  const { user, isOwner } = useAuth()
  const [items, setItems] = useState<Item[]>([])
  const [batchGenre, setBatchGenre] = useState('other')
  const [toLibrary, setToLibrary] = useState(false)
  const [busy, setBusy] = useState(false)
  const [over, setOver] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  function add(files: FileList | File[]) {
    const next: Item[] = []
    for (const f of Array.from(files)) {
      const fmt = formatFromFilename(f.name)
      const base = { key: `${f.name}-${f.size}-${f.lastModified}`, file: f, title: titleFromFilename(f.name), author: '', genre: batchGenre }
      if (!fmt) next.push({ ...base, status: 'error', error: 'Only PDF and EPUB files are supported' })
      else if (f.size > MAX_FILE_MB * 1024 * 1024) next.push({ ...base, status: 'error', error: `Larger than ${MAX_FILE_MB} MB` })
      else next.push({ ...base, status: 'ready' })
    }
    setItems((prev) => [...prev, ...next.filter((n) => !prev.some((p) => p.key === n.key))])
  }

  function update(key: string, patch: Partial<Item>) {
    setItems((prev) => prev.map((i) => (i.key === key ? { ...i, ...patch } : i)))
  }

  function applyGenreToAll(g: string) {
    setBatchGenre(g)
    setItems((prev) => prev.map((i) => (i.status === 'ready' ? { ...i, genre: g } : i)))
  }

  async function uploadAll() {
    if (!user) return
    setBusy(true)
    for (const item of items) {
      if (item.status !== 'ready') continue
      update(item.key, { status: 'uploading' })
      try {
        const { book } = await api.upload(item.file, {
          title: item.title.trim() || titleFromFilename(item.file.name),
          author: item.author.trim(),
          genre: item.genre,
          library: isOwner && toLibrary,
        })
        // Make the cover from the local file straight away (no download needed).
        try {
          const { coverFromFile } = await import('../lib/covers')
          const cover = await coverFromFile(item.file, book.format)
          if (cover) await api.uploadCover(book.id, cover)
        } catch { /* the book still uploads; it just keeps a colour cover */ }
        // Prepare the text for AI summaries and "Ask the book".
        try {
          const { prepareTextFromFile } = await import('../lib/booktext')
          await prepareTextFromFile(book.id, item.file, book.format)
        } catch { /* prepared later from the library */ }
        update(item.key, { status: 'done' })
      } catch (e) {
        update(item.key, { status: 'error', error: e instanceof Error ? e.message : 'Upload failed' })
      }
    }
    setBusy(false)
    onDone()
  }

  const ready = items.filter((i) => i.status === 'ready').length
  const done = items.filter((i) => i.status === 'done').length

  function onDrop(e: DragEvent) {
    e.preventDefault()
    setOver(false)
    if (e.dataTransfer.files.length) add(e.dataTransfer.files)
  }

  return (
    <div className="modal-backdrop" onClick={() => !busy && onClose()}>
      <div className="modal wide" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Upload books">
        <div className="modal-head">
          <h2>Upload books</h2>
          <button className="icon-btn" onClick={onClose} disabled={busy} aria-label="Close"><X size={18} /></button>
        </div>

        <div
          className={`dropzone ${over ? 'over' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setOver(true) }}
          onDragLeave={() => setOver(false)}
          onDrop={onDrop}
          onClick={() => input.current?.click()}
        >
          <UploadCloud className="drop-icon" />
          <strong>Drop PDF or EPUB files here</strong>
          <span className="muted">or tap to choose several at once · up to {MAX_FILE_MB} MB each</span>
          <input ref={input} type="file" accept=".pdf,.epub,application/pdf,application/epub+zip" multiple hidden onChange={(e) => e.target.files && add(e.target.files)} />
        </div>

        {items.length > 0 && (
          <>
            <div className="row between wrap gap-s batch-bar">
              <label className="inline">Genre for all
                <select value={batchGenre} onChange={(e) => applyGenreToAll(e.target.value)}>
                  {genres.map((g) => <option key={g.slug} value={g.slug}>{g.name}</option>)}
                </select>
              </label>
              {isOwner && (
                <label className="check inline">
                  <input type="checkbox" checked={toLibrary} onChange={(e) => setToLibrary(e.target.checked)} />
                  <span>Add to the shared library (visible to all users). Only public-domain or openly licensed books, or ones you have permission to share.</span>
                </label>
              )}
            </div>
            <ul className="upload-list">
              {items.map((i) => (
                <li key={i.key} className={`upload-item ${i.status}`}>
                  <div className="upload-fields">
                    <input value={i.title} onChange={(e) => update(i.key, { title: e.target.value })} disabled={i.status !== 'ready'} aria-label="Title" />
                    <input value={i.author} placeholder="Author (optional)" onChange={(e) => update(i.key, { author: e.target.value })} disabled={i.status !== 'ready'} aria-label="Author" />
                    <select value={i.genre} onChange={(e) => update(i.key, { genre: e.target.value })} disabled={i.status !== 'ready'} aria-label="Genre">
                      {genres.map((g) => <option key={g.slug} value={g.slug}>{g.name}</option>)}
                    </select>
                  </div>
                  <div className="upload-meta">
                    <span className="muted">{i.file.name} · {fmtSize(i.file.size)}</span>
                    <span className={`status ${i.status}`}>
                      {i.status === 'ready' && 'Ready'}
                      {i.status === 'uploading' && 'Uploading…'}
                      {i.status === 'done' && 'Added ✓'}
                      {i.status === 'error' && i.error}
                    </span>
                    {i.status !== 'uploading' && i.status !== 'done' && (
                      <button className="link" onClick={() => setItems((p) => p.filter((x) => x.key !== i.key))} disabled={busy}>Remove</button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}

        <p className="fineprint">Upload only books you own or have the right to use. Your uploads stay private to your account.</p>

        <div className="row end gap-s">
          {done > 0 && !busy && <button className="btn" onClick={onClose}>Done</button>}
          <button className="btn primary" onClick={uploadAll} disabled={busy || ready === 0}>
            {busy ? 'Uploading…' : `Upload ${ready || ''} book${ready === 1 ? '' : 's'}`}
          </button>
        </div>
      </div>
    </div>
  )
}
