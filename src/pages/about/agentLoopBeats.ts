// The incident loop behind agentLoop.tsx, as a pure step function.
//
// The pipeline is one straight rail with a gate in it. Every incident runs the
// same six stops in order; the gate decides what the last two say:
//
//   Error → Alert → Agent → ◆ Evaluate agent permissions → Action → Outcome
//                             permitted:     moves the job      job runs again
//                             not permitted: says so            engineer takes over
//
// The stage names are the same on both paths, so the rail is one fixed map
// and nothing on it gives the verdict away before the gate is reached. Only
// the sentences written at the gate and after it differ.
//
// An incident is always N_STEPS steps long, run strictly in order. A step is
// written when it starts and stays on the record when it finishes, so the
// picture accumulates and is only cleared when the next standby begins:
//
//   standby → step 0 → step 1 → … → step 5 → complete → standby → …
//             (each step joins the record as the next one starts)
//
// Incidents alternate between the two outcomes, starting with the agent's own
// fix, so the same path never runs twice in a row and a visitor has seen both
// within two incidents. The alternation is a storytelling choice, NOT a
// measured rate.
//
// Nothing here draws a random number, so the sequence can be asserted exactly
// and the picture does the same thing on every visit.

export type Outcome = 'resolved' | 'handoff'
export type Phase = 'standby' | 'running' | 'complete'
// `blocked` is the gate saying no: not a failure, the restriction working.
export type Tone = 'bad' | 'neutral' | 'good' | 'blocked'

export interface Step {
  stage: string
  text: string
  // Colours the step's marker once it is on the record.
  tone: Tone
}

export interface Frame {
  // Incidents started so far; 0 before the first.
  incident: number
  // How the current incident ends. Fixed when it starts.
  outcome: Outcome
  // Index of the step in progress, or null on standby and once complete.
  active: number | null
  // How many steps have finished. They stay on the record until standby.
  recorded: number
}

// What both outcomes have in common: everything up to the agent holding the
// alert.
const LEAD: readonly Step[] = [
  { stage: 'Error', text: 'An unexpected error takes a job down.', tone: 'bad' },
  { stage: 'Alert', text: 'Grafana posts it to the Telegram channel.', tone: 'neutral' },
  { stage: 'Agent', text: 'The AI agent watching the channel picks it up.', tone: 'neutral' },
]

// Position of the gate on the rail. Drawn as a diamond rather than a circle.
export const GATE_INDEX = LEAD.length
export const GATE_STAGE = 'Evaluate agent permissions'

export const PATHS: Record<Outcome, readonly Step[]> = {
  resolved: [
    ...LEAD,
    { stage: GATE_STAGE, text: 'Permitted: moving the job is within its role.', tone: 'neutral' },
    { stage: 'Action', text: 'It moves the job to a healthy node.', tone: 'neutral' },
    { stage: 'Outcome', text: 'The job is running again.', tone: 'good' },
  ],
  handoff: [
    ...LEAD,
    { stage: GATE_STAGE, text: 'Not permitted: the fix needs more access.', tone: 'blocked' },
    { stage: 'Action', text: 'It says so in the Telegram channel.', tone: 'neutral' },
    { stage: 'Outcome', text: 'An engineer takes over.', tone: 'neutral' },
  ],
}

export const N_STEPS = PATHS.resolved.length

// The steps an incident with this outcome runs, in order.
export const pathOf = (outcome: Outcome): readonly Step[] => PATHS[outcome]

export const INITIAL_FRAME: Frame = {
  incident: 0,
  outcome: 'resolved',
  active: null,
  recorded: 0,
}

export function phaseOf(frame: Frame): Phase {
  if (frame.active != null) return 'running'
  return frame.recorded >= N_STEPS ? 'complete' : 'standby'
}

// How long each phase holds. A finished record stays up longest: it is the
// frame that says what happened, and the one worth reading.
export const DWELL_MS: Record<'standby' | 'step' | 'complete', number> = {
  standby: 2400,
  step: 1500,
  complete: 3600,
}

export function dwellOf(frame: Frame): number {
  const phase = phaseOf(frame)
  return phase === 'running' ? DWELL_MS.step : DWELL_MS[phase]
}

// The line above the pipeline. The gate gets its own while it runs; a
// finished incident is named by its outcome.
export const STATUS: Record<'standby' | 'running' | 'gate' | Outcome, string> = {
  standby: 'Agent on standby',
  running: 'Incident in progress',
  gate: 'Evaluating agent permissions',
  resolved: 'Resolved by the agent',
  handoff: 'Handed to an engineer',
}

export function statusOf(frame: Frame): keyof typeof STATUS {
  const phase = phaseOf(frame)
  if (phase === 'complete') return frame.outcome
  if (frame.active === GATE_INDEX) return 'gate'
  return phase
}

export function nextFrame(frame: Frame): Frame {
  switch (phaseOf(frame)) {
    case 'standby': {
      const incident = frame.incident + 1
      const outcome: Outcome = incident % 2 === 1 ? 'resolved' : 'handoff'
      return { incident, outcome, active: 0, recorded: 0 }
    }
    case 'running': {
      const finished = (frame.active ?? 0) + 1
      return { ...frame, active: finished < N_STEPS ? finished : null, recorded: finished }
    }
    case 'complete':
      return { ...frame, active: null, recorded: 0 }
  }
}

// What a reduced-motion visitor sees instead of the loop: the first incident
// with every step on the record.
export const STILL_FRAME: Frame = (() => {
  let frame = nextFrame(INITIAL_FRAME)
  for (let i = 0; i < 20 && phaseOf(frame) !== 'complete'; i++) frame = nextFrame(frame)
  return frame
})()
