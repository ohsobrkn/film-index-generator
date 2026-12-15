/**
 * modules/history.js — 撤销 / 重做
 *
 * 依赖：FilmRuntime.state / restorePhotoOrder / releaseItem
 * 衔接钩子：
 *   H8a reorder / H8b remove / H8c import（变更前记录快照）
 *   H8d removeItem 释放前（deferRelease 返回 true → 延迟 45s 释放，保证可撤销）
 *   H8e clearAll 释放前（同上，逐项延迟）
 *
 * 快照保存照片引用、排序方式、倒序开关和背景选择。
 *  - 保持对象身份，位图 / 缩略图缓存可复用
 *  - 删除改为延迟释放，撤销期间资源仍有效
 */
(function () {
  "use strict";

  var LIMIT = 40;
  var RELEASE_DELAY = 45000;
  var undoStack = [];
  var redoStack = [];
  var pendingReleases = new Map();
  var ui = null;

  function runtime() {
    return window.FilmRuntime || null;
  }

  function snapshot() {
    var rt = runtime();
    if (!rt) return null;
    var mode = (document.querySelector("input[name='sortMode']:checked") || {}).value || "name";
    return {
      refs: rt.state.items.slice(),
      sortMode: mode,
      reverse: document.getElementById("reverseSort").checked,
      background: rt.state.backgroundItemId
    };
  }

  function cancelRelease(item) {
    window.clearTimeout(pendingReleases.get(item));
    pendingReleases.delete(item);
  }

  // 从栈顶只能连续回退到仍持有有效位图的快照。
  function expireSnapshots(stack, item) {
    for (var i = stack.length - 1; i >= 0; i -= 1) {
      if (!stack[i].snap.refs.includes(item)) continue;
      stack.splice(0, i + 1);
      break;
    }
  }

  function busy() {
    var state = runtime()?.state;
    return !state || state.isExporting || state.isImporting || state.lightTable.active ||
      document.querySelector('[role="dialog"]:not([hidden]), .baidu-pan-modal:not([hidden])');
  }

  function restore(snap) {
    var rt = runtime();
    if (!rt || !snap) return;
    var next = new Set(snap.refs);
    rt.state.items.forEach(function (item) {
      if (!next.has(item)) module.deferRelease(item);
    });
    snap.refs.forEach(cancelRelease);
    rt.restorePhotoOrder(snap);
  }

  function refreshUI() {
    if (!ui) return;
    ui.undoBtn.disabled = undoStack.length === 0;
    ui.redoBtn.disabled = redoStack.length === 0;
    ui.undoBtn.title = undoStack.length ? "撤销：" + undoStack[undoStack.length - 1].label + "（Ctrl+Z）" : "撤销（Ctrl+Z）";
    ui.redoBtn.title = redoStack.length ? "重做：" + redoStack[redoStack.length - 1].label + "（Ctrl+Shift+Z）" : "重做（Ctrl+Shift+Z）";
    ui.label.textContent = undoStack.length ? undoStack[undoStack.length - 1].label : "";
  }

  function undo() {
    if (!undoStack.length || busy()) return;
    var entry = undoStack.pop();
    redoStack.push({ label: entry.label, snap: snapshot() });
    restore(entry.snap);
    refreshUI();
    if (ui) ui.label.textContent = "已撤销：" + entry.label;
  }

  function redo() {
    if (!redoStack.length || busy()) return;
    var entry = redoStack.pop();
    undoStack.push({ label: entry.label, snap: snapshot() });
    restore(entry.snap);
    refreshUI();
    if (ui) ui.label.textContent = "已重做：" + entry.label;
  }

  var module = {
    name: "history",

    /** H8：在结构性变更**前**调用 */
    record: function (label) {
      var snap = snapshot();
      if (!snap) return;
      undoStack.push({ label: label || "编辑", snap: snap });
      if (undoStack.length > LIMIT) undoStack.shift();
      redoStack.length = 0;
      refreshUI();
    },

    /** H8d/H8e：返回 true 表示由本模块延迟释放 */
    deferRelease: function (item) {
      if (!item) return false;
      cancelRelease(item);
      pendingReleases.set(item, window.setTimeout(function () {
        pendingReleases.delete(item);
        var rt = runtime();
        if (!rt || rt.state.items.includes(item)) return;
        expireSnapshots(undoStack, item);
        expireSnapshots(redoStack, item);
        rt.releaseItem(item);
        refreshUI();
      }, RELEASE_DELAY));
      return true;
    },

    undo: undo,
    redo: redo,

    /** 自注入 UI：挂在 01 步骤（导入与整理）末尾，沿用 1.3.0 的 field / text-button 样式 */
    init: function () {
      var host = document.querySelector("#stepSource .step-body");
      if (!host || document.getElementById("ext-history-row")) return;
      var wrap = document.createElement("div");
      wrap.className = "field ext-module";
      wrap.id = "ext-history-row";
      wrap.innerHTML = ''
        + '<span class="field-label"><span>历史操作</span></span>'
        + '<div class="ext-row">'
        + '  <button type="button" class="text-button" id="ext-undo" disabled>↶ 撤销</button>'
        + '  <button type="button" class="text-button" id="ext-redo" disabled>↷ 重做</button>'
        + '  <span class="ext-hint" id="ext-history-label" role="status"></span>'
        + '</div>';
      host.appendChild(wrap);
      ui = {
        undoBtn: wrap.querySelector("#ext-undo"),
        redoBtn: wrap.querySelector("#ext-redo"),
        label: wrap.querySelector("#ext-history-label")
      };
      ui.undoBtn.addEventListener("click", undo);
      ui.redoBtn.addEventListener("click", redo);
      refreshUI();

      document.addEventListener("keydown", function (event) {
        var mod = event.ctrlKey || event.metaKey;
        if (!mod || event.defaultPrevented || event.altKey || event.isComposing ||
            event.target.closest?.("input, textarea, select, [contenteditable]") || busy()) return;
        var key = (event.key || "").toLowerCase();
        if (key === "z" && !event.shiftKey) {
          event.preventDefault();
          undo();
        } else if ((key === "z" && event.shiftKey) || key === "y") {
          event.preventDefault();
          redo();
        }
      });
    }
  };

  window.FilmModules.register("history", module);
})();
