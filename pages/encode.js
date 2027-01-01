// Turns pictures into files, in a worker. On the page itself the browser waits for an idle
// moment with this, which was 7 seconds after a touch.
"use strict"
importScripts("ora.js")

async function file(image, type, quality, most = Infinity) {
  const s = Math.min(1, most / Math.max(image.width, image.height))
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(image.width * s)), Math.max(1, Math.round(image.height * s)))
  canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas.convertToBlob({ type, quality })
}
const bytes = async blob => new Uint8Array(await blob.arrayBuffer())

// With `layers`, which have their PNG already, a file with all of them comes back too.
onmessage = async ({ data: { id, image, type, quality, layers } }) => {
  try {
    const blob = await file(image, type, quality)
    let whole
    if (layers) {
      for (const l of layers) l.png = await bytes(l.png)
      const png = type === "image/png" ? blob : await file(image, "image/png")
      whole = ora.write(image.width, image.height, layers, await bytes(png), await bytes(await file(image, "image/png", undefined, 256)))
    }
    image.close()
    postMessage({ id, blob, whole })
  } catch (error) {
    postMessage({ id, trouble: error.message })
  }
}
