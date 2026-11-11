import { Fragment, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { LEGAL } from '../content/legal'

// Tiny renderer for the legal text: ## headings, - bullets, 1. lists,
// **bold** and [links](url). Keeps the content easy to edit as plain text.
function inline(text: string): ReactNode[] {
  const out: ReactNode[] = []
  const re = /\*\*(.+?)\*\*|\[(.+?)\]\((.+?)\)/g
  let last = 0
  let m: RegExpExecArray | null
  let k = 0
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index))
    if (m[1]) out.push(<strong key={k++}>{m[1]}</strong>)
    else if (m[3].startsWith('/')) out.push(<Link key={k++} to={m[3]}>{m[2]}</Link>)
    else out.push(<a key={k++} href={m[3]} target={m[3].startsWith('http') ? '_blank' : undefined} rel="noreferrer">{m[2]}</a>)
    last = m.index + m[0].length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

function render(body: string) {
  const blocks = body.split(/\n\n+/)
  return blocks.map((b, i) => {
    const lines = b.split('\n')
    if (b.startsWith('## ')) return <h2 key={i}>{b.slice(3)}</h2>
    const bullets = lines.filter((l) => l.startsWith('- '))
    const numbered = lines.filter((l) => /^\d+\. /.test(l))
    const lead = lines.filter((l) => !l.startsWith('- ') && !/^\d+\. /.test(l))
    return (
      <Fragment key={i}>
        {lead.length > 0 && <p>{inline(lead.join(' '))}</p>}
        {bullets.length > 0 && <ul>{bullets.map((l, j) => <li key={j}>{inline(l.slice(2))}</li>)}</ul>}
        {numbered.length > 0 && <ol>{numbered.map((l, j) => <li key={j}>{inline(l.replace(/^\d+\. /, ''))}</li>)}</ol>}
      </Fragment>
    )
  })
}

export default function LegalPage({ page }: { page: string }) {
  const doc = LEGAL[page]
  if (!doc) return null
  return (
    <article className="legal card">
      <h1>{doc.title}</h1>
      {render(doc.body)}
    </article>
  )
}
