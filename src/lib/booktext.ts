// Prepares a book's text for AI summaries and "Ask the book": extracts the text,
// splits it into passages labelled with their page (PDF) or chapter (EPUB),
// and uploads them in small parts. Runs in the owner's browser.
import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import ePub, { type NavItem } from 'epubjs'
import { api, type Book, type TextChunk } from './api'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
const TARGET = 1100 // characters per passage

type Block = { label: string; text: string }

function toChunks(blocks: Block[]): { chunks: TextChunk[]; chars: number } {
  const chunks: TextChunk[] = []
  let chars = 0
  for (const b of blocks) {
    const text = b.text.replace(/\s+/g, ' ').trim()
    chars += text.length
    let i = 0
    while (i < text.length) {
      let end = Math.min(i + TARGET, text.length)
      if (end < text.length) {
        const stop = text.lastIndexOf('. ', end)
        if (stop > i + TARGET * 0.5) end = stop + 1
      }
      const content = text.slice(i, end).trim()
      if (content.length > 20) chunks.push({ idx: chunks.length, label: b.label, content })
      i = end
    }
  }
  return { chunks, chars }
}

async function pdfBlocks(source: { data?: ArrayBuffer; url?: string }): Promise<Block[]> {
  const task = pdfjs.getDocument(source.data ? { data: new Uint8Array(source.data) } : { url: source.url! })
  try {
    const doc = await task.promise
    const blocks: Block[] = []
    for (let n = 1; n <= doc.numPages; n++) {
      const content = await (await doc.getPage(n)).getTextContent()
      const text = content.items.map((it) => ('str' in it ? it.str + (it.hasEOL ? ' ' : '') : '')).join('')
      blocks.push({ label: `p. ${n}`, text })
    }
    return blocks
  } finally {
    task.destroy()
  }
}

function flatToc(items: NavItem[]): NavItem[] {
  return items.flatMap((i) => [i, ...flatToc(i.subitems ?? [])])
}

async function epubBlocks(data: ArrayBuffer): Promise<Block[]> {
  const book = ePub(data as unknown as string)
  try {
    await book.ready
    const toc = flatToc((await book.loaded.navigation).toc)
    const sections: { href: string; load: (r: unknown) => Promise<Element>; unload: () => void }[] = []
    book.spine.each((s: unknown) => { sections.push(s as (typeof sections)[number]) })
    const blocks: Block[] = []
    for (let i = 0; i < sections.length; i++) {
      const s = sections[i]
      const el = await s.load(book.load.bind(book))
      const text = (el as Element).textContent ?? ''
      s.unload()
      const ch = toc.find((t) => t.href.split('#')[0].endsWith(s.href.split('#')[0]))
      blocks.push({ label: (ch?.label?.trim() || `Section ${i + 1}`).slice(0, 50), text })
    }
    return blocks
  } finally {
    book.destroy()
  }
}

async function upload(bookId: string, blocks: Block[]) {
  const { chunks, chars } = toChunks(blocks)
  const PART = 40
  if (!chunks.length) return api.putText(bookId, { part: 0, chunks: [], done: true, chars: 0 })
  for (let p = 0; p * PART < chunks.length; p++) {
    const slice = chunks.slice(p * PART, (p + 1) * PART)
    const last = (p + 1) * PART >= chunks.length
    await api.putText(bookId, { part: p, chunks: slice, done: last, chars })
  }
}

/** From a file being uploaded right now (no download needed). */
export async function prepareTextFromFile(bookId: string, file: File, format: 'pdf' | 'epub') {
  const data = await file.arrayBuffer()
  await upload(bookId, format === 'pdf' ? await pdfBlocks({ data }) : await epubBlocks(data))
}

/** For a book already on Bookshelf. */
export async function prepareText(book: Book) {
  const blocks = book.format === 'pdf' ? await pdfBlocks({ url: api.fileUrl(book.id) }) : await epubBlocks(await api.bookFile(book.id))
  await upload(book.id, blocks)
}
