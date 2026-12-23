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

function mediumRoll(showInfoBlock, format = "66") {
  const square = format === "66";
  return {
    getAdaptiveExportColumns: () => square ? [3, 4, 5, 6] : [2, 3, 4, 5],
    getRenderOptions(scale, columns) {
      const frameW = 420 * scale;
      const frameH = square ? frameW : frameW / 1.5;
      const stripW = columns * frameW + (columns - 1) * Math.round(frameH * 0.085) + 2 * Math.round(frameH * 0.05);
      const spacingUnit = stripW / 6.37;
      return {
        is120: true, ratio: square ? 1 : 1.5, columns, showInfoBlock, frameW, stripW,
        sheetPad: Math.round(spacingUnit * 0.18), rowGap: Math.round(spacingUnit * 0.14),
      };
    },
    computeLayout(count, { columns, frameW, stripW, sheetPad, rowGap }) {
      const scale = frameW / 420;
      const rows = Array.from({ length: Math.ceil(count / columns) });
      const canvasW = stripW + 2 * sheetPad;
      const stripH = (square ? 448 : 300) * scale;
      const h = Math.round(stripW * 1.02 / 6.37);
      const contentY = showInfoBlock ? h + rowGap : 0;
      const infoBlockRect = showInfoBlock ? { x: sheetPad, y: sheetPad - contentY, w: stripW, h } : null;
      const canvasH = Math.round(rows.length * stripH + (rows.length - 1) * rowGap + 2 * sheetPad) + contentY;
      return { rows, stripH, stripW, outerMargin: 0, canvasW, canvasH, contentY, infoBlockRect };
    },
    scoreExportLayout: (o, content, page) => page.canvasW * page.canvasH / (content.canvasW * content.canvasH),
    isBetterExportLayout: (a, b) => a < b,
  };
}

for (const [format, count, columns, stripH] of [["66", 12, 3, 448], ["69", 8, 2, 300]]) {
  test(`120 ${format} preserves the six-column 135 header proportions on tight A4 sheets`, () => {
    for (const scale of [1, 2, 3, 16]) {
      const { options, pageLayout: page } = getExportRenderLayout(count, scale, "a4-portrait", mediumRoll(true, format));
      const block = page.infoBlockRect;
      assert.equal(options.columns, columns);
      assert.equal(page.rows.length, 4);
      assert.equal(page.stripH, stripH * scale);
      assert.ok(Math.abs(block.w - page.canvasW * 6.37 / 6.73) < 2);
      assert.ok(Math.abs(block.h - page.canvasW * 1.02 / 6.73) < 1);
      assert.equal(block.w, page.stripW);
      assert.equal(block.x, options.sheetPad);
      assert.ok(Math.abs(2 * (block.x + page.contentX) + block.w - page.canvasW) <= 1);
      const top = page.contentY + block.y;
      const firstRow = page.contentY + options.sheetPad;
      const bottom = page.canvasH - firstRow - 4 * page.stripH - 3 * options.rowGap;
      assert.ok(options.rowGap >= (format === "66" ? 15 : 10) * scale);
      assert.equal(top + block.h + options.rowGap, firstRow);
      assert.ok(top >= options.rowGap && Math.abs(top - bottom) <= 1);
    }
  });
}

test("6x6 portrait A4 keeps the full page margins on four-row rolls", () => {
  for (const count of [10, 11, 12]) {
    for (const scale of [1, 2, 3, 16]) {
      const { options, pageLayout: page } = getExportRenderLayout(count, scale, "a4-portrait", mediumRoll(true));
      const block = page.infoBlockRect;
      const top = page.contentY + block.y;
      const bottom = page.canvasH - (page.contentY + options.sheetPad + 4 * page.stripH + 3 * options.rowGap);
      const left = page.contentX + block.x;
      const right = page.canvasW - left - block.w;
      assert.equal(options.columns, 3);
      assert.equal(page.rows.length, 4);
      assert.ok(Math.abs(page.canvasW - page.canvasH / Math.SQRT2) < 1);
      assert.ok(top >= options.sheetPad && bottom >= options.sheetPad, `margins ${top}/${bottom}, expected at least ${options.sheetPad}`);
      assert.ok(Math.max(left, right, top, bottom) - Math.min(left, right, top, bottom) <= 1);
    }
  }
});

test("120 A4 without a header leaves room between rows and adds columns only for a wide page", () => {
  const portrait = getExportRenderLayout(12, 1, "a4-portrait", mediumRoll(false));
  assert.equal(portrait.options.columns, 3);
  assert.equal(portrait.pageLayout.infoBlockRect, null);
  assert.ok(portrait.options.rowGap > 0);
  const landscape = getExportRenderLayout(12, 1, "a4-landscape", mediumRoll(false));
  assert.ok(landscape.options.columns > 3);
  assert.ok(landscape.pageLayout.contentX <= landscape.options.sheetPad + 1);
  assert.equal(landscape.pageLayout.stripH, portrait.pageLayout.stripH);
});
