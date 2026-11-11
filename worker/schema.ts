// Database tables. Created automatically the first time the Worker runs,
// so no manual database setup is ever needed.

export const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    phone TEXT NOT NULL,
    full_name TEXT NOT NULL,
    linkedin_url TEXT,
    pw_hash TEXT NOT NULL,
    pw_salt TEXT NOT NULL,
    pw_iter INTEGER NOT NULL,
    is_owner INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active',
    terms_version TEXT,
    created_at TEXT NOT NULL,
    last_seen TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    user_agent TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id)`,
  `CREATE TABLE IF NOT EXISTS genres (
    slug TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    sort INTEGER NOT NULL DEFAULT 100
  )`,
  `CREATE TABLE IF NOT EXISTS books (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    author TEXT,
    genre TEXT NOT NULL DEFAULT 'other',
    format TEXT NOT NULL CHECK (format IN ('pdf','epub')),
    r2_key TEXT NOT NULL UNIQUE,
    file_size INTEGER NOT NULL,
    is_library INTEGER NOT NULL DEFAULT 0,
    is_hidden INTEGER NOT NULL DEFAULT 0,
    cover_key TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS books_owner ON books(owner_id)`,
  `CREATE INDEX IF NOT EXISTS books_library ON books(is_library)`,
  `CREATE TABLE IF NOT EXISTS progress (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    location TEXT NOT NULL,
    pct REAL NOT NULL DEFAULT 0,
    started_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (user_id, book_id)
  )`,
  `CREATE INDEX IF NOT EXISTS progress_book ON progress(book_id)`,
  `CREATE TABLE IF NOT EXISTS bookmarks (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    location TEXT NOT NULL,
    pct REAL NOT NULL DEFAULT 0,
    label TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS bookmarks_user_book ON bookmarks(user_id, book_id)`,
  `CREATE TABLE IF NOT EXISTS reactions (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    liked INTEGER,
    rating INTEGER,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (user_id, book_id)
  )`,
  `CREATE INDEX IF NOT EXISTS reactions_book ON reactions(book_id)`,
  `CREATE TABLE IF NOT EXISTS activity (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    book_id TEXT NOT NULL DEFAULT '',
    day TEXT NOT NULL,
    seconds INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, day, book_id)
  )`,
  `CREATE INDEX IF NOT EXISTS activity_book ON activity(book_id)`,
  `CREATE INDEX IF NOT EXISTS activity_day ON activity(day)`,
  `CREATE TABLE IF NOT EXISTS reports (
    id TEXT PRIMARY KEY,
    book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    reporter_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    reason TEXT NOT NULL,
    details TEXT,
    status TEXT NOT NULL DEFAULT 'open',
    created_at TEXT NOT NULL,
    resolved_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS rate_limits (
    key TEXT PRIMARY KEY,
    window_start INTEGER NOT NULL,
    count INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_id TEXT,
    action TEXT NOT NULL,
    target TEXT,
    created_at TEXT NOT NULL
  )`,
  // Book text, split into passages, with full-text search for "Ask the book".
  `CREATE VIRTUAL TABLE IF NOT EXISTS chunk_fts USING fts5(content, book_id UNINDEXED, idx UNINDEXED, label UNINDEXED, tokenize='porter unicode61')`,
  `CREATE TABLE IF NOT EXISTS summaries (
    book_id TEXT PRIMARY KEY REFERENCES books(id) ON DELETE CASCADE,
    sections TEXT NOT NULL DEFAULT '[]',
    parts INTEGER NOT NULL DEFAULT 0,
    overview TEXT,
    model TEXT,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS ai_usage (
    day TEXT NOT NULL,
    key TEXT NOT NULL,
    count INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (day, key)
  )`,
  `INSERT OR IGNORE INTO genres (slug, name, sort) VALUES
    ('business','Business & Management',10),('self-help','Self-help & Productivity',20),
    ('technology','Technology & AI',30),('product','Product Management',40),
    ('sales-marketing','Sales & Marketing',50),('finance','Money & Finance',60),
    ('biography','Biography & Memoir',70),('history','History',80),
    ('science','Science',90),('health','Health & Wellness',100),
    ('psychology','Psychology',110),('philosophy','Philosophy & Spirituality',120),
    ('fiction','Fiction',130),('classics','Classics',135),('education','Education & Career',140),
    ('guides','Guides & How-to',150),('other','Other',999)`,
]

// Changes to existing tables. Each runs once; "duplicate column" errors mean it's already applied.
export const MIGRATIONS = [
  `ALTER TABLE books ADD COLUMN cover_key TEXT`,
  `ALTER TABLE books ADD COLUMN text_status TEXT NOT NULL DEFAULT 'none'`,
  `ALTER TABLE books ADD COLUMN text_chars INTEGER NOT NULL DEFAULT 0`,
]
