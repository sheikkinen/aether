// The Skin menu (docs/skins-plan.md): the baked skins of the active figure's character, shown only when it has more
// than one; a skin whose file is not loaded is shown so and cannot be chosen. Choosing one dresses the figure in it.
import {CHARACTERS, hasModel, hasSkin, skinFor, skinsOf} from '../characters.js';
import {$, F} from './context.js';

/** Fill the Skin menu for the active figure, or hide it when its character has fewer than two skins. */
export function fillSkinMenu() {
  const figure = F(), skins = skinsOf(CHARACTERS[figure.character]);
  $('skinRow').hidden = skins.length < 2;
  if (skins.length < 2) return;
  $('skin').replaceChildren(...skins.map(entry => {
    const loaded = hasSkin(figure.character, entry.id);
    const option = new Option(entry.name + (loaded ? '' : ' (file missing)'), entry.id);
    option.disabled = !loaded;
    return option;
  }));
  $('skin').value = skinFor(figure.character, figure.skin);
}

/** Put the active figure in the skin `id` (the default is kept as no entry) and in the textured look, which shows it. */
export function chooseSkin(id) {
  const figure = F(), [first] = skinsOf(CHARACTERS[figure.character]);
  if (id === first?.id) delete figure.skin;
  else figure.skin = id;
  figure.look = 'textured';
}

/** The note for a figure in the textured look on a loaded body with skins: which skin it wears, or that its file is
 * missing; null for a figure with no skins or no loaded body. */
export function skinNote(figure, rig) {
  if (!rig || !hasModel(figure.character)) return null;
  const skins = skinsOf(CHARACTERS[figure.character]), worn = skins.find(entry => entry.id === rig?.skin);
  if (!worn) return null;
  if (rig.bakedMaterial) return skins.length > 1 ? `Wearing the ${worn.name.toLowerCase()} skin` : 'Wearing its baked skin';
  return `The ${worn.name.toLowerCase()} skin is not loaded (${worn.file.split('/').pop()})`;
}
