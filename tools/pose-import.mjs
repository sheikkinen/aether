// Import a pose from another tool's skeleton file into an Aether pose file (brief 948).
//   node tools/pose-import.mjs <pose.bvh|.gltf|.glb> [output.yaml] [options]
// Options:
//   --frame N        BVH frame to read (default 0)
//   --animation N    glTF animation to sample (default 0); --time S seconds into it (default 0)
//   --up z           the file's up axis is Z (some Blender and 3ds Max exports); default Y
//   --map NAME|FILE  skeleton map: mixamo-cmu, daz-genesis, smpl, unreal, rigify, or a YAML file of
//                    {point: [bone names]} (points: pelvis spine chest neck head headEnd hip knee ankle toe shoulder elbow
//                    wrist handEnd eye; {side} = left/right, {s} = l/r); default: the map that names most bones
//   --keep-heading   keep the figure's turn in the file instead of facing it front
//   --character ID   the character whose body is stood on the floor (angel, conan, yasmina); also written to the file
//   --name NAME      the pose's name
// Writes the pose file to output.yaml, or prints it.
import {readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {dump, load} from '../dist/vendor/js-yaml.mjs';
import {skeletonFromBytes} from '../dist/import/skeleton-file.js';
import {importPose} from '../dist/import/retarget.js';

/** The posed skeleton in a BVH, glTF or GLB file on disk. */
export async function readSkeletonFile(file, options = {}) {
  return skeletonFromBytes(path.basename(file), await readFile(file), options,
    uri => readFile(path.resolve(path.dirname(file), decodeURIComponent(uri))));
}

/** The text of an Aether pose file for an imported pose. */
export function poseFileText({rootY, joints, profile}, {name, character, source}) {
  const moved = Object.fromEntries(Object.entries(joints).filter(([, angles]) => angles.some(n => n !== 0)));
  return dump({name, label: `${name} · imported`, ...(character ? {character} : {}),
    description: `A pose imported from ${source} (${profile} skeleton); write the prose for the drawing prompt here before use.`,
    rootY, joints: moved}, {flowLevel: 2});
}

/** Read the command line: the input, the output and the options. */
function readArguments(args) {
  const options = {};
  const flags = {'--frame': 'frame', '--animation': 'animation', '--time': 'time', '--up': 'up', '--map': 'map',
    '--character': 'character', '--name': 'name'};
  const rest = [];
  for (let k = 0; k < args.length; k++) {
    if (args[k] === '--keep-heading') options.keepHeading = true;
    else if (flags[args[k]]) options[flags[args[k]]] = args[++k];
    else rest.push(args[k]);
  }
  for (const key of ['frame', 'animation', 'time']) if (options[key] !== undefined) options[key] = Number(options[key]);
  return {input: rest[0], output: rest[1], options};
}

if (process.argv[1]?.endsWith('pose-import.mjs')) {
  const {input, output, options} = readArguments(process.argv.slice(2));
  if (!input) { console.log('Usage: node tools/pose-import.mjs <pose.bvh|.gltf|.glb> [output.yaml] [--frame N] [--animation N] [--time S] [--up z] [--map NAME|FILE] [--keep-heading] [--character ID] [--name NAME]'); process.exit(0); }
  try {
    if (options.map?.match(/\.ya?ml$/i)) options.map = load(await readFile(options.map, 'utf8'));
    const pose = importPose(await readSkeletonFile(input, options), options);
    const text = poseFileText(pose, {name: options.name || path.basename(input, path.extname(input)), character: options.character, source: path.basename(input)});
    if (output) await writeFile(output, text); else console.log(text);
    console.error(`read as a ${pose.profile} skeleton; root height ${pose.rootY}`);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
