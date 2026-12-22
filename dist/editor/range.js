// A slider with a number box, shared by the editor's panels.

/** A labelled slider with a number box, kept between min and max; change(value) runs on every change and settled()
 * once a drag or a typed number is done. Gives the row. */
export function range(parent, label, min, max, step, value, change, settled = null) {
  const row = document.createElement('label');
  row.className = 'range-row';
  const title = document.createElement('span');
  title.textContent = label;
  const slider = document.createElement('input');
  slider.type = 'range';
  const number = document.createElement('input');
  number.type = 'number';
  for (const input of [slider, number]) {
    input.min = min;
    input.max = max;
    input.step = step;
    input.value = value;
    input.setAttribute('aria-label', label);
  }
  const set = given => {
    if (!Number.isFinite(given)) return;
    const kept = Math.min(max, Math.max(min, given));
    slider.value = kept;
    number.value = kept;
    change(kept);
  };
  slider.addEventListener('input', () => set(Number(slider.value)));
  number.addEventListener('change', () => set(Number(number.value)));
  if (settled) for (const input of [slider, number]) input.addEventListener('change', settled);
  row.append(title, slider, number);
  parent.append(row);
  return row;
}
