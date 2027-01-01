// The pages of Drawnday. What counts is decided by the program (diary.kv); this shows it.
"use strict"
const $ = id => document.getElementById(id)
let now = null, week = null, current = "today"

const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}
const ask = question => kravo.ask({ ...question, today: today() })

function make(tag, words, more = {}) {
  const e = document.createElement(tag)
  if (words) e.textContent = words
  return Object.assign(e, more)
}

let gone
function trouble(error) {
  console.error(error.message)
  $("trouble").textContent = error.message
  $("trouble").hidden = false
  clearTimeout(gone)
  gone = setTimeout(() => { $("trouble").hidden = true }, 6000)
}
const safely = work => async (...args) => {
  try {
    return await work(...args)
  } catch (error) {
    trouble(error)
  }
}

// Everything that changes something gives the state as it is then.
const change = safely(async question => {
  now = await ask(question)
  show()
})

// --- pictures ---

function picture(name, best, action) {
  const b = make("button", "", { className: "picture" + (best ? " chosen" : ""), onclick: action ?? (() => open_one(name)) })
  const d = now.drawings[name]
  b.append(make("img", "", { src: "/saved/" + name, alt: d ? d.words || "Drawing of " + d.title : "Drawing", loading: "lazy" }))
  return b
}

function open_one(name) {
  const d = now.drawings[name]
  $("one_picture").src = "/saved/" + name
  $("one_title").textContent = d.title
  const wins = now.bests.flatMap(k => k.rounds.filter(r => r.best === name).map(r => r.title))
  $("one_best").textContent = wins.length ? "Best of: " + wins.join("; ") : ""
  $("one_words").value = d.words
  const stars = () => $("stars").replaceChildren(...[1, 2, 3, 4, 5].map(n => make("button", "★", {
    className: n <= now.drawings[name].stars ? "lit" : "", ariaLabel: n + (n === 1 ? " star" : " stars"),
    onclick: async () => {
      await change({ what: "rate", name, stars: n === now.drawings[name].stars ? 0 : n })
      stars()
    },
  })))
  stars()
  $("one_words").onchange = () => change({ what: "words", name, words: $("one_words").value })
  let sure = false
  $("one_remove").textContent = "Delete"
  $("one_remove").onclick = async () => {
    if (!sure) {
      sure = true
      $("one_remove").textContent = "Delete it for ever?"
      return
    }
    $("one").close()
    await change({ what: "remove", name })
  }
  $("one").showModal()
}
$("one_close").onclick = () => $("one").close()

// --- rounds: which one is the best ---

const WORDS = {
  day: "Which one is the best of this day?",
  week: "These won their days. Which one is the best of the week?",
  month: "These won their weeks. Which one is the best of the month?",
  pair: "Two months. Which one is the best?",
  half: "Half a year. The best one so far is here again: does it still win?",
}

function open_round(round) {
  $("round_title").textContent = round.title
  $("round_words").textContent = WORDS[round.kind]
  $("candidates").replaceChildren(...round.candidates.map(name => {
    const box = make("div")
    const look = picture(name, name === round.best)
    const choose = make("button", "This one", {
      className: "main",
      onclick: async () => {
        $("round").close()
        await change({ what: "choose", kind: round.kind, number: round.number, name })
      },
    })
    box.append(look, choose)
    if (round.kind === "half" && name === now.reigning) box.prepend(make("p", "The best so far", { className: "quiet" }))
    return box
  }))
  $("round").showModal()
}
$("later").onclick = () => $("round").close()

// --- the views ---

const many = (n, one, more) => `${n} ${n === 1 ? one : more}`

function show_today() {
  $("day").textContent = now.title
  $("row").textContent = now.row > 1 ? now.row + " days in a row" : ""
  $("idea").textContent = now.idea
  const { kind, many: goal } = now.goal
  $("progress").textContent = now.done >= goal
    ? `Done for today: ${kind === "minutes" ? many(now.done, "minute", "minutes") : many(now.done, "drawing", "drawings")}.`
    : `${now.done} of ${kind === "minutes" ? many(goal, "minute", "minutes") : many(goal, "drawing", "drawings")} today`
  $("bar").firstElementChild.style.width = Math.min(100, now.done / goal * 100) + "%"
  $("open").replaceChildren(...now.open.slice(0, 3).map(r => {
    const b = make("button", `Choose your best: ${r.title}`, { onclick: () => open_round(r) })
    b.append(make("span", String(r.candidates.length)))
    return b
  }))
  const best = now.names.length > 1 ? now.week.days.find(d => d.day === now.today)?.best : null
  $("drawings").replaceChildren(...now.names.map(name => picture(name, name === best)))
  show_timer()
}

function show_week() {
  const w = week ?? now.week
  $("week_title").textContent = w.title
  $("before").disabled = w.number <= w.first
  $("after").disabled = w.number >= now.week.number
  const all = w.days.flatMap(d => d.names.map(name => ({ name, day: d })))
  const few = all.length <= 4
  $("collage").replaceChildren(...all.map(({ name, day }, i) => {
    const won = name === (w.best ?? (day.names.length > 1 ? day.best : null))
    const f = make("figure", "", { className: name === w.best || i === 0 && all.length % 2 === 1 && !w.best ? "large" : few ? "" : day.names.length > 2 ? "small" : "" })
    f.append(picture(name, won), make("figcaption", day.title.slice(0, 3)))
    return f
  }))
  $("week_empty").hidden = all.length > 0
  const round = now.bests.find(k => k.kind === "week").rounds.find(r => r.number === w.number)
  $("choose_week").hidden = !round || round.candidates.length < 2
  $("choose_week").textContent = round?.best ? "Choose again" : "Choose the best of this week"
  $("choose_week").onclick = () => open_round(round)
}

const turn_week = by => safely(async () => {
  week = await ask({ what: "week", number: (week ?? now.week).number + by })
  show_week()
})
$("before").onclick = turn_week(-1)
$("after").onclick = turn_week(1)

const TITLES = { half: "Half a year", pair: "Two months", month: "Months", week: "Weeks" }

function show_best() {
  const king = now.reigning
  $("reigning").replaceChildren()
  if (king) $("reigning").append(picture(king, true), make("p", "The best so far, from " + now.drawings[king].title))
  $("bests").replaceChildren(...now.bests.filter(k => k.rounds.length).map(({ kind, rounds }) => {
    const part = make("section"), wall = make("div", "", { className: "wall" })
    wall.append(...rounds.map(r => {
      const box = make("div")
      if (r.best) {
        box.append(picture(r.best, false, r.candidates.length > 1 ? () => open_round(r) : undefined), make("span", r.title))
      } else {
        box.append(make("button", `Choose from ${r.candidates.length}`, { onclick: () => open_round(r) }), make("span", r.title))
      }
      return box
    }))
    part.append(make("h2", TITLES[kind]), wall)
    return part
  }))
  $("best_empty").hidden = now.bests.some(k => k.rounds.length)
}

function show_settings() {
  $("many").value = now.goal.many
  $("kind").value = now.goal.kind
  const r = now.reminder
  $("on").checked = r.on
  $("time").value = `${String(r.hour).padStart(2, "0")}:${String(r.minute).padStart(2, "0")}`
  // From Monday on; the reminder counts from Sunday.
  $("weekdays").replaceChildren(...[1, 2, 3, 4, 5, 6, 0].map(i => make("button", "SMTWTFS"[i], {
    type: "button", ariaPressed: String(r.days[i] === "1"), ariaLabel: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][i],
    onclick: () => {
      const days = [...r.days]
      days[i] = days[i] === "1" ? "0" : "1"
      if (days.includes("1")) set_reminder({ days: days.join("") })
    },
  })))
  $("allowed").textContent = r.on && !kravo.may_notify() ? "Android does not let this app show notifications. Allow them in the phone's settings, under Apps." : ""
}

const VIEWS = { today: show_today, week: show_week, best: show_best, settings: show_settings }

function show() {
  VIEWS[current]()
  remind()
}

function open_view(name) {
  current = name
  week = null
  for (const v in VIEWS) $(v).hidden = v !== name
  for (const b of document.querySelectorAll("nav button")) b.toggleAttribute("aria-current", b.dataset.view === name)
  scrollTo(0, 0)
  show()
}
for (const b of document.querySelectorAll("nav button")) b.onclick = () => open_view(b.dataset.view)

// --- a new drawing ---

async function keep(blob, way) {
  const name = `${today()}-${Date.now()}.jpg`
  await kravo.save(name, blob)
  await change({ what: "add", name, way })
}

for (const [id, way] of [["camera", "photo"], ["file", "file"]]) {
  $(id).onchange = safely(async event => {
    const file = event.target.files[0]
    event.target.value = ""
    if (!file) return
    const blob = await crop.ask(file)
    if (blob) await keep(blob, way)
  })
}

$("draw").onclick = safely(async () => {
  const blob = await studio.open()
  if (!blob) return
  await keep(blob, "drawn")
  studio.clear_draft()
})

// --- the clock ---

// It counts from when it was started, so it goes on when the phone sleeps or the app is closed.
function show_timer() {
  const from = Number(localStorage.timer ?? 0)
  const minutes = Math.floor((Date.now() - from) / 60000), seconds = Math.floor((Date.now() - from) / 1000) % 60
  $("timer").textContent = from ? `Stop ${minutes}:${String(seconds).padStart(2, "0")}` : "Start the clock"
}
setInterval(() => { if (localStorage.timer && now && current === "today") show_timer() }, 1000)

$("timer").onclick = async () => {
  const from = Number(localStorage.timer ?? 0)
  if (!from) {
    localStorage.timer = Date.now()
    show_timer()
    return
  }
  delete localStorage.timer
  // Nobody draws longer than that; the clock was forgotten.
  const spent = Math.min(600, Math.round((Date.now() - from) / 60000))
  if (spent > 0) await change({ what: "minutes", many: spent })
  else show_timer()
}

// --- settings and reminders ---

$("goal").onchange = () => {
  if ($("goal").reportValidity()) change({ what: "goal", kind: $("kind").value, many: $("many").valueAsNumber })
}
$("goal").onsubmit = $("reminder").onsubmit = event => event.preventDefault()

// It counts at once, so a second change before the answer does not undo the first.
function set_reminder(more) {
  now.reminder = { ...now.reminder, ...more }
  return change({ what: "reminder", ...now.reminder })
}
$("on").onchange = () => set_reminder({ on: $("on").checked })
$("time").onchange = () => {
  if (!$("time").value) return
  const [hour, minute] = $("time").value.split(":").map(Number)
  set_reminder({ hour, minute })
}

// Who has drawn enough today is not reminded before tomorrow.
function remind() {
  const r = now.reminder
  const tomorrow = new Date()
  tomorrow.setHours(24, 0, 0, 0)
  const wanted = JSON.stringify([r, now.done >= now.goal.many ? tomorrow.getTime() : 0])
  if (wanted === localStorage.reminded) return
  if (r.on) {
    const from = JSON.parse(wanted)[1]
    kravo.remind("draw", { title: "Time to draw", words: "An idea for today waits in the app.", hour: r.hour, minute: r.minute, days: r.days, from })
    kravo.remind("best", { title: "Choose your best", words: "Last week's drawings are waiting.", hour: r.hour, minute: r.minute, days: "0100000" })
  } else {
    kravo.forget("draw")
    kravo.forget("best")
  }
  localStorage.reminded = wanted
}

$("try").onclick = safely(async () => {
  const send = () => kravo.remind("try", { title: "Time to draw", words: now.idea, at: Date.now() + 1000 })
  const allowed = kravo.may_notify()
  send()
  if (allowed) return
  // Android asks now. What comes before the answer is lost, so it is sent again after a yes.
  for (let i = 0; i < 120; i++) {
    await new Promise(done => setTimeout(done, 500))
    if (kravo.may_notify()) {
      send()
      show()
      return
    }
  }
})

// --- the start ---

function opened() {
  if (kravo.opened_by() === "best") open_view("week")
}
addEventListener("reminder", opened)
// A new day may have begun while the app was away.
document.addEventListener("visibilitychange", () => { if (!document.hidden && now && now.title) change({ what: "state" }) })

safely(async () => {
  now = await ask({ what: "state" })
  open_view("today")
  opened()
})()
