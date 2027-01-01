// The painter: it draws the frames that the Kravo program describes, on the graphics card.
//
// It knows boxes, letters, pictures and lines, groups that move or scroll, and what can be
// pressed. It knows nothing of this app. All of a frame is one list of equal pieces and one
// small shader, as in GPUI; letters are drawn once into an atlas. It draws after a change and
// while something moves, and then it sleeps.
//
// It stands here in JavaScript only until Kravo can open a surface on Android by itself (package
// K4 of KGP). The frames, and the shader with them, stay as they are then.
"use strict"

const painter = (() => {
  const FLOATS = 26, MOST_GROUPS = 64, ATLAS = 2048
  const FONTS = {
    loud: ["Space Grotesk", "fonts/space-grotesk.woff2", 700],
    title: ["Space Grotesk", "fonts/space-grotesk.woff2", 500], plain: ["Plus Jakarta Sans", "fonts/plus-jakarta-sans.woff2", 500],
    strong: ["Plus Jakarta Sans", "fonts/plus-jakarta-sans.woff2", 700], name: ["Syne", "fonts/syne-name.woff2", 800],
  }
  const still = matchMedia("(prefers-reduced-motion: reduce)")
  const style = (e, more) => Object.assign(e.style, more)

  const canvas = document.createElement("canvas")
  // Where the app itself draws (the sheet of the studio) lies below, and what a screen reader
  // can find lies above. The pictures of this page are all on the canvas between them.
  const below = document.createElement("div"), above = document.createElement("div"), field = document.createElement("input")
  document.body.append(below, canvas, above, field)
  style(document.body, { margin: 0, overflow: "hidden", touchAction: "none", userSelect: "none", overscrollBehavior: "none" })
  for (const e of [below, canvas, above]) style(e, { position: "fixed", inset: 0, width: "100%", height: "100%" })
  style(canvas, { pointerEvents: "none" })
  style(above, { overflow: "clip", pointerEvents: "none" })
  style(field, { position: "fixed", opacity: 0, pointerEvents: "none", border: 0, padding: 0, fontSize: "16px", left: 0, top: 0 })
  field.id = "field"
  field.tabIndex = -1
  field.ariaHidden = "true"

  // --- the graphics card ---

  const VERTEX = `#version 300 es
    uniform vec2 u_screen; uniform float u_sharp;
    uniform vec4 u_move[${MOST_GROUPS}], u_clip[${MOST_GROUPS}], u_edge[${MOST_GROUPS}];
    layout(location=0) in vec4 a_box;    // x, y, wide, high; of a line: its two ends
    layout(location=1) in vec4 a_shape;  // how far the left and the right side lean, corner, border
    layout(location=2) in vec4 a_fill;
    layout(location=3) in vec4 a_line;
    layout(location=4) in vec4 a_part;   // the part of a picture or of the atlas
    layout(location=5) in vec4 a_kind;   // 0 box, 1 letter, 2 picture, 3 line; group; opacity; -
    layout(location=6) in vec2 a_more;
    out vec2 v_at, v_part, v_screen; flat out vec4 v_box, v_shape, v_fill, v_line, v_clip, v_edge; flat out vec3 v_kind;
    void main() {
      vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
      vec4 move = u_move[int(a_kind.y)];
      float soft = a_kind.x == 1. ? 0. : 1. / u_sharp;
      vec2 p;
      if (a_kind.x == 3.) {
        vec2 a = a_box.xy, b = a_box.zw, along = b - a;
        float far = length(along), r = a_shape.w * .5 + soft;
        along = far > 0. ? along / far : vec2(1, 0);
        vec2 side = vec2(-along.y, along.x);
        v_at = vec2(mix(-r, far + r, corner.x), mix(-r, r, corner.y));
        p = a + along * v_at.x + side * v_at.y;
        v_box = vec4(0, 0, far, 0);
      } else {
        v_at = mix(vec2(-soft), a_box.zw + soft, corner);
        p = a_box.xy + v_at;
        v_box = a_box;
        v_part = mix(a_part.xy, a_part.zw, v_at / a_box.zw);
      }
      v_screen = p * move.z + move.xy;
      v_shape = a_shape; v_fill = a_fill; v_line = a_line;
      v_kind = vec3(a_kind.x, a_kind.z * move.w, move.z);
      v_clip = u_clip[int(a_kind.y)]; v_edge = u_edge[int(a_kind.y)];
      gl_Position = vec4(v_screen / u_screen * vec2(2, -2) + vec2(-1, 1), 0, 1);
    }`
  const PIECE = `#version 300 es
    precision highp float;
    uniform float u_sharp; uniform sampler2D u_picture;
    in vec2 v_at, v_part, v_screen; flat in vec4 v_box, v_shape, v_fill, v_line, v_clip, v_edge; flat in vec3 v_kind;
    out vec4 color;
    // How far a point is inside of the shape.
    float inside(vec2 p, vec2 size) {
      if (v_shape.z > 0.) {
        vec2 q = abs(p - size * .5) - size * .5 + v_shape.z;
        return v_shape.z - length(max(q, 0.)) - min(max(q.x, q.y), 0.);
      }
      float left = (p.x - v_shape.x * (1. - p.y / size.y)) * size.y / length(vec2(size.y, v_shape.x));
      float right = (size.x - v_shape.y * p.y / size.y - p.x) * size.y / length(vec2(size.y, v_shape.y));
      return min(min(left, right), min(p.y, size.y - p.y));
    }
    void main() {
      float sharp = u_sharp * v_kind.z, there;
      vec4 c = v_fill;
      if (v_kind.x == 1.) {
        there = texture(u_picture, v_part).r;
      } else if (v_kind.x == 3.) {
        vec2 q = vec2(v_at.x - clamp(v_at.x, 0., v_box.z), v_at.y);
        there = clamp((v_shape.w * .5 - length(q)) * sharp + .5, 0., 1.);
        c = mix(v_fill, v_line, clamp(v_at.x / max(v_box.z, .001), 0., 1.));
      } else {
        float d = inside(v_at, v_box.zw);
        there = clamp(d * sharp + .5, 0., 1.);
        if (v_kind.x == 2.) {
          vec2 q = clamp(v_part, 0., 1.);
          vec4 t = texture(u_picture, q);
          c = vec4(t.rgb, q == v_part ? 1. : 0.);
        }
        // From one color to another, downward (-1) or to the right (-2).
        if (v_shape.w < 0.) c = mix(v_fill, v_line, clamp(v_shape.w < -1.5 ? v_at.x / v_box.z : v_at.y / v_box.w, 0., 1.));
        if (v_shape.w > 0.) c = mix(v_line, c, clamp((d - v_shape.w) * sharp + .5, 0., 1.));
      }
      vec2 a = (v_screen - v_clip.xy) * u_sharp + .5, b = (v_clip.zw - v_screen) * u_sharp + .5;
      there *= clamp(a.x, 0., 1.) * clamp(a.y, 0., 1.) * clamp(b.x, 0., 1.) * clamp(b.y, 0., 1.);
      // The leaning edge behind which a page comes in.
      float q = v_screen.x + v_screen.y * v_edge.z, k = u_sharp / sqrt(1. + v_edge.z * v_edge.z);
      there *= clamp((q - v_edge.x) * k + .5, 0., 1.) * clamp((v_edge.y - q) * k + .5, 0., 1.);
      float alpha = c.a * there * v_kind.y;
      color = vec4(c.rgb * alpha, alpha);
    }`

  let gl, program, at, buffer, atlas
  let sharp = devicePixelRatio

  function begin() {
    gl = canvas.getContext("webgl2", { alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: "low-power" })
    if (!gl) throw new Error("This phone gives no picture (WebGL 2)")
    const shader = (kind, text) => {
      const s = gl.createShader(kind)
      gl.shaderSource(s, text)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s))
      return s
    }
    program = gl.createProgram()
    gl.attachShader(program, shader(gl.VERTEX_SHADER, VERTEX))
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, PIECE))
    gl.linkProgram(program)
    gl.useProgram(program)
    at = Object.fromEntries(["u_screen", "u_sharp", "u_move", "u_clip", "u_edge"].map(n => [n, gl.getUniformLocation(program, n)]))
    buffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    for (let i = 0; i < 7; i++) {
      gl.enableVertexAttribArray(i)
      gl.vertexAttribDivisor(i, 1)
    }
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    new_atlas()
    pictures.clear()
  }
  // Android may take the graphics card away. Then everything is made again from the last frame.
  canvas.addEventListener("webglcontextlost", event => event.preventDefault())
  canvas.addEventListener("webglcontextrestored", () => {
    begin()
    prepare()
    wake()
  })

  // --- letters: each one is drawn once ---

  const ink = new OffscreenCanvas(8, 8).getContext("2d", { willReadFrequently: true })
  let letters, shelf

  function new_atlas() {
    letters = new Map()
    shelf = { x: 1, y: 1, high: 0 }
    atlas = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, atlas)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, ATLAS, ATLAS / 2, 0, gl.RED, gl.UNSIGNED_BYTE, null)
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v)
  }

  // `shift` is the part of a point by which it stands to the right, in quarters.
  function letter(font, size, text, shift) {
    const key = `${font} ${size} ${shift} ${text}`
    const known = letters.get(key)
    if (known) return known
    const [family, , weight] = FONTS[font], css = `${weight} ${size * sharp}px "${family}", sans-serif`
    ink.font = css
    ink.fontKerning = "none"
    const m = ink.measureText(text)
    const left = Math.ceil(m.actualBoundingBoxLeft) + 2, up = Math.ceil(m.actualBoundingBoxAscent) + 2
    const wide = left + Math.ceil(m.actualBoundingBoxRight) + 3, high = up + Math.ceil(m.actualBoundingBoxDescent) + 2
    const out = { far: m.width / sharp, left: left / sharp, up: up / sharp, wide: wide / sharp, high: high / sharp, part: null }
    if (text.trim() && wide < ATLAS) {
      if (shelf.x + wide + 1 > ATLAS) shelf = { x: 1, y: shelf.y + shelf.high + 1, high: 0 }
      // Full: it begins again, with what this frame needs.
      if (shelf.y + high + 1 > ATLAS / 2) throw FULL
      ink.canvas.width = wide
      ink.canvas.height = high
      ink.font = css
      ink.fontKerning = "none"
      ink.fillStyle = "#fff"
      ink.fillText(text, left + shift / 4, up)
      const data = ink.getImageData(0, 0, wide, high).data, one = new Uint8Array(wide * high)
      for (let i = 0; i < one.length; i++) one[i] = data[i * 4 + 3]
      gl.bindTexture(gl.TEXTURE_2D, atlas)
      gl.texSubImage2D(gl.TEXTURE_2D, 0, shelf.x, shelf.y, wide, high, gl.RED, gl.UNSIGNED_BYTE, one)
      out.part = [shelf.x / ATLAS, shelf.y / (ATLAS / 2), (shelf.x + wide) / ATLAS, (shelf.y + high) / (ATLAS / 2)]
      shelf.x += wide + 1
      shelf.high = Math.max(shelf.high, high)
    }
    letters.set(key, out)
    return out
  }
  const FULL = new Error("The atlas is full")

  // --- pictures ---

  const pictures = new Map()
  let lent = () => null           // pictures that are no files, such as the layers of the sheet
  let used = 0
  function load(src, points) {
    // Small ones are kept small.
    const most = points * sharp > 480 ? 1600 : 480, key = src + " " + most
    let p = pictures.get(key)
    if (!p) {
      pictures.set(key, p = { texture: null, wide: 0, high: 0 })
      const mine = p, card = gl
      ;(async () => {
        let image = await lent(src)
        if (!image) {
          const answer = await fetch("/saved/" + src)
          if (!answer.ok) throw new Error(src + " is not there")
          image = await createImageBitmap(await answer.blob())
        }
        const s = most / Math.max(image.width, image.height)
        if (s < 1) image = await createImageBitmap(image, { resizeWidth: Math.round(image.width * s), resizeHeight: Math.round(image.height * s), resizeQuality: "high" })
        // A large picture takes the card a while: not in the middle of a movement.
        await rest()
        if (pictures.get(key) !== mine || card !== gl) return
        mine.texture = gl.createTexture()
        mine.wide = image.width
        mine.high = image.height
        gl.bindTexture(gl.TEXTURE_2D, mine.texture)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
        gl.generateMipmap(gl.TEXTURE_2D)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
        image.close()
        prepare()
        wake()
      })().catch(error => console.error(error.message))
    }
    p.used = used
    return p
  }
  function drop_old_pictures() {
    // Those that no frame has shown for a while give their memory back.
    for (const [key, p] of pictures) {
      if (pictures.size <= 60) break
      if (p.used >= used - 2 || !p.texture) continue
      gl.deleteTexture(p.texture)
      pictures.delete(key)
    }
  }

  // --- a frame becomes pieces ---

  const colors = new Map()
  function rgba(c) {
    if (!c) return [0, 0, 0, 0]
    if (!colors.has(c)) colors.set(c, [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255).concat(1))
    return colors.get(c)
  }

  // One frame, ready for the card: pieces, and runs of them that share a picture.
  function pieces(frame, lines) {
    const out = [], runs = []
    let texture = null, erase = false
    const add = (box, shape, fill, line, part, kind, group, opacity, tex) => {
      if (tex && texture && tex !== texture) texture = null
      if (!runs.length || runs.at(-1).erase !== erase || (tex && !texture && runs.at(-1).texture && runs.at(-1).texture !== tex)) {
        runs.push({ first: out.length / FLOATS, count: 0, texture: null, erase })
        texture = null
      }
      if (tex) runs.at(-1).texture = texture = tex
      runs.at(-1).count++
      out.push(...box, ...shape, ...fill, ...line, ...part, kind, group, opacity, 0, 0, 0)
    }
    const NO = [0, 0, 0, 0]
    frame.items.forEach((item, index) => {
      item.first = out.length / FLOATS
      const dim = (item.dim ?? 1) * (item.t >= 0 && frame.taps[item.t].id === touched ? 0.55 : 1)
      // Nothing is drawn where the app itself draws: what lies below the canvas shows there.
      erase = item.k === "hole"
      if (erase) {
        add(item.box, NO, [0, 0, 0, 1], NO, NO, 0, item.g, 1)
      } else if (item.k === "box") {
        const [border, line] = item.shade ?? item.border ?? [0, null]
        add(item.box, [...item.cut, item.round, border], rgba(item.fill), rgba(line), NO, 0, item.g, dim)
      } else if (item.k === "text") {
        const y = Math.round(item.y * sharp) / sharp, fill = rgba(item.color)
        // Words in other scripts stay whole, so that their letters can join.
        const whole = /[^\u0000-\u024f\u2010-\u2026\u2212]/.test(item.words)
        let x = item.x
        for (const c of whole ? [item.words] : item.words) {
          const q = Math.floor(x * sharp), shift = Math.floor((x * sharp - q) * 4)
          const l = letter(item.font, item.size, c, shift)
          if (l.part) add([q / sharp - l.left, y - l.up, l.wide, l.high], NO, fill, NO, l.part, 1, item.g, dim, atlas)
          x += l.far + item.space
        }
      } else if (item.k === "picture") {
        let [x, y, w, h] = item.box
        const p = load(item.src, Math.max(w, h))
        if (!p.texture) {
          if (!item.contain) add(item.box, [...item.cut, 0, 0], rgba(item.fill), NO, NO, 0, item.g, dim)
          return
        }
        if (item.contain) {
          const s = Math.min(w / p.wide, h / p.high)
          x += (w - p.wide * s) / 2
          y += (h - p.high * s) / 2
          w = p.wide * s
          h = p.high * s
        }
        const s = Math.max(w / p.wide, h / p.high), u = w / p.wide / s / 2, v = h / p.high / s / 2
        add([x, y, w, h], [...item.cut, 0, 0], NO, NO, [0.5 - u, 0.5 - v, 0.5 + u, 0.5 + v], 2, item.g, dim, p.texture)
      } else if (item.k === "line") {
        const p = item.points, n = p.length / 2 - 1, mix = item.colors.map(rgba)
        // How much of the line is there.
        let there = n
        if (item.part !== undefined) there = n * Math.min(1, Math.max(0, ((lines.get(item.key) ?? item.part) - item.span[0]) / (item.span[1] - item.span[0])))
        const color = t => {
          const i = Math.min(mix.length - 2, Math.floor(t * (mix.length - 1))), f = t * (mix.length - 1) - i
          return mix[i].map((v, k) => v + (mix[i + 1][k] - v) * f)
        }
        // A pen that is pressed: thin, thick, thin.
        const thick = t => Array.isArray(item.width) ? item.width[0] + (item.width[1] - item.width[0]) * Math.sin(Math.PI * Math.min(1, t ** 0.7)) : item.width
        for (let i = 0; i < there; i++) {
          const f = Math.min(1, there - i), a = [p[i * 2], p[i * 2 + 1]]
          add([...a, a[0] + (p[i * 2 + 2] - a[0]) * f, a[1] + (p[i * 2 + 3] - a[1]) * f], [0, 0, 0, thick((i + f / 2) / n)], color(i / n), color((i + f) / n), NO, 3, item.g, dim)
        }
      }
      item.last = out.length / FLOATS
    })
    return { data: new Float32Array(out), runs }
  }

  // --- what moves ---

  let motions = {}, frame = null, old = null, ready = null, touched = null, lean = 0.4663
  const scrolls = new Map()       // how far each group is scrolled, by its key
  const parts = new Map()         // how much of each line is there now, by its key
  let moves = []                  // {key, motion, from, until, ...}

  function curve([ax, ay, bx, by], x) {
    const at = (a, b, t) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3
    let low = 0, high = 1
    for (let i = 0; i < 22; i++) {
      const t = (low + high) / 2
      if (at(ax, bx, t) < x) low = t
      else high = t
    }
    return at(ay, by, (low + high) / 2)
  }
  const how_far = (m, now) => now >= m.until ? 1 : now <= m.from ? 0 : curve(motions[m.motion].curve, (now - m.from) / (m.until - m.from))

  function start(key, motion, wait = 0, more = {}) {
    const now = performance.now()
    moves = moves.filter(m => m.key !== key)
    if (still.matches) return
    moves.push({ key, motion, from: now + wait, until: now + wait + motions[motion].ms, ...more })
  }

  let last_touch = null           // where the last press was, for what grows out of it

  function take(next) {
    motions = next.motions ?? motions
    if (next.groups.length > MOST_GROUPS) console.error(`${next.groups.length} groups are more than the painter can move`)
    const before = frame, keys = new Map(before?.groups.map(g => [g.key, g]))
    const now = performance.now()
    const had = new Set(moves)
    old = null
    used++
    for (const g of next.groups) {
      const was = keys.get(g.key)
      if (g.glide && was && (was.box[0] !== g.box[0] || was.box[1] !== g.box[1])) start(g.key, "glide", 0, { by: [was.box[0] - g.box[0], was.box[1] - g.box[1]] })
      if (!g.enter || was) continue
      const [motion, wait] = g.enter
      // A page comes in over the one before it.
      if ((motions[motion].cut || motions[motion].under) && before) old = { frame: before, over: false }
      start(g.key, motion, wait, motions[motion].grow ? { box: last_touch } : {})
    }
    const keep = new Set(next.groups.map(g => g.key))
    for (const g of before?.groups ?? []) {
      // What goes lies over the new frame until it is gone.
      if (g.leave && !keep.has(g.key) && !old) {
        old = { frame: before, over: true, first: g.first, last: g.last, key: "leaves " + g.key, group: before.groups.indexOf(g) }
        start(old.key, g.leave)
        if (still.matches) old = null
      }
    }
    for (const g of next.groups) if (g.scroll) scrolls.set(g.key, Math.min(scrolls.get(g.key) ?? 0, g.most))
    const lines = new Set()
    for (const i of next.items) {
      if (i.part === undefined) continue
      lines.add(i.key)
      const from = parts.get(i.key) ?? 0
      if (from !== i.part && !moves.some(m => m.line === i.key && m.to === i.part)) {
        start("line " + i.key, "draw", 0, { line: i.key, start: from, to: i.part })
        if (still.matches) parts.set(i.key, i.part)
      }
    }
    for (const key of parts.keys()) if (!lines.has(key)) parts.delete(key)
    moves = moves.filter(m => m.line ? lines.has(m.line) : keep.has(m.key) || m.key.startsWith("leaves "))
    if (old && !old.over) old.ready = ready
    frame = next
    prepare()
    if (old?.over) old.ready = pieces(old.frame, parts)
    drop_old_pictures()
    // To draw new letters takes a moment. What begins now begins after it, and loses nothing.
    const late = performance.now() - now
    for (const m of moves) {
      if (had.has(m)) continue
      m.from += late
      m.until += late
    }
    wake()
    settle_soon()
    return now
  }

  // When nothing moves any more.
  async function rest() {
    while (moves.length) await new Promise(done => setTimeout(done, Math.max(16, ...moves.map(m => m.until - performance.now()))))
  }

  function prepare() {
    if (!frame) return
    for (let again = 0; again < 2; again++) {
      try {
        ready = pieces(frame, parts)
        return
      } catch (error) {
        if (error !== FULL) throw error
        gl.deleteTexture(atlas)
        new_atlas()
        old = null
      }
    }
  }

  // Where each group is at this moment: moved by, scale, opacity; what is seen of it; its edge.
  function stand(f, now, leaving = -1) {
    const places = []
    for (const [i, g] of f.groups.entries()) {
      const up = places[g.up] ?? { x: 0, y: 0, s: 1, o: 1, clip: [-1e5, -1e5, 1e5, 1e5], edge: [-1e5, 1e5, lean, 0] }
      const p = { ...up, edge: [...up.edge] }
      let slip = 0
      const m = moves.find(m => m.key === (i === leaving ? "leaves " + g.key : g.key))
      if (m && f === frame || i === leaving) {
        const w = m ? motions[m.motion] : {}, t = m ? how_far(m, now) : 1, left = i === leaving ? t : 1 - t
        if (m?.by) {
          p.x += m.by[0] * left * p.s
          p.y += m.by[1] * left * p.s
        } else {
          const by = ((w.x ?? 0) + (w.wide ?? 0) * (g.box?.[2] ?? 0)) * left * p.s
          if (g.mask) slip = by
          else p.x += by
          p.y += (w.y ?? 0) * left * p.s
          if (w.opacity !== undefined) p.o *= 1 - (1 - w.opacity) * left
          if (w.grow && m.box && left > 0) {
            const s = 1 + (m.box[3] / g.box[3] - 1) * left
            const cx = g.box[0] + g.box[2] / 2, cy = g.box[1] + g.box[3] / 2
            p.x += (cx + (m.box[0] + m.box[2] / 2 - cx) * left - cx * s) * p.s
            p.y += (cy + (m.box[1] + m.box[3] / 2 - cy) * left - cy * s) * p.s
            p.s *= s
          }
          if (w.cut && left > 0) {
            const wide = innerWidth + innerHeight * lean
            // What leaves keeps what is right of the edge, until that has gone.
            if (w.cut > 0 || i === leaving) p.edge[0] = Math.max(p.edge[0], wide * left)
            else p.edge[1] = Math.min(p.edge[1], wide * (1 - left))
          }
        }
      }
      if (g.aside) p.o *= 1 - 0.9 * away
      if (g.mask) {
        const at = p.x + p.y * lean + slip
        p.edge[0] = Math.max(p.edge[0], g.mask[0] * p.s + at)
        p.edge[1] = Math.min(p.edge[1], g.mask[1] * p.s + at)
        // Nor above or below it.
        p.clip = [up.clip[0], Math.max(up.clip[1], g.box[1] * p.s + p.y), up.clip[2], Math.min(up.clip[3], (g.box[1] + g.box[3]) * p.s + p.y)]
      }
      if (g.scroll) {
        const b = g.box, a = [b[0] * p.s + p.x, b[1] * p.s + p.y, (b[0] + b[2]) * p.s + p.x, (b[1] + b[3]) * p.s + p.y]
        p.clip = [Math.max(a[0], up.clip[0]), Math.max(a[1], up.clip[1]), Math.min(a[2], up.clip[2]), Math.min(a[3], up.clip[3])]
        p[g.scroll] -= (scrolls.get(g.key) ?? 0) * p.s
      }
      places.push(p)
    }
    return places
  }

  // While a finger is on what the app itself draws (`below`), what stands over it goes aside,
  // nearly out of sight, so that nothing is ever in the way of a line. After a line it comes back a moment
  // after the finger has gone, as another line may follow; after two fingers, which moved the sheet, at once.
  let away = 0, on_below = 0, back_at = 0, stepped = 0, most_below = 0
  function step_aside(now) {
    const to = on_below > 0 || now < back_at ? 1 : 0
    const by = Math.min(50, now - stepped) / 160
    stepped = now
    if (!frame.groups.some(g => g.aside)) {
      away = 0
      return false
    }
    away = still.matches ? to : to > away ? Math.min(to, away + by) : Math.max(to, away - by)
    return away !== to || on_below === 0 && to === 1
  }
  const on_sheet = event => {
    on_below += event.type === "pointerdown" ? 1 : -1
    if (on_below < 0) on_below = 0
    if (event.type === "pointerdown") most_below = on_below === 1 ? 1 : Math.max(most_below, on_below)
    if (on_below === 0) back_at = most_below > 1 ? 0 : performance.now() + 250
    stepped = performance.now()
    wake()
  }

  // --- drawing ---

  let asked = false, frames = 0
  function wake() {
    if (asked || document.hidden) return
    asked = true
    requestAnimationFrame(paint)
  }
  document.addEventListener("visibilitychange", wake)

  function put(f, what, places, first = 0, last = Infinity) {
    const n = f.groups.length, move = new Float32Array(n * 4), clip = new Float32Array(n * 4), edge = new Float32Array(n * 4)
    places.forEach((p, i) => {
      move.set([p.x, p.y, p.s, p.o], i * 4)
      clip.set(p.clip, i * 4)
      edge.set(p.edge, i * 4)
    })
    gl.uniform4fv(at.u_move, move)
    gl.uniform4fv(at.u_clip, clip)
    gl.uniform4fv(at.u_edge, edge)
    gl.bufferData(gl.ARRAY_BUFFER, what.data, gl.DYNAMIC_DRAW)
    for (const run of what.runs) {
      const from = Math.max(run.first, first), to = Math.min(run.first + run.count, last)
      if (to <= from) continue
      gl.bindTexture(gl.TEXTURE_2D, run.texture ?? atlas)
      gl.blendFunc(run.erase ? gl.ZERO : gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      for (let i = 0; i < 7; i++) gl.vertexAttribPointer(i, i === 6 ? 2 : 4, gl.FLOAT, false, FLOATS * 4, from * FLOATS * 4 + i * 16)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, to - from)
    }
  }

  // A page does not come alone: leaning blades in the loud colors run before it, and are gone.
  function blades(now) {
    const m = moves.find(m => motions[m.motion]?.blades && (m.key === old?.key || frame.groups.some(g => g.key === m.key)))
    if (!m) return
    const w = motions[m.motion], wide = innerWidth + innerHeight * lean, h = innerHeight, by = h * lean
    const edge = ahead => {
      const t = curve(w.curve, Math.min(1, Math.max(0, (now - m.from + ahead) / (m.until - m.from))))
      return w.cut > 0 ? wide * (1 - t) : wide * t
    }
    const out = []
    let from = edge(0)
    w.blades.forEach(([color, ahead]) => {
      const to = edge(ahead), a = Math.min(from, to), b = Math.max(from, to)
      if (b - a > 0.5) out.push(a - by, 0, b - a + by, h, by, by, 0, 0, ...rgba(color), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0)
      from = to
    })
    const place = [{ x: 0, y: 0, s: 1, o: 1, clip: [-1e5, -1e5, 1e5, 1e5], edge: [-1e5, 1e5, lean, 0] }]
    if (out.length) put({ groups: [0] }, { data: new Float32Array(out), runs: [{ first: 0, count: out.length / FLOATS, texture: null }] }, place)
  }

  function paint(now) {
    asked = false
    if (!frame || gl.isContextLost()) return
    now = performance.now()
    frames++
    const line_moves = moves.filter(m => m.line)
    for (const m of line_moves) parts.set(m.line, m.start + (m.to - m.start) * how_far(m, now))
    if (line_moves.length) prepare()
    const going = glide(now)
    const wide = Math.round(innerWidth * sharp), high = Math.round(innerHeight * sharp)
    if (canvas.width !== wide || canvas.height !== high) {
      canvas.width = wide
      canvas.height = high
    }
    gl.viewport(0, 0, wide, high)
    gl.uniform2f(at.u_screen, innerWidth, innerHeight)
    gl.uniform1f(at.u_sharp, sharp)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    if (old && !old.over && old.ready) put(old.frame, old.ready, stand(old.frame, now))
    const places = stand(frame, now)
    put(frame, ready, places)
    if (old?.over && old.ready) {
      const a = old.frame.items[old.first]?.first ?? 0, b = old.frame.items[old.last - 1]?.last ?? 0
      put(old.frame, old.ready, stand(old.frame, now, old.group), a, b)
    }
    blades(now)
    const stepping = step_aside(now)
    const before = moves.length
    moves = moves.filter(m => now < m.until)
    if (old && !moves.some(m => m.key === old.key || motions[m.motion].cut || motions[m.motion].under)) {
      old = null
      if (!moves.length) wake()
    }
    if (moves.length || going || before || stepping) wake()
    else settle_soon()
  }

  // --- fingers ---

  let finger = null, fling = null, tell = () => {}, pressed_at = 0
  const contains = (b, x, y) => x >= b[0] && y >= b[1] && x <= b[0] + b[2] && y <= b[1] + b[3]

  // What lies under a point, and the groups that it is in.
  function find(x, y) {
    const places = stand(frame, performance.now())
    for (let i = frame.taps.length - 1; i >= 0; i--) {
      const t = frame.taps[i], p = places[t.g], b = t.box, px = (x - p.x) / p.s, py = (y - p.y) / p.s
      if (p.o < 0.5 || !contains(b, px, py) || x < p.clip[0] || y < p.clip[1] || x > p.clip[2] || y > p.clip[3]) continue
      if (t.cut) {
        const down = (py - b[1]) / b[3]
        if (px < b[0] + t.cut[0] * (1 - down) || px > b[0] + b[2] - t.cut[1] * down) continue
      }
      return { tap: t, part: (px - b[0]) / b[2], box: [b[0] * p.s + p.x, b[1] * p.s + p.y, b[2] * p.s, b[3] * p.s] }
    }
    return null
  }
  // After the sheet was moved, what comes back can be pressed before it is all there.
  function find_back(x, y) {
    const was = away
    if (on_below === 0 && most_below > 1) away = 0
    const found = find(x, y)
    if (!found) away = was
    return found
  }
  // The groups under a point that can scroll this way, the innermost first.
  function scrollers(x, y, way) {
    const places = stand(frame, performance.now()), out = []
    frame.groups.forEach((g, i) => {
      const c = places[i].clip
      if (g.scroll === way && g.most > 0 && x >= c[0] && y >= c[1] && x <= c[2] && y <= c[3]) out.unshift(g)
    })
    return out
  }
  // How far along a slider a finger is, from the left; for a plane also from above, and there
  // it may be outside.
  const slid = ({ tap, box }, x, y) => {
    const far = (x - box[0]) / box[2]
    return tap.slide === "xy" ? [far, (y - box[1]) / box[3]] : Math.min(1, Math.max(0, far))
  }
  // What a page covers cannot be touched through it.
  function touch(id) {
    touched = id
    prepare()
    wake()
  }
  const scroll = (g, by) => {
    const from = scrolls.get(g.key) ?? 0, to = Math.min(g.most, Math.max(0, from + by))
    scrolls.set(g.key, to)
    return to !== from
  }

  // In the sheet or the photo that the app draws itself, and not on the empty ground around them.
  const on_hole = event => event.target !== below && below.contains(event.target)
  addEventListener("pointerdown", event => {
    if (!frame || finger) return
    const { clientX: x, clientY: y } = event, found = find_back(x, y)
    // What lies over the sheet of the studio keeps the finger for itself.
    if (on_hole(event)) {
      if (!found) {
        on_sheet(event)
        return
      }
      event.stopPropagation()
    }
    fling = null
    finger = { id: event.pointerId, x, y, found, moved: false, way: null, times: [[performance.now(), x, y]] }
    if (found?.tap.slide !== undefined) {
      finger.slide = true
      tell({ do: "slide", id: found.tap.id, part: slid(found, x, y), first: true })
    } else if (found && !found.tap.off) touch(found.tap.id)
  }, true)
  for (const kind of ["pointerup", "pointercancel"]) addEventListener(kind, event => {
    if (on_hole(event) && finger?.id !== event.pointerId) on_sheet(event)
  }, true)
  addEventListener("pointermove", event => {
    if (finger?.id !== event.pointerId) return
    const { clientX: x, clientY: y } = event
    if (finger.slide) {
      tell({ do: "slide", id: finger.found.tap.id, part: slid(finger.found, x, y) })
      return
    }
    if (!finger.moved) {
      if (Math.hypot(x - finger.x, y - finger.y) < 9) return
      finger.moved = true
      touch(null)
      finger.way = Math.abs(x - finger.x) > Math.abs(y - finger.y) ? "x" : "y"
      finger.groups = scrollers(finger.x, finger.y, finger.way)
      // A thumb goes in an arc and may begin to the side. Where nothing goes that way, it means the other.
      if (!finger.groups.length) {
        finger.way = finger.way === "x" ? "y" : "x"
        finger.groups = scrollers(finger.x, finger.y, finger.way)
      }
    }
    const [, lx, ly] = finger.times.at(-1)
    finger.times.push([performance.now(), x, y])
    if (finger.groups[0]) scroll(finger.groups[0], finger.way === "x" ? lx - x : ly - y)
    wake()
  })
  addEventListener("pointerup", event => {
    if (finger?.id !== event.pointerId) return
    const { found, moved, slide, groups, way, times } = finger
    finger = null
    if (slide) return
    if (moved) {
      // It goes on as fast as the finger was in the last tenth of a second.
      const end = performance.now(), from = times.find(t => end - t[0] < 100), last = times.at(-1)
      const speed = from && last[0] > from[0] ? (from[way === "x" ? 1 : 2] - last[way === "x" ? 1 : 2]) / (last[0] - from[0]) : 0
      if (groups[0] && Math.abs(speed) > 0.1) fling = { group: groups[0], speed, at: end }
      wake()
      return
    }
    touch(null)
    const now_ = find(event.clientX, event.clientY)
    if (found && now_?.tap.id === found.tap.id && !found.tap.off) press(now_)
  })
  addEventListener("pointercancel", event => {
    if (finger?.id !== event.pointerId) return
    finger = null
    touch(null)
  })
  addEventListener("wheel", event => {
    if (!frame) return
    const way = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? "x" : "y", g = scrollers(event.clientX, event.clientY, way)[0]
    if (g) scroll(g, way === "x" ? event.deltaX : event.deltaY)
    wake()
  }, { passive: true })

  function glide(now) {
    if (!fling) return false
    const g = frame.groups.find(g => g.key === fling.group.key), dt = Math.min(50, now - fling.at)
    fling.at = now
    if (!g || !scroll(g, fling.speed * dt) && dt > 0) fling = null
    else fling.speed *= Math.exp(-dt / 325)
    if (fling && Math.abs(fling.speed) < 0.02) fling = null
    return Boolean(fling)
  }

  function press({ tap, box }) {
    pressed_at = performance.now()
    last_touch = box
    if (tap.input) open_field(tap, box)
    else if (tap.slide === undefined) {
      field.blur()
      tell({ do: "press", id: tap.id })
    }
  }

  // --- typing: the phone's own keyboard and clock write into a field that nobody sees ---

  function open_field(tap, box) {
    const [kind, value] = tap.input
    field.type = kind
    if (kind === "number") field.inputMode = "numeric"
    field.value = value
    field.maxLength = 200
    style(field, { left: box[0] + "px", top: box[1] + "px", width: box[2] + "px", height: box[3] + "px" })
    field.oninput = () => tell({ do: "input", id: tap.id, value: field.value })
    field.onfocus = () => tell({ do: "typing", on: true })
    field.onblur = () => tell({ do: "typing", on: false })
    field.onkeydown = event => { if (event.key === "Enter") field.blur() }
    field.focus({ preventScroll: true })
    if (kind === "time") try { field.showPicker() } catch { /* the keys of the field do it too */ }
  }

  // --- for a screen reader, and for who uses keys ---

  // What is on the screen stands here again as things with a name and a place, once it is still.
  let settling
  function settle_soon() {
    clearTimeout(settling)
    settling = setTimeout(settle, 60)
  }
  function settle() {
    // A slab behind a word may still be on its way; nothing on it can be pressed.
    const only_slabs = moves.every(m => m.line || frame.groups.find(g => g.key === m.key)?.mask)
    if (!frame || finger || fling || !only_slabs) return settle_soon()
    const places = stand(frame, performance.now()), all = [...frame.says.map(s => [s, null]), ...frame.taps.map(t => [t, t.id])]
    // What lies under a page that covers everything is not read.
    const focus = document.activeElement?.dataset?.id, had = [...above.children]
    all.forEach(([s, id], i) => {
      const tag = id === null ? (s.title ? "H2" : "P") : "BUTTON"
      let e = had[i]
      if (!e || e.tagName !== tag) {
        const fresh = document.createElement(tag)
        if (e) e.replaceWith(fresh)
        else above.append(fresh)
        e = fresh
        style(e, { position: "absolute", margin: 0, padding: 0, border: 0, background: "none", color: "transparent", overflow: "hidden", font: "8px sans-serif", pointerEvents: "auto", outlineOffset: "3px" })
      }
      if (e.textContent !== s.name) e.textContent = s.name
      const p = places[s.g], b = s.box
      const left = Math.max(p.clip[0], b[0] * p.s + p.x), top = Math.max(p.clip[1], b[1] * p.s + p.y)
      const right = Math.min(p.clip[2], (b[0] + b[2]) * p.s + p.x), low = Math.min(p.clip[3], (b[1] + b[3]) * p.s + p.y)
      style(e, { left: left + "px", top: top + "px", width: Math.max(0, right - left) + "px", height: Math.max(0, low - top) + "px", visibility: right > left && low > top && !s.hidden ? "visible" : "hidden" })
      if (id === null) return
      e.dataset.id = id
      e.disabled = Boolean(s.off)
      if (s.chosen === undefined) e.removeAttribute("aria-pressed")
      else e.ariaPressed = String(s.chosen)
      e.onclick = () => {
        // A finger has done it already; this is for a screen reader and for keys.
        if (performance.now() - pressed_at > 600) press({ tap: s, box: b })
      }
      if (id === focus) e.focus({ preventScroll: true })
    })
    for (const e of had.slice(all.length)) e.remove()
    above.dataset.still = frames
  }

  // --- what the app uses ---

  async function open() {
    for (const [family, url, weight] of Object.values(FONTS)) {
      const f = new FontFace(family, `url(${url})`, { weight: String(weight) })
      document.fonts.add(f)
      await f.load()
    }
    begin()
  }
  addEventListener("resize", () => {
    if (sharp !== devicePixelRatio) {
      sharp = devicePixelRatio
      if (gl) new_atlas()
    }
  })

  return { open, take, rest, below, listen: f => { tell = f }, lend: f => { lent = f }, covers: (x, y) => Boolean(find(x, y)), forget: src => { for (const k of [...pictures.keys()]) if (k.startsWith(src + " ")) pictures.delete(k) }, get frames() { return frames }, get still() { return Boolean(frame) && !asked && !moves.length && !fling && Number(above.dataset.still) === frames } }
})()
