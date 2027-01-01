# Drawnday

Draw something every day. Drawnday reminds you, keeps what you drew, and helps you find your best.

- **Each day:** a reminder at your hour, and a goal: so many drawings, or so many minutes. If you like, a goal for the week too.
- **On paper or on the screen:** take a photo, choose a file, or draw in the studio: sheets of any size, layers, nine tools, a color wheel, and two fingers to move, zoom and turn.
- **The sheet is cut out for you:** the app finds the paper on the table, turns it flat and takes the shadows away. You can move the corners.
- **A diary:** a calendar of your drawings, a collage of each week, and the best ones.
- **Your best:** choose the best of a day, then of the week from a collage of all its drawings, then of the month, of two months and of half a year. There the best one so far competes again.

Everything stays on the phone. The app has no access to the network.

## Try it

Under **Actions**, open the newest run and load `Drawnday`. Unpack it, open `Drawnday.apk` on a phone with
Android 8 or newer, and allow the installation.

## How it is made

It is written in [Kravo](https://github.com/TearTyr/Kravo), which also makes the APK: no Android Studio, no Gradle, no
libraries, no CSS. The letters are Space Grotesk, Plus Jakarta Sans and Syne (`pages/fonts/LICENSE.txt`).

| File | What |
|---|---|
| `diary.kv` | The drawings, the goal, and who is the best |
| `days.kv` | Days, weeks and months |
| `paper.kv` | Finds the sheet in a photo |
| `screens.kv` | All screens, and what happens when something is touched |
| `look.kv` | Colors, curves and times |
| `kgp/` | The building blocks of a screen: the first piece of KGP, Kravo's own graphics platform |
| `pages/` | The painter, which draws the frames on the graphics card, and what only the phone can do; `draw.js` is the sheet of the studio, `crop.js` turns a photo flat |
| `icon.kv` | Draws the icon |
| `docs/STUDIO.md` | What the studio can do, and what comes next |
| `docs/DESIGN.md` | How it looks and moves, why, and how a screen is made |
| `tests/phone.js` | Walks through the app in a browser, as a person would |

```bash
git clone https://github.com/TearTyr/Kravo kravo
(cd kravo && bash scripts/build.sh && ./kravo build android/apk.kv -o apk --allow-fs --allow-run)
./kravo/apk key drawnday.key          # once, for ever. Keep it secret, and never commit it
./kravo/apk build . --key drawnday.key --kravo ./kravo/kravo -o Drawnday.apk
```

For updates that install over the older version, put the whole text of `drawnday.key` into a secret of the
repository with the name `DRAWNDAY_KEY` (Settings, Secrets and variables, Actions).
