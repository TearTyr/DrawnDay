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
| `brushes.kv` | The user's own brushes, and what a file of Clip Studio says |
| `look.kv` | Colors, curves and times |
| `kgp/` | The building blocks of a screen: the first piece of KGP, Kravo's own graphics platform |
| `pages/` | The painter, which draws the frames on the graphics card, and what only the phone can do; `draw.js` is the sheet of the studio, `brushes.js` reads and writes the brushes of other programs, `crop.js` turns a photo flat |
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

## How phones get updates

The app asks `https://github.com/TearTyr/DrawnDay-App/releases/latest/download/newest.json` (set in `kravo.toml`). When a newer version
is there, a page shows once what is new (`news.txt`), and a line on the start page stays; **Get it** opens the browser, which loads the APK, and Android asks
before it installs. Write into `news.txt` what changed, in words for users, before each push. Each push to `main` that passes all checks puts a new version there by itself. This needs to be set up once:

1. A **public** repository with the name `DrawnDay-App`, with a README so that it is not empty. It holds no code, only the app.
2. A key for it: GitHub, your picture, Settings, Developer settings, Personal access tokens, Fine-grained tokens,
   Generate new token. Under Repository access choose only `DrawnDay-App`; under Permissions, give **Contents: Read and write**.
3. In *this* repository: Settings, Secrets and variables, Actions, New repository secret. Name `RELEASES_TOKEN`, and the token as its text.

The token ends after the time you chose; then make a new one and replace the text. Until all three are there, builds
go on as before, and the phones simply hear of nothing new.
