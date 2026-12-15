import { useEffect } from 'react'
import { Popup } from 'maplibre-gl'
import type { GeoJSONSource, Map as MapLibreMap, MapLayerMouseEvent } from 'maplibre-gl'
import { useViewFinderStore } from '../state/store'
import { LANDMARK_COLORS } from '../themes'
import { escapeHtml } from '../utils/html'
import { baseTextFont } from './mapStyle'
import type { Landmark, LandmarkKind } from '@shared/ipcContract'

const SOURCE_ID = 'landmarks'
const LAYER_ID = 'landmarks'
// One Overpass query covers the view; below this it would cover a region.
const MIN_ZOOM = 10
const DEBOUNCE_MS = 1000
const RETRY_DELAY_MS = 5000
const MAX_RETRIES = 2
const ICON_PIXEL_RATIO = 2

const LANDFORMS = new Set<LandmarkKind>(['volcano', 'cliff', 'rock', 'arch', 'waterfall', 'gorge'])

export const LANDMARK_LABEL: Record<LandmarkKind, string> = {
  tower: 'Tower',
  lighthouse: 'Lighthouse',
  bridge: 'Bridge',
  castle: 'Castle or fort',
  monument: 'Monument',
  building: 'Notable building',
  attraction: 'Attraction',
  volcano: 'Volcano',
  cliff: 'Cliff',
  rock: 'Rock formation',
  arch: 'Natural arch',
  waterfall: 'Waterfall',
  gorge: 'Gorge'
}

// Round badge with a white glyph: columns for a structure, a crag for a landform.
function buildBadge(color: string, landform: boolean): { width: number; height: number; data: Uint8ClampedArray } {
  const size = 22 * ICON_PIXEL_RATIO
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return { width: size, height: size, data: new Uint8ClampedArray(size * size * 4) }
  ctx.scale(ICON_PIXEL_RATIO, ICON_PIXEL_RATIO)
  ctx.fillStyle = color
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.arc(11, 11, 9.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  if (landform) {
    ctx.moveTo(4.5, 15.5)
    ctx.lineTo(8.5, 7)
    ctx.lineTo(11, 11)
    ctx.lineTo(13, 8.5)
    ctx.lineTo(17.5, 15.5)
  } else {
    ctx.moveTo(5, 9)
    ctx.lineTo(11, 5)
    ctx.lineTo(17, 9)
    for (const x of [6.5, 10, 13.5]) ctx.rect(x, 10, 2, 4.5)
    ctx.rect(5, 15, 12, 1.5)
  }
  ctx.closePath()
  ctx.fill()
  return { width: size, height: size, data: ctx.getImageData(0, 0, size, size).data }
}

function addBadges(map: MapLibreMap): void {
  const colors = LANDMARK_COLORS[useViewFinderStore.getState().theme]
  for (const [id, image] of [
    ['landmark-structure', buildBadge(colors.structure, false)],
    ['landmark-landform', buildBadge(colors.landform, true)]
  ] as const) {
    if (map.hasImage(id)) map.updateImage(id, image)
    else map.addImage(id, image, { pixelRatio: ICON_PIXEL_RATIO })
  }
}

function toFeatureCollection(landmarks: Landmark[]): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: landmarks.map((l) => ({
      type: 'Feature',
      properties: { id: l.id, name: l.name, icon: LANDFORMS.has(l.kind) ? 'landmark-landform' : 'landmark-structure' },
      geometry: { type: 'Point', coordinates: [l.lng, l.lat] }
    }))
  }
}

export function landmarkPopupHtml(l: Landmark): string {
  const height = `${l.heightEstimated ? 'About ' : ''}${Math.round(l.heightMeters)} m ${LANDFORMS.has(l.kind) ? 'high' : 'tall'}${l.heightEstimated ? ' (estimated)' : ''}`
  return `<div class="vf-popup__title">${escapeHtml(l.name)}</div><div class="vf-popup__category">${LANDMARK_LABEL[l.kind]}</div><div class="vf-popup__elevation">${height}</div><div class="vf-popup__actions"><button type="button" class="vf-popup__directions vf-popup__find-shots">Find photo spots</button></div>`
}

// Notable structures and landforms in view (core/osm/landmarkQueries.ts),
// refetched after each pan settles, like GateLayer.
export function LandmarkLayer(): null {
  const map = useViewFinderStore((s) => s.map)
  const landmarks = useViewFinderStore((s) => s.landmarks)
  const show = useViewFinderStore((s) => s.showLandmarks)
  const theme = useViewFinderStore((s) => s.theme)

  useEffect(() => {
    if (!map) return
    addBadges(map)
    map.addSource(SOURCE_ID, { type: 'geojson', data: toFeatureCollection([]) })
    map.addLayer({
      id: LAYER_ID,
      type: 'symbol',
      source: SOURCE_ID,
      minzoom: MIN_ZOOM,
      layout: {
        'icon-image': ['get', 'icon'],
        'icon-allow-overlap': true,
        'icon-size': 1.2,
        'text-field': ['step', ['zoom'], '', 13, ['get', 'name']],
        'text-size': 12,
        ...(baseTextFont(map) ? { 'text-font': baseTextFont(map) } : {}),
        'text-offset': [0, 1.3],
        'text-anchor': 'top',
        'text-optional': true
      },
      paint: { 'text-halo-color': '#ffffff', 'text-halo-width': 1.2, 'text-color': '#333333' }
    })

    const onClick = (e: MapLayerMouseEvent): void => {
      const id = e.features?.[0]?.properties?.id as string | undefined
      const landmark = useViewFinderStore.getState().landmarks.find((l) => l.id === id)
      if (!landmark) return
      e.originalEvent.stopPropagation()
      const popup = new Popup({ className: 'vf-popup', offset: 14 })
        .setLngLat([landmark.lng, landmark.lat])
        .setHTML(landmarkPopupHtml(landmark))
        .addTo(map)
      popup.getElement().querySelector('.vf-popup__find-shots')?.addEventListener('click', () => {
        useViewFinderStore.getState().setShotTarget(landmark)
        useViewFinderStore.getState().setSidebarOpen(true)
        popup.remove()
      })
    }
    const setCursor = (cursor: string) => () => {
      map.getCanvas().style.cursor = cursor
    }
    const onEnter = setCursor('pointer')
    const onLeave = setCursor('')
    map.on('click', LAYER_ID, onClick)
    map.on('mousemove', LAYER_ID, onEnter)
    map.on('mouseleave', LAYER_ID, onLeave)

    let debounce: ReturnType<typeof setTimeout> | undefined
    let latest = 0
    // Overpass is often busy right after a pan (viewpoint tiles go first), so a
    // failed fetch for the same view is retried a couple of times.
    const fetchForView = (attempt = 0): void => {
      if (map.getZoom() < MIN_ZOOM || !window.viewFinderAPI?.getLandmarks) return
      const b = map.getBounds()
      const request = ++latest
      window.viewFinderAPI
        .getLandmarks({ west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() })
        .then((found) => {
          if (request === latest) useViewFinderStore.getState().setLandmarks(found)
        })
        .catch((error: unknown) => {
          console.warn('[LandmarkLayer] getLandmarks failed', error)
          if (request !== latest || attempt >= MAX_RETRIES) return
          clearTimeout(debounce)
          debounce = setTimeout(() => fetchForView(attempt + 1), RETRY_DELAY_MS)
        })
    }
    const onMoveEnd = (): void => {
      clearTimeout(debounce)
      debounce = setTimeout(() => fetchForView(), DEBOUNCE_MS)
    }
    fetchForView()
    map.on('moveend', onMoveEnd)

    return () => {
      map.off('moveend', onMoveEnd)
      map.off('click', LAYER_ID, onClick)
      map.off('mousemove', LAYER_ID, onEnter)
      map.off('mouseleave', LAYER_ID, onLeave)
      clearTimeout(debounce)
      if (map.getLayer(LAYER_ID)) map.removeLayer(LAYER_ID)
      if (map.getSource(SOURCE_ID)) map.removeSource(SOURCE_ID)
    }
  }, [map])

  useEffect(() => {
    const source = map?.getSource(SOURCE_ID) as GeoJSONSource | undefined
    source?.setData(toFeatureCollection(show ? landmarks : []))
  }, [map, landmarks, show])

  useEffect(() => {
    if (!map) return
    addBadges(map)
    const dark = theme === 'night' || window.matchMedia('(prefers-color-scheme: dark)').matches
    if (map.getLayer(LAYER_ID)) {
      map.setPaintProperty(LAYER_ID, 'text-color', dark ? '#f2f2f2' : '#333333')
      map.setPaintProperty(LAYER_ID, 'text-halo-color', dark ? '#111111' : '#ffffff')
    }
  }, [map, theme])

  return null
}
