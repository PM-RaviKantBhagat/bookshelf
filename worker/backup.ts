import type { Env } from './util'

// Daily backup of the database into the private R2 bucket (never served to anyone).
// Cloudflare also keeps its own point-in-time history of D1 ("Time Travel").
const TABLES = ['users', 'genres', 'books', 'progress', 'bookmarks', 'reactions', 'activity', 'reports', 'audit_log', 'summaries']
const KEEP_DAYS = 14
const PREFIX = '_backups/'
const PAGE = 1000

async function dumpTable(env: Env, table: string) {
  const rows: unknown[] = []
  for (let offset = 0; ; offset += PAGE) {
    const { results } = await env.DB.prepare(`SELECT * FROM ${table} ORDER BY rowid LIMIT ? OFFSET ?`).bind(PAGE, offset).all()
    rows.push(...results)
    if (results.length < PAGE) break
  }
  return rows
}

async function gzip(text: string) {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))
  return new Response(stream).arrayBuffer()
}

export async function runBackup(env: Env) {
  const data: Record<string, unknown[]> = {}
  for (const t of TABLES) data[t] = await dumpTable(env, t)
  const day = new Date().toISOString().slice(0, 10)
  const body = await gzip(JSON.stringify({ created_at: new Date().toISOString(), tables: data }))
  await env.BOOKS.put(`${PREFIX}${day}.json.gz`, body, {
    httpMetadata: { contentType: 'application/json', contentEncoding: 'gzip' },
  })

  // Keep the last two weeks only.
  const cutoff = new Date(Date.now() - KEEP_DAYS * 86400 * 1000).toISOString().slice(0, 10)
  const list = await env.BOOKS.list({ prefix: PREFIX })
  const old = list.objects.map((o) => o.key).filter((k) => k.slice(PREFIX.length, PREFIX.length + 10) < cutoff)
  if (old.length) await env.BOOKS.delete(old)

  // Housekeeping: drop expired sign-ins and old rate-limit counters.
  const now = new Date().toISOString()
  await env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now).run()
  await env.DB.prepare('DELETE FROM rate_limits WHERE window_start < ?').bind(Math.floor(Date.now() / 1000) - 2 * 86400).run()

  console.log('Backup saved', { day, bytes: body.byteLength, removed: old.length })
}
