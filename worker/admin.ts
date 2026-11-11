import type { User } from './auth'
import { audit, HttpError, istDay, json, nowIso, readJson, type Env } from './util'

// Owner-only dashboard data. Every handler here is reached only after requireOwner().

export async function summary(env: Env) {
  const today = istDay()
  const days: string[] = []
  for (let i = 29; i >= 0; i--) days.push(istDay(new Date(Date.now() - i * 86400 * 1000)))
  const weekAgo = new Date(Date.now() - 7 * 86400 * 1000).toISOString()
  const weekDay = days[days.length - 7]

  const [counts, daily, signups, genres, openReports] = await Promise.all([
    env.DB.prepare(
      `SELECT
        (SELECT COUNT(*) FROM users) AS users,
        (SELECT COUNT(*) FROM users WHERE created_at > ?1) AS new_users_7d,
        (SELECT COUNT(*) FROM users WHERE last_seen > ?1) AS active_users_7d,
        (SELECT COUNT(*) FROM books) AS books,
        (SELECT COUNT(*) FROM books WHERE is_library = 1) AS library_books,
        (SELECT COALESCE(SUM(file_size),0) FROM books) AS storage_bytes,
        (SELECT ROUND(COALESCE(SUM(seconds),0)/3600.0, 1) FROM activity) AS total_hours,
        (SELECT ROUND(COALESCE(SUM(seconds),0)/3600.0, 1) FROM activity WHERE book_id <> '' AND day >= ?2) AS reading_hours_7d`,
    ).bind(weekAgo, weekDay).first(),
    env.DB.prepare('SELECT day, ROUND(SUM(seconds)/60.0) AS minutes FROM activity WHERE day >= ? GROUP BY day').bind(days[0]).all<{ day: string; minutes: number }>(),
    env.DB.prepare("SELECT substr(created_at,1,10) AS day, COUNT(*) AS n FROM users WHERE created_at >= ? GROUP BY day").bind(days[0]).all<{ day: string; n: number }>(),
    env.DB.prepare(
      `SELECT g.name, COUNT(DISTINCT b.id) AS books, COALESCE(SUM(a.seconds),0) AS seconds
       FROM genres g JOIN books b ON b.genre = g.slug LEFT JOIN activity a ON a.book_id = b.id
       GROUP BY g.slug ORDER BY seconds DESC, books DESC`,
    ).all(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM reports WHERE status = 'open'").first<{ n: number }>(),
  ])
  const mins = Object.fromEntries(daily.results.map((r) => [r.day, r.minutes]))
  const sign = Object.fromEntries(signups.results.map((r) => [r.day, r.n]))
  return json({
    ...counts,
    today,
    open_reports: openReports?.n ?? 0,
    daily: days.map((d) => ({ day: d, minutes: mins[d] ?? 0, signups: sign[d] ?? 0 })),
    genres: genres.results,
  })
}

export async function users(env: Env) {
  const { results } = await env.DB.prepare(
    `SELECT u.id AS user_id, u.full_name, u.email, u.phone, u.linkedin_url, u.status, u.is_owner,
       u.created_at AS joined_at, u.last_seen,
       ROUND(COALESCE((SELECT SUM(seconds) FROM activity a WHERE a.user_id = u.id),0)/60.0) AS total_minutes,
       ROUND(COALESCE((SELECT SUM(seconds) FROM activity a WHERE a.user_id = u.id AND a.book_id <> ''),0)/60.0) AS reading_minutes,
       (SELECT COUNT(*) FROM books b WHERE b.owner_id = u.id) AS books_uploaded,
       (SELECT COALESCE(SUM(file_size),0) FROM books b WHERE b.owner_id = u.id) AS storage_bytes,
       (SELECT COUNT(*) FROM progress p WHERE p.user_id = u.id) AS books_started,
       (SELECT COUNT(*) FROM progress p WHERE p.user_id = u.id AND p.pct >= 98) AS books_finished
     FROM users u ORDER BY u.last_seen DESC LIMIT 5000`,
  ).all()
  return json({ users: results })
}

/** "Abandoned" = opened, under 20% read, untouched for 30+ days. */
export async function books(env: Env) {
  const cutoff = new Date(Date.now() - 30 * 86400 * 1000).toISOString()
  const { results } = await env.DB.prepare(
    `SELECT b.id AS book_id, b.title, b.author, g.name AS genre, b.is_library, b.is_hidden, b.created_at, u.full_name AS uploader,
       (SELECT COUNT(*) FROM progress p WHERE p.book_id = b.id) AS readers,
       ROUND(COALESCE((SELECT SUM(seconds) FROM activity a WHERE a.book_id = b.id),0)/60.0) AS reading_minutes,
       ROUND(COALESCE((SELECT AVG(pct) FROM progress p WHERE p.book_id = b.id),0),1) AS avg_pct,
       (SELECT COUNT(*) FROM progress p WHERE p.book_id = b.id AND p.pct >= 98) AS finished,
       (SELECT COUNT(*) FROM progress p WHERE p.book_id = b.id AND p.pct < 20 AND p.updated_at < ?1) AS abandoned,
       (SELECT COUNT(*) FROM reactions r WHERE r.book_id = b.id AND r.liked = 1) AS likes,
       (SELECT COUNT(*) FROM reactions r WHERE r.book_id = b.id AND r.liked = 0) AS dislikes,
       (SELECT ROUND(AVG(rating),1) FROM reactions r WHERE r.book_id = b.id AND r.rating IS NOT NULL) AS avg_rating,
       (SELECT COUNT(*) FROM reactions r WHERE r.book_id = b.id AND r.rating IS NOT NULL) AS ratings
     FROM books b JOIN genres g ON g.slug = b.genre LEFT JOIN users u ON u.id = b.owner_id
     ORDER BY reading_minutes DESC, b.created_at DESC LIMIT 2000`,
  ).bind(cutoff).all()
  return json({ books: results.map((r) => ({ ...r, is_library: !!r.is_library, is_hidden: !!r.is_hidden })) })
}

export async function reports(env: Env) {
  const { results } = await env.DB.prepare(
    `SELECT r.id, r.book_id, r.reason, r.details, r.status, r.created_at, r.resolved_at,
       b.title AS book_title, u.full_name AS reporter_name, u.email AS reporter_email
     FROM reports r JOIN books b ON b.id = r.book_id LEFT JOIN users u ON u.id = r.reporter_id
     ORDER BY CASE r.status WHEN 'open' THEN 0 ELSE 1 END, r.created_at DESC LIMIT 500`,
  ).all()
  return json({ reports: results })
}

/** Resolve a report: "restore" puts the book back, "remove" deletes it and its file. */
export async function resolveReport(env: Env, req: Request, owner: User, reportId: string) {
  const { action } = await readJson<{ action?: string }>(req)
  const r = await env.DB.prepare('SELECT book_id FROM reports WHERE id = ?').bind(reportId).first<{ book_id: string }>()
  if (!r) throw new HttpError(404, 'Report not found.')
  const now = nowIso()
  if (action === 'restore') {
    await env.DB.batch([
      env.DB.prepare("UPDATE reports SET status = 'dismissed', resolved_at = ? WHERE book_id = ? AND status = 'open'").bind(now, r.book_id),
      env.DB.prepare('UPDATE books SET is_hidden = 0 WHERE id = ?').bind(r.book_id),
    ])
  } else if (action === 'remove') {
    const b = await env.DB.prepare('SELECT r2_key, cover_key FROM books WHERE id = ?').bind(r.book_id).first<{ r2_key: string; cover_key: string | null }>()
    if (b) await env.BOOKS.delete(b.cover_key ? [b.r2_key, b.cover_key] : [b.r2_key])
    await env.DB.batch([
      env.DB.prepare('DELETE FROM chunk_fts WHERE book_id = ?').bind(r.book_id),
      env.DB.prepare('DELETE FROM books WHERE id = ?').bind(r.book_id), // reports cascade away
    ])
  } else {
    throw new HttpError(400, 'Unknown action.')
  }
  await audit(env, owner.id, `report.${action}`, r.book_id)
  return json({ ok: true })
}

/** Suspend or reactivate a user. Suspended users are signed out everywhere. */
export async function setUserStatus(env: Env, req: Request, owner: User, userId: string) {
  const { status } = await readJson<{ status?: string }>(req)
  if (status !== 'active' && status !== 'suspended') throw new HttpError(400, 'Unknown status.')
  if (userId === owner.id) throw new HttpError(400, 'You cannot suspend your own account.')
  await env.DB.prepare('UPDATE users SET status = ? WHERE id = ?').bind(status, userId).run()
  if (status === 'suspended') await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId).run()
  await audit(env, owner.id, `user.${status}`, userId)
  return json({ ok: true })
}
