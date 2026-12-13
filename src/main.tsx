import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { AuthProvider } from './lib/auth'
import App from './App'
import { applyTheme } from './lib/theme'
import { registerSW } from 'virtual:pwa-register'

// Install/refresh the offline helper; when a new version is deployed, it reloads into it automatically.
registerSW({ immediate: true })
import '@fontsource-variable/bitter'
import '@fontsource-variable/commissioner'
import '@fontsource-variable/source-code-pro'
import './styles.css'

applyTheme()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
)
