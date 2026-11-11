import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string

if (!url || !key) {
  throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY. Copy .env.example to .env.')
}

export const supabase = createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
})

export const BUCKET = 'shelf'
export const MAX_FILE_MB = 50
export const TERMS_VERSION = 'bookshelf-2026-11-11'

export type Genre = { slug: string; name: string; sort: number }

export type Book = {
  id: string
  owner_id: string
  title: string
  author: string | null
  genre: string
  format: 'pdf' | 'epub'
  file_path: string
  file_size: number | null
  is_library: boolean
  created_at: string
}

export type Progress = { book_id: string; location: string; pct: number; updated_at: string }

export type Bookmark = {
  id: string
  book_id: string
  location: string
  pct: number
  label: string | null
  created_at: string
}

export type Reaction = { book_id: string; liked: boolean | null; rating: number | null }
