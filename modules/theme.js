/**
 * modules/theme.js — 主题三态（跟随系统 / 浅色 / 暗色）
 *
 * 依赖：无（只操作 document.documentElement 与 localStorage）
 * 衔接：app.js 的 H10 钩子（主题按钮点击时先询问本模块，返回 true 表示已接管）
 *
 * 设计：1.3.0 原本是两态 toggle；本模块以「附加层」方式接管点击循环，不改写其主题应用逻辑。
 */
(function () {
  "use strict";
  var KEY = "haidai-theme";
  var MODES = ["auto", "light", "dark"];
  var ICON_OF_MODE = { auto: ".icon-auto", light: ".icon-sun", dark: ".icon-moon" };
  var mode = "auto";

  function readMode() {
    try {
      var v = localStorage.getItem(KEY);
      return MODES.indexOf(v) >= 0 ? v : "auto";
    } catch (e) {
      return "auto";
    }
  }

  function systemDark() {
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  }

  function resolved() {
    return mode === "auto" ? (systemDark() ? "dark" : "light") : mode;
  }

  function apply() {
    document.documentElement.dataset.theme = resolved();
    var btn = document.getElementById("themeToggle");
    if (!btn) return;
    var label = mode === "auto" ? "主题：跟随系统" : (mode === "light" ? "主题：浅色" : "主题：暗色");
    btn.removeAttribute("aria-pressed");
    btn.setAttribute("aria-label", label);
    btn.title = label + " · 切换到" + ({ auto: "浅色", light: "暗色", dark: "跟随系统" })[mode];
    // 1.3.0 的按钮只含 sun / moon 两枚图标，本模块补 icon-auto（跟随系统）；
    // 显示规则由 modules.css 的 `.is-current` 唯一决定
    ["auto", "light", "dark"].forEach(function (m) {
      var svg = btn.querySelector(ICON_OF_MODE[m]);
      if (svg) svg.classList.toggle("is-current", m === mode);
    });
  }

  function setMode(next) {
    mode = MODES.indexOf(next) >= 0 ? next : "auto";
    try {
      localStorage.setItem(KEY, mode);
    } catch (e) { /* 隐私模式下降级 */ }
    apply();
  }

  var module = {
    name: "theme",
    /** 三态循环：auto → light → dark → auto（切换时保留 1.3.0 的幕布轻闪） */
    cycle: function () {
      var idx = MODES.indexOf(mode);
      setMode(MODES[(idx + 1) % MODES.length]);
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        var veil = document.getElementById("sceneVeil");
        if (veil) {
          veil.classList.add("is-flash");
          window.setTimeout(function () { veil.classList.remove("is-flash"); }, 170);
        }
      }
      return true;
    },
    getMode: function () {
      return mode;
    },
    init: function () {
      mode = readMode();
      apply();
      // 跟随系统模式下，系统主题变化实时生效
      window.matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", function () {
        if (mode === "auto") apply();
      });
    }
  };

  window.FilmModules.register("theme", module);
})();
