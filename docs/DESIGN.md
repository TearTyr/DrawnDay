# How Drawnday looks, moves and is drawn

## The idea

One angle, one line, one picture.

- **The cut.** Every slanted edge leans by the same 25 degrees: the sheet on the first page, the days of the
  calendar, buttons, switches, sliders, the icon, and the edge behind which a page comes in.
- **The line of the day.** The one place with a gradient. It is drawn from behind the sheet to the pencil as the
  goal of the day is reached. A full line means: done.
- **Your drawing is the picture.** The first page shows the sheet that is not finished, or the last drawing of
  today, or an empty sheet. Nothing is there for decoration only, and the app never says what to draw.

What was taken from the owner's reference picture: the dark ground, the slanted picture, the line that runs around
it, the large letters, the calm. What was left out: the name twice on one page, the glow, the ring, small words in
capitals, encouraging phrases, a stock portrait, icons without a job.

| | |
|---|---|
| Space Grotesk | Titles and numbers |
| Plus Jakarta Sans | Everything that is read or pressed |
| Syne | Only the name, when the app opens |
| Pink | Where a drawing begins, and the end of the line |
| Gray without color | The desk around a sheet, so that it does not change how colors look |

Colors, curves and times stand in `look.kv`, for dark and light phones, and nowhere else. A test there checks that
all words can be read on what lies below them (WCAG: 4.5 to 1, and 7 to 1 for the main ink).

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

- **`kgp/ui.kv`** is the first piece of KGP: rows, columns, room that is shared, words that break, scrolling, what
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
| The first start of a day | The name comes up, the line is drawn, and the first page cuts over it. A touch skips it |
| Another page | It comes in behind the leaning edge, over the one before |
| A drawing is opened | It grows out of the place that was touched |
| The goal comes nearer | The line goes on |
| Another month or week | It comes in from its side |

With "remove animations" in Android's settings, everything is simply there.

## Checked, and not checked

`tests/phone.js` walks through the app with a finger, finds things by their words as a screen reader does, and
takes pictures: dark and light, 320 to 1100 points wide, held sideways, with letters 30% larger. One more check
makes sure that no frame is drawn while nothing happens.

Measured on one 2.1 GHz core with 1,000 drawings: 1 to 2 ms from an event to its frame, 6 ms for the page "Best",
24 ms for the first one. The diary itself needed 6.7 seconds for a change then, and needs 0.01 now.

Only a real phone can show: how it feels under a finger, 120 pictures a second, battery, TalkBack, and the phone's
own keyboard.
