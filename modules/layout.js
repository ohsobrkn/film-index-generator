/**
 * modules/layout.js — A4 页面比例的间距自适应（导出布局接管）
 *
 * 规则（以 1.2.0 导出观感为基准）：
 *   1. 保留「当前比例」的横向页边距比例；
 *   2. A4 页面多出来的纵向高度只由**元素间距**吸收：平摊到行与行之间、
 *      信息区块与首行之间（信息区块间距就是 rowGap，天然同步）；
 *      每处增量上限 0.5 × 帧宽（1.2.0 同款），单轮分配、不迭代累加；
 *   3. 120 内容过高时先收紧行距，6×6 保留四边留白，信息栏保持六列 135 的宽高比例。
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

  function fitMediumHeader(content, options, ratio) {
    var block = content.infoBlockRect;
    var overflow = content.canvasH - Math.floor(content.canvasW / ratio);
    if (!block || overflow <= 0) return content;

    // 6×6 的上下页边距和信息栏一起随页宽缩放，胶片和行距保持原高。
    // 其他画幅沿用紧凑排版，每端至少留一个行距。
    var square = options.ratio === 1;
    var trim = square ? 0 : Math.min(options.sheetPad - options.rowGap, Math.ceil(overflow / 2));
    var scalableH = block.h + (square ? 2 * options.sheetPad : 0);
    var fixedH = content.canvasH - 2 * trim - scalableH;
    var scale = Math.max(1, fixedH / (content.canvasW / ratio - scalableH));
    var padDelta = square ? Math.round(options.sheetPad * (scale - 1)) : -trim;
    var height = Math.round(block.h * scale);
    var growth = height - block.h;
    var canvasH = content.canvasH + growth + 2 * padDelta;
    var pageW = pageSize(content.canvasW, canvasH, ratio).canvasW;
    var width = Math.round(block.w * pageW / content.canvasW);
    // 仅向两端延伸片基，保留照片和边字的间距。每端超过页宽的 3% 时交给选列逻辑。
    var extra = (width - block.w) / 2;
    var extension = extra <= content.canvasW * 0.03 + 1 ? extra : 0;
    return Object.assign({}, content, {
      canvasW: content.canvasW + 2 * extension,
      canvasH: canvasH,
      stripW: content.stripW + 2 * extension,
      outerMargin: content.outerMargin + extension,
      contentY: content.contentY + growth + padDelta,
      infoBlockRect: {
        x: block.x + extension - extra,
        y: block.y - growth,
        w: width,
        h: height
      }
    });
  }

  function adaptSpacing(itemCount, scale, preset, columnsOverride, helpers) {
    var ratio = A4_RATIO[preset];
    var options = helpers.getRenderOptions(scale, columnsOverride);
    var content = helpers.computeLayout(itemCount, options);
    var gapSlots = content.rows.length - 1 + (options.showInfoBlock ? 1 : 0);
    var overflow = content.canvasH - Math.floor(content.canvasW / ratio);
    if (options.is120 && overflow > 0 && gapSlots > 0) {
      var minGap = Math.round(options.sheetPad * 0.4);
      var reduction = Math.min(options.rowGap - minGap, Math.ceil(overflow / gapSlots));
      options = Object.assign({}, options, { rowGap: options.rowGap - reduction });
      content = helpers.computeLayout(itemCount, options);
      content = fitMediumHeader(content, options, ratio);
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
    if (extraH > 1 && gapSlots > 0 && !(options.is120 && overflow > 0)) {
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
