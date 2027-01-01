// The sheet of the studio: its layers, five tools, pressure, two fingers to move and zoom.
// What stands around it, and which pen is taken, is decided by the program (screens.kv).
"use strict"

const studio = (() => {
  const PAPER = "#fffdf8"
  // How far apart the prints are (part of the size), and how thin the line can get (part of it).
  const KINDS = {
    Pencil: { step: 0.2, thin: 0.5, grain: true },
    Charcoal: { step: 0.12, thin: 0.7, grain: true },
    Pen: { step: 0.1, thin: 0.25 },
    Liner: { step: 0.1, thin: 1 },
    Marker: { step: 0.1, thin: 1, under: true },
    Brush: { step: 0.12, thin: 0.35, soft: true },
    Airbrush: { step: 0.1, thin: 0.8, soft: true },
    // These work on the layer itself; the others lie over it until the stroke ends.
    Eraser: { step: 0.1, thin: 0.6, direct: true },
    Smudge: { step: 0.08, thin: 1, direct: true },
    Own: { step: 0.1, thin: 1 },
  }
  // A brush of the user's: numbers as pages/brushes.js gives them, and the pictures of its tip and grain.
  let own = null
  let steady = 0                 // how far the line stays behind the finger, 0 to 100
  let WIDTH = 1500, HEIGHT = 2000
  // From below to above: {id, name, pad, on, strength, blend, clip, lock}. A list and its
  // layers are never changed, only replaced, so that a step back can keep the old list. Only
  // the dots on a `pad` change, and `seen` counts how often, for the small pictures. `at` is the layer in the hand.
  let layers, at = 0, last_id = 0
  let stroke, before, mix, view, kind = "Pen", color = "#2b2622", changed, opened = false, ready = false, room = null, say = () => {}
  let drawing = null, pen_seen = false
  const fingers = new Map()
  let past = [], future = []

  function canvas() {
    const c = new OffscreenCanvas(WIDTH, HEIGHT)
    c.getContext("2d")           // without it an empty layer has no picture that could be kept
    return c
  }
  const clear = c => c.getContext("2d").clearRect(0, 0, WIDTH, HEIGHT)
  const fresh = (name, more = {}) => ({ id: ++last_id, name, on: true, strength: 100, blend: "source-over", clip: false, lock: false, pad: canvas(), seen: { now: 0 }, ...more })
  const held_layer = () => layers.find(l => l.id === at)
  // shortcut: each layer is kept whole, about 400 MB at most; in tiles when that is too few layers.
  const most = () => Math.max(2, Math.min(50, Math.floor(4e8 / (WIDTH * HEIGHT * 4)) - 4))
  const desk = document.createElement("div"), sheet = document.createElement("canvas")
  desk.append(sheet)
  Object.assign(desk.style, { position: "absolute", inset: 0, touchAction: "none" })
  Object.assign(sheet.style, { position: "absolute", left: 0, top: 0, transformOrigin: "0 0", background: PAPER })
  const shown = sheet.getContext("2d")

  // --- what is seen ---

  // A box is [left, top, right, bottom]. Only what changed is drawn again: a whole sheet for
  // each small move is too much for a weak phone.
  const all = () => [0, 0, WIDTH, HEIGHT], nothing = () => [WIDTH, HEIGHT, 0, 0]
  const with_ = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]
  // On whole points and on the sheet: [x, y, width, height].
  function whole(b) {
    const x = Math.max(0, Math.floor(b[0])), y = Math.max(0, Math.floor(b[1]))
    return [x, y, Math.min(WIDTH, Math.ceil(b[2])) - x, Math.min(HEIGHT, Math.ceil(b[3])) - y]
  }
  const copy = (pen, from, r) => { if (r[2] > 0 && r[3] > 0) pen.drawImage(from, ...r, ...r) }

  let stale = nothing()
  function show(box = all()) {
    const r = whole(box)
    if (r[2] <= 0 || r[3] <= 0) return
    shown.globalAlpha = 1
    shown.globalCompositeOperation = "source-over"
    shown.fillStyle = PAPER
    shown.fillRect(...r)
    let base = null              // what the layers with `clip` over it are cut by
    for (const l of layers) {
      if (!l.clip) base = l
      const cut = l.clip && base
      if (!l.on || cut && !base.on) continue
      const live = drawing && l.id === at && !KINDS[kind].direct
      // shortcut: what is cut by a layer follows a stroke on that layer only when it ends.
      const from = live || cut ? mixed(l, r, live, cut && base) : l.pad
      shown.globalAlpha = l.strength / 100
      shown.globalCompositeOperation = l.blend
      copy(shown, from, r)
    }
  }

  // A layer with the stroke that is not finished, and without what the layer below cuts off.
  function mixed(l, r, live, base) {
    const pen = mix.getContext("2d")
    pen.save()
    pen.beginPath()
    pen.rect(...r)
    pen.clip()
    pen.clearRect(...r)
    copy(pen, l.pad, r)
    if (live) put(pen, r, l)
    if (base) {
      pen.globalCompositeOperation = "destination-in"
      copy(pen, base.pad, r)
    }
    pen.restore()
    return mix
  }

  let asked = false
  function show_soon(box) {
    stale = with_(stale, box)
    if (asked) return
    asked = true
    requestAnimationFrame(() => {
      asked = false
      const box = stale
      stale = nothing()
      if (layers) show(box)
    })
  }

  function put(pen, r, l) {
    pen.save()
    pen.globalAlpha = KINDS[kind].strength / 100
    if (l.lock) pen.globalCompositeOperation = "source-atop"
    else if (KINDS[kind].under) pen.globalCompositeOperation = "multiply"
    else if (kind === "Own") pen.globalCompositeOperation = own.blend
    let from = stroke
    if (drawing?.paper) {
      // The stroke, and only where the paper lets it through.
      const c = before.getContext("2d")
      c.save()
      c.beginPath()
      c.rect(...r)
      c.clip()
      c.clearRect(...r)
      copy(c, stroke, r)
      c.globalCompositeOperation = "destination-in"
      c.fillStyle = drawing.paper
      c.fillRect(...r)
      c.restore()
      from = before
    }
    copy(pen, from, r)
    pen.restore()
  }

  // `r` turns the sheet, `f` is -1 when it is seen in a mirror.
  function fit() {
    // What floats above and below stays free.
    const wide = room[2] - 24, high = room[3] - 150, s = Math.min(wide / WIDTH, high / HEIGHT)
    view = { s, r: 0, f: view?.f ?? 1 }
    hold([WIDTH / 2, HEIGHT / 2], room[2] / 2, 58 + high / 2)
  }
  const turned = (x, y, r) => [x * Math.cos(r) - y * Math.sin(r), x * Math.sin(r) + y * Math.cos(r)]
  // The point of the sheet under a point of the desk, and the sheet so that a point lies there.
  const under = (x, y) => {
    const [a, b] = turned(x - view.x, y - view.y, -view.r)
    return [a / view.s / view.f, b / view.s]
  }
  function hold([a, b], x, y) {
    const [dx, dy] = turned(a * view.s * view.f, b * view.s, view.r)
    view.x = x - dx
    view.y = y - dy
    move()
  }
  function mirror() {
    const x = room[2] / 2, y = room[3] / 2, p = under(x, y)
    view.f = -view.f
    view.r = -view.r
    hold(p, x, y)
  }

  const move = () => { sheet.style.transform = `translate(${view.x}px, ${view.y}px) rotate(${view.r}rad) scale(${view.s * view.f}, ${view.s})` }

  // --- the stroke ---

  // Grain of paper in the color of the pencil.
  function grain() {
    const c = new OffscreenCanvas(256, 256), pen = c.getContext("2d"), data = pen.createImageData(256, 256)
    pen.fillStyle = color
    pen.fillRect(0, 0, 1, 1)
    const [r, g, b] = pen.getImageData(0, 0, 1, 1).data
    for (let i = 0; i < data.data.length; i += 4) {
      data.data.set([r, g, b, Math.random() < 0.3 ? 40 : 130 + Math.random() * 125], i)
    }
    pen.putImageData(data, 0, 0)
    return stroke.getContext("2d").createPattern(c, "repeat")
  }

  // --- brushes of the user ---

  const masks = new Map()        // pictures of tips and grains, by name; the newest 40
  function mask(name) {
    if (!name) return null
    if (!masks.has(name)) {
      masks.set(name, fetch("/saved/" + name).then(r => r.ok ? r.blob() : Promise.reject(new Error("The picture of this brush is not there any more."))).then(createImageBitmap))
      if (masks.size > 40) masks.delete(masks.keys().next().value)
    }
    return masks.get(name)
  }
  // The brush with its pictures; until they are there it paints with a round tip.
  async function with_pictures(b) {
    const [tip, grain] = await Promise.all([mask(b.tip), mask(b.grain)])
    return { ...b, mask: tip, paper: grain }
  }
  const bend = (c, p) => {
    if (!c.length) return p
    if (p <= c[0]) return c[1]
    for (let i = 2; i < c.length; i += 2) if (p <= c[i]) return c[i - 1] + (c[i + 1] - c[i - 1]) * (p - c[i - 2]) / (c[i] - c[i - 2] || 1)
    return c.at(-1)
  }

  // The tip in its color, no larger than it is needed. When the color may change by chance,
  // there are twelve of them to choose from.
  function prints_of(b, size, color) {
    const wide = b.mask ? b.mask.width / Math.max(b.mask.width, b.mask.height) : 1, high = b.mask ? b.mask.height / Math.max(b.mask.width, b.mask.height) : 1
    const n = Math.min(512, Math.max(2, Math.ceil(size))), many = b.hue || b.color || b.light ? 12 : 1
    return Array.from({ length: many }, () => {
      const c = new OffscreenCanvas(Math.max(1, Math.round(n * wide)), Math.max(1, Math.round(n * high))), pen = c.getContext("2d")
      pen.imageSmoothingQuality = "high"
      if (b.mask) pen.drawImage(b.mask, 0, 0, c.width, c.height)
      else if (b.hard >= 0.98) {
        pen.arc(n / 2, n / 2, n / 2 - 0.5, 0, 7)
        pen.fill()
      } else {
        const ring = pen.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2)
        ring.addColorStop(b.hard, "#000")
        // Soft at both ends, like a hill.
        for (const t of [0.25, 0.5, 0.75, 1]) ring.addColorStop(b.hard + (1 - b.hard) * t, `rgb(0 0 0 / ${(1 + Math.cos(t * Math.PI)) / 2})`)
        pen.fillStyle = ring
        pen.fillRect(0, 0, n, n)
      }
      pen.globalCompositeOperation = "source-in"
      pen.fillStyle = many > 1 ? by_chance(color, b) : color
      pen.fillRect(0, 0, c.width, c.height)
      return c
    })
  }
  function by_chance(color, b) {
    const [r, g, bl] = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255), most = Math.max(r, g, bl), far = most - Math.min(r, g, bl), light = most - far / 2
    const hue = !far ? 0 : most === r ? (g - bl) / far : most === g ? 2 + (bl - r) / far : 4 + (r - g) / far
    const full = !far ? 0 : far / (1 - Math.abs(2 * light - 1)), some = amount => (Math.random() * 2 - 1) * amount * 100
    return `hsl(${hue * 60 + some(b.hue) * 1.8} ${Math.min(100, Math.max(0, full * 100 + some(b.color)))}% ${Math.min(100, Math.max(0, light * 100 + some(b.light) / 2))}%)`
  }

  // The grain as a paper that lies under the whole sheet.
  function paper_of(b, pen) {
    if (!b.paper || !b.grain_depth) return null
    const c = new OffscreenCanvas(b.paper.width, b.paper.height), p = c.getContext("2d")
    p.fillStyle = `rgb(0 0 0 / ${1 - b.grain_depth})`
    p.fillRect(0, 0, c.width, c.height)
    p.globalCompositeOperation = "lighter"
    p.globalAlpha = b.grain_depth
    p.drawImage(b.paper, 0, 0)
    const out = pen.createPattern(c, "repeat")
    out.setTransform(new DOMMatrix().scale(b.grain_scale))
    return out
  }

  // How far from its middle a print can reach.
  const reach = (b, size) => size * (0.75 + b.scatter) + 2
  // One print, or as many as the brush throws at once. `way` is where the line goes.
  function print(pen, prints, b, size, x, y, pressure, way) {
    const wide = size * (b.thin + (1 - b.thin) * bend(b.size_curve, pressure))
    pen.globalCompositeOperation = "source-over"
    pen.globalAlpha = b.flow * (b.faint + (1 - b.faint) * bend(b.flow_curve, pressure))
    for (let i = 0; i < b.count; i++) {
      const c = prints[Math.floor(Math.random() * prints.length)], s = Math.max(0.8, wide * (1 - b.rough * Math.random())) / Math.max(c.width, c.height)
      const a = b.turn * Math.PI / 180 + (b.follow ? way : 0) + (Math.random() * 2 - 1) * b.spin * Math.PI
      const far = b.scatter * size * Math.sqrt(Math.random()), to = Math.random() * 7, cos = Math.cos(a) * s, sin = Math.sin(a) * s
      pen.setTransform(cos, sin, -sin * b.round, cos * b.round, x + far * Math.cos(to), y + far * Math.sin(to))
      pen.drawImage(c, -c.width / 2, -c.height / 2)
    }
    pen.resetTransform()
  }

  // A stroke as this brush makes it, for the lists and for other programs.
  async function preview(b, wide, high, color, ground) {
    b = await with_pictures(b)
    const c = new OffscreenCanvas(wide, high), pen = c.getContext("2d"), size = Math.min(b.size, high * 0.42 / (1 + b.scatter)), prints = prints_of(b, size, color)
    const edge = Math.min(wide / 4, high * 0.3), at = t => [edge + (wide - 2 * edge) * t, high / 2 - Math.sin(t * 2 * Math.PI) * high * 0.2]
    const step = Math.max(0.7, size * b.step) / (wide * 1.1)
    for (let t = 0; t <= 1; t += step) {
      const [x, y] = at(t), [nx, ny] = at(t + 0.01)
      print(pen, prints, b, size, x, y, Math.sin(Math.PI * t) ** 0.6, Math.atan2(ny - y, nx - x))
    }
    pen.globalAlpha = 1
    const paper = paper_of(b, pen)
    if (paper) {
      pen.globalCompositeOperation = "destination-in"
      pen.fillStyle = paper
      pen.fillRect(0, 0, wide, high)
    }
    if (ground) {
      pen.globalCompositeOperation = "destination-over"
      pen.fillStyle = ground
      pen.fillRect(0, 0, wide, high)
    }
    return c
  }

  function stamp(x, y, pressure) {
    const k = KINDS[kind], rubber = kind === "Eraser"
    if (kind === "Own") {
      const far = reach(own, k.size), box = [x - far, y - far, x + far, y + far]
      drawing.box = with_(drawing.box, box)
      drawing.fresh = with_(drawing.fresh, box)
      drawing.printed = true
      return print(stroke.getContext("2d"), drawing.prints, own, k.size, x, y, pressure, drawing.way)
    }
    const pen = (k.direct ? held_layer().pad : stroke).getContext("2d")
    const r = Math.max(0.6, k.size / 2 * (k.thin + (1 - k.thin) * pressure))
    const box = [x - r - 2, y - r - 2, x + r + 2, y + r + 2]
    drawing.box = with_(drawing.box, box)
    drawing.fresh = with_(drawing.fresh, box)
    if (kind === "Smudge") return smudge(pen, x, y, r)
    pen.globalCompositeOperation = rubber ? "destination-out" : "source-over"
    pen.globalAlpha = 1
    pen.fillStyle = drawing.fill
    if (k.soft) {
      const ring = pen.createRadialGradient(x, y, 0, x, y, r)
      ring.addColorStop(0, color + "38")
      ring.addColorStop(0.6, color + "1c")
      ring.addColorStop(1, color + "00")
      pen.fillStyle = ring
    } else if (k.grain) {
      pen.globalAlpha = 0.35 + 0.4 * pressure
    } else if (rubber) {
      pen.globalAlpha = k.strength / 100
    }
    pen.beginPath()
    pen.arc(x, y, r, 0, 7)
    pen.fill()
  }

  // Takes what was under the last print, soft at its edge, and lays it here.
  function smudge(pen, x, y, r) {
    const d = drawing, size = Math.ceil(r * 2)
    if (d.from) {
      const tip = d.tip ??= new OffscreenCanvas(size, size).getContext("2d")
      tip.globalCompositeOperation = "copy"
      tip.drawImage(held_layer().pad, d.from[0] - r, d.from[1] - r, size, size, 0, 0, size, size)
      const ring = tip.createRadialGradient(r, r, r * 0.4, r, r, r)
      ring.addColorStop(0, "#000")
      ring.addColorStop(1, "#0000")
      tip.fillStyle = ring
      tip.globalCompositeOperation = "destination-in"
      tip.fillRect(0, 0, size, size)
      pen.globalAlpha = KINDS.Smudge.strength / 100
      pen.globalCompositeOperation = held_layer().lock ? "source-atop" : "source-over"
      pen.drawImage(tip.canvas, x - r, y - r)
    }
    d.from = [x, y]
  }

  // Shows what the last points added.
  function show_fresh() {
    show_soon(drawing.fresh)
    drawing.fresh = nothing()
  }

  // Goes from the last point to this one in even steps, on a curve through the middles.
  function go(x, y, pressure) {
    const d = drawing
    const mid = [(d.x + x) / 2, (d.y + y) / 2]
    const far = Math.hypot(mid[0] - d.mx, mid[1] - d.my)
    if (far > 0.5) d.way = Math.atan2(mid[1] - d.my, mid[0] - d.mx)
    const step = Math.max(0.7, KINDS[kind].size * KINDS[kind].step)
    for (let at = d.left; at < far; at += step) {
      const t = at / far, u = 1 - t
      stamp(u * u * d.mx + 2 * u * t * d.x + t * t * mid[0], u * u * d.my + 2 * u * t * d.y + t * t * mid[1], d.p + (pressure - d.p) * t)
      d.left = at + step
    }
    d.left = Math.max(0, d.left - far)
    Object.assign(d, { x, y, p: pressure, mx: mid[0], my: mid[1] })
  }

  // A finger has no pressure. How fast it goes stands for it: slow is thick, fast is thin, and
  // a line begins thin.
  function pressure(event) {
    if (event.pointerType === "pen" && event.pressure > 0) return event.pressure
    if (KINDS[kind].direct) return 0.55
    const d = drawing, here = [event.clientX, event.clientY, event.timeStamp]
    if (!d) return 0.3
    const far = Math.hypot(here[0] - d.was[0], here[1] - d.was[1]), time = here[2] - d.was[2]
    if (far < 1 || time <= 0) return d.p
    d.was = here
    // The same for many small events and for few large ones.
    return d.p + (0.85 - 0.5 * Math.min(1, far / time / 2) - d.p) * Math.min(1, far / 40)
  }

  function point(event) {
    const room = desk.getBoundingClientRect()
    return under(event.clientX - room.left, event.clientY - room.top)
  }

  // A stroke that began before the tool was known: its points are kept, and drawn when it is.
  let choosing = () => null, early = null
  function begin_when_ready(event) {
    const answer = choosing()
    if (!answer) return begin(event)
    const mine = early = { id: event.pointerId, points: [event], ended: false }
    answer.finally(() => {
      if (early !== mine) return
      early = null
      if (!ready) return
      begin(event)
      if (!drawing) return
      trace(mine.points.slice(1))
      if (mine.ended) end()
    })
  }

  function begin(event) {
    const l = held_layer()
    if (!l.on) return say({ trouble: `${l.name} is hidden. Show it, or choose another one.` })
    const [x, y] = point(event), p = pressure(event)
    if (KINDS[kind].direct) {
      clear(before)
      before.getContext("2d").drawImage(l.pad, 0, 0)
    }
    drawing = { id: event.pointerId, x, y, p, mx: x, my: y, left: 0, box: nothing(), fresh: nothing(), fill: color, was: [event.clientX, event.clientY, event.timeStamp], end: [x, y], from_x: event.clientX, from_y: event.clientY }
    if (KINDS[kind].grain) drawing.fill = grain()
    if (kind === "Own") {
      drawing.way = 0
      drawing.prints = prints_of(own, KINDS.Own.size, color)
      drawing.paper = paper_of(own, before.getContext("2d"))
    }
    // A tip that turns with the line waits until the line has a way.
    if (kind !== "Own" || !own.follow) stamp(x, y, p)
    show_fresh()
  }

  // --- steps back ---

  // Pieces stay on the graphics card: to fetch them from there stops everything for a moment.
  function part(c, [x, y, w, h]) {
    const piece = new OffscreenCanvas(w, h)
    piece.getContext("2d").drawImage(c, -x, -y)
    return piece
  }

  // `swap` changes what was with what is, so the same step goes back and forth.
  function step(size, swap, tag) {
    changed = true
    future = []
    clearTimeout(idle)
    idle = setTimeout(rest_a_while, 15000)
    // A slider that is pulled is one step, and not fifty.
    if (tag && past.at(-1)?.tag === tag) return
    past.push({ size, swap, tag })
    let sum = 0
    const first = past.findLastIndex((s, i) => (sum += s.size) > 15e7 || past.length - i > 200)
    past = past.slice(first + 1)
  }

  function go_back(from, to) {
    if (drawing || !from.length) return
    const s = from.pop()
    s.swap()
    to.push(s)
    changed = true
    said()
  }

  // Another list of layers, and the one that is then in the hand.
  function arrange(list, id, tag) {
    let other = [layers, at]
    const gone = layers.filter(l => !list.some(n => n.pad === l.pad)).length
    ;[layers, at] = [list, id]
    step(gone * WIDTH * HEIGHT * 4, () => {
      [other, [layers, at]] = [[layers, at], other]
      show_soon(all())
    }, tag)
    show_soon(all())
    said()
  }

  function change({ do: what, ...more }) {
    if (!ready || drawing) return
    const i = layers.findIndex(l => l.id === at), l = layers[i], full = layers.length >= most()
    const put_in = (at, count, ...new_) => layers.toSpliced(at, count, ...new_)
    if ((what === "add" || what === "copy") && full) return say({ trouble: `A sheet of ${WIDTH} × ${HEIGHT} has room for ${most()} layers on this phone.` })
    if (what === "pick") {
      at = more.id
      said()
    } else if (what === "set") {
      const id = more.id ?? at
      delete more.id
      arrange(layers.map(l => l.id === id ? { ...l, ...more } : l), at, "strength" in more ? "strength " + id : undefined)
    } else if (what === "add") {
      const new_ = fresh(`Layer ${1 + Math.max(0, ...layers.map(l => Number(l.name.match(/^Layer (\d+)$/)?.[1] ?? 0)))}`)
      arrange(put_in(i + 1, 0, new_), new_.id)
    } else if (what === "copy") {
      const new_ = fresh(l.name + " copy", { ...l, name: l.name + " copy", id: ++last_id, pad: part(l.pad, all()), seen: { now: 0 } })
      arrange(put_in(i + 1, 0, new_), new_.id)
    } else if (what === "remove" && layers.length > 1) {
      arrange(put_in(i, 1), layers[i === 0 ? 1 : i - 1].id)
    } else if (what === "up" && i + 1 < layers.length) {
      arrange(put_in(i, 2, layers[i + 1], l), at)
    } else if (what === "down" && i > 0) {
      arrange(put_in(i - 1, 2, l, layers[i - 1]), at)
    } else if (what === "merge" && i > 0) {
      const low = layers[i - 1]
      if (!l.on || !low.on) return say({ trouble: "Show both layers first." })
      const pad = canvas(), pen = pad.getContext("2d")
      pen.globalAlpha = low.strength / 100
      pen.drawImage(low.pad, 0, 0)
      const from = l.clip ? mixed(l, all(), false, low) : l.pad
      pen.globalAlpha = l.strength / 100
      pen.globalCompositeOperation = l.blend
      pen.drawImage(from, 0, 0)
      arrange(put_in(i - 1, 2, { ...low, pad, strength: 100, seen: { now: low.seen.now + 1 } }), low.id)
    }
  }

  function end() {
    const d = drawing
    if (!d) return
    // The curve ends in the middle before the last point; this goes the rest of the way.
    go(...d.end, d.p)
    go(...d.end, d.p)
    if (kind === "Own" && !d.printed) stamp(...d.end, d.p)
    const r = whole(d.box)
    if (r[2] > 0 && r[3] > 0) {
      const l = held_layer()
      let other = part(KINDS[kind].direct ? before : l.pad, r)
      if (!KINDS[kind].direct) {
        put(l.pad.getContext("2d"), r, l)
        stroke.getContext("2d").clearRect(...r)
      }
      step(r[2] * r[3] * 4, () => {
        const now = part(l.pad, r), pen = l.pad.getContext("2d")
        pen.globalAlpha = 1
        pen.globalCompositeOperation = "source-over"
        pen.clearRect(...r)
        pen.drawImage(other, r[0], r[1])
        other = now
        l.seen.now++
        show_soon(d.box)
      })
      l.seen.now++
    }
    drawing = null
    if (next_pen) take(next_pen)
    show_soon(d.box)
    said()
  }

  // A second finger came: it was no stroke.
  function forget() {
    clearTimeout(hold_still)
    early = null
    if (!drawing) return
    const { box } = drawing, r = whole(box)
    drawing = null
    if (KINDS[kind].direct) {
      const pen = held_layer().pad.getContext("2d")
      pen.globalCompositeOperation = "source-over"
      pen.globalAlpha = 1
      pen.clearRect(...r)
      copy(pen, before, r)
    } else stroke.getContext("2d").clearRect(...r)
    if (next_pen) take(next_pen)
    show_soon(box)
  }

  // --- fingers ---

  function gesture() {
    const [a, b] = [...fingers.values()], home = desk.getBoundingClientRect()
    return { x: (a[0] + b[0]) / 2 - home.left, y: (a[1] + b[1]) / 2 - home.top, far: Math.max(20, Math.hypot(a[0] - b[0], a[1] - b[1])), way: Math.atan2(b[1] - a[1], b[0] - a[0]) }
  }

  // The color of the sheet under a finger: once after a press on the dropper, or while a finger
  // is held still. It is copied first, because reading from a canvas of the card makes it slow.
  const drop = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true })
  let dropping = false, hold_still = 0
  function pick_color(event) {
    const [x, y] = point(event)
    if (x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT) return
    drop.drawImage(sheet, Math.floor(x), Math.floor(y), 1, 1, 0, 0, 1, 1)
    say({ color: "#" + [...drop.getImageData(0, 0, 1, 1).data.slice(0, 3)].map(v => v.toString(16).padStart(2, "0")).join("") })
  }
  let held = null
  // Two fingers that only tap take a step back, three go forward again.
  let taps = null

  desk.onpointerdown = event => {
    if (!ready) return
    desk.setPointerCapture(event.pointerId)
    if (event.pointerType === "pen") pen_seen = true
    if (event.pointerType === "touch") {
      fingers.set(event.pointerId, [event.clientX, event.clientY])
      if (fingers.size > 1) taps = { many: fingers.size, until: taps?.until ?? event.timeStamp + 300, from: new Map(fingers) }
      if (fingers.size === 2) {
        forget()
        const now = gesture()
        held = { ...now, view: { ...view }, on: under(now.x, now.y) }
      }
      // Who has a pen draws with it, and a hand on the screen does nothing.
      if (fingers.size > 1 || pen_seen) return
    }
    if (drawing) return
    if (dropping) {
      dropping = false
      return pick_color(event)
    }
    begin_when_ready(event)
    if (event.pointerType === "touch") hold_still = setTimeout(() => {
      forget()
      pick_color(event)
    }, 550)
  }
  desk.onpointermove = event => {
    if (fingers.has(event.pointerId)) fingers.set(event.pointerId, [event.clientX, event.clientY])
    const from = taps?.from.get(event.pointerId)
    if (from && Math.hypot(event.clientX - from[0], event.clientY - from[1]) > 12) taps.until = 0
    if (held && fingers.size === 2) {
      const now = gesture(), quarter = Math.PI / 2
      view.s = Math.min(8, Math.max(0.05, held.view.s * now.far / held.far))
      const r = held.view.r + now.way - held.way, near = Math.round(r / quarter) * quarter
      // Nearly upright is upright.
      view.r = Math.abs(r - near) < 0.08 ? near : r
      hold(held.on, now.x, now.y)
      return
    }
    if (early?.id === event.pointerId) {
      if (Math.hypot(event.clientX - early.points[0].clientX, event.clientY - early.points[0].clientY) > 8) clearTimeout(hold_still)
      return early.points.push(...event.getCoalescedEvents?.() ?? [event])
    }
    if (!drawing || drawing.id !== event.pointerId) return
    if (Math.hypot(event.clientX - drawing.from_x, event.clientY - drawing.from_y) > 8) clearTimeout(hold_still)
    trace(event.getCoalescedEvents?.() ?? [event])
  }
  function trace(events) {
    // The line hangs on a rope behind the finger, so a hand that shakes does not show.
    const rope = steady * 0.6 / view.s
    for (const e of events) {
      const [x, y] = drawing.end = point(e), far = Math.hypot(x - drawing.x, y - drawing.y)
      if (far > rope) go(x - (x - drawing.x) / far * rope, y - (y - drawing.y) / far * rope, pressure(e))
    }
    show_fresh()
  }
  // Android may take a finger away in the middle, for a call or its own gestures. What was
  // drawn until then stays, and "Undo" takes it back.
  desk.onpointerup = desk.onpointercancel = event => {
    fingers.delete(event.pointerId)
    clearTimeout(hold_still)
    if (fingers.size < 2) held = null
    if (fingers.size === 0 && taps) {
      if (event.type === "pointerup" && event.timeStamp < taps.until) taps.many === 2 ? undo() : redo()
      taps = null
    }
    if (early?.id === event.pointerId) early.ended = true
    if (drawing?.id === event.pointerId) end()
  }

  // What the program shows of it.
  const said = () => say({
    undo: past.length > 0, redo: future.length > 0, at, most: most(), sheet: [WIDTH, HEIGHT],
    layers: layers.map(({ pad, seen, ...l }) => ({ ...l, small: `layer ${l.id} ${seen.now}` })),
  })
  const undo = () => go_back(past, future), redo = () => go_back(future, past)

  // --- begin and end ---

  // The picture, and a file with all layers.
  async function as_files(type, quality) {
    show()
    const list = []
    for (const { pad, seen, id, ...l } of layers) list.push({ ...l, chosen: id === at, png: await encode(await createImageBitmap(pad), "image/png") })
    return encode(await createImageBitmap(sheet), type, quality, list)
  }

  // What is not finished is there again the next time. Each draft has a name of its own, so
  // that no older picture of it is shown, and the old one stays until the new one is whole.
  let keeping = Promise.resolve(null)
  const keep_draft = () => keeping = keeping.catch(() => null).then(async () => {
    if (!changed || !opened) return null
    changed = false
    try {
      const name = `draft-${Date.now()}`, [picture, whole] = await as_files("image/png")
      await kravo.save(name + ".ora", whole)
      await kravo.save(name + ".png", picture)
      return name + ".png"
    } catch (error) {
      changed = true
      throw error
    }
  })
  async function keep_now() {
    const draft = await keep_draft()
    if (draft) say({ draft })
  }
  const keep_quietly = () => keep_now().catch(error => say({ trouble: error.message }))
  document.addEventListener("visibilitychange", () => { if (document.hidden && ready) keep_quietly() })

  // And when the hand rests for a while, in case the phone goes off.
  let idle = 0
  function rest_a_while() {
    if (!ready || document.hidden) return
    if (drawing || fingers.size) idle = setTimeout(rest_a_while, 15000)
    else keep_quietly()
  }

  function size([wide, high]) {
    WIDTH = sheet.width = wide
    HEIGHT = sheet.height = high
    stroke = canvas()
    before = canvas()
    mix = canvas()
    shown.fillStyle = PAPER
    shown.fillRect(0, 0, WIDTH, HEIGHT)
    if (room) fit()
  }

  // The layers of a drawing that was kept as "NAME.ora"; older ones are only a picture.
  async function load(name) {
    const answer = await fetch("/saved/" + name.replace(/\.\w+$/, ".ora"))
    if (answer.ok) return ora.read(await answer.blob())
    const picture = await fetch("/saved/" + name)
    if (!picture.ok) throw new Error("The drawing is not there any more.")
    const image = await createImageBitmap(await picture.blob())
    return { wide: image.width, high: image.height, layers: [{ name: "Layer 1", image, x: 0, y: 0 }] }
  }

  // `from` is a drawing to go on with, `sheet` the size of a new one. `rest`: when the page
  // stands still. Until then only the empty sheet is there, so that nothing heavy falls into
  // the movement.
  async function open({ from, sheet }, rest) {
    clearTimeout(idle)
    size(sheet)
    layers = [fresh("Layer 1")]
    at = layers[0].id
    past = []
    future = []
    changed = false
    opened = true
    ready = false
    drawing = null
    const mine = layers
    await rest
    if (layers !== mine) return
    if (from) {
      try {
        const found = await load(from)
        if (layers !== mine) return
        size([found.wide, found.high])
        layers = found.layers.map(({ image, x, y, chosen, ...l }) => {
          const new_ = fresh(l.name, l)
          new_.pad.getContext("2d").drawImage(image, x, y)
          image.close()
          if (chosen) at = new_.id
          return new_
        })
        if (!held_layer()) at = layers.at(-1).id
      } catch (error) {
        // Its files stay. Nothing is drawn now, or a new draft would take their place.
        if (layers !== mine) return
        close()
        say({ closed: true })
        return say({ trouble: "This drawing cannot be opened: " + error.message })
      }
    }
    // A canvas gets its memory when it is first used. Now, and not under the first stroke.
    for (const c of [stroke, before, mix, layers[0].pad]) shown.drawImage(c, 0, 0)
    show()
    ready = true
    said()
  }

  // Which pen is in the hand.
  let next_pen = null
  function take(pen) {
    // A stroke ends with the tool that it began with.
    if (drawing) {
      next_pen = pen
      return
    }
    next_pen = null;
    ({ kind, color, steady } = pen)
    if (pen.own) {
      kind = "Own"
      KINDS.Own.step = pen.own.step
      const same = own && own.tip === pen.own.tip && own.grain === pen.own.grain
      own = { ...pen.own, mask: same ? own.mask : null, paper: same ? own.paper : null }
      const mine = own
      if (!same) with_pictures(own).then(b => { if (own.tip === mine.tip && own.grain === mine.grain) own = { ...own, mask: b.mask, paper: b.paper } }).catch(error => say({ trouble: error.message }))
    }
    KINDS[kind].size = pen.size
    KINDS[kind].strength = pen.strength
  }

  function close() {
    next_pen = early = null
    opened = ready = false
    drawing = null
    clearTimeout(idle)
    layers = stroke = before = mix = null
    past = []
    future = []
  }

  return {
    desk, open, change, undo, redo, listen: f => { say = f },
    place: box => {
      const same = room && box.every((v, i) => v === room[i])
      room = box
      if (!same || !view) fit()
    },
    fit, mirror, preview, take, wait_for: f => { choosing = f },
    dropper: () => { dropping = true },
    // A small picture of a layer, for the list of them.
    small: src => {
      // "brush NUMBERS": how it paints, in the colors that stand before its numbers.
      if (src.startsWith("brush ")) {
        const [, color, ground, numbers] = src.match(/^brush (\S+) (\S+) (.*)$/s)
        return preview(JSON.parse(numbers), 256, 72, color, ground).then(c => c.transferToImageBitmap())
      }
      const l = src.startsWith("layer ") && layers?.find(l => src.startsWith(`layer ${l.id} `))
      if (!l) return null
      const s = 96 / Math.max(WIDTH, HEIGHT), c = new OffscreenCanvas(Math.ceil(WIDTH * s), Math.ceil(HEIGHT * s)), pen = c.getContext("2d")
      pen.fillStyle = PAPER
      pen.fillRect(0, 0, c.width, c.height)
      pen.imageSmoothingQuality = "high"
      pen.drawImage(l.pad, 0, 0, c.width, c.height)
      return c.transferToImageBitmap()
    },
    stop: async () => {
      const draft = await keep_draft()
      close()
      return draft
    },
    keep: async () => {
      const files = await as_files("image/jpeg", 0.92)
      close()
      return files
    },
  }
})()
