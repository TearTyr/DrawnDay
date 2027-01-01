// The sheet of the studio: two layers, five tools, pressure, two fingers to move and zoom.
// What stands around it, and which pen is taken, is decided by the program (screens.kv).
"use strict"

const studio = (() => {
  const WIDTH = 1500, HEIGHT = 2000, PAPER = "#fffdf8"
  const KINDS = {
    Pencil: { size: 12, strength: 70, step: 0.2, soft: false, grain: true, thin: 0.5 },
    Pen: { size: 14, strength: 100, step: 0.1, soft: false, grain: false, thin: 0.25 },
    Marker: { size: 45, strength: 45, step: 0.1, soft: false, grain: false, thin: 1, under: true },
    Brush: { size: 60, strength: 60, step: 0.12, soft: true, grain: false, thin: 0.35 },
    Eraser: { size: 50, strength: 100, step: 0.1, soft: false, grain: false, thin: 0.6 },
  }
  let layers, stroke, before, view, kind = "Pen", color = "#2b2622", layer = 1, changed, opened = false, ready = false, room = null, say = () => {}
  let drawing = null, pen_seen = false
  const fingers = new Map()
  let past = [], future = []

  const canvas = () => new OffscreenCanvas(WIDTH, HEIGHT)
  const clear = c => c.getContext("2d").clearRect(0, 0, WIDTH, HEIGHT)
  const desk = document.createElement("div"), sheet = document.createElement("canvas")
  desk.append(sheet)
  Object.assign(desk.style, { position: "absolute", inset: 0, touchAction: "none" })
  Object.assign(sheet.style, { position: "absolute", left: 0, top: 0, transformOrigin: "0 0", background: PAPER })
  sheet.width = WIDTH
  sheet.height = HEIGHT
  const shown = sheet.getContext("2d")

  // --- what is seen ---

  // A box is [left, top, right, bottom]. Only what changed is drawn again: a whole sheet for
  // each small move is too much for a weak phone.
  const ALL = [0, 0, WIDTH, HEIGHT], nothing = () => [WIDTH, HEIGHT, 0, 0]
  const with_ = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]
  // On whole points and on the sheet: [x, y, width, height].
  function whole(b) {
    const x = Math.max(0, Math.floor(b[0])), y = Math.max(0, Math.floor(b[1]))
    return [x, y, Math.min(WIDTH, Math.ceil(b[2])) - x, Math.min(HEIGHT, Math.ceil(b[3])) - y]
  }
  const copy = (pen, from, r) => { if (r[2] > 0 && r[3] > 0) pen.drawImage(from, ...r, ...r) }

  let stale = nothing()
  function show(box = ALL) {
    const r = whole(box)
    shown.globalAlpha = 1
    shown.globalCompositeOperation = "source-over"
    shown.fillStyle = PAPER
    shown.fillRect(...r)
    layers.forEach((l, i) => {
      copy(shown, l, r)
      if (drawing && i === layer && kind !== "Eraser") put(shown, r)
    })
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

  function put(pen, r) {
    pen.save()
    pen.globalAlpha = KINDS[kind].strength / 100
    if (KINDS[kind].under) pen.globalCompositeOperation = "multiply"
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
    const pen = (rubber ? layers[layer] : stroke).getContext("2d")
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

  function pressure(event) {
    if (event.pointerType === "pen" && event.pressure > 0) return event.pressure
    return 0.55
  }

  function point(event) {
    const room = desk.getBoundingClientRect()
    return [(event.clientX - room.left - view.x) / view.s, (event.clientY - room.top - view.y) / view.s]
  }

  function begin(event) {
    const [x, y] = point(event), p = pressure(event)
    // Only the eraser changes the layer while it goes; the others lie over it until the end.
    if (kind === "Eraser") {
      clear(before)
      before.getContext("2d").drawImage(layers[layer], 0, 0)
    }
    drawing = { id: event.pointerId, x, y, p, mx: x, my: y, left: 0, box: nothing(), fresh: nothing(), fill: color }
    if (KINDS[kind].grain) drawing.fill = grain()
    stamp(x, y, p)
    show_fresh()
  }

  function end() {
    const d = drawing
    if (!d) return
    // The curve ends in the middle before the last point; this goes the rest of the way.
    go(d.x, d.y, d.p)
    const r = whole(d.box), [x, y, w, h] = r
    if (w > 0 && h > 0) {
      // Pieces stay on the graphics card: to fetch them from there stops everything for a moment.
      const part = c => {
        const piece = new OffscreenCanvas(w, h)
        piece.getContext("2d").drawImage(c, -x, -y)
        return piece
      }
      const old = part(kind === "Eraser" ? before : layers[layer])
      if (kind !== "Eraser") {
        put(layers[layer].getContext("2d"), r)
        stroke.getContext("2d").clearRect(...r)
      }
      past.push({ layer, x, y, old, now: part(layers[layer]) })
      future = []
      // About 200 MB at most.
      let size = 0
      for (let i = past.length - 1; i >= 0; i--) {
        size += past[i].old.width * past[i].old.height * 8
        if (size > 2e8) past = past.slice(i + 1)
        if (size > 2e8) break
      }
      changed = true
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
      layers[layer].getContext("2d").clearRect(...r)
      copy(layers[layer].getContext("2d"), before, r)
    } else stroke.getContext("2d").clearRect(...r)
    show_soon(box)
  }

  function step_back(from, to, which) {
    const s = from.pop()
    if (!s) return
    to.push(s)
    const pen = layers[s.layer].getContext("2d"), { width, height } = s[which]
    pen.globalAlpha = 1
    pen.globalCompositeOperation = "source-over"
    pen.clearRect(s.x, s.y, width, height)
    pen.drawImage(s[which], s.x, s.y)
    changed = true
    show_soon([s.x, s.y, s.x + width, s.y + height])
    said()
  }

  // --- fingers ---

  function gesture() {
    const [a, b] = [...fingers.values()]
    return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, far: Math.max(20, Math.hypot(a[0] - b[0], a[1] - b[1])) }
  }
  let held = null

  desk.onpointerdown = event => {
    if (!ready) return
    desk.setPointerCapture(event.pointerId)
    if (event.pointerType === "pen") pen_seen = true
    if (event.pointerType === "touch") {
      fingers.set(event.pointerId, [event.clientX, event.clientY])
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
    if (drawing?.id === event.pointerId) end()
  }

  // What can be undone, for the buttons.
  const said = () => say({ undo: past.length > 0, redo: future.length > 0 })

  // --- begin and end ---

  async function as_blob(type, quality) {
    show()
    return encode(await createImageBitmap(sheet), type, quality)
  }

  // What is not finished is there again the next time. Each draft has a name of its own, so
  // that no older picture of it is shown.
  async function keep_draft() {
    if (!changed || !opened) return null
    changed = false
    const name = `draft-${Date.now()}.png`
    await kravo.save(name, await as_blob("image/png"))
    return name
  }
  document.addEventListener("visibilitychange", async () => {
    if (document.hidden && opened) {
      const draft = await keep_draft()
      if (draft) say({ draft })
    }
  })

  // `rest`: when the page stands still. Until then only the empty sheet is there, so that
  // nothing heavy falls into the movement.
  async function open(draft, rest) {
    layers = [canvas(), canvas()]
    stroke = canvas()
    before = canvas()
    past = []
    future = []
    changed = false
    opened = true
    ready = false
    drawing = null
    shown.globalAlpha = 1
    shown.globalCompositeOperation = "source-over"
    shown.fillStyle = PAPER
    shown.fillRect(0, 0, WIDTH, HEIGHT)
    if (room) fit()
    const mine = layers
    await rest
    if (layers !== mine) return
    if (draft) {
      const image = new Image()
      image.src = "/saved/" + draft
      try {
        await image.decode()
        if (layers !== mine) return
        layers[0].getContext("2d").drawImage(image, 0, 0)
      } catch {
        say({ draft: "" })
      }
    }
    // A canvas gets its memory when it is first used. Now, and not under the first stroke.
    shown.drawImage(stroke, 0, 0)
    shown.drawImage(before, 0, 0)
    show()
    ready = true
    said()
  }

  function close() {
    opened = ready = false
    drawing = null
    layers = stroke = before = null
    past = []
    future = []
  }

  return {
    desk, open, listen: f => { say = f },
    place: box => {
      const same = room && box.every((v, i) => v === room[i])
      room = box
      if (!same || !view) fit()
    },
    fit,
    // Which pen is in the hand.
    take: pen => {
      ({ kind, color, layer } = pen)
      KINDS[kind].size = pen.size
      KINDS[kind].strength = pen.strength
    },
    undo: () => step_back(past, future, "old"),
    redo: () => step_back(future, past, "now"),
    stop: async () => {
      const draft = await keep_draft()
      close()
      return draft
    },
    keep: async () => {
      const blob = await as_blob("image/jpeg", 0.92)
      close()
      return blob
    },
  }
})()
