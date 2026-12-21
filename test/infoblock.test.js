const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

function setup() {
  const fonts = [];
  const masks = [];
  const labels = [];
  const context = {
    save() {}, restore() {}, drawImage() {}, fillRect() {}, strokeRect() {},
    beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
    measureText(text) { return { width: text.length * 8, actualBoundingBoxDescent: text === "5207" ? 4 : 9 }; },
    fillText(text, x, y, width) { labels.push({ text, x, y, width, font: this.font }); },
    createImageData(w, h) { return { data: new Uint8ClampedArray(w * h * 4) }; },
    putImageData(image) { masks.push(image.data); }
  };
  const document = {
    fonts: new Set(),
    getElementById() { return null; },
    createElement() { return { getContext() { return context; } }; }
  };
  class FontFace {
    constructor(family) { fonts.push(family); }
    async load() { return this; }
  }
  const window = { FilmModules: { register(name, api) { this[name] = api; } } };
  vm.runInNewContext(fs.readFileSync(require.resolve("../modules/infoblock.js"), "utf8"),
    { window, document, FontFace });
  const api = window.FilmModules.infoblock;
  const options = {
    showInfoBlock: true, frameW: 200, infoBlockBg: "white", infoBlockTemplate: "archive",
    infoBlockFeather: true, infoBlockBlurPx: 0, infoBlockFontWeight: 600,
    infoBlockLabelFont: "oppo", infoBlockValueFont: "harmony",
    infoBlockColumns: [
      { label: "FILM", value: "5207", weight: 1, labelScale: 1, valueScale: 1 },
      { label: "REMARKS", value: "Shanghai", weight: 2, labelScale: 1.25, valueScale: 1.4 }
    ]
  };
  const layout = { infoBlockRect: { x: 0, y: 0, w: 720, h: 120 } };
  const draw = () => api.paintOverlay(context, { options: { ...options }, layout, items: [] });
  return { api, options, draw, fonts, masks, labels };
}

test("all five templates retain the original values, fonts and sizes after hiding middle columns", () => {
  const { draw, options, labels } = setup();
  for (const template of ["archive", "classic", "modern", "noir", "lines"]) {
    options.infoBlockTemplate = template;
    labels.length = 0;
    draw();
    const fields = labels.slice(template === "archive" ? 2 : 0);
    assert.deepEqual(fields.map(f => f.text), ["FILM", "5207", "REMARKS", "Shanghai"]);
    assert.match(fields[0].font, /OPPO Sans 4\.0/);
    assert.match(fields[1].font, /HarmonyOS Sans/);
    const size = field => Number(field.font.match(/([\d.]+)px/)[1]);
    assert.ok(Math.abs(size(fields[2]) / size(fields[0]) - 1.25) < 0.001);
    assert.ok(Math.abs(size(fields[3]) / size(fields[1]) - 1.4) < 0.001);
    assert.ok(fields[0].x + fields[0].width < fields[2].x);
    if (template === "archive") {
      assert.equal(fields[2].width, fields[0].width * 2);
      assert.ok(Math.abs(fields[2].x + fields[2].width + fields[0].x - 720) < 0.001);
    }
  }
});

test("underlined values share a small clearance below the ink regardless of glyph depth", () => {
  const { draw, options, labels } = setup();
  const h = 120 * 0.86;
  const top = 120 * 0.07;
  for (const template of ["archive", "lines"]) {
    options.infoBlockTemplate = template;
    labels.length = 0;
    draw();
    const rule = top + (template === "archive" ? h * 0.9 : h * 0.975 - 0.5);
    for (const text of ["5207", "Shanghai"]) {
      const bottom = labels.find(f => f.text === text).y + (text === "5207" ? 4 : 9);
      assert.ok(Math.abs(rule - bottom - h * 0.04) < 0.001);
    }
  }
});

test("feather mask reaches zero on every side, rounds the corners and reuses matching geometry", () => {
  const { draw, masks, options } = setup();
  draw();
  draw();
  assert.equal(masks.length, 1);
  const alpha = (x, y) => masks[0][(y * 720 + x) * 4 + 3];
  for (let x = 0; x < 720; x++) assert.equal(alpha(x, 0) + alpha(x, 119), 0);
  for (let y = 0; y < 120; y++) assert.equal(alpha(0, y) + alpha(719, y), 0);
  assert.equal(alpha(6, 6), 0);
  assert.ok(alpha(10, 10) < alpha(10, 60));
  assert.ok(alpha(10, 60) > 0 && alpha(10, 60) < 255);
  assert.equal(alpha(360, 60), 255);
  for (let x = 1; x < 50; x++) assert.ok(alpha(x, 60) >= alpha(x - 1, 60));
  options.infoBlockRadius = 100;
  draw();
  assert.equal(masks.length, 2);
});

test("export loads only required font faces and shares variable weights and Chinese fallback", async () => {
  const { api, options, fonts } = setup();
  options.infoBlockTemplate = "lines";
  await api.prepareExport(options);
  assert.deepEqual(fonts, ["OPPO Sans 4.0", "HarmonyOS Sans"]);
  options.infoBlockColumns[1].value = "上海";
  options.infoBlockFontWeight = 700;
  await Promise.all([api.prepareExport(options), api.prepareExport(options)]);
  assert.deepEqual(fonts, ["OPPO Sans 4.0", "HarmonyOS Sans", "HarmonyOS Sans SC"]);
});
