// Encode a horizontal tile directly into PNG Sub scanlines. The first pixel of
// each subsequent tile needs the original RGBA bytes on its left.
(function (root) {
  "use strict";

  function copySubTile(image, rows, width, x, channels) {
    const stride = width * channels + 1;
    const src = image.data;
    let from = 0;
    for (let row = 0; row < image.height; row++) {
      const base = row * stride;
      let to = base + 1 + x * channels;
      // The next unwritten pixel holds the preceding tile's last raw pixel.
      let r = rows[to], g = rows[to + 1], b = rows[to + 2];
      let a = channels === 4 ? rows[to + 3] : 0;
      rows[base] = 1;
      const end = from + image.width * 4;
      for (; from < end; from += 4) {
        rows[to++] = src[from] - r;
        rows[to++] = src[from + 1] - g;
        rows[to++] = src[from + 2] - b;
        r = src[from];
        g = src[from + 1];
        b = src[from + 2];
        if (channels === 4) {
          rows[to++] = src[from + 3] - a;
          a = src[from + 3];
        }
      }
      if (x + image.width < width) {
        rows[to] = r;
        rows[to + 1] = g;
        rows[to + 2] = b;
        if (channels === 4) rows[to + 3] = a;
      }
    }
  }

  const api = { copySubTile };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.FilmPng = api;
})(globalThis);
