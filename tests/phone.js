// A stand-in for the phone: the pages in a browser, with the real program behind them.
//   node tests/phone.js ./diary-program PICTURES    (needs Node and Playwright)
// It walks through the app as a person would, and leaves pictures of each page.
"use strict"
const { chromium } = require("playwright")
const http = require("http"), fs = require("fs"), os = require("os"), path = require("path")
const { spawn } = require("child_process")
const readline = require("readline")

const [program, shots] = process.argv.slice(2)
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

const KINDS = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".jpg": "image/jpeg", ".png": "image/png" }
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
  const phone = await browser.newContext({ viewport: { width: 412, height: 880 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
  const page = await phone.newPage()
  page.setDefaultTimeout(5000)
  page.on("pageerror", e => check("no error in the page: " + e.message, false))
  page.on("console", m => {  if (m.type() === "error") check("nothing complains: " + m.text(), false) })
  await page.addInitScript(host)
  await page.clock.install({ time: new Date("2027-01-04T17:00:00") })
  const shot = async name => {
    await page.waitForTimeout(250)
    await page.screenshot({ path: path.join(shots, name + ".png") })
  }
  const open = async view => page.click(`nav [data-view=${view}]`)
  const count = selector => page.locator(selector).count()
  await page.goto(`http://localhost:${server.address().port}/`)
  await page.waitForFunction(() => document.getElementById("day").textContent)
  check("the day", await page.textContent("#day") === "Monday, 4 January")
  await shot("1-today")

  const take = async (more, keep = "#crop_keep") => {
    const data = await page.evaluate(photo, more)
    const before = await count("#drawings .picture")
    await page.setInputFiles("#camera", { name: "photo.jpg", mimeType: "image/jpeg", buffer: Buffer.from(data.split(",")[1], "base64") })
    await page.waitForSelector("#crop[open]")
    const words = await page.textContent("#crop_words")
    if (!keep) return words
    await page.click(keep)
    if (keep === "#crop_keep") await page.waitForFunction(n => document.querySelectorAll("#drawings .picture").length > n, before)
    return words
  }
  check("the sheet is found", (await take({}, "")).startsWith("Here is your sheet. Move"))
  await shot("2-crop")
  await page.click("#crop_keep")
  await page.waitForSelector("#drawings .picture")
  const size = await page.evaluate(async () => {
    const i = new Image()
    i.src = document.querySelector("#drawings img").src
    await i.decode()
    const c = new OffscreenCanvas(i.width, i.height), pen = c.getContext("2d")
    pen.drawImage(i, 0, 0)
    const at = (x, y) => Math.min(...pen.getImageData(x * i.width, y * i.height, 1, 1).data.slice(0, 3))
    return [i.width / i.height, at(0.04, 0.04), at(0.96, 0.04), at(0.96, 0.96), at(0.04, 0.96), at(0.5, 0.9)]
  })
  check("the kept picture is the sheet, flat and white: " + size, size.slice(1).every(v => v > 225))
  check("an empty sheet is noticed", (await take({ empty: true }, "#crop_stop")).includes("looks empty"))
  check("goal reached", (await page.textContent("#progress")).startsWith("Done for today: 1 drawing"))

  // The drawing tool.
  await page.click("#draw")
  await page.waitForSelector("#studio:not([hidden])")
  const draw = async (kind, points, color) => {
    await page.click(`#kinds button:text-is("${kind}")`)
    if (color !== undefined) await page.locator("#colors button").nth(color).click()
    await page.mouse.move(...points[0])
    await page.mouse.down()
    for (const p of points.slice(1)) await page.mouse.move(...p, { steps: 4 })
    await page.mouse.up()
  }
  const wave = (y, far) => Array.from({ length: 30 }, (_, i) => [70 + i * 9, y + far * Math.sin(i / 3)])
  await draw("Brush", wave(430, 20), 8)
  await draw("Brush", wave(460, 20), 7)
  await draw("Marker", [[90, 380], [300, 380]], 5)
  await draw("Pencil", wave(300, 30), 0)
  await draw("Pen", [[150, 250], [200, 150], [250, 250], [150, 250]], 3)
  await draw("Eraser", [[200, 360], [200, 480]])
  await shot("3-studio")
  const dark = () => page.evaluate(() => {
    const d = document.getElementById("sheet").getContext("2d").getImageData(0, 0, 1500, 2000).data
    let n = 0
    for (let i = 0; i < d.length; i += 4) if (d[i] < 200) n++
    return n
  })
  const full = await dark()
  for (let i = 0; i < 6; i++) await page.click("#undo")
  await page.waitForTimeout(100)
  check("everything can be undone", await dark() === 0)
  for (let i = 0; i < 6; i++) await page.click("#redo")
  await page.waitForTimeout(100)
  check("and done again", await dark() === full && full > 1000)
  await page.click("#stop")
  await page.waitForSelector("#studio", { state: "hidden" })
  await page.click("#draw")
  await page.waitForTimeout(300)
  check("the draft is there again", Math.abs(await dark() - full) < full / 50)
  await page.click("#done")
  await page.waitForFunction(() => document.querySelectorAll("#drawings .picture").length === 2)
  await shot("4-today")

  // The clock.
  await page.click("#timer")
  await page.clock.fastForward("12:00")
  check("the clock runs", (await page.textContent("#timer")).startsWith("Stop 12:0"))
  await page.click("#timer")

  // More days, and the rounds.
  const day = async date => {
    await page.clock.setSystemTime(new Date(date + "T18:00:00"))
    await page.reload()
    await page.waitForFunction(() => document.getElementById("day").textContent)
  }
  for (const [date, hue] of [["2027-01-05", 200], ["2027-01-07", 100], ["2027-01-09", 340]]) {
    await day(date)
    await take({ hue })
  }
  await day("2027-01-09")
  check("a round for Monday is open", await count("#open button") === 1)
  await page.click("#open button")
  await shot("5-round")
  await page.locator("#candidates .main").nth(1).click()
  await page.waitForFunction(() => !document.querySelector("#open button"))
  await open("week")
  await shot("6-week")
  check("the collage has all of the week", await count("#collage figure") === 5)
  await day("2027-01-12")
  await take({ hue: 260 })
  check("a round for the week is open", await count("#open button") === 1)
  await page.click("#open button")
  check("the winners of the days compete", await count("#candidates .picture") === 4)
  await page.locator("#candidates .main").first().click()
  await page.waitForFunction(() => !document.querySelector("#open button"))
  await open("week")
  await page.click("#before")
  await page.waitForFunction(() => document.getElementById("week_title").textContent === "4 to 10 January")
  await shot("7-week")
  await day("2027-07-02")
  await take({ hue: 60 })
  check("the month and nothing else is open", await count("#open button") === 1)
  await page.click("#open button")
  await page.locator("#candidates .main").first().click()
  await page.waitForFunction(() => !document.querySelector("#open button"))
  await open("best")
  await shot("8-best")
  check("the best so far", await count("#reigning .picture") === 1)
  await page.locator("#bests button").first().click()
  await shot("9-half")
  check("the best of the half-year competes again", await count("#candidates .picture") === 2)
  await page.click("#later")
  await page.click("#reigning .picture")
  await page.locator("#stars button").nth(3).click()
  await page.waitForFunction(() => document.querySelectorAll("#stars .lit").length === 4)
  await page.fill("#one_words", "The house on the hill")
  await shot("a-one")
  await page.click("#one_close")
  await open("settings")
  await page.check("#on")
  await page.fill("#time", "19:30")
  await page.waitForFunction(() => JSON.parse(localStorage["reminder draw"] ?? "{}").hour === 19)
  await shot("b-settings")
  const reminder = await page.evaluate(() => JSON.parse(localStorage["reminder draw"]))
  check("who has drawn today is reminded tomorrow", reminder.minute === 30 && reminder.from === new Date("2027-07-03T00:00:00").getTime())
  // The first one waits until the user has allowed it.
  await page.evaluate(() => { localStorage.not_allowed = "yes" })
  await page.click("#try")
  await page.evaluate(() => {
    localStorage.removeItem("reminder try")
    localStorage.removeItem("not_allowed")
  })
  await page.clock.runFor(1000)
  check("the trial comes after the permission", await page.evaluate(() => "reminder try" in localStorage))
  await page.emulateMedia({ colorScheme: "dark" })
  await open("today")
  await shot("c-dark")
  await page.emulateMedia({ colorScheme: "light" })

  // Delete it.
  await page.click("#drawings .picture")
  await page.click("#one_remove")
  await page.click("#one_remove")
  await page.waitForFunction(() => !document.querySelector("#drawings .picture"))
  check("its file is gone", fs.readdirSync(path.join(home, "saved")).filter(f => f.endsWith(".jpg")).length === 6)
  await browser.close()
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
