# Drawnday

Draw something every day. Drawnday reminds you, keeps what you drew, and helps you find your best.

- **Each day:** a reminder at your hour, and a goal: so many drawings, or so many minutes. If you like, a goal for the week too.
- **On paper or on the screen:** take a photo, choose a file, or draw in the studio: sheets of any size, layers, nine tools, a color wheel, and two fingers to move, zoom and turn.
- **Your own brushes:** from Clip Studio Paint (`.sut`), Procreate (`.brush`, `.brushset`), Infinite Painter (`.prbr`, `.przp`), Photoshop (`.abr`), or any picture as a tip. Tune them, and share them as files for Infinite Painter or for a friend with Drawnday. The app says what is not as in the original.
- **The sheet is cut out for you:** the app finds the paper on the table, turns it flat and takes the shadows away. You can move the corners.
- **A diary:** a calendar of your drawings, a collage of each week, and the best ones.
- **Your best:** choose the best of a day, then of the week from a collage of all its drawings, then of the month, of two months and of half a year. There the best one so far competes again.

Everything stays on the phone. The app uses the network for one thing: at each start it asks whether a newer version is there.

## Try it

**[Get the newest version](https://github.com/TearTyr/DrawnDay/releases/download/newest/Drawnday.apk)**, open the file on a phone with Android 8 or
newer, and allow the installation. It installs over an older version and keeps your drawings; do not remove the app to update it.

## How it is made

It is written in [Kravo](https://github.com/TearTyr/Kravo), which also makes the APK, and its screens with [KGP](https://github.com/TearTyr/KGP), Kravo's own graphics platform: no Android Studio, no Gradle, no
libraries, no CSS. The letters are Space Grotesk, Plus Jakarta Sans and Syne (`pages/fonts/LICENSE.txt`).

| File | What |
|---|---|
| `diary.kv` | The drawings, the goal, and who is the best |
| `days.kv` | Days, weeks and months |
| `files.kv` | Keeps the diary and the brushes so that they are never half written, and never writes over a file that it cannot read |
| `paper.kv` | Finds the sheet in a photo |
| `screens.kv` | All screens, and what happens when something is touched |
| `brushes.kv` | The user's own brushes, and what a file of Clip Studio says |
| `look.kv` | Colors, curves and times |
| `native/` | The same screens as an app without any web page, in the new look, with its own opening. A second app, with a diary of its own; not released. Missing: the studio, moving the corners of a photo, brush files |
| `pages/` | The painter, which draws the frames on the graphics card, and what only the phone can do; `draw.js` is the sheet of the studio, `brushes.js` reads and writes the brushes of other programs, `crop.js` turns a photo flat |
| `icon.kv` | Draws the icon |
| `docs/STUDIO.md` | What the studio can do, and what comes next |
| `docs/DESIGN.md` | How it looks and moves, why, and how a screen is made |
| `tests/native.sh`, `tests/cost.sh` | Try `native/` on Android's own phone, and measure it beside the released app |
| `tests/phone.js` | Walks through the app in a browser, as a person would |

```bash
git clone https://github.com/TearTyr/Kravo kravo
git clone https://github.com/TearTyr/KGP kgp
(cd kravo && bash scripts/build.sh && ./kravo build android/apk.kv -o apk --allow-fs --allow-run)
./kravo/apk key drawnday.key          # once, for ever. Keep it secret, and never commit it
./kravo/apk build . --key drawnday.key --kravo ./kravo/kravo -o Drawnday.apk
```

For updates that install over the older version, put the whole text of `drawnday.key` into a secret of the
repository with the name `DRAWNDAY_KEY` (Settings, Secrets and variables, Actions).

## How phones get updates

The app asks `https://github.com/TearTyr/DrawnDay/releases/download/newest/newest.json` (set in `kravo.toml`). When a newer version
is there, a page shows once what is new (`news.txt`), and a line on the start page stays; **Get it** opens the browser, which loads the
APK, and Android asks before it installs. Write into `news.txt` what changed, in words for users, before each push. Each push to
`main` that passes all checks puts a new version there by itself. Phones can only read it while this repository is public.
