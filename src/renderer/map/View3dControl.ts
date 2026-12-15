import type { IControl } from 'maplibre-gl'
import { useViewFinderStore } from '../state/store'

// The 3D toggle, built like SatelliteControl and sharing its button styles.
export class View3dControl implements IControl {
  private container: HTMLDivElement | null = null
  private unsubscribe: (() => void) | null = null

  onAdd(): HTMLElement {
    const container = document.createElement('div')
    container.className = 'maplibregl-ctrl maplibregl-ctrl-group satellite-ctrl'

    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'satellite-ctrl__button view3d-ctrl__button'
    button.setAttribute('aria-label', 'Toggle 3D view')
    button.textContent = '3D'
    button.addEventListener('click', () => useViewFinderStore.getState().toggleView3d())

    const applyActiveState = (): void => {
      const on = useViewFinderStore.getState().view3d
      button.classList.toggle('satellite-ctrl__button--active', on)
      button.setAttribute('aria-pressed', String(on))
    }
    applyActiveState()
    this.unsubscribe = useViewFinderStore.subscribe(applyActiveState)

    container.appendChild(button)
    this.container = container
    return container
  }

  onRemove(): void {
    this.unsubscribe?.()
    this.container?.remove()
    this.container = null
  }
}
