export type Theme = 'light' | 'sepia' | 'dark'

export type ReaderHandle = {
  next: () => void
  prev: () => void
  goto: (location: string) => void
  /** Text of the page currently on screen, for read-aloud. */
  getText: () => Promise<string>
  /**
   * Highlights what's being read: a sentence [start, end) and optionally the current word,
   * as offsets into the text returned by getText(). Pass start = -1 to clear.
   */
  highlight: (start: number, end: number, wordStart?: number, wordEnd?: number) => void
  /** True when the last page is showing. */
  atEnd: () => boolean
}

export type ViewProps = {
  data: ArrayBuffer
  /** Saved position: a page number for PDFs, a CFI string for EPUBs. */
  start: string | null
  /** PDF: zoom percent. EPUB: font size percent. */
  zoom: number
  theme: Theme
  /** PDF only: fit the whole page on screen, or fill the width. */
  fit?: 'page' | 'width'
  onLocation: (location: string, pct: number, label: string) => void
  onReady: (totalPages?: number) => void
}
