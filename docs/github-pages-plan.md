# Plan: Aether studio as a GitHub Page

Operator, 2026-12-22: "plan publishing as github page. add card collapsing option - collapse render & export by
default as it would not work if local server is not running."

## Goal

Anyone with the link opens the Aether studio in a browser, poses mannequins, sets the camera and saves RGB, depth and
pose pictures, with nothing installed. A user with a local ComfyUI can also draw from the page.

Done when: the page at `https://sheikkinen.github.io/aether/` loads with no console errors, a visitor can pose a
figure and save each picture, and the Draw card connects to a local ComfyUI given its address.

## What the page is

`dist/` is already a static site (about 2.6 MB): HTML, ES modules and vendored Three.js, no build step. `serve.mjs`
only serves those files and forwards `/comfy/` to ComfyUI. On a Page there is no server, so:

| Part | On the Page |
|---|---|
| Editor, poses, cameras, RGB/depth/pose views, exports, Save view, scene YAML in and out | works as is (all in the browser) |
| Mannequin figures, angel, wings, second arms, halo, sword | works (geometry in the repo) |
| Pose and motion files, background and overlay pictures picked from disk | works |
| Human body, Nefertiti, full figure, textured Conan (`dist/models/`, `dist/references/`) | not published: gitignored and private; menus show "(model missing)" |
| Animals (12 Quaternius and, since 2026-12-22, the standing Triceratops; CC0) and the move library (Quaternius UAL 1-2, CC0) | optional, about 27 MB: step 3 |
| `dist/pictures/`, `dist/motions/` | gitignored; a scene's pictures are picked with it in Import |
| Draw (ComfyUI) | needs a local ComfyUI and an address setting: step 2 |
| `render.mjs`, `draw.mjs`, director scripts | Node tools, stay local |

## Steps

1. **Collapsible cards (done, 2d7c46b).** Every section heading folds its card; Render & export and Draw start
   folded, the choice is remembered per browser. The status line moved to the footer so it shows while cards are
   folded. Note: Render & export itself works without a server (it renders in the browser); only Draw needs ComfyUI.
2. **ComfyUI address (done).** A ComfyUI field and Connect button in the Draw card; the page link's `?comfy=`, then the saved address, then `/comfy` on this machine. A public page connects only when asked. `draw-panel.js` always uses `/comfy`. Make it configurable: `?comfy=http://127.0.0.1:8199` or a
   field in the Draw card, kept in localStorage; `/comfy` stays the default under `serve.mjs`. The README tells the user
   to start ComfyUI with `--enable-cors-header https://sheikkinen.github.io`. Chrome asks the visitor once before a
   public page may reach a program on their own machine (local network access); say so in the card's note. When
   ComfyUI cannot be reached, the card says why and the rest of the studio is unaffected.
3. **Animals and moves on the Page (done, in the workflow).** Poly Pizza answers 403 to GitHub's runners, so the animals come from the `animals-cc0` release of this repository (the same CC0 files, uploaded once, 2026-12-22); the moves still come from OpenGameArt. A workflow step runs `node tools/fetch-animals.mjs` and
   `node tools/fetch-motions.mjs` before upload, so the CC0 models ship with the Page but stay out of git. Skip if the
   download sources are unreliable; the menus then say "(model missing)".
4. **Publish workflow (done: `.github/workflows/pages.yml`).** `.github/workflows/pages.yml`: on push to main, run `npm test`, then (step 3), then
   `actions/upload-pages-artifact` with `path: dist` and `actions/deploy-pages`. Pages cannot serve `dist/` from a branch
   directly (only root or `docs/`), hence the workflow. The gitignored folders are never in the checkout, so no
   private model or skin can reach the Page.
5. **Check before going live (done 2026-12-22).** Result: the built site ran from a plain file server with 12 animals, 87 moves, 4 Draw workflows, RGB/depth/pose exports, Render & export and Draw folded; the only missing files were the private bodies (menus say "model missing") and `/comfy`. Found and fixed: a textured look whose drawn views are missing now says so instead of "Loading…" forever. A separate check found no private model, skin, reference, picture or secret in the build.
   Plan: Run the built artifact locally with a plain static server (no `/comfy`), open it in a
   browser: no console errors, every card, each export, Import of a scene with its picture, Draw showing its
   "not reachable" message. A separate checker reads the artifact's file list for anything from `models/`,
   `references/` or `pictures/`.
6. **Go live (operator).** Repository Settings → Pages → Source: GitHub Actions. This is a live page: the operator's
   decision and click. Add the link to the README.

## Not in scope

Server-side rendering, accounts, saving scenes online, publishing private bodies or skins.

## Risks

- Search engines index the page; the repository is already public, so nothing new is exposed.
- A visitor's browser may block the local ComfyUI call; Draw is then off and the rest works.
- The page is the same code as main: a broken push breaks the Page. The workflow runs the tests first.

## Addendum 2026-12-23

- The page now has 13 animals (the twelve Quaternius animals and the standing Triceratops, `animals-cc0`) and three
  props (the fallen Triceratops, the wooden cross and the hill, `props-cc0`); the workflow checks for all three props.
- Step 6 is done: the README links the page at its top.
- The move count above (87) was read from the built page on the day; the README says 86. Both come from the two
  Quaternius files fetched by `tools/fetch-motions.mjs`, not from this repository.
