# Bookshelf

Upload books in batches, read them on any device, and pick up exactly where you left off.
Owned and operated by Ravi Kant Bhagat. © 2026 Ravi Kant Bhagat. All rights reserved.

## What's in Phase 1

- **Accounts:** sign up with name, phone and email (18+ and Terms/Privacy acceptance recorded). Shares its login with PM Launchpad.
- **Batch upload:** drop many PDF or EPUB files at once (up to 50 MB each), set title, author and genre per book or for the whole batch.
- **Reader:** PDF and EPUB, light / sepia / dark themes, zoom or text size, keyboard arrows, swipe and tap zones on phones.
- **Auto-resume:** your position saves a second after each page turn and when you leave; reopening a book jumps straight back.
- **Bookmarks:** named bookmarks you can jump to or delete.
- **Likes and 1–5 star ratings** per book.
- **Genres:** 16 starting genres, filter chips in the library, editable later.
- **Shared library:** the owner can mark books as visible to all users (only books you have rights to).
- **Owner dashboard** (`/dashboard`, owner only): users onboarded, active users, books, time in app, a 30-day chart, users table with name, email, phone, time spent and books (CSV export), and book rankings: most read, most liked, least liked, abandoned.
- **Legal pages:** Terms, Privacy, Copyright, Contact, About, linked in every footer.
- **Installable app (PWA):** "Install" from Chrome on Windows or "Add to Home screen" on Android.

Coming next: AI summaries (Phase 2), ask-the-book Q&A (Phase 3), listen mode (Phase 4).

## Tech

- React + TypeScript + Vite, installable as a PWA
- Supabase (project `pm-launchpad`): login, Postgres database, private file storage
  - Tables: `shelf_genres`, `shelf_members`, `shelf_books`, `shelf_progress`, `shelf_bookmarks`, `shelf_reactions`, `shelf_activity`
  - Storage bucket: `shelf` (private; each user's files live in their own folder)
  - Every table has row-level security: users only ever see their own books and data. Dashboard functions refuse anyone who isn't the owner (`profiles.is_admin = true`).
  - Applied as migrations `shelf_core_schema` and `shelf_functions` (see Supabase → Database → Migrations).
- Hosting: Cloudflare Pages (free, unlimited bandwidth, custom domain later)

## Run it on your computer

Needs Node.js 20 or newer.

```bash
npm install
cp .env.example .env    # already holds the Supabase URL and public key
npm run dev             # opens http://localhost:5173
```

## Put it on GitHub

1. Create an empty repository at https://github.com/new (name: `bookshelf`, Private).
2. In this folder:

```bash
git remote add origin https://github.com/<your-username>/bookshelf.git
git push -u origin main
```

## Deploy free on Cloudflare Pages

1. Sign up at https://dash.cloudflare.com (free).
2. Workers & Pages → Create → Pages → **Connect to Git** → pick the `bookshelf` repo.
3. Build settings:
   - Framework preset: **Vite** (or None)
   - Build command: `npm run build`
   - Build output directory: `dist`
4. Environment variables (Production and Preview):
   - `VITE_SUPABASE_URL` = `https://mtafjtxdnzctgdklallz.supabase.co`
   - `VITE_SUPABASE_ANON_KEY` = the publishable key in `.env.example`
   - `NODE_VERSION` = `22`
5. Save and Deploy. You get a free address like `https://bookshelf-xxx.pages.dev`. Every push to `main` redeploys automatically.

### Then tell Supabase about the new address (required for sign-up emails)

Supabase → Authentication → URL Configuration → **Redirect URLs** → add:

- `https://<your-project>.pages.dev/**`
- `http://localhost:5173/**` (for local testing)

Keep PM Launchpad's existing Site URL as it is.

## Custom domain (later)

Cloudflare Pages → your project → Custom domains → Set up a domain. Free SSL is included.
After it works, add the new domain to Supabase Redirect URLs too.

## Before public launch

- Fill `linkedin`, `address` and `effective` in `src/content/legal.ts`.
- Turn on Supabase → Authentication → **Leaked password protection**.
- Have a lawyer review the legal pages.

## Folder map

```
src/
  pages/        Login, Library, Reader, Dashboard, Settings, Legal
  components/   BatchUpload, EditBook, PdfView, EpubView, BarChart
  lib/          supabase client, auth, activity tracking, formatting helpers
  content/      legal.ts (all legal text and owner details)
```
