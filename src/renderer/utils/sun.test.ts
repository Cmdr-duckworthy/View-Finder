import { describe, expect, it } from 'vitest'
import { goldenHours, lightingFor, sunPosition } from './sun'

const sydney = { lat: -33.87, lng: 151.21 }

describe('sunPosition', () => {
  it('puts the Sydney midsummer noon sun high in the north', () => {
    // 2026-12-21 12:55 AEDT = 01:55 UTC, near solar noon.
    const p = sunPosition(new Date('2026-12-21T01:55:00Z'), sydney.lat, sydney.lng)
    expect(p.altitudeDeg).toBeGreaterThan(78)
    expect(p.altitudeDeg).toBeLessThan(81)
  })

  it('sets in the west-southwest on a Sydney summer evening', () => {
    // Sunset is about 20:00 AEDT (09:00 UTC) in mid December.
    const p = sunPosition(new Date('2026-12-15T09:00:00Z'), sydney.lat, sydney.lng)
    expect(Math.abs(p.altitudeDeg)).toBeLessThan(2)
    expect(p.azimuthDeg).toBeGreaterThan(235)
    expect(p.azimuthDeg).toBeLessThan(250)
  })
})

describe('goldenHours', () => {
  it('finds a morning and an evening golden hour around sunrise and sunset', () => {
    // From 2026-12-15 00:00 AEDT.
    const g = goldenHours(new Date('2026-12-14T13:00:00Z'), sydney.lat, sydney.lng)
    expect(g.morning).toBeDefined()
    expect(g.evening).toBeDefined()
    // Sunrise ~05:40 AEDT (18:40 UTC the day before), sunset ~20:00 AEDT.
    expect(g.morning!.start.toISOString()).toMatch(/^2026-12-14T18:/)
    expect(g.evening!.end.toISOString()).toMatch(/^2026-12-15T09:/)
    expect(g.morning!.azimuthDeg).toBeGreaterThan(105)
    expect(g.morning!.azimuthDeg).toBeLessThan(125)
  })

  it('has no golden hour in polar day', () => {
    const g = goldenHours(new Date('2026-06-21T00:00:00Z'), 80, 15)
    expect(g.morning).toBeUndefined()
    expect(g.evening).toBeUndefined()
  })
})

describe('lightingFor', () => {
  it('names the light by where the sun is relative to the shot', () => {
    expect(lightingFor(270, 270)).toMatch(/backlit/)
    expect(lightingFor(90, 270)).toMatch(/front-lit/)
    expect(lightingFor(0, 270)).toBe('side-lit')
  })
})
