/**
 * modules/history.js — 撤销 / 重做
 *
 * 依赖：FilmRuntime.state / setSortMode / render / releaseItem
 * 衔接钩子：
 *   H8a reorder / H8b remove / H8c import（变更前记录快照）
 *   H8d removeItem 释放前（deferRelease 返回 true → 延迟 45s 释放，保证可撤销）
 *   H8e clearAll 释放前（同上，逐项延迟）
 *
 * 数据模型：快照只保存 items 的**对象引用数组**与排序模式——
 *  - 保持对象身份，位图 / 缩略图缓存可复用
 *  - 删除改为延迟释放，撤销期间资源仍有效
 */
(function () {
  "use strict";

  var LIMIT = 40;
  var RELEASE_DELAY = 45000;
  var undoStack = [];
  var redoStack = [];
  var pendingReleases = [];
  var ui = null;

  function runtime() {
    return window.FilmRuntime || null;
  }

  function snapshot() {
    var rt = runtime();
    if (!rt) return null;
    var mode = (document.querySelector("input[name='sortMode']:checked") || {}).value || "name";
    return { refs: rt.state.items.slice(), sortMode: mode };
  }

  function cancelRelease(item) {
    for (var i = pendingReleases.length - 1; i >= 0; i -= 1) {
      if (pendingReleases[i].item === item) {
        window.clearTimeout(pendingReleases[i].timer);
        pendingReleases.splice(i, 1);
      }
    }
  }

  function restore(snap) {
    var rt = runtime();
    if (!rt || !snap) return;
    snap.refs.forEach(cancelRelease);
    rt.state.items = snap.refs.slice();
    rt.setSortMode(snap.sortMode);
    rt.state.reprocessGeneration += 1;
    rt.render();
    rt.renderPhotoList?.();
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
    if (!undoStack.length) return;
    var entry = undoStack.pop();
    redoStack.push({ label: entry.label, snap: snapshot() });
    restore(entry.snap);
    if (ui) ui.label.textContent = "已撤销：" + entry.label;
    refreshUI();
  }

  function redo() {
    if (!redoStack.length) return;
    var entry = redoStack.pop();
    undoStack.push({ label: entry.label, snap: snapshot() });
    restore(entry.snap);
    if (ui) ui.label.textContent = "已重做：" + entry.label;
    refreshUI();
  }

  var module = {
    name: "history",

    /** H8：在结构性变更**前**调用 */
    record: function (label) {
      // 导入发生在 push 之后，记录会得到"已导入"状态，无可撤销内容 → 忽略
      if (label === "导入照片") return;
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
      var entry = { item: item, timer: 0 };
      entry.timer = window.setTimeout(function () {
        var idx = pendingReleases.indexOf(entry);
        if (idx >= 0) {
          pendingReleases.splice(idx, 1);
          var rt = runtime();
          if (rt) rt.releaseItem(item);
        }
      }, RELEASE_DELAY);
      pendingReleases.push(entry);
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
        + '  <span class="ext-hint" id="ext-history-label"></span>'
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
        if (!mod) return;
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
