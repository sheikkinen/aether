// Fetch the released characters (B-23): Conan, Nefertiti (`human`), Nefertiti full figure (`human-full`) and the Hyborian
// woman and man (B-29) from the
// characters-cc0 release of this repository, CC0 (see its LICENSE.txt). Bodies and skins go into dist/models/, Conan's
// references into dist/references/, the hand prop's model (B-26), the horns' and tail's (B-30), the mouth shapes and three MPFB bodies (2026-12-27). They are not part of the repository. Usage: node tools/fetch-characters.mjs [--force]
import {mkdir, stat, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const RELEASES = 'https://github.com/sheikkinen/aether/releases/download/';
const VIEWS = ['front', 'frontLeft', 'left', 'backLeft', 'back', 'backRight', 'right', 'frontRight'];

/** Every released file and the folder under dist/ it belongs in. */
export const CHARACTER_FILES = [
  ...['conan.json', 'conan.bin', 'conan-skin.png', 'conan-skin-realistic.png', 'conan-base.png',
    'human.json', 'human.bin', 'human-skin.png', 'human-base.png',
    'human-full.json', 'human-full.bin', 'human-full-skin.png', 'human-full-base.png', 'LICENSE.txt'].map(file => ({file, folder: 'models'})),
  // B-29: Nefertiti full figure's Conan-book skins, the Hyborian woman and man (and the man's plain twin) with their
  // realistic and drawn skins, and the genital prop's model.
  // They are in the characters-cc0-2 and props-cc0-2 releases, optional until those are published.
  ...['human-full-skin-conan-ivory.png', 'human-full-skin-conan-bronze.png',
    ...['hyborian-woman', 'hyborian-man', 'hyborian-man-plain'].flatMap(body =>
      [`${body}.json`, `${body}.bin`, `${body}-skin-realistic.png`, `${body}-skin-drawn.png`])]
    .map(file => ({file, folder: 'models', optional: true, release: 'characters-cc0-2', make: 'game-engine tools/aether/make_body.py and tools/glb-to-character.mjs'})),
  ...['genitals.json', 'genitals.bin'].map(file => ({file, folder: 'models', optional: true, release: 'props-cc0-2', make: 'node tools/cut-genitals.mjs'})),
  ...['conan.png', ...VIEWS.map(view => `conan-${view}.png`)].map(file => ({file, folder: 'references'})),
  // The hand prop's model (B-26), cut from human.bin: until the release holds it, `node tools/cut-hand.mjs` makes it.
  ...['hand.json', 'hand.bin'].map(file => ({file, folder: 'models', optional: true, make: 'node tools/cut-hand.mjs'})),
  // The devil props' models (B-30), built in Blender: until the release holds them, tools/make-devil-props.py makes them.
  ...['horns.json', 'horns.bin', 'tail.json', 'tail.bin'].map(file => ({file, folder: 'models', optional: true, release: 'props-cc0-2', make: 'blender -b --python tools/make-devil-props.py'})),
  // Added 2026-12-27, from the characters-cc0-2 and props-cc0-2 releases (docs/releases/): the mouth shapes (mouth.js), and MPFB bodies opened
  // as local characters (`character: "local:dismas.glb"`) with the breast add-on they can be built with.
  ...['human.mouth.json', 'human-full.mouth.json', 'conan.mouth.json'].map(file => ({file, folder: 'models', optional: true, release: 'characters-cc0-2', make: 'game-engine tools/nefertiti/mouth_morphs.py, tools/aether/conan_mouth.py'})),
  ...['dismas.glb', 'dismas-skin.png', 'gestas.glb', 'gestas-skin.png', 'lyra.glb', 'lyra-skin.png', 'lyra-big.glb', 'lyra-big-skin.png']
    .map(file => ({file, folder: 'models', optional: true, release: 'characters-cc0-2', make: 'game-engine tools/aether/make_body.py'})),
  // B-39: the child, not yet in a release (the operator decides): make_body.py --sex 0 --age 9 --hair ponytail01 --eyebrows eyebrow001
  // --clothes female_casualsuit01 shoes01, then tools/glb-to-character.mjs. The mermaid and the centaur need no file of their own.
  ...['child.json', 'child.bin', 'child-skin-realistic.png'].map(file => ({file, folder: 'models', optional: true, release: 'characters-cc0-3', make: 'game-engine tools/aether/make_body.py --age 9 --clothes ... and tools/glb-to-character.mjs'})),
  {file: 'breast-addon-cup1.npz', folder: 'models', optional: true, release: 'props-cc0-2', make: 'game-engine explorations/aether-breast-prop/breast_prop.py'},
];

const present = file => stat(file).then(found => found.size > 0, () => false);

/** Download every released file not yet present (all of them with force). */
async function fetchCharacters(force) {
  for (const {file, folder, optional, make, release = 'characters-cc0'} of CHARACTER_FILES) {
    const target = path.join(DIST, folder, file);
    if (!force && await present(target)) { console.log(`${folder}/${file}: present`); continue; }
    const answer = await fetch(`${RELEASES}${release}/${file}`);
    if (!answer.ok && optional) { console.warn(`warning: ${file}: ${answer.status} from the release; make it with ${make}`); continue; }
    if (!answer.ok) throw Error(`${file}: ${answer.status} from the ${release} release`);
    await mkdir(path.dirname(target), {recursive: true});
    const bytes = new Uint8Array(await answer.arrayBuffer());
    await writeFile(target, bytes);
    console.log(`${folder}/${file}: ${(bytes.length / 1e6).toFixed(1)} MB`);
  }
}

if (process.argv[1]?.endsWith('fetch-characters.mjs')) {
  try {
    await fetchCharacters(process.argv.includes('--force'));
  } catch (error) {
    console.error(`Error: ${error.message}`);
    process.exitCode = 1;
  }
}
