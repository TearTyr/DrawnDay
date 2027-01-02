// What the program cannot do by itself: it lends the camera, the files, the reminders, the sheet
// of the studio and the photo. Every event goes to the program (screens.kv), which answers with
// a frame for the painter and with wishes, such as "camera". No screen is made here.
"use strict"

const VERSION = "0.1.0"         // the build writes the real one here (.github/workflows/apk.yml)

const two = n => String(n).padStart(2, "0")
const dark = matchMedia("(prefers-color-scheme: dark)")

// How much larger the user wants letters, set in Android and seen in how high a line is here.
const ruler = document.createElement("span")
ruler.textContent = "x"
Object.assign(ruler.style, { position: "fixed", visibility: "hidden", font: "100px/1 sans-serif" })
document.body.append(ruler)

// Events go one after another. Of a finger that slides, only the newest counts.
let line = [], busy = false, asked = null, settled = Promise.resolve(), again, has_back = false, started = false
function tell(event) {
  // The phone may say its size before anything is there.
  if (event.do === "start") started = true
  if (!started) return Promise.resolve()
  const last = line.at(-1)
  if (last && last.do === event.do && ["slide", "input", "tick", "size", "busy"].includes(event.do) && last.id === event.id) {
    if (last.first) event.first = true
    line.pop()
    if (answers.has(last)) answers.set(event, answers.get(last))
  }
  line.push(event)
  if (!busy) settled = go()
  return settled
}
// Is something on its way that may change the tool? A stroke that begins now waits for its answer,
// and not for what is touched after the stroke.
const answers = new WeakMap()
function choosing() {
  const event = [asked, ...line].findLast(e => ["press", "slide", "input", "brushes"].includes(e?.do))
  if (!event) return null
  if (!answers.has(event)) {
    const answer = {}
    answer.come = new Promise(done => { answer.done = done })
    answers.set(event, answer)
  }
  return answers.get(event).come
}

async function go() {
  busy = true
  while (line.length) {
    const event = asked = line.shift(), d = new Date(), next = new Date(d)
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
    answers.get(event)?.done()
    asked = null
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

// --- brushes ---

// The same picture is kept once, however many brushes have it.
async function keep_mask(blob) {
  if (!blob) return ""
  const sum = new Uint8Array(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()))
  const name = "tip-" + [...sum.slice(0, 12)].map(b => b.toString(16).padStart(2, "0")).join("") + ".png"
  await kravo.save(name, blob)
  return name
}

const brush_files = document.createElement("input")
Object.assign(brush_files, { type: "file", multiple: true, hidden: true, id: "brushes" })
brush_files.onchange = async () => {
  const files = [...brush_files.files]
  brush_files.value = ""
  for (const file of files) {
    try {
      const { folder, list } = await brushes.read(file, async blob => {
        await kravo.save("brush-in.sut", blob)
        return kravo.ask({ what: "clip" })
      })
      const add = []
      for (const b of list) if (!b.wrong) add.push({ ...b, tip: await keep_mask(b.tip), grain: await keep_mask(b.grain) })
      await tell({ do: "brushes", folder, add, wrong: list.filter(b => b.wrong) })
    } catch (error) {
      await tell({ do: "trouble", words: `${file.name}: ${error.message}` })
    }
  }
}
document.body.append(brush_files)

async function share_brushes({ list, folder }) {
  const picture = async name => name ? (await fetch("/saved/" + name)).blob() : null
  const whole = await Promise.all(list.map(async b => ({ ...b, tip: await picture(b.tip), grain: await picture(b.grain), names: b })))
  // Infinite Painter shows a stroke of 512 by 128 points.
  const [name, file] = await brushes.write(whole, folder, async b => (await studio.preview(b.names, 512, 128, "#000000", null)).convertToBlob({ type: "image/png" }))
  await kravo.share(name, file)
}

// --- copies outside of the app ---

const loaded = async name => {
  const answer = await fetch("/saved/" + name)
  if (!answer.ok) throw new Error(`${name} cannot be read`)
  return answer.blob()
}

// One drawing, where the user wants it.
async function copy_out(name) {
  const blob = await loaded(name)
  const types = { jpg: "image/jpeg", ora: "image/openraster" }
  if (await kravo.save_as("Drawnday " + name, types[name.split(".").at(-1)], add => add(blob))) await tell({ do: "copied" })
}

// Says how far a long work is, but not for every picture.
function teller(words) {
  let last = 0
  return async part => {
    if (Date.now() - last < 250) return
    last = Date.now()
    await tell({ do: "busy", words, part })
  }
}

async function make_backup() {
  const { files, texts, drawings } = await kravo.ask({ what: "backup" }), d = new Date()
  const done = await kravo.save_as(`Drawnday ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}.zip`, "application/zip", async add => {
    const say = teller("Writing the backup")
    await say(0)
    await backup.write([...texts.map(([name, words]) => [name, async () => new Blob([words])]), ...files.map(name => ["saved/" + name, () => loaded(name)])], add, say)
  })
  if (done) await tell({ do: "backed_up", drawings })
}

const backup_file = document.createElement("input")
Object.assign(backup_file, { type: "file", hidden: true, id: "backup" })
backup_file.onchange = async () => {
  const file = backup_file.files[0]
  backup_file.value = ""
  if (!file) return
  try {
    const say = teller("Bringing your drawings back")
    await say(0)
    const all = await backup.read(file)
    // It may have been packed anew, inside of a folder.
    const at = [...all.keys()].find(name => /(^|\/)diary\.json$/.test(name))
    if (at === undefined) throw backup.broken()
    const folder = at.slice(0, -"diary.json".length)
    const words = async name => all.has(folder + name) ? (await backup.take(file, all.get(folder + name)))?.text() : "[]"
    const diary = await words("diary.json"), brushes = await words("brushes.json") ?? "[]"
    if (diary === undefined) throw backup.broken()
    const inside = folder + "saved/", names = [...all.keys()].filter(name => name.startsWith(inside)).map(name => name.slice(inside.length))
    const missing = await kravo.ask({ what: "missing", names, diary })
    let damaged = 0
    for (const [i, name] of missing.entries()) {
      const blob = await backup.take(file, all.get(inside + name))
      if (blob) await kravo.save(name, blob)
      else damaged++
      await say((i + 1) / missing.length)
    }
    await tell({ do: "restored", diary, brushes, damaged })
  } catch (error) {
    trouble(error)
  }
}
document.body.append(backup_file)

// Asks at each start, and when the app comes back after an hour or more, whether a newer
// version is there; without a network nothing happens.
let looked_at = 0
async function look_for_newer() {
  if (Date.now() - looked_at < 3600000) return
  looked_at = Date.now()
  const answer = await fetch("/newest.json")
  if (!answer.ok) return
  const { version, link, news } = await answer.json(), parts = v => String(v).split(".").map(Number)
  const [a, b] = [parts(version), parts(VERSION)], i = a.findIndex((n, i) => n !== b[i])
  if (/^\d+\.\d+\.\d+$/.test(version) && i >= 0 && a[i] > b[i] && link.startsWith("https://github.com/TearTyr/")) {
    await tell({ do: "newer", version, link, news: (Array.isArray(news) ? news : []).slice(0, 8).map(words => String(words).slice(0, 200)) })
  }
}

const WISHES = {
  brush_import: () => brush_files.click(),
  brush_share: share_brushes,
  backup: make_backup,
  restore: () => backup_file.click(),
  copy_out,
  // A link to somewhere else opens in the browser, which loads the file; Android asks before it installs.
  browse: link => { location.href = link },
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
  flip: way => studio.flip(way),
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
studio.wait_for(choosing)

// --- the start ---

addEventListener("reminder", () => { if (kravo.opened_by() === "best") tell({ do: "opened" }) })
addEventListener("resize", () => tell({ do: "size" }))
dark.addEventListener("change", () => tell({ do: "size" }))
// A new day may have begun while the app was away.
document.addEventListener("visibilitychange", () => { 
  if (document.hidden) return
  tell({ do: "tick" })
  look_for_newer().catch(() => {})
})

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
  await tell({ do: "start", opened: kravo.opened_by(), old, version: VERSION })
  look_for_newer().catch(() => {})
  for (const name of ["timer", "draft", "reminded"]) localStorage.removeItem(name)
}).catch(error => {
  // Without a picture there is at least a word.
  document.body.append(error.message)
  console.error(error.message)
})
