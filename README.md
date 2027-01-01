# Drawnday

Draw something every day. Drawnday reminds you, keeps what you drew, and helps you find your best.

- **Each day:** a reminder at your hour, an idea if you need one, and a goal: so many drawings, or so many minutes.
- **On paper or on the screen:** take a photo, choose a file, or draw in the app with pencil, pen, marker and brush, on two layers, with the pressure of a pen.
- **The sheet is cut out for you:** the app finds the paper on the table, turns it flat and takes the shadows away. You can move the corners.
- **Your best:** choose the best of a day, then of the week from a collage of all its drawings, then of the month, of two months and of half a year. There the best one so far competes again.

Everything stays on the phone. The app has no access to the network.

## Try it

Under **Actions**, open the newest run and load `Drawnday`. Unpack it, open `Drawnday.apk` on a phone with
Android 8 or newer, and allow the installation.

## How it is made

It is written in [Kravo](https://github.com/TearTyr/Kravo), which also makes the APK: no Android Studio, no Gradle, no
libraries.

| File | What |
|---|---|
| `diary.kv` | The drawings, the goal, and who is the best |
| `days.kv`, `ideas.kv` | Days, weeks and months; something to draw |
| `paper.kv` | Finds the sheet in a photo |
| `pages/` | What you see; `draw.js` is the drawing tool, `crop.js` turns the sheet flat |
| `icon.kv` | Draws the icon |
| `tests/phone.js` | Walks through the app in a browser, as a person would |

```bash
git clone https://github.com/TearTyr/Kravo kravo
(cd kravo && bash scripts/build.sh && ./kravo build android/apk.kv -o apk --allow-fs --allow-run)
./kravo/apk key drawnday.key          # once, for ever. Keep it secret, and never commit it
./kravo/apk build . --key drawnday.key --kravo ./kravo/kravo -o Drawnday.apk
```

For updates that install over the older version, put the whole text of `drawnday.key` into a secret of the
repository with the name `DRAWNDAY_KEY` (Settings, Secrets and variables, Actions).
