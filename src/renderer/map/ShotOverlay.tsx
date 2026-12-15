import { useEffect } from 'react'
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'
import { useViewFinderStore } from '../state/store'
import { CATEGORY_COLORS } from '../themes'
import { fieldOfView } from '../utils/camera'
import { goldenHours, lightingFor } from '../utils/sun'
import { baseTextFont } from './mapStyle'
import { visibleCenterOffset } from './mapInsets'
import type { Viewpoint } from '@shared/ipcContract'

// Photographer mode overlay: each photo spot's view cone (the saved
// camera's horizontal angle of view, aimed at the landmark), the golden-hour
// sun directions from the focused spot, and in 3D the landmark raised to
// its height so the cone visibly frames it. Fill and line layers drape over
// the terrain, so all of it reads in the tilted 3D view too.

const CONES = 'shot-cones'
const SUN = 'shot-sun'
const SUBJECT = 'shot-subject'
const PINS_LAYER = 'viewpoints-pins'
const MORNING_COLOR = '#F4B740'
const EVENING_COLOR = '#E8743B'
const EARTH_M_PER_DEG = 111_320

function offset(lat: number, lng: number, bearingDeg: number, meters: number): [number, number] {
  const b = (bearingDeg * Math.PI) / 180
  return [lng + (meters * Math.sin(b)) / (EARTH_M_PER_DEG * Math.cos((lat * Math.PI) / 180)), lat + (meters * Math.cos(b)) / EARTH_M_PER_DEG]
}

function cone(spot: Viewpoint, halfFovDeg: number): GeoJSON.Polygon {
  const s = spot.shot!
  const reach = s.distanceMeters * 1.15
  const ring: [number, number][] = [[spot.lng, spot.lat]]
  for (let i = 0; i <= 12; i++) ring.push(offset(spot.lat, spot.lng, s.bearingDeg - halfFovDeg + (2 * halfFovDeg * i) / 12, reach))
  ring.push([spot.lng, spot.lat])
  return { type: 'Polygon', coordinates: [ring] }
}

const clock = (d: Date): string => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

function sunFeatures(spot: Viewpoint): GeoJSON.Feature[] {
  const s = spot.shot!
  const reach = Math.min(1500, Math.max(200, s.distanceMeters * 0.6))
  const hours = goldenHours(new Date(), spot.lat, spot.lng)
  const features: GeoJSON.Feature[] = []
  for (const [key, label, color] of [
    ['morning', 'Morning', MORNING_COLOR],
    ['evening', 'Evening', EVENING_COLOR]
  ] as const) {
    const h = hours[key]
    if (!h) continue
    const end = offset(spot.lat, spot.lng, h.azimuthDeg, reach)
    features.push(
      { type: 'Feature', properties: { color }, geometry: { type: 'LineString', coordinates: [[spot.lng, spot.lat], end] } },
      {
        type: 'Feature',
        properties: {
          color,
          // Label sits on the far side of the sun marker from the spot.
          anchor: h.azimuthDeg < 180 ? 'left' : 'right',
          label: `${label} golden hour\n${clock(h.start)} to ${clock(h.end)}\n${lightingFor(h.azimuthDeg, s.bearingDeg)}`
        },
        geometry: { type: 'Point', coordinates: end }
      }
    )
  }
  return features
}

function circle(lat: number, lng: number, meters: number): GeoJSON.Polygon {
  const ring = Array.from({ length: 17 }, (_, i) => offset(lat, lng, (i * 360) / 16, meters))
  return { type: 'Polygon', coordinates: [ring] }
}

// 3D: look over the spot's shoulder along the shot, landmark ahead.
export function lookFromShot(map: MapLibreMap, spot: Viewpoint): void {
  const s = spot.shot
  if (!s) return
  // Zoom where the spot-to-landmark line spans about half the screen height.
  const metersPerPixelAtZ0 = 156_543 * Math.cos((spot.lat * Math.PI) / 180)
  const zoom = Math.log2((metersPerPixelAtZ0 * map.getContainer().clientHeight * 0.5) / Math.max(s.distanceMeters, 50))
  map.flyTo({
    // Centred on the landmark and facing along the shot, so the camera sits
    // back over the spot: spot in the foreground, cone leading to the
    // landmark. (A midway centre can land on a valley floor and face a cliff.)
    center: [s.subjectLng, s.subjectLat],
    // Closer in, the camera can end up inside the hill behind the spot.
    zoom: Math.min(14, zoom),
    bearing: s.bearingDeg,
    pitch: 58,
    offset: visibleCenterOffset(map),
    duration: 1400
  })
  // MapLibre can leave the view pivoting on a point at sea level when the
  // terrain under the new centre hadn't loaded yet, which aims the camera
  // into the ground. Once tiles settle, lift the pivot onto the terrain.
  map.once('moveend', () =>
    map.once('idle', () => {
      const ground = map.queryTerrainElevation(map.getCenter())
      if (ground != null && Math.abs(ground - map.getCenterElevation()) > 20) map.setCenterElevation(ground)
    })
  )
}

export function ShotOverlay(): null {
  const map = useViewFinderStore((s) => s.map)
  const photographerMode = useViewFinderStore((s) => s.photographerMode)
  const viewpoints = useViewFinderStore((s) => s.viewpoints)
  const focusedId = useViewFinderStore((s) => s.focusedShotId)
  const camera = useViewFinderStore((s) => s.cameraProfile)
  const target = useViewFinderStore((s) => s.shotTarget)
  const view3d = useViewFinderStore((s) => s.view3d)
  const theme = useViewFinderStore((s) => s.theme)

  useEffect(() => {
    if (!map) return
    const empty: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }
    for (const id of [CONES, SUN, SUBJECT]) map.addSource(id, { type: 'geojson', data: empty })
    const before = map.getLayer(PINS_LAYER) ? PINS_LAYER : undefined
    map.addLayer(
      {
        id: `${CONES}-fill`,
        type: 'fill',
        source: CONES,
        paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['case', ['get', 'focused'], 0.35, 0.08] }
      },
      before
    )
    map.addLayer(
      {
        id: `${CONES}-line`,
        type: 'line',
        source: CONES,
        paint: {
          'line-color': ['get', 'color'],
          'line-width': ['case', ['get', 'focused'], 3, 1],
          'line-opacity': ['case', ['get', 'focused'], 0.95, 0.45]
        }
      },
      before
    )
    map.addLayer(
      {
        id: `${SUN}-line`,
        type: 'line',
        source: SUN,
        filter: ['==', ['geometry-type'], 'LineString'],
        layout: { 'line-cap': 'round' },
        paint: { 'line-color': ['get', 'color'], 'line-width': 4, 'line-dasharray': [1.5, 1.2] }
      },
      before
    )
    map.addLayer({
      id: `${SUN}-sun`,
      type: 'circle',
      source: SUN,
      filter: ['==', ['geometry-type'], 'Point'],
      paint: { 'circle-radius': 7, 'circle-color': ['get', 'color'], 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2 }
    })
    map.addLayer({
      id: `${SUN}-label`,
      type: 'symbol',
      source: SUN,
      filter: ['==', ['geometry-type'], 'Point'],
      layout: {
        'text-field': ['get', 'label'],
        'text-size': 12,
        'text-anchor': ['get', 'anchor'],
        'text-justify': 'auto',
        'text-radial-offset': 1,
        'text-allow-overlap': true,
        ...(baseTextFont(map) ? { 'text-font': baseTextFont(map) } : {})
      },
      paint: { 'text-color': '#3b2a12', 'text-halo-color': '#ffffff', 'text-halo-width': 1.6 }
    })
    map.addLayer(
      {
        id: `${SUBJECT}-3d`,
        type: 'fill-extrusion',
        source: SUBJECT,
        paint: {
          'fill-extrusion-color': ['get', 'color'],
          'fill-extrusion-height': ['get', 'height'],
          'fill-extrusion-opacity': 0.75
        }
      },
      before
    )
    return () => {
      for (const id of [`${CONES}-fill`, `${CONES}-line`, `${SUN}-line`, `${SUN}-sun`, `${SUN}-label`, `${SUBJECT}-3d`]) {
        if (map.getLayer(id)) map.removeLayer(id)
      }
      for (const id of [CONES, SUN, SUBJECT]) if (map.getSource(id)) map.removeSource(id)
    }
  }, [map])

  useEffect(() => {
    if (!map?.getSource(CONES)) return
    const shots = photographerMode ? viewpoints.filter((v) => v.shot) : []
    const color = CATEGORY_COLORS[theme].shot
    const half = fieldOfView(camera).horizontalDeg / 2
    // Until a spot is picked, the best one gets the sun directions.
    const focused = shots.find((v) => v.id === focusedId) ?? shots[0]
    const set = (id: string, features: GeoJSON.Feature[]): void => {
      const source = map.getSource(id) as GeoJSONSource
      source.setData({ type: 'FeatureCollection', features })
    }

    set(
      CONES,
      shots.map((v) => ({ type: 'Feature', properties: { color, focused: v === focused }, geometry: cone(v, half) }))
    )
    set(SUN, focused ? sunFeatures(focused) : [])
    const dark = theme === 'night' || window.matchMedia('(prefers-color-scheme: dark)').matches
    map.setPaintProperty(`${SUN}-label`, 'text-color', dark ? '#ffe2b8' : '#3b2a12')
    map.setPaintProperty(`${SUN}-label`, 'text-halo-color', dark ? '#111111' : '#ffffff')
    // Shown only in 3D, where a raised landmark is what the cone frames.
    const radius = target ? Math.min(40, Math.max(8, target.heightMeters / 8)) : 0
    set(
      SUBJECT,
      view3d && target && shots.length
        ? [{ type: 'Feature', properties: { color, height: target.heightMeters }, geometry: circle(target.lat, target.lng, radius) }]
        : []
    )
  }, [map, photographerMode, viewpoints, focusedId, camera, target, view3d, theme])

  return null
}
