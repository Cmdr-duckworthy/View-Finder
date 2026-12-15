import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_CAMERA, equivalentFocalLength, fieldOfView, loadCameraProfile, saveCameraProfile } from './camera'

function installStorage(initial: Record<string, string> = {}): Map<string, string> {
  const data = new Map(Object.entries(initial))
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v)
  })
  return data
}

describe('camera maths', () => {
  it('gives the textbook angle of view for 50 mm on full frame', () => {
    const fov = fieldOfView({ sensor: 'full_frame', megapixels: 24, focalLengthMm: 50 })
    expect(fov.horizontalDeg).toBeCloseTo(39.6, 1)
    expect(fov.verticalDeg).toBeCloseTo(27.0, 1)
  })

  it('applies the crop factor for smaller sensors', () => {
    expect(equivalentFocalLength({ sensor: 'full_frame', megapixels: 24, focalLengthMm: 50 })).toBeCloseTo(50)
    expect(equivalentFocalLength({ sensor: 'mft', megapixels: 20, focalLengthMm: 25 })).toBeCloseTo(49.8, 0)
  })
})

describe('camera profile storage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('round-trips a saved profile', () => {
    installStorage()
    const profile = { sensor: 'aps_c' as const, megapixels: 26, focalLengthMm: 18 }
    saveCameraProfile(profile)
    expect(loadCameraProfile()).toEqual(profile)
  })

  it('falls back to the default for bad or missing data', () => {
    installStorage({ 'vf-camera-profile': '{"sensor":"medium_format","megapixels":50,"focalLengthMm":80}' })
    expect(loadCameraProfile()).toEqual(DEFAULT_CAMERA)
    installStorage({ 'vf-camera-profile': '{"sensor":"aps_c","megapixels":-1,"focalLengthMm":18}' })
    expect(loadCameraProfile()).toEqual(DEFAULT_CAMERA)
    installStorage({ 'vf-camera-profile': 'not json' })
    expect(loadCameraProfile()).toEqual(DEFAULT_CAMERA)
  })
})
