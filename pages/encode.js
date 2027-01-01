// Turns pictures into files, in a worker. On the page itself the browser waits for an idle
// moment with this, which was 7 seconds after a touch.
"use strict"
onmessage = async ({ data: { id, image, type, quality } }) => {
  try {
    const canvas = new OffscreenCanvas(image.width, image.height)
    canvas.getContext("2d").drawImage(image, 0, 0)
    image.close()
    postMessage({ id, blob: await canvas.convertToBlob({ type, quality }) })
  } catch (error) {
    postMessage({ id, trouble: error.message })
  }
}
