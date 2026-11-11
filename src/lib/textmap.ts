// Builds the readable text of a page from pieces (PDF text items or EPUB text nodes),
// remembering where every character came from so the read-aloud highlight can
// point back at the exact spot on the page.

export type TextModel = {
  text: string
  /** For each character of `text`: which piece it came from... */
  seg: number[]
  /** ...and its position inside that piece. */
  off: number[]
}

export function buildModel(pieces: string[]): TextModel {
  let text = ''
  const seg: number[] = []
  const off: number[] = []
  let lastSpace = true
  pieces.forEach((p, i) => {
    for (let j = 0; j < p.length; j++) {
      const ch = p[j]
      if (/\s/.test(ch)) {
        if (!lastSpace) {
          text += ' '
          seg.push(i)
          off.push(j)
          lastSpace = true
        }
      } else {
        text += ch
        seg.push(i)
        off.push(j)
        lastSpace = false
      }
    }
  })
  if (text.endsWith(' ')) {
    text = text.slice(0, -1)
    seg.pop()
    off.pop()
  }
  return { text, seg, off }
}

/** Groups a character range [start, end) by piece: piece index → [first, last+1) offsets in that piece. */
export function rangeByPiece(model: TextModel, start: number, end: number) {
  const out = new Map<number, [number, number]>()
  for (let k = Math.max(0, start); k < Math.min(end, model.text.length); k++) {
    if (model.text[k] === ' ') continue
    const s = model.seg[k]
    const o = model.off[k]
    const cur = out.get(s)
    if (!cur) out.set(s, [o, o + 1])
    else out.set(s, [Math.min(cur[0], o), Math.max(cur[1], o + 1)])
  }
  return out
}
