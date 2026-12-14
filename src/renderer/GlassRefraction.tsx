import { useEffect } from 'react'
import { useViewFinderStore } from './state/store'
import { startGlassLensLayer } from './map/GlassLensLayer'

// Liquid-glass lens rim for the glass panels: the map bends inward along each
// panel's rounded edge, like looking through the thick edge of a glass slab.
// Only Chromium (Electron, Chrome, Edge, WebView2 on Windows) renders an SVG
// filter inside backdrop-filter. Safari and Firefox can drop the whole
// backdrop-filter when it holds a url(), so there the same rim is drawn in
// the map's own WebGL instead (map/GlassLensLayer.ts) under the plain blur.
// Each panel gets its own displacement map sized to it, because a lens rim
// stretched to a different size would warp. The filter is static, so there
// is no motion to switch off. global.css removes it under Reduce Transparency
// / Increase Contrast, and themes with blur off (Trail Guide) are skipped.

const GLASS_SELECTOR = [
  '.sidebar',
  '.vf-card',
  '.maplibregl-ctrl-group',
  '.maplibregl-popup.vf-popup .maplibregl-popup-content',
  '.search-bar__results',
  '.settings__panel'
].join(',')

const BEZEL = 40 // px of rim that bends
const STRENGTH = 90 // max shift in px is half of this
const SVG_NS = 'http://www.w3.org/2000/svg'

type BrandNavigator = { userAgentData?: { brands?: { brand: string }[] } }

export function supportsBackdropSvgFilter(nav: BrandNavigator): boolean {
  return nav.userAgentData?.brands?.some((b) => b.brand === 'Chromium') ?? false
}

// RGBA displacement map for a w x h rounded rect. R and G hold the x/y shift
// (128 = none). Inside the rim the backdrop is sampled from further in,
// strongest at the edge, so lines crossing the edge curve like a lens.
export function lensMap(w: number, h: number, radius: number, bezel: number): Uint8ClampedArray<ArrayBuffer> {
  const data = new Uint8ClampedArray(w * h * 4)
  const r = Math.min(radius, w / 2, h / 2)
  const hx = w / 2 - r
  const hy = h / 2 - r
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // Offset from centre, folded to one quadrant of the rounded rect.
      const px = x + 0.5 - w / 2
      const py = y + 0.5 - h / 2
      const qx = Math.abs(px) - hx
      const qy = Math.abs(py) - hy
      let nx: number
      let ny: number
      let depth: number
      if (qx > 0 && qy > 0) {
        const len = Math.hypot(qx, qy) || 1
        nx = qx / len
        ny = qy / len
        depth = r - len
      } else if (qx > qy) {
        nx = 1
        ny = 0
        depth = r - qx
      } else {
        nx = 0
        ny = 1
        depth = r - qy
      }
      const t = depth < bezel ? (1 - Math.max(depth, 0) / bezel) ** 2 : 0
      // Inward = against the outward normal, signed back to the quadrant.
      const vx = -Math.sign(px) * nx * t
      const vy = -Math.sign(py) * ny * t
      const i = (y * w + x) * 4
      data[i] = 128 + vx * 127
      data[i + 1] = 128 + vy * 127
      data[i + 2] = 128
      data[i + 3] = 255
    }
  }
  return data
}

function mapUrl(w: number, h: number, radius: number): string {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  canvas.getContext('2d')?.putImageData(new ImageData(lensMap(w, h, radius, BEZEL), w, h), 0, 0)
  return canvas.toDataURL()
}

// The theme's own blur/saturate ("blur(4px) saturate(150%)"), or null when
// the theme has blur off. Chromium drops an SVG feImage when the url() is
// chained with other filter functions, so they're rebuilt inside the filter.
export function parseBlur(value: string): { blur: number; saturate: number } | null {
  const blur = /blur\(([\d.]+)px\)/.exec(value)
  if (!blur) return null
  const saturate = /saturate\(([\d.]+)%\)/.exec(value)
  return { blur: Number(blur[1]), saturate: saturate ? Number(saturate[1]) / 100 : 1 }
}

function startLens(): () => void {
  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('width', '0')
  svg.setAttribute('height', '0')
  svg.setAttribute('aria-hidden', 'true')
  svg.style.position = 'absolute'
  document.body.appendChild(svg)

  const filters = new Map<HTMLElement, SVGFilterElement>()
  let next = 0

  const build = (el: HTMLElement): void => {
    const filter = filters.get(el)
    const w = Math.round(el.offsetWidth)
    const h = Math.round(el.offsetHeight)
    if (!filter || w < 1 || h < 1) return
    const style = getComputedStyle(el)
    const look = parseBlur(style.getPropertyValue('--vf-blur-standard'))
    if (!look) {
      // Theme has blur off (Trail Guide): leave the panel solid.
      delete el.dataset.vfLens
      return
    }
    const radius = parseFloat(style.borderTopLeftRadius) || 0
    filter.innerHTML =
      `<feImage x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" href="${mapUrl(w, h, radius)}" result="map"/>` +
      `<feDisplacementMap in="SourceGraphic" in2="map" scale="${STRENGTH}" xChannelSelector="R" yChannelSelector="G" result="bent"/>` +
      `<feGaussianBlur in="bent" stdDeviation="${look.blur}" result="soft"/>` +
      `<feColorMatrix in="soft" type="saturate" values="${look.saturate}"/>`
    el.dataset.vfLens = ''
  }

  // The phone sheet changes height every frame while dragged; rebuild once it
  // settles instead of encoding a new map per frame.
  const pending = new Set<HTMLElement>()
  let timer = 0
  const resize = new ResizeObserver((entries) => {
    for (const entry of entries) pending.add(entry.target as HTMLElement)
    clearTimeout(timer)
    timer = window.setTimeout(() => {
      pending.forEach(build)
      pending.clear()
    }, 150)
  })

  const track = (el: HTMLElement): void => {
    if (filters.has(el)) return
    const id = `vf-lens-${next++}`
    const filter = document.createElementNS(SVG_NS, 'filter')
    filter.id = id
    filter.setAttribute('x', '0')
    filter.setAttribute('y', '0')
    filter.setAttribute('width', '100%')
    filter.setAttribute('height', '100%')
    filter.setAttribute('color-interpolation-filters', 'sRGB')
    svg.appendChild(filter)
    filters.set(el, filter)
    el.style.setProperty('--vf-lens', `url(#${id})`)
    resize.observe(el)
  }

  const scan = (): void => {
    document.querySelectorAll<HTMLElement>(GLASS_SELECTOR).forEach(track)
    for (const [el, filter] of filters) {
      if (el.isConnected) continue
      resize.unobserve(el)
      filter.remove()
      filters.delete(el)
    }
  }

  // Popups, search results and the settings panel come and go.
  const mutations = new MutationObserver(scan)
  mutations.observe(document.body, { childList: true, subtree: true })
  // A theme switch changes the blur, so rebuild every lens.
  const theme = new MutationObserver(() => filters.forEach((_, el) => build(el)))
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  scan()

  return () => {
    clearTimeout(timer)
    mutations.disconnect()
    theme.disconnect()
    resize.disconnect()
    for (const el of filters.keys()) {
      el.style.removeProperty('--vf-lens')
      delete el.dataset.vfLens
    }
    svg.remove()
  }
}

// Matches global.css's solid-panel rule. Safari has no
// prefers-reduced-transparency, so there only Increase Contrast reaches it.
const SOLID_PANELS = '(prefers-reduced-transparency: reduce), (prefers-contrast: more)'

export function GlassRefraction(): null {
  const map = useViewFinderStore((s) => s.map)
  const svg = supportsBackdropSvgFilter(navigator as BrandNavigator)

  useEffect(() => {
    if (svg) return startLens()
  }, [svg])

  useEffect(() => {
    if (svg || !map) return
    const solid = window.matchMedia(SOLID_PANELS)
    return startGlassLensLayer(map, {
      selector: GLASS_SELECTOR,
      bezel: BEZEL,
      shift: STRENGTH / 2,
      isOn: (_el, style) => !solid.matches && parseBlur(style.getPropertyValue('--vf-blur-standard')) !== null
    })
  }, [svg, map])

  return null
}
