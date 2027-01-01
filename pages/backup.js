// The file of a backup: a zip file with the pictures as they are, so any computer opens it. It is
// written and read one picture at a time, because a diary of some years is larger than a phone's
// memory. Beyond 4 GB or 65,535 files it uses the larger numbers that the format has for that.
"use strict"

const backup = (() => {
  const FULL = 0xffffffff, MANY = 0xffff
  const broken = () => new Error("This file is damaged, or no backup of Drawnday.")

  // numbers([bytes, value], ...), the lowest byte first
  function numbers(...all) {
    const view = new DataView(new ArrayBuffer(all.reduce((n, [size]) => n + size, 0)))
    let at = 0
    for (const [size, value] of all) {
      if (size === 2) view.setUint16(at, value, true)
      else if (size === 4) view.setUint32(at, value, true)
      else view.setBigUint64(at, BigInt(value), true)
      at += size
    }
    return view
  }

  // `files`: [name, () => Blob]. `add` takes a Blob and is waited for; `tell` hears how far it is.
  async function write(files, add, tell, now = new Date()) {
    const time = now.getHours() << 11 | now.getMinutes() << 5 | now.getSeconds() >> 1
    const date = now.getFullYear() - 1980 << 9 | now.getMonth() + 1 << 5 | now.getDate()
    const list = []
    let at = 0, listed = 0
    for (const [i, [name, get]] of files.entries()) {
      const blob = await get(), letters = new TextEncoder().encode(name), sum = ora.crc(new Uint8Array(await blob.arrayBuffer()))
      const same = [[2, 0], [2, 0], [2, time], [2, date], [4, sum], [4, blob.size], [4, blob.size], [2, letters.length]]
      await add(new Blob([numbers([4, 0x04034b50], [2, 20], ...same, [2, 0]), letters, blob]))
      const far = at >= FULL ? numbers([2, 1], [2, 8], [8, at]) : new Uint8Array(0)
      const line = new Blob([numbers([4, 0x02014b50], [2, 45], [2, far.byteLength ? 45 : 20], ...same, [2, far.byteLength], [2, 0], [2, 0], [2, 0], [4, 0], [4, Math.min(at, FULL)]), letters, far])
      list.push(line)
      listed += line.size
      at += 30 + letters.length + blob.size
      await tell((i + 1) / files.length)
    }
    const n = files.length, end = [...list]
    if (n >= MANY || at >= FULL || listed >= FULL) {
      end.push(numbers([4, 0x06064b50], [8, 44], [2, 45], [2, 45], [4, 0], [4, 0], [8, n], [8, n], [8, listed], [8, at]), numbers([4, 0x07064b50], [4, 0], [8, at + listed], [4, 1]))
    }
    end.push(numbers([4, 0x06054b50], [2, 0], [2, 0], [2, Math.min(n, MANY)], [2, Math.min(n, MANY)], [4, Math.min(listed, FULL)], [4, Math.min(at, FULL)], [2, 0]))
    await add(new Blob(end))
  }

  const part = async (blob, from, size) => {
    if (from < 0 || from + size > blob.size) throw broken()
    return new DataView(await blob.slice(from, from + size).arrayBuffer())
  }
  const large = (view, at) => Number(view.getBigUint64(at, true))

  // What is in the file, by name: {way, packed, size, sum, from}. Of the pictures nothing is read yet.
  async function read(blob) {
    const size = Math.min(blob.size, 65557), tail = await part(blob, blob.size - size, size)
    let end = size - 22
    while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end--
    if (end < 0) throw broken()
    let n = tail.getUint16(end + 10, true), listed = tail.getUint32(end + 12, true), at = tail.getUint32(end + 16, true)
    if ((n === MANY || listed === FULL || at === FULL) && end >= 20 && tail.getUint32(end - 20, true) === 0x07064b50) {
      const more = await part(blob, large(tail, end - 12), 56)
      if (more.getUint32(0, true) !== 0x06064b50) throw broken()
      n = large(more, 32)
      listed = large(more, 40)
      at = large(more, 48)
    }
    const list = await part(blob, at, listed), files = new Map()
    try {
      for (let p = 0; n > 0; n--) {
        if (list.getUint32(p, true) !== 0x02014b50) throw broken()
        const letters = list.getUint16(p + 28, true), extra = list.getUint16(p + 30, true)
        const one = { way: list.getUint16(p + 10, true), sum: list.getUint32(p + 16, true), packed: list.getUint32(p + 20, true), size: list.getUint32(p + 24, true), from: list.getUint32(p + 42, true) }
        // The larger numbers stand in the order of the small ones, and only those that did not fit.
        for (let e = p + 46 + letters, stop = e + extra; e + 4 <= stop; e += 4 + list.getUint16(e + 2, true)) {
          if (list.getUint16(e, true) !== 1) continue
          let q = e + 4
          for (const name of ["size", "packed", "from"]) if (one[name] === FULL) {
            one[name] = large(list, q)
            q += 8
          }
        }
        files.set(new TextDecoder().decode(new Uint8Array(list.buffer, p + 46, letters)), one)
        p += 46 + letters + extra + list.getUint16(p + 32, true)
      }
    } catch {
      throw broken()
    }
    return files
  }

  // One file out of it as a Blob, or none when it is not what it was.
  async function take(blob, one) {
    try {
      const head = await part(blob, one.from, 30), from = one.from + 30 + head.getUint16(26, true) + head.getUint16(28, true)
      if (head.getUint32(0, true) !== 0x04034b50 || from + one.packed > blob.size || one.size > 1e9) return null
      let out = blob.slice(from, from + one.packed)
      // Somebody may have unpacked it and packed it again.
      if (one.way === 8) {
        const parts = []
        let n = 0
        for await (const piece of out.stream().pipeThrough(new DecompressionStream("deflate-raw"))) {
          if ((n += piece.length) > one.size) return null
          parts.push(piece)
        }
        out = new Blob(parts)
      } else if (one.way !== 0) return null
      return out.size === one.size && ora.crc(new Uint8Array(await out.arrayBuffer())) === one.sum ? out : null
    } catch {
      return null
    }
  }

  return { write, read, take, broken }
})()
