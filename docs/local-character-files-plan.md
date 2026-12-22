# Plan: open character files from disk

Operator, 2026-12-22: "plan and add the button" (an "Open character files…" button, so the GitHub Page can use a
user's own bodies and skins, loaded from their disk into their browser only).

## Goal

On the GitHub Page, or any copy of the studio without `dist/models/` and `dist/references/`, a user picks the files of
their own characters and uses them as if they were installed: the character becomes choosable, its textured look works,
and Draw finds its reference. Nothing is uploaded; the files live in the tab until it is closed.

Done when: on a studio served with no private files, picking a character's folder makes "(model missing)" disappear
from that character, the figure shows the body, and the textured look wears its skin or drawn views.

## How

- Characters name their files by path: `models/<name>.json` and `.bin` (body), `models/<name>-skin.png` (baked skin),
  `references/<name>-<view>.png` (drawn views) and `references/<name>.png` (Draw's reference). The studio reads them
  through three calls: the model loader in `app.js`, the drawn-view reader in `editor/figures.js`, and the reference
  reader in `draw-panel.js`.
- A new module `dist/editor/local-files.js` keeps the picked files by file name and gives `readLocalFirst(path)`: the
  picked file with the path's file name if there is one, else the usual fetch. The three calls use it.
- Two buttons under Figures: **Character files…** (any files) and **Character folder…** (a whole folder with its
  subfolders, e.g. a character's build folder with `references/` inside). Picking more adds to what was picked.
- After a pick: the models are loaded again (only the ones not yet loaded), the character menu is rebuilt (names and
  "(model missing)"), drawn views that failed or were not loaded are forgotten so they load again, and the scene is
  redrawn. The status line says how many files were taken and which characters became ready.
- A file name the studio does not ask for is kept but unused. A body already loaded is not replaced by a later pick (reload the page to change it). A file that cannot be read shows its error in the status line.

## Not in scope

New characters (a character still needs its file in `dist/characters/`), saving picked files between visits,
command-line tools (they read `dist/` directly).

## Checks

- A unit test for the file-name lookup (picked file wins; otherwise the fetch; subfolders ignored).
- In a browser, from a plain static server with no `models/` body files and no `references/`: pick a body folder, the
  character becomes choosable and builds; pick a drawn-views folder, the textured look wears it.
- A separate reviewer reads the change.
