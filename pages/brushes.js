// Brushes of other programs, and ours for them. Whatever comes in becomes the same few numbers
// (`PLAIN`) and at most two masks, the tip and the grain, in which only how solid each dot is counts.
//
//   .sut                Clip Studio Paint: read by the program (kgp/studio/sut.kv), its settings are turned here
//   .brush .brushset    Procreate: zip files with a property list of Apple's kind
//   .prbr .przp         Infinite Painter: zip files with JSON. We write these too, with our own numbers inside
//   .abr                Photoshop
//   pictures            become the tip of a new brush
//
// How these files are built was learned from brush-bridge (CanderFlower, MIT), veskra (MIT) and
// brushconv (happydemao, MIT); the code is our own. All files come from strangers: every size is checked.
"use strict"

const brushes = (() => {
  // size in dots of the sheet; strength in %; step, scatter, rough: parts of the size. thin and faint:
  // what is left of size and flow without pressure. turn in degrees, spin from 0 to 1 by chance.
  const PLAIN = {
    size: 30, strength: 100, step: 0.1, thin: 1, faint: 1, flow: 1, hard: 1, round: 1, turn: 0, follow: false, spin: 0, scatter: 0,
    count: 1, rough: 0, hue: 0, color: 0, light: 0, grain_scale: 1, grain_depth: 1, blend: "source-over", size_curve: [], flow_curve: [],
  }
  const BLENDS = ["source-over", "destination-out", "multiply", "screen", "overlay", "darken", "lighten", "color-dodge", "color-burn", "hard-light", "soft-light", "difference", "exclusion", "hue", "saturation", "color", "luminosity", "lighter"]
  const LIMIT = { file: 2e8, side: 8192, tip: 512, grain: 1024, brushes: 500 }
  const number = (v, other) => typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v !== "" && Number.isFinite(Number(v)) ? Number(v) : other
  const between = (v, low, high) => Math.min(high, Math.max(low, v))

  // Only known names with sound values leave this file.
  function sound(b) {
    const out = { ...PLAIN }
    for (const k in PLAIN) {
      if (typeof PLAIN[k] === "number") out[k] = number(b[k], PLAIN[k])
      else if (typeof PLAIN[k] === "boolean") out[k] = Boolean(b[k])
    }
    for (const [k, low, high] of [["size", 1, 300], ["strength", 5, 100], ["step", 0.02, 4], ["thin", 0, 1], ["faint", 0, 1], ["flow", 0.01, 1], ["hard", 0, 1], ["round", 0.05, 1], ["turn", -360, 360], ["spin", 0, 1], ["scatter", 0, 5], ["rough", 0, 1], ["hue", 0, 1], ["color", 0, 1], ["light", 0, 1], ["grain_scale", 0.05, 8], ["grain_depth", 0, 1]]) out[k] = between(out[k], low, high)
    for (const k in out) if (typeof out[k] === "number") out[k] = Math.round(out[k] * 1e4) / 1e4
    out.count = Math.round(between(out.count, 1, 16))
    if (BLENDS.includes(b.blend)) out.blend = b.blend
    for (const k of ["size_curve", "flow_curve"]) out[k] = curve(b[k])
    out.name = String(b.name ?? "").replace(/[\u0000-\u001f{}]/g, " ").trim().slice(0, 60) || "Brush"
    out.notes = (b.notes ?? []).filter(n => typeof n === "string").slice(0, 8).map(n => n.slice(0, 80))
    return out
  }
  // x, y, x, y from left to right, or nothing for a straight line.
  function curve(list) {
    if (!Array.isArray(list) || list.length < 4 || list.length > 64 || list.length % 2 || !list.every(v => Number.isFinite(v))) return []
    const points = []
    for (let i = 0; i < list.length; i += 2) points.push([between(list[i], 0, 1), between(list[i + 1], 0, 1)])
    points.sort((a, b) => a[0] - b[0])
    if (points.every(([x, y]) => Math.abs(x - y) < 0.02)) return []
    return points.flat().map(v => Math.round(v * 1000) / 1000)
  }
  // Curves of other programs may begin above 0: this is then what is left without pressure.
  const least = (c, other) => c.length ? 0 : other

  // --- pictures ---

  // `way`: "black" or "white" is what paints, "alpha" takes only how solid it is, "auto" finds out.
  async function mask(blob, way, most) {
    const image = await createImageBitmap(blob)
    if (image.width > LIMIT.side || image.height > LIMIT.side) throw new Error("the picture in it is too large")
    const s = Math.min(1, most / Math.max(image.width, image.height)), wide = Math.max(1, Math.round(image.width * s)), high = Math.max(1, Math.round(image.height * s))
    const c = new OffscreenCanvas(wide, high), pen = c.getContext("2d", { willReadFrequently: true })
    pen.imageSmoothingQuality = "high"
    pen.drawImage(image, 0, 0, wide, high)
    image.close()
    const dots = pen.getImageData(0, 0, wide, high), d = dots.data
    const gray = i => (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) / 255
    if (way === "auto") {
      let seen = 0, light = 0
      for (let i = 0; i < d.length; i += 4) {
        seen += d[i + 3]
        light += gray(i) * d[i + 3]
      }
      const corner = gray(0)
      // See-through pictures say it by what is solid; the others by what lies at the edge.
      way = seen < d.length / 4 * 250 ? light > seen * 0.5 ? "white" : "black" : corner > 0.5 ? "black" : "white"
    }
    let any = 0
    for (let i = 0; i < d.length; i += 4) {
      const a = way === "alpha" ? d[i + 3] : Math.round(d[i + 3] * (way === "white" ? gray(i) : 1 - gray(i)))
      d[i] = d[i + 1] = d[i + 2] = 0
      d[i + 3] = a
      any |= a
    }
    if (!any) throw new Error("the picture in it is empty")
    pen.putImageData(dots, 0, 0)
    return c.convertToBlob({ type: "image/png" })
  }
  // 8-bit gray as a picture, for the tips of Photoshop.
  function gray_picture(bytes, wide, high) {
    const dots = new ImageData(wide, high)
    for (let i = 0; i < wide * high; i++) dots.data[i * 4 + 3] = bytes[i]
    const c = new OffscreenCanvas(wide, high)
    c.getContext("2d").putImageData(dots, 0, 0)
    return c.convertToBlob({ type: "image/png" })
  }

  // --- Procreate ---

  // Apple's binary property list: https://opensource.apple.com/source/CF, CFBinaryPList.c
  function plist(bytes) {
    const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), end = bytes.length - 32
    if (end < 8 || new TextDecoder().decode(bytes.subarray(0, 6)) !== "bplist") throw new Error("its settings cannot be read")
    const whole = (at, size) => {
      let n = 0
      for (let i = 0; i < size; i++) n = n * 256 + data.getUint8(at + i)
      return n
    }
    const width = data.getUint8(end + 6), ref = data.getUint8(end + 7), many = whole(end + 8, 8), top = whole(end + 16, 8), table = whole(end + 24, 8)
    if (many > 200000 || table + many * width > bytes.length) throw new Error("its settings cannot be read")
    const done = new Map()
    function one(n, deep = 0) {
      if (done.has(n)) return done.get(n)
      if (n >= many || deep > 60) throw new Error("its settings cannot be read")
      let at = whole(table + n * width, width)
      const head = data.getUint8(at++), kind = head >> 4
      let size = head & 15
      if (size === 15 && kind > 3) {
        const more = 1 << (data.getUint8(at) & 15)
        size = whole(at + 1, more)
        at += 1 + more
      }
      let out = null
      if (kind === 0) out = head === 9 ? true : head === 8 ? false : null
      else if (kind === 1) out = size === 3 ? Number(data.getBigInt64(at)) : whole(at, 1 << size)
      else if (kind === 2 || kind === 3) out = size === 2 ? data.getFloat32(at) : data.getFloat64(at)
      else if (kind === 4) out = bytes.subarray(at, at + size)
      else if (kind === 5) out = new TextDecoder("latin1").decode(bytes.subarray(at, at + size))
      else if (kind === 6) out = new TextDecoder("utf-16be").decode(bytes.subarray(at, at + size * 2))
      else if (kind === 8) out = { uid: whole(at, size + 1) }
      else if (kind === 10 || kind === 12) {
        done.set(n, out = [])
        if (size > many) throw new Error("its settings cannot be read")
        for (let i = 0; i < size; i++) out.push(one(whole(at + i * ref, ref), deep + 1))
      } else if (kind === 13) {
        done.set(n, out = {})
        if (size > many) throw new Error("its settings cannot be read")
        for (let i = 0; i < size; i++) out[one(whole(at + i * ref, ref), deep + 1)] = one(whole(at + (size + i) * ref, ref), deep + 1)
      }
      done.set(n, out)
      return out
    }
    return one(top)
  }

  const bytes_of = async blob => new Uint8Array(await blob.arrayBuffer())

  async function of_procreate(files) {
    const list = [], order = []
    let folder = ""
    for (const [name, blob] of files) {
      if (!/(^|\/)brushset\.plist$/.test(name)) continue
      const bytes = await bytes_of(blob), text = new TextDecoder().decode(bytes)
      const info = text.startsWith("bplist") ? plist(bytes) : { name: text.match(/<key>name<\/key>\s*<string>([^<]*)/)?.[1], brushes: [...text.matchAll(/<string>([0-9A-F-]{36})<\/string>/g)].map(m => m[1]) }
      folder = String(info.name ?? "")
      if (Array.isArray(info.brushes)) order.push(...info.brushes.map(String))
    }
    const places = [...files.keys()].filter(n => /(^|\/)Brush\.archive$/.test(n) && !/(^|\/)(Reset|Sub\d+|__MACOSX)\//.test(n)).map(n => n.slice(0, -"Brush.archive".length))
    const rank = p => {
      const i = order.indexOf(p.split("/").at(-2))
      return i < 0 ? 1e6 : i
    }
    places.sort((a, b) => rank(a) - rank(b))
    for (const place of places) list.push(await attempt(place, () => one_of_procreate(files, place)))
    return { folder, list }
  }

  async function one_of_procreate(files, place) {
    const all = plist(await bytes_of(files.get(place + "Brush.archive"))), objects = all?.$objects
    const at = v => v && typeof v === "object" && "uid" in v ? objects?.[v.uid] : v
    const p = at(all?.$top?.root)
    if (!p) throw new Error("its settings cannot be read")
    const get = (k, other = 0) => number(at(p[k]), other), word = k => typeof at(p[k]) === "string" && at(p[k]) !== "$null" ? at(p[k]) : ""
    const points = k => {
      const list = at(at(p[k])?.points)?.["NS.objects"] ?? []
      return curve(list.flatMap(v => (String(at(v)).match(/-?[\d.]+(e-?\d+)?/g) ?? []).map(Number)))
    }
    const b = { notes: [] }, say = (when, what) => { if (when) b.notes.push(what) }
    b.name = word("name")
    const most = Math.max(get("maxSize", 1), 1e-6), low = between(get("minSize"), 0, most)
    b.size = 500 * (low + between(get("paintSize", 0.5), 0, 1) * (most - low))
    b.strength = 100 * between(get("minOpacity") + get("paintOpacity", 1) * (get("maxOpacity", 1) - get("minOpacity")), 0, 1)
    b.step = get("plotSpacing", 0.1)
    b.scatter = get("plotJitter") > 0 ? 0.606919 * get("plotJitter") ** 0.4545 : 0
    b.turn = -get("shapeAngle") * 180 / Math.PI
    b.round = get("shapeRoundness", 1)
    b.follow = get("shapeRotation") >= 0.5
    b.spin = get("shapeScatter")
    b.count = get("shapeCount") * 16
    b.size_curve = points("dynamicsPressureSizeCurve")
    b.thin = 1 - Math.min(1, Math.abs(get("dynamicsPressureSize")))
    b.rough = get("dynamicsJitterSize")
    b.flow = get("dynamicsGlazedFlow", 1)
    b.flow_curve = points("dynamicsPressureOpacityCurve")
    b.faint = 1 - Math.min(1, Math.max(Math.abs(get("dynamicsPressureOpacity")), get("dynamicsPressureOpacityTransfer"), Math.abs(get("dynamicsPressureBleed"))))
    b.hue = get("dynamicsJitterHue")
    b.color = get("dynamicsJitterSaturation")
    b.light = Math.max(get("dynamicsJitterLightness"), get("dynamicsJitterDarkness"))
    b.blend = { 1: "multiply", 2: "screen", 3: "lighter", 4: "lighten", 5: "exclusion", 6: "difference", 9: "color-dodge", 10: "color-burn", 11: "overlay", 12: "hard-light", 13: "color", 14: "luminosity", 15: "hue", 16: "saturation", 17: "soft-light", 19: "darken" }[get("blendMode")] ?? "source-over"
    const shape = files.get(place + "Shape.png"), grain = files.get(place + "Grain.png"), own_shape = word("bundledShapePath"), own_grain = word("bundledGrainPath")
    if (shape) b.tip = await mask(shape, at(p.shapeInverted) ? "black" : "white", LIMIT.tip)
    else if (own_shape) {
      b.hard = /soft|airbrush/i.test(own_shape) ? 0 : /medium/i.test(own_shape) ? 0.5 : 1
      say(!/round|hard|soft|medium|circle|blank/i.test(own_shape), "The tip is Procreate's own and not in the file: round here")
    }
    if (grain) {
      b.grain = await mask(grain, at(p.textureInverted) ? "black" : "white", LIMIT.grain)
      b.grain_scale = 0.25 * Math.sqrt(Math.max(0, get("textureScale", 1)))
      b.grain_depth = get("grainDepth", 1)
    }
    say(own_grain && !grain && !/blank/i.test(own_grain), "The grain is Procreate's own and not in the file")
    say(grain && get("textureMovement") < 0.5, "The grain lies still here, and moved with the brush there")
    say(get("wetEdgesAmount") > 0.01 || get("burntEdgesAmount") > 0.01, "Without wet edges")
    say(get("dynamicsMix") > 0.01, "Without mixing of wet paint")
    say(files.has(place + "Sub01/Brush.archive"), "Only the first of its two brushes")
    say(Math.abs(get("dynamicsSpeedSize")) > 0.01, "Speed changes the size in our own way")
    say(get("pencilTaperSize") > 0.01, "Lines are pointed at their ends only where you draw fast")
    return b
  }

  // --- Infinite Painter ---

  async function of_painter(files) {
    const list = []
    let folder = ""
    if (files.has("properties.json")) return { folder, list: [await attempt("", () => one_of_painter(files))] }
    const index = JSON.parse(await files.get("index.json")?.text() ?? "{}"), names = (index["brush-folders"] ?? []).flatMap(f => {
      folder ||= String(f.name ?? "")
      return (f.brushes ?? []).map(b => `Brushes/${b.name}.prbr`)
    })
    const there = [...files.keys()].filter(n => n.endsWith(".prbr"))
    for (const name of [...names.filter(n => files.has(n)), ...there.filter(n => !names.includes(n))]) {
      list.push(await attempt(name.replace(/^.*\/|\.prbr$/g, ""), async () => one_of_painter(await ora.unzip(files.get(name), LIMIT.file))))
    }
    return { folder, list }
  }

  async function one_of_painter(files) {
    const p = JSON.parse(await files.get("properties.json").text())
    const part = name => p[name + "-properties"] ?? {}
    const head = part("head"), stroke = part("stroke"), source = part("source"), paper = part("texture"), chance = part("jitter"), moves = part("dynamics"), mix = part("blend")
    const get = (o, k, other = 0) => number(o[k], other)
    const b = { notes: [] }, say = (when, what) => { if (when) b.notes.push(what) }
    const tip = files.get("head"), grain = files.get("texture")
    if (tip) b.tip = await mask(tip, source["head - conversion format"] === 1 ? "black" : source["head - conversion format"] === 0 ? "white" : "auto", LIMIT.tip)
    if (grain) b.grain = await mask(grain, paper.invert === true ? "black" : "white", LIMIT.grain)
    // Ours has its own numbers with it, so that nothing is lost on the way.
    if (files.has("drawnday.json")) return { ...JSON.parse(await files.get("drawnday.json").text()), tip: b.tip, grain: b.grain }
    b.name = p["display-name"]
    b.size = 3.74 * get(stroke, "paint-size", 20) * get(stroke, "size-maximum", 1)
    b.strength = 100 * get(stroke, "paint-opacity", 1)
    b.step = get(head, "spacing", 0.1)
    b.turn = -get(head, "angle") * 180 / Math.PI
    b.follow = get(head, "rotation") >= 0.5
    b.hard = 1 - get(head, "softness")
    b.flow = get(head, "flow", 1)
    b.rough = get(chance, "size")
    b.spin = get(chance, "angle")
    b.scatter = get(chance, "scatter")
    b.hue = get(chance, "color-hue")
    b.color = get(chance, "color-saturation")
    b.light = get(chance, "color-brightness")
    // Its curves count from above to below.
    const bend = what => curve((moves[`pressure profile - ${what}`] ?? []).map((v, i) => i % 2 ? 1 - v : v))
    if (moves["pressure - effects size"]) [b.size_curve, b.thin] = [bend("size"), 0]
    if (moves["pressure - effects flow"]) [b.flow_curve, b.faint] = [bend("flow"), 0]
    b.grain_scale = get(paper, "scale", 1)
    b.grain_depth = 1 - get(paper, "pressure")
    say(!tip && source.head, "The tip is Infinite Painter's own and not in the file: round here")
    say(!grain && source["stroke texture"], "The grain is Infinite Painter's own and not in the file")
    say(get(stroke, "blendmode") !== 0, "Blends in the normal way")
    say(get(stroke, "wet-edges") > 0, "Without wet edges")
    say(get(mix, "mix-in") > 0 || mix["mix-wet"] === true, "Without mixing of wet paint")
    say(stroke["has-size-profile"] === true || stroke["has-flow-profile"] === true, "Lines begin and end in our own way")
    say(source["head - color"] === true, "The tip has one color")
    say(["bleed", "particles", "pixel", "filter"].some(n => p[n + "-properties"]), "A special kind of brush there, a simple one here")
    return b
  }

  // --- Clip Studio ---

  // `s` holds the settings by the names that Clip Studio gives them.
  function of_clip(s) {
    const get = (k, other = 0) => number(s[k], other), b = { notes: [] }, say = (when, what) => { if (when) b.notes.push(what) }
    const moved = (name, what) => {
      const e = s[name]
      if (!e || typeof e !== "object" || !e.pressure) return
      const c = curve(e.curve ?? [])
      b[what === "size" ? "thin" : "faint"] = Math.min(b[what === "size" ? "thin" : "faint"] ?? 1, between(number(e.least, 0), 0, 1))
      b[what + "_curve"] = c
    }
    const unit = { 0: 1, 1: 138, 2: 13.8, 3: 350, 4: 4.86 }[get("BrushSizeUnit")] ?? 1
    b.size = get("BrushSize", 30) * unit
    b.strength = get("Opacity", 100)
    b.flow = get("BrushFlow", 100) / 100
    b.hard = get("BrushHardness", 100) / 100
    b.step = get("BrushAutoIntervalType") === 0 ? get("BrushInterval", 10) / 100 : 0.08
    b.round = get("BrushThickness", 100) / 100
    b.turn = -get("BrushRotation")
    const turns = get("BrushRotationEffector")
    b.follow = b.round < 1 || get("BrushUsePatternImage") ? Boolean(turns & 2) && Boolean(get("BrushUsePatternImage") || turns & 128) : false
    if (turns & 128) b.spin = get("BrushRotationRandomScale") / 100
    moved("BrushSizeEffector", "size")
    moved("BrushOpacityEffector", "flow")
    moved("BrushFlowEffector", "flow")
    if (get("BrushUseSpray")) {
      const area = b.size, small = Math.max(1, get("BrushSpraySizeSyncBrushSize") ? area * get("BrushSpraySize", 10) / 100 : get("BrushSpraySize", 10) * unit)
      b.size = small
      b.scatter = area / 2 / small
      b.step = b.step * area / small
      b.count = get("BrushSprayDensity", 5)
      b.spin = 1
    }
    b.blend = ["source-over", "darken", "multiply", "color-burn", "multiply", "source-over", "lighten", "screen", "color-dodge", "color-dodge", "lighter", "lighter", "overlay", "soft-light", "hard-light", "difference", "hard-light", "hard-light", "hard-light", "hard-light", "exclusion", "darken", "lighten", "source-over", "hue", "saturation", "color", "destination-out"][get("CompositeMode")] ?? "source-over"
    b.grain_scale = get("TextureScale2", 100) / 100
    b.grain_depth = get("TextureDensity", 50) / 100
    say([4, 5, 9, 11, 16, 17, 18, 19, 21, 22, 23].includes(get("CompositeMode")), "The blend is only close")
    say(get("BrushUseWaterColor"), "Without mixing of wet paint")
    say(get("BrushUseWaterEdge"), "Without wet edges")
    say(get("UseDualBrush"), "Only the first of its two brushes")
    return b
  }

  // `ask` gives the file to the program, which knows the database that a .sut is.
  async function of_studio(blob, ask) {
    const found = await ask(blob), list = []
    for (const one of found.brushes) {
      list.push(await attempt(one.name, async () => {
        const b = { ...of_clip(one.settings), name: one.name }, picture = async name => name ? (await fetch("/saved/" + name)).blob() : null
        const tip = await picture(one.tip), grain = await picture(one.grain)
        // Only a small picture of them lies open in the file, black on nothing.
        if (tip) b.tip = await mask(tip, "black", LIMIT.tip)
        if (grain) b.grain = await mask(grain, "black", LIMIT.grain)
        if (one.settings.BrushUsePatternImage === 1) b.notes.push(tip ? "The tip comes from its small picture" : "The tip cannot be read from the file: round here. Its picture alone can be imported too")
        return b
      }))
    }
    return { folder: "", list }
  }

  // --- Photoshop ---

  // Adobe's file format specification, and for what it leaves out the projects named above.
  function reader(data, at = 0) {
    const r = {
      at, skip: n => { r.at += n },
      u8: () => data.getUint8(r.at++), u16: () => data.getUint16((r.at += 2) - 2), u32: () => data.getUint32((r.at += 4) - 4), i32: () => data.getInt32((r.at += 4) - 4), f64: () => data.getFloat64((r.at += 8) - 8),
      raw: n => {
        if (n < 0 || r.at + n > data.byteLength) throw new Error("the file ends too early")
        return new Uint8Array(data.buffer, data.byteOffset + (r.at += n) - n, n)
      },
      word: n => new TextDecoder("latin1").decode(r.raw(n)),
      key: () => r.word(r.u32() || 4),
      text: () => new TextDecoder("utf-16be").decode(r.raw(r.u32() * 2)).replace(/\0/g, ""),
    }
    return r
  }
  function descriptor(r, deep = 0) {
    if (deep > 30) throw new Error("its settings cannot be read")
    r.text()
    const out = { kind: r.key() }
    for (let n = r.u32(); n > 0; n--) {
      const key = r.key()
      out[key] = value(r, r.word(4), deep)
    }
    return out
  }
  function value(r, type, deep) {
    if (type === "Objc" || type === "GlbO") return descriptor(r, deep + 1)
    if (type === "VlLs") return Array.from({ length: Math.min(r.u32(), 20000) }, () => value(r, r.word(4), deep + 1))
    if (type === "doub") return r.f64()
    if (type === "UntF") return r.skip(4), r.f64()
    if (type === "UnFl") return r.skip(4), Array.from({ length: Math.min(r.u32(), 20000) }, () => r.f64())
    if (type === "TEXT") return r.text()
    if (type === "enum") return r.key(), r.key()
    if (type === "long") return r.i32()
    if (type === "comp") return r.i32() * 2 ** 32 + r.u32()
    if (type === "bool") return r.u8() !== 0
    if (type === "type" || type === "GlbC") return r.text(), r.key()
    if (type === "alis" || type === "tdta" || type === "Pth ") return r.raw(r.u32())
    throw new Error("its settings cannot be read")
  }
  // Four sides, how deep, packed or not, and then the rows.
  function channel(r) {
    const [top, left, bottom, right] = [r.i32(), r.i32(), r.i32(), r.i32()], deep = r.u16(), packed = r.u8()
    const wide = right - left, high = bottom - top, row = wide * (deep === 16 ? 2 : 1)
    if (wide < 1 || high < 1 || wide > LIMIT.side || high > LIMIT.side) throw new Error("its tip has no sound size")
    let out = new Uint8Array(row * high)
    if (packed) {
      const sizes = Array.from({ length: high }, () => r.u16())
      sizes.forEach((size, y) => {
        const from = r.raw(size)
        let to = y * row
        const stop = to + row
        for (let i = 0; i < size && to < stop;) {
          const n = from[i++]
          if (n < 128) {
            out.set(from.subarray(i, i + Math.min(n + 1, stop - to)), to)
            i += n + 1
            to += n + 1
          } else if (n > 128) {
            out.fill(from[i++], to, Math.min(stop, to + 257 - n))
            to += 257 - n
          }
        }
      })
    } else out.set(r.raw(row * high))
    if (deep === 16) out = out.filter((_, i) => i % 2 === 0)
    return gray_picture(out, wide, high).then(png => mask(png, "alpha", LIMIT.tip))
  }

  async function of_photoshop(blob) {
    const data = new DataView(await blob.arrayBuffer()), version = data.getUint16(0), list = []
    if (version === 1 || version === 2) {
      const r = reader(data, 4)
      for (let n = data.getUint16(2); n > 0 && r.at + 6 < data.byteLength; n--) {
        const kind = r.u16(), next = r.u32() + r.at
        list.push(await attempt("", async () => {
          r.skip(4)
          const step = r.u16() / 100, name = `Brush ${list.length + 1}`
          if (kind === 1) return { name, step, size: r.u16(), round: r.u16() / 100, turn: -r.u16(), hard: r.u16() / 100 }
          const called = version === 2 ? r.text() : ""
          r.skip(9)
          const sides = reader(data, r.at), size = Math.max(-sides.i32() + 0 * sides.i32() + sides.i32(), 1)
          return { name: called || name, step, size, tip: await channel(r) }
        }))
        r.at = next
      }
      return { folder: "", list }
    }
    if (version < 6 || version > 10) throw new Error("this kind of .abr is not known")
    const parts = {}
    for (let at = 4; at + 12 <= data.byteLength;) {
      if (data.getUint32(at) !== 0x3842494d) {
        at++
        continue
      }
      const r = reader(data, at + 4), name = r.word(4), size = r.u32()
      parts[name] = [r.at, Math.min(data.byteLength, r.at + size)]
      at = r.at + size
    }
    const tips = new Map()
    if (parts.samp) for (let [at, end] = parts.samp, from = at; at + 4 < end;) {
      const size = data.getUint32(at), r = reader(data, at + 4)
      if (size === 0) break
      tips.set(r.word(r.u8()), r.at)
      at = from + Math.ceil((at + 4 + size - from) / 4) * 4
    }
    const tip_of = id => {
      if (!tips.has(id)) throw new Error("its tip is not in the file")
      const r = reader(data, tips.get(id))
      if (version === 6 && data.getUint16(2) === 1) {
        r.skip(10)
        return channel(r)
      }
      // A list of channels, of which the first written one is the tip.
      r.skip(28)
      for (let n = r.u32() + 2; n > 0; n--) {
        if (r.u32() === 0) continue
        r.skip(8)
        return channel(r)
      }
      throw new Error("its tip is empty")
    }
    if (!parts.desc) {
      for (const id of tips.keys()) list.push(await attempt("", async () => ({ name: `Brush ${list.length + 1}`, step: 0.25, size: 60, tip: await tip_of(id) })))
      return { folder: "", list }
    }
    const all = descriptor(reader(data, parts.desc[0] + 4))
    for (const p of Array.isArray(all.Brsh) ? all.Brsh : []) {
      list.push(await attempt(p["Nm  "], async () => {
        const t = p.Brsh ?? {}, tool = p.toolOptions ?? {}, get = (o, k, other = 0) => number(o?.[k], other), b = { notes: [] }, say = (when, what) => { if (when) b.notes.push(what) }
        b.name = p["Nm  "] || t["Nm  "]
        b.size = get(t, "Dmtr", 30)
        b.turn = -get(t, "Angl")
        b.round = get(t, "Rndn", 100) / 100
        b.step = t.Intr === false ? 0.25 : get(t, "Spcn", 25) / 100
        b.hard = get(t, "Hrdn", 100) / 100
        if (t.sampledData) b.tip = await tip_of(t.sampledData)
        else say(!["computedBrush", "sampledBrush"].includes(t.kind), "A special tip there, a round one here")
        if (p.useTipDynamics) {
          if (get(p.szVr, "bVTy") === 2) b.thin = get(p, "minimumDiameter") / 100
          b.rough = get(p.szVr, "jitter") / 100
          b.spin = get(p.angleDynamics, "jitter") / 100
          b.follow = [6, 7].includes(get(p.angleDynamics, "bVTy"))
        }
        if (p.useScatter) {
          b.scatter = get(p, "Sctr") / 100
          b.count = get(p, "Cnt ", 1)
        }
        b.strength = get(tool, "Opct", 100)
        b.flow = get(tool, "flow", 100) / 100
        if (p.usePaintDynamics && (get(p.opVr, "bVTy") === 2 || get(p.prVr, "bVTy") === 2)) b.faint = Math.min(...[p.opVr, p.prVr].filter(v => get(v, "bVTy") === 2).map(v => get(v, "Mnm ") / 100))
        if (p.useColorDynamics) {
          b.hue = get(p, "H   ") / 100
          b.color = get(p, "Strt") / 100
          b.light = get(p, "Brgh") / 100
        }
        b.blend = { Mltp: "multiply", Scrn: "screen", Ovrl: "overlay", Drkn: "darken", Lghn: "lighten", CDdg: "color-dodge", CBrn: "color-burn", linearDodge: "lighter", Dfrn: "difference", SftL: "soft-light", HrdL: "hard-light", Xclu: "exclusion", "H   ": "hue", Strt: "saturation", "Clr ": "color", Lmns: "luminosity" }[tool["Md  "]] ?? "source-over"
        if (["ErTl", "Ersr"].includes(tool.kind)) b.blend = "destination-out"
        say(p.useTexture, "Without its paper")
        say(p.dualBrush?.useDualBrush, "Only the first of its two brushes")
        say(p.Wtdg, "Without wet edges")
        say(tool.kind === "MixB", "Without mixing of wet paint")
        return b
      }))
    }
    return { folder: "", list }
  }

  // --- in ---

  // One brush that cannot be read does not stop the others.
  async function attempt(name, work) {
    try {
      const b = await work()
      return { ...sound(b), tip: b.tip, grain: b.grain }
    } catch (error) {
      return { wrong: String(name || "A brush").slice(0, 60), why: error.message }
    }
  }

  async function read(file, ask) {
    if (file.size > LIMIT.file) throw new Error("This file has more than 200 MB.")
    const head = await bytes_of(file.slice(0, 16)), begins = String.fromCharCode(...head), title = (file.name ?? "").replace(/\.\w+$/, "")
    let found
    if (begins.startsWith("PK")) {
      const files = await ora.unzip(file, LIMIT.file)
      if (files.has("properties.json") || [...files.keys()].some(n => n.endsWith(".prbr"))) found = await of_painter(files)
      else if ([...files.keys()].some(n => n.endsWith("Brush.archive"))) found = await of_procreate(files)
    } else if (begins.startsWith("SQLite format 3")) found = await of_studio(file, ask)
    else if (/\.abr$/i.test(file.name ?? "")) found = await of_photoshop(file)
    else if (/^(\x89PNG|\xff\xd8|RIFF|GIF8|BM)/.test(begins)) found = { folder: "", list: [await attempt(title, async () => ({ name: title, tip: await mask(file, "auto", LIMIT.tip), size: 80, step: 0.15, thin: 0.4 }))] }
    if (!found) throw new Error("This is no brush that can be read. It takes .sut, .brush, .brushset, .prbr, .przp, .abr, and pictures.")
    found.list = found.list.slice(0, LIMIT.brushes)
    found.folder = (found.list.length > 1 ? sound({ name: found.folder || title }).name : "") || "My brushes"
    return found
  }

  // --- out ---

  // BLAKE2b with 64 bytes, RFC 7693. Infinite Painter names the pictures in a brush by it.
  // Each number of 64 bits is two of 32, the low one first: BigInt is thirty times slower.
  const ORDER = ["0123456789abcdef", "ea489fd61c02b753", "b8c052fdae367194", "7931dcbe265a40f8", "905724afe1bc683d", "2c6a0b834d75fe19", "c51fed4a0763928b", "db7ec13950f4862a", "6fe9b308c2d714a5", "a2847615fb9e3cd0"].map(row => [...row].map(d => parseInt(d, 16) * 2))
  const IV = [0xf3bcc908, 0x6a09e667, 0x84caa73b, 0xbb67ae85, 0xfe94f82b, 0x3c6ef372, 0x5f1d36f1, 0xa54ff53a, 0xade682d1, 0x510e527f, 0x2b3e6c1f, 0x9b05688c, 0xfb41bd6b, 0x1f83d9ab, 0x137e2179, 0x5be0cd19]
  function blake(bytes) {
    const h = Uint32Array.from(IV), v = new Uint32Array(32)
    h[0] ^= 0x01010040
    const room = new Uint8Array(Math.max(128, Math.ceil(bytes.length / 128) * 128))
    room.set(bytes)
    const words = new Uint32Array(room.buffer)
    let at = 0
    const add = (a, low, high) => {
      const sum = v[a] + low
      v[a + 1] += high + (sum > 0xffffffff ? 1 : 0)
      v[a] = sum
    }
    // v[a] ^= v[b], and then turned to the right by n bits.
    const turn = (a, b, n) => {
      let low = v[a] ^ v[b], high = v[a + 1] ^ v[b + 1]
      if (n >= 32) [low, high, n] = [high, low, n - 32]
      v[a] = n ? low >>> n | high << 32 - n : low
      v[a + 1] = n ? high >>> n | low << 32 - n : high
    }
    const mix = (a, b, c, d, one, two) => {
      add(a, v[b], v[b + 1])
      add(a, words[at + one], words[at + one + 1])
      turn(d, a, 32)
      add(c, v[d], v[d + 1])
      turn(b, c, 24)
      add(a, v[b], v[b + 1])
      add(a, words[at + two], words[at + two + 1])
      turn(d, a, 16)
      add(c, v[d], v[d + 1])
      turn(b, c, 63)
    }
    for (; at < words.length; at += 32) {
      const last = at + 32 >= words.length
      v.set(h)
      v.set(IV, 16)
      v[24] ^= last ? bytes.length : at * 4 + 128
      if (last) {
        v[28] = ~v[28]
        v[29] = ~v[29]
      }
      for (let i = 0; i < 12; i++) {
        const s = ORDER[i % 10]
        for (let k = 0; k < 4; k++) mix(k * 2, 8 + k * 2, 16 + k * 2, 24 + k * 2, s[k * 2], s[k * 2 + 1])
        for (let k = 0; k < 4; k++) mix(k * 2, 8 + (k + 1) % 4 * 2, 16 + (k + 2) % 4 * 2, 24 + (k + 3) % 4 * 2, s[8 + k * 2], s[9 + k * 2])
      }
      for (let i = 0; i < 16; i++) h[i] ^= v[i] ^ v[i + 16]
    }
    return [...new Uint8Array(h.buffer)].map(b => b.toString(16).padStart(2, "0")).join("")
  }

  // A mask as a picture that others expect: ink on paper, or the other way around.
  async function inked(blob, ink, paper) {
    const image = await createImageBitmap(blob), c = new OffscreenCanvas(image.width, image.height), pen = c.getContext("2d")
    pen.drawImage(image, 0, 0)
    pen.globalCompositeOperation = "source-in"
    pen.fillStyle = ink
    pen.fillRect(0, 0, c.width, c.height)
    pen.globalCompositeOperation = "destination-over"
    pen.fillStyle = paper
    pen.fillRect(0, 0, c.width, c.height)
    return bytes_of(await c.convertToBlob({ type: "image/png" }))
  }

  const SOURCES = ["pressure", "tilt", "velocity"], MOVED = ["size", "flow", "dilution", "head depth", "scatter", "texture"]
  async function painter_file(b, preview) {
    const files = [["preview", await bytes_of(preview)]], text = v => new TextEncoder().encode(JSON.stringify(v))
    const tip = b.tip && await inked(b.tip, "#000", "#fff"), grain = b.grain && await inked(b.grain, "#fff", "#000")
    if (tip) files.push(["head", tip])
    if (grain) files.push(["texture", grain])
    const moves = { "tilt - gradation": 0.8, "tilt - offset": 0.8 }, straight = [0, 1, 1, 0]
    const over = (c, low) => (c.length ? c : [0, 0, 1, 1]).map((v, i) => i % 2 ? Math.round((1 - (low + (1 - low) * v)) * 1000) / 1000 : v)
    for (const s of SOURCES) for (const m of MOVED) {
      moves[`${s} - effects ${m}`] = false
      moves[`${s} profile - ${m}`] = straight
    }
    for (const [m, low] of [["size", "thin"], ["flow", "faint"]]) {
      if (b[low] === 1) continue
      moves[`pressure - effects ${m}`] = true
      moves[`pressure profile - ${m}`] = over(b[m + "_curve"], b[low])
    }
    files.push(["properties.json", text({
      "display-name": b.name, parent: 3,
      "blend-properties": { flow: b.flow, "mix-in": 0, "mix-in dilution": 0, "mix-wet": false, "smudge-amount": 1, strength: 0.2 },
      "head-properties": { angle: (-b.turn * Math.PI / 180 + 2 * Math.PI) % (2 * Math.PI), depth: 0, flow: b.flow, rotation: b.follow ? 1 : 0, "screen-aligned": false, softness: 1 - b.hard, spacing: Math.min(2, b.step), structure: 0, style: 0, "use-trajectory": false },
      "stroke-properties": { adhesion: 0, "blend-opacity": 1, "blend-size": 40, blendmode: 0, "blendmode-intensity": 1, "erase-opacity": 1, "erase-size": 40, "flow-profile": [0, 0, 0.3, 0, 1, 1], "glaze-strokes": 0, "has-flow-profile": false, "has-size-profile": false, "lazy-stroke": 0, "paint-opacity": b.strength / 100, "paint-size": b.size / 3.74, "size-maximum": 1, "size-profile": [0, 1, 0.5, 0, 1, 1], "wet-edges": 0 },
      "source-properties": { "custom-head": tip ? blake(tip) : "", "custom-stroke texture": grain ? blake(grain) : "", head: "", "head - color": false, "head - colorize": 1, "head - conversion format": 1, "head - profile": straight, "stroke texture": "", "stroke texture - color": false, "stroke texture - colorize": 1, "stroke texture - profile": straight },
      "dynamics-properties": moves,
      "jitter-properties": { angle: b.spin, "color-brightness": b.light, "color-hue": b.hue, "color-saturation": b.color, "color-start brightness": 0, "color-start hue": 0, "color-start saturation": 0, flow: 0, scatter: Math.min(1, b.scatter), size: b.rough, "start-angle": 0, "texture-angle": 0, "texture-position": 0, "texture-scale": 0, "texture-start-position": 0 },
      "texture-properties": { angle: 0, invert: false, pressure: 1 - b.grain_depth, scale: Math.min(2, b.grain_scale), "scale-size": false, softness: 0, stretch: 1, structure: 0, style: 0 },
    })])
    files.push(["drawnday.json", text(sound(b))])
    return ora.zip(files, "application/octet-stream")
  }

  // One brush as NAME.prbr, more of them as NAME.przp. `preview` draws a stroke with a brush.
  async function write(list, folder, preview) {
    const safe = name => name.normalize("NFKD").replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "brush"
    if (list.length === 1) return [safe(list[0].name) + ".prbr", await painter_file(list[0], await preview(list[0]))]
    const files = [], names = new Set()
    for (const b of list) {
      let name = safe(b.name)
      for (let n = 2; names.has(name.toLowerCase()); n++) name = `${safe(b.name)}-${n}`
      names.add(name.toLowerCase())
      files.push([`Brushes/${name}.prbr`, await bytes_of(await painter_file(b, await preview(b)))])
    }
    const index = { version: 1, "brush-folders": [{ version: 3, name: folder, selected: 0, brushes: files.map(([n], i) => ({ name: n.slice(8, -5), id: i + 1, hidden: false })) }] }
    files.unshift(["index.json", new TextEncoder().encode(JSON.stringify(index))])
    return [safe(folder) + ".przp", ora.zip(files, "application/octet-stream")]
  }

  return { read, write, blake, sound }
})()
