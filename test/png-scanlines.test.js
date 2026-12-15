const { test } = require("node:test");
const assert = require("node:assert/strict");
const { copySubTile } = require("../modules/png-scanlines");

for (const channels of [3, 4]) {
  test(`PNG Sub restores ${channels} channels across tiles, rows and partial bands`, () => {
    const width = 19;
    const height = 7;
    const src = Uint8ClampedArray.from({ length: width * height * 4 }, (_, i) => (i * 197 + i * i) % 256);
    for (const tileWidth of [1, 6, width]) {
      const stride = width * channels + 1;
      const rows = new Uint8Array(stride * height);
      for (let x = 0; x < width; x += tileWidth) {
        const size = Math.min(tileWidth, width - x);
        const data = new Uint8ClampedArray(size * height * 4);
        for (let y = 0; y < height; y++) {
          const offset = (y * width + x) * 4;
          data.set(src.subarray(offset, offset + size * 4), y * size * 4);
        }
        copySubTile({ width: size, height, data }, rows, width, x, channels);
      }
      for (let y = 0; y < height; y++) {
        assert.equal(rows[y * stride], 1);
        const previous = new Uint8Array(channels);
        for (let x = 0; x < width; x++) {
          for (let c = 0; c < channels; c++) {
            previous[c] += rows[y * stride + 1 + x * channels + c];
            assert.equal(previous[c], src[(y * width + x) * 4 + c]);
          }
        }
      }
    }
  });
}
