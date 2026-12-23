/**
 * modules/presets.js — 排版预设（保存 / 应用 / 删除 / 导入导出）
 *
 * 依赖：无（只读写侧栏控件与 localStorage）
 * 衔接：侧栏独立折叠区，collect() 排除搜索、照片与每卷填写的文字。
 *
 * 数据：localStorage["haidai-presets"] = [{ name, data, createdAt?, updatedAt? }]
 * 约束：不触碰照片与渲染状态——应用后由各控件自身的 change 监听驱动重绘（与手动操作等价）
 */
(function () {
  "use strict";

  var KEY = "haidai-presets";
  var ui = null;

  function load() {
    try {
      var list = JSON.parse(localStorage.getItem(KEY) || "[]");
      return Array.isArray(list) ? list.filter(function (p) { return p && p.name && p.data; }) : [];
    } catch (e) {
      return [];
    }
  }

  function save(list) {
    try {
      localStorage.setItem(KEY, JSON.stringify(list));
    } catch (e) {
      window.FilmRuntime?.showNotice?.("预设保存失败（浏览器存储不可用）");
    }
  }

  function collect() {
    var data = {};
    document.querySelectorAll(".step-body select, .step-body input, #infoBlockProportionModal input").forEach(function (el) {
      if (el.closest(".ext-module") || el.matches(".info-block-values input[type=text]")) return;
      if (el.type === "search" || el.type === "file" || el.type === "password") return;
      if (el.type === "radio") {
        if (el.checked) data["radio:" + el.name] = el.value;
        return;
      }
      if (!el.id) return;
      data[el.id] = el.type === "checkbox" ? el.checked : el.value;
    });
    return data;
  }

  function apply(data) {
    if (!data || typeof data !== "object") return 0;
    // 旧版方向是下拉框；没有方向的预设沿用原来的左片头。
    if ("showLeader" in data || "leaderDirection" in data) {
      data = Object.assign({ leaderOnly: false }, data);
      if (!("radio:leaderDirection" in data)) {
        data["radio:leaderDirection"] = data.leaderDirection === "right" ? "right" : "left";
      }
      delete data.leaderDirection;
    }
    if ("infoBlockTemplate" in data && !("infoBlockLabelFont" in data)) {
      data = Object.assign({ infoBlockLabelFont: "auto", infoBlockValueFont: "matisse" }, data);
      document.querySelectorAll(".info-column input[type=checkbox], .info-column-size input").forEach(function (input) {
        data[input.id] = input.type === "checkbox" ? input.defaultChecked : input.defaultValue;
      });
    }
    var count = 0;
    Object.keys(data).forEach(function (key) {
      if (key.indexOf("radio:") === 0) {
        var name = key.slice(6);
        var radio = document.querySelector('input[name="' + name + '"][value="' + data[key] + '"]');
        if (radio && !radio.disabled) {
          radio.checked = true;
          radio.dispatchEvent(new Event("change", { bubbles: true }));
          count += 1;
        }
        return;
      }
      var el = document.getElementById(key);
      if (!el || el.type === "file" || el.matches(".info-block-values input[type=text]")) return;
      if (el.type === "checkbox") {
        if (el.checked !== Boolean(data[key])) {
          el.checked = Boolean(data[key]);
          el.dispatchEvent(new Event("change", { bubbles: true }));
          count += 1;
        }
      } else if (String(el.value) !== String(data[key])) {
        el.value = data[key];
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
        count += 1;
      }
    });
    return count;
  }

  function refreshSelect() {
    if (!ui) return;
    var list = load();
    ui.count.textContent = list.length + " 个预设";
    var current = ui.select.value;
    ui.select.innerHTML = "";
    var empty = document.createElement("option");
    empty.value = "";
    empty.textContent = list.length ? "— 选择预设 —" : "— 暂无预设 —";
    ui.select.appendChild(empty);
    list.forEach(function (p) {
      var opt = document.createElement("option");
      opt.value = p.name;
      opt.textContent = p.name;
      ui.select.appendChild(opt);
    });
    if (list.some(function (p) { return p.name === current; })) ui.select.value = current;
  }

  window.FilmModules.register("presets", {
    name: "presets",
    collect: collect,
    apply: apply,
    list: load,

    init: function () {
      var host = document.querySelector(".controls .steps");
      if (!host || document.getElementById("ext-preset-row")) return;
      var wrap = document.createElement("details");
      wrap.className = "step is-sub workflow-panel";
      wrap.id = "ext-preset-row";
      wrap.innerHTML = ''
        + '<summary><span class="step-title">排版预设</span><span class="chip"></span></summary>'
        + '<div class="step-body ext-module">'
        + '<div class="field">'
        + '<div class="ext-row">'
        + '  <select id="ext-preset-select" aria-label="选择预设"><option value="">— 暂无预设 —</option></select>'
        + '  <button type="button" class="text-button" id="ext-preset-apply">应用</button>'
        + '  <button type="button" class="text-button" id="ext-preset-delete">删除</button>'
        + '</div>'
        + '<div class="ext-row">'
        + '  <input id="ext-preset-name" type="text" aria-label="预设名称" placeholder="预设名称" />'
        + '  <button type="button" class="text-button" id="ext-preset-save">保存当前</button>'
        + '</div>'
        + '</div>'
        + '<div class="ext-row">'
        + '  <button type="button" class="text-button" id="ext-preset-export">导出 JSON</button>'
        + '  <button type="button" class="text-button" id="ext-preset-import">导入 JSON</button>'
        + '  <input id="ext-preset-file" type="file" accept="application/json,.json" hidden />'
        + '</div>'
        + '</div>';
      host.after(wrap);

      ui = {
        count: wrap.querySelector(".chip"),
        select: wrap.querySelector("#ext-preset-select"),
        name: wrap.querySelector("#ext-preset-name"),
        file: wrap.querySelector("#ext-preset-file")
      };
      refreshSelect();

      wrap.querySelector("#ext-preset-save").addEventListener("click", function () {
        var name = (ui.name.value || "").trim();
        if (!name) {
          window.FilmRuntime?.showNotice?.("请先填写预设名称");
          ui.name.focus();
          return;
        }
        var list = load();
        var data = collect();
        var idx = list.findIndex(function (p) { return p.name === name; });
        if (idx >= 0) list[idx] = { name: name, data: data, updatedAt: new Date().toISOString() };
        else list.push({ name: name, data: data, createdAt: new Date().toISOString() });
        save(list);
        refreshSelect();
        ui.select.value = name;
        ui.name.value = "";
        window.FilmRuntime?.showNotice?.("排版预设「" + name + "」已保存");
      });

      wrap.querySelector("#ext-preset-apply").addEventListener("click", function () {
        var name = ui.select.value;
        if (!name) {
          window.FilmRuntime?.showNotice?.("请先选择一个预设");
          return;
        }
        var preset = load().find(function (p) { return p.name === name; });
        if (!preset) return;
        var count = apply(preset.data);
        window.FilmRuntime?.showNotice?.("已应用「" + name + "」（更新 " + count + " 项设置）");
      });

      wrap.querySelector("#ext-preset-delete").addEventListener("click", function () {
        var name = ui.select.value;
        if (!name || !window.confirm("删除预设「" + name + "」？")) return;
        save(load().filter(function (p) { return p.name !== name; }));
        refreshSelect();
      });

      wrap.querySelector("#ext-preset-export").addEventListener("click", function () {
        var name = ui.select.value;
        var list = load();
        var payload = name ? list.filter(function (p) { return p.name === name; }) : list;
        if (!payload.length) {
          window.FilmRuntime?.showNotice?.("暂无预设可导出");
          return;
        }
        var blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
        var url = URL.createObjectURL(blob);
        var link = document.createElement("a");
        link.href = url;
        link.download = name ? "film-preset-" + name + ".json" : "film-presets.json";
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
      });

      wrap.querySelector("#ext-preset-import").addEventListener("click", function () { ui.file.click(); });
      ui.file.addEventListener("change", function () {
        var file = ui.file.files && ui.file.files[0];
        ui.file.value = "";
        if (!file) return;
        file.text().then(function (text) {
          var incoming = (JSON.parse(text) || []);
          incoming = (Array.isArray(incoming) ? incoming : [incoming]).filter(function (p) { return p && p.name && p.data; });
          if (!incoming.length) throw new Error("格式不正确");
          var list = load();
          incoming.forEach(function (p) {
            var idx = list.findIndex(function (x) { return x.name === p.name; });
            if (idx >= 0) list[idx] = p;
            else list.push(p);
          });
          save(list);
          refreshSelect();
          window.FilmRuntime?.showNotice?.("已导入 " + incoming.length + " 个排版预设");
        }).catch(function (error) {
          window.FilmRuntime?.showNotice?.("导入失败：" + error.message);
        });
      });
    }
  });
})();
