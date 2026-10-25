/**
 * modules/registry.js — 模块注册表（最先加载）
 *
 * 约束：
 *  - 只向 window.FilmModules 挂载命名空间，不读写 app.js 内部变量
 *  - 每个功能模块独立文件、独立命名空间、独立初始化，可单独注释掉 <script> 禁用
 *  - app.js 通过 MERGE HOOK 调用：init / beforeRender / onExportModalOpen / layout.* / history.* / loupe.* / theme.*
 */
(function () {
  "use strict";
  window.FilmModules = window.FilmModules || {};

  /** 轻量工具：仅注册，不执行任何 DOM/业务逻辑 */
  window.FilmModules.register = function register(name, mod) {
    window.FilmModules[name] = mod;
    return mod;
  };

  /** 聚合初始化：app.js 的 H1 钩子在 IIFE 末尾调用 */
  window.FilmModules.init = function init() {
    Object.keys(window.FilmModules).forEach(function (key) {
      if (key === "register" || key === "init" || key === "beforeRender") return;
      var mod = window.FilmModules[key];
      if (mod && typeof mod.init === "function") {
        try {
          mod.init();
        } catch (error) {
          console.error("[FilmModules] init failed:", key, error);
        }
      }
    });
  };

  /** 渲染前置广播：app.js 的 H5 钩子调用，依次转交各模块的 beforeRender */
  window.FilmModules.beforeRender = function beforeRender() {
    Object.keys(window.FilmModules).forEach(function (key) {
      if (key === "register" || key === "init" || key === "beforeRender") return;
      var mod = window.FilmModules[key];
      if (mod && typeof mod.beforeRender === "function") {
        try {
          mod.beforeRender();
        } catch (error) {
          console.error("[FilmModules] beforeRender failed:", key, error);
        }
      }
    });
  };

  function eachModule(method, handler) {
    Object.keys(window.FilmModules).forEach(function (key) {
      if (key === "register" || key === "init" || key === "beforeRender") return;
      var mod = window.FilmModules[key];
      if (mod && typeof mod[method] === "function") handler(mod, key);
    });
  }

  /** 布局接管：返回首个非空的模块布局，全部返回 undefined 时由 1.3.0 原布局兜底 */
  window.FilmModules.computeLayout = function computeLayout(itemCount, options, baseFn) {
    var result;
    eachModule("computeLayout", function (mod, key) {
      if (result) return;
      try {
        var out = mod.computeLayout(itemCount, options, baseFn);
        if (out) result = out;
      } catch (error) {
        console.error("[FilmModules] computeLayout failed:", key, error);
      }
    });
    return result;
  };

  /** 叠加绘制：按注册顺序依次调用（信息区块 / 纸面等互不覆盖的图层） */
  window.FilmModules.paintOverlay = function paintOverlay(ctx, payload) {
    eachModule("paintOverlay", function (mod, key) {
      try {
        mod.paintOverlay(ctx, payload);
      } catch (error) {
        console.error("[FilmModules] paintOverlay failed:", key, error);
      }
    });
  };

  /** 导出布局接管：返回首个非空的模块布局，其余情况由 1.3.0 自适应布局兜底 */
  window.FilmModules.getExportRenderLayout = function getExportRenderLayout(itemCount, scale, preset, helpers) {
    var result;
    eachModule("getExportRenderLayout", function (mod, key) {
      if (result) return;
      try {
        var out = mod.getExportRenderLayout(itemCount, scale, preset, helpers);
        if (out) result = out;
      } catch (error) {
        console.error("[FilmModules] getExportRenderLayout failed:", key, error);
      }
    });
    return result;
  };
})();
