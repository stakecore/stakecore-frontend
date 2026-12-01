import { describe, expect, it } from 'vitest'
import { BREATH_PERIOD_MS, breathAt, breathDepth, INHALE_SHARE, MIN_DEPTH } from './heroBreath'

const peakOf = (cycle: number) => (cycle + INHALE_SHARE) * BREATH_PERIOD_MS

describe('breathAt', () => {
  it('starts and ends every breath fully exhaled', () => {
    for (let n = 0; n < 20; n++) {
      expect(breathAt(n * BREATH_PERIOD_MS)).toBeCloseTo(0, 10)
    }
  })

  it('peaks at the end of the inhale, at that breath’s own depth', () => {
    for (let n = 0; n < 20; n++) {
      expect(breathAt(peakOf(n))).toBeCloseTo(breathDepth(n), 10)
    }
  })

  it('stays within 0..1', () => {
    for (let t = 0; t < 10 * BREATH_PERIOD_MS; t += 37) {
      const b = breathAt(t)
      expect(b).toBeGreaterThanOrEqual(0)
      expect(b).toBeLessThanOrEqual(1)
    }
  })

  it('is continuous, including across breath boundaries', () => {
    const step = 1
    for (let t = 0; t < 5 * BREATH_PERIOD_MS; t += step) {
      expect(Math.abs(breathAt(t + step) - breathAt(t))).toBeLessThan(0.002)
    }
  })

  it('inhales faster than it exhales', () => {
    expect(BREATH_PERIOD_MS * INHALE_SHARE).toBeLessThan(BREATH_PERIOD_MS * (1 - INHALE_SHARE))
  })

  it('treats a non-finite clock as exhaled instead of producing NaN', () => {
    expect(breathAt(Number.NaN)).toBe(0)
    expect(breathAt(Number.POSITIVE_INFINITY)).toBe(0)
  })
})

describe('breathDepth', () => {
  it('keeps every breath between MIN_DEPTH and full', () => {
    for (let n = 0; n < 500; n++) {
      const d = breathDepth(n)
      expect(d).toBeGreaterThanOrEqual(MIN_DEPTH)
      expect(d).toBeLessThanOrEqual(1)
    }
  })

  it('varies from breath to breath but is deterministic', () => {
    const depths = Array.from({ length: 12 }, (_, n) => breathDepth(n))
    expect(new Set(depths.map((d) => d.toFixed(3))).size).toBeGreaterThan(8)
    expect(breathDepth(7)).toBe(breathDepth(7))
  })
})
