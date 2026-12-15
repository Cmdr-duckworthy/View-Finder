import { useEffect } from 'react'
import { useViewFinderStore } from '../state/store'
import { SENSORS } from '../utils/camera'

// Photographer mode: finds spots to shoot the chosen landmark from, with the
// saved camera, and shows them through the normal spot list and pins.
export function useShots(): void {
  const target = useViewFinderStore((s) => s.shotTarget)
  const camera = useViewFinderStore((s) => s.cameraProfile)

  useEffect(() => {
    if (!target) return
    const { setViewpointsLoading, setViewpointsLoaded, setViewpointsError } = useViewFinderStore.getState()
    if (!window.viewFinderAPI?.findShots) return
    let stale = false
    const sensor = SENSORS[camera.sensor]
    setViewpointsLoading()
    window.viewFinderAPI
      .findShots(
        { id: target.id, name: target.name, lat: target.lat, lng: target.lng, heightMeters: target.heightMeters },
        { sensorWidthMm: sensor.widthMm, sensorHeightMm: sensor.heightMm, focalLengthMm: camera.focalLengthMm, megapixels: camera.megapixels }
      )
      .then((shots) => {
        if (!stale) setViewpointsLoaded(shots)
      })
      .catch((error: unknown) => {
        if (stale || (error instanceof Error && error.name === 'AbortError')) return
        setViewpointsError(error instanceof Error ? error.message : 'Could not find photo spots')
      })
    return () => {
      stale = true
    }
  }, [target, camera])
}
