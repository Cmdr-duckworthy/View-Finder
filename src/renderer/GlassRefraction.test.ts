import { describe, expect, it } from 'vitest'
import { supportsBackdropSvgFilter } from './GlassRefraction'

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
