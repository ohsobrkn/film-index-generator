const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const window = { FilmModules: { register(name, api) { this[name] = api; } } };
vm.runInNewContext(fs.readFileSync(require.resolve("../modules/layout.js"), "utf8"), { window });
const { getExportRenderLayout } = window.FilmModules.layout;

test("A4 roll with an info block preserves fractional gaps but exports whole pixels", () => {
  const result = getExportRenderLayout(36, 6738 / 420, "a4-portrait", {
    getRenderOptions: () => ({ frameW: 6738, rowGap: 943, showInfoBlock: true }),
    computeLayout(count, { rowGap }) {
      const rows = Array.from({ length: count / 6 });
      const stripArea = Math.round(rows.length * 6550 + (rows.length - 1) * rowGap + 2 * 1213);
      const contentY = 6873 + rowGap;
      return { rows, canvasW: 45331, canvasH: stripArea + contentY, contentY };
    },
    scoreExportLayout: () => [0],
  });
  const { contentLayout, pageLayout } = result;
  assert.equal(contentLayout.canvasH.toFixed(3), "64107.833");
  assert.equal(pageLayout.canvasW, 45332);
  assert.equal(pageLayout.canvasH, 64108);
  assert.equal(pageLayout.contentY, contentLayout.contentY);
});

test("landscape keeps subpixel content inside the page, free uses the original layout", () => {
  const helpers = {
    getRenderOptions: () => ({}),
    computeLayout: () => ({ rows: [{}], canvasW: 64000.1, canvasH: 46000.2 }),
    scoreExportLayout: () => [0],
  };
  const { pageLayout } = getExportRenderLayout(1, 1, "a4-landscape", helpers);
  assert.equal(pageLayout.canvasW, Math.ceil(46000.2 * Math.SQRT2));
  assert.equal(pageLayout.canvasH, 46001);
  assert.equal(getExportRenderLayout(1, 1, "free", helpers), undefined);
});
