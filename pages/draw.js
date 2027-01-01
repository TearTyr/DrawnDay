// The drawing tool: two layers, five tools, pressure, two fingers to move and zoom.
"use strict"

const studio = (() => {
  const $ = id => document.getElementById(id)
  const WIDTH = 1500, HEIGHT = 2000, PAPER = "#fffdf8", DRAFT = "draft.png"
  const KINDS = {
    Pencil: { size: 12, strength: 70, step: 0.2, soft: false, grain: true, thin: 0.5 },
    Pen: { size: 14, strength: 100, step: 0.1, soft: false, grain: false, thin: 0.25 },
    Marker: { size: 45, strength: 45, step: 0.1, soft: false, grain: false, thin: 1, under: true },
    Brush: { size: 60, strength: 60, step: 0.12, soft: true, grain: false, thin: 0.35 },
    Eraser: { size: 50, strength: 100, step: 0.1, soft: false, grain: false, thin: 0.6 },
  }
  const COLORS = ["#2b2622", "#7a7168", "#ffffff", "#b8391f", "#e8833a", "#f0c23c", "#6c8f3c", "#2f7d6d", "#3b78b5", "#3a3f86", "#8a4b8f", "#d98aa0", "#7c4a2b", "#e9c9a5"]

  let layers, stroke, before, view, kind = "Pen", color = COLORS[0], layer = 1, finish, changed
  let drawing = null, pen_seen = false
  const fingers = new Map()
  let past = [], future = []

  const canvas = () => new OffscreenCanvas(WIDTH, HEIGHT)
  const clear = c => c.getContext("2d").clearRect(0, 0, WIDTH, HEIGHT)
  const sheet = $("sheet")
  sheet.width = WIDTH
  sheet.height = HEIGHT
  const shown = sheet.getContext("2d")

  // --- what is seen ---

  function show() {
    shown.globalAlpha = 1
    shown.globalCompositeOperation = "source-over"
    shown.fillStyle = PAPER
    shown.fillRect(0, 0, WIDTH, HEIGHT)
    layers.forEach((l, i) => {
      shown.drawImage(l, 0, 0)
      if (drawing && i === layer && kind !== "Eraser") put(shown)
    })
  }

  let asked = false
  function show_soon() {
    if (asked) return
    asked = true
    requestAnimationFrame(() => {
      asked = false
      show()
    })
  }

  function put(pen) {
    pen.save()
    pen.globalAlpha = KINDS[kind].strength / 100
    if (KINDS[kind].under) pen.globalCompositeOperation = "multiply"
    pen.drawImage(stroke, 0, 0)
    pen.restore()
  }

  function fit() {
    const room = $("desk").getBoundingClientRect()
    const s = Math.min((room.width - 16) / WIDTH, (room.height - 16) / HEIGHT)
    view = { s, x: (room.width - WIDTH * s) / 2, y: (room.height - HEIGHT * s) / 2 }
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
    const box = drawing.box
    box[0] = Math.min(box[0], x - r - 2)
    box[1] = Math.min(box[1], y - r - 2)
    box[2] = Math.max(box[2], x + r + 2)
    box[3] = Math.max(box[3], y + r + 2)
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
    const room = $("desk").getBoundingClientRect()
    return [(event.clientX - room.left - view.x) / view.s, (event.clientY - room.top - view.y) / view.s]
  }

  function begin(event) {
    const [x, y] = point(event), p = pressure(event)
    clear(stroke)
    clear(before)
    before.getContext("2d").drawImage(layers[layer], 0, 0)
    drawing = { id: event.pointerId, x, y, p, mx: x, my: y, left: 0, box: [WIDTH, HEIGHT, 0, 0], fill: color }
    if (KINDS[kind].grain) drawing.fill = grain()
    stamp(x, y, p)
    show_soon()
  }

  function end() {
    const d = drawing
    if (!d) return
    // The curve ends in the middle before the last point; this goes the rest of the way.
    go(d.x, d.y, d.p)
    if (kind !== "Eraser") put(layers[layer].getContext("2d"))
    drawing = null
    const x = Math.max(0, Math.floor(d.box[0])), y = Math.max(0, Math.floor(d.box[1]))
    const w = Math.min(WIDTH, Math.ceil(d.box[2])) - x, h = Math.min(HEIGHT, Math.ceil(d.box[3])) - y
    if (w > 0 && h > 0) {
      const part = c => c.getContext("2d").getImageData(x, y, w, h)
      past.push({ layer, x, y, old: part(before), now: part(layers[layer]) })
      future = []
      // About 200 MB at most.
      let size = 0
      for (let i = past.length - 1; i >= 0; i--) {
        size += past[i].old.data.length * 2
        if (size > 2e8) past = past.slice(i + 1)
        if (size > 2e8) break
      }
      changed = true
    }
    show_soon()
    buttons()
  }

  // A second finger came: it was no stroke.
  function forget() {
    if (!drawing) return
    drawing = null
    clear(layers[layer])
    layers[layer].getContext("2d").drawImage(before, 0, 0)
    show_soon()
  }

  function step_back(from, to, which) {
    const s = from.pop()
    if (!s) return
    to.push(s)
    layers[s.layer].getContext("2d").putImageData(s[which], s.x, s.y)
    changed = true
    show_soon()
    buttons()
  }

  // --- fingers ---

  function gesture() {
    const [a, b] = [...fingers.values()]
    return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, far: Math.max(20, Math.hypot(a[0] - b[0], a[1] - b[1])) }
  }
  let held = null

  const desk = $("desk")
  desk.onpointerdown = event => {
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
    show_soon()
  }
  // Android may take a finger away in the middle, for a call or its own gestures. What was
  // drawn until then stays, and "Undo" takes it back.
  desk.onpointerup = desk.onpointercancel = event => {
    fingers.delete(event.pointerId)
    if (fingers.size < 2) held = null
    if (drawing?.id === event.pointerId) end()
  }

  // --- the buttons ---

  function buttons() {
    for (const b of $("kinds").children) b.ariaPressed = b.textContent === kind
    for (const b of $("colors").children) b.ariaPressed = b.dataset.color === color
    $("size").value = KINDS[kind].size ** 0.5 * 7
    $("strength").value = KINDS[kind].strength
    $("undo").disabled = !past.length
    $("redo").disabled = !future.length
    $("layer").textContent = layer ? "On top" : "Under it"
  }

  function mixed() {
    const [h, s, l] = [$("hue").value, 100 - $("gray").value, $("light").value]
    const a = s / 100 * Math.min(l, 100 - l) / 100
    const part = n => {
      const k = (n + h / 30) % 12
      return Math.round(255 * (l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, "0")
    }
    color = "#" + part(0) + part(8) + part(4)
    $("colors").lastChild.style.borderColor = color
    buttons()
  }

  for (const name in KINDS) {
    const b = document.createElement("button")
    b.textContent = name
    b.onclick = () => {
      kind = name
      buttons()
    }
    $("kinds").append(b)
  }
  for (const c of COLORS) {
    const b = document.createElement("button")
    b.dataset.color = c
    b.style.background = c
    b.ariaLabel = "Color " + c
    b.onclick = () => {
      color = c
      buttons()
    }
    $("colors").append(b)
  }
  const mix = document.createElement("button")
  mix.className = "mix"
  mix.ariaLabel = "Mix a color"
  mix.onclick = () => {
    $("own").hidden = !$("own").hidden
    if (!$("own").hidden) mixed()
    fit()
  }
  $("colors").append(mix)
  for (const id of ["hue", "gray", "light"]) $(id).oninput = mixed
  $("size").oninput = () => { KINDS[kind].size = ($("size").value / 7) ** 2 + 1 }
  $("strength").oninput = () => { KINDS[kind].strength = Number($("strength").value) }
  $("undo").onclick = () => step_back(past, future, "old")
  $("redo").onclick = () => step_back(future, past, "now")
  $("layer").onclick = () => {
    layer = 1 - layer
    buttons()
  }
  $("fit").onclick = fit
  addEventListener("resize", () => { if (!$("studio").hidden) fit() })

  // --- begin and end ---

  async function as_blob(type, quality) {
    show()
    return encode(await createImageBitmap(sheet), type, quality)
  }

  // What is not finished is there again the next time.
  async function keep_draft() {
    if (!changed || $("studio").hidden) return
    changed = false
    await kravo.save(DRAFT, await as_blob("image/png"))
    localStorage.draft = "yes"
  }
  document.addEventListener("visibilitychange", () => { if (document.hidden) keep_draft() })

  async function open() {
    layers = [canvas(), canvas()]
    stroke = canvas()
    before = canvas()
    past = []
    future = []
    layer = 1
    changed = false
    $("studio").hidden = false
    if (localStorage.draft) {
      const image = new Image()
      image.src = "/saved/" + DRAFT + "?" + Date.now()
      try {
        await image.decode()
        layers[0].getContext("2d").drawImage(image, 0, 0)
      } catch {
        delete localStorage.draft
      }
    }
    fit()
    show()
    buttons()
    const answer = await new Promise(done => { finish = done })
    $("studio").hidden = true
    layers = stroke = before = null
    past = []
    future = []
    return answer
  }

  $("stop").onclick = async () => {
    await keep_draft()
    finish(null)
  }
  $("done").onclick = async () => finish(await as_blob("image/jpeg", 0.92))

  return { open, clear_draft: () => { delete localStorage.draft } }
})()
