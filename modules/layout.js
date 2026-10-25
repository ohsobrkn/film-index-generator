/**
 * modules/layout.js — A4 页面比例的间距自适应（导出布局接管）
 *
 * 规则（以 1.2.0 导出观感为基准）：
 *   1. 页边距（sheetPad）与「当前比例」完全一致——不随 A4 竖向 / 横向放大，
 *      数值与视觉比例都保持当前比例的样子；
 *   2. A4 页面多出来的纵向高度只由**元素间距**吸收：平摊到行与行之间、
 *      信息区块与首行之间（信息区块间距就是 rowGap，天然同步）；
 *      每处增量上限 0.5 × 帧宽（1.2.0 同款），单轮分配、不迭代累加；
 *   3. 内容极少、上限用尽时剩余空间交由页面居中。
 *
 * 衔接钩子：H6 getExportRenderLayout → 返回 { columnsOverride, options, contentLayout, pageLayout, score }
 *           preset 为 "free" 时返回 undefined，交回 1.3.0 原实现（预览仍走 free 布局，不受影响）。
 *
 * 依赖：helpers（getRenderOptions / computeLayout / getAdaptiveExportColumns / scoreExportLayout /
 *       isBetterExportLayout）由 app.js 的 H6 钩子注入，本模块不直接引用 app.js 内部变量。
 */
(function () {
  "use strict";

  var A4_RATIO = {
    "a4-portrait": 1 / Math.SQRT2,
    "a4-landscape": Math.SQRT2
  };

  // 元素间距的单项增量上限（1.2.0 同款：半个帧宽）；页边距不参与分配
  var MAX_GAP_FRAME_RATIO = 0.5;

  /** 按页面比例扩展画布（与 1.3.0 createExportPageLayout 的扩张规则一致） */
  function pageSize(contentW, contentH, ratio) {
    var canvasW = contentW;
    var canvasH = contentH;
    if (contentW / contentH > ratio) canvasH = Math.ceil(canvasW / ratio);
    else canvasW = Math.ceil(contentH * ratio);
    return { canvasW: canvasW, canvasH: canvasH };
  }

  /** 页面布局：居中偏移 + 内容自身的内部预留（信息区块），与 H6b 语义一致 */
  function toPageLayout(content, preset, ratio) {
    var page = pageSize(content.canvasW, content.canvasH, ratio);
    // 保留内容布局的全部字段（尤其 infoBlockRect：信息区块模块依赖它定位绘制区域）
    return Object.assign({}, content, {
      canvasW: page.canvasW,
      canvasH: page.canvasH,
      contentX: Math.round((page.canvasW - content.canvasW) / 2) + (content.contentX || 0),
      contentY: Math.round((page.canvasH - content.canvasH) / 2) + (content.contentY || 0),
      contentW: content.canvasW,
      contentH: content.canvasH,
      pagePreset: preset
    });
  }

  /**
   * 纵向余量分配原则（以 1.2.0 导出的观感为基准）：
   *   1. **页边距固定**：sheetPad 一律保持「当前比例」下的值，不随页面比例放大，
   *      因此任何画幅下页边距的数值与视觉比例都与当前比例完全一致；
   *   2. **只让元素间距吸收余量**：A4 页面比内容高出来的部分，平摊到
   *      「行与行之间」以及「信息区块与首行之间」（信息区块间距 = rowGap，天然同步），
   *      每处增量上限 0.5 × 帧宽（沿用 1.2.0 的上限，稀疏内容不会被撑成孤岛）；
   *   3. 单轮分配、不迭代累加；万一还有剩余（内容极少时）交由页面居中。
   */
  function adaptSpacing(itemCount, scale, preset, columnsOverride, helpers) {
    var ratio = A4_RATIO[preset];
    var options = helpers.getRenderOptions(scale, columnsOverride);
    var content = helpers.computeLayout(itemCount, options);
    // 先按「扩展成 A4 比例后仍未被填充的面积」评分：
    // 这一步决定选几列（列数越多行越少、留白越多），
    // 让内容本身就贴近 A4 纵横比的方案胜出 → 拉伸量最小，页边距与行距都保持原值
    var rawPage = pageSize(content.canvasW, content.canvasH, ratio);
    var rawLayout = Object.assign({}, content, {
      canvasW: rawPage.canvasW,
      canvasH: rawPage.canvasH,
      contentW: content.canvasW,
      contentH: content.canvasH,
      pagePreset: preset
    });
    var score = helpers.scoreExportLayout(options, content, rawLayout);

    var extraH = rawPage.canvasH - content.canvasH;
    if (extraH > 1) {
      // 可拉伸的间隙档位：行间空隙 + 信息区块与首行之间（页边距不参与）
      var gapSlots = (content.rows.length - 1) + (options.showInfoBlock ? 1 : 0);
      if (gapSlots > 0) {
        var perGap = Math.min(extraH / gapSlots, options.frameW * MAX_GAP_FRAME_RATIO);
        options = Object.assign({}, options, { rowGap: options.rowGap + perGap });
        content = helpers.computeLayout(itemCount, options);
      }
    }

    return {
      options: options,
      contentLayout: content,
      pageLayout: toPageLayout(content, preset, ratio),
      score: score
    };
  }

  window.FilmModules.register("layout", {
    name: "layout",

    /** H3：本模块不接管内容布局（信息区块由 infoblock 负责），返回 undefined 交回基线 */
    computeLayout: function () {
      return undefined;
    },

    /** H4：本模块无叠加绘制 */
    paintOverlay: function () {
      /* no-op */
    },

    /** H6：A4 竖向 / 横向的行距与页边距自适应 */
    getExportRenderLayout: function (itemCount, scale, preset, helpers) {
      if (!A4_RATIO[preset] || !helpers) return undefined;
      var candidates = typeof helpers.getAdaptiveExportColumns === "function"
        ? helpers.getAdaptiveExportColumns()
        : null;
      var columnChoices = candidates || [null];
      var best = null;
      columnChoices.forEach(function (columnsOverride) {
        var built = adaptSpacing(itemCount, scale, preset, columnsOverride, helpers);
        if (!best || helpers.isBetterExportLayout(built.score, best.score)) {
          best = {
            columnsOverride: columnsOverride,
            options: built.options,
            contentLayout: built.contentLayout,
            pageLayout: built.pageLayout,
            score: built.score
          };
        }
      });
      return best || undefined;
    },

    init: function () {
      /* 无 UI、无状态，钩子即用 */
    }
  });
})();
