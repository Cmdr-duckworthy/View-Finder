import { useViewFinderStore } from '../state/store'
import { SENSORS, equivalentFocalLength, fieldOfView, type SensorId } from '../utils/camera'

// Camera profile inside the settings menu. Number fields are uncontrolled so
// a half-typed value (an empty field mid-edit) never snaps back; only valid
// numbers reach the store.
export function CameraSettings(): React.JSX.Element {
  const profile = useViewFinderStore((s) => s.cameraProfile)
  const setProfile = useViewFinderStore((s) => s.setCameraProfile)
  const fov = fieldOfView(profile)

  const setNumber = (key: 'megapixels' | 'focalLengthMm', raw: string): void => {
    const value = Number(raw)
    if (raw !== '' && Number.isFinite(value) && value > 0) setProfile({ ...profile, [key]: value })
  }

  return (
    <fieldset className="settings__camera">
      <legend className="settings__legend">Camera</legend>
      <label className="settings__field">
        <span>Sensor</span>
        <select value={profile.sensor} onChange={(e) => setProfile({ ...profile, sensor: e.target.value as SensorId })}>
          {Object.entries(SENSORS).map(([id, sensor]) => (
            <option key={id} value={id}>
              {sensor.label}
            </option>
          ))}
        </select>
      </label>
      <label className="settings__field">
        <span>Megapixels</span>
        <input
          type="number"
          inputMode="decimal"
          min={1}
          max={400}
          step="any"
          defaultValue={profile.megapixels}
          onChange={(e) => setNumber('megapixels', e.target.value)}
        />
      </label>
      <label className="settings__field">
        <span>Lens (mm)</span>
        <input
          type="number"
          inputMode="decimal"
          min={1}
          max={2000}
          step="any"
          defaultValue={profile.focalLengthMm}
          onChange={(e) => setNumber('focalLengthMm', e.target.value)}
        />
      </label>
      <p className="settings__hint">
        {Math.round(fov.horizontalDeg)}° × {Math.round(fov.verticalDeg)}° view, like {Math.round(equivalentFocalLength(profile))} mm
        on full frame
      </p>
    </fieldset>
  )
}
