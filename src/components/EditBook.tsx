import { useState } from 'react'
import { api, type Book, type Genre } from '../lib/api'
import { useAuth } from '../lib/auth'
import { X } from 'lucide-react'

export default function EditBook({ book, genres, onClose, onSaved }: { book: Book; genres: Genre[]; onClose: () => void; onSaved: () => void }) {
  const { isOwner } = useAuth()
  const [title, setTitle] = useState(book.title)
  const [author, setAuthor] = useState(book.author ?? '')
  const [genre, setGenre] = useState(book.genre)
  const [lib, setLib] = useState(book.is_library)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  async function save() {
    setBusy(true)
    try {
      await api.updateBook(book.id, { title: title.trim() || book.title, author: author.trim() || null, genre, ...(isOwner ? { is_library: lib } : {}) })
      onSaved()
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Edit book">
        <div className="modal-head">
          <h2>Edit book</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        <label>Title<input value={title} maxLength={300} onChange={(e) => setTitle(e.target.value)} /></label>
        <label>Author<input value={author} maxLength={200} onChange={(e) => setAuthor(e.target.value)} /></label>
        <label>Genre
          <select value={genre} onChange={(e) => setGenre(e.target.value)}>
            {genres.map((g) => <option key={g.slug} value={g.slug}>{g.name}</option>)}
          </select>
        </label>
        {isOwner && (
          <label className="check">
            <input type="checkbox" checked={lib} onChange={(e) => setLib(e.target.checked)} />
            <span>Show in the shared library for all users. Only for public-domain or openly licensed books, or ones you have permission to share.</span>
          </label>
        )}
        {err && <p className="error">{err}</p>}
        <div className="row end gap-s">
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" onClick={save} disabled={busy}>Save</button>
        </div>
      </div>
    </div>
  )
}
