// One-line hints for render.mjs's errors (B-23): the message says what is wrong, the hint how an agent writing the scene
// fixes it. The first rule whose pattern matches the message gives the hint; a message with none gets none.

const RULES = [
  [/YAMLException|bad indentation|unexpected end of the stream|can not read/i, 'the file is not valid YAML: check the indentation (spaces, not tabs) and that every text with a colon or comma is in quotes'],
  [/needs one subject/, 'end the words with "on <name>"; only extreme-wide frames the whole scene with no subject (for three people: wide or full shot on the middle one)'],
  [/not part of the camera/, 'in YAML a comma outside quotes ends the value: put the whole shot in double quotes, or write its words with spaces only'],
  [/one point here, not a list|a point is \[x, y, z\]/, 'to, target, toward and at each take one point: give each hand or nail its own constraint (two wrists, two nails: two attach lines)'],
  [/camera\.shot/, 'a shot is words split by commas with the subject last: shot: "medium two-shot, low angle, on conan and nefertiti"'],
  [/no figure, animal or prop called/, 'a figure answers to its name (any case), to its character when only one figure has it, or to figure1, figure2...; animals to their model or animal1...; props to prop:<model> or prop1...'],
  [/Unknown character/, 'leave character out for the plain mannequin; node tools/fetch-characters.mjs fetches Conan and Nefertiti'],
  [/is missing: /, 'run the command the message names, then render again'],
  [/^Constraint \d+/, 'each constraint is one kind and its keys; the table is in AGENTS.md (Constraints)'],
  [/^Beat \d+|beats/, 'a beat is {name, shot, narration?, constraints?, animals?}; see AGENTS.md (Beats)'],
  [/ENOENT/, 'check the path: a scene path is relative to the folder you run node in; files the scene names are relative to the scene'],
];

/** The hint for an error message, or null. */
export function hintFor(message) {
  return RULES.find(([pattern]) => pattern.test(message))?.[1] ?? null;
}

/** Print an error as `Error: <message>` and a one-line hint; the stack only with debug. */
export function reportError(error, debug) {
  console.error(`Error: ${error.message}`);
  const hint = hintFor(`${error.name}: ${error.message}`.replace(/^Error: /, ''));
  if (hint) console.error(`Hint: ${hint}`);
  if (debug) console.error(error.stack);
}
