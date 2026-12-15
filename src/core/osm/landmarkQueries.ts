import type { BBox } from '../geo/types'
import type { OverpassResponse } from './overpassClient'

// Notable structures and landforms for photographer mode. Structures must
// carry a wikidata tag - without it a city returns every phone tower and
// footbridge. Landforms only need a name; they're rare enough already.
// Peaks are left out: the viewpoint query already pins them.
export type LandmarkKind =
  | 'tower'
  | 'lighthouse'
  | 'bridge'
  | 'castle'
  | 'monument'
  | 'building'
  | 'attraction'
  | 'volcano'
  | 'cliff'
  | 'rock'
  | 'arch'
  | 'waterfall'
  | 'gorge'

export interface Landmark {
  id: string
  name: string
  lat: number
  lng: number
  kind: LandmarkKind
  // From the height tag when mapped, else a typical value for the kind.
  heightMeters: number
  heightEstimated: boolean
}

// shortcut: one rough height per kind, used only when OSM has no height tag;
// upgrade to Wikidata's height (P2048) if estimates prove too far off.
const TYPICAL_HEIGHT_M: Record<LandmarkKind, number> = {
  tower: 60,
  lighthouse: 25,
  bridge: 40,
  castle: 25,
  monument: 15,
  building: 40,
  attraction: 20,
  volcano: 300,
  cliff: 50,
  rock: 20,
  arch: 15,
  waterfall: 30,
  gorge: 80
}

export function buildLandmarkQuery(bbox: BBox): string {
  const b = `${bbox.south},${bbox.west},${bbox.north},${bbox.east}`
  return `[out:json][timeout:25];
(
  nwr["man_made"~"^(tower|lighthouse|bridge|obelisk)$"]["name"]["wikidata"](${b});
  nwr["historic"~"^(castle|fort|monument|memorial)$"]["name"]["wikidata"](${b});
  nwr["building"~"^(cathedral|church|temple|mosque)$"]["name"]["wikidata"](${b});
  nwr["tourism"="attraction"]["name"]["wikidata"](${b});
  nwr["natural"~"^(volcano|cliff|rock|bare_rock|stone|arch|gorge)$"]["name"](${b});
  nwr["waterway"="waterfall"]["name"](${b});
);
out center tags;`
}

function kindFromTags(t: Record<string, string>): LandmarkKind | null {
  if (t.man_made === 'lighthouse') return 'lighthouse'
  if (t.man_made === 'tower') return 'tower'
  if (t.man_made === 'bridge') return 'bridge'
  if (t.man_made === 'obelisk' || t.historic === 'monument' || t.historic === 'memorial') return 'monument'
  if (t.historic === 'castle' || t.historic === 'fort') return 'castle'
  if (t.waterway === 'waterfall') return 'waterfall'
  if (t.natural === 'volcano') return 'volcano'
  if (t.natural === 'cliff') return 'cliff'
  if (t.natural === 'arch') return 'arch'
  if (t.natural === 'gorge') return 'gorge'
  if (t.natural === 'rock' || t.natural === 'bare_rock' || t.natural === 'stone') return 'rock'
  if (t.building) return 'building'
  if (t.tourism === 'attraction') return 'attraction'
  return null
}

// OSM height values are metres, sometimes written "120 m"; feet ("400'")
// are rare and skipped rather than guessed.
export function parseHeight(raw: string | undefined): number | null {
  const m = raw?.trim().match(/^(\d+(?:\.\d+)?)\s*(m)?$/)
  const value = m ? Number(m[1]) : NaN
  return value > 0 ? value : null
}

export function parseLandmarks(response: OverpassResponse): Landmark[] {
  const seen = new Set<string>()
  const landmarks: Landmark[] = []
  for (const el of response.elements) {
    const t = el.tags ?? {}
    const lat = el.lat ?? el.center?.lat
    const lng = el.lon ?? el.center?.lon
    const kind = kindFromTags(t)
    if (!t.name || !kind || lat === undefined || lng === undefined) continue
    // A landmark is often mapped twice (a node and its outline) - keep one.
    const dedupeKey = t.wikidata ?? `${t.name}:${kind}`
    if (seen.has(dedupeKey)) continue
    seen.add(dedupeKey)
    const height = parseHeight(t.height)
    landmarks.push({
      id: `osm:${el.type}:${el.id}`,
      name: t.name,
      lat,
      lng,
      kind,
      heightMeters: height ?? TYPICAL_HEIGHT_M[kind],
      heightEstimated: height === null
    })
  }
  return landmarks
}
