/**
 * modules/infoblock.js — 顶部索引信息区块（完整移植自 1.2.0）
 *
 * 功能：FILM / DATE / CAMERA·LENS / REMARKS 四个字段框 + 可选暗盒图（左/右）
 *       5 套模板（archive / classic / modern / lines / noir）× 8 种材质（玻璃 / 跟随 / 纸底 / 纯白 /
 *       深色 / 牛皮纸 / 羊皮纸 / 透明），不透明度 / 模糊 / 羽化 / 框圆角 / 字段占比 / 字重可调，
 *       预览画布可点暗盒实时调尺寸（50%–300%，含「与框线等宽」磁吸）。
 *
 * 衔接（全部为 1.3.0 app.js 中已存在的 MERGE HOOK，不改写上游逻辑）：
 *   H3 computeLayout  → 预留顶部高度，返回带 contentY / infoBlockRect 的布局
 *   H4 paintOverlay   → 照片行之前绘制信息区块（预览画布同时记录暗盒命中矩形）
 *
 * 依赖：1.3.0 的 .field / .checkbox-row / .text-button / .frame-export-* 组件与设计令牌。
 * 资源：fonts/ 内的 Matisse Pro、HarmonyOS Sans、OPPO Sans 4.0，textures/ 内的纸张纹理
 *
 * 对外 API（供 modules/canister.js 使用）：
 *   FilmModules.infoblock.setCanisterImage(bitmap, label) / hasCanister() / openLibraryPicker()
 */
(function () {
  "use strict";

  /* ===== 0. 基础工具 ===== */

  function clamp(value, min, max) {
    var n = Number(value);
    if (!Number.isFinite(n)) n = min;
    return Math.min(max, Math.max(min, n));
  }

  function rt() {
    return window.FilmRuntime || null;
  }

  function scheduleRender() {
    var r = rt();
    if (r && typeof r.scheduleRender === "function") r.scheduleRender();
  }

  function showNotice(text, duration) {
    var r = rt();
    if (r && typeof r.showNotice === "function") r.showNotice(text, duration);
  }

  function lightTableActive() {
    var r = rt();
    return Boolean(r && r.state && r.state.lightTable && r.state.lightTable.active);
  }

  function previewCanvas() {
    return document.getElementById("previewCanvas");
  }

  /* ===== 1. 状态（仅本模块私有，不进 1.3.0 的 state） ===== */

  var CANISTER_SCALE_MIN = 0.5;
  var CANISTER_SCALE_MAX = 3;
  var INFO_BLOCK_DEFAULT_WEIGHTS = [0.85, 1, 1.45, 1.1];
  var FIELDS = [
    { key: "Film", name: "胶卷", label: "FILM", limit: 60 },
    { key: "Date", name: "日期", label: "DATE", limit: 40 },
    { key: "Camera", name: "相机 / 镜头", label: "CAMERA / LENS", limit: 90 },
    { key: "Remarks", name: "备注", label: "REMARKS", limit: 90 }
  ];
  var MATISSE_WEIGHT_FILES = { 300: "L", 500: "M", 600: "DB", 700: "B", 800: "EB", 900: "UB" };
  var VARIABLE_FONTS = {
    harmony: { name: "HarmonyOS Sans", file: "HarmonyOS_Sans.ttf", weights: "40 900" },
    harmonySC: { name: "HarmonyOS Sans SC", file: "HarmonyOS_Sans_SC.ttf", weights: "40 900" },
    oppo: { name: "OPPO Sans 4.0", file: "OPPO Sans 4.0.ttf", weights: "100 700" }
  };
  var INFO_BLOCK_DARK_BG = "#1f2126";
  var INFO_BLOCK_TEXTURE_FILES = {
    kraft: "textures/kraft-paper.jpg",
    parchment: "textures/parchment.jpg"
  };
  var INFO_BLOCK_TEXTURE_FALLBACK = { kraft: "#e9c795", parchment: "#f3e3c3" };
  var STORE_WEIGHTS = "infoBlockWeights";
  var STORE_SCALE = "infoBlockCanisterScale";
  var STORE_ENABLED = "haidai-info-block-on";
  var STORE_COLUMNS = "haidai-info-columns";

  var el = {};
  var canisterImage = null;
  var canisterScale = 1;
  var weights = INFO_BLOCK_DEFAULT_WEIGHTS.slice();
  var fontRequests = new Map();
  var textureCache = { kraft: null, parchment: null };
  var textureRequests = {};
  var grainTile = null;
  var featherMask = null;
  var hitRect = null;
  var geom = null;

  function readStoredWeights() {
    try {
      var raw = JSON.parse(localStorage.getItem(STORE_WEIGHTS) || "null");
      if (Array.isArray(raw) && raw.length === 4
        && raw.every(function (v) { return Number.isFinite(v) && v >= 0.3 && v <= 2.5; })) {
        return raw.map(Number);
      }
    } catch (error) { /* 损坏数据忽略 */ }
    return INFO_BLOCK_DEFAULT_WEIGHTS.slice();
  }

  function saveWeights() {
    try { localStorage.setItem(STORE_WEIGHTS, JSON.stringify(weights)); } catch (error) { /* 忽略 */ }
  }

  function readStoredScale() {
    var raw = Number(localStorage.getItem(STORE_SCALE));
    return Number.isFinite(raw) && raw > 0 ? clamp(raw, CANISTER_SCALE_MIN, CANISTER_SCALE_MAX) : 1;
  }

  function saveScale() {
    try { localStorage.setItem(STORE_SCALE, String(canisterScale)); } catch (error) { /* 忽略 */ }
  }

  function readStoredEnabled() {
    try {
      var raw = localStorage.getItem(STORE_ENABLED);
      return raw === null ? true : raw === "1";
    } catch (error) {
      return true;
    }
  }

  function saveEnabled(value) {
    try { localStorage.setItem(STORE_ENABLED, value ? "1" : "0"); } catch (error) { /* 忽略 */ }
  }

  /* ===== 2. 设置采集（UI → options） ===== */

  function currentSide() {
    return el.side && el.side.value === "left" ? "left" : "right";
  }

  function visibleColumns() {
    return el.columns.filter(function (col) { return col.visible.checked; }).map(function (col) {
      return {
        label: col.field.label,
        value: col.input.value.trim(),
        weight: weights[col.index],
        labelScale: Number(col.labelSize.value) / 100,
        valueScale: Number(col.valueSize.value) / 100
      };
    });
  }

  function readOptions() {
    var blurValue = clamp(el.blur ? Number(el.blur.value) : 24, 0, 40);
    var columns = visibleColumns();
    return {
      showInfoBlock: Boolean(el.enabled.checked && (columns.length || canisterImage)),
      infoBlockTemplate: ["archive", "classic", "modern", "lines", "noir"].indexOf(el.template && el.template.value) >= 0
        ? el.template.value
        : "classic",
      infoBlockBg: ["glass", "follow", "paper", "white", "dark", "kraft", "parchment", "none"]
        .indexOf(el.bg && el.bg.value) >= 0 ? el.bg.value : "glass",
      infoBlockWeights: weights.slice(),
      infoBlockColumns: columns,
      infoBlockLabelFont: el.labelFont.value || "auto",
      infoBlockValueFont: el.valueFont.value || "matisse",
      infoBlockCanisterSide: currentSide(),
      infoBlockFeather: Boolean(el.feather && el.feather.checked),
      infoBlockRadius: clamp(el.radius ? Number(el.radius.value) : 0, 0, 100),
      infoBlockFontWeight: clamp(el.font ? Number(el.font.value) : 600, 300, 900),
      infoBlockOpacity: clamp(el.opacity ? Number(el.opacity.value) : 100, 10, 100) / 100,
      infoBlockBlurPx: blurValue,
      infoBlockValues: el.columns.map(function (col) { return col.input.value.trim(); }),
      infoBlockCanister: canisterImage,
      infoBlockCanisterScale: clamp(canisterScale, CANISTER_SCALE_MIN, CANISTER_SCALE_MAX)
    };
  }

  function applyOptions(options) {
    var settings = readOptions();
    settings.infoBlockBlurPx *= options.renderScale || 1;
    Object.keys(settings).forEach(function (key) {
      options[key] = settings[key];
    });
    return options;
  }

  /* ===== 3. 预览、导出与打印共用按需加载的字体 ===== */

  function labelFamily(options) {
    return options.infoBlockLabelFont === "auto"
      ? (options.infoBlockTemplate === "archive" ? "sans" : "matisse")
      : options.infoBlockLabelFont;
  }

  function fontStyle(family, weight, size) {
    var stack = '"Matisse Pro", serif';
    if (family === "sans") stack = "sans-serif";
    if (family === "harmony") stack = '"HarmonyOS Sans", "HarmonyOS Sans SC", sans-serif';
    if (family === "oppo") {
      stack = '"OPPO Sans 4.0", sans-serif';
      weight = Math.min(weight, 700);
    }
    return weight + " " + size + "px " + stack;
  }

  function loadFont(family, weight) {
    var variable = VARIABLE_FONTS[family];
    var key = variable ? family : "matisse-" + weight;
    if (fontRequests.has(key)) return fontRequests.get(key);
    if (typeof FontFace !== "function") return Promise.resolve(false);
    var file = variable ? variable.file : "FOT-MatissePro-" + (MATISSE_WEIGHT_FILES[weight] || "DB") + ".otf";
    var face = new FontFace(variable ? variable.name : "Matisse Pro", 'url("fonts/' + file + '")',
      { weight: variable ? variable.weights : String(weight) });
    var request = face.load().then(function (loaded) {
      document.fonts.add(loaded);
      scheduleRender();
      return true;
    }).catch(function (error) {
      console.error("信息区块字体加载失败", error);
      showNotice("信息栏字体加载失败，暂用替代字体");
      return false;
    });
    fontRequests.set(key, request);
    return request;
  }

  function ensureInfoBlockFonts(options) {
    var families = new Set();
    if (options.infoBlockTemplate === "archive") families.add("matisse");
    if (options.infoBlockColumns.length) families.add(labelFamily(options));
    options.infoBlockColumns.forEach(function (column) {
      if (!column.value) return;
      families.add(options.infoBlockValueFont);
      if (options.infoBlockValueFont === "harmony" && /[\u3000-\u9fff\uf900-\ufaff\uff00-\uffef]/u.test(column.value)) {
        families.add("harmonySC");
      }
    });
    families.delete("sans");
    return Array.from(families, function (family) { return loadFont(family, options.infoBlockFontWeight); });
  }

  /* ===== 4. 绘制基元（全部显式传入 ctx，避免共享可变上下文） ===== */

  function isDarkBackdrop(backdrop, rect) {
    if (!backdrop) return false;
    var sample = document.createElement("canvas");
    sample.width = 12;
    sample.height = 3;
    var context = sample.getContext("2d");
    var sx = backdrop.canvas.width / backdrop.w;
    var sy = backdrop.canvas.height / backdrop.h;
    context.drawImage(backdrop.canvas, rect.x * sx, rect.y * sy, rect.w * sx, rect.h * sy, 0, 0, 12, 3);
    var pixels = context.getImageData(0, 0, 12, 3).data;
    var sum = 0;
    for (var i = 0; i < pixels.length; i += 4) {
      sum += pixels[i] * 0.213 + pixels[i + 1] * 0.715 + pixels[i + 2] * 0.072;
    }
    return sum / 36 < 136;
  }

  function resolveInfoBlockTheme(options, rect) {
    var template = options.infoBlockTemplate || "classic";
    var bgChoice = options.infoBlockBg || "glass";
    var bg;
    if (bgChoice === "paper") bg = "#f7f1e6";
    else if (bgChoice === "white") bg = "#ffffff";
    else if (bgChoice === "dark") bg = INFO_BLOCK_DARK_BG;
    else if (bgChoice === "none") bg = null;
    else bg = bgChoice;
    var adaptive = bg === "glass" || bg === "follow" || !bg;
    var onDark = bg === INFO_BLOCK_DARK_BG || (adaptive &&
      (template === "noir" || (template === "archive" && isDarkBackdrop(options.backdrop, rect))));
    var palette = onDark
      ? {
          ink: "#f2efe8",
          muted: "rgba(255, 251, 242, 0.87)",
          border: "rgba(242, 239, 232, 0.5)",
          strongBorder: "rgba(242, 239, 232, 0.82)",
          accent: "#ffbc79"
        }
      : {
          ink: "#2b2620",
          muted: "rgba(31, 27, 22, 0.83)",
          border: "rgba(43, 38, 32, 0.4)",
          strongBorder: "rgba(43, 38, 32, 0.78)",
          accent: "#a02f1d"
        };
    return {
      template: template,
      bg: bg,
      onDark: onDark,
      ink: palette.ink,
      muted: palette.muted,
      border: palette.border,
      strongBorder: palette.strongBorder,
      accent: palette.accent
    };
  }

  function getGrainTile() {
    if (grainTile) return grainTile;
    try {
      var tile = document.createElement("canvas");
      tile.width = 96;
      tile.height = 96;
      var tctx = tile.getContext("2d");
      var image = tctx.createImageData(96, 96);
      var data = image.data;
      for (var i = 0; i < data.length; i += 4) {
        var value = 200 + Math.round(Math.random() * 40);
        data[i] = value;
        data[i + 1] = value - 4;
        data[i + 2] = value - 12;
        data[i + 3] = Math.random() < 0.6 ? 14 : 34;
      }
      tctx.putImageData(image, 0, 0);
      grainTile = tile;
    } catch (error) {
      grainTile = false;
    }
    return grainTile || null;
  }

  function traceInfoBlockPath(c, rect, r) {
    c.beginPath();
    c.moveTo(rect.x + r, rect.y);
    c.arcTo(rect.x + rect.w, rect.y, rect.x + rect.w, rect.y + rect.h, r);
    c.arcTo(rect.x + rect.w, rect.y + rect.h, rect.x, rect.y + rect.h, r);
    c.arcTo(rect.x, rect.y + rect.h, rect.x, rect.y, r);
    c.arcTo(rect.x, rect.y, rect.x + rect.w, rect.y, r);
    c.closePath();
  }

  function ensureInfoBlockTexture(kind) {
    var existing = textureCache[kind];
    if (textureRequests[kind]) return existing;
    var src = INFO_BLOCK_TEXTURE_FILES[kind];
    if (!src) return null;
    textureRequests[kind] = new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () {
        textureCache[kind] = img;
        resolve();
        scheduleRender();
      };
      img.onerror = function () { resolve(); };
      img.src = src;
    });
    return null;
  }

  function drawInfoBlockTexture(c, rect, options, kind) {
    var img = ensureInfoBlockTexture(kind);
    var alpha = clamp(Number(options.infoBlockOpacity) || 1, 0.1, 1);
    if (!img) {
      c.save();
      c.globalAlpha = alpha;
      c.fillStyle = INFO_BLOCK_TEXTURE_FALLBACK[kind] || "#f7f1e6";
      c.fillRect(rect.x, rect.y, rect.w, rect.h);
      c.restore();
      return;
    }
    var blur = Math.max(0, options.infoBlockBlurPx || 0);
    var bleed = Math.round(blur * 2 + 2);
    var destW = rect.w + bleed * 2;
    var destH = rect.h + bleed * 2;
    var iw = img.naturalWidth || img.width;
    var ih = img.naturalHeight || img.height;
    if (!iw || !ih) return;
    var cover = Math.max(destW / iw, destH / ih);
    var srcW = destW / cover;
    var srcH = destH / cover;
    var sx = (iw - srcW) / 2;
    var sy = (ih - srcH) / 2;
    c.save();
    var nativeBlur = "filter" in c;
    if (blur > 0 && nativeBlur) c.filter = "blur(" + blur + "px)";
    c.globalAlpha = alpha;
    c.drawImage(img, sx, sy, srcW, srcH, rect.x - bleed, rect.y - bleed, destW, destH);
    c.restore();
    if (!nativeBlur) FilmFrameShared.blurSurface(c, blur);
  }

  function drawInfoBlockGlass(c, rect, options, theme, isFrosted) {
    var blur = Math.max(0, options.infoBlockBlurPx || 0);
    var bg = options.backdrop;
    if (bg) {
      var scale = isFrosted ? 1.08 : 1;
      var origin = options.materialOrigin;
      c.save();
      var nativeBlur = "filter" in c;
      if (nativeBlur) c.filter = "blur(" + blur + "px) saturate(" + (isFrosted ? 0.72 : 0.9) + ")";
      c.drawImage(bg.canvas,
        rect.x - origin.x * scale - rect.w * (scale - 1) / 2,
        rect.y - origin.y * scale - rect.h * (scale - 1) / 2,
        bg.w * scale, bg.h * scale);
      c.restore();
      if (!nativeBlur) FilmFrameShared.blurSurface(c, blur);
    }

    var tone = theme.onDark
      ? "rgba(31, 33, 38, 0.92)"
      : (options.backgroundMode === "white" || lightTableActive() ? "#ffffff" : "#f6f1e7");
    c.save();
    c.globalAlpha = clamp(Number(options.infoBlockOpacity) || 0.6, 0.1, 1);
    c.fillStyle = tone;
    c.fillRect(rect.x - 2, rect.y - 2, rect.w + 4, rect.h + 4);
    c.restore();

    if (isFrosted) {
      var sheen = c.createLinearGradient(rect.x, rect.y, rect.x + rect.w * 0.7, rect.y + rect.h);
      sheen.addColorStop(0, theme.onDark ? "rgba(255,255,255,0.06)" : "rgba(255,255,255,0.2)");
      sheen.addColorStop(0.5, "rgba(255, 255, 255, 0.05)");
      sheen.addColorStop(1, "rgba(255, 255, 255, 0)");
      c.fillStyle = sheen;
      c.fillRect(rect.x, rect.y, rect.w, rect.h);
      var tile = getGrainTile();
      if (tile) {
        var pattern = c.createPattern(tile, "repeat");
        if (pattern) {
          c.save();
          c.globalAlpha = 0.06;
          c.fillStyle = pattern;
          c.fillRect(rect.x, rect.y, rect.w, rect.h);
          c.restore();
        }
      }
    }
  }

  // 按到圆角轮廓的内距平滑淡出，最外圈像素完全透明，不依赖浏览器的 blur 截断范围。
  function getFeatherMask(w, h, radius) {
    var shortSide = Math.min(w, h);
    var fade = Math.max(1, shortSide * 0.17);
    var r = Math.min(shortSide * 0.37, fade + radius * 0.72);
    if (featherMask && featherMask.w === w && featherMask.h === h && featherMask.r === r) {
      return featherMask.canvas;
    }
    var mask = document.createElement("canvas");
    mask.width = w;
    mask.height = h;
    var context = mask.getContext("2d");
    var pixels = context.createImageData(w, h);
    for (var y = 0; y < h; y++) {
      var dy = Math.min(y, h - 1 - y);
      for (var x = 0; x < w; x++) {
        var dx = Math.min(x, w - 1 - x);
        var distance = dx < r && dy < r
          ? r - Math.hypot(r - dx, r - dy)
          : Math.min(dx, dy);
        var t = Math.max(0, Math.min(1, distance / fade));
        pixels.data[(y * w + x) * 4 + 3] = 255 * t * t * (3 - 2 * t);
      }
    }
    context.putImageData(pixels, 0, 0);
    featherMask = { w: w, h: h, r: r, canvas: mask };
    return mask;
  }

  // 整张信息栏只生成一次材质。字、线和暗盒仍在目标画布上按原分辨率绘制。
  function drawMaterial(c, rect, r, options, theme) {
    if (!theme.bg) return;
    if (!options.material) {
      var scale = Math.min(1, ("filter" in c ? 2048 : 1024) / rect.w, 1024 / rect.h);
      var layer = document.createElement("canvas");
      layer.width = Math.ceil(rect.w * scale);
      layer.height = Math.ceil(rect.h * scale);
      var context = layer.getContext("2d");
      var local = { x: 0, y: 0, w: layer.width, h: layer.height };
      var settings = Object.assign({}, options, {
        materialOrigin: { x: rect.x * scale, y: rect.y * scale },
        infoBlockBlurPx: options.infoBlockBlurPx * scale
      });
      if (options.backdrop) {
        settings.backdrop = {
          canvas: options.backdrop.canvas,
          w: options.backdrop.w * scale,
          h: options.backdrop.h * scale
        };
      }
      var glass = theme.bg === "glass" || theme.bg === "follow";
      var paper = theme.bg === "kraft" || theme.bg === "parchment";
      if (glass) {
        drawInfoBlockGlass(context, local, settings, theme, theme.bg === "glass");
      } else if (paper) {
        drawInfoBlockTexture(context, local, settings, theme.bg);
      } else {
        context.fillStyle = theme.bg;
        context.fillRect(0, 0, layer.width, layer.height);
      }
      if (options.infoBlockFeather) {
        context.globalCompositeOperation = "destination-in";
        context.drawImage(getFeatherMask(layer.width, layer.height, r * scale), 0, 0);
      }
      options.material = layer;
    }
    c.save();
    if (!options.infoBlockFeather) {
      traceInfoBlockPath(c, rect, r);
      c.clip();
    }
    c.drawImage(options.material, rect.x, rect.y, rect.w, rect.h);
    c.restore();
  }

  function writeValue(c, text, x, y, width, size, options, theme, alignBottom) {
    if (!text || width <= 0) return;
    c.fillStyle = theme.ink;
    c.textBaseline = "middle";
    c.textAlign = "left";
    c.font = fontStyle(options.infoBlockValueFont, options.infoBlockFontWeight, size);
    var measured = c.measureText(text).width;
    if (measured > width) {
      size *= Math.max(0.64, width / measured);
      c.font = fontStyle(options.infoBlockValueFont, options.infoBlockFontWeight, size);
      if (c.measureText(text).width > width) {
        var chars = Array.from(text);
        while (chars.length && c.measureText(chars.join("") + "…").width > width) chars.pop();
        text = chars.join("") + "…";
      }
    }
    // 按缩放、截断后的实际字底对齐，避免中英文或不同字号贴线程度不一。
    if (alignBottom) y -= c.measureText(text).actualBoundingBoxDescent ?? size * 0.5;
    c.fillText(text, x, y, width);
  }

  function writeLabel(c, def, x, y, width, size, options) {
    var family = labelFamily(options);
    var weight = family === "sans" ? 600 : options.infoBlockFontWeight;
    size *= def.labelScale;
    c.font = fontStyle(family, weight, size);
    var measured = c.measureText(def.label).width;
    if (measured > width) c.font = fontStyle(family, weight, size * width / measured);
    c.fillText(def.label, x, y, width);
  }

  function drawArchive(c, fields, defs, total, options, theme, count) {
    var h = Math.min(fields.h, fields.w / 5.2);
    var top = fields.y + (fields.h - h) / 2;
    var x = fields.x + h * 0.09;
    var w = fields.w - h * 0.18;
    var stroke = Math.max(1, h * 0.005);
    var measure = options.is120 ? "120" : options.isHalfFrame ? "135 HALF" : options.isWide135 ? "135 WIDE" : "135";
    c.save();
    c.textBaseline = "middle";
    c.textAlign = "left";
    if (options.infoBlockBg === "none" || options.infoBlockOpacity < 0.48) {
      c.shadowColor = theme.onDark ? "#100f0d" : "#fffdfa";
      c.shadowBlur = h * 0.028;
    }
    c.fillStyle = theme.accent;
    c.fillRect(x, top + h * 0.072, h * 0.034, h * 0.156);
    c.fillStyle = theme.ink;
    c.font = fontStyle("matisse", options.infoBlockFontWeight, h * 0.171);
    c.fillText("Film Index", x + h * 0.089, top + h * 0.158);
    c.textAlign = "right";
    c.fillStyle = theme.muted;
    c.font = "600 " + h * 0.098 + "px monospace";
    c.fillText(measure + "  /  " + String(count).padStart(2, "0") + (count === 1 ? " FRAME" : " FRAMES"),
      x + w, top + h * 0.16, w * 0.54);
    c.textAlign = "left";
    c.fillStyle = theme.border;
    c.fillRect(x, top + h * 0.315, w, stroke);
    var gap = h * 0.11;
    var ruleY = top + h * 0.9;
    defs.forEach(function (def) {
      var width = (w - gap * (defs.length - 1)) * def.weight / total;
      c.fillStyle = theme.ink;
      writeLabel(c, def, x, top + h * 0.487, width, h * 0.101, options);
      writeValue(c, def.value, x, ruleY - h * 0.04, width, h * 0.143 * def.valueScale, options, theme, true);
      c.fillStyle = theme.border;
      c.fillRect(x, ruleY, width, stroke);
      c.fillStyle = theme.strongBorder;
      c.fillRect(x, top + h * 0.88, stroke, h * 0.024);
      c.fillRect(x + width - stroke, top + h * 0.88, stroke, h * 0.024);
      x += width + gap;
    });
    c.restore();
  }

  /* ===== 5. 信息区块主体 ===== */

  function drawInfoBlock(c, rect, options, items, isPreview) {
    var theme = options.infoTheme || (options.infoTheme = resolveInfoBlockTheme(options, rect));
    var rBase = options.is120
      ? Math.max(2, Math.round(options.frameW * 0.004))
      : Math.max(6, Math.round(options.frameW * 0.015));
    var radiusT = clamp(Number(options.infoBlockRadius) || 0, 0, 100) / 100;
    var featherOn = Boolean(options.infoBlockFeather);
    var isTranslucent = theme.bg === "glass" || theme.bg === "follow";

    // ── 几何先行：外框圆角必须与字段框圆角取同一个值 ──
    var pad = rect.h * 0.07;
    var inner = {
      x: rect.x + pad,
      y: rect.y + pad,
      w: rect.w - pad * 2,
      h: rect.h - pad * 2
    };
    var zoneW = options.infoBlockCanister ? Math.round(Math.min(inner.h * 0.92, inner.w * 0.24)) : 0;
    var fieldsGap = zoneW ? Math.round(inner.h * 0.1) : 0;
    var canisterOnLeft = options.infoBlockCanisterSide === "left";
    var canisterRect = null;
    if (zoneW) {
      var img = options.infoBlockCanister;
      if (img && img.width > 0 && img.height > 0) {
        var zoneX = canisterOnLeft ? inner.x : inner.x + inner.w - zoneW;
        var fitScale = Math.min(zoneW / img.width, inner.h / img.height);
        var scale = clamp(Number(options.infoBlockCanisterScale) || 1, CANISTER_SCALE_MIN, CANISTER_SCALE_MAX);
        var drawH = img.height * fitScale * scale;
        var drawW = (drawH / img.height) * img.width;
        canisterRect = {
          x: zoneX + (zoneW - drawW) / 2,
          y: inner.y + (inner.h - drawH) / 2,
          w: drawW,
          h: drawH
        };
        if (isPreview) {
          geom = { innerH: inner.h, fitH: img.height * fitScale };
        }
      } else if (isPreview) {
        geom = null;
      }
    } else if (isPreview) {
      geom = null;
    }
    var fields = zoneW
      ? {
          x: canisterOnLeft ? inner.x + zoneW + fieldsGap : inner.x,
          y: inner.y,
          w: inner.w - zoneW - fieldsGap,
          h: inner.h
        }
      : inner;

    var defs = options.infoBlockColumns;
    var isLines = theme.template === "lines";
    var boxGap = isLines ? 0 : Math.round(fields.h * 0.09);
    var usableW = fields.w - boxGap * Math.max(0, defs.length - 1);
    var totalWeight = defs.reduce(function (sum, def) { return sum + def.weight; }, 0);
    var boxRLimit = Math.min.apply(null, [fields.h / 2].concat(defs.map(function (def) {
      return ((usableW * def.weight) / totalWeight) / 2;
    })));
    var boxR = radiusT > 0 && defs.length
      ? Math.min(Math.round(Math.min(fields.h, usableW / defs.length) * 0.2 * radiusT), Math.floor(boxRLimit))
      : 0;
    var r = theme.template === "archive" ? rect.h * (0.035 + 0.2 * radiusT) : Math.max(rBase, boxR);
    drawMaterial(c, rect, r, options, theme);

    // 半透明材质边缘：1px 半透明白色高光描边（羽化时取消硬描边）
    if (isTranslucent && !featherOn) {
      c.save();
      traceInfoBlockPath(c, { x: rect.x + 0.5, y: rect.y + 0.5, w: rect.w - 1, h: rect.h - 1 }, r);
      c.strokeStyle = theme.onDark ? "rgba(255, 255, 255, 0.28)" : "rgba(255, 255, 255, 0.55)";
      c.lineWidth = 1;
      c.stroke();
      c.restore();
    }

    // 暗盒图：绘制在材质之上，并记录命中矩形（仅预览画布）
    if (canisterRect) {
      c.save();
      traceInfoBlockPath(c, rect, r);
      c.clip();
      c.beginPath();
      c.rect(canisterOnLeft ? rect.x : fields.x + fields.w, rect.y, zoneW + fieldsGap + pad, rect.h);
      c.clip();
      c.drawImage(options.infoBlockCanister, canisterRect.x, canisterRect.y, canisterRect.w, canisterRect.h);
      c.restore();
      if (isPreview) {
        var left = Math.max(canisterRect.x, canisterOnLeft ? rect.x : fields.x + fields.w);
        var right = Math.min(canisterRect.x + canisterRect.w, canisterOnLeft ? fields.x : rect.x + rect.w);
        var top = Math.max(canisterRect.y, rect.y);
        hitRect = { x: left, y: top, w: right - left, h: Math.min(rect.y + rect.h, canisterRect.y + canisterRect.h) - top };
      }
    } else if (isPreview) {
      hitRect = null;
    }

    if (theme.template === "archive") {
      drawArchive(c, fields, defs, totalWeight, options, theme, items.length);
      return;
    }
    var lineWidth = Math.max(1, options.frameW * 0.005);
    var inset = Math.round(fields.h * 0.07);
    var fontSize = fields.h * 0.15;

    c.save();
    c.lineWidth = lineWidth;
    c.textBaseline = "middle";
    c.textAlign = "left";

    if (isLines) {
      c.strokeStyle = theme.border;
      c.beginPath();
      var dividerX = fields.x;
      for (var d = 0; d < defs.length - 1; d += 1) {
        dividerX += (usableW * defs[d].weight) / totalWeight;
        var lineX = Math.round(dividerX) + lineWidth / 2;
        c.moveTo(lineX, fields.y);
        c.lineTo(lineX, fields.y + fields.h);
      }
      c.stroke();
    }

    var baseY = fields.y + fields.h - Math.max(lineWidth, fields.h * 0.025);
    var valueY = isLines ? baseY - lineWidth / 2 - fields.h * 0.04 : fields.y + fields.h * 0.6;
    var colX = fields.x;
    defs.forEach(function (def, index) {
      var width = (usableW * def.weight) / totalWeight;
      var accent = index === 0 && !isLines;
      if (!isLines) {
        c.strokeStyle = accent && theme.template === "classic"
          ? theme.accent
          : theme.template === "classic" ? theme.strongBorder : theme.border;
        if (boxR > 0.5) {
          traceInfoBlockPath(c, { x: colX, y: fields.y, w: width, h: fields.h },
            Math.min(boxR, width / 2, fields.h / 2));
          c.stroke();
        } else {
          c.strokeRect(colX, fields.y, width, fields.h);
        }
      } else {
        c.strokeStyle = theme.border;
        c.beginPath();
        c.moveTo(colX + width * 0.04, baseY);
        c.lineTo(colX + width * 0.96, baseY);
        c.stroke();
      }
      c.fillStyle = accent ? theme.accent : theme.muted;
      var insetX = Math.min(inset, width * 0.1);
      var labelY = fields.y + inset + fontSize * def.labelScale / 2;
      writeLabel(c, def, colX + insetX, labelY, width - insetX * 2, fontSize, options);
      writeValue(c, def.value, colX + insetX, valueY,
        width - insetX * 2, fontSize * def.valueScale, options, theme, isLines);
      colX += width + boxGap;
    });
    c.restore();
  }

  /* ===== 6. 布局 / 绘制钩子 ===== */

  function computeLayout(itemCount, options, baseFn) {
    applyOptions(options);
    if (!options.showInfoBlock) {
      hitRect = null;
      geom = null;
      return undefined;
    }
    var base = baseFn();
    var refBlockH = Math.round(options.frameW * 1.02);
    var blockH = refBlockH;
    var blockGap = options.rowGap;
    if (options.is120) {
      // 120 画幅画布更窄，按「同 frameW 下 135 六列布局的画布宽」等比收敛区块高度与间距
      var tune = (rt() && rt().TUNE) || {};
      var margin135 = options.frameW * (tune.margin135 || 0.02);
      var px135 = options.frameW / 36;
      var gap135 = Math.max(10, Math.round(px135 * 2));
      var stripPad135 = Math.round(options.frameW * 0.085);
      var canvasW135 = 6 * options.frameW + 5 * gap135 + stripPad135 * 2 + margin135 * 2 + options.sheetPad * 2;
      blockH = Math.max(24, Math.min(refBlockH, Math.round((base.canvasW / canvasW135) * refBlockH)));
      blockGap = Math.max(6, Math.round(blockH * (options.rowGap / refBlockH)));
    }
    if (options.infoBlockTemplate === "archive") {
      blockH = Math.min(blockH, Math.round((base.canvasW - 2 * options.sheetPad) / 5.3));
    }
    var contentY = blockH + blockGap;
    return {
      rows: base.rows,
      stripW: base.stripW,
      stripH: base.stripH,
      canvasW: base.canvasW,
      canvasH: base.canvasH + contentY,
      outerMargin: base.outerMargin,
      contentX: 0,
      contentY: contentY,
      infoBlockRect: {
        x: options.sheetPad,
        y: options.sheetPad - contentY,
        w: base.canvasW - options.sheetPad * 2,
        h: blockH
      }
    };
  }

  function paintOverlay(c, payload) {
    var options = payload.options;
    var layout = payload.layout;
    var isPreview = c.canvas === previewCanvas();
    if (!options.showInfoBlock || !layout || !layout.infoBlockRect) {
      if (isPreview) {
        hitRect = null;
        geom = null;
      }
      return;
    }
    var block = layout.infoBlockRect;
    var rect = {
      x: block.x + (layout.contentX || 0),
      y: block.y + (layout.contentY || 0),
      w: block.w,
      h: block.h
    };
    var bounds = payload.cullRect;
    if (bounds && (rect.y + rect.h < bounds.y || rect.y > bounds.y + bounds.height ||
        rect.x + rect.w < bounds.x || rect.x > bounds.x + bounds.width)) return;
    drawInfoBlock(c, rect, options, payload.items, isPreview);
    if (isPreview) {
      el.sampleRect = rect;
      syncSample();
      ensureInfoBlockFonts(options);
    }
  }

  /* ===== 7. UI 注入 ===== */

  var FONT_CHOICES = [
    '<option value="matisse">Matisse Pro</option>',
    '<option value="harmony">HarmonyOS Sans</option>',
    '<option value="oppo">OPPO Sans 4.0</option>'
  ].join("");

  function columnHtml(field) {
    var id = "info" + field.key;
    return '<div class="info-column">' +
      '<label class="checkbox-row"><input type="checkbox" id="' + id + 'Visible" aria-label="显示' + field.name + '" checked />' +
      '<span>' + field.name + '</span></label>' +
      '<label class="field"><input type="text" id="' + id + '" aria-label="' + field.name +
      '内容" maxlength="' + field.limit + '" /></label></div>';
  }

  function columnSizeHtml(field) {
    function slider(key, name) {
      var id = "info" + field.key + key + "Size";
      return '<label class="field"><span class="field-label-row">' + name +
        '<output for="' + id + '">100%</output></span>' +
        '<input type="range" id="' + id + '" aria-label="' + field.name + name +
        '字号" min="60" max="150" step="5" value="100" /></label>';
    }
    return '<div class="info-column-size" role="group" aria-label="' + field.name + '字号">' +
      '<strong>' + field.name + '</strong>' + slider("Label", "栏名") + slider("Value", "内容") + '</div>';
  }

  var UI_HTML = [
    '<summary><span class="step-no" aria-hidden="true">05</span><span class="step-title">信息栏设置</span><span id="stepChipInfo" class="chip"></span></summary>',
    '<div class="step-body">',
    '<label class="checkbox-row" id="showInfoBlockField">',
    '  <input id="showInfoBlock" type="checkbox" />',
    '  <span>显示顶部信息栏</span>',
    '</label>',
    '<div id="infoBlockFields" hidden>',
    '  <canvas id="infoBlockSample" aria-label="信息栏预览" hidden></canvas>',
    '  <label class="field">',
    '    <span>信息栏样式</span>',
    '    <select id="infoBlockTemplate">',
    '      <option value="archive" selected>胶片档案</option>',
    '      <option value="classic">经典胶片</option>',
    '      <option value="modern">简洁框线</option>',
    '      <option value="lines">极简线条</option>',
    '      <option value="noir">暗房夜色</option>',
    '    </select>',
    '  </label>',
    '  <div class="info-block-values">' + FIELDS.map(columnHtml).join("") + '</div>',
    '  <button type="button" class="text-button" id="infoBlockProportionButton">调整字段占比</button>',
    '  <details class="stock-advanced info-typography">',
    '    <summary>分栏字体与字号</summary>',
    '    <div class="info-type-controls">',
    '      <label class="field"><span>分栏字体</span><select id="infoBlockLabelFont">',
    '        <option value="auto">跟随模板</option>' + FONT_CHOICES,
    '      </select></label>',
    '      <label class="field"><span>内容字体</span><select id="infoBlockValueFont">' + FONT_CHOICES + '</select></label>',
    '      <label class="field"><span>信息栏字重</span><select id="infoBlockFont">',
    '        <option value="300">300 · 细</option>',
    '        <option value="500">500 · 中等</option>',
    '        <option value="600" selected>600 · 半粗</option>',
    '        <option value="700">700 · 粗</option>',
    '        <option value="800">800 · 特粗</option>',
    '        <option value="900">900 · 超粗</option>',
    '      </select></label>',
    '      <small class="field-hint info-font-credits">内置 <a href="fonts/HarmonyOS-Sans-LICENSE.txt" target="_blank" rel="noopener">HarmonyOS Sans</a>、<span><a href="fonts/OPPO-Sans-LICENSE.txt" target="_blank" rel="noopener">OPPO Sans 4.0</a>（最高 700）</span></small>',
    FIELDS.map(columnSizeHtml).join(""),
    '      <button class="text-button" id="infoBlockResetSizes" type="button">恢复默认字号</button>',
    '    </div>',
    '  </details>',
    '  <label class="field">',
    '    <span>底色与材质</span>',
    '    <select id="infoBlockBg">',
    '      <option value="glass" selected>磨砂玻璃</option>',
    '      <option value="follow">跟随背景样式</option>',
    '      <option value="paper">纸底（不透明）</option>',
    '      <option value="white">纯白（不透明）</option>',
    '      <option value="dark">深色</option>',
    '      <option value="kraft">做旧牛皮纸</option>',
    '      <option value="parchment">做旧羊皮纸</option>',
    '      <option value="none">透明</option>',
    '    </select>',
    '  </label>',
    '  <div class="info-block-range-list" id="infoBlockRangeList">',
    '    <label class="field info-block-range-field">',
    '      <span class="field-label-row">不透明度 <output id="infoBlockOpacityValue" for="infoBlockOpacity">60%</output></span>',
    '      <input id="infoBlockOpacity" type="range" min="10" max="100" step="1" value="60" list="infoBlockOpacityTicks" />',
    '      <datalist id="infoBlockOpacityTicks"></datalist>',
    '    </label>',
    '    <label class="field info-block-range-field">',
    '      <span class="field-label-row">模糊 <output id="infoBlockBlurValue" for="infoBlockBlur">24px</output></span>',
    '      <input id="infoBlockBlur" type="range" min="0" max="40" step="1" value="24" list="infoBlockBlurTicks" />',
    '      <datalist id="infoBlockBlurTicks"></datalist>',
    '    </label>',
    '    <label class="field info-block-range-field">',
    '      <span class="field-label-row">框圆角 <output id="infoBlockRadiusValue" for="infoBlockRadius">0%</output></span>',
    '      <input id="infoBlockRadius" type="range" min="0" max="100" step="1" value="0" list="infoBlockRadiusTicks" />',
    '      <datalist id="infoBlockRadiusTicks"></datalist>',
    '    </label>',
    '  </div>',
    '  <label class="checkbox-row" id="infoBlockFeatherField">',
    '    <input id="infoBlockFeather" type="checkbox" />',
    '    <span>边缘羽化（融入背景）</span>',
    '  </label>',
    '  <label class="field">',
    '    <span>暗盒位置</span>',
    '    <select id="infoBlockCanisterSide">',
    '      <option value="right" selected>右侧</option>',
    '      <option value="left">左侧</option>',
    '    </select>',
    '  </label>',
    '  <div class="field" role="group" aria-label="暗盒图片">',
    '    <span>暗盒图片</span>',
    '    <input id="infoBlockImageInput" hidden type="file" accept="image/png,image/webp,image/gif,image/jpeg" />',
    '    <div class="info-block-image-actions">',
    '      <button type="button" class="text-button" id="infoBlockUpload">本地上传</button>',
    '      <button type="button" class="text-button" id="canisterLibraryButton">从暗盒库选择</button>',
    '    </div>',
    '  </div>',
    '  <button type="button" class="text-button" id="infoBlockImageClear" hidden>移除暗盒图片</button>',
    '</div></div>'
  ].join("\n");

  var PROPORTION_HTML = [
    '<div class="frame-export-modal" id="infoBlockProportionModal" role="dialog" aria-modal="true" aria-labelledby="infoBlockProportionTitle" hidden>',
    '  <div class="frame-export-backdrop"></div>',
    '  <div class="frame-export-container proportion-container" tabindex="-1">',
    '    <div class="frame-export-header">',
    '      <div>',
    '        <h3 id="infoBlockProportionTitle">调整字段占比</h3>',
    '      </div>',
    '      <button type="button" class="frame-export-close" id="infoBlockProportionClose" aria-label="关闭">×</button>',
    '    </div>',
    '    <div class="frame-export-body">',
    '      <div class="proportion-preview" id="infoBlockProportionPreview" aria-hidden="true"></div>',
    FIELDS.map(function (field) {
      var id = "prop" + field.key;
      return '<label class="field"><span class="field-label-row">' + field.label +
        ' <output for="' + id + '" id="' + id + 'Value"></output></span>' +
        '<input type="range" id="' + id + '" min="0.3" max="2.5" step="0.05" /></label>';
    }).join(""),
    '    </div>',
    '    <div class="frame-export-footer">',
    '      <button type="button" class="text-button" id="infoBlockProportionReset">恢复默认</button>',
    '      <button type="button" class="primary-button" id="infoBlockProportionDone">完成</button>',
    '    </div>',
    '  </div>',
    '</div>'
  ].join("\n");

  var MENU_HTML = [
    '<div class="frame-menu" id="infoBlockCanisterMenu" role="menu" hidden>',
    '  <div class="frame-menu-group">',
    '    <div class="frame-menu-slider">',
    '      <span class="field-label-row">暗盒尺寸 <output id="canisterMenuValue">100%</output></span>',
    '      <input id="canisterMenuScale" type="range" min="50" max="300" step="1" value="100" list="canisterMenuTicks" />',
    '      <datalist id="canisterMenuTicks"></datalist>',
    '      <small class="field-hint">上下边缘接近 FILM / DATE 框线时自动吸附对齐；超出信息栏的部分会被裁掉</small>',
    '    </div>',
    '    <button type="button" role="menuitem" data-action="canister-replace">',
    '      <span class="menu-icon">⇪</span>',
    '      <span>更换暗盒图片</span>',
    '    </button>',
    '    <button type="button" role="menuitem" data-action="canister-reset">',
    '      <span class="menu-icon">↺</span>',
    '      <span>恢复默认 100%</span>',
    '    </button>',
    '  </div>',
    '</div>'
  ].join("\n");

  function injectUi() {
    var steps = document.querySelector(".controls .steps");
    if (!steps) return false;
    if (!document.getElementById("showInfoBlock")) {
      var holder = document.createElement("details");
      holder.id = "stepInfo";
      holder.className = "step workflow-panel";
      holder.innerHTML = UI_HTML;
      steps.appendChild(holder);
    }
    if (!document.getElementById("infoBlockProportionModal")) {
      var host = document.createElement("div");
      host.innerHTML = PROPORTION_HTML;
      document.body.appendChild(host.firstElementChild);
    }
    if (!document.getElementById("infoBlockCanisterMenu")) {
      var menuHost = document.createElement("div");
      menuHost.innerHTML = MENU_HTML;
      document.body.appendChild(menuHost.firstElementChild);
    }
    return Boolean(document.getElementById("showInfoBlock"));
  }

  function cacheEl() {
    el.enabled = document.getElementById("showInfoBlock");
    el.fields = document.getElementById("infoBlockFields");
    el.template = document.getElementById("infoBlockTemplate");
    el.bg = document.getElementById("infoBlockBg");
    el.font = document.getElementById("infoBlockFont");
    el.labelFont = document.getElementById("infoBlockLabelFont");
    el.valueFont = document.getElementById("infoBlockValueFont");
    el.resetSizes = document.getElementById("infoBlockResetSizes");
    el.opacity = document.getElementById("infoBlockOpacity");
    el.blur = document.getElementById("infoBlockBlur");
    el.radius = document.getElementById("infoBlockRadius");
    el.opacityValue = document.getElementById("infoBlockOpacityValue");
    el.blurValue = document.getElementById("infoBlockBlurValue");
    el.radiusValue = document.getElementById("infoBlockRadiusValue");
    el.panel = document.getElementById("stepInfo");
    el.sample = document.getElementById("infoBlockSample");
    el.chip = document.getElementById("stepChipInfo");
    el.columns = FIELDS.map(function (field, index) {
      var id = "info" + field.key;
      return {
        field: field,
        index: index,
        input: document.getElementById(id),
        visible: document.getElementById(id + "Visible"),
        labelSize: document.getElementById(id + "LabelSize"),
        valueSize: document.getElementById(id + "ValueSize"),
        proportion: document.getElementById("prop" + field.key),
        proportionValue: document.getElementById("prop" + field.key + "Value")
      };
    });
    el.columnSettings = Array.from(el.fields.querySelectorAll(
      ".info-column input[type=checkbox], .info-type-controls select, .info-type-controls input, #infoBlockRadius"
    ));
    el.feather = document.getElementById("infoBlockFeather");
    el.side = document.getElementById("infoBlockCanisterSide");
    el.imageInput = document.getElementById("infoBlockImageInput");
    el.imageClear = document.getElementById("infoBlockImageClear");
    el.proportionModal = document.getElementById("infoBlockProportionModal");
    el.proportionPreview = document.getElementById("infoBlockProportionPreview");
    el.proportionButton = document.getElementById("infoBlockProportionButton");
    el.menu = document.getElementById("infoBlockCanisterMenu");
    el.menuScale = document.getElementById("canisterMenuScale");
    el.menuValue = document.getElementById("canisterMenuValue");
  }

  function fillTickDatalist(datalist, from, to, step) {
    if (!datalist) return;
    var stride = step || 1;
    for (var value = from; value <= to; value += stride) {
      var option = document.createElement("option");
      option.value = String(value);
      datalist.appendChild(option);
    }
  }

  function updateRangeOutputs() {
    if (el.opacityValue && el.opacity) el.opacityValue.textContent = el.opacity.value + "%";
    if (el.blurValue && el.blur) el.blurValue.textContent = el.blur.value + "px";
    if (el.radiusValue && el.radius) el.radiusValue.textContent = el.radius.value + "%";
    el.columns.forEach(function (col) {
      [col.labelSize, col.valueSize].forEach(function (slider) {
        var value = slider.value + "%";
        slider.setAttribute("aria-valuetext", value);
        slider.parentElement.querySelector("output").textContent = value;
      });
    });
  }

  // 仅记录版式，不保存用户填写的单卷文字。
  function saveColumnSettings() {
    var data = {};
    el.columnSettings.forEach(function (input) {
      data[input.id] = input.type === "checkbox" ? input.checked : input.value;
    });
    try { localStorage.setItem(STORE_COLUMNS, JSON.stringify(data)); } catch (error) { /* 仅本次生效 */ }
  }

  function restoreColumnSettings() {
    var data;
    try { data = JSON.parse(localStorage.getItem(STORE_COLUMNS)); } catch (error) { return; }
    if (!data) return;
    el.columnSettings.forEach(function (input) {
      var value = data[input.id];
      if (input.type === "checkbox") input.checked = value !== false;
      else if (input.type === "range" && Number.isFinite(parseFloat(value))) input.value = value;
      else if (input.options && Array.from(input.options).some(function (o) { return o.value === value; })) {
        input.value = value;
      }
    });
  }

  /* ===== 8. 侧栏预览 ===== */

  function syncInfoPanel() {
    el.fields.hidden = !el.enabled.checked;
    var count = 0;
    el.columns.forEach(function (col) {
      var visible = col.visible.checked;
      if (visible) count++;
      col.input.disabled = !visible;
      col.labelSize.closest(".info-column-size").hidden = !visible;
      col.proportion.closest(".field").hidden = !visible;
    });
    el.proportionButton.hidden = count < 2;
    el.resetSizes.hidden = !count;
    var live = el.enabled.checked && Boolean(count || canisterImage);
    el.chip.textContent = !el.enabled.checked ? "已关闭" : !live ? "未选分栏" : el.template.selectedOptions[0]?.textContent;
    el.chip.classList.toggle("is-live", live);
    if (!live) {
      el.sampleRect = null;
      el.sample.hidden = true;
    }
    updateRangeOutputs();
  }

  function syncSample() {
    var rect = el.sampleRect;
    var canvas = previewCanvas();
    var sample = el.sample;
    sample.hidden = !rect || !rt().state.items.length || !el.enabled.checked;
    if (sample.hidden) return;
    var width = Math.min(960, rect.w);
    var height = Math.round(width * rect.h / rect.w);
    if (sample.width !== width) sample.width = width;
    if (sample.height !== height) sample.height = height;
    // Reserve the preview's aspect ratio before the panel measures its expanded height.
    if (!el.panel.open) return;
    var context = sample.getContext("2d");
    context.clearRect(0, 0, width, height);
    context.drawImage(canvas, rect.x, rect.y, rect.w, rect.h, 0, 0, width, height);
  }

  /* ===== 9. 字段占比弹窗 ===== */

  function syncProportionPreview() {
    if (!el.proportionPreview) return;
    var columns = visibleColumns();
    var total = columns.reduce(function (sum, col) { return sum + col.weight; }, 0);
    el.proportionPreview.innerHTML = "";
    columns.forEach(function (col) {
      var seg = document.createElement("div");
      seg.className = "proportion-seg";
      seg.style.width = ((col.weight / total) * 100).toFixed(2) + "%";
      var span = document.createElement("span");
      span.textContent = col.label;
      seg.appendChild(span);
      el.proportionPreview.appendChild(seg);
    });
  }

  function syncProportionControls() {
    el.columns.forEach(function (col) {
      col.proportion.value = String(weights[col.index]);
      col.proportionValue.textContent = weights[col.index].toFixed(2);
    });
    syncProportionPreview();
  }

  function bindProportion() {
    el.columns.forEach(function (col) {
      col.proportion.addEventListener("input", function () {
        weights[col.index] = clamp(col.proportion.value, 0.3, 2.5);
        col.proportionValue.textContent = weights[col.index].toFixed(2);
        saveWeights();
        syncProportionPreview();
        scheduleRender();
      });
    });
    if (el.proportionButton) {
      el.proportionButton.addEventListener("click", function () {
        syncProportionControls();
        if (el.proportionModal) {
          el.proportionModal.hidden = false;
          document.body.style.overflow = "hidden";
          document.getElementById("infoBlockProportionClose").focus();
        }
      });
    }
    var close = function () {
      if (el.proportionModal) el.proportionModal.hidden = true;
      document.body.style.overflow = "";
      el.proportionButton?.focus({ preventScroll: true });
    };
    ["infoBlockProportionClose", "infoBlockProportionDone"].forEach(function (id) {
      var btn = document.getElementById(id);
      if (btn) btn.addEventListener("click", close);
    });
    var reset = document.getElementById("infoBlockProportionReset");
    if (reset) {
      reset.addEventListener("click", function () {
        el.columns.forEach(function (col) {
          if (col.visible.checked) weights[col.index] = INFO_BLOCK_DEFAULT_WEIGHTS[col.index];
        });
        saveWeights();
        syncProportionControls();
        scheduleRender();
      });
    }
    var modal = el.proportionModal;
    if (modal) {
      var backdrop = modal.querySelector(".frame-export-backdrop");
      if (backdrop) backdrop.addEventListener("click", close);
    }
  }

  /* ===== 10. 暗盒尺寸（滑块 + 磁吸 + 菜单） ===== */

  var snapReminded = false;
  var rangeReminded = false;

  function formatPercent(scale) {
    return String(parseFloat((scale * 100).toFixed(2)));
  }

  function syncCanisterControls() {
    if (el.menuScale) el.menuScale.value = String(parseFloat((canisterScale * 100).toFixed(4)));
    if (el.menuValue) el.menuValue.textContent = formatPercent(canisterScale) + "%";
  }

  function isExactMatch(scale) {
    if (!geom || !geom.innerH || !geom.fitH) return false;
    return Math.abs(geom.fitH * scale - geom.innerH) <= Math.max(1e-6, geom.innerH * 1e-9);
  }

  function setCanisterScaleFromPercent(percent) {
    var next = clamp(Number(percent) || 100, CANISTER_SCALE_MIN * 100, CANISTER_SCALE_MAX * 100) / 100;
    var outOfRangeCrit = 0;
    if (geom && geom.fitH > 0 && geom.innerH > 0) {
      var critScale = geom.innerH / geom.fitH;
      if (Math.abs(geom.fitH * next - geom.innerH) <= geom.fitH * 0.005) {
        next = critScale;
      } else if (critScale > CANISTER_SCALE_MAX && next >= CANISTER_SCALE_MAX - 1e-9) {
        outOfRangeCrit = critScale;
      } else if (critScale < CANISTER_SCALE_MIN && next <= CANISTER_SCALE_MIN + 1e-9) {
        outOfRangeCrit = critScale;
      }
    }
    canisterScale = next;
    if (el.menuValue) el.menuValue.textContent = formatPercent(next) + "%";
    if (el.menuScale) el.menuScale.value = String(parseFloat((next * 100).toFixed(4)));
    scheduleRender();
    if (isExactMatch(next)) {
      if (!snapReminded) {
        showNotice("暗盒尺寸已与框线等宽，此时为百分之" + formatPercent(next), 3200);
        snapReminded = true;
      }
    } else {
      snapReminded = false;
    }
    if (outOfRangeCrit) {
      if (!rangeReminded) {
        var tooWide = outOfRangeCrit > CANISTER_SCALE_MAX;
        var limit = tooWide ? CANISTER_SCALE_MAX : CANISTER_SCALE_MIN;
        showNotice(
          "该暗盒图片" + (tooWide ? "过于扁宽" : "过于高瘦")
            + "，即使" + (tooWide ? "放大" : "缩小") + "到 " + formatPercent(limit)
            + "% 高度也无法与框线等宽（需约百分之" + formatPercent(outOfRangeCrit) + "）",
          4200
        );
        rangeReminded = true;
      }
    } else {
      rangeReminded = false;
    }
  }

  function resetCanisterScale() {
    canisterScale = 1;
    saveScale();
    syncCanisterControls();
    scheduleRender();
  }

  function openCanisterMenu(clientX, clientY) {
    if (!el.menu) return;
    syncCanisterControls();
    el.menu.hidden = false;
    var rect = el.menu.getBoundingClientRect();
    var left = Math.min(clientX, window.innerWidth - rect.width - 12);
    var top = Math.min(clientY, window.innerHeight - rect.height - 12);
    el.menu.style.left = Math.max(8, left) + "px";
    el.menu.style.top = Math.max(8, top) + "px";
    el.menuScale && el.menuScale.focus();
  }

  function hideCanisterMenu() {
    if (!el.menu || el.menu.hidden) return;
    el.menu.hidden = true;
  }

  function bindCanisterMenu() {
    if (!el.menu) return;
    if (el.menuScale) {
      el.menuScale.addEventListener("input", function () {
        setCanisterScaleFromPercent(el.menuScale.value);
      });
      el.menuScale.addEventListener("change", function () {
        saveScale();
        snapReminded = false;
        rangeReminded = false;
      });
    }
    el.menu.querySelectorAll("button").forEach(function (button) {
      button.addEventListener("click", function () {
        var action = button.dataset.action;
        if (action === "canister-replace") {
          hideCanisterMenu();
          if (el.imageInput) el.imageInput.click();
          return;
        }
        if (action === "canister-reset") {
          resetCanisterScale();
          hideCanisterMenu();
        }
      });
    });
    document.addEventListener("pointerdown", function (event) {
      if (!el.menu || el.menu.hidden) return;
      if (el.menu.contains(event.target)) return;
      hideCanisterMenu();
    });
    document.addEventListener("keydown", function (event) {
      if (event.key !== "Escape") return;
      if (el.menu && !el.menu.hidden) {
        event.stopPropagation();
        hideCanisterMenu();
        return;
      }
      if (el.proportionModal && !el.proportionModal.hidden) {
        event.stopPropagation();
        document.getElementById("infoBlockProportionClose").click();
        return;
      }
    }, true);
  }

  /* ===== 11. 预览画布命中（点击暗盒 → 弹尺寸菜单） ===== */

  var press = null;

  function canvasPointOf(event, canvas) {
    var rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return {
      x: (event.clientX - rect.left) * (canvas.width / rect.width),
      y: (event.clientY - rect.top) * (canvas.height / rect.height)
    };
  }

  function hitCanister(event) {
    var canvas = previewCanvas();
    if (!canvas || !hitRect) return false;
    if (lightTableActive()) return false;
    var point = canvasPointOf(event, canvas);
    if (!point) return false;
    return point.x >= hitRect.x && point.x <= hitRect.x + hitRect.w
      && point.y >= hitRect.y && point.y <= hitRect.y + hitRect.h;
  }

  function bindCanvasHit() {
    // 捕获阶段拦截：命中暗盒时不启动 1.3.0 的拖拽 / 平移状态机，松开未拖动才弹菜单
    document.addEventListener("pointerdown", function (event) {
      var canvas = previewCanvas();
      if (!canvas || event.target !== canvas || rt()?.state.isExporting) return;
      if (!hitCanister(event)) return;
      press = { x: event.clientX, y: event.clientY, moved: false };
      event.stopPropagation();
      event.preventDefault();
    }, true);

    document.addEventListener("pointermove", function (event) {
      if (!press) return;
      if (Math.abs(event.clientX - press.x) > 6 || Math.abs(event.clientY - press.y) > 6) press.moved = true;
    }, true);

    document.addEventListener("pointerup", function (event) {
      if (!press) return;
      var shouldOpen = !press.moved;
      press = null;
      event.stopPropagation();
      if (shouldOpen) openCanisterMenu(event.clientX, event.clientY);
    }, true);
  }

  /* ===== 12. 暗盒图片来源 ===== */

  function setCanisterImage(bitmap, label) {
    if (canisterImage && typeof canisterImage.close === "function") {
      try { canisterImage.close(); } catch (error) { /* 忽略 */ }
    }
    canisterImage = bitmap || null;
    syncInfoPanel();
    if (el.imageClear) el.imageClear.hidden = !canisterImage;
    snapReminded = false;
    rangeReminded = false;
    if (canisterImage && label) {
      showNotice("已从图片库应用「" + label + "」");
    } else if (canisterImage) {
      showNotice("暗盒图片已添加到信息区块" + (currentSide() === "left" ? "左" : "右") + "侧");
    }
    scheduleRender();
  }

  function bindImageSource() {
    if (el.imageInput) {
      document.getElementById("infoBlockUpload").addEventListener("click", function () {
        el.imageInput.click();
      });
      el.imageInput.addEventListener("change", function () {
        var file = el.imageInput.files && el.imageInput.files[0];
        if (!file) return;
        createImageBitmap(file).then(function (bitmap) {
          setCanisterImage(bitmap, null);
        }).catch(function (error) {
          console.error("暗盒图片读取失败", error);
          showNotice("暗盒图片读取失败，请更换图片后重试");
        });
        el.imageInput.value = "";
      });
    }
    if (el.imageClear) {
      el.imageClear.addEventListener("click", function () {
        setCanisterImage(null, null);
        if (el.imageClear) el.imageClear.hidden = true;
        scheduleRender();
      });
    }
  }

  /* ===== 13. 事件绑定 ===== */

  function bindControls() {
    if (!el.enabled) return;
    el.enabled.addEventListener("change", function () {
      syncInfoPanel();
      saveEnabled(el.enabled.checked);
      if (!el.enabled.checked) {
        hitRect = null;
        geom = null;
      }
      scheduleRender();
    });
    function update(event) {
      if (event.target.type === "checkbox" || event.target === el.template) syncInfoPanel();
      if (event.target.type === "range") updateRangeOutputs();
      if (event.type === "change" && el.columnSettings.includes(event.target)) saveColumnSettings();
      scheduleRender();
    }
    el.resetSizes.addEventListener("click", function () {
      el.columns.forEach(function (col) {
        if (!col.visible.checked) return;
        col.labelSize.value = col.valueSize.value = "100";
      });
      updateRangeOutputs();
      saveColumnSettings();
      scheduleRender();
    });
    el.fields.addEventListener("input", update);
    el.fields.addEventListener("change", update);
    el.panel.addEventListener("toggle", syncSample);
    syncInfoPanel();
  }

  /* ===== 14. 注册 ===== */

  window.FilmModules.register("infoblock", {
    name: "infoblock",
    /** H3：信息区块预留顶部高度（返回 undefined 时 1.3.0 原布局生效） */
    computeLayout: computeLayout,
    /** H4：照片行之前绘制信息区块 */
    paintOverlay: paintOverlay,
    beforeRender: function () {
      if (!rt().state.items.length) {
        el.sampleRect = null;
        el.sample.hidden = true;
      }
    },
    // —— 对外 API（canister 模块使用） ——
    setCanisterImage: setCanisterImage,
    hasCanister: function () { return Boolean(canisterImage); },
    openLibraryPicker: function () {
      var button = document.getElementById("canisterLibraryButton");
      if (button) button.click();
    },
    getOptions: readOptions,
    prepareExport: function (options) {
      if (!options.showInfoBlock) return;
      var kind = options.infoBlockBg;
      if (INFO_BLOCK_TEXTURE_FILES[kind]) ensureInfoBlockTexture(kind);
      return Promise.all(ensureInfoBlockFonts(options).concat(textureRequests[kind]));
    },
    /** 调试/自动化：读取预览画布上的暗盒几何（不影响渲染） */
    getDebug: function () {
      return { hitRect: hitRect, geom: geom, canisterScale: canisterScale, weights: weights.slice() };
    },
    init: function () {
      weights = readStoredWeights();
      canisterScale = readStoredScale();
      if (!injectUi()) {
        console.error("[infoblock] 侧栏缺失，模块未启用");
        return;
      }
      cacheEl();
      restoreColumnSettings();
      if (el.enabled) {
        el.enabled.checked = readStoredEnabled();
        if (el.fields) el.fields.hidden = !el.enabled.checked;
      }
      fillTickDatalist(document.getElementById("infoBlockOpacityTicks"), 10, 100, 1);
      fillTickDatalist(document.getElementById("infoBlockBlurTicks"), 0, 40, 1);
      fillTickDatalist(document.getElementById("infoBlockRadiusTicks"), 0, 100, 1);
      fillTickDatalist(document.getElementById("canisterMenuTicks"), 50, 300, 5);
      bindControls();
      bindProportion();
      bindCanisterMenu();
      bindCanvasHit();
      bindImageSource();
      syncCanisterControls();
      syncProportionControls();
    }
  });
})();
