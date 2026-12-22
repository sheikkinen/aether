// Collapsible cards: a click on a section heading folds away everything under it up to the next heading. A heading
// marked data-collapsed starts folded (Render & export, Draw: Draw needs a local ComfyUI). The choice is remembered.
// A card also ends at a group of cards (class card-group, such as what only a figure has), whose headings fold their own.
const KEY = 'aether.cards';

/** Which headings the user has folded or opened, by name; empty when never changed or storage is off. */
function remembered() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    return {};
  }
}

/** Keep one heading's state for the next visit. */
function remember(name, collapsed) {
  try {
    localStorage.setItem(KEY, JSON.stringify({...remembered(), [name]: collapsed}));
  } catch {
    // private mode: the default applies next time
  }
}

/** The heading's own name, without the note beside it ("DRAW ComfyUI …" gives "DRAW"). */
function cardName(heading) {
  return heading.firstChild?.textContent.trim() || heading.textContent.trim();
}

/** Wrap what follows each section heading in a body, and make the heading fold and unfold it. */
export function setupCards(root = document) {
  const saved = remembered();
  for (const heading of root.querySelectorAll('.section-heading')) {
    const body = document.createElement('div');
    body.className = 'card-body';
    const ends = node => node.classList?.contains('section-heading') || node.classList?.contains('card-group');
    while (heading.nextSibling && !ends(heading.nextSibling)) body.appendChild(heading.nextSibling);
    heading.after(body);
    const name = cardName(heading);
    const fold = collapsed => {
      heading.classList.toggle('collapsed', collapsed);
      heading.setAttribute('aria-expanded', String(!collapsed));
      body.hidden = collapsed;
    };
    Object.assign(heading, {tabIndex: 0, title: 'Show or hide this card'});
    heading.setAttribute('role', 'button');
    fold(saved[name] ?? heading.hasAttribute('data-collapsed'));
    const toggle = () => {
      const collapsed = !heading.classList.contains('collapsed');
      fold(collapsed);
      remember(name, collapsed);
    };
    heading.addEventListener('click', toggle);
    heading.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        toggle();
      }
    });
  }
}
