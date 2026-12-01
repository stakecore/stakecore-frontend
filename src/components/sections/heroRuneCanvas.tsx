import { useEffect, useRef } from 'react'
import profile from '../../assets/images/about/profile.svg'
import { useThemeStore } from '~/features/theme/store'
import { breathAt } from './heroBreath'


// GPU implementation of the ASCII-wave hero background, in two passes.
//
//   1. CELL pass — one fragment per character cell, into a small RG8 texture
//      (cellCount.x × cellCount.y). Does all the motion maths: breath, warp,
//      lobes, the wave, which RAMP glyph, and inside/outside the rune.
//   2. GLYPH pass — one fragment per backing-store pixel. Looks its cell up
//      in that texture and stamps the glyph from the atlas in the theme's ink.
//
// The split is for cost. Everything in pass 1 is constant across a cell, so
// doing it per pixel repeated it cellSizePx² times — 100 to 400 times over on
// a desktop, 36 to 324 on a phone. Pass 2 is two texture reads and a
// multiply, so the motion can grow more elaborate without the per-pixel bill
// growing with it.
//
// Per-frame main-thread work: a few uniforms + two drawArrays(6).
// Density ramp, faintest first. Deliberately has no leading space: the wave
// is a function of radial distance, so every cell whose value fell in the
// ramp's first slot rendered the same character at the same radius — and when
// that character was a blank, the result was a clean empty ring through the
// field, once per wave period. '.' keeps the trough faint without punching a
// hole in it. The shader's RAMP_LEN is interpolated from this string's length
// rather than restated, since the atlas builder below sizes itself the same
// way and the two must agree.
const RAMP = '.,:;+*x#@'
const SVG_ASPECT = 340 / 380

const VERTEX_SHADER = `#version 300 es
in vec2 a_position;
void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
}`

// Pass 1. Rendered into a cellCount-sized target, so gl_FragCoord.xy is the
// cell index + 0.5. Row 0 of the target is the *top* row of cells: pass 2
// reads it back with texelFetch in the same top-origin convention, so neither
// side flips. Output: r = RAMP index / 255, g = 1 inside the rune silhouette.
const CELL_SHADER = `#version 300 es
precision highp float;

uniform float u_breath;          // 0 exhaled .. ≤1 inhaled, from heroBreath.ts
uniform float u_time;            // animation clock, seconds — slow drift only
uniform vec2  u_cellCount;       // cells across × down
uniform vec2  u_runeSizeCells;   // (runeW, runeH) in cells
uniform sampler2D u_runeMask;    // rune silhouette texture

out vec4 fragColor;

const float RAMP_LEN = ${RAMP.length}.0;
const float INSIDE_THRESHOLD = 0.05;
// How far one inhale carries the rings. SCALE stretches the field about the
// centre, so a ring moves in proportion to its radius — the edges swell the
// most, the way a chest does. PUSH adds a uniform outward shift on top so the
// middle, where scaling alone barely moves anything, rises and falls too.
// Together they move the outermost rings about one ring spacing per breath.
const float BREATH_SCALE = 0.08;
const float BREATH_PUSH = 2.0;
// Everything below exists to break the radial symmetry. A field that is a
// function of radius alone — however it is driven in time — reads as one
// rigid object, which is what made both the linear crawl and the first cut
// of the breath look simplistic.
// LOBE_*: the rings bulge into slowly turning 3- and 5-fold lobes, as a
// fraction of radius — a little even at the bottom of the exhale, fully on
// the inhale.
const float LOBE_CALM = 0.04;
const float LOBE_INHALE = 0.12;
// WARP_*: radial offset, in cells, from three slow plane waves at unrelated
// angles and speeds — an organic ripple with no visible period. Calm at the
// bottom of the exhale, agitated at the top of the inhale.
const float WARP_CALM = 1.2;
const float WARP_INHALE = 2.4;

void main() {
  vec2 cell = floor(gl_FragCoord.xy);
  vec2 cellCenter = u_cellCount * 0.5;

  // Wave value at this cell's radial distance. The breath only remaps
  // *where* the rings sit, never how dense they are, so every frame draws
  // from the same glyph distribution — the hero's measured text contrast
  // (see CLAUDE.md, Theming) does not depend on the moment it's sampled at.
  vec2 d = cell - cellCenter;
  float r = length(d);
  // atan(0, 0) is undefined in GLSL; the centre cell has no angle to give.
  float theta = r > 0.0 ? atan(d.y, d.x) : 0.0;

  float lobes = 0.5 * sin(3.0 * theta + u_time * 0.2)
              + 0.5 * sin(5.0 * theta - u_time * 0.13);
  float warp = sin(dot(d, vec2( 0.071,  0.043)) + u_time * 0.5)
             + sin(dot(d, vec2(-0.052,  0.067)) + u_time * 0.37 + 1.7)
             + sin(dot(d, vec2( 0.019, -0.083)) - u_time * 0.28 + 4.1);

  float dist = r * (1.0 - BREATH_SCALE * u_breath) * (1.0 + (LOBE_CALM + LOBE_INHALE * u_breath) * lobes)
             + warp * (WARP_CALM + WARP_INHALE * u_breath);
  float push = BREATH_PUSH * u_breath;
  // The two layers breathe against each other: the fine rings expand on the
  // inhale while the coarse band underneath draws in, so the interference
  // between them shimmers instead of the whole field moving as one block.
  float wave = 0.5
             + 0.35 * sin(dist * 0.42 - push)
             + 0.15 * sin(r * 0.18 + push * 0.8);

  // Pick the RAMP glyph index from wave intensity. clamp to [0, 1)
  // so floor never hits RAMP_LEN.
  float charIdx = floor(clamp(wave, 0.0, 0.9999) * RAMP_LEN);

  // Is this cell inside the rune silhouette? Sample the centered mask
  // texture; cells outside the rune-sized rectangle short-circuit to 0.
  vec2 cellInRune = (cell - cellCenter + u_runeSizeCells * 0.5) / u_runeSizeCells;
  float inside = 0.0;
  if (all(greaterThanEqual(cellInRune, vec2(0.0))) && all(lessThanEqual(cellInRune, vec2(1.0)))) {
    vec4 maskTex = texture(u_runeMask, cellInRune);
    inside = maskTex.r * maskTex.a;
  }

  fragColor = vec4(charIdx / 255.0, inside > INSIDE_THRESHOLD ? 1.0 : 0.0, 0.0, 1.0);
}`

// Pass 2. Pass 1's inside flag decides whether a glyph is full strength or
// dimmed; the glyph atlas is a horizontal strip of the pre-rendered RAMP
// characters, one cell wide each. Output is premultiplied ink × alpha on a
// transparent canvas — the page shows through between the glyph strokes,
// whichever theme it is.
const GLYPH_SHADER = `#version 300 es
precision highp float;

uniform vec2  u_resolution;     // canvas size in backing-store pixels
uniform float u_cellSizePx;     // backing-store pixels per cell
uniform sampler2D u_glyphAtlas; // horizontal strip, RAMP_LEN glyphs
uniform sampler2D u_cells;      // pass 1 output, one texel per cell
uniform vec3  u_ink;            // glyph colour — the --heading-color token

out vec4 fragColor;

const float RAMP_LEN = ${RAMP.length}.0;
const float INSIDE_ALPHA = 1.0;       // full-strength glyphs inside the rune
const float OUTSIDE_ALPHA = 0.42;     // dimmed field outside it

void main() {
  // gl_FragCoord is bottom-left origin in WebGL — flip Y so the rest
  // of the math reads in canvas-2D / top-left coordinates.
  vec2 px = vec2(gl_FragCoord.x, u_resolution.y - gl_FragCoord.y);
  vec2 cell = floor(px / u_cellSizePx);

  vec2 c = texelFetch(u_cells, ivec2(cell), 0).rg;
  float charIdx = floor(c.r * 255.0 + 0.5);
  bool isInside = c.g > 0.5;

  // Local position within the cell (0..1), then map into atlas UV.
  vec2 cellLocal = (px - cell * u_cellSizePx) / u_cellSizePx;
  vec2 atlasUV = vec2((charIdx + cellLocal.x) / RAMP_LEN, cellLocal.y);

  float glyphAlpha = texture(u_glyphAtlas, atlasUV).a;
  float a = glyphAlpha * (isInside ? INSIDE_ALPHA : OUTSIDE_ALPHA);

  // Premultiplied, to match the context's premultipliedAlpha:true. CSS
  // opacity + the gradient mask still handle compositing into the page.
  fragColor = vec4(u_ink * a, a);
}`

// Any CSS colour → sRGB byte values divided by 255, into 0..1 RGB, via the 2D
// canvas parser so the token may be hex, rgb() or a named colour without a
// parser of our own. No gamma decode — that is correct for this shader, which
// composites in the same (non-linear) space; don't "fix" this later by adding
// one.
const parseCssColor = (color: string): [number, number, number] => {
  const off = document.createElement('canvas')
  off.width = 1
  off.height = 1
  const ctx = off.getContext('2d')
  if (!ctx) return [1, 1, 1]
  ctx.fillStyle = color
  ctx.fillRect(0, 0, 1, 1)
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
  return [(r ?? 255) / 255, (g ?? 255) / 255, (b ?? 255) / 255]
}

const HeroRuneCanvas = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    // Ask for a hardware context first. failIfMajorPerformanceCaveat makes
    // the browser refuse rather than hand back a software rasterizer
    // (SwiftShader, llvmpipe, a blocklisted driver, many VMs), where a
    // full-viewport shader at animation rate is real CPU load on a page that
    // is mostly text. In that case take whatever context there is and draw a
    // single still frame — the same path reduced motion uses. This asks the
    // browser a yes/no question; it does not read the GPU's name, which is a
    // fingerprinting surface Firefox and Safari already mask.
    const contextOptions: WebGLContextAttributes = { antialias: false, alpha: true, premultipliedAlpha: true }
    const hardware = canvas.getContext('webgl2', { ...contextOptions, failIfMajorPerformanceCaveat: true })
    const gl = hardware ?? canvas.getContext('webgl2', contextOptions)
    if (!gl) {
      console.warn('hero-rune: WebGL2 unavailable; background will not render')
      return
    }
    const softwareOnly = hardware == null

    // Density + cell metrics. Recomputed in setup() on every resize so a DPI
    // switch (window dragged to a different-density monitor) or crossing the
    // 768px breakpoint re-renders at the right density instead of these stale
    // mount-time values.
    // Smaller cells on phones: more rune-silhouette samples (logo detail
    // becomes visible) and denser wave bands so the field doesn't read
    // as a few wide stretched stripes against a tall narrow viewport.
    let dpr = window.devicePixelRatio || 1
    let cellSize = window.innerWidth < 768 ? 6 : 10  // CSS pixels per cell
    let cellSizePx = cellSize * dpr // backing-store pixels per cell

    // --- shader compile + link ---
    const compile = (type: number, src: string): WebGLShader | null => {
      const shader = gl.createShader(type)
      if (!shader) return null
      gl.shaderSource(shader, src)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        console.error('hero-rune shader compile error:', gl.getShaderInfoLog(shader))
        gl.deleteShader(shader)
        return null
      }
      return shader
    }
    // a_position is pinned to location 0 in both programs so the one VAO
    // below serves both passes.
    const link = (fragmentSrc: string, label: string): WebGLProgram | null => {
      const vs = compile(gl.VERTEX_SHADER, VERTEX_SHADER)
      const fs = compile(gl.FRAGMENT_SHADER, fragmentSrc)
      const prog = vs && fs ? gl.createProgram() : null
      if (prog && vs && fs) {
        gl.attachShader(prog, vs)
        gl.attachShader(prog, fs)
        gl.bindAttribLocation(prog, 0, 'a_position')
        gl.linkProgram(prog)
      }
      if (vs) gl.deleteShader(vs)
      if (fs) gl.deleteShader(fs)
      if (!prog) return null
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        console.error(`hero-rune ${label} program link error:`, gl.getProgramInfoLog(prog))
        gl.deleteProgram(prog)
        return null
      }
      return prog
    }
    const cellProgram = link(CELL_SHADER, 'cell')
    const glyphProgram = link(GLYPH_SHADER, 'glyph')
    if (!cellProgram || !glyphProgram) {
      if (cellProgram) gl.deleteProgram(cellProgram)
      if (glyphProgram) gl.deleteProgram(glyphProgram)
      return
    }

    // --- full-screen quad geometry (VAO + VBO) ---
    const vao = gl.createVertexArray()
    gl.bindVertexArray(vao)
    const vbo = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
      -1, -1,  1, -1, -1,  1,
      -1,  1,  1, -1,  1,  1,
    ]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    gl.bindVertexArray(null)

    // --- uniform locations ---
    // Texture units are fixed for the component's lifetime:
    //   0 glyph atlas · 1 rune mask · 2 per-cell target (pass 1 → pass 2)
    // Pass 1 renders into unit 2's texture while it is still bound; that is
    // legal because the cell program never samples unit 2.
    gl.useProgram(cellProgram)
    const uBreath = gl.getUniformLocation(cellProgram, 'u_breath')
    const uTime = gl.getUniformLocation(cellProgram, 'u_time')
    const uCellCount = gl.getUniformLocation(cellProgram, 'u_cellCount')
    const uRuneSize = gl.getUniformLocation(cellProgram, 'u_runeSizeCells')
    gl.uniform1i(gl.getUniformLocation(cellProgram, 'u_runeMask'), 1)

    gl.useProgram(glyphProgram)
    const uResolution = gl.getUniformLocation(glyphProgram, 'u_resolution')
    const uCellSize = gl.getUniformLocation(glyphProgram, 'u_cellSizePx')
    gl.uniform1i(gl.getUniformLocation(glyphProgram, 'u_glyphAtlas'), 0)
    gl.uniform1i(gl.getUniformLocation(glyphProgram, 'u_cells'), 2)
    if (uCellSize) gl.uniform1f(uCellSize, cellSizePx)

    const uInk = gl.getUniformLocation(glyphProgram, 'u_ink')
    const applyInk = () => {
      const css = getComputedStyle(canvas).getPropertyValue('--heading-color').trim() || '#fff'
      const [r, g, b] = parseCssColor(css)
      gl.useProgram(glyphProgram)
      if (uInk) gl.uniform3f(uInk, r, g, b)
    }
    applyInk()

    // --- per-cell target: pass 1 writes it, pass 2 texelFetches it ---
    // NEAREST and no mips: it is only ever read with texelFetch at exact
    // integer coordinates, but an incomplete texture samples as black.
    const cellTex = gl.createTexture()
    gl.activeTexture(gl.TEXTURE2)
    gl.bindTexture(gl.TEXTURE_2D, cellTex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    const cellFbo = gl.createFramebuffer()
    let cellCols = 0, cellRows = 0

    // --- glyph atlas: a 1-row horizontal strip of all RAMP chars
    // rendered in white. The glyph pass reads only the atlas's alpha
    // channel (see fragColor above) and tints with u_ink, so the colour
    // baked into the atlas is irrelevant — it could be any colour.
    const buildGlyphAtlas = (): HTMLCanvasElement => {
      const charW = Math.ceil(cellSizePx)
      const charH = Math.ceil(cellSizePx)
      const off = document.createElement('canvas')
      off.width = charW * RAMP.length
      off.height = charH
      const octx = off.getContext('2d')
      if (octx) {
        octx.font = `${cellSizePx}px 'Roboto Mono', ui-monospace, monospace`
        octx.fillStyle = '#FFFFFF'
        octx.textBaseline = 'top'
        for (let i = 0; i < RAMP.length; i++) {
          octx.fillText(RAMP[i] ?? '', i * charW, 0)
        }
      }
      return off
    }
    const glyphTex = gl.createTexture()
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, glyphTex)
    // Note: don't enable UNPACK_FLIP_Y_WEBGL — the glyph pass is
    // already working in top-origin coordinates (it flips gl_FragCoord.y),
    // so enabling the upload-time flip on top would invert the texture.
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, buildGlyphAtlas())
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)

    // Re-render the glyph atlas at the current cellSizePx. Only called from
    // setup() when the backing-store cell size actually changes (DPI switch
    // or breakpoint cross) — not on ordinary resizes.
    const rebuildGlyphAtlas = () => {
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, glyphTex)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, buildGlyphAtlas())
    }

    // --- rune mask texture (filled by rasterize() once per resize) ---
    const runeTex = gl.createTexture()
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, runeTex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)

    // --- geometry state ---
    let w = 0, h = 0, cols = 0, rows = 0
    let runeW = 0, runeH = 0

    const setup = () => {
      const rect = canvas.getBoundingClientRect()
      w = rect.width
      h = rect.height
      // Refresh density + cell size in case the DPI or the 768px breakpoint
      // changed since the last setup (monitor swap, orientation, zoom).
      dpr = window.devicePixelRatio || 1
      cellSize = window.innerWidth < 768 ? 6 : 10
      const nextCellSizePx = cellSize * dpr
      canvas.width = Math.ceil(w * dpr)
      canvas.height = Math.ceil(h * dpr)
      cols = Math.ceil(w / cellSize)
      rows = Math.ceil(h / cellSize)
      // Rune sprite size: 55% of the shorter grid axis, preserve aspect.
      const minor = Math.min(cols, rows)
      runeH = Math.max(20, Math.round(minor * 0.55))
      runeW = Math.round(runeH * SVG_ASPECT)
      if (runeW > cols) {
        runeW = cols
        runeH = Math.round(runeW / SVG_ASPECT)
      }
      gl.useProgram(glyphProgram)
      // The backing-store cell size is stable across ordinary resizes, so
      // only re-render the glyph atlas + refresh its uniform when it actually
      // changes (matches on the initial call, so no redundant first rebuild).
      if (nextCellSizePx !== cellSizePx) {
        cellSizePx = nextCellSizePx
        rebuildGlyphAtlas()
        if (uCellSize) gl.uniform1f(uCellSize, cellSizePx)
      }
      if (uResolution) gl.uniform2f(uResolution, canvas.width, canvas.height)

      // Cell grid in backing-store terms — exactly the cells pass 2 can
      // address with floor(px / cellSizePx), including the partial last
      // row and column. (cols/rows above are CSS-pixel and only size the
      // rune; at fractional DPRs the two can differ by one.)
      const nextCols = Math.max(1, Math.ceil(canvas.width / cellSizePx))
      const nextRows = Math.max(1, Math.ceil(canvas.height / cellSizePx))
      if (nextCols !== cellCols || nextRows !== cellRows) {
        cellCols = nextCols
        cellRows = nextRows
        gl.activeTexture(gl.TEXTURE2)
        gl.bindTexture(gl.TEXTURE_2D, cellTex)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, cellCols, cellRows, 0, gl.RG, gl.UNSIGNED_BYTE, null)
        gl.bindFramebuffer(gl.FRAMEBUFFER, cellFbo)
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, cellTex, 0)
        gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      }
      gl.useProgram(cellProgram)
      if (uCellCount) gl.uniform2f(uCellCount, cellCols, cellRows)
      if (uRuneSize) gl.uniform2f(uRuneSize, runeW, runeH)
    }

    // Rasterize profile.svg into a runeW × runeH texture. Sampled by
    // the cell pass to decide inside/outside per cell. Async
    // because <img> loading is async, but only runs at setup + resize.
    const rasterize = () => new Promise<void>((resolve) => {
      const img = new Image()
      img.onload = () => {
        // If the effect was torn down while the image was loading, runeTex
        // has been deleted — binding it would throw INVALID_OPERATION.
        if (destroyed) { resolve(); return }
        const off = document.createElement('canvas')
        off.width = runeW
        off.height = runeH
        const octx = off.getContext('2d')
        if (octx) octx.drawImage(img, 0, 0, runeW, runeH)
        gl.activeTexture(gl.TEXTURE1)
        gl.bindTexture(gl.TEXTURE_2D, runeTex)
        // Note: don't enable UNPACK_FLIP_Y_WEBGL — the cell pass already
        // works in top-origin cell coordinates, so enabling the upload-time
        // flip on top would invert the texture.
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, off)
        resolve()
      }
      img.src = profile
    })

    // Animation clock in ms. Advanced by frame deltas rather than read from
    // the RAF timestamp, so time off-screen or in a background tab is not
    // counted — the breath resumes where it paused instead of jumping.
    let elapsed = 0
    let last = 0
    let raf = 0
    let ready = false
    // Cleanup deletes the GL objects below. Any async work in flight at
    // that moment (rasterize image-load, queued ResizeObserver fire,
    // or a re-entrant RAF tick) must short-circuit before touching GL —
    // otherwise it bindVertexArray's a deleted object, errors, and
    // since tick reschedules itself, errors every frame after that.
    // This matters most under React strict-mode double-mount.
    let destroyed = false
    // RAF only runs when the canvas is in-viewport AND the tab is in
    // the foreground. Start optimistic so we don't delay the first
    // paint while waiting for the IntersectionObserver to fire.
    let intersecting = true
    let pageVisible = !document.hidden
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    // One still frame instead of a loop: the visitor asked for no motion,
    // or the browser could only give us a software renderer (see above).
    const still = reduceMotion || softwareOnly

    const drawFrame = () => {
      gl.bindVertexArray(vao)

      gl.bindFramebuffer(gl.FRAMEBUFFER, cellFbo)
      gl.viewport(0, 0, cellCols, cellRows)
      gl.useProgram(cellProgram)
      if (uBreath) gl.uniform1f(uBreath, breathAt(elapsed))
      if (uTime) gl.uniform1f(uTime, elapsed / 1000)
      gl.drawArrays(gl.TRIANGLES, 0, 6)

      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.useProgram(glyphProgram)
      gl.drawArrays(gl.TRIANGLES, 0, 6)
    }

    const tick = (t: number) => {
      if (destroyed) return
      raf = requestAnimationFrame(tick)
      if (!ready) return
      if (t - last < 80) return
      const dt = last === 0 ? 16 : t - last
      last = t
      elapsed += dt
      drawFrame()
    }

    const startLoop = () => {
      if (destroyed) return
      if (raf !== 0) return
      if (still || !intersecting || !pageVisible) return
      // Reset the time-since-last so the first frame after a resume
      // doesn't see a huge dt and jump the breath forward.
      last = 0
      raf = requestAnimationFrame(tick)
    }

    const stopLoop = () => {
      if (raf === 0) return
      cancelAnimationFrame(raf)
      raf = 0
    }

    // The store stamps data-theme before it notifies, so the computed style
    // read in applyInk is already the incoming palette. When the RAF loop is
    // idle (still frame, off-screen, hidden tab) nothing else would
    // repaint, so draw one frame here.
    const unsubscribeTheme = useThemeStore.subscribe((state, prev) => {
      if (destroyed || state.theme === prev.theme) return
      applyInk()
      if (ready && raf === 0) drawFrame()
    })

    setup()
    rasterize().then(() => {
      if (destroyed) return
      ready = true
      if (still) drawFrame()
      else startLoop()
    })

    const io = new IntersectionObserver(([entry]) => {
      if (destroyed || entry == null) return
      intersecting = entry.isIntersecting
      if (intersecting) startLoop()
      else stopLoop()
    })
    io.observe(canvas)

    const onVisibility = () => {
      if (destroyed) return
      pageVisible = !document.hidden
      if (pageVisible) startLoop()
      else stopLoop()
    }
    document.addEventListener('visibilitychange', onVisibility)

    // ResizeObserver on the canvas (not window 'resize') so we react to
    // iOS Safari URL-bar collapse, orientation changes, and any other
    // size shift of the 100vh container — keeps the backing store in
    // step with the CSS box so the GPU output isn't stretched.
    const onResize = () => {
      if (destroyed) return
      setup()
      rasterize().then(() => {
        if (destroyed) return
        if (still) drawFrame()
      })
    }
    const ro = new ResizeObserver(onResize)
    ro.observe(canvas)

    return () => {
      destroyed = true
      unsubscribeTheme()
      io.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
      stopLoop()
      ro.disconnect()
      gl.deleteTexture(glyphTex)
      gl.deleteTexture(runeTex)
      gl.deleteBuffer(vbo)
      gl.deleteVertexArray(vao)
      gl.deleteTexture(cellTex)
      gl.deleteFramebuffer(cellFbo)
      gl.deleteProgram(cellProgram)
      gl.deleteProgram(glyphProgram)
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      className="hero-rune-canvas"
      aria-hidden
    />
  )
}

export default HeroRuneCanvas
