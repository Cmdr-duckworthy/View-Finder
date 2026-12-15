// The photographer's own camera, saved on this device. Photographer mode
// (later phases) uses it to work out how far from a landmark to stand.

export const SENSORS = {
  full_frame: { label: 'Full frame', widthMm: 36, heightMm: 24 },
  aps_c: { label: 'APS-C', widthMm: 23.5, heightMm: 15.6 },
  mft: { label: 'Micro Four Thirds', widthMm: 17.3, heightMm: 13 },
  one_inch: { label: '1 inch', widthMm: 13.2, heightMm: 8.8 },
  phone: { label: 'Phone main camera', widthMm: 9.8, heightMm: 7.3 }
} as const

export type SensorId = keyof typeof SENSORS

export interface CameraProfile {
  sensor: SensorId
  megapixels: number
  focalLengthMm: number
}

export const DEFAULT_CAMERA: CameraProfile = { sensor: 'full_frame', megapixels: 24, focalLengthMm: 50 }

const FULL_FRAME_DIAGONAL_MM = Math.hypot(36, 24)
const STORAGE_KEY = 'vf-camera-profile'

function degrees(sizeMm: number, focalLengthMm: number): number {
  return (2 * Math.atan(sizeMm / (2 * focalLengthMm)) * 180) / Math.PI
}

// Horizontal and vertical angle of view, landscape orientation.
export function fieldOfView(profile: CameraProfile): { horizontalDeg: number; verticalDeg: number } {
  const sensor = SENSORS[profile.sensor]
  return {
    horizontalDeg: degrees(sensor.widthMm, profile.focalLengthMm),
    verticalDeg: degrees(sensor.heightMm, profile.focalLengthMm)
  }
}

export function equivalentFocalLength(profile: CameraProfile): number {
  const sensor = SENSORS[profile.sensor]
  return (profile.focalLengthMm * FULL_FRAME_DIAGONAL_MM) / Math.hypot(sensor.widthMm, sensor.heightMm)
}

function isValid(p: unknown): p is CameraProfile {
  const c = p as CameraProfile | null
  return (
    typeof c?.sensor === 'string' &&
    Object.hasOwn(SENSORS, c.sensor) &&
    Number.isFinite(c.megapixels) &&
    c.megapixels > 0 &&
    Number.isFinite(c.focalLengthMm) &&
    c.focalLengthMm > 0
  )
}

export function loadCameraProfile(): CameraProfile {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    if (isValid(parsed)) return { sensor: parsed.sensor, megapixels: parsed.megapixels, focalLengthMm: parsed.focalLengthMm }
  } catch {
    // Storage blocked or corrupt - fall back to the default.
  }
  return DEFAULT_CAMERA
}

export function saveCameraProfile(profile: CameraProfile): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profile))
  } catch {
    // Not persisted - still applies until reload.
  }
}
