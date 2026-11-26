import { useEffect, useState } from 'react'
import {
  GATE_INDEX,
  INITIAL_FRAME,
  N_STEPS,
  STATUS,
  STILL_FRAME,
  dwellOf,
  nextFrame,
  pathOf,
  statusOf,
  type Frame,
  type Step,
  type Tone,
} from './agentLoopBeats'
import './agentLoop.scss'

// Incident pipeline: what happens when the cluster raises an alert.
//
// One straight rail, read top to bottom like a job log: the error, the alert,
// the agent picking it up, a permissions gate, what the agent does, and how it
// ends. The gate is a diamond rather than a circle — the one stop that decides
// rather than reports.
//
// Every stop carries its stage name from the start; that is the map, and it is
// the same for both outcomes. What an incident adds is the record: each
// step's sentence is written as the step begins and stays once it has
// finished, its marker fills in, and the rail is drawn through to the next
// stop. Nothing on the record changes again. The finished record holds for a
// moment, then clears for the next standby.
//
// agentLoopBeats.ts owns the sequence and the copy.

type StopState = 'pending' | 'active' | 'recorded'

// A check for a step that went as intended, a bang for the failure itself, a
// bar for the gate closing.
const GLYPHS: Record<Tone, string> = {
  bad: 'M6 2.6v4.2M6 9.3v.1',
  neutral: 'M2.6 6.4 5 8.8l4.4-5.4',
  good: 'M2.6 6.4 5 8.8l4.4-5.4',
  blocked: 'M3.2 6h5.6',
}

const stateAt = (frame: Frame, index: number): StopState =>
  index < frame.recorded ? 'recorded' : index === frame.active ? 'active' : 'pending'

const slotOf = (index: number) => String(index + 1).padStart(2, '0')

const Stop = ({ index, step, state, gate, link }: {
  index: number
  step: Step
  state: StopState
  gate: boolean
  // Whether a link runs from this stop down to the next one.
  link: boolean
}) => {
  // The sentence is not rendered until the step starts, rather than rendered
  // and faded in: text at partial opacity is text below contrast, and the axe
  // scan can land on any frame of the loop.
  const written = state === 'active' || state === 'recorded'
  return (
    <li className="agent-loop-step" data-state={state} data-tone={step.tone} data-gate={gate || undefined}>
      <span className="agent-loop-marker">
        <svg viewBox="0 0 12 12" aria-hidden="true">
          <path d={GLYPHS[step.tone]} />
        </svg>
      </span>
      {link && <span className="agent-loop-link" />}
      <div className="agent-loop-step-body">
        <div className="agent-loop-step-head">
          <span className="agent-loop-step-index">{slotOf(index)}</span>
          <span className="agent-loop-step-stage">{step.stage}</span>
        </div>
        {written && <p className="agent-loop-step-text">{step.text}</p>}
      </div>
    </li>
  )
}

const AgentLoop = () => {
  // Reduced motion gets one finished record and no timer at all. There is
  // nothing focusable in here to pause the loop with, so this is its only off
  // switch — the same trade the stack carousels make (see useMarquee.ts).
  const [reduced] = useState(
    () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  )
  const [frame, setFrame] = useState(reduced ? STILL_FRAME : INITIAL_FRAME)
  const [hidden, setHidden] = useState(() => document.hidden)

  useEffect(() => {
    const onVisibility = () => setHidden(document.hidden)
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  // One timeout per frame rather than an interval: phases hold for different
  // lengths, and a backgrounded tab should stop mid-incident and pick up from
  // the same step when it returns.
  useEffect(() => {
    if (reduced || hidden) return
    const timer = setTimeout(() => setFrame(nextFrame), dwellOf(frame))
    return () => clearTimeout(timer)
  }, [frame, reduced, hidden])

  const status = statusOf(frame)

  return (
    <div
      className="agent-loop"
      role="img"
      aria-label="Incident handling, shown as a single pipeline with a permissions gate. An unexpected error takes a job down, Grafana posts the alert to a Telegram channel, and an AI agent watching that channel picks it up. The agent's permissions are then evaluated. If they allow the fix, the agent moves the job to a healthy node and the job runs again. If they do not, it says so in the channel and an engineer takes over."
    >
      <p className="agent-loop-status" data-status={status}>
        <span className="agent-loop-status-dot" />
        {STATUS[status]}
      </p>

      <ol className="agent-loop-rail">
        {/* Keyed by stage, which both outcomes share, so a stop keeps its
            element — and its transitions — from one incident to the next. */}
        {pathOf(frame.outcome).map((step, i) => (
          <Stop
            key={step.stage}
            index={i}
            step={step}
            state={stateAt(frame, i)}
            gate={i === GATE_INDEX}
            link={i < N_STEPS - 1}
          />
        ))}
      </ol>
    </div>
  )
}

export default AgentLoop
