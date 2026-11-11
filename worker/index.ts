import { changePassword, getUser, login, logout, publicUser, requireOwner, requireUser, signup, updateProfile } from './auth'
import * as books from './books'
import * as admin from './admin'
import * as ai from './ai'
import { runBackup } from './backup'
import { MIGRATIONS, SCHEMA } from './schema'
import { HttpError, json, type Env } from './util'

let schemaReady: Promise<unknown> | null = null
function ensureSchema(env: Env) {
  schemaReady ??= env.DB.batch(SCHEMA.map((s) => env.DB.prepare(s))).then(async () => {
    for (const m of MIGRATIONS) {
      try { await env.DB.prepare(m).run() } catch { /* already applied */ }
    }
  }).catch((e) => {
    schemaReady = null
    throw e
  })
  return schemaReady
}

const ID = '([0-9a-f-]{36})'

/**
 * Blocks cross-site requests: every state-changing call must come from this
 * site (Origin check) and carry our custom header, which other sites can't
 * add without triggering a CORS check we never approve.
 */
function checkCsrf(req: Request, url: URL) {
  if (req.method === 'GET' || req.method === 'HEAD') return
  const origin = req.headers.get('Origin')
  if (origin && origin !== url.origin) throw new HttpError(403, 'Request blocked.')
  if (req.headers.get('X-Requested-With') !== 'bookshelf') throw new HttpError(403, 'Request blocked.')
}

async function route(req: Request, env: Env, url: URL): Promise<Response> {
  const p = url.pathname
  const m = req.method
  let match: RegExpMatchArray | null

  // Public
  if (p === '/api/auth/signup' && m === 'POST') return signup(env, req)
  if (p === '/api/auth/login' && m === 'POST') return login(env, req)
  if (p === '/api/auth/logout' && m === 'POST') return logout(env, req)
  if (p === '/api/me' && m === 'GET') {
    const u = await getUser(env, req)
    return json({ user: u ? publicUser(u) : null })
  }

  // Signed-in users
  const user = await requireUser(env, req)
  if (p === '/api/me' && m === 'PATCH') return updateProfile(env, req, user)
  if (p === '/api/me' && m === 'DELETE') return books.deleteAccount(env, user)
  if (p === '/api/me/password' && m === 'POST') return changePassword(env, req, user)
  if (p === '/api/genres' && m === 'GET') return books.listGenres(env)
  if (p === '/api/activity' && m === 'POST') return books.logActivity(env, req, user)
  if (p === '/api/books' && m === 'GET') return books.listBooks(env, user)
  if (p === '/api/books' && m === 'POST') return books.uploadBook(env, req, user, url)
  if ((match = p.match(new RegExp(`^/api/books/${ID}$`)))) {
    if (m === 'GET') return books.getBook(env, user, match[1])
    if (m === 'PATCH') return books.updateBook(env, req, user, match[1])
    if (m === 'DELETE') return books.deleteBook(env, user, match[1])
  }
  if ((match = p.match(new RegExp(`^/api/books/${ID}/(file|cover|progress|bookmarks|reaction|report|text|summary|ask)$`)))) {
    const [, id, action] = match
    if (action === 'file' && (m === 'GET' || m === 'HEAD')) return books.bookFile(env, req, user, id)
    if (action === 'cover' && m === 'GET') return books.bookCover(env, user, id)
    if (action === 'cover' && m === 'PUT') return books.uploadCover(env, req, user, id)
    if (action === 'progress' && m === 'PUT') return books.saveProgress(env, req, user, id)
    if (action === 'bookmarks' && m === 'POST') return books.addBookmark(env, req, user, id)
    if (action === 'reaction' && m === 'PUT') return books.saveReaction(env, req, user, id)
    if (action === 'report' && m === 'POST') return books.reportBook(env, req, user, id)
    if (action === 'text' && m === 'PUT') return ai.putText(env, req, user, id)
    if (action === 'summary' && m === 'GET') return ai.getSummary(env, user, id)
    if (action === 'summary' && m === 'POST') return ai.summaryStep(env, user, id)
    if (action === 'ask' && m === 'POST') return ai.ask(env, req, user, id)
  }
  if ((match = p.match(new RegExp(`^/api/bookmarks/${ID}$`))) && m === 'DELETE') return books.deleteBookmark(env, user, match[1])

  // Owner only
  if (p.startsWith('/api/admin/')) {
    const owner = await requireOwner(env, req)
    if (p === '/api/admin/summary' && m === 'GET') return admin.summary(env)
    if (p === '/api/admin/users' && m === 'GET') return admin.users(env)
    if (p === '/api/admin/books' && m === 'GET') return admin.books(env)
    if (p === '/api/admin/reports' && m === 'GET') return admin.reports(env)
    if ((match = p.match(new RegExp(`^/api/admin/reports/${ID}$`))) && m === 'POST') return admin.resolveReport(env, req, owner, match[1])
    if ((match = p.match(new RegExp(`^/api/admin/users/${ID}$`))) && m === 'POST') return admin.setUserStatus(env, req, owner, match[1])
  }

  throw new HttpError(404, 'Not found.')
}

// Proves to Android that the Bookshelf app and this website belong together,
// so the app opens full-screen without a browser bar.
const ANDROID_PACKAGE = 'com.ravikantbhagat.bookshelf'
// New key (kept only in GitHub secrets) first; the first test build's key stays until that install is replaced.
const ANDROID_CERT_SHA256 = [
  '45:0F:52:C2:85:44:05:DD:A9:03:0B:8C:2E:24:F7:82:81:E7:D2:52:4D:94:A9:A9:18:19:A2:30:CA:CF:E9:AB',
  '69:08:32:CA:52:C0:69:91:24:9C:48:A7:7D:A3:F2:A8:8B:65:DF:BB:39:0C:E7:40:C0:B8:C5:51:26:63:B2:DA',
]

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url)
    if (url.pathname === '/.well-known/assetlinks.json') {
      return json([{
        relation: ['delegate_permission/common.handle_all_urls'],
        target: { namespace: 'android_app', package_name: ANDROID_PACKAGE, sha256_cert_fingerprints: ANDROID_CERT_SHA256 },
      }], 200, { 'Cache-Control': 'public, max-age=3600', 'Access-Control-Allow-Origin': '*' })
    }
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req)
    try {
      checkCsrf(req, url)
      await ensureSchema(env)
      return await route(req, env, url)
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status)
      console.error('Unhandled error', e)
      return json({ error: 'Something went wrong. Please try again.' }, 500)
    }
  },

  // Runs once a day (see "triggers" in wrangler.jsonc): database backup and cleanup.
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(ensureSchema(env).then(() => runBackup(env)))
  },
} satisfies ExportedHandler<Env>
