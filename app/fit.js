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
  // pixels a whole step is too much for the small ones: half of one will do. So it will for all of
  // them on a phone with pixels too fine to tell which came out wider.
  const fine = !wide && dense >= 2.5;
  const small = fine || dense < 2 ? 0.5 : 1;
  const large = fine ? 0.5 : 1;
  let step = 0;
  for (const [name, size, more, grain] of [
    ["--fs-sm", wide ? 12.5 : 11.9, small, small],
    ["--fs-base", wide ? 16.5 : 14.7, small, small],
    ["--fs-lg", wide ? 24 : 17, 0, large],
    ["--fs-xl", wide ? 24 : 23, wide ? 0 : large, large],
    ["--fs-3xl", 36, large, large],
    ["--fs-5xl", wide ? 54 : 49, large, large],
  ]) {
    const about = Math.round((size * dense) / 12 / grain);
    step = grain * Math.max(about, Math.ceil((step + more) / grain));
    set(name, 12 * step);
  }
  // The pixel of frames and buttons, and those of the pictures, the smaller for a figure in a frame
  // and for the fight on a phone.
  set("--u", Math.round((wide ? 2.5 : 2.6) * dense));
  set("--px", Math.round((wide ? 2.5 : 1.85) * dense));
  set("--px-small", Math.round(1.5 * dense));
  // What every distance is a multiple of.
  set("--spacing", Math.round((wide ? 3.5 : 3.7) * dense));
}
fit();
addEventListener("resize", fit);
