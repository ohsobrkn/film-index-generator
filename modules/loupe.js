/**
 * modules/loupe.js — 观片台鼠标灵敏度策略
 *
 * 依赖：无（纯函数）
 * 衔接：app.js 的 H9 钩子（灵敏度计算处优先询问本模块）
 *
 * 规则：sensitivity = 1 / magnification（线性）
 *   - 1.0x → 1（保持 1.3.0 原始鼠标参数，零行为差异）
 *   - 60x  → 1/60（放大越高移动越慢，避免高倍率拖动过快）
 */
(function () {
  "use strict";
  var MIN = 1;
  var MAX = 60;

  window.FilmModules.register("loupe", {
    name: "loupe",
    sensitivity: function (magnification) {
      var mag = Number(magnification) || 1;
      return Math.min(1, Math.max(1 / MAX, 1 / mag));
    },
    init: function () { /* 无需初始化 */ }
  });
})();
