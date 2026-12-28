# Cookbook: Render Aether Scene

**Audience:** AI agents operating Aether from a visual browser or terminal.  
**Input:** A scene description or existing Aether YAML.  
**Output:** Actual rendered scene, source YAML, visual evidence and constraint report.  
**Download:** this one file is the whole recipe; save it from
[the Aether site](https://sheikkinen.github.io/aether/AETHER_RENDER_COOKBOOK.md) or
[GitHub](https://raw.githubusercontent.com/sheikkinen/aether/main/AETHER_RENDER_COOKBOOK.md).

## 1. Operating contract

Aether is a deterministic composition engine, not an image generator. Use its geometry to establish framing, poses and spatial relationships before any generative rendering. Never describe a render you have not observed. Do not silently substitute missing characters with mannequins.

References:
- [Repository](https://github.com/sheikkinen/aether)
- [Agent instructions](https://github.com/sheikkinen/aether/blob/main/AGENTS.md)
- [Scene schema](https://github.com/sheikkinen/aether/blob/main/AETHER_USAGE.md)
- [Studio](https://sheikkinen.github.io/aether/)
- [Browser renderer](https://sheikkinen.github.io/aether/render.html)

## 2. Choose the execution route

| Available capability | Route |
|---|---|
| Visual browser, even without WebGL or terminal DNS | A — Browser rendering |
| Terminal with Node.js 18+ and network access | B — Headless rendering |
| Terminal with Node.js but no network; repository and required assets attached | C — Offline headless rendering |
| No working browser, source archive or suitable runtime | Blocked; report exact limitation |

Test the terminal once: `curl -sI https://github.com/sheikkinen/aether/archive/refs/heads/main.zip` answers `302` when it has network. If it reports `curl: (6) Could not resolve host: github.com`, use Route A. Terminal connectivity differs between sessions; do not assume the browser is also blocked. Do not repeatedly retry a failing network path.

## 3. Prepare the scene

Read the agent instructions and use the schema from the repository. Preserve an existing scene unless changes are needed. Start characters near their intended positions; prefer declarative constraints to manual joint angles. Specify the camera shot and clearly name all figures. Use constraints such as pose, distance, face, reach, contact and look_at, as appropriate. For two people touching (an embrace, a kiss, a carry), use the pair words `embrace`, `kiss` and `carry`, or start from a scene in `pairs/` ([AGENTS.md](https://github.com/sheikkinen/aether/blob/main/AGENTS.md) section 5, Two figures). Keep the quotes around a shot: inside `{…}` a bare comma ends the value.

Wings, a halo, a sword or a second pair of arms go on a figure as its own props, so they follow its pose: an angel is
`{name: Seraph, character: human, props: [{prop: wings}, {prop: halo}]}`, never a second figure placed behind. The
props are `wings`, `halo`, `sword` (in the right hand; `joint: wristL` for the left), `arms` (on Conan or Nefertiti),
`hand`, and for a devil `horns` and `tail`: `{name: Devil, character: conan, props: [{prop: horns}, {prop: tail, shape:
curl}]}` (tail words `hang`, `curl`, `raise`, `wrap`; horn shapes `curved`, `ram`, `straight`); at most 8 a figure ([AGENTS.md](https://github.com/sheikkinen/aether/blob/main/AGENTS.md) section 3).

### Self-contained smoke-test scene

The following uses built-in geometry, not externally downloaded character bodies:

```yaml
figures:
  - {name: Guardian, character: angel}
  - {name: Yasmine, character: yasmina}
constraints:
  - {pose: yasmine, base: kneeling}
  - {distance: [guardian, yasmine], metres: 1.2}
  - {face: guardian, toward: yasmine}
  - {face: yasmine, toward: guardian}
camera: {shot: "two-shot, on guardian and yasmine"}
```

[Open the smoke-test render](https://sheikkinen.github.io/aether/render.html#yaml=figures%3A%0A%20%20-%20%7Bname%3A%20Guardian%2C%20character%3A%20angel%7D%0A%20%20-%20%7Bname%3A%20Yasmine%2C%20character%3A%20yasmina%7D%0Aconstraints%3A%0A%20%20-%20%7Bpose%3A%20yasmine%2C%20base%3A%20kneeling%7D%0A%20%20-%20%7Bdistance%3A%20%5Bguardian%2C%20yasmine%5D%2C%20metres%3A%201.2%7D%0A%20%20-%20%7Bface%3A%20guardian%2C%20toward%3A%20yasmine%7D%0A%20%20-%20%7Bface%3A%20yasmine%2C%20toward%3A%20guardian%7D%0Acamera%3A%20%7Bshot%3A%20%22two-shot%2C%20on%20guardian%20and%20yasmine%22%7D%0A)

Expected content: an armoured winged Guardian standing and Yasmine (a plain figure) kneeling, in profile, facing one another, framed together; the report says `Status: done, nothing missed` with all four constraints met. Verified on 2026-12-23 on the live page and headless (section 9).

## 4. Route A — Interactive visual browser

1. Write the scene YAML.
2. Encode it as a URL fragment:
   ```javascript
   const url = "https://sheikkinen.github.io/aether/render.html#yaml="
     + encodeURIComponent(sceneYaml);
   ```
   If Node.js is available locally, a URL can be printed without network access:
   ```bash
   node -e 'console.log("https://sheikkinen.github.io/aether/render.html#yaml="+encodeURIComponent(require("node:fs").readFileSync(process.argv[1],"utf8")))' scene.yaml
   ```
3. Open the resulting URL in an **interactive visual browser**, not a text-only fetch.
4. Wait for the visible `Status: done…` or `Status: error…` message (the page title says the same). The CPU renderer does not require WebGL.
5. Inspect the colour, depth and pose images visually; capture screenshot evidence.
6. Read every constraint result, any `readable:` warning and any error's `Hint:` line. The page also shows the scene as it read it from the link.
7. Correct the YAML if constraints are missed or the composition is unsuitable. Open a newly encoded URL and verify again.
8. Download the PNGs with each picture's Download PNG link, where supported. Return the final scene YAML and available images. Distinguish original PNGs from screenshots.

For a long scene (about 2,000 URL characters or more), use the documented compressed fragment form:

```bash
node -e 'console.log("https://sheikkinen.github.io/aether/render.html#z="+require("node:zlib").deflateRawSync(require("node:fs").readFileSync(process.argv[1])).toString("base64url"))' scene.yaml
```

For shot lists, use the documented `#beats&yaml=` route.

## 5. Route B — Terminal with network access

Download the repository in a clean working directory:

```bash
curl --connect-timeout 15 -fSL \
  https://github.com/sheikkinen/aether/archive/refs/heads/main.zip \
  -o aether.zip
unzip -tq aether.zip
unzip -q aether.zip
cd aether-main
node --version
```

Node.js 18 or newer is required. The repository bundles the rendering dependencies; no npm install is required. Read the extracted AGENTS.md before staging the scene.

Fetch only the assets required by the scene. Mannequin, Angel and Yasmine need nothing; Conan and Nefertiti need the character release:

```bash
node tools/fetch-characters.mjs  # rigged bodies and skins (characters-cc0 release, about 59 MB)
```

If that fails with a network error while `curl` works (Node's own download may not use the session's proxy), fetch the files with `curl` instead:

```bash
for f in conan.json conan.bin conan-skin.png human.json human.bin human-skin.png LICENSE.txt; do
  curl -fSL "https://github.com/sheikkinen/aether/releases/download/characters-cc0/$f" -o "dist/models/$f"
done
```

Animals and props, only for scenes that name them:

```bash
mkdir -p dist/models/animals dist/models/props
for f in alpaca bull cow deer donkey fox horse horse-white husky shiba-inu stag wolf triceratops-standing; do
  curl -fSL "https://github.com/sheikkinen/aether/releases/download/animals-cc0/$f.glb" -o "dist/models/animals/$f.glb"
done
for f in triceratops.glb cross.glb hill.glb LICENSE.txt; do
  curl -fSL "https://github.com/sheikkinen/aether/releases/download/props-cc0/$f" -o "dist/models/props/$f"
done
```

(Fetch only the files the scene names; `node tools/fetch-animals.mjs` and `gh release download <release> -R sheikkinen/aether` do the same where Poly Pizza or the GitHub CLI is reachable.) Verify fetch success; the repository ZIP does not include release assets.

Save the YAML as `scene.yaml` inside the extracted repository, then:

```bash
node render.mjs scene.yaml out/ --strict
```

For a scene with beats:

```bash
node render.mjs scene.yaml out/ --beats --strict
```

Capture the exit code and standard error. Strict mode exits 1 if constraints are missed. Review warnings even when the command succeeds.

Expected files for a normal render are:

- `out/aether-rgb.png`
- `out/aether-depth.png`
- `out/aether-ink.png`
- `out/aether-mask.png`
- `out/aether-pose.png`
- `out/keypoints.json`
- `out/scene.yaml` (solved scene)

With `--beats`, each beat gets the same files in `out/<beat name>/`, and `out/beats.json` lists them.

Inspect the images visually, not just filenames or dimensions. Correct scene YAML and render into a fresh output directory for each iteration. Preserve the final solved YAML.

## 6. Route C — Offline terminal

Use an attached repository archive and, when needed, the matching release assets. Extract the archive and use Route B from its Node.js verification step, skipping network fetches.

Built-in mannequin, angel and Yasmine geometry can be used without release downloads. Rigged Conan and Nefertiti bodies require the corresponding release assets under `dist/models/` (`conan.json` and `conan.bin`, `human.json` and `human.bin`); `look: textured` also needs the skins (`conan-skin.png`, `human-skin.png`). See the [characters release](https://github.com/sheikkinen/aether/releases/tag/characters-cc0) and AGENTS.md for filenames. A missing body is drawn as the mannequin, with a warning. Treat that warning as failure when the requested character appearance matters.

If the needed assets are unavailable, switch to Route A or request the missing archive/assets. Do not falsely claim to have rendered a textured body.

## 7. Diagnose and iterate

| Observation | Action |
|---|---|
| Terminal DNS failure (curl exit 6) | Use Route A; do not assume browser DNS failure |
| Text browser says a file "is not accessible via this tool" | It refuses non-page files (zip, glb); use Route A in the visual browser |
| WebGL context cannot be created | Use the CPU browser renderer; no GPU required |
| Missing body/animal/prop warning | Fetch or attach the appropriate release assets, then rerender |
| Constraint missed | Adjust initial positions, distances or targets based on the reported miss |
| Cropped, occluded or unsuitable composition | Change camera shot or spatial constraints and inspect again |
| Blank view or render error | Record the visible status and exact error; use the documented hint |
| No visual access to output | Mark visual acceptance as unverified, even if the command succeeds |

Keep a bounded iteration loop. After three unsuccessful composition corrections, report the remaining issues and show the best actual render rather than claiming success. Increase this budget only if the task explicitly warrants it.

## 8. Acceptance and deliverables

- [ ] Aether generated the geometry; no substitute image-generation render.
- [ ] Requested figures, poses, camera and composition are visually confirmed.
- [ ] Correct models are present; no silent fallbacks.
- [ ] RGB, depth and pose PNGs delivered if available; clearly label screenshots.
- [ ] Final source YAML and solved YAML (where available) delivered.
- [ ] Constraint misses, warnings, runtime errors and unverified checks disclosed.
- [ ] Every `overlap:` line read: `clear` or `touch`, or the depth disclosed (`--strict` fails past 3 cm).
- [ ] Grips asked for (`hands:`) are visible in a close-up on the hand, and no `not shown` line is left unexplained
      (a fingerless figure shows a grip only with the `hand` prop on that wrist and the hand model fetched).
- [ ] Praying or other own-hands `contact`: the line reads `met (… cm, palms N°, fingers N° from up, N° apart, tips N cm, thumbs in)`;
      a `MISSED by tips`, `fingers` or `palms` part is a pose that does not read, so move the meeting point (AGENTS.md § 5 Hands).
- [ ] A pair word's line reads `met`, its `overlap:` line says `contact (asked)` and its `arms:` line says `clear`; look at a close-up on the touching parts (`on a.lips and b.lips` for a kiss).
- [ ] Each named close-up looked at (the render page draws them after the main pictures; `#closeup=<name>&` alone).

Report: execution route, final status, visual description, constraints, files, remaining limitations. A successful command alone is not visual acceptance.

## 9. Observed environment evidence (2026-12-23)

| Test | Result |
|---|---|
| Aether studio in a cloud agent's visual browser | Actual standing Guardian rendered |
| Pose preset change | Actual kneeling Yasmine rendered |
| WebGL initialization | Failed: context could not be created, GL_VENDOR and GL_RENDERER disabled |
| Software rendering in studio | Worked; viewport displayed PERSPECTIVE / RGB / CPU and 800 × 450 preview |
| Terminal archive download in one session | Passed, exit 0, approximately 863 KB, ZIP integrity passed |
| Terminal download in another session | Failed, curl exit 6, could not resolve github.com |
| Text browser opening the ZIP or a `.glb` | Refused: "not accessible via this tool" |
| `render.html` with the smoke-test link (live site, Aether a72fadc) | `Status: done, nothing missed`, 4 of 4 constraints met, CPU renderer, Download PNG links |
| `render.html` with a browser agent whose WebGL was off | Rendered and reported for four briefs (B-24 acceptance) |
| `node render.mjs` headless, smoke test and a Conan–Nefertiti two-shot | Exit 0, all constraints met, all seven output files written |

Verify the route in the executing session rather than treating this evidence as proof for your own environment.
