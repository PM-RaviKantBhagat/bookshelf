// Makes cover thumbnails: page 1 of a PDF, or the cover image inside an EPUB.
// Runs in the reader's browser, then uploads a small JPEG to Bookshelf.
import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import ePub from 'epubjs'
import { api, type Book } from './api'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
const WIDTH = 360 // thumbnail width in pixels (sharp on phones, ~20-40 KB)

function canvasToJpeg(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.82))
}

async function pdfCover(source: { data?: ArrayBuffer; url?: string }): Promise<Blob | null> {
  const task = pdfjs.getDocument(
    source.data
      ? { data: new Uint8Array(source.data) }
      // Only the bytes needed for page 1 are fetched, not the whole book.
      : { url: source.url!, disableAutoFetch: true, disableStream: true, rangeChunkSize: 65536 },
  )
  try {
    const doc = await task.promise
    const page = await doc.getPage(1)
    const base = page.getViewport({ scale: 1 })
    const vp = page.getViewport({ scale: WIDTH / base.width })
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(vp.width)
    canvas.height = Math.round(vp.height)
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvas, viewport: vp }).promise
    return await canvasToJpeg(canvas)
  } finally {
    task.destroy()
  }
}

async function epubCover(data: ArrayBuffer): Promise<Blob | null> {
  const book = ePub(data as unknown as string)
  try {
    await book.ready
    const url = await book.coverUrl()
    if (!url) return null
    const img = new Image()
    img.src = url
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = WIDTH
    canvas.height = Math.round((img.naturalHeight / img.naturalWidth) * WIDTH)
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
    return await canvasToJpeg(canvas)
  } finally {
    book.destroy()
  }
}

/** Cover from a file the person is uploading right now (no download needed). */
export async function coverFromFile(file: File, format: 'pdf' | 'epub') {
  const data = await file.arrayBuffer()
  return format === 'pdf' ? pdfCover({ data }) : epubCover(data)
}

/** Cover for a book already on Bookshelf. */
export async function coverForBook(book: Book) {
  return book.format === 'pdf' ? pdfCover({ url: api.fileUrl(book.id) }) : epubCover(await api.bookFile(book.id))
}

/**
 * Creates covers for books that don't have one, one at a time in the background.
 * onProgress is called after each book so the screen can show the new cover.
 */
const TRIED_KEY = 'bookshelf.coverTried'
function tried(): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(TRIED_KEY) ?? '[]')) } catch { return new Set() }
}
function markTried(id: string) {
  try {
    const t = tried()
    t.add(id)
    localStorage.setItem(TRIED_KEY, JSON.stringify([...t].slice(-2000)))
  } catch { /* private mode */ }
}

/** Books that still need a cover attempt on this device. */
export function needsCover(books: Book[]) {
  const t = tried()
  return books.filter((b) => !b.has_cover && !t.has(b.id))
}

export async function fillMissingCovers(books: Book[], onProgress: (bookId: string, made: boolean, done: number, total: number) => void) {
  let done = 0
  for (const b of books) {
    let made = false
    try {
      // A damaged or unusual file must never block the rest: give each book 40 seconds.
      const blob = await Promise.race([
        coverForBook(b),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 40_000)),
      ])
      if (blob) {
        await api.uploadCover(b.id, blob)
        made = true
      }
    } catch {
      // A broken or unusual file keeps its colour cover; nothing else is affected.
    }
    if (!made) markTried(b.id) // e.g. an EPUB with no cover image: don't download it again
    done++
    onProgress(b.id, made, done, books.length)
  }
}
