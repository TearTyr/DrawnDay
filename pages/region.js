// Finds the dots around one dot that look like it, for the bucket and the wand; in a worker, as
// a large sheet takes a moment. What comes back is a mask: a picture that only has strength.
"use strict"

// `data` has four numbers for each dot. `edge` (0 to 255) is how different a neighbor may be.
// With `gap`, an opening in a line that is narrower than twice that many dots counts as closed.
// The answer: 1 for each dot that was found.
function region(data, wide, high, x, y, edge, gap) {
  const n = wide * high, wall = new Uint8Array(n), at = (y * wide + x) * 4
  // As strong as they are seen, so that the color of a dot that is nearly clear does not count.
  const a0 = data[at + 3], r0 = data[at] * a0 / 255, g0 = data[at + 1] * a0 / 255, b0 = data[at + 2] * a0 / 255
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const a = data[p + 3], s = a / 255
    if (Math.abs(a - a0) > edge || Math.abs(data[p] * s - r0) > edge || Math.abs(data[p + 1] * s - g0) > edge || Math.abs(data[p + 2] * s - b0) > edge) wall[i] = 1
  }
  const thick = gap ? grown(wall, wide, high, gap) : wall
  // A dot nearer to a line than the gap: there is no room to close anything.
  if (thick[y * wide + x]) return gap ? region(data, wide, high, x, y, edge, 0) : new Uint8Array(n)
  const found = flood(thick, wide, high, x, y)
  return gap ? back_to(found, wall, wide, high, gap) : found
}

// Every dot that has a marked one within `by` to each side.
function grown(marks, wide, high, by) {
  const along = new Uint8Array(marks.length), out = new Uint8Array(marks.length)
  const run = (from, to, start, step, count) => {
    let last = -Infinity
    for (let i = 0; i < count; i++) {
      if (from[start + i * step]) last = i
      if (i - last <= by) to[start + i * step] = 1
    }
    last = Infinity
    for (let i = count - 1; i >= 0; i--) {
      if (from[start + i * step]) last = i
      if (last - i <= by) to[start + i * step] = 1
    }
  }
  for (let y = 0; y < high; y++) run(marks, along, y * wide, 1, wide)
  for (let x = 0; x < wide; x++) run(along, out, x, wide, high)
  return out
}

// Line by line, which needs a much shorter list than dot by dot.
function flood(wall, wide, high, x, y) {
  const out = new Uint8Array(wall.length), open = [y * wide + x]
  while (open.length) {
    const i = open.pop()
    if (out[i] || wall[i]) continue
    const start = i - i % wide, end = start + wide
    let a = i, b = i + 1
    while (a > start && !wall[a - 1] && !out[a - 1]) a--
    while (b < end && !wall[b] && !out[b]) b++
    for (let k = a; k < b; k++) out[k] = 1
    for (const d of [-wide, wide]) {
      if (start + d < 0 || start + d >= wall.length) continue
      for (let k = a + d, free = false; k < b + d; k++) {
        const now = !wall[k] && !out[k]
        if (now && !free) open.push(k)
        free = now
      }
    }
  }
  return out
}

// From the thinner shape back to the lines themselves, step by step, so that it goes around a
// line and never through it.
function back_to(found, wall, wide, high, steps) {
  let edge = []
  for (let i = 0; i < found.length; i++) if (found[i]) edge.push(i)
  for (let s = 0; s < steps; s++) {
    const next = []
    for (const i of edge) {
      const x = i % wide, y = (i - x) / wide
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const u = x + dx, v = y + dy, k = v * wide + u
        if (u < 0 || v < 0 || u >= wide || v >= high || found[k] || wall[k]) continue
        // Not between two dots of a slanting line.
        if (dx && dy && wall[y * wide + u] && wall[v * wide + x]) continue
        found[k] = 1
        next.push(k)
      }
    }
    edge = next
  }
  return found
}

// The mask reaches one dot under the line and ends softly, so that no light seam stays.
function mask(found, wide, high) {
  let left = wide, top = high, right = -1, low = -1
  for (let y = 0, i = 0; y < high; y++) for (let x = 0; x < wide; x++, i++) if (found[i]) {
    if (x < left) left = x
    if (x > right) right = x
    if (y < top) top = y
    low = y
  }
  if (right < 0) return null
  left = Math.max(0, left - 2)
  top = Math.max(0, top - 2)
  right = Math.min(wide, right + 3)
  low = Math.min(high, low + 3)
  const more = grown(found, wide, high, 1), out = new ImageData(right - left, low - top)
  for (let y = top, p = 3; y < low; y++) for (let x = left; x < right; x++, p += 4) {
    const i = y * wide + x
    if (more[i]) out.data[p] = 255
    else {
      let n = 0
      for (let v = Math.max(0, y - 1); v <= Math.min(high - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(wide - 1, x + 1); u++) n += more[v * wide + u]
      out.data[p] = n * 28
    }
  }
  return { out, box: [left, top, right - left, low - top] }
}

onmessage = async ({ data: { id, image, x, y, edge, gap } }) => {
  try {
    const { width, height } = image, pen = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true })
    pen.drawImage(image, 0, 0)
    image.close()
    const found = mask(region(pen.getImageData(0, 0, width, height).data, width, height, x, y, edge, gap), width, height)
    postMessage({ id, box: found?.box, mask: found && await createImageBitmap(found.out) })
  } catch (error) {
    postMessage({ id, trouble: error.message })
  }
}
