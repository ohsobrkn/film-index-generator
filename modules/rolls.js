/**
 * modules/rolls.js — 胶卷会话（IndexedDB：照片原始文件 + 排版配置）
 *
 * 状态：骨架（接口契约就绪）
 * 依赖：FilmRuntime.loadFiles / presets.collect|apply
 * 迁移来源：saveRollTo / openRoll / rollAll|Get|Put|Delete / rollGetBlob|PutBlob /
 *          scheduleRollAutosave / restoreActiveRollHint / roll-modal UI
 *
 * 存储：IndexedDB "haidai-rolls"（rolls + blobs 两个 store，blob key = `${rollId}:${itemId}`）
 */
(function () {
  "use strict";
  window.FilmModules.register("rolls", {
    name: "rolls",
    init: function () { /* 骨架阶段：待 presets 与 loadFiles 桥接完成后启用 */ }
  });
})();
