// Drawings with their layers, as OpenRaster files (.ora): a zip file of PNG pictures and a list
// of the layers. Krita, GIMP and MyPaint open them too. What the format does not know (cut by
// the layer below, locked) has names of its own, which others skip.
"use strict"

const ora = (() => {
  const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ n >>> 1 : n >>> 1
    return n
  })
  function crc(bytes) {
    let c = ~0
    for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 255] ^ c >>> 8
    return ~c >>> 0
  }

  // PNG is packed already, so the files only stand one after another.
  function zip(files, type = "image/openraster") {
    const parts = [], list = []
    let at = 0, listed = 0
    for (const [name, bytes] of files) {
      const letters = new TextEncoder().encode(name)
      // What both heads say of a file: version, flags, way, time, date, sum, both sizes, letters, more.
      const head = new DataView(new ArrayBuffer(26))
      head.setUint16(0, 20, true)
      head.setUint16(8, 0x21, true)
      head.setUint32(10, crc(bytes), true)
      head.setUint32(14, bytes.length, true)
      head.setUint32(18, bytes.length, true)
      head.setUint16(22, letters.length, true)
      const more = new DataView(new ArrayBuffer(14))
      more.setUint32(10, at, true)
      parts.push("PK\x03\x04", head, letters, bytes)
      list.push("PK\x01\x02", new Uint8Array([20, 0]), head, more, letters)
      at += 30 + letters.length + bytes.length
      listed += 46 + letters.length
    }
    const end = new DataView(new ArrayBuffer(18))
    end.setUint16(4, files.length, true)
    end.setUint16(6, files.length, true)
    end.setUint32(8, listed, true)
    end.setUint32(12, at, true)
    return new Blob([...parts, ...list, "PK\x05\x06", end], { type })
  }

  // `most`: how many bytes may come out of it, as a small file can hold very much of nothing.
  async function unzip(blob, most = 2e9) {
    const data = new DataView(await blob.arrayBuffer()), files = new Map()
    async function unpacked(packed) {
      const parts = []
      for await (const part of packed.stream().pipeThrough(new DecompressionStream("deflate-raw"))) {
        if ((most -= part.length) < 0) throw new Error("There is too much in this file")
        parts.push(part)
      }
      return new Blob(parts)
    }
    let end = data.byteLength - 22
    while (end >= 0 && data.getUint32(end, true) !== 0x06054b50) end--
    if (end < 0) throw new Error("This file is not whole")
    // Some programs write something before the first file; the places count from there.
    const shift = Math.max(0, end - data.getUint32(end + 12, true) - data.getUint32(end + 16, true))
    let at = data.getUint32(end + 16, true) + shift
    for (let n = data.getUint16(end + 10, true); n > 0; n--) {
      const way = data.getUint16(at + 10, true), size = data.getUint32(at + 20, true), letters = data.getUint16(at + 28, true), from = data.getUint32(at + 42, true) + shift
      const name = new TextDecoder().decode(new Uint8Array(data.buffer, at + 46, letters))
      const begin = from + 30 + data.getUint16(from + 26, true) + data.getUint16(from + 28, true)
      const packed = new Blob([new Uint8Array(data.buffer, begin, size)])
      files.set(name, way === 0 ? packed : await unpacked(packed))
      at += 46 + letters + data.getUint16(at + 30, true) + data.getUint16(at + 32, true)
    }
    return files
  }

  const safe = text => String(text).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)
  const op = mode => "svg:" + ({ "source-over": "src-over", lighter: "plus" }[mode] ?? mode)
  const mode = op => ({ "src-over": "source-over", plus: "lighter" }[op.replace("svg:", "")] ?? op.replace("svg:", ""))

  // `layers` from below to above: {name, on, strength, blend, clip, lock, chosen, png}.
  function write(wide, high, layers, whole, small) {
    const lines = layers.map((l, i) => `<layer name="${safe(l.name)}" src="data/layer${i}.png" x="0" y="0" opacity="${l.strength / 100}" visibility="${l.on ? "visible" : "hidden"}" composite-op="${op(l.blend)}"${l.chosen ? ` selected="true"` : ""}${l.clip ? ` drawnday-clip="true"` : ""}${l.lock ? ` drawnday-lock="true"` : ""}/>`)
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<image version="0.0.3" w="${wide}" h="${high}"><stack>\n${lines.reverse().join("\n")}\n</stack></image>\n`
    const text = t => new TextEncoder().encode(t)
    return zip([["mimetype", text("image/openraster")], ["stack.xml", text(xml)], ...layers.map((l, i) => [`data/layer${i}.png`, l.png]), ["mergedimage.png", whole], ["Thumbnails/thumbnail.png", small]])
  }

  async function read(blob) {
    const files = await unzip(blob)
    const page = new DOMParser().parseFromString(await files.get("stack.xml").text(), "text/xml").querySelector("image")
    const layers = []
    for (const e of page.querySelectorAll("layer")) {
      const say = (name, other) => e.getAttribute(name) ?? other
      layers.unshift({
        name: say("name", "Layer"), on: say("visibility") !== "hidden", strength: Math.round(say("opacity", 1) * 100), blend: mode(say("composite-op", "svg:src-over")),
        clip: say("drawnday-clip") === "true", lock: say("drawnday-lock") === "true", chosen: say("selected") === "true",
        x: Number(say("x", 0)), y: Number(say("y", 0)), image: await createImageBitmap(files.get(say("src"))),
      })
    }
    return { wide: Number(page.getAttribute("w")), high: Number(page.getAttribute("h")), layers }
  }

  return { write, read, zip, unzip, crc }
})()
