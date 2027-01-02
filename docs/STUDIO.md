# The studio: where it goes

DrawnDay reminds you to draw, and is the place where you draw. The studio aims at the depth of Clip Studio Paint EX and
the ease of Procreate, on an Android phone first and on tablets too. Nothing is copied from either: no code, no icons,
no brushes. iPhone and iPad are not a target.

## Three rules

1. **The canvas comes first.** It has the whole screen. Symbols float over it, one small bar holds the tools, and every
   setting sits in a card that opens from its symbol and closes with a touch beside it. (Reference: Infinite Painter.)
2. **Less room, not less power.** What a PC shows in four panels is one card here, never left out.
3. **Nothing is done until it was tried.** Each step has a check in `tests/phone.js`, and a build goes out only when all pass.

## What is there

| | |
|---|---|
| Sheets | Ten sizes from 1280 × 720 to A4 with 300 dpi, or any size from 64 to 4096 points |
| Layers | As many as the sheet's size allows (29 for a sketch), 17 blends, opacity, clipped to the layer below, locked shape, copy, merge, order, small pictures |
| Tools | Pencil, charcoal, pen, liner, marker, soft brush, airbrush, smudge, and an eraser with the shape of any brush. Size, opacity and a steady hand for each stroke |
| By one touch or pull | Fill (how alike, closing small gaps, one layer or all), gradient, line, box, oval with the brush in the hand, symmetry, clear |
| Choosing | Lasso, area, wand; add, take away, the rest, copy to a new layer, clear. Every tool then works only there |
| Move | One finger moves, two turn and scale, and two symbols turn it over. It can go back until it is laid down, and is one step afterwards |
| Your brushes | In from `.sut`, `.brush`, `.brushset`, `.prbr`, `.przp`, `.abr` and pictures; out as `.prbr` and `.przp`. Folders, tuning of spacing, scatter, turn, grain and more, and a list of what is not as in the original |
| Colors | Wheel, code, dropper, 14 ready colors and 6 of your own |
| Hand | Two fingers move, zoom and turn. Two tap: undo. Three tap: redo. Hold still: take the color |
| Safety | Kept by itself after 15 seconds of rest and when the app goes away; the old copy stays until the new one is whole |
| Files | Every drawing keeps its layers as OpenRaster (`.ora`), which Krita and GIMP open |

## What comes, in this order

| | Step | Done when |
|---|---|---|
| 1 | **Brushes, the rest:** our nine tools as data too, wet edges, mixing of wet paint, two brushes in one, favorites, a copy of a brush | Every tool above is such data, and a stroke that was recorded gives the same picture again |
| 3 | **Export and share** of drawings: PNG, `.ora` | A friend opens what you sent |
| 4 | **PSD** in and out, with names, groups, strength, blends and masks. What cannot be kept is named before it is lost | Krita and Photoshop show the same picture |
| 5 | Folders of layers, masks, bending a piece with a mesh | A whole illustration is made without another app |
| 6 | Rulers, perspective, text, more colors in a gradient, correction layers | |
| 7 | **Tablet:** the cards can stay open at the side | Used for a day on a real tablet |
| 8 | **Animation:** frames, timeline, onion skin, camera, sound; GIF and MP4 | A cut of 24 pictures is made on the phone |
| 9 | Comics: pages, panels, balloons, webtoon in pieces | |

KGP takes over the drawing of screen and strokes when it is ready (packages K12 and K13 of its plan). The steps above do not wait
for it: brushes, layers and files are data, and move with us.

## Limits that are known

- Layers are kept whole and not in tiles, so a 4096 × 4096 sheet has room for two.
- What is chosen is not a step of "Undo" by itself; only moving it is.
- A piece loses a little sharpness each time it is turned or scaled and laid down.
- The sheet has 8 bits for each color and no color profile. Print work needs more.
- A finger has no pressure. Speed stands for it; a pen that knows pressure is used as it is.
- Brush files were tried with 205 brushes of 21 Procreate sets and 15 of Clip Studio. What we write for Infinite Painter follows its
  format as others found it out; nobody has opened it in Infinite Painter itself yet.
- Brush tips that Clip Studio keeps closed in its file stay closed. The tip is then round, and the app says so.
- `.procreate` files are not brushes, and no promise is made for them.

## Learning from others

We read how a file is built and write our own code in our own words.

| Project | License | Use |
|---|---|---|
| CanderFlower/brush-bridge | MIT | The best notes on `.sut` and Procreate's brushes |
| hairbui76/veskra | MIT or Apache | Notes on Infinite Painter's brushes |
| happydemao/brushconv | MIT or Apache | Settings of Procreate, Photoshop and Infinite Painter; its brush sets as a local test |
| aumlette-lab/procreate-brush-decoder | MIT, by its README | What the settings of a Procreate brush mean |
| tohsakarat/Brush-Converter | CC BY-NC-SA | Its sample as a local test. The owner has the author's permission; the code is not needed, as the others cover every format |
| smallertrixie/gddg (InkFlow) | none given | The repository holds no source code, only build files (seen on 1 January 2027) |

Brushes that come with Clip Studio or Procreate, or from their shops, belong to others. Users may load their own; the app ships only ours.

## Updates and money

- **Updates:** the app looks at a small public file with the newest version, says so, and Android asks before it installs. GitHub
  hosts the file and the APK for nothing. No account and no server of our own. The README says how it is set up.
- **Money, without spoiling it:** the app stays free and whole. First tips (Ko-fi, GitHub Sponsors), then our own brush packs. No
  advertisements over a drawing, and no subscription for what runs on the phone alone.
- **Servers** only when something needs them, such as a copy of the drawings in the cloud. Android's own backup and sharing come first.
