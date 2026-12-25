// Put into the page's head as it is, to run before anything shows (app/root.tsx). Everything is
// drawn in large pixels, and each of them has to cover a whole number of the screen's own, whatever
// the screen's density and the zoom; otherwise some come out wider than others. The font is drawn
// on a grid of 12.
function fit() {
  const dense = devicePixelRatio || 1;
  const wide = innerWidth >= 640 && innerHeight >= 544;
  const { style } = document.documentElement;
  const set = (name, pixels) => style.setProperty(name, `${pixels / dense}px`);

  // From small to large: about these sizes, each so many steps above the last at least. Below two
  // pixels a whole step is too much for the small ones: half of one will do.
  const fine = dense < 2 ? 0.5 : 1;
  let step = 0;
  for (const [name, size, more, grain] of [
    ["--fs-sm", 12.5, fine, fine],
    ["--fs-base", 16.5, fine, fine],
    ["--fs-lg", wide ? 24 : 19, 0, 1],
    ["--fs-xl", wide ? 24 : 26, wide ? 0 : 1, 1],
    ["--fs-3xl", wide ? 36 : 40, 1, 1],
    ["--fs-5xl", 54, 1, 1],
  ]) {
    const about = Math.round((size * dense) / 12 / grain);
    step = grain * Math.max(about, Math.ceil((step + more) / grain));
    set(name, 12 * step);
  }
  // The pixel of frames and buttons, and those of the pictures, the smaller for a figure in a frame.
  set("--u", Math.round((wide ? 2.5 : 3) * dense));
  set("--px", Math.round((wide ? 2.5 : 2) * dense));
  set("--px-small", Math.round(1.5 * dense));
  // What every distance is a multiple of; Tailwind's own on phones, where fingers need the room.
  if (wide) set("--spacing", Math.round(3.5 * dense));
  else style.removeProperty("--spacing");
}
fit();
addEventListener("resize", fit);
