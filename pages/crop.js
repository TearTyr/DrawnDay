// A photo of a sheet of paper becomes the sheet. Where it lies is found by the program
// (paper.kv); here the corners can be moved, and the picture is turned flat.
"use strict"

// A picture (ImageBitmap) as a file. See encode.js.
const encode = (() => {
  const worker = new Worker("encode.js"), waiting = new Map()
  let last = 0
  worker.onmessage = ({ data: { id, blob, trouble } }) => {
    const { done, failed } = waiting.get(id)
    waiting.delete(id)
    if (trouble) failed(new Error(trouble))
    else done(blob)
  }
  return (image, type, quality) => new Promise((done, failed) => {
    waiting.set(++last, { done, failed })
    worker.postMessage({ id: last, image, type, quality }, [image])
  })
})()

const crop = (() => {
  const $ = id => document.getElementById(id)
  const MOST = 1800          // points on the longer side of what is kept
  let source, corners, whole, scale, held, finish

  const WHOLE = () => [[0, 0], [1, 0], [1, 1], [0, 1]]

  // A canvas of the picture, as it should be seen.
  async function picture(blob) {
    const image = await createImageBitmap(blob)
    const s = Math.min(1, 2600 / Math.max(image.width, image.height))
    const out = new OffscreenCanvas(Math.max(1, Math.round(image.width * s)), Math.max(1, Math.round(image.height * s)))
    const pen = out.getContext("2d", { willReadFrequently: true })
    pen.fillStyle = "#fff"
    pen.fillRect(0, 0, out.width, out.height)
    pen.drawImage(image, 0, 0, out.width, out.height)
    image.close()
    return out
  }

  async function look() {
    const s = 160 / Math.max(source.width, source.height)
    const width = Math.max(8, Math.round(source.width * s)), height = Math.max(8, Math.round(source.height * s))
    const small = new OffscreenCanvas(width, height)
    const pen = small.getContext("2d", { willReadFrequently: true })
    pen.imageSmoothingQuality = "high"
    pen.drawImage(source, 0, 0, width, height)
    const data = pen.getImageData(0, 0, width, height).data
    const light = []
    for (let i = 0; i < data.length; i += 4) light.push(Math.min(data[i], data[i + 1], data[i + 2]))
    const found = await kravo.ask({ what: "paper", width, height, light })
    whole = !found.corners
    corners = found.corners ?? WHOLE()
    $("clean").checked = !whole
    $("crop_words").textContent = whole ? "No sheet of paper was found. Move the corners if there is one."
      : found.ink < 0.004 ? "Here is your sheet, but it looks empty. Are the corners right?"
      : "Here is your sheet. Move a corner if it is not right."
  }

  function show() {
    const canvas = $("crop_picture"), place = $("crop_place")
    const room = place.getBoundingClientRect()
    scale = Math.min(room.width / source.width, room.height / source.height)
    const w = source.width * scale, h = source.height * scale
    const sharp = devicePixelRatio
    canvas.width = w * sharp
    canvas.height = h * sharp
    canvas.style.width = w + "px"
    canvas.style.height = h + "px"
    const pen = canvas.getContext("2d")
    pen.scale(sharp, sharp)
    pen.drawImage(source, 0, 0, w, h)
    const points = corners.map(([x, y]) => [x * w, y * h])
    pen.fillStyle = "#0008"
    pen.beginPath()
    pen.rect(0, 0, w, h)
    points.forEach(([x, y], i) => i ? pen.lineTo(x, y) : pen.moveTo(x, y))
    pen.closePath()
    pen.fill("evenodd")
    pen.strokeStyle = "#ee5a36"
    pen.lineWidth = 3
    pen.beginPath()
    points.forEach(([x, y], i) => i ? pen.lineTo(x, y) : pen.moveTo(x, y))
    pen.closePath()
    pen.stroke()
    for (const [x, y] of points) {
      pen.beginPath()
      pen.arc(x, y, 12, 0, 7)
      pen.fillStyle = "#fff"
      pen.fill()
      pen.stroke()
    }
  }

  // The eight numbers that lead from a flat sheet (0 to 1) to its place in the photo.
  function flat([a, b, c, d]) {
    const dx1 = b[0] - c[0], dx2 = d[0] - c[0], dx3 = a[0] - b[0] + c[0] - d[0]
    const dy1 = b[1] - c[1], dy2 = d[1] - c[1], dy3 = a[1] - b[1] + c[1] - d[1]
    const all = dx1 * dy2 - dx2 * dy1
    const g = (dx3 * dy2 - dx2 * dy3) / all, h = (dx1 * dy3 - dx3 * dy1) / all
    return [b[0] - a[0] + g * b[0], d[0] - a[0] + h * d[0], a[0], b[1] - a[1] + g * b[1], d[1] - a[1] + h * d[1], a[1], g, h]
  }

  function straight() {
    const w = source.width, h = source.height
    const p = corners.map(([x, y]) => [x * w, y * h])
    const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
    let width = Math.max(far(p[0], p[1]), far(p[3], p[2])), height = Math.max(far(p[0], p[3]), far(p[1], p[2]))
    const s = Math.min(1, MOST / Math.max(width, height))
    width = Math.max(8, Math.round(width * s))
    height = Math.max(8, Math.round(height * s))
    const from = source.getContext("2d").getImageData(0, 0, w, h).data
    const out = new ImageData(width, height), to = out.data
    const [a, b, c, d, e, f, g, k] = flat(p)
    let at = 0
    for (let y = 0; y < height; y++) {
      const v = (y + 0.5) / height
      for (let x = 0; x < width; x++, at += 4) {
        const u = (x + 0.5) / width
        const z = g * u + k * v + 1
        const px = Math.min(w - 1.001, Math.max(0, (a * u + b * v + c) / z - 0.5))
        const py = Math.min(h - 1.001, Math.max(0, (d * u + e * v + f) / z - 0.5))
        const x0 = px | 0, y0 = py | 0, fx = px - x0, fy = py - y0, i = (y0 * w + x0) * 4, j = i + w * 4
        for (let k = 0; k < 3; k++) {
          to[at + k] = (from[i + k] * (1 - fx) + from[i + 4 + k] * fx) * (1 - fy) + (from[j + k] * (1 - fx) + from[j + 4 + k] * fx) * fy
        }
        to[at + 3] = 255
      }
    }
    return out
  }

  // Takes shadows away: each part of the sheet is measured against the lightest color near it.
  function cleaned(picture) {
    const { width, height, data } = picture
    const cell = Math.ceil(Math.max(width, height) / 24)
    const w = Math.ceil(width / cell), h = Math.ceil(height / cell)
    const paper = new Float32Array(w * h * 3)
    for (let cy = 0; cy < h; cy++) for (let cx = 0; cx < w; cx++) for (let k = 0; k < 3; k++) {
      const many = new Uint32Array(256)
      let n = 0
      for (let y = cy * cell; y < Math.min(height, (cy + 1) * cell); y += 3) {
        for (let x = cx * cell; x < Math.min(width, (cx + 1) * cell); x += 3) {
          many[data[(y * width + x) * 4 + k]]++
          n++
        }
      }
      let left = n * 0.12, v = 255
      while (v > 0 && (left -= many[v]) > 0) v--
      paper[(cy * w + cx) * 3 + k] = v
    }
    // A cell that is full of ink takes its light from its neighbors.
    const even = paper.map((_, i) => {
      const k = i % 3, c = (i - k) / 3, x = c % w, y = (c - x) / w
      let most = 0
      for (let yy = Math.max(0, y - 2); yy <= Math.min(h - 1, y + 2); yy++) {
        for (let xx = Math.max(0, x - 2); xx <= Math.min(w - 1, x + 2); xx++) most = Math.max(most, paper[(yy * w + xx) * 3 + k])
      }
      return Math.max(60, most)
    })
    for (let y = 0; y < height; y++) {
      const gy = Math.min(h - 1, Math.max(0, (y + 0.5) / cell - 0.5)), y0 = gy | 0, y1 = Math.min(h - 1, y0 + 1), fy = gy - y0
      for (let x = 0; x < width; x++) {
        const gx = Math.min(w - 1, Math.max(0, (x + 0.5) / cell - 0.5)), x0 = gx | 0, x1 = Math.min(w - 1, x0 + 1), fx = gx - x0
        const i = (y * width + x) * 4
        for (let k = 0; k < 3; k++) {
          const top = even[(y0 * w + x0) * 3 + k] * (1 - fx) + even[(y0 * w + x1) * 3 + k] * fx
          const low = even[(y1 * w + x0) * 3 + k] * (1 - fx) + even[(y1 * w + x1) * 3 + k] * fx
          data[i + k] = Math.min(255, data[i + k] * 252 / (top * (1 - fy) + low * fy))
        }
      }
    }
    return picture
  }

  function turn() {
    const out = new OffscreenCanvas(source.height, source.width)
    const pen = out.getContext("2d", { willReadFrequently: true })
    pen.translate(out.width, 0)
    pen.rotate(Math.PI / 2)
    pen.drawImage(source, 0, 0)
    source = out
    const moved = corners.map(([x, y]) => [1 - y, x])
    corners = [moved[3], moved[0], moved[1], moved[2]]
    show()
  }

  function place(event) {
    const box = $("crop_picture").getBoundingClientRect()
    return [(event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height]
  }

  function start() {
    const canvas = $("crop_picture")
    canvas.onpointerdown = event => {
      const [x, y] = place(event)
      const far = corners.map(c => Math.hypot((c[0] - x) * canvas.clientWidth, (c[1] - y) * canvas.clientHeight))
      const near = Math.min(...far)
      if (near > 70) return
      const which = far.indexOf(near)
      held = { which, dx: corners[which][0] - x, dy: corners[which][1] - y }
      canvas.setPointerCapture(event.pointerId)
    }
    canvas.onpointermove = event => {
      if (!held) return
      const [x, y] = place(event)
      corners[held.which] = [Math.min(1, Math.max(0, x + held.dx)), Math.min(1, Math.max(0, y + held.dy))]
      show()
    }
    canvas.onpointerup = canvas.onpointercancel = () => { held = null }
    $("crop_turn").onclick = turn
    $("crop_whole").onclick = () => {
      corners = WHOLE()
      $("clean").checked = false
      show()
    }
    $("crop_stop").onclick = () => finish(null)
    $("crop").oncancel = event => {
      event.preventDefault()
      finish(null)
    }
    $("crop_keep").onclick = () => {
      let picture = straight()
      if ($("clean").checked) picture = cleaned(picture)
      finish(createImageBitmap(picture).then(image => encode(image, "image/jpeg", 0.9)))
    }
    addEventListener("resize", () => { if ($("crop").open) show() })
  }

  // Gives the picture that is kept, or null.
  async function ask(blob) {
    source = await picture(blob)
    await look()
    $("crop").showModal()
    show()
    const answer = await new Promise(done => { finish = done })
    $("crop").close()
    source = null
    return answer
  }

  start()
  return { ask }
})()
