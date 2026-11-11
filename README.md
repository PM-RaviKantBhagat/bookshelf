# Bookshelf

Upload books in batches, read them on any device, and pick up exactly where you left off.
Owned and operated by Ravi Kant Bhagat. © 2026 Ravi Kant Bhagat. All rights reserved.

## What's in it

- **Accounts:** Bookshelf's own login. Email and phone are required, LinkedIn is optional, plus 18+ and Terms acceptance. Passwords are stored only as PBKDF2 hashes.
- **Owner-only uploads:** only the owner can add, edit or delete books; readers request books by email (**Request a book**). The owner uploads many PDF or EPUB files at once (up to 50 MB each), and every file is checked by its contents, not its name.
- **Reader:** PDF and EPUB, light / sepia / dark, zoom or text size, keyboard arrows, swipe and tap on phones. EPUBs run in a locked-down frame, so scripts inside a book can't run.
- **Auto-resume, bookmarks, likes and 1–5 star ratings.**
- **Genres** with filter chips, and a **shared library** that only the owner can add to.
- **Report this book** on shared-library books. A report hides the book at once and puts it in the owner's takedown queue.
- **Owner dashboard** (`/dashboard`, owner only):
  - users, active users, books, time in app, storage used, and a 30-day chart
  - every user's name, email, phone, LinkedIn, time spent and books, with CSV export, plus suspend and reactivate
  - book rankings: most read, most liked, least liked, abandoned
  - the takedown queue, with restore or remove
- **Account page:** edit details, change password (signs out other devices), permanently delete account.
- **Legal pages:** Terms, Privacy, Copyright, Contact, About.
- **Installable app (PWA)** on Windows and Android.

Coming next: AI summaries (Phase 2), ask-the-book Q&A (Phase 3), listen mode (Phase 4).

## Tech

Everything runs on Cloudflare, separate from every other project.

- **Frontend:** React + TypeScript + Vite, served as static files (`dist/`).
- **Backend:** a Cloudflare Worker (`worker/`) answering `/api/*`.
- **Database:** Cloudflare D1 (`bookshelf-db`). Tables are created automatically on first run (`worker/schema.ts`).
- **Book files:** Cloudflare R2 (`bookshelf-books`). Files are private and served only through the Worker after a permission check.
- **Owner:** the account signed up with `OWNER_EMAIL` (in `wrangler.jsonc`) gets the dashboard.

### Security built in

- Session cookies are HttpOnly, Secure and SameSite, so other sites and scripts can't read them. Every write request needs a same-site origin and a custom header, which blocks cross-site attacks.
- Rate limits:
  - logins: 8 per email per 15 minutes
  - sign-ups: 20 per hour per network
  - reports: 10 per day per user
- Storage: only the owner uploads, and uploads stop at 9.5 GB so you stay inside R2's free 10 GB.
- Every request is permission-checked on the server. Other people's books return "not found".
- A strict Content-Security-Policy, HSTS, no framing, and no sniffing.
- An audit log of owner actions (library changes, takedowns, suspensions).
- 47 automated checks were run locally before release: access control, fake files, oversize files, SQL injection, cross-site requests, rate limits, suspension and account deletion.

## Run it on your computer

Needs Node.js 20 or newer.

```bash
npm install
npm run build
npx wrangler dev        # full app with a local test database and file store at http://localhost:8787
```

## Deploying

Pushing to `main` on GitHub makes Cloudflare build and deploy automatically (Workers Builds).

- **One-time:** enable **R2** in the Cloudflare dashboard (Storage & databases → R2). Cloudflare may ask for a card; usage inside the free limits is not charged.
- D1 and R2 are created automatically on the first deploy.
- **Right after the first deploy,** sign up with the owner email so nobody else can register it first.

## Custom domain (later)

Cloudflare → your Worker → Settings → Domains & Routes → Add Domain. Free SSL is included.

## Before public launch

- Fill `linkedin`, `address` and `effective` in `src/content/legal.ts`.
- Add an email service for password-reset emails. Until then, resets are handled by the owner over email.
- Have a lawyer review the legal pages.

## Folder map

```
src/
  pages/        Login, Library, Reader, Dashboard, Settings, Legal
  components/   BatchUpload, EditBook, PdfView, EpubView, BarChart
  lib/          api client, auth, activity tracking, formatting helpers
worker/         Cloudflare Worker: index (routes), auth, books, admin, schema, util
  content/      legal.ts (all legal text and owner details)
```

## Security check (Nov 2026)

- **Bots:** sign-up and login have a hidden trap field and a minimum fill time, on top of rate limits (20 sign-ups/hour and 60/day per network; 8 login tries per 15 min per email).
- **Backups:** every day at 02:17 India time the Worker saves the database to the private R2 bucket (`_backups/YYYY-MM-DD.json.gz`, last 14 days kept) and clears expired sign-ins. Cloudflare D1 also keeps its own point-in-time history ("Time Travel").
- **Android signing key:** stored only as GitHub Actions secrets `ANDROID_KEYSTORE_BASE64` and `ANDROID_KEYSTORE_PASSWORD`, never in the code.
- **Packages:** checked with `npm audit`; the EPUB reader's XML library is pinned to a patched version via `overrides`.
