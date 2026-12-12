import { describe, expect, it } from 'vitest'
import { clampToViewport, placeVertically } from '../clamp-to-viewport'

describe('clampToViewport', () => {
  it('keeps the pop-up centred on the selection when there is room', () => {
    expect(clampToViewport(200, 100, 400)).toBe(200)
  })

  it('nudges it inward near the right and left edges', () => {
    expect(clampToViewport(370, 300, 375)).toBe(375 - 150 - 8)
    expect(clampToViewport(10, 300, 375)).toBe(150 + 8)
  })

  it('centres it on the screen when it is as wide as the screen', () => {
    expect(clampToViewport(300, 359, 375)).toBe(187.5)
  })

  it('leaves the position alone before the pop-up has been measured', () => {
    expect(clampToViewport(300, 0, 375)).toBe(300)
  })
})

describe('placeVertically', () => {
  it('opens above the selection when the toolbar fits there', () => {
    expect(placeVertically(500, 520, 250, 812)).toBe(500 - 10 - 250)
  })

  it('opens below a selection near the top of the screen', () => {
    expect(placeVertically(90, 110, 250, 812)).toBe(110 + 10)
  })

  it('uses the roomier side and stays on screen when neither side has room', () => {
    const top = placeVertically(150, 230, 250, 375)
    expect(top).toBeGreaterThanOrEqual(8)
    expect(top + 250).toBeLessThanOrEqual(375 - 8)
  })
})
