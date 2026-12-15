const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const storage = new Map();
const sandbox = { window: {}, localStorage: {
  getItem: key => storage.get(key),
  setItem: (key, value) => storage.set(key, value),
}, Path2D: class {
  constructor(d) {
    assert.equal(typeof d, "string");
    assert.doesNotMatch(d, /NaN|undefined/);
  }
} };
for (const file of ["film-edge-art", "film-edges"]) {
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, `../modules/${file}.js`), "utf8"), sandbox);
}
const edges = sandbox.window.FilmEdges;
const phoenix = edges.stocks.find(s => s.id === "sim-phoenix-ii");

test("simulations have unique IDs and leave ordinary and unsupported medium-format stocks alone", () => {
  assert.equal(new Set(edges.stocks.map(s => s.id)).size, 25);
  assert.equal(edges.enabled({ stock: {} }), false);
  assert.equal(edges.enabled({ stock: phoenix, is120: true }), false);
  assert.equal(edges.stocks.filter(stock => edges.enabled({ stock, is120: true })).length, 14);
});

test("Phoenix II DX data matches the two tracks in scan 5700", () => {
  assert.equal(edges.dxBits(phoenix.simulation, 27, false, true), "1010101101001000110110110000101");
  assert.equal(edges.dxBits(phoenix.simulation, 27, true, true), "1010101101001000110110111010101");
  for (let n = 1; n <= 36; n++) {
    for (const suffix of [true, false]) {
      const data = edges.dxBits(phoenix.simulation, n, suffix, true);
      assert.equal(parseInt(data.slice(18, 24), 2), n);
      assert.equal(data[24], suffix ? "1" : "0");
      assert.equal(data.replaceAll("0", "").length % 2, 1);
    }
  }
});

test("5219 KeyKode uses Code 128 C with a changing footage count", () => {
  const first = edges.keyWidths("5219", 9190);
  assert.equal(first, "2112322222212133112211323121311111431123314121212141212122221214212331112");
  assert.notEqual(first, edges.keyWidths("5219", 9191));
  assert.notEqual(first, edges.keyWidths("5219", 9190, "000042"));
});

test("each stock has format-aware controls and independent, resettable defaults", () => {
  for (const stock of edges.stocks) {
    const keys = edges.customFields(stock).map(f => f.key);
    assert.ok(keys.length >= 3, stock.name);
    assert.equal(keys.includes("dx2"), !!stock.simulation.dx1);
    assert.equal(keys.includes("rollNumber"), stock.simulation.family === "movie");
    const medium = edges.customFields(stock, true);
    assert.equal(!!medium.length, !!stock.simulation.medium);
    assert.ok(!medium.some(f => f.key === "dx1"));
    const defaults = edges.getTuning(stock);
    for (const field of [...edges.customFields(stock), ...medium]) {
      assert.notEqual(defaults[field.key], undefined, `${stock.id}.${field.key}`);
    }
    assert.ok(edges.saveTuning(stock, { inkColor: "#00aaff", frameStart: 4 }));
    assert.equal(edges.resolve(stock).simulation.inkColor, "#00aaff");
    assert.equal(edges.resolve(stock).simulation.frameStart, 4);
    assert.equal(stock.simulation.frameStart, 1);
    assert.ok(edges.resetTuning(stock));
    assert.deepEqual(edges.getTuning(stock), defaults);
  }
  edges.saveTuning("sim-5207", { rollNumber: 42, keykodeStart: 9999 });
  assert.equal(edges.getTuning("sim-5203").rollNumber, 239243);
  assert.equal(edges.getTuning("sim-5219").keykodeStart, 9190);
  assert.equal(JSON.parse([...storage.values()][0])["sim-5207"].rollNumber, 42);
  edges.resetTuning("sim-5207");
});

test("only valid glyphs, colors and bounded codes enter resolved print settings", () => {
  edges.saveTuning("sim-gold", { edgeCode: "Unknown字", mediumCode: "test", inkColor: "invalid", dx1: -5, dx2: 30 });
  const gold = edges.getTuning("sim-gold");
  assert.equal(gold.edgeCode, "GB 200-7");
  assert.equal(gold.mediumCode, "TEST");
  assert.equal(gold.inkColor, "#f5c57c");
  assert.equal(gold.dx1, 1);
  assert.equal(gold.dx2, 15);
  edges.resetTuning("sim-gold");
  assert.equal(edges.validLabel("  "), false);
  assert.equal(edges.validLabel("PORTRA 800-2"), true);
});

test("every exposed parameter changes its stock's rendered marks", () => {
  const paths = new Map();
  function marks(stock, is120) {
    const ops = [];
    const ctx = {
      save() {}, restore() {}, beginPath() {}, clip() {}, translate() {}, scale() {},
      set fillStyle(v) { ops.push(typeof v === "string" ? v : "gradient"); },
      fill(p) { if (!paths.has(p)) paths.set(p, paths.size); ops.push(paths.get(p)); },
      rect(...args) { ops.push(...args); }, fillRect(...args) { ops.push(...args); },
      createLinearGradient() { return { addColorStop() {} }; },
    };
    const options = { stock: edges.resolve(stock), is120, slotW: 360, slotGap: 20, stripPadX: 10, edgeMarkW: 360, edgeMarkGap: 20, textH: 20 };
    edges.draw(ctx, 0, 0, 380 * 36, 350, { start: 0, capacity: 36 }, options);
    return ops;
  }
  for (const stock of edges.stocks) {
    for (const is120 of [false, true]) {
      if (!edges.enabled({ stock, is120 })) continue;
      const defaults = marks(stock, is120);
      for (const field of edges.customFields(stock, is120)) {
        const sampleNumber = stock.simulation[field.key] === field.max ? field.min : field.max;
        const sample = { color: "#123456", checkbox: false, text: "TEST", number: sampleNumber }[field.type];
        edges.saveTuning(stock, { [field.key]: sample });
        assert.notDeepEqual(marks(stock, is120), defaults, `${stock.id}.${field.key}, 120=${is120}`);
        edges.resetTuning(stock);
      }
    }
  }
});

test("all supported edge profiles draw full rolls with valid outlines and transforms", () => {
  for (const stock of edges.stocks) {
    for (const is120 of [false, true]) {
      if (!edges.enabled({ stock, is120 })) continue;
      let depth = 0, ink = 0;
      const check = (...args) => assert.ok(args.every(Number.isFinite), stock.name);
      const ctx = {
        save() { depth++; }, restore() { depth--; }, beginPath() {}, clip() {},
        fill() { ink++; }, rect: check, fillRect: check, translate: check, scale: check,
        createLinearGradient() { return { addColorStop() {} }; },
      };
      const options = { stock, is120, slotW: 360, slotGap: 20, stripPadX: 10, edgeMarkW: 360, edgeMarkGap: 20, textH: 20 };
      for (let i = 0; i < 42; i += 6) {
        edges.draw(ctx, 0, 0, 2280, 350, { start: i, capacity: 6 }, options);
        assert.equal(depth, 0);
      }
      assert.ok(ink > 0, stock.name);
    }
  }
});
