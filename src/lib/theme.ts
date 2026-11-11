// Light by default (like PM Launchpad). Readers can switch to Dark or Match device.
export type ThemeChoice = 'light' | 'dark' | 'system'
const KEY = 'bookshelf.theme'

export function getTheme(): ThemeChoice {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'dark' || v === 'system' ? v : 'light'
  } catch {
    return 'light'
  }
}

export function applyTheme(choice: ThemeChoice = getTheme()) {
  const dark = choice === 'dark' || (choice === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0f0e15' : '#f5f5f9')
}

export function setTheme(choice: ThemeChoice) {
  try { localStorage.setItem(KEY, choice) } catch { /* private mode */ }
  applyTheme(choice)
}

window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => {
  if (getTheme() === 'system') applyTheme('system')
})
