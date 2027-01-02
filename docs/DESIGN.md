# How Drawnday looks, moves and is drawn

## The idea

Bold like a poster, quiet like a sketchbook. Persona 5 showed how much energy type and angles can have; nothing of
its pictures, letters or screens is used here.

- **The split word.** A very large word (the day, the month, the date) runs into a leaning slab and changes its color
  where it crosses. It is the one thing that makes a still picture of this app recognizable without its name.
- **The cut.** Every slanted edge leans by the same 25 degrees: slabs, buttons, switches, the days of the calendar,
  the steps of a goal, the icon, and the edge behind which a page comes in.
- **Red means now.** Today, a goal as it fills, where a drawing begins and where it is kept. On the first page the
  slab fills from below with the goal of the day and runs into the button; when the goal is reached, the slab is full
  and the button turns to paper. In the calendar the slab fills with the days that were drawn on.
- **Paper means chosen or done.** The chosen tool, the day of an older drawing, the best ones.
- **Your drawing is the picture.** In the diary it stands whole, and nothing ever lies on it. The app never says what
  to draw. Only an empty sheet carries a stroke: the one of the name.

| Letters | Where | Rules |
|---|---|---|
| Space Grotesk, 700 | The split words, large numbers, the button to draw | As large as the room allows, set tight (-5.5%), a few letters at a time |
| Space Grotesk, 500 | Titles, the days of the calendar | 17 to 28 points |
| Syne, 800 | The name of the app, and "BEST" | Nowhere else, so that it stays a feast |
| Plus Jakarta Sans | Everything that is read or pressed | 12 points and more, grows with the phone's setting |

| Color | Dark | Light | |
|---|---|---|---|
| ground | `#160d11` | `#f5e9ec` | |
| raised | `#27161e` | `#e9d5db` | An empty slab, what is not chosen |
| ink | `#f5e9ec` | `#160d11` | Words, and paper |
| now | `#f0586c` | `#c22f4b` | The red |
| wine | `#7a4356` | `#a8808c` | The second blade, and what cannot be pressed now |
| desk | `#2c2c2e` | `#c9c9cb` | Around a sheet. Without color, so that it does not change how colors look |

No gradients, no glow, no round cards. Colors, curves and times stand in `look.kv` and nowhere else. A test there
checks that words can be read on what lies below them (WCAG: 4.5 to 1, and 7 to 1 for the main ink).

## The screens

| Screen | What it is made of |
|---|---|
| Home | The split day, the slab of the goal, your last drawing (or the one that is not finished) up to the edge, the button to draw |
| Month, week | The split month or the split days, arrows beside it; each day with a drawing shows a cut of it |
| Best | "BEST" on paper, the best drawing so far, then all rounds |
| One drawing | The whole picture, the split date, five steps for how much you like it (read aloud as "stars"), words |
| Settings | The goal as a very large number, the week as rising steps, and the backup. Without a page (`native/`): five short groups, each line says how it is set, and what is rarely changed opens where it is touched |
| Studio | The sheet has the whole screen. Thin symbols float over it, one small bar holds the tools, and cards open from their symbols. All of it fades while a finger draws |

## The new look (`native/`)

The same pages with less on them, like a printed art magazine that moves. `NOW.airy` in `screens.kv` turns it on; the released app
does not have it yet.

- **Instrument Sans, and only that** (Open Font License). 400 for sentences, 500 for labels and the ways, 600 for headings, 700 seldom. Ordinary writing in place of capitals, and no widened letters: size and weight say what matters.
- **Lines and brackets in place of filled shapes.** What is to be pressed first stands in brackets. The leaning edge stays where a drawing is.
- **Each way says what it does** in a small line below its name, so that a newcomer needs no help.
- **Red still means now:** the goal as it fills, and today.
- **A turned phone is a page of its own:** the places to go to stand on the left, the day and its drawing beside them, and what can be done on the right.
- **The opening** (`native/intro.kv`, 3.2 seconds, once a day): a hit, cut strips of very large letters, a blue room with tubes of light, the name. Then the name becomes the page: "day" flies into the end of today's weekday, a tube of light becomes the edge of the drawing, the drawn line becomes the line of the goal, and the rest breaks away, all within 0.6 seconds. Its last picture is the ground of every page. A touch leads there at once.
- **Between pages** one narrow blade runs ahead, the heading comes out of a mask, and after 0.34 seconds (back: 0.28) all is there. Everything can be touched from the first moment.
- **The ground drifts**, so slowly that nobody sees it move, and rests when the phone lies still.
- **Motion graphics** is a switch in the settings, and a phone that asks for less movement is obeyed. Without them there is no opening, no blade and no drift; pages are there at once, and what is pressed still answers.

## How a screen is made

There is no CSS and no HTML page. In the manner of GPUI, a screen is a function that gives a tree of boxes:

```text
event  ->  screens.kv  ->  kgp/ui.kv  ->  one frame  ->  pages/painter.js  ->  graphics card
          what is there    where it is    flat lists     one small shader
```

```ruby
ui.div().row().gap(12).pad(24).bg(c.raised).children([
    ui.text("Start drawing").font("title").size(24),
    ui.div().grow(),
    icon("next")
]).on_press(draw_now)
```

- **`kgp/ui.kv`** is the first piece of [KGP](https://github.com/TearTyr/KGP), at the commit that `.github/workflows/apk.yml` names: rows, columns, room that is shared, words that break, scrolling, what
  can be pressed. It knows nothing of Android, of a browser or of this app.
- **The frame** is all that crosses the border: boxes, letters, pictures, lines, and groups that move.
- **The painter** draws equal pieces with one shader, letters from an atlas, and moves things by itself, so the
  program sleeps while something glides. When nothing moves, nothing is drawn.
- **New things are easy:** a color is a line in `look.kv`, a page is a function in `screens.kv`.

**What is not native yet.** The painter and the studio's sheet are JavaScript and WebGL inside Android's WebView.
They go when Kravo can open a surface on Android by itself (package K4 of the KGP plan) and has the studio's engine
(K13). The screens, the kit, the look and the frames stay. The frame is JSON until Kravo has packed lists (L1).

## What moves

| When | What |
|---|---|
| The first start of a day | The name comes up, the stroke is drawn, and the first page cuts over it. A touch skips it |
| Another page | Two blades, red and wine, run ahead of it along the cut; then the slab slides in behind its word |
| Another page, without a page of the browser (`native/`) | A camera: the page before goes back, aside and darker, and is seen between four blades of different width; the new one comes from closer up, and its parts one after the other, a little too far and back |
| A drawing is opened | It grows out of the place that was touched, and the slab cuts through the date |
| Another month or week | Only the days turn, from their side, without blades |
| Something else is chosen | The mark glides there: tabs, navigation, tools, switches |
| A finger draws | The sliders go aside, and come back half a second after it |

Nothing moves in circles, and nothing moves by itself. A page takes 0.4 seconds, and can be touched at once.

With "remove animations" in Android's settings, everything is simply there.

## Checked, and not checked

`tests/phone.js` walks through the app with a finger, finds things by their words as a screen reader does, and
takes pictures: dark and light, 320 to 1100 points wide, held sideways, with letters 30% larger. One more check
makes sure that no frame is drawn while nothing happens.

Measured on one 2.1 GHz core with 1,000 drawings: 1 to 2 ms from an event to its frame, 6 ms for the page "Best",
24 ms for the first one. The diary itself needed 6.7 seconds for a change then, and needs 0.01 now.

Only a real phone can show: how it feels under a finger, 120 pictures a second, battery, TalkBack, and the phone's
own keyboard.
