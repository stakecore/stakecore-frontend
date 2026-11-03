// @vitest-environment happy-dom

import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

const swrResult = { data: undefined as unknown, error: null as unknown, isLoading: false }
vi.mock('swr', () => ({ default: () => swrResult }))

import Portfolio from './portfolio'

const renderPortfolio = (data: unknown) => {
  Object.assign(swrResult, { data, error: null, isLoading: false })
  return render(<MemoryRouter><Portfolio /></MemoryRouter>)
}

const tileApy = (href: string) =>
  document.querySelector(`a[href="${href}"] .protocols-tile-apy-value`)?.textContent

afterEach(cleanup)

describe('Portfolio APY', () => {
  it("puts each protocol's APY in its own tile", () => {
    // Keys are `${chain}:${protocol}`: Chain FLARE=0 SONGBIRD=1 AVALANCHE=2,
    // Protocol FSP=0 VALIDATOR=1.
    renderPortfolio(new Map([
      ['0:1', 0.1],
      ['0:0', 0.015],
      ['1:0', 0.117],
      ['2:1', 0.057],
    ]))

    expect(tileApy('/flare/validator')).toBe(`10.0%`)
    expect(tileApy('/flare/fsp')).toBe('1.50%')
    expect(tileApy('/songbird/fsp')).toBe('11.7%')
    expect(tileApy('/avalanche/validator')).toBe('5.70%')
  })

  it('shows the placeholder while loading, keeping the row in place', () => {
    renderPortfolio(undefined)

    expect(tileApy('/flare/validator')).toBe('—')
    expect(document.querySelectorAll('.protocols-tile-apy')).toHaveLength(4)
  })

  it('shows the placeholder for a protocol the backend omitted', () => {
    renderPortfolio(new Map([['0:1', 0.1]]))

    expect(tileApy('/flare/validator')).toBe('10.0%')
    expect(tileApy('/avalanche/validator')).toBe('—')
  })
})
