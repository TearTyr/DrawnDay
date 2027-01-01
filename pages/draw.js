// The sheet of the studio: its layers, five tools, pressure, two fingers to move and zoom.
// What stands around it, and which pen is taken, is decided by the program (screens.kv).
"use strict"

const studio = (() => {
  const PAPER = "#fffdf8"
  const KINDS = {
    Pencil: { size: 12, strength: 70, step: 0.2, soft: false, grain: true, thin: 0.5 },
    Pen: { size: 14, strength: 100, step: 0.1, soft: false, grain: false, thin: 0.25 },
    Marker: { size: 45, strength: 45, step: 0.1, soft: false, grain: false, thin: 1, under: true },
    Brush: { size: 60, strength: 60, step: 0.12, soft: true, grain: false, thin: 0.35 },
    Eraser: { size: 50, strength: 100, step: 0.1, soft: false, grain: false, thin: 0.6 },
  }
  let WIDTH = 1500, HEIGHT = 2000
  // From below to above: {id, name, pad, on, strength, blend, clip, lock}. A list and its
  // layers are never changed, only replaced, so that a step back can keep the old list. Only
  // the dots on a `pad` change. `at` is the layer in the hand.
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
  const fresh = (name, more = {}) => ({ id: ++last_id, name, on: true, strength: 100, blend: "source-over", clip: false, lock: false, pad: canvas(), ...more })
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
      const live = drawing && l.id === at && kind !== "Eraser"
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
    copy(pen, stroke, r)
    pen.restore()
  }

  function fit() {
    const s = Math.min((room[2] - 16) / WIDTH, (room[3] - 16) / HEIGHT)
    view = { s, x: (room[2] - WIDTH * s) / 2, y: (room[3] - HEIGHT * s) / 2 }
    move()
  }

  const move = () => { sheet.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.s})` }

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

  function stamp(x, y, pressure) {
    const k = KINDS[kind], rubber = kind === "Eraser"
    const pen = (rubber ? held_layer().pad : stroke).getContext("2d")
    const r = Math.max(0.6, k.size / 2 * (k.thin + (1 - k.thin) * pressure))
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
    const box = [x - r - 2, y - r - 2, x + r + 2, y + r + 2]
    drawing.box = with_(drawing.box, box)
    drawing.fresh = with_(drawing.fresh, box)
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
    if (kind === "Eraser") return 0.55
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
    return [(event.clientX - room.left - view.x) / view.s, (event.clientY - room.top - view.y) / view.s]
  }

  function begin(event) {
    const l = held_layer()
    if (!l.on) return say({ trouble: `${l.name} is hidden. Show it, or choose another one.` })
    const [x, y] = point(event), p = pressure(event)
    // Only the eraser changes the layer while it goes; the others lie over it until the end.
    if (kind === "Eraser") {
      clear(before)
      before.getContext("2d").drawImage(l.pad, 0, 0)
    }
    drawing = { id: event.pointerId, x, y, p, mx: x, my: y, left: 0, box: nothing(), fresh: nothing(), fill: color, was: [event.clientX, event.clientY, event.timeStamp] }
    if (KINDS[kind].grain) drawing.fill = grain()
    stamp(x, y, p)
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
    const s = from.pop()
    if (!s || drawing) return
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
      const new_ = fresh(l.name + " copy", { ...l, name: l.name + " copy", id: ++last_id, pad: part(l.pad, all()) })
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
      arrange(put_in(i - 1, 2, { ...low, pad, strength: 100 }), low.id)
    }
  }

  function end() {
    const d = drawing
    if (!d) return
    // The curve ends in the middle before the last point; this goes the rest of the way.
    go(d.x, d.y, d.p)
    const r = whole(d.box)
    if (r[2] > 0 && r[3] > 0) {
      const l = held_layer()
      let other = part(kind === "Eraser" ? before : l.pad, r)
      if (kind !== "Eraser") {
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
        show_soon(d.box)
      })
    }
    drawing = null
    show_soon(d.box)
    said()
  }

  // A second finger came: it was no stroke.
  function forget() {
    if (!drawing) return
    const { box } = drawing, r = whole(box)
    drawing = null
    if (kind === "Eraser") {
      const pen = held_layer().pad.getContext("2d")
      pen.globalCompositeOperation = "source-over"
      pen.globalAlpha = 1
      pen.clearRect(...r)
      copy(pen, before, r)
    } else stroke.getContext("2d").clearRect(...r)
    show_soon(box)
  }

  // --- fingers ---

  function gesture() {
    const [a, b] = [...fingers.values()]
    return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, far: Math.max(20, Math.hypot(a[0] - b[0], a[1] - b[1])) }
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
        held = { ...gesture(), view: { ...view } }
      }
      // Who has a pen draws with it, and a hand on the screen does nothing.
      if (fingers.size > 1 || pen_seen) return
    }
    if (!drawing) begin(event)
  }
  desk.onpointermove = event => {
    if (fingers.has(event.pointerId)) fingers.set(event.pointerId, [event.clientX, event.clientY])
    const from = taps?.from.get(event.pointerId)
    if (from && Math.hypot(event.clientX - from[0], event.clientY - from[1]) > 12) taps.until = 0
    if (held && fingers.size === 2) {
      const now = gesture(), room = desk.getBoundingClientRect()
      const s = Math.min(8, Math.max(0.1, held.view.s * now.far / held.far))
      view.x = now.x - room.left - (held.x - room.left - held.view.x) * s / held.view.s
      view.y = now.y - room.top - (held.y - room.top - held.view.y) * s / held.view.s
      view.s = s
      move()
      return
    }
    if (!drawing || drawing.id !== event.pointerId) return
    for (const e of event.getCoalescedEvents?.() ?? [event]) go(...point(e), pressure(e))
    show_fresh()
  }
  // Android may take a finger away in the middle, for a call or its own gestures. What was
  // drawn until then stays, and "Undo" takes it back.
  desk.onpointerup = desk.onpointercancel = event => {
    fingers.delete(event.pointerId)
    if (fingers.size < 2) held = null
    if (fingers.size === 0 && taps) {
      if (event.type === "pointerup" && event.timeStamp < taps.until) taps.many === 2 ? undo() : redo()
      taps = null
    }
    if (drawing?.id === event.pointerId) end()
  }

  // What the program shows of it.
  const said = () => say({
    undo: past.length > 0, redo: future.length > 0, at, most: most(), sheet: [WIDTH, HEIGHT],
    layers: layers.map(({ pad, ...l }) => l),
  })
  const undo = () => go_back(past, future), redo = () => go_back(future, past)

  // --- begin and end ---

  // The picture, and a file with all layers.
  async function as_files(type, quality) {
    show()
    const list = []
    for (const { pad, id, ...l } of layers) list.push({ ...l, chosen: id === at, png: await encode(await createImageBitmap(pad), "image/png") })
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

  function close() {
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
    fit,
    // Which pen is in the hand.
    take: pen => {
      ({ kind, color } = pen)
      KINDS[kind].size = pen.size
      KINDS[kind].strength = pen.strength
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
