// Sun position (NOAA's simplified solar equations, good to well under a
// degree) and the day's golden hours, for photo spot lighting.

const RAD = Math.PI / 180

export function sunPosition(date: Date, lat: number, lng: number): { azimuthDeg: number; altitudeDeg: number } {
  const days = date.getTime() / 86_400_000 + 2440587.5 - 2451545 // since J2000
  const meanLong = (280.46 + 0.9856474 * days) % 360
  const anomaly = ((357.528 + 0.9856003 * days) % 360) * RAD
  const eclipticLong = (meanLong + 1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly)) * RAD
  const obliquity = (23.439 - 0.0000004 * days) * RAD
  const declination = Math.asin(Math.sin(obliquity) * Math.sin(eclipticLong))
  const rightAscension = Math.atan2(Math.cos(obliquity) * Math.sin(eclipticLong), Math.cos(eclipticLong))
  const siderealDeg = (280.46061837 + 360.98564736629 * days + lng) % 360
  const hourAngle = siderealDeg * RAD - rightAscension
  const phi = lat * RAD
  const altitude = Math.asin(Math.sin(phi) * Math.sin(declination) + Math.cos(phi) * Math.cos(declination) * Math.cos(hourAngle))
  const azimuth = Math.atan2(-Math.sin(hourAngle), Math.tan(declination) * Math.cos(phi) - Math.sin(phi) * Math.cos(hourAngle))
  return { azimuthDeg: ((azimuth / RAD) % 360 + 360) % 360, altitudeDeg: altitude / RAD }
}

export interface GoldenHour {
  start: Date
  end: Date
  // Where the sun sits halfway through - the direction the light comes from.
  azimuthDeg: number
}

// Golden hour: the sun between 6 degrees up and 4 below the horizon.
const HIGH = 6
const LOW = -4
const STEP_MS = 2 * 60_000

// The golden hours of the 24 h from `from` on (morning first if it comes
// first). Polar days and nights can have none.
export function goldenHours(from: Date, lat: number, lng: number): { morning?: GoldenHour; evening?: GoldenHour } {
  const result: { morning?: GoldenHour; evening?: GoldenHour } = {}
  let open: { start: Date; rising: boolean } | null = null
  let prev = sunPosition(from, lat, lng).altitudeDeg
  for (let t = from.getTime() + STEP_MS; t <= from.getTime() + 86_400_000; t += STEP_MS) {
    const alt = sunPosition(new Date(t), lat, lng).altitudeDeg
    const inside = alt <= HIGH && alt >= LOW
    if (inside && !open) open = { start: new Date(t), rising: alt > prev }
    if (!inside && open) {
      const key = open.rising ? 'morning' : 'evening'
      const mid = new Date((open.start.getTime() + t) / 2)
      if (!result[key]) result[key] = { start: open.start, end: new Date(t), azimuthDeg: sunPosition(mid, lat, lng).azimuthDeg }
      open = null
    }
    prev = alt
  }
  return result
}

// How the sun lights a subject when shooting along bearingDeg.
export function lightingFor(sunAzimuthDeg: number, bearingDeg: number): string {
  const off = Math.abs(((sunAzimuthDeg - bearingDeg + 540) % 360) - 180)
  if (off < 50) return 'backlit, sun behind the subject'
  if (off > 130) return 'front-lit, sun behind you'
  return 'side-lit'
}
