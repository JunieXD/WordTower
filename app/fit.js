// Put into the page's head as it is, to run before anything shows (app/root.tsx). Everything is
// drawn in large pixels, and each of them has to cover a whole number of the screen's own, whatever
// the screen's density and the zoom; otherwise some come out wider than others. The font is drawn
// on a grid of 12.
function fit() {
  const dense = devicePixelRatio || 1;
  const wide = innerWidth >= 640 && innerHeight >= 544;
  const { style } = document.documentElement;
  const set = (name, pixels) => style.setProperty(name, `${pixels / dense}px`);

  // From small to large: about these sizes, each at least a step above the last.
  const small = (12.5 * dense) / 12;
  // Below two pixels a whole step is too much for the smallest: half of one will do.
  let step = dense < 2 ? Math.round(small * 2) / 2 : Math.round(small);
  set("--fs-sm", 12 * step);
  for (const [name, size, more] of [
    ["--fs-base", 16.5, 1],
    ["--fs-lg", wide ? 24 : 19, 0],
    ["--fs-xl", 26, 1],
    ["--fs-3xl", 40, 1],
    ["--fs-5xl", 54, 1],
  ]) {
    step = Math.max(Math.round((size * dense) / 12), Math.floor(step) + more);
    set(name, 12 * step);
  }
  // The pixel of frames and buttons, and that of the pictures.
  set("--u", Math.round(3 * dense));
  set("--px", Math.round((wide ? 3 : 2) * dense));
}
fit();
addEventListener("resize", fit);
