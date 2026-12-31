// Turns the game's small markup (b, i, color) into elements.
export function rich(source) {
  const root = document.createDocumentFragment();
  let at = root;
  for (const part of source.split(/(\[\/?(?:b|i|color(?:=#[0-9a-f]{6})?)\])/)) {
    const tag = part.match(/^\[(\/?)(b|i|color)(?:=(#[0-9a-f]{6}))?\]$/);
    if (!tag) {
      if (part) at.append(part);
    } else if (tag[1]) {
      at = at.parentNode ?? root;
    } else {
      const el = document.createElement(tag[2] === "color" ? "span" : tag[2]);
      if (tag[3]) el.style.color = tag[3];
      at.append(el);
      at = el;
    }
  }
  return root;
}
