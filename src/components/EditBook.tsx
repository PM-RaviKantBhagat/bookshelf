import { useState } from 'react'
import { supabase, type Book, type Genre } from '../lib/supabase'
import { useAuth } from '../lib/auth'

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
    const patch: Partial<Book> = { title: title.trim() || book.title, author: author.trim() || null, genre }
    if (isOwner) patch.is_library = lib
    const { error } = await supabase.from('shelf_books').update(patch).eq('id', book.id)
    setBusy(false)
    if (error) return setErr(error.message)
    onSaved()
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Edit book">
        <div className="modal-head">
          <h2>Edit book</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <label>Title<input value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <label>Author<input value={author} onChange={(e) => setAuthor(e.target.value)} /></label>
        <label>Genre
          <select value={genre} onChange={(e) => setGenre(e.target.value)}>
            {genres.map((g) => <option key={g.slug} value={g.slug}>{g.name}</option>)}
          </select>
        </label>
        {isOwner && (
          <label className="check">
            <input type="checkbox" checked={lib} onChange={(e) => setLib(e.target.checked)} />
            <span>Show in the shared library for all users</span>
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
