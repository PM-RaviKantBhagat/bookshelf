import type { User } from './auth'
import { audit, clean, HttpError, istDay, json, nowIso, rateLimit, readJson, uuid, type Env } from './util'

const MAX_FILE = 50 * 1024 * 1024 // 50 MB per book
const USER_QUOTA = 1024 * 1024 * 1024 // 1 GB per user (owner unlimited)
const GLOBAL_CAP = 9.5 * 1024 * 1024 * 1024 // stay inside Cloudflare R2's free 10 GB

type BookRow = {
  id: string
  owner_id: string
  title: string
  author: string | null
  genre: string
  format: 'pdf' | 'epub'
  r2_key: string
  file_size: number
  is_library: number
  is_hidden: number
  cover_key: string | null
  text_status?: string
  created_at: string
}

const toBook = (b: BookRow) => ({
  id: b.id,
  owner_id: b.owner_id,
  title: b.title,
  author: b.author,
  genre: b.genre,
  format: b.format,
  file_size: b.file_size,
  is_library: !!b.is_library,
  is_hidden: !!b.is_hidden,
  has_cover: !!b.cover_key,
  text_status: b.text_status ?? 'none',
  created_at: b.created_at,
})

/** A user may open their own books, or shared-library books that aren't hidden. Owner sees all. */
export async function loadReadable(env: Env, user: User, id: string) {
  const b = await env.DB.prepare('SELECT * FROM books WHERE id = ?').bind(id).first<BookRow>()
  if (!b) throw new HttpError(404, 'Book not found.')
  const allowed = b.owner_id === user.id || (b.is_library && !b.is_hidden) || user.is_owner
  if (!allowed) throw new HttpError(404, 'Book not found.')
  return b
}

/** Only the owner manages books (add, edit, delete, covers). Readers can only read. */
export async function loadOwnBook(env: Env, user: User, id: string) {
  if (!user.is_owner) throw new HttpError(403, 'Only the owner can change books. To suggest a book, email the owner.')
  const b = await env.DB.prepare('SELECT * FROM books WHERE id = ?').bind(id).first<BookRow>()
  if (!b) throw new HttpError(404, 'Book not found.')
  return b
}

/** Identify the real file type from its first bytes, ignoring the file name. */
function sniffFormat(bytes: Uint8Array): 'pdf' | 'epub' | null {
  const ascii = (from: number, len: number) => String.fromCharCode(...bytes.slice(from, from + len))
  if (ascii(0, 5) === '%PDF-') return 'pdf'
  // EPUB = ZIP whose first entry is an uncompressed "mimetype" file saying application/epub+zip
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) {
    const head = ascii(30, 60)
    if (head.startsWith('mimetypeapplication/epub+zip')) return 'epub'
  }
  return null
}

export async function listGenres(env: Env) {
  const { results } = await env.DB.prepare('SELECT slug, name, sort FROM genres ORDER BY sort').all()
  return json({ genres: results })
}

export async function listBooks(env: Env, user: User) {
  const [books, progress] = await Promise.all([
    env.DB.prepare(
      'SELECT * FROM books WHERE owner_id = ?1 OR (is_library = 1 AND is_hidden = 0) ORDER BY created_at DESC LIMIT 2000',
    ).bind(user.id).all<BookRow>(),
    env.DB.prepare('SELECT book_id, location, pct, updated_at FROM progress WHERE user_id = ?').bind(user.id).all(),
  ])
  return json({ books: books.results.map(toBook), progress: progress.results })
}

export async function getBook(env: Env, user: User, id: string) {
  const b = await loadReadable(env, user, id)
  const [p, bm, r] = await Promise.all([
    env.DB.prepare('SELECT location, pct, updated_at FROM progress WHERE user_id = ? AND book_id = ?').bind(user.id, id).first(),
    env.DB.prepare('SELECT id, book_id, location, pct, label, created_at FROM bookmarks WHERE user_id = ? AND book_id = ? ORDER BY created_at DESC LIMIT 500')
      .bind(user.id, id).all(),
    env.DB.prepare('SELECT liked, rating FROM reactions WHERE user_id = ? AND book_id = ?').bind(user.id, id).first<{ liked: number | null; rating: number | null }>(),
  ])
  return json({
    book: toBook(b),
    progress: p,
    bookmarks: bm.results,
    reaction: { liked: r?.liked === null || r?.liked === undefined ? null : !!r.liked, rating: r?.rating ?? null },
  })
}

export async function uploadBook(env: Env, req: Request, user: User, url: URL) {
  // Uploads are owner-only: keeps storage inside the free limit and every book reviewed.
  if (!user.is_owner) throw new HttpError(403, 'Only the owner can add books. To suggest a book, email the owner.')
  const declared = Number(req.headers.get('Content-Length') ?? 0)
  if (declared > MAX_FILE) throw new HttpError(413, 'Each book must be 50 MB or smaller.')

  const title = clean(url.searchParams.get('title'), 300)
  const author = clean(url.searchParams.get('author'), 200)
  const genreIn = clean(url.searchParams.get('genre'), 40) ?? 'other'
  const toLibrary = url.searchParams.get('library') === '1' && !!user.is_owner
  if (!title) throw new HttpError(400, 'Please give the book a title.')
  const genre = (await env.DB.prepare('SELECT slug FROM genres WHERE slug = ?').bind(genreIn).first()) ? genreIn : 'other'

  const buf = await req.arrayBuffer()
  if (buf.byteLength === 0) throw new HttpError(400, 'The file is empty.')
  if (buf.byteLength > MAX_FILE) throw new HttpError(413, 'Each book must be 50 MB or smaller.')
  const format = sniffFormat(new Uint8Array(buf.slice(0, 128)))
  if (!format) throw new HttpError(415, 'This file is not a valid PDF or EPUB.')

  const totals = await env.DB.prepare(
    'SELECT COALESCE(SUM(file_size),0) AS total, COALESCE(SUM(CASE WHEN owner_id = ? THEN file_size ELSE 0 END),0) AS mine FROM books',
  ).bind(user.id).first<{ total: number; mine: number }>()
  if ((totals?.total ?? 0) + buf.byteLength > GLOBAL_CAP) throw new HttpError(507, 'Bookshelf storage is full right now. Please try again later.')
  if (!user.is_owner && (totals?.mine ?? 0) + buf.byteLength > USER_QUOTA) {
    throw new HttpError(507, 'You have reached your 1 GB storage limit. Delete a book to make room.')
  }

  const id = uuid()
  const key = `${user.id}/${id}.${format}`
  await env.BOOKS.put(key, buf, {
    httpMetadata: { contentType: format === 'pdf' ? 'application/pdf' : 'application/epub+zip' },
  })
  try {
    await env.DB.prepare(
      `INSERT INTO books (id, owner_id, title, author, genre, format, r2_key, file_size, is_library, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(id, user.id, title, author, genre, format, key, buf.byteLength, toLibrary ? 1 : 0, nowIso()).run()
  } catch (e) {
    await env.BOOKS.delete(key)
    throw e
  }
  const b = await env.DB.prepare('SELECT * FROM books WHERE id = ?').bind(id).first<BookRow>()
  return json({ book: toBook(b!) }, 201)
}

export async function updateBook(env: Env, req: Request, user: User, id: string) {
  const b = await loadOwnBook(env, user, id)
  const body = await readJson<Record<string, unknown>>(req)
  const title = clean(body.title, 300) ?? b.title
  const author = body.author === undefined ? b.author : clean(body.author, 200)
  let genre = clean(body.genre, 40) ?? b.genre
  if (!(await env.DB.prepare('SELECT 1 FROM genres WHERE slug = ?').bind(genre).first())) genre = b.genre
  const isLibrary = user.is_owner && typeof body.is_library === 'boolean' ? (body.is_library ? 1 : 0) : b.is_library
  await env.DB.prepare('UPDATE books SET title = ?, author = ?, genre = ?, is_library = ? WHERE id = ?')
    .bind(title, author, genre, isLibrary, id).run()
  if (isLibrary !== b.is_library) await audit(env, user.id, isLibrary ? 'library.add' : 'library.remove', id)
  return json({ ok: true })
}

export async function deleteBook(env: Env, user: User, id: string) {
  const b = await loadOwnBook(env, user, id)
  await env.BOOKS.delete(b.cover_key ? [b.r2_key, b.cover_key] : [b.r2_key])
  await env.DB.batch([
    env.DB.prepare('DELETE FROM chunk_fts WHERE book_id = ?').bind(id),
    env.DB.prepare('DELETE FROM books WHERE id = ?').bind(id),
  ])
  if (b.owner_id !== user.id) await audit(env, user.id, 'book.delete', id)
  return json({ ok: true })
}

/** Serves the book file. Supports partial (Range) requests so a PDF's first page loads quickly. */
export async function bookFile(env: Env, req: Request, user: User, id: string) {
  const b = await loadReadable(env, user, id)
  const type = b.format === 'pdf' ? 'application/pdf' : 'application/epub+zip'
  const base = {
    'Content-Type': type,
    'Accept-Ranges': 'bytes',
    'Content-Disposition': 'inline',
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox",
  }
  if (req.method === 'HEAD') {
    const head = await env.BOOKS.head(b.r2_key)
    if (!head) throw new HttpError(404, 'The book file is missing.')
    return new Response(null, { headers: { ...base, 'Content-Length': String(head.size) } })
  }
  const range = req.headers.get('Range')
  const m = range?.match(/^bytes=(\d+)-(\d*)$/)
  if (m) {
    const start = Number(m[1])
    const end = m[2] ? Number(m[2]) : undefined
    const obj = await env.BOOKS.get(b.r2_key, { range: end !== undefined ? { offset: start, length: end - start + 1 } : { offset: start } })
    if (!obj) throw new HttpError(404, 'The book file is missing.')
    const last = end !== undefined ? Math.min(end, obj.size - 1) : obj.size - 1
    if (start >= obj.size) return new Response(null, { status: 416, headers: { ...base, 'Content-Range': `bytes */${obj.size}` } })
    return new Response((obj as R2ObjectBody).body, {
      status: 206,
      headers: { ...base, 'Content-Range': `bytes ${start}-${last}/${obj.size}`, 'Content-Length': String(last - start + 1) },
    })
  }
  const obj = await env.BOOKS.get(b.r2_key)
  if (!obj) throw new HttpError(404, 'The book file is missing.')
  return new Response(obj.body, { headers: { ...base, 'Content-Length': String(obj.size) } })
}

const MAX_COVER = 600 * 1024

/** Identify a real image from its first bytes. */
function sniffImage(bytes: Uint8Array): string | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png'
  const ascii = String.fromCharCode(...bytes.slice(0, 12))
  if (ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WEBP') return 'image/webp'
  return null
}

/** Saves a cover thumbnail. Allowed for the book's uploader, or the app owner for shared books. */
export async function uploadCover(env: Env, req: Request, user: User, id: string) {
  const b = await loadOwnBook(env, user, id)
  await rateLimit(env, `cover:${user.id}`, 300, 3600)
  if (Number(req.headers.get('Content-Length') ?? 0) > MAX_COVER) throw new HttpError(413, 'Cover image is too large.')
  const buf = await req.arrayBuffer()
  if (!buf.byteLength || buf.byteLength > MAX_COVER) throw new HttpError(413, 'Cover image is too large.')
  const type = sniffImage(new Uint8Array(buf.slice(0, 16)))
  if (!type) throw new HttpError(415, 'Cover must be a JPEG, PNG or WebP image.')
  const key = `covers/${b.id}`
  await env.BOOKS.put(key, buf, { httpMetadata: { contentType: type } })
  await env.DB.prepare('UPDATE books SET cover_key = ? WHERE id = ?').bind(key, id).run()
  return json({ ok: true })
}

export async function bookCover(env: Env, user: User, id: string) {
  const b = await loadReadable(env, user, id)
  if (!b.cover_key) throw new HttpError(404, 'No cover.')
  const obj = await env.BOOKS.get(b.cover_key)
  if (!obj) throw new HttpError(404, 'No cover.')
  return new Response(obj.body, {
    headers: {
      'Content-Type': obj.httpMetadata?.contentType ?? 'image/jpeg',
      'Cache-Control': 'private, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    },
  })
}

export async function saveProgress(env: Env, req: Request, user: User, id: string) {
  await loadReadable(env, user, id)
  const b = await readJson<Record<string, unknown>>(req)
  const location = clean(b.location, 500)
  const pct = Math.min(100, Math.max(0, Number(b.pct) || 0))
  if (!location) throw new HttpError(400, 'Missing location.')
  const now = nowIso()
  await env.DB.prepare(
    `INSERT INTO progress (user_id, book_id, location, pct, started_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5)
     ON CONFLICT(user_id, book_id) DO UPDATE SET location = ?3, pct = ?4, updated_at = ?5`,
  ).bind(user.id, id, location, Math.round(pct * 100) / 100, now).run()
  return json({ ok: true })
}

export async function addBookmark(env: Env, req: Request, user: User, id: string) {
  await loadReadable(env, user, id)
  const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM bookmarks WHERE user_id = ? AND book_id = ?').bind(user.id, id).first<{ n: number }>()
  if ((count?.n ?? 0) >= 500) throw new HttpError(400, 'Too many bookmarks in this book.')
  const b = await readJson<Record<string, unknown>>(req)
  const location = clean(b.location, 500)
  if (!location) throw new HttpError(400, 'Missing location.')
  const row = {
    id: uuid(),
    book_id: id,
    location,
    pct: Math.min(100, Math.max(0, Number(b.pct) || 0)),
    label: clean(b.label, 200),
    created_at: nowIso(),
  }
  await env.DB.prepare('INSERT INTO bookmarks (id, user_id, book_id, location, pct, label, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(row.id, user.id, id, row.location, row.pct, row.label, row.created_at).run()
  return json({ bookmark: row }, 201)
}

export async function deleteBookmark(env: Env, user: User, bookmarkId: string) {
  await env.DB.prepare('DELETE FROM bookmarks WHERE id = ? AND user_id = ?').bind(bookmarkId, user.id).run()
  return json({ ok: true })
}

export async function saveReaction(env: Env, req: Request, user: User, id: string) {
  await loadReadable(env, user, id)
  const b = await readJson<Record<string, unknown>>(req)
  const liked = b.liked === true ? 1 : b.liked === false ? 0 : null
  const r = Number(b.rating)
  const rating = Number.isInteger(r) && r >= 1 && r <= 5 ? r : null
  await env.DB.prepare(
    `INSERT INTO reactions (user_id, book_id, liked, rating, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)
     ON CONFLICT(user_id, book_id) DO UPDATE SET liked = ?3, rating = ?4, updated_at = ?5`,
  ).bind(user.id, id, liked, rating, nowIso()).run()
  return json({ ok: true })
}

const REASONS = ['copyright', 'inappropriate', 'broken', 'other']

/** Reporting a shared-library book hides it from everyone until the owner reviews it. */
export async function reportBook(env: Env, req: Request, user: User, id: string) {
  await rateLimit(env, `report:${user.id}`, 10, 86400)
  const b = await loadReadable(env, user, id)
  if (!b.is_library) throw new HttpError(400, 'Only shared-library books can be reported.')
  const body = await readJson<Record<string, unknown>>(req)
  const reason = REASONS.includes(String(body.reason)) ? String(body.reason) : 'other'
  const details = clean(body.details, 1000)
  await env.DB.batch([
    env.DB.prepare('INSERT INTO reports (id, book_id, reporter_id, reason, details, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(uuid(), id, user.id, reason, details, nowIso()),
    env.DB.prepare('UPDATE books SET is_hidden = 1 WHERE id = ?').bind(id),
  ])
  return json({ ok: true }, 201)
}

/** Time tracking: adds up to 60 seconds per call, capped at 16 hours per user per day. */
export async function logActivity(env: Env, req: Request, user: User) {
  const b = await readJson<Record<string, unknown>>(req)
  const seconds = Math.min(60, Math.max(0, Math.floor(Number(b.seconds) || 0)))
  if (!seconds) return json({ ok: true })
  let bookId = ''
  if (typeof b.book_id === 'string' && b.book_id) {
    try {
      await loadReadable(env, user, b.book_id)
      bookId = b.book_id
    } catch {
      return json({ ok: true })
    }
  }
  const day = istDay()
  const today = await env.DB.prepare('SELECT COALESCE(SUM(seconds),0) AS s FROM activity WHERE user_id = ? AND day = ?').bind(user.id, day).first<{ s: number }>()
  if ((today?.s ?? 0) >= 16 * 3600) return json({ ok: true })
  await env.DB.prepare(
    `INSERT INTO activity (user_id, book_id, day, seconds) VALUES (?1, ?2, ?3, ?4)
     ON CONFLICT(user_id, day, book_id) DO UPDATE SET seconds = seconds + ?4`,
  ).bind(user.id, bookId, day, seconds).run()
  return json({ ok: true })
}

/** Permanently deletes the user's account, files and all their data. */
export async function deleteAccount(env: Env, user: User) {
  if (user.is_owner) throw new HttpError(400, 'The owner account cannot be deleted from the app.')
  const { results } = await env.DB.prepare('SELECT r2_key, cover_key FROM books WHERE owner_id = ?').bind(user.id).all<{ r2_key: string; cover_key: string | null }>()
  const keys = results.flatMap((r) => (r.cover_key ? [r.r2_key, r.cover_key] : [r.r2_key]))
  for (let i = 0; i < keys.length; i += 500) await env.BOOKS.delete(keys.slice(i, i + 500))
  await env.DB.batch([
    env.DB.prepare('DELETE FROM chunk_fts WHERE book_id IN (SELECT id FROM books WHERE owner_id = ?)').bind(user.id),
    env.DB.prepare('DELETE FROM users WHERE id = ?').bind(user.id), // cascades to everything else
  ])
  return json({ ok: true }, 200, { 'Set-Cookie': '__Host-bs_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0' })
}
