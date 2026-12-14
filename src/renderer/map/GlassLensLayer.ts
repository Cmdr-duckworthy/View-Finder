import type { CustomLayerInterface, Map as MapLibreMap } from 'maplibre-gl'

// Liquid-glass lens rim for Safari and Firefox. They can't run an SVG filter
// inside backdrop-filter (see GlassRefraction.tsx), so this bends the map in
// the map's own WebGL instead: a custom layer drawn last copies what is under
// each glass panel and redraws its rim with the same lens maths as lensMap().
// The panels' normal CSS blur then sits on top, as in Chromium.
// One context, one texture, one draw per panel: no canvas per control.

const LAYER_ID = 'vf-glass-lens'

const VERT = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`

// Mirrors lensMap(): inside the rim the backdrop is sampled from further in,
// strongest at the edge. All lengths in CSS px, y down.
const FRAG = `#version 300 es
precision highp float;
uniform sampler2D u_map;
uniform vec2 u_buffer;   // drawing buffer size, device px
uniform float u_dpr;
uniform vec4 u_panel;    // x, y, w, h in CSS px from the canvas's top-left
uniform vec4 u_clip;     // copied region in device px: x0, y0, x1, y1 (GL origin)
uniform float u_radius;
uniform float u_bezel;
uniform float u_shift;
out vec4 color;
void main() {
  vec2 css = vec2(gl_FragCoord.x, u_buffer.y - gl_FragCoord.y) / u_dpr;
  vec2 size = u_panel.zw;
  vec2 p = css - u_panel.xy - size * 0.5;
  float r = min(u_radius, min(size.x, size.y) * 0.5);
  vec2 q = abs(p) - (size * 0.5 - r);
  vec2 n;
  float depth;
  if (q.x > 0.0 && q.y > 0.0) {
    float len = max(length(q), 1e-4);
    n = q / len;
    depth = r - len;
  } else if (q.x > q.y) {
    n = vec2(1.0, 0.0);
    depth = r - q.x;
  } else {
    n = vec2(0.0, 1.0);
    depth = r - q.y;
  }
  if (depth < 0.0 || depth >= u_bezel) discard; // outside the corner, or the flat middle
  float t = 1.0 - depth / u_bezel;
  vec2 src = css - sign(p) * n * t * t * u_shift;
  vec2 dev = vec2(src.x, u_buffer.y / u_dpr - src.y) * u_dpr;
  dev = clamp(dev, u_clip.xy + 0.5, u_clip.zw - 0.5);
  color = texture(u_map, dev / u_buffer);
}`

export type Rect = { x: number; y: number; width: number; height: number }

// A panel's box in the drawing buffer (GL origin bottom-left), clipped to it,
// or null when none of it is over the map.
export function deviceRect(panel: Rect, canvas: Rect, dpr: number, bufW: number, bufH: number): [number, number, number, number] | null {
  const x0 = Math.max(0, Math.floor((panel.x - canvas.x) * dpr))
  const x1 = Math.min(bufW, Math.ceil((panel.x + panel.width - canvas.x) * dpr))
  const y1 = Math.min(bufH, Math.ceil(bufH - (panel.y - canvas.y) * dpr))
  const y0 = Math.max(0, Math.floor(bufH - (panel.y + panel.height - canvas.y) * dpr))
  return x1 > x0 && y1 > y0 ? [x0, y0, x1, y1] : null
}

function compile(gl: WebGL2RenderingContext): WebGLProgram | null {
  const program = gl.createProgram()
  for (const [type, src] of [
    [gl.VERTEX_SHADER, VERT],
    [gl.FRAGMENT_SHADER, FRAG]
  ] as const) {
    const shader = gl.createShader(type)
    if (!shader) return null
    gl.shaderSource(shader, src)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn('Glass lens shader failed:', gl.getProgramInfoLog(program))
    gl.deleteProgram(program)
    return null
  }
  return program
}

type Options = {
  selector: string
  bezel: number
  shift: number
  // false when the theme has blur off or the user wants solid panels.
  isOn: (el: HTMLElement, style: CSSStyleDeclaration) => boolean
}

export function startGlassLensLayer(map: MapLibreMap, { selector, bezel, shift, isOn }: Options): () => void {
  let program: WebGLProgram | null = null
  let texture: WebGLTexture | null = null
  let texW = 0
  let texH = 0
  let loc: Record<string, WebGLUniformLocation | null> = {}
  let lastRects = ''

  const layer: CustomLayerInterface = {
    id: LAYER_ID,
    type: 'custom',
    renderingMode: '2d',
    onAdd(_map, gl) {
      const g = gl as WebGL2RenderingContext
      program = compile(g)
      texture = g.createTexture()
      if (!program) return
      for (const name of ['u_map', 'u_buffer', 'u_dpr', 'u_panel', 'u_clip', 'u_radius', 'u_bezel', 'u_shift']) {
        loc[name] = g.getUniformLocation(program, name)
      }
    },
    onRemove(_map, gl) {
      gl.deleteProgram(program)
      gl.deleteTexture(texture)
      program = texture = null
      texW = texH = 0
      loc = {}
    },
    render(gl) {
      if (!program || !texture) return
      const canvas = map.getCanvas()
      const bufW = gl.drawingBufferWidth
      const bufH = gl.drawingBufferHeight
      const dpr = bufW / (canvas.clientWidth || 1)
      const canvasRect = canvas.getBoundingClientRect()

      let rects = ''
      let ready = false
      for (const el of document.querySelectorAll<HTMLElement>(selector)) {
        const style = getComputedStyle(el)
        if (style.visibility === 'hidden' || Number(style.opacity) < 0.05 || !isOn(el, style)) continue
        const box = el.getBoundingClientRect()
        const clip = deviceRect(box, canvasRect, dpr, bufW, bufH)
        if (!clip) continue
        rects += `${box.x},${box.y},${box.width},${box.height};`

        if (!ready) {
          gl.useProgram(program)
          gl.activeTexture(gl.TEXTURE0)
          gl.bindTexture(gl.TEXTURE_2D, texture)
          if (texW !== bufW || texH !== bufH) {
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, bufW, bufH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
            texW = bufW
            texH = bufH
          }
          gl.disable(gl.DEPTH_TEST)
          gl.disable(gl.STENCIL_TEST)
          gl.disable(gl.BLEND)
          gl.disable(gl.CULL_FACE)
          gl.enable(gl.SCISSOR_TEST)
          gl.viewport(0, 0, bufW, bufH)
          gl.uniform1i(loc.u_map, 0)
          gl.uniform2f(loc.u_buffer, bufW, bufH)
          gl.uniform1f(loc.u_dpr, dpr)
          gl.uniform1f(loc.u_bezel, bezel)
          gl.uniform1f(loc.u_shift, shift)
          ready = true
        }

        const [x0, y0, x1, y1] = clip
        // Copy only this panel's patch: the lens never samples outside it.
        gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, x0, y0, x0, y0, x1 - x0, y1 - y0)
        gl.scissor(x0, y0, x1 - x0, y1 - y0)
        gl.uniform4f(loc.u_panel, box.x - canvasRect.x, box.y - canvasRect.y, box.width, box.height)
        gl.uniform4f(loc.u_clip, x0, y0, x1, y1)
        gl.uniform1f(loc.u_radius, parseFloat(style.borderTopLeftRadius) || 0)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
      }
      if (ready) gl.disable(gl.SCISSOR_TEST)

      // A panel still moving (sheet drag, opening animation) keeps asking for
      // frames until it settles; the map otherwise only redraws on change.
      if (rects !== lastRects) {
        lastRects = rects
        map.triggerRepaint()
      }
    }
  }

  // Drawn last, over every map layer. Layers added later (pins, routes) would
  // land above it, so move it back to the top whenever the style changes.
  const keepOnTop = (): void => {
    const order = map.getLayersOrder()
    if (order.length && order[order.length - 1] !== LAYER_ID && map.getLayer(LAYER_ID)) map.moveLayer(LAYER_ID)
  }
  map.addLayer(layer)
  map.on('styledata', keepOnTop)

  // The map doesn't redraw for DOM changes, so nudge it when panels appear,
  // resize or start a transition. render() keeps going until they stop.
  const repaint = (): void => map.triggerRepaint()
  const resize = new ResizeObserver(repaint)
  const observeAll = (): void => document.querySelectorAll(selector).forEach((el) => resize.observe(el))
  const mutations = new MutationObserver(() => {
    observeAll()
    repaint()
  })
  mutations.observe(document.body, { childList: true, subtree: true })
  const attrs = new MutationObserver(repaint)
  attrs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] })
  document.addEventListener('transitionrun', repaint, true)
  observeAll()

  return () => {
    map.off('styledata', keepOnTop)
    resize.disconnect()
    mutations.disconnect()
    attrs.disconnect()
    document.removeEventListener('transitionrun', repaint, true)
    if (map.style && map.getLayer(LAYER_ID)) map.removeLayer(LAYER_ID)
  }
}
