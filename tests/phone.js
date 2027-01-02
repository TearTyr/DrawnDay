// A stand-in for the phone: the pages in a browser, with the real program behind them.
//   node tests/phone.js ./diary-program PICTURES    [looks, layers, brushes, tools or backup]   (needs Node and Playwright)
// It walks through the app as a person would, and leaves pictures of each page.
"use strict"
const { chromium } = require("playwright")
const http = require("http"), fs = require("fs"), os = require("os"), path = require("path")
const { spawn, spawnSync } = require("child_process")
const readline = require("readline")

const [program, shots, part = "walk"] = process.argv.slice(2)
const root = path.join(__dirname, ".."), home = fs.mkdtempSync(path.join(os.tmpdir(), "drawnday-"))
fs.mkdirSync(shots, { recursive: true })
fs.mkdirSync(path.join(home, "saved"))

// The program, as the app runs it.
const child = spawn(path.resolve(program), { cwd: home, stdio: ["pipe", "pipe", "inherit"] })
const waiting = new Map()
readline.createInterface({ input: child.stdout }).on("line", line => {
  const [word, id] = line.split(" ", 2)
  if (word !== "kravo") return console.log("program:", line)
  waiting.get(id)(line.slice(7 + id.length))
})
const ask = (id, text) => new Promise(done => {
  waiting.set(id, said => done(id + " " + said))
  // A line of the program's input is not longer than this.
  const pieces = text.match(/[^]{1,15000}/g)
  child.stdin.write(`${id} ${pieces.length}\n${pieces.join("\n")}\n`)
})

const KINDS = { ".html": "text/html", ".js": "text/javascript", ".woff2": "font/woff2", ".jpg": "image/jpeg", ".png": "image/png", ".ora": "application/octet-stream" }
const server = http.createServer(async (request, answer) => {
  const url = new URL(request.url, "http://x")
  const body = []
  for await (const part of request) body.push(part)
  const text = Buffer.concat(body).toString()
  if (url.pathname === "/ask") return answer.end(await ask(url.searchParams.get("id"), text))
  if (url.pathname === "/piece") {
    const file = path.join(home, "part")
    if (url.searchParams.get("first") === "true") fs.writeFileSync(file, "")
    fs.appendFileSync(file, Buffer.from(text, "base64"))
    return answer.end()
  }
  if (url.pathname === "/keep") {
    fs.renameSync(path.join(home, "part"), path.join(home, "saved", url.searchParams.get("name")))
    return answer.end()
  }
  // The place that the user chose for a file of theirs.
  if (url.pathname === "/put") {
    fs.appendFileSync(path.join(home, "outside"), Buffer.from(text, "base64"))
    return answer.end()
  }
  // A newer version is there only in the part about brushes, as its line takes room.
  if (url.pathname === "/newest.json") return answer.end(JSON.stringify({ version: part === "brushes" ? "9.9.9" : "0.1.0", link: "https://github.com/TearTyr/DrawnDay/releases/download/newest/Drawnday.apk", news: ["Fixed: some places could not be scrolled", "New tools in the studio"] }))
  const name = url.pathname === "/" ? "/index.html" : url.pathname
  const file = name === "/kravo.js" ? path.join(root, "kravo/android/host/kravo.js")
    : name.startsWith("/saved/") ? path.join(home, name) : path.join(root, "pages", name)
  if (!fs.existsSync(file)) {
    answer.statusCode = 404
    return answer.end()
  }
  answer.setHeader("content-type", KINDS[path.extname(file)])
  answer.end(fs.readFileSync(file))
})

// What the app gives to the page (android/host/host.kv of Kravo).
function host() {
  const now = (url, body = "") => {
    const r = new XMLHttpRequest()
    r.open("POST", url, false)
    r.send(body)
    return r.responseText
  }
  window.kravoHost = {
    ask: (id, text) => fetch("/ask?id=" + id, { method: "POST", body: text }).then(r => r.text()).then(line => kravo.answer(line)),
    add_piece: (name, piece, first) => now("/piece?first=" + first, piece),
    keep: name => now("/keep?name=" + name),
    share(name, type) {
      localStorage.shared = name + " " + type
      return ""
    },
    // The one who chooses a place: here, unless the test says not to.
    place(name, type) {
      localStorage.placed = name + " " + type
      setTimeout(() => kravo.placed(localStorage.no_place ? null : ""), 50)
    },
    put: piece => localStorage.full ? "No space left" : now("/put", piece),
    put_away(whole) {
      localStorage.whole = whole
      return ""
    },
    remind(id, text) {
      localStorage["reminder " + id] = text
      return ""
    },
    forget: id => localStorage.removeItem("reminder " + id),
    reminders: () => "{}",
    may_notify: () => !localStorage.not_allowed,
    opened_by: () => "",
  }
}

// A photo of a sheet on a wooden table, seen from the side, with a shadow over it.
function photo({ empty = false, width = 1200, height = 1600, hue = 28 }) {
  const c = document.createElement("canvas")
  c.width = width
  c.height = height
  const pen = c.getContext("2d")
  for (let y = 0; y < height; y += 4) {
    pen.fillStyle = `hsl(${hue} 42% ${34 + 7 * Math.sin(y / 23 + Math.sin(y / 71) * 3)}%)`
    pen.fillRect(0, y, width, 4)
  }
  const at = [[260, 300], [985, 230], [1080, 1290], [150, 1190]]
  const place = (u, v) => [0, 1].map(k => (at[0][k] * (1 - u) + at[1][k] * u) * (1 - v) + (at[3][k] * (1 - u) + at[2][k] * u) * v)
  pen.fillStyle = "#efeae0"
  pen.shadowColor = "#0009"
  pen.shadowBlur = 30
  pen.beginPath()
  at.forEach(p => pen.lineTo(...p))
  pen.fill()
  pen.shadowBlur = 0
  if (!empty) {
    pen.strokeStyle = "#23242a"
    pen.lineWidth = 9
    pen.lineJoin = "round"
    const line = points => {
      pen.beginPath()
      points.forEach(p => pen.lineTo(...place(...p)))
      pen.stroke()
    }
    line([[0.2, 0.75], [0.2, 0.45], [0.5, 0.22], [0.8, 0.45], [0.8, 0.75], [0.2, 0.75]])
    line([[0.15, 0.48], [0.5, 0.22], [0.85, 0.48]])
    line([[0.44, 0.75], [0.44, 0.56], [0.57, 0.56], [0.57, 0.75]])
    line(Array.from({ length: 40 }, (_, i) => [0.72 + 0.06 * Math.cos(i / 6), 0.16 + 0.05 * Math.sin(i / 6)]))
  }
  const shade = pen.createLinearGradient(0, 0, width, height)
  shade.addColorStop(0, "#0000")
  shade.addColorStop(1, "#0007")
  pen.fillStyle = shade
  pen.fillRect(0, 0, width, height)
  const grain = pen.getImageData(0, 0, width, height)
  for (let i = 0; i < grain.data.length; i++) if (i % 4 < 3) grain.data[i] += Math.random() * 18 - 9
  pen.putImageData(grain, 0, 0)
  return c.toDataURL("image/jpeg", 0.85)
}

let wrong = 0
function check(what, yes) {
  console.log(yes ? "ok" : "WRONG", what)
  if (!yes) wrong++
}

async function walk() {
  const browser = await chromium.launch()
  const phone = await browser.newContext({ viewport: { width: 407, height: 820 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, colorScheme: "dark" })
  const page = await phone.newPage()
  page.setDefaultTimeout(6000)
  page.on("pageerror", e => check("no error in the page: " + e.message, false))
  // What a part does wrong on purpose.
  let wanted = /^$/
  page.on("console", m => { if (m.type() === "error" && !wanted.test(m.text())) check("nothing complains: " + m.text(), false) })
  await page.addInitScript(host)
  await page.clock.install({ time: new Date("2027-01-04T17:00:00") })

  // The screen is one picture. What stands on it is found as a screen reader finds it, by its
  // words, and then a finger touches the place.
  // Still also means that the program owes no answer: one may move what is about to be touched.
  const still = () => page.waitForFunction(() => painter.still && !busy)
  const shot = async name => {
    await still()
    await page.screenshot({ path: path.join(shots, name + ".png") })
  }
  const button = name => page.getByRole("button", { name, exact: typeof name === "string" })
  const shows = async name => {
    await still()
    return await button(name).count() > 0
  }
  const says = async words => {
    await still()
    return await page.getByText(words, { exact: true }).count() > 0
  }
  const press = async (name, which = 0) => {
    await still()
    for (let i = 0; i < 12 && await button(name).count() <= which; i++) {
      await page.mouse.move(200, 250)
      await page.mouse.wheel(0, 250)
      await page.waitForTimeout(150)
      await still()
    }
    const box = await button(name).nth(which).boundingBox()
    // Beside the card, and not on it.
    if (name === "Close the card") await page.touchscreen.tap(box.x + 20, box.y + 90)
    else await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
    await page.waitForTimeout(80)
    await still()
  }
  const write = async (name, value) => {
    await press(name)
    // One letter after the other, as a person does it.
    if (/^\d+:/.test(value)) await page.fill("#field", value)      // the phone's clock
    else {
      await page.fill("#field", "")
      await page.keyboard.type(value, { delay: 15 })
    }
    await page.evaluate(() => document.getElementById("field").blur())
    await page.waitForTimeout(80)
    await still()
  }
  const state = () => page.evaluate(() => {
    const d = new Date(), two = n => String(n).padStart(2, "0")
    return kravo.ask({ what: "state", today: `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}` })
  })
  const until = async (what, yes) => {
    for (let i = 0; i < 60; i++) {
      if (yes(await state())) return
      await page.waitForTimeout(100)
    }
    throw new Error("It did not come: " + what)
  }
  // The sheet is drawn with the next picture of the screen, so this waits for two.
  const dot = (x, y) => page.evaluate(async ([x, y]) => {
    for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame)
    return [...studio.desk.firstChild.getContext("2d").getImageData(x, y, 1, 1).data.slice(0, 3)].join(" ")
  }, [x, y])
  const drawings = async () => Object.keys((await state()).drawings).length

  // What the hand takes in the studio.
  const take_tool = async kind => {
    if (kind === "Eraser" || kind === "Smudge") return press(kind)
    // The first touch may only put the eraser away.
    while (!await shows("Airbrush")) await press(/^Brushes, now/)
    await press(kind === "Brush" ? "Soft brush" : kind)
  }
  const take_color = async color => {
    await press(/^Color #/)
    await press("Color " + color, await button("Color " + color).count() - 1)
    await press("Close the card")
  }

  await page.goto(`http://localhost:${server.address().port}/`)
  await page.waitForTimeout(900)
  await page.screenshot({ path: path.join(shots, "0-name.png") })
  await button("Start").waitFor()
  await press("Minutes")
  await press("More")
  check("a goal in minutes", await says("20 minutes"))
  await press("Drawings")
  await shot("1-welcome")
  await press("Start")
  if (part === "brushes") {
    for (let i = 0; i < 30 && !await shows("Later"); i++) await page.waitForTimeout(100)
    check("what is new is shown", await says("New tools in the studio"))
    await shot("7-news")
    await press("Later")
  }
  check("the day", await says("Monday, 4 January"))
  check("the goal", await says("0 of 1 drawing today"))
  await shot("2-empty")
  const before = await page.evaluate(() => painter.frames)
  await page.waitForTimeout(700)
  check("nothing is drawn while nothing happens", await page.evaluate(() => painter.frames) === before)

  const take = async (more, then = "Keep") => {
    const data = await page.evaluate(photo, more), had = await drawings()
    await still()
    await page.setInputFiles("#photo", { name: "photo.jpg", mimeType: "image/jpeg", buffer: Buffer.from(data.split(",")[1], "base64") })
    await button("Whole photo").waitFor()
    await still()
    const words = await page.locator("p").first().textContent()
    if (!then) return words
    await press(then)
    if (then === "Keep") await until("the photo is kept", s => Object.keys(s.drawings).length > had)
    return words
  }
  if (part === "walk") {
  check("the sheet is found", (await take({}, "")).startsWith("Here is your sheet. Move"))
  await shot("3-photo")
  await press("Keep")
  await until("the first drawing", s => s.names.length === 1)
  const size = await page.evaluate(async name => {
    const i = new Image()
    i.src = "/saved/" + name
    await i.decode()
    const c = new OffscreenCanvas(i.width, i.height), pen = c.getContext("2d")
    pen.drawImage(i, 0, 0)
    const at = (x, y) => Math.min(...pen.getImageData(x * i.width, y * i.height, 1, 1).data.slice(0, 3))
    return [i.width / i.height, at(0.04, 0.04), at(0.96, 0.04), at(0.96, 0.96), at(0.04, 0.96), at(0.5, 0.9)]
  }, (await state()).names[0])
  check("the kept picture is the sheet, flat and white: " + size, size.slice(1).every(v => v > 225))
  check("an empty sheet is noticed", (await take({ empty: true }, "Cancel")).includes("looks empty"))
  check("goal reached", await says("1 drawing today"))

  // The studio.
  await press("Draw another one")
  const draw = async (kind, points, color) => {
    await take_tool(kind)
    if (color) await take_color(color)
    await page.mouse.move(...points[0])
    await page.mouse.down()
    for (const p of points.slice(1)) await page.mouse.move(...p, { steps: 4 })
    await page.mouse.up()
  }
  const wave = (y, far) => Array.from({ length: 30 }, (_, i) => [70 + i * 9, y + far * Math.sin(i / 3)])
  await draw("Brush", wave(430, 20), "#3b78b5")
  await draw("Brush", wave(460, 20), "#2f7d6d")
  await draw("Marker", [[90, 380], [300, 380]], "#f0c23c")
  await draw("Pencil", wave(300, 30), "#2b2622")
  await draw("Pen", [[150, 250], [200, 150], [250, 250], [150, 250]], "#b8391f")
  await draw("Eraser", [[200, 360], [200, 480]])
  await still()
  await press("Size and opacity")
  await shot("4-size")
  const slide = await button("Size").boundingBox()
  await page.touchscreen.tap(slide.x + slide.width * 0.3, slide.y + slide.height / 2)
  await page.waitForTimeout(150)
  check("the size changes", await says("28 px"))
  await press("Close the card")
  // What stands over the sheet is not in the way of a line.
  const symbol = await button("Layers").boundingBox(), middle = [symbol.x + 24, symbol.y + 24]
  const over = () => page.evaluate(([x, y]) => painter.covers(x, y), middle)
  const soon = async yes => {
    for (let i = 0; i < 40 && await over() !== yes; i++) await page.waitForTimeout(100)
    return await over() === yes
  }
  check("the symbols stand over the sheet", await over())
  await page.mouse.move(200, 300)
  await page.mouse.down()
  check("they go aside while a finger draws", await soon(false))
  await page.mouse.up()
  await press("Undo")
  check("and come back", await soon(true))
  // Two fingers move the sheet. At once after that the symbols can be pressed, and nothing is drawn through them.
  {
    const touches = await phone.newCDPSession(page), touch = (type, ...points) => touches.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) })
    const sheet = () => page.evaluate(() => studio.desk.firstChild.toDataURL()), was = await sheet()
    await touch("touchStart", [120, 300])
    await touch("touchStart", [120, 300], [260, 300])
    for (let i = 1; i < 12; i++) {
      await touch("touchMove", [120 - i, 300], [260 + i, 300])
      await page.waitForTimeout(25)
    }
    check("they go aside while the sheet is moved", !await over())
    // The tap comes in the same moment in which the last finger goes, so that no slow computer hides a wait.
    await page.evaluate(([x, y]) => {
      let many = 2
      const tap = () => {
        if (--many) return
        removeEventListener("pointerup", tap)
        for (const type of ["pointerdown", "pointerup"]) document.elementFromPoint(x, y).dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 77, pointerType: "touch", bubbles: true }))
      }
      addEventListener("pointerup", tap)
    }, middle)
    await touch("touchEnd")
    check("and can be pressed at once after that", await shows("Close the card"))
    check("and nothing is drawn through them", await sheet() === was)
    await press("Close the card")
    await press("More")
    await press("Fit to the screen")
    // The ring around the finger.
    const ring = () => page.evaluate(() => {
      const c = studio.desk.lastChild, b = c.getBoundingClientRect()
      return c.style.display === "none" ? null : [b.x + b.width / 2, b.y + b.height / 2, b.width].map(Math.round)
    })
    await touch("touchStart", [150, 300])
    check("there is no cursor", await ring() === null)
    await touch("touchEnd")
    await press("Undo")
    await press("More")
    await press("Show the cursor")
    await shot("4-cursor-switch")
    await press("Close the card")
    await touch("touchStart", [150, 300])
    await touch("touchMove", [170, 320])
    const at = await ring(), size = await page.evaluate(() => 28 * studio.desk.firstChild.getBoundingClientRect().width / 1500)
    check("the cursor is around the finger, as large as the brush: " + at, at && at[0] === 170 && at[1] === 320 && Math.abs(at[2] - size) < 1.5)
    await shot("4-cursor")
    await touch("touchEnd")
    check("and goes with it", await ring() === null)
    await press("Undo")
    check("the cursor is remembered", (await state()).phone.cursor === true)
    await press("More")
    await press("Show the cursor")
    await press("Close the card")
  }
  await shot("4-studio")
  const dark = () => page.evaluate(() => {
    const d = studio.desk.firstChild.getContext("2d").getImageData(0, 0, 1500, 2000).data
    let n = 0
    for (let i = 0; i < d.length; i += 4) if (d[i] < 200) n++
    return n
  })
  const full = await dark()
  for (let i = 0; i < 6; i++) await press("Undo")
  await page.waitForTimeout(100)
  check("everything can be undone", await dark() === 0)
  for (let i = 0; i < 6; i++) await press("Redo")
  await page.waitForTimeout(100)
  check("and done again", await dark() === full && full > 1000)
  await press(/^Color #/)
  await press("Keep this color")
  await shot("5-color")
  const wheel = await button("Color wheel").boundingBox()
  await page.touchscreen.tap(wheel.x + 11, wheel.y + wheel.height / 2)
  await page.waitForTimeout(150)
  check("the other side of the ring is the other color", await shows(/^Code: #1fb[78]b8$/))
  await press("Close the card")
  while (!await shows("Airbrush")) await press(/^Brushes, now/)
  await shot("5-brushes")
  await press("Close the card")
  await page.goBack()
  await until("the draft is kept", s => s.phone.draft !== "")
  check("back leaves the studio, and the draft waits", await shows("Continue drawing"))
  await shot("6-draft")
  await press("New sheet")
  check("a draft is not dropped at once", await shows("Drop the old one?"))
  await press("Continue drawing")
  await page.waitForTimeout(300)
  check("the draft is there again", Math.abs(await dark() - full) < full / 50)
  check("and is seen", await page.evaluate(() => studio.desk.firstChild.getBoundingClientRect().width > 300))

  await press("Keep")
  await until("two drawings", s => s.names.length === 2)
  await shot("7-home")

  // The clock.
  await press("Start the clock")
  await page.clock.fastForward("12:00")
  await page.waitForTimeout(1200)
  check("the clock runs", await page.getByText(/^12:0\d$/).count() === 1)
  await shot("8-clock")
  await press("Stop the clock")
  check("the minutes are kept", (await state()).phone.timer === 0)

  // More days, and the rounds.
  const day = async date => {
    await page.clock.setSystemTime(new Date(date + "T18:00:00"))
    await page.reload()
    await button("Home").waitFor()
    await still()
  }
  for (const [date, hue] of [["2027-01-05", 200], ["2027-01-07", 100], ["2027-01-09", 340]]) {
    await day(date)
    await take({ hue })
  }
  check("a round for Monday is open", await shows("Best of Monday, 4 January: choose it"))
  await press("Best of Monday, 4 January: choose it")
  await shot("9-round")
  await press("This one", 1)
  check("and then it is not", !await shows("Best of Monday, 4 January: choose it"))
  await press("Diary")
  check("the month", await says("January 2027"))
  await shot("a-month")
  await press("Monday, 4 January, 2 drawings")
  check("a day with more leads to its week", await says("4 to 10 January"))
  await shot("b-week")
  await day("2027-01-12")
  await take({ hue: 260 })
  await press(/^Best of 4 to 10/)
  check("the winners of the days compete", await button("This one").count() === 4)
  await press("This one")
  await press("Diary")
  await press("Week")
  await press("The week before")
  await shot("c-week")
  await press("Month")
  await press("The month before")
  check("no month before the first one", !await says("December 2026"))
  await day("2027-07-02")
  await take({ hue: 60 })
  check("the month and nothing else is open", (await state()).open.map(r => r.kind).join() === "month")
  await press(/^Best of /)
  await press("This one")
  await press("Diary")
  await press("Best")
  check("the best so far", await says("The best so far"))
  await shot("d-best")
  await press("Choose from 2")
  await shot("e-half")
  check("the best of the half-year competes again", await button("This one").count() === 2)
  await press("Later")
  await press("Home")
  await press("Drawing of Friday, 2 July")
  await press("4 stars")
  await write(/^Words:/, "The house on the hill")
  await shot("f-one")
  const d = Object.values((await state()).drawings).at(-1)
  check("stars and words are kept", d.stars === 4 && d.words === "The house on the hill")
  await press("Done")

  await press("Settings")
  await press("A drawing on 5 days of the week")
  await write(/^How many/, "3")
  check("the goals are kept", JSON.stringify((await state()).goal) === '{"kind":"drawings","many":3,"days":5}')
  await write(/^How many/, "1")
  await press("Remind me to draw")
  await write(/^Remind me at/, "19:30")
  await shot("g-settings")
  const reminder = await page.evaluate(() => JSON.parse(localStorage["reminder draw"]))
  check("who has drawn today is reminded tomorrow", reminder.hour === 19 && reminder.minute === 30 && reminder.from === new Date("2027-07-03T00:00:00").getTime())
  // The first one waits until the user has allowed it.
  await page.evaluate(() => { localStorage.not_allowed = "yes" })
  await press("Send one now")
  await page.evaluate(() => {
    localStorage.removeItem("reminder try")
    localStorage.removeItem("not_allowed")
  })
  await page.clock.runFor(1000)
  check("the trial comes after the permission", await page.evaluate(() => "reminder try" in localStorage))
  await page.goBack()
  await page.waitForTimeout(300)
  check("back leads home", await shows(/^Draw another one/))

  }
  if (part === "layers") {
  await press("Start drawing")
  await page.waitForTimeout(500)
  const at = [350, 1700]
  // Lines through this point of the sheet, wherever that is on the screen now.
  const through = async (kind, color, ...ways) => {
    await take_tool(kind)
    if (color) await take_color(color)
    for (const [x, y] of ways) {
      const [mx, my] = await page.evaluate(([x, y]) => { const b = studio.desk.firstChild.getBoundingClientRect(); return [b.x + x / 1500 * b.width, b.y + y / 2000 * b.height] }, at)
      await page.mouse.move(mx - x, my - y)
      await page.mouse.down()
      await page.mouse.move(mx + x, my + y, { steps: 8 })
      await page.mouse.up()
    }
    await page.waitForTimeout(600)
  }
  await press("Layers")
  await press("Add a layer")
  check("a layer more", await shows(/^Layer 2: Normal$/))
  await through("Pen", "#f0c23c", [30, 0])
  const yellow = await dot(...at)
  await press("Layers")
  await press("Hide Layer 2")
  check("a hidden layer is not seen: " + yellow, await dot(...at) === "255 253 248" && yellow !== "255 253 248")
  await press("Show Layer 2")
  await press("Add a layer")
  await press("Clip to the layer below")
  await through("Pen", "#3b78b5", [0, 30], [20, 20], [20, 0])
  const over_paper = await dot(350, 1780)
  check("what is over a layer is cut by it: " + over_paper, over_paper === "255 253 248" && await dot(...at) !== yellow)
  await press("Layers")
  await page.waitForTimeout(300)
  await shot("5-layers")
  await press(/^Blend: Normal/)
  await shot("5-blends")
  await press("Multiply")
  check("the blend is kept", await shows(/^Layer 3: Multiply, clipped$/))
  const three = await dot(...at)
  await press("Merge the layer")
  check("two become one, and look the same: " + three, await shows(/^Layer 2: Normal$/) && !await shows(/^Layer 3/) && await dot(...at) === three)
  await press("Undo")
  check("and are two again", await shows(/^Layer 3: Multiply, clipped$/))
  await press("Close the card")
  await page.goBack()
  await until("a draft with layers", s => s.phone.draft !== "")
  await page.waitForTimeout(300)
  const files = fs.readdirSync(path.join(home, "saved")).filter(f => f.startsWith("draft"))
  check("one draft is kept, with its layers: " + files, files.length === 2 && files.some(f => f.endsWith(".ora")))
  fs.copyFileSync(path.join(home, "saved", files.find(f => f.endsWith(".ora"))), path.join(shots, "draft.ora"))
  await press("Continue drawing")
  await page.waitForTimeout(500)
  await press("Layers")
  check("the layers are there again", await shows(/^Layer 3: Multiply, clipped$/) && await shows(/^Layer 1: Normal$/) && await dot(...at) === three)
  await press("Keep")
  await until("the drawing", s => s.names.length === 1)
  check("the draft is gone, and the drawing has its layers", fs.readdirSync(path.join(home, "saved")).map(f => f.split(".")[1]).sort().join(" ") === "jpg ora")
  await press(/^Drawing of/)
  await press("Draw on a copy of it")
  await page.waitForTimeout(500)
  await press("Layers")
  check("a finished drawing opens with its layers", await shows(/^Layer 3: Multiply, clipped$/) && await dot(...at) === three)
  await press("Close")
  // A sheet of another size.
  await press("New sheet")
  await shot("5-sheets")
  await press("Full HD, 1920 by 1080")
  await page.waitForTimeout(500)
  check("a sheet of another size", await page.evaluate(() => { const c = studio.desk.firstChild; return c.width === 1920 && c.height === 1080 }))
  await shot("5-lying")
  await press("Close")
  }
  if (part === "tools") {
  await press("Start drawing")
  await page.waitForTimeout(500)
  const use = async name => {
    await press("Tools")
    await press(name)
  }
  // From one point of the sheet over others, wherever they are on the screen now.
  const on_screen = ([x, y]) => page.evaluate(([x, y]) => { const b = studio.desk.firstChild.getBoundingClientRect(); return [b.x + x / 1500 * b.width, b.y + y / 2000 * b.height] }, [x, y])
  const pull = async (...ways) => {
    for (const [i, p] of ways.entries()) {
      const [x, y] = await on_screen(p)
      await page.mouse.move(x, y, { steps: i ? 6 : 1 })
      if (!i) await page.mouse.down()
    }
    await page.mouse.up()
    await still()
  }
  // The line of a brush is soft at its edge, so a color is the same when it is nearly so.
  const near = async (x, y) => {
    const seen = await dot(x, y), is = [WHITE, "59 120 181", "240 194 60", "184 57 31", "47 125 109"].find(c => c.split(" ").every((v, i) => Math.abs(v - seen.split(" ")[i]) < 6))
    return is ?? seen
  }
  const WHITE = "255 253 248"
  // The layer once kept the way of the eraser, and the pen after it erased.
  await take_tool("Pen")
  await take_color("#b8391f")
  await pull([200, 1800], [1000, 1800])
  await press("Eraser")
  await pull([200, 1700], [1000, 1700])
  await take_tool("Pen")
  await pull([200, 1600], [1000, 1600])
  await pull([600, 1500], [600, 1900])
  check("after a stroke of the eraser the pen is a pen", await near(600, 1600) === "184 57 31" && await near(600, 1800) === "184 57 31")
  await press("Undo")
  await press("Undo")
  await press("Undo")
  await press("Undo")
  const comes = async (x, y, color) => {
    for (let i = 0; i < 40; i++) {
      if (await near(x, y) === color) return true
      await page.waitForTimeout(50)
    }
    return false
  }
  // Half of it goes, also where the eraser came by twice in one stroke; then all of it, with the shape of a pen.
  const half = async () => {
    await press("Size and opacity")
    const box = await button("Opacity").boundingBox()
    await page.touchscreen.tap(box.x + box.width * 0.474, box.y + box.height / 2)
    await page.waitForTimeout(150)
    const said = await says("50%")
    return said
  }
  const between = text => { const [r, g, b] = text.split(" ").map(Number); return Math.abs(r - 220) < 5 && Math.abs(g - 155) < 5 && Math.abs(b - 140) < 5 }
  await take_tool("Pen")
  await take_color("#b8391f")
  await pull([200, 1800], [1000, 1800])
  await press("Eraser")
  check("the eraser has an opacity", await half())
  await press("Close the card")
  await pull([600, 1700], [600, 1900], [600, 1700])
  const rest = await near(600, 1800)
  check("half an eraser leaves half, also where it comes twice: " + rest, between(rest) && await near(300, 1800) === "184 57 31")
  await pull([600, 1700], [600, 1900])
  check("and another stroke takes more", !between(await near(600, 1800)) && await near(600, 1800) !== WHITE)
  await press("Undo")
  check("which can be undone", await near(600, 1800) === rest)
  await press("Undo")
  check("all of it", await near(600, 1800) === "184 57 31")
  await press("Size and opacity")
  await press("Erase with: Round")
  await shot("8-erase-with")
  await press("Marker")
  const whole = await button("Opacity").boundingBox()
  await page.touchscreen.tap(whole.x + whole.width - 2, whole.y + whole.height / 2)
  await shot("8-eraser")
  await press("Close the card")
  await pull([600, 1700], [600, 1900])
  check("another brush erases too", await near(600, 1800) === WHITE && await near(300, 1800) === "184 57 31")
  await press("Undo")
  await press("Size and opacity")
  await press("Erase with: Marker")
  await press("Round")
  await press("Close the card")
  await press("Undo")
  await take_tool("Pen")
  await take_color("#3b78b5")
  await use("Box")
  await pull([300, 300], [900, 900])
  check("a box has its edges, and nothing in it", await near(300, 600) === "59 120 181" && await near(600, 900) === "59 120 181" && await near(600, 600) === WHITE)
  await use("Oval")
  await pull([1000, 300], [1400, 700])
  check("an oval", await near(1000, 500) === "59 120 181" && await near(1200, 500) === WHITE && await near(1010, 310) === WHITE)
  await use("Line")
  await pull([300, 1000], [1300, 1000])
  check("a line", await near(800, 1000) === "59 120 181")
  await take_color("#f0c23c")
  await use("Fill")
  await pull([600, 600])
  check("the box is filled up to its line, and no further", await comes(600, 600, "240 194 60") && await near(320, 320) === "240 194 60" && await near(950, 600) === WHITE)
  await shot("8-fill")
  await press("Undo")
  check("and is empty again", await comes(600, 600, WHITE))
  // Through an opening the color runs out, and with "Close small gaps" it does not.
  await press("Eraser")
  const thick = async part => {
    await press("Size and opacity")
    const box = await button("Size").boundingBox()
    await page.touchscreen.tap(box.x + box.width * part, box.y + box.height / 2)
    await press("Close the card")
  }
  await thick(0.2)
  await pull([600, 885], [600, 915])
  await use("Fill")
  await pull([600, 600])
  check("it runs out through a gap", await comes(100, 1900, "240 194 60"))
  await press("Undo")
  await press("Close small gaps")
  await pull([600, 600])
  check("a small gap is closed", await comes(600, 600, "240 194 60") && await near(100, 1900) === WHITE)
  await press("Undo")
  await press("Undo")
  await use("Lasso")
  await pull([500, 200], [700, 200], [700, 1100], [500, 1100], [500, 200])
  check("what is chosen can be seen and used", await shows("Let go"))
  await shot("8-lasso")
  await press("Eraser")
  await thick(0.35)
  await pull([200, 300], [1000, 300])
  check("the eraser takes only what is chosen", await near(600, 300) === WHITE && await near(350, 300) === "59 120 181" && await near(850, 300) === "59 120 181")
  await take_tool("Pen")
  await take_color("#b8391f")
  await pull([200, 1300], [1000, 1300])
  await pull([200, 1060], [1000, 1060])
  check("and so does the pen", await near(600, 1060) === "184 57 31" && await near(300, 1060) === WHITE && await near(600, 1300) === WHITE)
  await press("Choose the rest")
  await pull([200, 1300], [1000, 1300])
  check("the rest", await near(600, 1300) === "184 57 31")
  await press("Let go")
  check("nothing is chosen any more", !await shows("Let go"))
  await use("Area")
  await pull([250, 1250], [1050, 1350])
  await use("Move")
  await pull([600, 1300], [600, 1500])
  await shot("8-move")
  check("a piece moves", await near(600, 1500) === "184 57 31" && await near(600, 1300) === WHITE && await near(300, 600) === "59 120 181")
  await press("Undo")
  check("and goes back", await near(600, 1300) === "184 57 31" && await near(600, 1500) === WHITE)
  await use("Move")
  await pull([600, 1300], [600, 1500])
  await press("Flip upside down")
  await press("Lay it down")
  check("or stays", await near(600, 1500) === "184 57 31" && await near(600, 1300) === WHITE && !await shows("Lay it down"))
  await press("Undo")
  check("as one step", await near(600, 1300) === "184 57 31" && await near(600, 1500) === WHITE)
  await press("Let go")
  // Two fingers turn and scale: the piece follows both.
  await use("Move")
  const touch = (type, ...points) => phone_touch.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) })
  const phone_touch = await phone.newCDPSession(page), [p, q, to] = [await on_screen([300, 300]), await on_screen([900, 300]), await on_screen([600, 300])]
  await touch("touchStart", p)
  await touch("touchStart", p, q)
  await touch("touchMove", p, [(q[0] + to[0]) / 2, q[1]])
  await touch("touchMove", p, to)
  await touch("touchEnd")
  check("two fingers make it smaller", await near(600, 450) === "59 120 181" && await near(900, 600) === WHITE)
  await press("Put it back")
  check("put back", await near(900, 600) === "59 120 181")
  await use("Wand")
  await pull([1200, 500])
  for (let i = 0; i < 200 && !await shows("Let go"); i++) await page.waitForTimeout(50)
  await take_color("#2f7d6d")
  await use("Gradient")
  await pull([1000, 500], [1400, 500])
  const [left, right] = [await near(1050, 500), await near(1350, 500)].map(c => Number(c.split(" ")[0]))
  check("a gradient in the oval alone: " + left + " " + right, left < 110 && right > 200 && await near(800, 1200) === WHITE)
  await shot("8-gradient")
  await press("Let go")
  await use("Symmetry")
  await take_tool("Pen")
  await pull([200, 1700], [500, 1700])
  await shot("8-twin")
  check("the other half too", await near(350, 1700) === "47 125 109" && await near(1150, 1700) === "47 125 109" && await near(750, 1700) === WHITE)
  await press("Tools")
  await shot("8-tools")
  await press("Clear")
  check("an empty layer", await near(350, 1700) === WHITE && await near(900, 600) === WHITE)
  await press("Undo")
  check("and its step back", await near(350, 1700) === "47 125 109")
  }
  if (part === "brushes") {
  const put = (name, buffer) => page.setInputFiles("#brushes", { name, mimeType: "application/octet-stream", buffer })
  const stroke = async (x, y, dx, dy) => {
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + dx, y + dy, { steps: 12 })
    await page.mouse.up()
  }
  // How much of the sheet differs from its paper here.
  const ink = (x, y, w, h) => page.evaluate(([x, y, w, h]) => {
    const c = studio.desk.firstChild, b = c.getBoundingClientRect(), s = c.width / b.width
    const d = c.getContext("2d").getImageData((x - b.x) * s, (y - b.y) * s, w * s, h * s).data
    let n = 0
    for (let i = 0; i < d.length; i += 4) n += Math.abs(d[i] - 255) + Math.abs(d[i + 1] - 253) + Math.abs(d[i + 2] - 248) > 30
    return n
  }, [x, y, w, h])
  // Files as Photoshop and Infinite Painter write them, as small as they can be.
  const big = (n, size = 4) => {
    const b = Buffer.alloc(size)
    b.writeIntBE(n, 0, size)
    return b
  }
  const wide = text => Buffer.concat([big(text.length + 1), Buffer.from(text + "\0", "utf16le").swap16()])
  const described = (kind, all) => Buffer.concat([wide(""), big(kind.length === 4 ? 0 : kind.length), Buffer.from(kind), big(all.length), ...all.flatMap(([key, type, value]) => [big(key.length === 4 ? 0 : key.length), Buffer.from(key + type), value])])
  const double = n => {
    const b = Buffer.alloc(8)
    b.writeDoubleBE(n)
    return b
  }
  const percent = n => Buffer.concat([Buffer.from("#Prc"), double(n)])
  const photoshop = () => {
    // A bar of 4 by 2 dots, one row packed as "four times 255", the other as it is.
    const sides = [0, 0, 2, 4].map(n => big(n)), rows = Buffer.concat([big(2, 2), big(5, 2), big(-3, 1), big(-1, 1), Buffer.from([3, 255, 0, 0, 255])])
    const dots = Buffer.concat([big(0), big(0), big(0), ...sides, big(1), big(1), big(23 + rows.length), big(8), ...sides, big(8, 2), big(1, 1), rows])
    const one = Buffer.concat([Buffer.from("\u0002id"), dots]), sample = Buffer.concat([big(one.length), one, Buffer.alloc((4 - one.length % 4) % 4)])
    const tip = described("sampledBrush", [["Dmtr", "UntF", Buffer.concat([Buffer.from("#Pxl"), double(44)])], ["Spcn", "UntF", percent(30)], ["sampledData", "TEXT", wide("id")]])
    const preset = described("brushPreset", [["Nm  ", "TEXT", wide("Bar")], ["Brsh", "Objc", tip], ["useScatter", "bool", big(1, 1)], ["Sctr", "UntF", percent(50)]])
    const desc = Buffer.concat([big(16), described("null", [["Brsh", "VlLs", Buffer.concat([big(1), Buffer.from("Objc"), preset])]])])
    return Buffer.concat([big(6, 2), big(2, 2), ...[["samp", sample], ["desc", desc]].flatMap(([name, b]) => [Buffer.from("8BIM" + name), big(b.length), b])])
  }
  const read = (name, bytes) => page.evaluate(async ([name, bytes]) => {
    const { folder, list } = await brushes.read(new File([Uint8Array.from(atob(bytes), c => c.charCodeAt(0))], name)), b = list[0]
    if (b.tip) {
      const image = await createImageBitmap(b.tip), c = new OffscreenCanvas(image.width, image.height), pen = c.getContext("2d")
      pen.drawImage(image, 0, 0)
      b.dots = [...pen.getImageData(0, 0, image.width, image.height).data].filter((_, i) => i % 4 === 3).join(" ")
    }
    return { folder, ...b }
  }, [name, bytes.toString("base64")])
  const list = async () => JSON.parse(fs.readFileSync(path.join(home, "brushes.json"), "utf8"))

  check("a newer version is told", await says("Version 9.9.9 is ready"))
  await shot("7-newer")
  await press("Start drawing")
  await page.waitForTimeout(500)
  const middle = async name => {
    const b = await button(name).boundingBox()
    return [b.x + b.width / 2, b.y + b.height / 2]
  }
  const eraser = await middle("Eraser"), brush = await middle(/^Brushes, now/)
  // A stroke waits for the answer, and that may take its time on a machine with much to do.
  const in_the_end = async yes => {
    for (let i = 0; i < 60; i++) {
      if (await yes()) return true
      await page.waitForTimeout(100)
    }
    return false
  }
  // The bar is out of the way of a line, and a quarter of a second later it is back.
  const tap = async at => {
    await in_the_end(() => page.evaluate(([x, y]) => painter.covers(x, y), at))
    await page.touchscreen.tap(...at)
  }
  // An answer that takes long, and a hand that does not wait for it.
  await page.evaluate(() => { const ask = kravo.ask; window.quick = () => { kravo.ask = ask }; kravo.ask = async q => { const a = await ask(q); await new Promise(r => setTimeout(r, 250)); return a } })
  for (let i = 0; i < 3; i++) {
    const y = 180 + i * 60
    await tap(eraser)
    if (i) await page.waitForTimeout(700)
    await tap(brush)
    await stroke(100, y, 200, 0)
    check(`from the eraser to the pen in a hurry, it is the pen (${i + 1})`, await in_the_end(async () => await ink(120, y - 10, 160, 20) > 300))
  }
  await tap(eraser)
  for (const y of [172, 180, 188]) await stroke(90, y, 220, 0)
  check("and the eraser is the eraser", await in_the_end(async () => await ink(120, 170, 160, 20) < 50))
  // Each stroke has the tool that was touched before it, also when the next one is touched at once.
  await tap(brush)
  for (const y of [340, 370]) await stroke(90, y, 220, 0)
  await tap(eraser)
  for (const y of [362, 370, 378]) await stroke(200, y, 110, 0)
  check("the pen draws, and then the eraser takes", await in_the_end(async () => await ink(230, 360, 60, 20) < 50 && await ink(100, 360, 60, 20) > 300 && await ink(100, 330, 190, 20) > 300))
  await page.evaluate(() => quick())
  await press(/^Brushes, now/)
  await still()

  // A picture becomes the tip of a brush.
  const tip = await page.evaluate(() => {
    const c = document.createElement("canvas"), pen = c.getContext("2d")
    c.width = c.height = 200
    pen.fillStyle = "#fff"
    pen.fillRect(0, 0, 200, 200)
    pen.fillStyle = "#000"
    pen.beginPath()
    for (let i = 0; i < 10; i++) pen.lineTo(100 + Math.sin(i * Math.PI / 5) * (i % 2 ? 40 : 95), 100 - Math.cos(i * Math.PI / 5) * (i % 2 ? 40 : 95))
    pen.fill()
    return c.toDataURL().split(",")[1]
  })
  await put("Star.png", Buffer.from(tip, "base64"))
  await button("Star").waitFor()
  check("the brush is there and in the hand", await shows("Brushes, now Star"))
  const bar = await read("bars.abr", photoshop())
  check("a brush of Photoshop: " + JSON.stringify(bar), [bar.name, bar.size, bar.step, bar.scatter, bar.dots].join() === "Bar,44,0.3,0.5,255 255 255 255 255 0 0 255")
  const painter_file = await page.evaluate(async () => {
    const p = { "display-name": "Inker", "stroke-properties": { "paint-size": 10, "size-maximum": 2, "paint-opacity": 0.5, blendmode: 0 }, "head-properties": { spacing: 0.05, rotation: 1, softness: 0.25 }, "jitter-properties": { scatter: 0.2 }, "source-properties": { head: "chalk" },
      "dynamics-properties": { "pressure - effects size": true, "pressure profile - size": [0, 1, 0.5, 0.9, 1, 0] } }
    return btoa(String.fromCharCode(...new Uint8Array(await ora.zip([["properties.json", new TextEncoder().encode(JSON.stringify(p))]]).arrayBuffer())))
  })
  const inker = await read("x.prbr", Buffer.from(painter_file, "base64"))
  check("a brush of Infinite Painter: " + JSON.stringify(inker), [inker.name, inker.size, inker.strength, inker.hard, inker.thin, inker.follow, inker.size_curve].join() === "Inker,74.8,50,0.75,0,true,0,0,0.5,0.1,1,1" && inker.notes.length === 1)
  // What can be read from Clip Studio, and two files that are broken.
  await put("brush.sut", fs.readFileSync(path.join(root, "tests/brush.sut")))
  await button("Pencil").waitFor()
  await put("broken.brushset", Buffer.from("PK\u0003\u0004 and nothing more"))
  await page.waitForTimeout(400)
  check("a broken file says so", await says("broken.brushset: This file is not whole"))
  check("and changes nothing", (await list()).length === 3)
  await shot("7-brushes")
  await press("Folder My brushes")
  await press("Star")
  await stroke(90, 420, 220, 40)
  await page.waitForTimeout(500)
  check("it paints", await ink(80, 380, 240, 110) > 1000)
  await shot("7-painted")
  await press("Brushes, now Star")
  await press("Tune Star")
  await shot("7-tune")
  // Out, and in again: nothing may be lost.
  await press("Share Star")
  for (let i = 0; i < 200 && !await page.evaluate(() => localStorage.shared); i++) await page.waitForTimeout(50)
  check("it is given to other programs", await page.evaluate(() => localStorage.shared) === "Star.prbr application/octet-stream")
  await put("Star.prbr", fs.readFileSync(path.join(home, "saved/Star.prbr")))
  for (let i = 0; i < 200 && (await list()).length < 4; i++) await page.waitForTimeout(50)
  const all = await list(), [first, last] = [all[0], all.at(-1)]
  for (const k of ["id", "tip"]) delete first[k], delete last[k]
  check("and comes back as it was", JSON.stringify(Object.entries(first).sort()) === JSON.stringify(Object.entries(last).sort()))
  }
  if (part === "backup") {
    wanted = /^Error: (No space left|This file is damaged)/
    const outside = path.join(home, "outside"), saved = path.join(home, "saved")
    const press_settings = async () => {
      await press("Settings")
      await shows("Make a backup")
    }
    const all = () => Object.fromEntries(fs.readdirSync(saved).filter(n => !n.endsWith(".part")).map(n => [n, require("crypto").createHash("sha256").update(fs.readFileSync(path.join(saved, n))).digest("hex")]))
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
    const words_of = async () => (await page.getByText(/^(The backup|The copy|Everything in|.* came back|This file|No space|No app)/).first().textContent({ timeout: 20000 }))
    const quiet_again = async () => {
      await page.clock.runFor(7000)
      await still()
    }

    // Two photos, and one drawing with layers.
    await take({})
    await take({ hue: 200 })
    await press("Draw another one")
    await page.mouse.move(90, 300)
    await page.mouse.down()
    await page.mouse.move(300, 420, { steps: 6 })
    await page.mouse.up()
    await still()
    await press("Keep")
    await until("the drawing is kept", s => Object.keys(s.drawings).length === 3)
    const was = await state(), files = all()
    check("there are three drawings, one with layers", Object.keys(files).filter(n => n.endsWith(".jpg")).length === 3 && Object.keys(files).some(n => n.endsWith(".ora")))

    await press_settings()
    check("no backup was made yet", await page.getByText(/^No backup yet/).count() > 0)
    await shot("8-settings-backup")
    await page.evaluate(() => localStorage.no_place = "yes")
    await press("Make a backup")
    await page.waitForTimeout(300)
    check("without a place nothing is written", !fs.existsSync(outside) && !await says("Writing the backup"))
    await page.evaluate(() => { delete localStorage.no_place; localStorage.full = "yes" })
    await press("Make a backup")
    check("no room is told", (await words_of()).startsWith("No space left"))
    check("half a backup does not stay", await page.evaluate(() => localStorage.whole) === "false")
    await page.evaluate(() => delete localStorage.full)
    await quiet_again()
    await press("Make a backup")
    check("the backup is told: " + await words_of(), (await words_of()).startsWith("The backup is written, with 3 drawings."))
    check("its name: " + await page.evaluate(() => localStorage.placed), /^Drawnday 2027-01-04\.zip application\/zip$/.test(await page.evaluate(() => localStorage.placed)))
    await shot("8-backup-done")
    await quiet_again()
    check("the day of the backup stands there", await page.getByText(/^Last backup: Monday, 4 January/).count() > 0)
    // Another program reads it, and finds each file as it is.
    const other = spawnSync("python3", ["-I", "-c", "import sys,zipfile,hashlib,json\nz=zipfile.ZipFile(sys.argv[1])\nassert z.testzip() is None\nprint(json.dumps({n:hashlib.sha256(z.read(n)).hexdigest() for n in sorted(z.namelist())}))", outside])
    const there = JSON.parse(other.stdout.toString() || "{}")
    check("another program finds every file in it, unchanged", same(Object.fromEntries(Object.entries(there).filter(([n]) => n.startsWith("saved/")).map(([n, sum]) => [n.slice(6), sum])), files) && "diary.json" in there && "brushes.json" in there)

    const back = async file => {
      await page.setInputFiles("#backup", file)
      return words_of()
    }
    check("taken in where everything is, it does nothing", (await back(outside)) === "Everything in this backup is here already." && same(all(), files))
    await quiet_again()

    // One drawing is deleted, and comes back with all that belonged to it.
    const gone = was.names[2]
    await page.evaluate(name => kravo.ask({ what: "remove", name, today: "2027-01-04" }), gone)
    check("a drawing is gone", !fs.existsSync(path.join(saved, gone)))
    check("it comes back", (await back(outside)) === "1 drawing came back.")
    check("as it was", same(all(), files) && same((await state()).names, was.names))
    await shot("8-restored")
    await quiet_again()

    // A new phone.
    for (const name of fs.readdirSync(saved)) fs.unlinkSync(path.join(saved, name))
    for (const name of fs.readdirSync(home).filter(n => n.endsWith(".json"))) fs.unlinkSync(path.join(home, name))
    await page.evaluate(() => kravo.ask({ what: "goal", kind: "drawings", many: 7, days: 0, today: "2027-01-04" }))
    await page.evaluate(() => kravo.ask({ what: "phone", set: { welcomed: true }, today: "2027-01-04" }))
    await page.reload()
    await page.waitForTimeout(300)
    await page.clock.runFor(5000)
    await press_settings()
    // Packed anew by another program, smaller and inside of a folder.
    const anew = path.join(home, "anew.zip")
    spawnSync("python3", ["-I", "-c", "import sys,zipfile\na=zipfile.ZipFile(sys.argv[1])\nb=zipfile.ZipFile(sys.argv[2],'w',zipfile.ZIP_DEFLATED)\nfor n in a.namelist(): b.writestr('My backup/'+n,a.read(n))\nb.close()", outside, anew])
    check("on a new phone all come back, also from a file packed anew", (await back(anew)) === "3 drawings came back.")
    check("every file is as it was", same(all(), files))
    const now = await state()
    check("and the diary too", same(now.names, was.names) && same(now.goal, was.goal) && same(now.drawings, was.drawings))
    await quiet_again()

    // Files that are wrong.
    const bytes = fs.readFileSync(outside), bad = path.join(home, "bad.zip")
    fs.writeFileSync(bad, bytes.subarray(0, bytes.length - 3000))
    check("half a file is refused", (await back(bad)).startsWith("This file is damaged") && same(all(), files))
    await quiet_again()
    fs.writeFileSync(bad, "hello")
    check("and something else too", (await back(bad)).startsWith("This file is damaged"))
    await quiet_again()
    const hurt = Buffer.from(bytes)
    hurt[bytes.indexOf(Buffer.from("saved/" + was.names[1])) + 5000] ^= 255
    fs.writeFileSync(bad, hurt)
    fs.unlinkSync(path.join(saved, was.names[1]))
    await page.evaluate(name => kravo.ask({ what: "remove", name, today: "2027-01-04" }), was.names[1])
    check("a damaged picture does not come in, and that is told", (await back(bad)) === "Everything in this backup is here already. 1 file in the backup could not be read." && !fs.existsSync(path.join(saved, was.names[1])))
    await quiet_again()
    check("the whole backup still has it", (await back(outside)) === "1 drawing came back." && same(all(), files))
    await quiet_again()

    // One drawing for somebody else.
    fs.unlinkSync(outside)
    await press("Home")
    await press(/^Drawing of/)
    await shot("8-one")
    await press("Save a copy")
    check("a copy of one drawing", (await words_of()) === "The copy is there." && Object.values(files).includes(require("crypto").createHash("sha256").update(fs.readFileSync(outside)).digest("hex")))
    await page.setViewportSize({ width: 320, height: 568 })
    await quiet_again()
    await shot("8-one-small")
  }
  if (part === "looks") {
  // From a button, from empty ground and in an arc that begins to the side, a thumb scrolls.
  await page.setViewportSize({ width: 407, height: 600 })
  await page.waitForTimeout(600)
  const hand = await phone.newCDPSession(page), goal_at = async () => (await page.getByText(/drawings? today/).first().boundingBox()).y
  const drag = async (x, y, way) => {
    const was = await goal_at(), touch = (type, ...touchPoints) => hand.send("Input.dispatchTouchEvent", { type, touchPoints })
    await touch("touchStart", { x, y })
    for (let i = 1; i <= 10; i++) await touch("touchMove", { x: x + way(i / 10)[0], y: y + way(i / 10)[1] })
    await touch("touchEnd")
    await page.waitForTimeout(400)
    await still()
    await page.waitForTimeout(100)
    return Math.round(await goal_at() - was)
  }
  const arc = way => part => [-60 * Math.sin(Math.min(1, part * 1.5) * Math.PI / 2), way * 150 * part * part], line = way => part => [0, way * 150 * part]
  const went = []
  for (const way of [line, arc]) for (const [x, y] of [[300, 200], [395, 400]]) went.push(await drag(x, y, way(-1)), await drag(x, y, way(1)))
  check("it scrolls from everywhere: " + went, went.every((n, i) => i % 2 ? n > 20 : n < -20))
  await take({})
  await take({ hue: 200 })
  await press("Drawing of Monday, 4 January")
  await write(/^Words:/, "The house on the hill")
  await press("Done")
  await press("Settings")
  await press("Remind me to draw")
  // Light, large letters, small and wide screens.
  await page.emulateMedia({ colorScheme: "light" })
  await page.waitForTimeout(200)
  await shot("h-light")
  const look = async (name, wide, high, letters) => {
    await page.setViewportSize({ width: wide, height: high })
    await page.evaluate(l => {
      ruler.style.fontSize = l * 100 + "px"
      tell({ do: "size" })
    }, letters)
    await page.waitForTimeout(250)
    for (const view of ["Home", "Diary", "Settings"]) {
      await press(view)
      await shot(`${name}-${view.toLowerCase()}`)
      const out = await page.evaluate(() => [...document.querySelectorAll("button")].filter(b => b.offsetWidth && b.offsetWidth < 24).map(b => b.textContent))
      check(`${name}: nothing in ${view} is too narrow to touch ${out}`, out.length === 0)
    }
  }
  await look("i-small", 320, 568, 1.3)
  await look("j-wide", 1100, 720, 1)
  await look("l-lying", 820, 407, 1)
  await press("Home")
  await press(/^Draw another one/)
  await press(/^Color #/)
  await shot("l-lying-studio")
  await press("Close the card")
  await press("Close")
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" })
  await look("k-dark", 407, 820, 1)

  // Delete it.
  await press("Home")
  await press("The house on the hill")
  await press("Delete")
  await press("Delete it for ever?")
  await until("it is gone", s => s.names.length === 1)
  check("its file is gone", fs.readdirSync(path.join(home, "saved")).filter(f => f.endsWith(".jpg")).length === 1)
  }
  await browser.close()
}

// In Kravo a name given inside a function takes the place of a function of that name in the same
// file. It happened once, so it is looked for here.
for (const file of ["screens.kv", "brushes.kv", "look.kv", "diary.kv", "files.kv", "days.kv", "backup.kv", "kgp/ui.kv"]) {
  const text = fs.readFileSync(path.join(root, file), "utf8"), names = [...text.matchAll(/^to (\w+)\(/gm)].map(m => m[1])
  for (const name of names) if (new RegExp(`^ +(${name} = |for each ${name}(,| in | from ))`, "m").test(text)) check(`${file}: ${name} is a function and something else`, false)
}

server.listen(0, async () => {
  try {
    await walk()
  } catch (e) {
    check(e.stack, false)
  }
  child.stdin.end()
  fs.rmSync(home, { recursive: true })
  console.log(wrong ? wrong + " wrong" : "all right")
  process.exit(wrong ? 1 : 0)
})
