// Talks to Bookshelf's own backend (the Cloudflare Worker under /api).

export const MAX_FILE_MB = 50

export type User = {
  id: string
  email: string
  phone: string
  full_name: string
  linkedin_url: string | null
  is_owner: boolean
  created_at: string
}
export type Genre = { slug: string; name: string; sort: number }
export type Book = {
  id: string
  owner_id: string
  title: string
  author: string | null
  genre: string
  format: 'pdf' | 'epub'
  file_size: number
  is_library: boolean
  is_hidden: boolean
  has_cover: boolean
  text_status: 'none' | 'processing' | 'ready' | 'empty'
  created_at: string
}
export type Progress = { book_id?: string; location: string; pct: number; updated_at: string }
export type Bookmark = { id: string; book_id: string; location: string; pct: number; label: string | null; created_at: string }
export type Reaction = { liked: boolean | null; rating: number | null }

class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function request<T>(method: string, path: string, body?: unknown, raw?: Blob | File): Promise<T> {
  const headers: Record<string, string> = { 'X-Requested-With': 'bookshelf' }
  let payload: BodyInit | undefined
  if (raw) {
    payload = raw
    headers['Content-Type'] = raw.type && raw.type.startsWith('image/') ? raw.type : 'application/octet-stream'
  } else if (body !== undefined) {
    payload = JSON.stringify(body)
    headers['Content-Type'] = 'application/json'
  }
  const res = await fetch(path, { method, headers, body: payload, credentials: 'same-origin' })
  if (!res.ok) {
    let msg = 'Something went wrong. Please try again.'
    try {
      msg = (await res.json()).error ?? msg
    } catch { /* not JSON */ }
    throw new ApiError(res.status, msg)
  }
  return res.json() as Promise<T>
}

export const api = {
  me: () => request<{ user: User | null }>('GET', '/api/me'),
  signup: (b: { full_name: string; email: string; phone: string; linkedin_url: string; password: string; agree: boolean; website: string; elapsed: number }) =>
    request<{ user: User }>('POST', '/api/auth/signup', b),
  login: (email: string, password: string, website = '') => request<{ user: User }>('POST', '/api/auth/login', { email, password, website }),
  logout: () => request<{ ok: true }>('POST', '/api/auth/logout', {}),
  updateProfile: (b: { full_name: string; phone: string; linkedin_url: string }) => request<{ user: User }>('PATCH', '/api/me', b),
  changePassword: (current: string, next: string) => request<{ ok: true }>('POST', '/api/me/password', { current, next }),
  deleteAccount: () => request<{ ok: true }>('DELETE', '/api/me', {}),

  genres: () => request<{ genres: Genre[] }>('GET', '/api/genres'),
  books: () => request<{ books: Book[]; progress: Progress[] }>('GET', '/api/books'),
  book: (id: string) => request<{ book: Book; progress: Progress | null; bookmarks: Bookmark[]; reaction: Reaction }>('GET', `/api/books/${id}`),
  upload: (file: File, meta: { title: string; author: string; genre: string; library: boolean }) => {
    const q = new URLSearchParams({ title: meta.title, author: meta.author, genre: meta.genre, library: meta.library ? '1' : '0' })
    return request<{ book: Book }>('POST', `/api/books?${q}`, undefined, file)
  },
  updateBook: (id: string, b: Partial<Pick<Book, 'title' | 'author' | 'genre' | 'is_library'>>) => request<{ ok: true }>('PATCH', `/api/books/${id}`, b),
  deleteBook: (id: string) => request<{ ok: true }>('DELETE', `/api/books/${id}`, {}),
  bookFile: async (id: string) => {
    const res = await fetch(`/api/books/${id}/file`, { credentials: 'same-origin' })
    if (!res.ok) throw new ApiError(res.status, 'The book file could not be opened.')
    return res.arrayBuffer()
  },
  uploadCover: (id: string, image: Blob) => request<{ ok: true }>('PUT', `/api/books/${id}/cover`, undefined, image),
  coverUrl: (id: string, version = 0) => `/api/books/${id}/cover${version ? `?v=${version}` : ''}`,
  fileUrl: (id: string) => `/api/books/${id}/file`,
  putText: (id: string, part: { part: number; chunks: TextChunk[]; done?: boolean; chars?: number }) => request<{ ok: true }>('PUT', `/api/books/${id}/text`, part),
  summary: (id: string) => request<Summary>('GET', `/api/books/${id}/summary`),
  summaryStep: (id: string) => request<Summary>('POST', `/api/books/${id}/summary`, {}),
  ask: (id: string, question: string, history: { q: string; a: string }[]) => request<{ answer: string; sources: { label: string; snippet: string }[] }>('POST', `/api/books/${id}/ask`, { question, history }),
  saveProgress: (id: string, location: string, pct: number) => request<{ ok: true }>('PUT', `/api/books/${id}/progress`, { location, pct }),
  addBookmark: (id: string, b: { location: string; pct: number; label: string }) => request<{ bookmark: Bookmark }>('POST', `/api/books/${id}/bookmarks`, b),
  deleteBookmark: (bookmarkId: string) => request<{ ok: true }>('DELETE', `/api/bookmarks/${bookmarkId}`, {}),
  react: (id: string, r: Reaction) => request<{ ok: true }>('PUT', `/api/books/${id}/reaction`, r),
  report: (id: string, reason: string, details: string) => request<{ ok: true }>('POST', `/api/books/${id}/report`, { reason, details }),
  activity: (book_id: string | null, seconds: number) => request<{ ok: true }>('POST', '/api/activity', { book_id, seconds }),

  admin: {
    summary: () => request<AdminSummary>('GET', '/api/admin/summary'),
    users: () => request<{ users: AdminUser[] }>('GET', '/api/admin/users'),
    books: () => request<{ books: AdminBook[] }>('GET', '/api/admin/books'),
    reports: () => request<{ reports: AdminReport[] }>('GET', '/api/admin/reports'),
    resolveReport: (id: string, action: 'restore' | 'remove') => request<{ ok: true }>('POST', `/api/admin/reports/${id}`, { action }),
    setUserStatus: (id: string, status: 'active' | 'suspended') => request<{ ok: true }>('POST', `/api/admin/users/${id}`, { status }),
  },
}

export type TextChunk = { idx: number; label: string; content: string }
export type Summary = {
  text_status: Book['text_status']
  status: 'none' | 'partial' | 'ready'
  overview: string | null
  sections: { title: string; points: string[] }[]
  parts_total: number
  parts_done: number
}

export type AdminSummary = {
  users: number; new_users_7d: number; active_users_7d: number; books: number; library_books: number
  storage_bytes: number; total_hours: number; reading_hours_7d: number; open_reports: number
  daily: { day: string; minutes: number; signups: number }[]
  genres: { name: string; books: number; seconds: number }[]
}
export type AdminUser = {
  user_id: string; full_name: string; email: string; phone: string; linkedin_url: string | null; status: string; is_owner: number
  joined_at: string; last_seen: string; total_minutes: number; reading_minutes: number; books_uploaded: number
  storage_bytes: number; books_started: number; books_finished: number
}
export type AdminBook = {
  book_id: string; title: string; author: string | null; genre: string; is_library: boolean; is_hidden: boolean; uploader: string | null
  created_at: string; readers: number; reading_minutes: number; avg_pct: number; finished: number; abandoned: number
  likes: number; dislikes: number; avg_rating: number | null; ratings: number
}
export type AdminReport = {
  id: string; book_id: string; reason: string; details: string | null; status: string; created_at: string
  resolved_at: string | null; book_title: string; reporter_name: string | null; reporter_email: string | null
}
