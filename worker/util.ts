export interface Env {
  DB: D1Database
  BOOKS: R2Bucket
  ASSETS: Fetcher
  AI?: Ai
  OWNER_EMAIL: string
  /** Set to "1" only for local testing without Cloudflare's AI service. */
  AI_MOCK?: string
}

export class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Cache-Control': 'no-store',
}

export function json(data: unknown, status = 200, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...SECURITY_HEADERS, ...extra },
  })
}

export const nowIso = () => new Date().toISOString()

/** Calendar day in India time, used for daily activity totals. */
export const istDay = (d = new Date()) => new Date(d.getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 10)

export function uuid() {
  return crypto.randomUUID()
}

export function b64url(bytes: Uint8Array) {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function hex(bytes: ArrayBuffer | Uint8Array) {
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export async function sha256(text: string) {
  return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
}

export async function readJson<T>(req: Request, maxBytes = 20_000): Promise<T> {
  const len = Number(req.headers.get('Content-Length') ?? 0)
  if (len > maxBytes) throw new HttpError(413, 'Request too large.')
  const text = await req.text()
  if (text.length > maxBytes) throw new HttpError(413, 'Request too large.')
  try {
    return JSON.parse(text) as T
  } catch {
    throw new HttpError(400, 'Invalid request.')
  }
}

/** Trim a string and enforce a maximum length; returns null for empty. */
export function clean(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null
  const t = v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim()
  if (!t) return null
  return t.slice(0, max)
}

export function clientIp(req: Request) {
  return req.headers.get('CF-Connecting-IP') ?? 'local'
}

/**
 * Fixed-window rate limit stored in D1. Throws 429 when exceeded.
 * key: e.g. "login:ip:1.2.3.4", limit: max hits, windowSec: window length.
 */
export async function rateLimit(env: Env, key: string, limit: number, windowSec: number) {
  const now = Math.floor(Date.now() / 1000)
  const windowStart = now - (now % windowSec)
  const row = await env.DB.prepare(
    `INSERT INTO rate_limits (key, window_start, count) VALUES (?1, ?2, 1)
     ON CONFLICT(key) DO UPDATE SET
       count = CASE WHEN window_start = ?2 THEN count + 1 ELSE 1 END,
       window_start = ?2
     RETURNING count`,
  ).bind(key, windowStart).first<{ count: number }>()
  if (row && row.count > limit) {
    const wait = Math.ceil((windowStart + windowSec - now) / 60)
    throw new HttpError(429, `Too many attempts. Please try again in about ${wait} minute${wait === 1 ? '' : 's'}.`)
  }
}

export async function audit(env: Env, actorId: string | null, action: string, target: string | null) {
  await env.DB.prepare('INSERT INTO audit_log (actor_id, action, target, created_at) VALUES (?, ?, ?, ?)')
    .bind(actorId, action, target, nowIso()).run()
}
