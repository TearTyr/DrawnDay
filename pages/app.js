// What the program cannot do by itself: it lends the camera, the files, the reminders, the sheet
// of the studio and the photo. Every event goes to the program (screens.kv), which answers with
// a frame for the painter and with wishes, such as "camera". No screen is made here.
"use strict"

const two = n => String(n).padStart(2, "0")
const dark = matchMedia("(prefers-color-scheme: dark)")

// How much larger the user wants letters, set in Android and seen in how high a line is here.
const ruler = document.createElement("span")
ruler.textContent = "x"
Object.assign(ruler.style, { position: "fixed", visibility: "hidden", font: "100px/1 sans-serif" })
document.body.append(ruler)

// Events go one after another. Of a finger that slides, only the newest counts.
let line = [], busy = false, again, has_back = false, started = false
function tell(event) {
  // The phone may say its size before anything is there.
  if (event.do === "start") started = true
  if (!started) return Promise.resolve()
  const last = line.at(-1)
  if (last && last.do === event.do && ["slide", "input", "tick", "size"].includes(event.do) && last.id === event.id) {
    if (last.first) event.first = true
    line.pop()
  }
  line.push(event)
  return go()
}

async function go() {
  if (busy) return
  busy = true
  while (line.length) {
    const event = line.shift(), d = new Date(), next = new Date(d)
    next.setHours(24, 0, 0, 0)
    try {
      show(await kravo.ask({
        what: "screen", ...event, wide: innerWidth, high: innerHeight, text: Math.min(1.6, Math.max(0.8, parseFloat(getComputedStyle(ruler).fontSize) / 100)),
        dark: dark.matches, today: `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`,
        time: d.getTime(), tomorrow: next.getTime(), may_notify: kravo.may_notify(),
      }))
    } catch (error) {
      trouble(error, event)
    }
  }
  busy = false
}

function trouble(error, from) {
  console.error(error.stack)
  if (from?.do !== "trouble") tell({ do: "trouble", words: error.message })
}

const places = { desk: [studio.desk, studio], photo: [crop.canvas, crop] }
function show(frame) {
  document.body.style.background = frame.ground
  painter.below.style.background = frame.desk
  if (frame.pen) studio.take(frame.pen)
  for (const name in places) {
    const hole = frame.holes.find(h => h.key === name), [thing, owner] = places[name]
    clearTimeout(thing.goes)
    if (!hole) {
      // It stays below until the page over it has gone.
      if (thing.parentNode) thing.goes = setTimeout(() => {
        thing.parentNode?.remove()
        thing.remove()
      }, 400)
      continue
    }
    if (!thing.parentNode) painter.below.append(document.createElement("div"))
    const box = thing.parentNode ?? painter.below.lastChild
    if (!thing.parentNode) box.append(thing)
    const [x, y, w, h] = hole.box
    Object.assign(box.style, { position: "absolute", overflow: "hidden", left: x + "px", top: y + "px", width: w + "px", height: h + "px" })
    owner.place(hole.box)
  }
  painter.take(frame)
  for (const [wish, value] of frame.wishes) Promise.resolve().then(() => WISHES[wish](value)).catch(trouble)
  clearTimeout(again)
  if (frame.again) again = setTimeout(() => tell({ do: "tick" }), frame.again)
  back(frame.back)
}

// Android's "back" goes to the program while there is somewhere to go back to.
let ignore = false
function back(wanted) {
  if (wanted && !has_back) history.pushState("inside", "")
  if (!wanted && has_back) {
    ignore = true
    history.back()
  }
  has_back = wanted
}
addEventListener("popstate", () => {
  if (ignore) {
    ignore = false
    return
  }
  has_back = false
  tell({ do: "back" })
})

// --- what the program can wish for ---

async function keep(blob, layers) {
  const d = new Date(), name = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${Date.now()}.jpg`
  // First the layers: when the picture is there, the drawing is whole.
  if (layers) await kravo.save(name.replace("jpg", "ora"), layers)
  await kravo.save(name, blob)
  await tell({ do: "kept", name })
}

function chooser(way, camera) {
  const input = document.createElement("input")
  Object.assign(input, { type: "file", accept: "image/*", id: way })
  if (camera) input.setAttribute("capture", "environment")
  input.hidden = true
  input.onchange = async () => {
    const file = input.files[0]
    input.value = ""
    if (!file) return
    try {
      await tell({ do: "photo", way, ...await crop.begin(file) })
    } catch (error) {
      trouble(error)
    }
  }
  document.body.append(input)
  return () => input.click()
}

const WISHES = {
  camera: chooser("photo", true),
  file: chooser("file", false),
  photo_turn: () => crop.turn(),
  photo_whole: () => crop.whole(),
  photo_stop: () => crop.stop(),
  photo_keep: async clean => keep(await crop.keep(clean)),
  studio: sheet => studio.open(sheet, painter.rest()),
  layer: change => studio.change(change),
  studio_stop: async () => tell({ do: "studio", closed: true, draft: await studio.stop() }),
  studio_keep: async () => keep(...await studio.keep()),
  undo: () => studio.undo(),
  redo: () => studio.redo(),
  fit: () => studio.fit(),
  mirror: () => studio.mirror(),
  dropper: () => studio.dropper(),
  remind: ([id, reminder]) => kravo.remind(id, reminder),
  forget: id => kravo.forget(id),
  try: async reminder => {
    const send = () => kravo.remind("try", { ...reminder, at: Date.now() + 1000 })
    const allowed = kravo.may_notify()
    send()
    if (allowed) return
    // Android asks now. What comes before the answer is lost, so it is sent again after a yes.
    for (let i = 0; i < 120; i++) {
      await new Promise(done => setTimeout(done, 500))
      if (kravo.may_notify()) {
        send()
        tell({ do: "tick" })
        return
      }
    }
  },
}
studio.listen(more => tell(more.trouble ? { do: "trouble", words: more.trouble } : { do: "studio", ...more }))
painter.listen(tell)
painter.lend(src => studio.small(src))

// --- the start ---

addEventListener("reminder", () => { if (kravo.opened_by() === "best") tell({ do: "opened" }) })
addEventListener("resize", () => tell({ do: "size" }))
dark.addEventListener("change", () => tell({ do: "size" }))
// A new day may have begun while the app was away.
document.addEventListener("visibilitychange", () => { if (!document.hidden) tell({ do: "tick" }) })

// What older versions kept in the page moves into the diary, once.
function older() {
  const old = {}
  if (localStorage.timer) old.timer = Number(localStorage.timer)
  if (localStorage.draft) old.draft = "draft.png"
  if (localStorage.length) old.welcomed = true
  return old
}
painter.open().then(async () => {
  const old = older()
  await tell({ do: "start", opened: kravo.opened_by(), old })
  for (const name of ["timer", "draft", "reminded"]) localStorage.removeItem(name)
}).catch(error => {
  // Without a picture there is at least a word.
  document.body.append(error.message)
  console.error(error.message)
})
