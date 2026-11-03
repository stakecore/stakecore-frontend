import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

// A stand-in for https://backend.stakecore.org, mounted on the preview server
// when the app is built and served with VITE_MOCK_BACKEND=1 (`pnpm preview:mock`).
// The client then calls its own origin (src/main.tsx), so there is no CORS
// and no second process to keep running.
//
// Responses are snapshots of the live backend in fixtures/, recorded on
// 2026-11-03. Every address gets the same answer: the wallet endpoints serve
// the zero address's snapshot (which holds a little FLR, SGB and AVAX, so the
// "Use your crypto" cards render), and the two validator-delegator endpoints
// return the 404 the live backend gives a wallet that has never delegated.
//
// Two knobs, read at server start:
//   MOCK_LATENCY_MS=800  delay every response, to see loading states
//   MOCK_FAIL=1          answer every request with a 503, to see ServerError

const fixtures = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixtures')
const load = name => JSON.parse(fs.readFileSync(path.join(fixtures, `${name}.json`), 'utf8'))

const routes = [
  [/^\/api\/page\/info$/, () => withFreshActivity(load('page-info'))],
  [/^\/api\/page\/info\/[^/]+$/, () => load('page-user-info')],
  [/^\/api\/fsp\/info\/(flare|songbird)$/, ([, chain]) => load(`fsp-info-${chain}`)],
  [/^\/api\/fsp\/delegator-info\/(flare|songbird)\/[^/]+$/, ([, chain]) => load(`fsp-delegator-${chain}`)],
  [/^\/api\/flare\/validator\/info$/, () => load('flare-validator-info')],
  [/^\/api\/avalanche\/validator\/info$/, () => load('avalanche-validator-info')],
  [/^\/api\/(flare|avalanche)\/validator\/delegator\/[^/]+$/, () => load('validator-delegator-not-found')],
  [/^\/api\/page\/form\/submit$/, () => ({ status: 200 })],
  [/^\/api\/page\/form\/messages$/, () => ({ status: 200, data: [] })],
  [/^\/health$/, () => ({ status: 200 })],
]

// The activity feed renders "x minutes ago", so a snapshot would drift into
// "3 weeks ago". Shift it so the newest entry is always a minute old.
function withFreshActivity(body) {
  const activity = body.data?.activity ?? []
  const newest = Math.max(...activity.map(a => a.timestamp))
  const shift = Math.floor(Date.now() / 1000) - 60 - newest
  for (const a of activity) a.timestamp += shift
  return body
}

export function mockBackend() {
  const latency = Number(process.env.MOCK_LATENCY_MS ?? 0)
  const fail = process.env.MOCK_FAIL === '1'

  const middleware = (req, res, next) => {
    const url = new URL(req.url, 'http://mock')
    if (!url.pathname.startsWith('/api/') && url.pathname !== '/health') return next()

    let body = { status: 404, error: `mock backend: no route for ${url.pathname}` }
    if (fail) {
      body = { status: 503, error: 'mock backend: MOCK_FAIL=1' }
    } else {
      for (const [pattern, handler] of routes) {
        const match = url.pathname.match(pattern)
        if (match) { body = handler(match); break }
      }
    }

    setTimeout(() => {
      res.statusCode = body.status ?? 200
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.end(JSON.stringify(body))
    }, latency)
  }

  return {
    name: 'stakecore-mock-backend',
    configurePreviewServer: server => { server.middlewares.use(middleware) },
  }
}
