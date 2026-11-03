import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { OpenAPI } from './backendApi/core/OpenAPI'
// Only Bootstrap's reboot is still third-party (base normalizations the
// custom CSS relies on — global box-sizing, button font inheritance, etc.).
// The full framework shipped ~230 kB of component CSS (buttons, cards,
// navbar, forms, modals…) that this app never uses, and bootstrap-grid was a
// further 51.8 kB of render-blocking CSS for ~13 class usages — grid.scss
// reimplements exactly those.
import "bootstrap/dist/css/bootstrap-reboot.min.css"
import "./assets/css/grid.scss"
import 'react-tooltip/dist/react-tooltip.css'
import './assets/css/index.scss'

// #root is a static element in index.html. If it is ever missing, React's own
// failure is an opaque "Target container is not a DOM element" — this names
// the actual cause instead, and is the only thing standing between a bad
// index.html and a silently blank page.
// `pnpm preview:mock` builds with this set, and its preview server answers
// /api itself (mock/backend.js). Any other build leaves this out entirely.
if (import.meta.env.VITE_MOCK_BACKEND === '1') OpenAPI.BASE = ''

const container = document.getElementById('root')
if (container == null) {
  throw new Error('Mount failed: #root is missing from index.html')
}

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
