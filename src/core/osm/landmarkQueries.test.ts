import { describe, expect, it } from 'vitest'
import { buildLandmarkQuery, parseHeight, parseLandmarks } from './landmarkQueries'

describe('buildLandmarkQuery', () => {
  it('asks for centers so ways and relations get a point', () => {
    const q = buildLandmarkQuery({ west: 151.2, south: -33.9, east: 151.3, north: -33.8 })
    expect(q).toContain('(-33.9,151.2,-33.8,151.3)')
    expect(q).toContain('out center tags;')
  })
})

describe('parseHeight', () => {
  it('reads plain and "m" suffixed metres, rejects the rest', () => {
    expect(parseHeight('134')).toBe(134)
    expect(parseHeight('309.4 m')).toBe(309.4)
    expect(parseHeight("400'")).toBeNull()
    expect(parseHeight('tall')).toBeNull()
    expect(parseHeight(undefined)).toBeNull()
  })
})

describe('parseLandmarks', () => {
  it('classifies, takes way centers, dedupes by wikidata and estimates missing heights', () => {
    const landmarks = parseLandmarks({
      elements: [
        { type: 'node', id: 1, lat: -33.87, lon: 151.21, tags: { man_made: 'tower', name: 'Sydney Tower', height: '309', wikidata: 'Q1' } },
        { type: 'way', id: 2, center: { lat: -33.85, lon: 151.21 }, tags: { man_made: 'bridge', name: 'Harbour Bridge', wikidata: 'Q2' } },
        { type: 'relation', id: 3, center: { lat: -33.85, lon: 151.21 }, tags: { man_made: 'bridge', name: 'Harbour Bridge', wikidata: 'Q2' } },
        { type: 'node', id: 4, lat: -33.7, lon: 150.3, tags: { natural: 'rock', name: 'Three Sisters' } },
        { type: 'node', id: 5, lat: -33.7, lon: 150.3, tags: { natural: 'rock' } },
        { type: 'way', id: 6, tags: { waterway: 'waterfall', name: 'No centre' } }
      ]
    })
    expect(landmarks).toEqual([
      { id: 'osm:node:1', name: 'Sydney Tower', lat: -33.87, lng: 151.21, kind: 'tower', heightMeters: 309, heightEstimated: false },
      { id: 'osm:way:2', name: 'Harbour Bridge', lat: -33.85, lng: 151.21, kind: 'bridge', heightMeters: 40, heightEstimated: true },
      { id: 'osm:node:4', name: 'Three Sisters', lat: -33.7, lng: 150.3, kind: 'rock', heightMeters: 20, heightEstimated: true }
    ])
  })
})
