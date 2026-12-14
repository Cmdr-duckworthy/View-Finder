import { describe, expect, it } from 'vitest'
import { lensMap, parseBlur, supportsBackdropSvgFilter } from './GlassRefraction'
import { deviceRect } from './map/GlassLensLayer'

describe('supportsBackdropSvgFilter', () => {
  it('is on for Chromium browsers and Electron', () => {
    expect(supportsBackdropSvgFilter({ userAgentData: { brands: [{ brand: 'Chromium' }, { brand: 'Google Chrome' }] } })).toBe(true)
  })

  it('is off for Safari and Firefox, which have no userAgentData', () => {
    expect(supportsBackdropSvgFilter({})).toBe(false)
  })

  it('is off for a non-Chromium brand list', () => {
    expect(supportsBackdropSvgFilter({ userAgentData: { brands: [{ brand: 'Not A Brand' }] } })).toBe(false)
  })
})

describe('lensMap', () => {
  const w = 100
  const h = 60
  const map = lensMap(w, h, 10, 20)
  const px = (x: number, y: number): [number, number] => [map[(y * w + x) * 4], map[(y * w + x) * 4 + 1]]

  it('leaves the middle unbent', () => {
    expect(px(50, 30)).toEqual([128, 128])
  })

  it('samples inward at each edge', () => {
    expect(px(0, 30)[0]).toBeGreaterThan(200) // left edge pulls from the right
    expect(px(99, 30)[0]).toBeLessThan(56) // right edge pulls from the left
    expect(px(50, 0)[1]).toBeGreaterThan(200) // top edge pulls from below
    expect(px(50, 59)[1]).toBeLessThan(56) // bottom edge pulls from above
  })

  it('points a corner toward the centre on both axes', () => {
    const [r, g] = px(2, 2)
    expect(r).toBeGreaterThan(128)
    expect(g).toBeGreaterThan(128)
  })
})

describe('parseBlur', () => {
  it('reads the theme blur and saturation', () => {
    expect(parseBlur(' blur(4px) saturate(150%)')).toEqual({ blur: 4, saturate: 1.5 })
  })

  it('is null when the theme has blur off', () => {
    expect(parseBlur(' none')).toBeNull()
  })
})

describe('deviceRect', () => {
  const canvas = { x: 0, y: 0, width: 400, height: 800 }

  it('flips a panel into GL coordinates at 2x', () => {
    expect(deviceRect({ x: 10, y: 20, width: 100, height: 50 }, canvas, 2, 800, 1600)).toEqual([20, 1460, 220, 1560])
  })

  it('clips a sheet hanging off the bottom', () => {
    expect(deviceRect({ x: 0, y: 700, width: 400, height: 300 }, canvas, 1, 400, 800)).toEqual([0, 0, 400, 100])
  })

  it('is null for a panel off the map', () => {
    expect(deviceRect({ x: 500, y: 0, width: 50, height: 50 }, canvas, 1, 400, 800)).toBeNull()
  })
})
