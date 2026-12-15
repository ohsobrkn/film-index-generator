const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

function setup() {
  const timers = new Set();
  const released = [];
  const state = { items: [], lightTable: { active: false } };
  const window = {
    setTimeout: fn => { timers.add(fn); return fn; },
    clearTimeout: fn => timers.delete(fn),
    FilmModules: { register(name, api) { this[name] = api; } },
    FilmRuntime: {
      state,
      restorePhotoOrder(snap) { state.items = snap.refs.slice(); },
      releaseItem(item) { released.push(item); }
    }
  };
  const document = { querySelector: () => null, getElementById: () => ({ checked: false }) };
  vm.runInNewContext(fs.readFileSync(require.resolve("../modules/history.js"), "utf8"), { window, document });
  return {
    state, released, history: window.FilmModules.history,
    expire() { for (const fn of timers) fn(); }
  };
}

test("undoing and redoing import keeps the same live image", () => {
  const { state, history, expire, released } = setup();
  const item = {};
  history.record("导入照片");
  state.items.push(item);
  history.undo();
  assert.equal(state.items.length, 0);
  history.redo();
  expire();
  assert.equal(state.items[0], item);
  assert.equal(released.length, 0);
});

test("expired deletions cannot be undone, later edits remain reversible", () => {
  const { state, history, expire, released } = setup();
  const item = {};
  state.items.push(item);
  history.record("删除");
  history.deferRelease(state.items.pop());
  history.record("导入照片");
  state.items.push({});
  expire();
  assert.deepEqual(released, [item]);
  history.undo();
  history.undo();
  assert.equal(state.items.length, 0);
});

test("redoing removal re-arms release and edits are locked during export", () => {
  const { state, history, expire, released } = setup();
  const item = {};
  state.items.push(item);
  history.record("清空");
  history.deferRelease(state.items.pop());
  state.isExporting = true;
  history.undo();
  assert.equal(state.items.length, 0);
  state.isExporting = false;
  history.undo();
  expire();
  assert.equal(released.length, 0);
  history.redo();
  expire();
  assert.deepEqual(released, [item]);
  history.undo();
  assert.equal(state.items.length, 0);
});
