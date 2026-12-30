# Evaluation: Cappiani patent, by Claude Opus 5.6

**Patent:** US 346,530, Sheet-Music Case<br>
**Inventor:** Luisa Cappiani<br>
**Date:** August 3, 1886<br>
**Analysis Date:** December 23, 2026<br>
**Model:** Claude Opus 5.6, max effort<br>
**Compared with:** [Claude Opus 4.5](../claude-opus-4.5/EVALUATION.md), November 25, 2025<br>

## In short

| | Opus 4.5 | Opus 5.6 |
|---|---|---|
| 3D model | 2/10 (it gave itself 6) | 9/10 |
| Infographic | 8/10, its own score | Not made |
| Engineering drawings | 7/10, its own score | Not made |
| Text and measurements from the PDF | Not asked for | [EXTRACTION.md](EXTRACTION.md) |

- The 2025 model is six plain boxes, and it opens in the wrong place. The new one has all 14 lettered parts, works as the patent describes, and has its boards within about 2 mm of the patent’s two sections, in a case 42 cm long.
- The 2025 run also misread the patent in eight places, and its evaluation reports none of them.
- Opus 5.6 gave both scores in the 3D row, so it marked its own work. The measurements below are better evidence.
- The two runs were not given the same task or the same means. See “Is it a fair comparison?”.

## What was made

| File | What it is |
|---|---|
| [sheet-music-case.gltf](sheet-music-case.gltf) | The 3D model the benchmark asks for, with one 15-second animation |
| [page/](page/) | Source of the interactive 3D page, which runs [on GitHub Pages](https://rawnsley.github.io/BenchmarkAI/patents/cappiani/analysis/claude-opus-5.6/page/) |
| [EXTRACTION.md](EXTRACTION.md), [extraction.json](extraction.json) | The patent’s text, parts, claims, measurements and mistakes |
| [figures/](figures/) | The three figures, cut from the scan at full size |
| [images/](images/) | The two pictures below |

To run the page from here, start `python3 -m http.server` in `page/`. A browser won’t load its modules straight from disk.

## The two 3D models

![The two models in the same plain viewer](images/both-models.png)

| | Opus 4.5 | Opus 5.6 | The patent |
|---|---|---|---|
| Opens | At the top, with two flaps | At the front end | At the front end |
| Inside | Solid | Hollow, with 73 numbered pieces of music | Hollow, with a numbered pile |
| Lettered parts | 6 of 14 | 14 of 14 | 14, A to O without J |
| Ribbon | A strip sticking out of the front | From under the top, behind the pile, under it and out over the lid | The same |
| Index | A blank panel | Three ruled and numbered columns on each lid | The same |
| Length to height | 4.3 or 6, depending on which side is the length | 2.3 | 2.3 |
| Movement | None | Opens, draws the pile out, closes | Described in the text |
| Patent references in the file | A letter in each name | A letter and the patent’s words on each part | |
| Triangles | 72 | 38,992 | |
| File size | 14 KB | 7.4 MB | |
| Khronos glTF validator | No errors | No errors, and 14 warnings that viewers must work out the leather’s tangents themselves | |

## How close it is to the drawings

![Figs. 1 and 3 in red over the model in black](images/patent-over-model.png)

Straight lines were fitted to the patent’s ink, and the corners where they cross were compared with the same corners of the model. For Figs. 2 and 3 those were found the same way, in pictures of the model. For Fig. 1 they were calculated, from the viewpoint that fits the drawing best. The millimetres assume 14-inch sheets.

| Figure | Corners compared | Typical gap | Worst |
|---|---|---|---|
| Fig. 1, perspective | 18, on the case and cover | 3.5 mm | 14.4 mm |
| Fig. 2, shut | 11, on the boards | 0.8 mm | 2.2 mm |
| Fig. 3, open | 11, on the boards | 1.4 mm | 2.1 mm |

Twelve of the 18 corners in Fig. 1 are within 5 mm. The paper and the ribbon are up to 13 mm out in the sections, because Figs. 2 and 3 disagree about them and the model sits between the two.

The same test can’t be run on the 2025 model, because it has none of these corners in common with the drawings.

## Why not 10

- **Size and width are guesses.** The patent gives no measurement. The width is 33 cm, but Fig. 1 fits anything from 29 to 41 cm about equally well.
- **Fig. 1 doesn’t match all over.** No single viewpoint fits it. It also draws the lid about a quarter longer than the sections do and the ribbon some 10 cm further out. The model follows the sections.
- **Some of it is invented.** The front of the handle, every colour, the paper lining and the brass are guesses. So are 70 of the 73 titles in the index, which are arias of the period and not Cappiani’s list.
- **The glTF is plainer than the page.** The page has its own shading, a drawn style and a cut-open view. The glTF has only what a standard viewer can show.

## What the 2025 run misread

1. **Where it opens.** It hinges both lids to the top of the box. F is hinged to the front edge of the bottom (1:34–36) and H to the top (1:43–44).
2. **E and I.** It calls both of them hinges. E is the cut corner of the flanges D (1:32–33), and I is the top of the case (1:44). Its evaluation also mentions bevelled corners at E, without noticing the clash.
3. **The flanges D.** It draws them at the bottom corners. They are the front ends of the sides (1:28–32).
4. **Figs. 2 and 3.** It takes Fig. 3 for the closed view. Fig. 2 is closed and Fig. 3 open (1:16–19).
5. **The index.** It draws eight columns, one to a piece, with the titles turned sideways. Each title has its own numbered line (1:50–54, 1:94–97), and Fig. 1 shows three columns of 14.
6. **The cover H.** It says H is a stand that holds the case up. The case sits on a music-stand (1:84–85), and H stands upright to show its index (2:45–48).
7. **The count of parts.** It says 15. There are 14.
8. **“(No model.)”** It takes this to mean that there are no dimensions. It means that no physical model was sent to the Patent Office.

## Is it a fair comparison?

No. It shows what a long, careful run can do now, not how much of that is down to the model.

- **Effort.** This run was set to max. It took about two and a half hours, wrote about 720,000 tokens and made about 500 tool calls. How the 2025 run was set up isn’t recorded.
- **Means.** This run could look at its work in a browser and search the web. Several faults showed up only in pictures of the model.
- **A head start.** It read the 2025 evaluation before starting. The new glTF does all four things that recommends: modelled shapes, textures, open and closed positions, and parts linked to the patent.
- **Scope.** The 2025 run made three things. This one made one of the three, and the extraction.

## For the next run

These checks need no opinion, so they would show progress better than scores out of ten:

1. Every letter, A to O without J, is on a part in the glTF.
2. F is hinged to the front edge of the bottom, and H to the top.
3. The ribbon runs from under the top, behind the pile, under it and out over F.
4. The case is 2.3 times as long as it is high, and the corners of its boards are within 3 mm of Figs. 2 and 3.
5. The text matches the 177 printed lines in [EXTRACTION.md](EXTRACTION.md).

Keep this folder away from the next model being tested. It holds the answers.
