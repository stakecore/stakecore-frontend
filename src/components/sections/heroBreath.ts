// Breathing envelope for the hero rune field: elapsed ms → 0 (fully exhaled)
// .. depth of the current breath (≤ 1, fully inhaled). The shader turns that
// into an expansion of the ring pattern plus how agitated it is.
//
// The cycle is asymmetric on purpose — a resting breath draws in faster than
// it lets go — and each half is a half-cosine, so velocity is zero at both
// turning points. A plain sine would also be smooth, but its equal halves read
// as a mechanical pulse rather than a breath.
//
// Each breath also goes to its own depth, between MIN_DEPTH and 1. Identical
// breaths read as a metronome. Varying only the depth keeps the envelope
// continuous for free: every cycle starts and ends at exactly 0, so scaling
// one cycle can't open a seam with its neighbours.
export const BREATH_PERIOD_MS = 8000
export const INHALE_SHARE = 0.4
export const MIN_DEPTH = 0.6

// Deterministic per-breath depth in [MIN_DEPTH, 1]. A sine hash rather than
// Math.random so a given moment always renders the same frame.
export const breathDepth = (cycle: number): number => {
  const h = Math.sin(cycle * 12.9898 + 78.233) * 43758.5453
  return MIN_DEPTH + (1 - MIN_DEPTH) * (h - Math.floor(h))
}

export const breathAt = (elapsedMs: number): number => {
  if (!Number.isFinite(elapsedMs)) return 0
  const cycles = elapsedMs / BREATH_PERIOD_MS
  const cycle = Math.floor(cycles)
  const t = cycles - cycle
  const shape = t < INHALE_SHARE
    ? 0.5 - 0.5 * Math.cos((Math.PI * t) / INHALE_SHARE)
    : 0.5 + 0.5 * Math.cos((Math.PI * (t - INHALE_SHARE)) / (1 - INHALE_SHARE))
  return shape * breathDepth(cycle)
}
