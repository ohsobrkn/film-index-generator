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

function squareRoll(showInfoBlock) {
  return {
    getAdaptiveExportColumns: () => [3, 4, 5, 6],
    getRenderOptions: (scale, columns) => ({
      is120: true, columns, showInfoBlock, frameW: 420 * scale,
      sheetPad: 13 * columns * scale, rowGap: 10 * columns * scale,
    }),
    computeLayout(count, { columns, frameW, sheetPad, rowGap, infoBlockMaxHeight }) {
      const scale = frameW / 420;
      const rows = Array.from({ length: Math.ceil(count / columns) });
      const canvasW = (columns * 456 + 6) * scale + 2 * sheetPad;
      const stripH = 448 * scale;
      const infoBlockRect = showInfoBlock
        ? { h: Math.min(Math.round(canvasW * 220 / 1452), infoBlockMaxHeight ?? Infinity) }
        : null;
      const contentY = infoBlockRect ? infoBlockRect.h + rowGap : 0;
      const canvasH = Math.round(rows.length * stripH + (rows.length - 1) * rowGap + 2 * sheetPad) + contentY;
      return { rows, stripH, canvasW, canvasH, contentY, infoBlockRect };
    },
    scoreExportLayout: (o, content, page) => page.canvasW * page.canvasH / (content.canvasW * content.canvasH),
    isBetterExportLayout: (a, b) => a < b,
  };
}

test("6x6 portrait keeps a 3 by 4 roll intact and limits extra side padding at multiple scales", () => {
  for (const scale of [1, 3, 16]) {
    const { options, pageLayout: page } = getExportRenderLayout(12, scale, "a4-portrait", squareRoll(true));
    assert.equal(options.columns, 3);
    assert.equal(page.rows.length, 4);
    assert.equal(page.stripH, 448 * scale);
    assert.ok((page.contentX + options.sheetPad) / page.canvasW < 0.042);
    assert.ok(page.infoBlockRect.h >= 176 * scale);
    assert.ok(options.rowGap >= 15 * scale);
    assert.equal(page.contentY, page.infoBlockRect.h + options.rowGap);
    assert.equal(page.canvasH, 4 * page.stripH + 4 * options.rowGap + page.infoBlockRect.h + 2 * options.sheetPad);
  }
});

test("120 A4 without a header leaves room between rows and adds columns only for a wide page", () => {
  const portrait = getExportRenderLayout(12, 1, "a4-portrait", squareRoll(false));
  assert.equal(portrait.options.columns, 3);
  assert.equal(portrait.options.infoBlockMaxHeight, undefined);
  assert.equal(portrait.pageLayout.infoBlockRect, null);
  assert.ok(portrait.options.rowGap > 0);
  const landscape = getExportRenderLayout(12, 1, "a4-landscape", squareRoll(false));
  assert.ok(landscape.options.columns > 3);
  assert.ok(landscape.pageLayout.contentX <= landscape.options.sheetPad + 1);
  assert.equal(landscape.pageLayout.stripH, portrait.pageLayout.stripH);
});
