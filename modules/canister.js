/**
 * modules/canister.js — 胶卷暗盒图片库选择器（完整移植自 1.2.0）
 *
 * 从附属仓库 ohsobrkn/canister-library 选择库内暗盒图，直接应用到顶部信息区块。
 * 数据源（按实时性排序，每次打开强制刷新）：
 *   1. GitHub Pages（同源部署 + no-store + 时间戳，返回 ACAO:*）
 *   2. raw.githubusercontent（实时，部分网络环境可能被阻断）
 *   3. jsdelivr @main（兜底：分支引用有数小时缓存）
 *
 * 依赖：modules/infoblock.js（setCanisterImage）
 * 衔接：无 app.js 钩子（UI 自注入 body），不触碰 1.3.0 任何逻辑
 */
(function () {
  "use strict";

  var BASES = [
    "https://ohsobrkn.github.io/canister-library/",
    "https://raw.githubusercontent.com/ohsobrkn/canister-library/main/",
    "https://cdn.jsdelivr.net/gh/ohsobrkn/canister-library@main/"
  ];

  var base = null;
  var items = [];
  var session = null;
  var searchTimer = 0;
  var opener = null;

  var UI_HTML = [
    '<div class="frame-export-modal" id="canisterLibraryModal" role="dialog" aria-modal="true" aria-labelledby="canisterLibraryTitle" hidden>',
    '  <div class="frame-export-backdrop"></div>',
    '  <div class="frame-export-container canister-library-container" tabindex="-1">',
    '    <div class="frame-export-header">',
    '      <div>',
    '        <h3 id="canisterLibraryTitle">从暗盒图片库选择</h3>',
    '      </div>',
    '      <button type="button" class="frame-export-close" id="canisterLibraryClose" aria-label="关闭">×</button>',
    '    </div>',
    '    <div class="frame-export-body">',
    '      <input type="search" id="canisterLibrarySearch" placeholder="搜索型号 / 厂商 / ISO / 标签…" aria-label="搜索暗盒图片库" />',
    '      <p class="canister-library-status" id="canisterLibraryStatus" aria-live="polite"></p>',
    '      <div class="canister-library-grid" id="canisterLibraryGrid" role="group" aria-label="暗盒图片列表"></div>',
    '    </div>',
    '    <div class="frame-export-footer">',
    '      <a href="https://ohsobrkn.github.io/canister-library/" target="_blank" rel="noopener" class="text-button">浏览完整图片库 →</a>',
    '      <button type="button" class="primary-button" id="canisterLibraryDone">关闭</button>',
    '    </div>',
    '  </div>',
    '</div>'
  ].join("\n");

  function modalEl() {
    return document.getElementById("canisterLibraryModal");
  }

  function infoblock() {
    return window.FilmModules && window.FilmModules.infoblock;
  }

  function showNotice(text) {
    var r = window.FilmRuntime;
    if (r && typeof r.showNotice === "function") r.showNotice(text);
  }

  async function fetchData(signal) {
    var bust = "?v=" + Date.now();
    for (var i = 0; i < BASES.length; i += 1) {
      try {
        var res = await fetch(BASES[i] + "data/canisters.json" + bust, { cache: "no-store", signal: signal });
        if (!res.ok) continue;
        var json = await res.json();
        if (signal.aborted) return false;
        base = BASES[i];
        items = (json.items || []).filter(function (it) {
          return !it.status || it.status === "visible";
        }).map(function (item) {
          return { item: item, index: CanisterSearch.indexItem(item), button: null };
        });
        return true;
      } catch (error) {
        if (signal.aborted) return false;
      }
    }
    return false;
  }

  // SVG blob 不被 createImageBitmap 支持 → 统一经 <img> 解码转 PNG 位图
  async function loadBitmap(url, signal) {
    var res = await fetch(url, { signal: signal });
    if (!res.ok) throw new Error("HTTP " + res.status);
    var blob = await res.blob();
    if (blob.type !== "image/svg+xml") {
      try {
        return await createImageBitmap(blob);
      } catch (error) { /* 位图解码失败则走 img 通道重试 */ }
    }
    var objectUrl = URL.createObjectURL(blob);
    try {
      var img = new Image();
      await new Promise(function (resolve, reject) {
        img.onload = resolve;
        img.onerror = function () { reject(new Error("图片解码失败")); };
        img.src = objectUrl;
      });
      var canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth || 600;
      canvas.height = img.naturalHeight || 800;
      canvas.getContext("2d").drawImage(img, 0, 0);
      return canvas;
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  function renderGrid() {
    var grid = document.getElementById("canisterLibraryGrid");
    var status = document.getElementById("canisterLibraryStatus");
    if (!grid) return;
    var search = document.getElementById("canisterLibrarySearch");
    var query = (search && search.value ? search.value : "").trim().toLowerCase();
    var matches = CanisterSearch.compile(query);
    var list = items.filter(function (entry) { return matches(entry.index); });
    var fragment = document.createDocumentFragment();
    list.forEach(function (entry) {
      if (entry.button) {
        fragment.appendChild(entry.button);
        return;
      }
      var item = entry.item;
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "canister-library-item";
      var img = document.createElement("img");
      img.loading = "lazy";
      img.decoding = "async";
      img.src = base + item.thumb;
      img.alt = (item.name || item.id) + " 缩略图";
      btn.appendChild(img);
      var name = document.createElement("span");
      name.className = "cl-name";
      name.textContent = item.name || item.id;
      btn.appendChild(name);
      var meta = document.createElement("span");
      meta.className = "cl-meta";
      var parts = [];
      if (item.attrs && item.attrs.manufacturer) parts.push(item.attrs.manufacturer);
      if (item.attrs && item.attrs.filmType) parts.push(item.attrs.filmType);
      if (item.attrs && item.attrs.iso != null) parts.push("ISO " + item.attrs.iso);
      if (item.tags) parts.push(item.tags.join(" · "));
      meta.textContent = parts.join(" · ");
      btn.appendChild(meta);
      btn.addEventListener("click", function () { applyItem(item); });
      entry.button = btn;
      fragment.appendChild(btn);
    });
    grid.replaceChildren(fragment);
    if (status) {
      status.textContent = list.length
        ? "共 " + list.length + " 张" + (query ? "（已筛选）" : "")
        : "没有匹配的暗盒图片";
    }
  }

  async function applyItem(item) {
    if (!session) return;
    var signal = session.signal;
    var grid = document.getElementById("canisterLibraryGrid");
    if (grid.hasAttribute("aria-busy")) return;
    clearTimeout(searchTimer);
    var search = document.getElementById("canisterLibrarySearch");
    search.disabled = true;
    grid.setAttribute("aria-busy", "true");
    var status = document.getElementById("canisterLibraryStatus");
    if (status) status.textContent = "正在加载「" + (item.name || item.id) + "」原图…";
    try {
      var bitmap = await loadBitmap(base + item.original, signal);
      if (signal.aborted) {
        bitmap.close?.();
        return;
      }
      var api = infoblock();
      if (api && typeof api.setCanisterImage === "function") {
        api.setCanisterImage(bitmap, item.name || item.id);
      }
      close();
    } catch (error) {
      if (signal.aborted) return;
      console.error("图片库暗盒图加载失败", error);
      if (status) status.textContent = "暗盒图加载失败，请重试或改用本地上传";
      showNotice("图片库暗盒图加载失败，请重试或改用本地上传");
    } finally {
      if (!signal.aborted) {
        grid.removeAttribute("aria-busy");
        search.disabled = false;
      }
    }
  }

  function close() {
    session?.abort();
    session = null;
    clearTimeout(searchTimer);
    var modal = modalEl();
    if (modal) modal.hidden = true;
    document.body.style.overflow = "";
    opener?.focus({ preventScroll: true });
  }

  async function open() {
    var modal = modalEl();
    if (!modal) return;
    session?.abort();
    session = new AbortController();
    var signal = session.signal;
    opener = document.getElementById("canisterLibraryButton") || document.activeElement;
    modal.hidden = false;
    document.body.style.overflow = "hidden";
    var search = document.getElementById("canisterLibrarySearch");
    search.disabled = true;
    modal.querySelector(".frame-export-body").scrollTop = 0;
    document.getElementById("canisterLibraryClose").focus({ preventScroll: true });
    var grid = document.getElementById("canisterLibraryGrid");
    var status = document.getElementById("canisterLibraryStatus");
    if (grid) grid.innerHTML = "";
    grid.removeAttribute("aria-busy");
    items = [];
    if (status) status.textContent = "正在加载图片库…";
    var ok = await fetchData(signal);
    if (signal.aborted) return;
    if (!ok) {
      if (status) status.textContent = "图片库数据加载失败，请稍后重试或改用本地上传";
      return;
    }
    search.disabled = false;
    renderGrid();
  }

  window.FilmModules.register("canister", {
    name: "canister",
    open: open,
    close: close,
    init: function () {
      if (!document.getElementById("canisterLibraryModal")) {
        var host = document.createElement("div");
        host.innerHTML = UI_HTML;
        document.body.appendChild(host.firstElementChild);
      }
      var modal = modalEl();
      if (!modal) return;
      var trigger = document.getElementById("canisterLibraryButton");
      if (trigger) trigger.addEventListener("click", open);
      var search = document.getElementById("canisterLibrarySearch");
      if (search) search.addEventListener("input", function (event) {
        clearTimeout(searchTimer);
        if (!event.isComposing) searchTimer = setTimeout(renderGrid, 100);
      });
      ["canisterLibraryClose", "canisterLibraryDone"].forEach(function (id) {
        var btn = document.getElementById(id);
        if (btn) btn.addEventListener("click", close);
      });
      var backdrop = modal.querySelector(".frame-export-backdrop");
      if (backdrop) backdrop.addEventListener("click", close);
      document.addEventListener("keydown", function (event) {
        if (event.key !== "Escape" || modal.hidden) return;
        event.stopPropagation();
        close();
      }, true);
    }
  });
})();
