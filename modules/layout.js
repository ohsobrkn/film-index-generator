/**
 * modules/layout.js — A4 页面比例的间距自适应（导出布局接管）
 *
 * 规则（以 1.2.0 导出观感为基准）：
 *   1. 同列数下保留「当前比例」的页边距（sheetPad），不参与 A4 余量分配；
 *   2. A4 页面多出来的纵向高度只由**元素间距**吸收：平摊到行与行之间、
 *      信息区块与首行之间（信息区块间距就是 rowGap，天然同步）；
 *      每处增量上限 0.5 × 帧宽（1.2.0 同款），单轮分配、不迭代累加；
 *   3. 120 内容过高时先收紧行距、信息栏，仍有大幅侧边留白才尝试增加列数。
 *   4. 内容极少、上限用尽时剩余空间交由页面居中。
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
    // 信息栏会继承均分后的小数行距。保留排版精度，只将最终画布两边向外取整。
    return {
      canvasW: Math.ceil(Math.max(contentW, contentH * ratio)),
      canvasH: Math.ceil(Math.max(contentH, contentW / ratio))
    };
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

  function adaptSpacing(itemCount, scale, preset, columnsOverride, helpers) {
    var ratio = A4_RATIO[preset];
    var options = helpers.getRenderOptions(scale, columnsOverride);
    var content = helpers.computeLayout(itemCount, options);
    var gapSlots = content.rows.length - 1 + (options.showInfoBlock ? 1 : 0);
    var overflow = content.canvasH - Math.floor(content.canvasW / ratio);
    if (options.is120 && overflow > 0 && gapSlots > 0) {
      // 整卷 120 常比 A4 更高。留出片条之间的间隔，信息栏最多缩小 20%。
      var minGap = Math.round(options.sheetPad * 0.4);
      var reduction = Math.min(options.rowGap - minGap, Math.ceil(overflow / gapSlots));
      options = Object.assign({}, options, { rowGap: options.rowGap - reduction });
      var remaining = overflow - reduction * gapSlots;
      if (remaining > 0 && content.infoBlockRect) {
        var height = content.infoBlockRect.h;
        options.infoBlockMaxHeight = Math.max(Math.round(height * 0.8), height - remaining);
      }
      content = helpers.computeLayout(itemCount, options);
    }
    // 拉伸行距前按 A4 未填充面积评分，避免稀疏排版被视为铺满。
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
    if (extraH > 1 && gapSlots > 0) {
      var perGap = Math.min(extraH / gapSlots, options.frameW * MAX_GAP_FRAME_RATIO);
      options = Object.assign({}, options, { rowGap: options.rowGap + perGap });
      content = helpers.computeLayout(itemCount, options);
    }

    return {
      columnsOverride: columnsOverride,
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
      for (var columnsOverride of columnChoices) {
        var built = adaptSpacing(itemCount, scale, preset, columnsOverride, helpers);
        // 120 从默认列数起选第一个合适的分组。每侧额外留白限一个页边距，允许 1px 取整误差。
        if (built.options.is120 && built.pageLayout.contentX <= built.options.sheetPad + 1) return built;
        if (!best || helpers.isBetterExportLayout(built.score, best.score)) best = built;
      }
      return best || undefined;
    },

    init: function () {
      /* 无 UI、无状态，钩子即用 */
    }
  });
})();
