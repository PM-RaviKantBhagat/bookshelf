import { supabase } from './supabase'

// Time tracking: every 30 seconds the app is open and visible, it records
// 30 seconds against the book being read (or against "app time" when no
// book is open). This feeds the owner dashboard.

const TICK = 30
let currentBook: string | null = null
let timer: number | undefined

export function setCurrentBook(id: string | null) {
  currentBook = id
}

export function startActivityTracking() {
  if (timer) return
  timer = window.setInterval(() => {
    if (document.visibilityState !== 'visible') return
    supabase.rpc('shelf_log_time', { p_book: currentBook, p_seconds: TICK }).then(() => {})
  }, TICK * 1000)
}

export function stopActivityTracking() {
  if (timer) window.clearInterval(timer)
  timer = undefined
}
