import { b64url, clean, clientIp, HttpError, json, nowIso, rateLimit, readJson, sha256, uuid, type Env } from './util'

export type User = {
  id: string
  email: string
  phone: string
  full_name: string
  linkedin_url: string | null
  is_owner: number
  status: string
  created_at: string
}

const COOKIE = '__Host-bs_session'
const SESSION_DAYS = 30
const PBKDF2_ITER = 100_000 // the maximum Cloudflare Workers allows
const TERMS_VERSION = 'bookshelf-2026-11-11'

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,24}$/i
const PHONE_RE = /^\+[1-9][0-9]{7,14}$/
const LINKEDIN_RE = /^https:\/\/([a-z]{2,3}\.)?linkedin\.com\/in\/[A-Za-z0-9_%-]{3,100}\/?$/i

async function hashPassword(password: string, saltB64?: string, iter = PBKDF2_ITER) {
  const salt = saltB64 ? Uint8Array.from(atob(saltB64), (c) => c.charCodeAt(0)) : crypto.getRandomValues(new Uint8Array(16))
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, key, 256)
  return { hash: btoa(String.fromCharCode(...new Uint8Array(bits))), salt: btoa(String.fromCharCode(...salt)), iter }
}

/** Constant-time comparison so response timing doesn't leak password info. */
function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false
  let r = 0
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return r === 0
}

function sessionCookie(token: string, maxAge: number) {
  return `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`
}

function readCookie(req: Request) {
  const raw = req.headers.get('Cookie') ?? ''
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=')
    if (k === COOKIE) return v.join('=')
  }
  return null
}

async function createSession(env: Env, req: Request, userId: string) {
  const token = b64url(crypto.getRandomValues(new Uint8Array(32)))
  const expires = new Date(Date.now() + SESSION_DAYS * 86400 * 1000).toISOString()
  await env.DB.prepare('INSERT INTO sessions (id_hash, user_id, created_at, expires_at, user_agent) VALUES (?, ?, ?, ?, ?)')
    .bind(await sha256(token), userId, nowIso(), expires, (req.headers.get('User-Agent') ?? '').slice(0, 300))
    .run()
  return sessionCookie(token, SESSION_DAYS * 86400)
}

export function publicUser(u: User) {
  return {
    id: u.id,
    email: u.email,
    phone: u.phone,
    full_name: u.full_name,
    linkedin_url: u.linkedin_url,
    is_owner: !!u.is_owner,
    created_at: u.created_at,
  }
}

/** Returns the signed-in user, or null. Also refreshes "last seen" at most every 5 minutes. */
export async function getUser(env: Env, req: Request): Promise<User | null> {
  const token = readCookie(req)
  if (!token || token.length > 100) return null
  const row = await env.DB.prepare(
    `SELECT u.id, u.email, u.phone, u.full_name, u.linkedin_url, u.is_owner, u.status, u.created_at, u.last_seen, s.expires_at
     FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id_hash = ?`,
  ).bind(await sha256(token)).first<User & { last_seen: string; expires_at: string }>()
  if (!row) return null
  if (row.expires_at < nowIso() || row.status !== 'active') return null
  if (Date.now() - new Date(row.last_seen).getTime() > 5 * 60 * 1000) {
    await env.DB.prepare('UPDATE users SET last_seen = ? WHERE id = ?').bind(nowIso(), row.id).run()
  }
  return row
}

export async function requireUser(env: Env, req: Request) {
  const u = await getUser(env, req)
  if (!u) throw new HttpError(401, 'Please sign in.')
  return u
}

export async function requireOwner(env: Env, req: Request) {
  const u = await requireUser(env, req)
  if (!u.is_owner || u.email !== env.OWNER_EMAIL.toLowerCase()) throw new HttpError(403, 'Owner access only.')
  return u
}

/**
 * Simple bot checks: the hidden "website" field must be empty (people can't see it),
 * and a sign-up form must have been open for a few seconds (bots submit instantly).
 */
function botCheck(req: Request, b: Record<string, unknown>, minMs: number) {
  const trapped = typeof b.website === 'string' && b.website.trim() !== ''
  const tooFast = minMs > 0 && !(typeof b.elapsed === 'number' && b.elapsed >= minMs)
  if (trapped || tooFast) {
    console.warn('Blocked a likely bot', { ip: clientIp(req), trapped, tooFast })
    throw new HttpError(400, 'Please wait a moment and try again.')
  }
}

export async function signup(env: Env, req: Request) {
  await rateLimit(env, `signup:ip:${clientIp(req)}`, 20, 3600)
  await rateLimit(env, `signup:ip-day:${clientIp(req)}`, 60, 86400)
  const b = await readJson<Record<string, unknown>>(req)
  botCheck(req, b, 2500)
  const full_name = clean(b.full_name, 100)
  const email = clean(b.email, 254)?.toLowerCase() ?? ''
  const phone = clean(b.phone, 20) ?? ''
  const linkedin = clean(b.linkedin_url, 200)
  const password = typeof b.password === 'string' ? b.password : ''

  if (!full_name || full_name.length < 2) throw new HttpError(400, 'Please enter your full name.')
  if (!EMAIL_RE.test(email)) throw new HttpError(400, 'Please enter a valid email address.')
  if (!PHONE_RE.test(phone)) throw new HttpError(400, 'Please enter a valid phone number with country code.')
  if (linkedin && !LINKEDIN_RE.test(linkedin)) throw new HttpError(400, 'LinkedIn link should look like https://www.linkedin.com/in/your-name')
  if (password.length < 10 || password.length > 200) throw new HttpError(400, 'Password must be at least 10 characters.')
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) throw new HttpError(400, 'Password must include letters and numbers.')
  if (b.agree !== true) throw new HttpError(400, 'Please confirm you are 18+ and accept the Terms and Privacy Policy.')

  const exists = await env.DB.prepare('SELECT 1 FROM users WHERE email = ?').bind(email).first()
  // Same message either way so the form can't be used to discover who has an account.
  if (exists) throw new HttpError(409, 'Could not create the account. If you already have one, sign in instead.')

  const { hash, salt, iter } = await hashPassword(password)
  const id = uuid()
  const now = nowIso()
  const isOwner = email === env.OWNER_EMAIL.toLowerCase() ? 1 : 0
  await env.DB.prepare(
    `INSERT INTO users (id, email, phone, full_name, linkedin_url, pw_hash, pw_salt, pw_iter, is_owner, terms_version, created_at, last_seen)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(id, email, phone, full_name, linkedin, hash, salt, iter, isOwner, TERMS_VERSION, now, now).run()

  const cookie = await createSession(env, req, id)
  const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first<User>()
  return json({ user: publicUser(user!) }, 201, { 'Set-Cookie': cookie })
}

export async function login(env: Env, req: Request) {
  const b = await readJson<Record<string, unknown>>(req)
  const email = clean(b.email, 254)?.toLowerCase() ?? ''
  const password = typeof b.password === 'string' ? b.password.slice(0, 200) : ''
  await rateLimit(env, `login:ip:${clientIp(req)}`, 60, 900)
  botCheck(req, b, 0)
  await rateLimit(env, `login:email:${email}`, 8, 900)

  const u = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email)
    .first<User & { pw_hash: string; pw_salt: string; pw_iter: number }>()
  // Always run the hash, even for unknown emails, so timing reveals nothing.
  const check = await hashPassword(password, u?.pw_salt ?? 'AAAAAAAAAAAAAAAAAAAAAA==', u?.pw_iter ?? PBKDF2_ITER)
  if (!u || !safeEqual(check.hash, u.pw_hash)) throw new HttpError(401, 'Email or password is incorrect.')
  if (u.status !== 'active') throw new HttpError(403, 'This account has been suspended. Contact the owner if you think this is a mistake.')

  // Keep the owner flag in sync with the configured owner email.
  const shouldOwn = u.email === env.OWNER_EMAIL.toLowerCase() ? 1 : 0
  if (shouldOwn !== u.is_owner) await env.DB.prepare('UPDATE users SET is_owner = ? WHERE id = ?').bind(shouldOwn, u.id).run()

  const cookie = await createSession(env, req, u.id)
  return json({ user: publicUser({ ...u, is_owner: shouldOwn }) }, 200, { 'Set-Cookie': cookie })
}

export async function logout(env: Env, req: Request) {
  const token = readCookie(req)
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE id_hash = ?').bind(await sha256(token)).run()
  return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie('', 0) })
}

export async function changePassword(env: Env, req: Request, user: User) {
  await rateLimit(env, `pw:${user.id}`, 5, 900)
  const b = await readJson<Record<string, unknown>>(req)
  const current = typeof b.current === 'string' ? b.current : ''
  const next = typeof b.next === 'string' ? b.next : ''
  const row = await env.DB.prepare('SELECT pw_hash, pw_salt, pw_iter FROM users WHERE id = ?').bind(user.id)
    .first<{ pw_hash: string; pw_salt: string; pw_iter: number }>()
  const check = await hashPassword(current, row!.pw_salt, row!.pw_iter)
  if (!safeEqual(check.hash, row!.pw_hash)) throw new HttpError(401, 'Current password is incorrect.')
  if (next.length < 10 || !/[A-Za-z]/.test(next) || !/[0-9]/.test(next)) throw new HttpError(400, 'New password must be 10+ characters with letters and numbers.')
  const h = await hashPassword(next)
  await env.DB.prepare('UPDATE users SET pw_hash = ?, pw_salt = ?, pw_iter = ? WHERE id = ?').bind(h.hash, h.salt, h.iter, user.id).run()
  // Sign out every other device.
  await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id).run()
  const cookie = await createSession(env, req, user.id)
  return json({ ok: true }, 200, { 'Set-Cookie': cookie })
}

export async function updateProfile(env: Env, req: Request, user: User) {
  const b = await readJson<Record<string, unknown>>(req)
  const full_name = clean(b.full_name, 100)
  const phone = clean(b.phone, 20)
  const linkedin = clean(b.linkedin_url, 200)
  if (!full_name || full_name.length < 2) throw new HttpError(400, 'Please enter your full name.')
  if (!phone || !PHONE_RE.test(phone)) throw new HttpError(400, 'Please enter a valid phone number with country code.')
  if (linkedin && !LINKEDIN_RE.test(linkedin)) throw new HttpError(400, 'LinkedIn link should look like https://www.linkedin.com/in/your-name')
  await env.DB.prepare('UPDATE users SET full_name = ?, phone = ?, linkedin_url = ? WHERE id = ?').bind(full_name, phone, linkedin, user.id).run()
  const u = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first<User>()
  return json({ user: publicUser(u!) })
}
