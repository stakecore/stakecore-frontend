// @vitest-environment happy-dom

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, cleanup, act } from '@testing-library/react'
import AgentLoop from './agentLoop'
import {
  DWELL_MS,
  GATE_INDEX,
  N_STEPS,
  STATUS,
  pathOf,
  type Outcome,
} from './agentLoopBeats'

const setReducedMotion = (reduce: boolean) => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduce && query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
}

const setHidden = (hidden: boolean) => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
  document.dispatchEvent(new Event('visibilitychange'))
}

// One frame per act: each timeout is armed by the render the last one caused,
// so a single jump of the clock would only fire the first.
const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })

// Standby, then every step of one incident, leaving its record on screen.
const runIncident = () => {
  advance(DWELL_MS.standby)
  for (let i = 0; i < N_STEPS; i++) advance(DWELL_MS.step)
}

const statesIn = (container: HTMLElement, scope: string) =>
  [...container.querySelectorAll<HTMLElement>(`${scope} .agent-loop-step`)].map(el => el.dataset.state)

const rail = (c: HTMLElement) => statesIn(c, '.agent-loop-rail')
const pending = (n: number) => Array(n).fill('pending')

const text = (i: number, outcome: Outcome = 'resolved') => pathOf(outcome)[i]?.text ?? 'missing step'

beforeEach(() => {
  vi.useFakeTimers()
  setReducedMotion(false)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  delete (document as unknown as Record<string, unknown>).hidden
})

describe('AgentLoop', () => {
  it('describes both outcomes to assistive tech', () => {
    render(<AgentLoop />)
    const label = screen.getByRole('img').getAttribute('aria-label') ?? ''
    // The loop itself is invisible to a screen reader, so the label has to
    // carry the whole story — the gate, and the outcome where it hands off.
    expect(label).toMatch(/agent/i)
    expect(label).toMatch(/permissions/i)
    expect(label).toMatch(/moves/i)
    expect(label).toMatch(/engineer/i)
  })

  it('opens on standby with an empty record', () => {
    const { container } = render(<AgentLoop />)
    expect(screen.getByText(STATUS.standby)).toBeTruthy()
    expect(rail(container)).toEqual(pending(N_STEPS))
    expect(screen.queryByText(text(0))).toBeNull()
  })

  it('draws one straight rail with every stop named before anything has run', () => {
    const { container } = render(<AgentLoop />)
    // One list, no fork: every stop of the incident sits on the same rail.
    expect(container.querySelectorAll('ol')).toHaveLength(1)
    for (const step of pathOf('resolved')) expect(screen.getByText(step.stage)).toBeTruthy()
  })

  it('marks the permissions gate, and only the gate', () => {
    const { container } = render(<AgentLoop />)
    const gates = [...container.querySelectorAll<HTMLElement>('.agent-loop-step')]
      .map((el, i) => (el.dataset.gate != null ? i : null))
      .filter(i => i != null)
    expect(gates).toEqual([GATE_INDEX])
  })

  it('writes a step when it starts and keeps it once it has finished', () => {
    const { container } = render(<AgentLoop />)

    advance(DWELL_MS.standby)
    expect(rail(container)).toEqual(['active', ...pending(N_STEPS - 1)])
    expect(screen.getByText(text(0))).toBeTruthy()
    expect(screen.queryByText(text(1))).toBeNull()

    advance(DWELL_MS.step)
    expect(rail(container)).toEqual(['recorded', 'active', ...pending(N_STEPS - 2)])
    // The finished step is still on screen beside the one now running.
    expect(screen.getByText(text(0))).toBeTruthy()
    expect(screen.getByText(text(1))).toBeTruthy()
  })

  it('names the gate in the status line while it runs', () => {
    render(<AgentLoop />)
    advance(DWELL_MS.standby)
    for (let i = 0; i < GATE_INDEX; i++) advance(DWELL_MS.step)
    expect(screen.getByText(STATUS.gate)).toBeTruthy()
  })

  it('records the whole rail for an incident the agent resolves', () => {
    const { container } = render(<AgentLoop />)
    runIncident()

    expect(rail(container)).toEqual(Array(N_STEPS).fill('recorded'))
    expect(screen.getByText(STATUS.resolved)).toBeTruthy()
    for (let i = 0; i < N_STEPS; i++) expect(screen.getByText(text(i))).toBeTruthy()
    // The other outcome's sentences are never written.
    expect(screen.queryByText(text(GATE_INDEX, 'handoff'))).toBeNull()
  })

  it('takes the other outcome on the very next incident, on the same rail', () => {
    const { container } = render(<AgentLoop />)
    runIncident()
    advance(DWELL_MS.complete)
    runIncident()

    expect(rail(container)).toEqual(Array(N_STEPS).fill('recorded'))
    expect(screen.getByText(STATUS.handoff)).toBeTruthy()
    for (let i = GATE_INDEX; i < N_STEPS; i++) expect(screen.getByText(text(i, 'handoff'))).toBeTruthy()
    expect(container.querySelector('[data-gate]')?.getAttribute('data-tone')).toBe('blocked')
  })

  it('holds one complete record for reduced-motion visitors', () => {
    setReducedMotion(true)
    const { container } = render(<AgentLoop />)
    const still = () => rail(container)
    expect(still()).toEqual(Array(N_STEPS).fill('recorded'))

    advance(60_000)
    expect(still()).toEqual(Array(N_STEPS).fill('recorded'))
    expect(screen.getByText(STATUS.resolved)).toBeTruthy()
  })

  it('stops stepping while the tab is hidden, and resumes when it returns', () => {
    const { container } = render(<AgentLoop />)
    act(() => setHidden(true))

    advance(60_000)
    expect(rail(container)[0]).toBe('pending')

    act(() => setHidden(false))
    advance(DWELL_MS.standby)
    expect(rail(container)[0]).toBe('active')
  })
})
