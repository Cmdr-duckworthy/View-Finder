import { useEffect } from 'react'

// Liquid-glass edge bending for the panels. Only Chromium (Electron, Chrome,
// Edge, WebView2 on Windows) renders an SVG filter inside backdrop-filter.
// Safari and Firefox can drop the whole backdrop-filter when it holds a
// url(), so they keep the plain blur. The filter is static, so there is no
// motion to switch off, and the Reduce Transparency / Increase Contrast block
// in global.css sets --vf-blur to none, which removes this along with the blur.

type BrandNavigator = { userAgentData?: { brands?: { brand: string }[] } }

export function supportsBackdropSvgFilter(nav: BrandNavigator): boolean {
  return nav.userAgentData?.brands?.some((b) => b.brand === 'Chromium') ?? false
}

export function GlassRefraction(): React.JSX.Element | null {
  const enabled = supportsBackdropSvgFilter(navigator as BrandNavigator)

  useEffect(() => {
    if (!enabled) return
    document.documentElement.dataset.vfRefract = ''
    return () => {
      delete document.documentElement.dataset.vfRefract
    }
  }, [enabled])

  if (!enabled) return null
  return (
    <svg width="0" height="0" aria-hidden="true" style={{ position: 'absolute' }}>
      <filter id="vf-refract" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="0.006 0.009" numOctaves={2} seed={7} result="noise" />
        <feGaussianBlur in="noise" stdDeviation={2} result="soft" />
        <feDisplacementMap in="SourceGraphic" in2="soft" scale={18} xChannelSelector="R" yChannelSelector="G" />
      </filter>
    </svg>
  )
}
