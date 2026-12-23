# 模块化扩展架构（以原作者 1.3.0 为底座）

> 目标：在**不改写 1.3.0 功能语义**的前提下，把我方新功能以独立模块挂载；
> 上游升级时先搜索 `MERGE HOOK` 定位模块衔接点，再核对主程序与样式的改动。当前性能、界面及验证记录见[双站优化说明](docs/optimization-2026-12-15.md)。
>
> 首次模块化合并时的历史记录。`app.js` 6627 → 6698 行，**删除/替换行仅 4 处**（computeLayout 签名包一层、
> removeItem/clearAll 的释放改为"可延迟释放"、createExportPageLayout 叠加内部预留），
> 其余均为新增的 `MERGE HOOK` 区块；`styles.css` 与上游逐字节一致；
> `index.html` 仅 +1 `<link>`、+9 `<script>`、+1 枚主题图标（跟随系统）。

## 一、目录结构

```
film-index-generator-1.3.0-modular/
├── app.js                     # 导入、照片编辑、预览与导出
├── index.html                 # 主界面、导出弹窗与脚本入口
├── styles.css                 # 主题、控件及响应式排版
├── film-frame*.js             # 胶片绘制与共享画布工具
├── gsap-ui.js / optical-loupe.js / print-physical.js / baidu-pan-config.js
├── fonts/                     # Matisse Pro 6 字重、HarmonyOS Sans / SC 和 OPPO Sans 4.0（按需加载）
├── textures/                  # kraft / parchment 做旧纸张贴图
├── modules/
│   ├── registry.js            # 注册表 + 聚合 init + 布局/绘制分发器
│   ├── theme.js               # ① 主题三态（跟随系统 / 浅色 / 暗色）✅
│   ├── loupe.js               # ② 观片台鼠标灵敏度 1/mag ✅
│   ├── history.js             # ③ 撤销 / 重做（延迟释放）✅
│   ├── presets.js             # ④ 排版预设 ✅
│   ├── infoblock.js           # ⑤ 信息栏设置、缩略预览与绘制 ✅
│   ├── canister.js            # ⑥ 胶卷暗盒图片库选择器 ✅
│   ├── canister-search.js     # 选择器与独立图库共用的检索规则
│   ├── film-edge-art.js       # 仿真边字与实扫轮廓
│   ├── film-edges.js          # 仿真型号、画幅参数、按型号保存与边字绘制
│   ├── png-scanlines.js       # 原图级分块 PNG 的 RGB / RGBA 扫描行
│   ├── png-stream.js          # PNG 流式压缩、分块写盘、下载回退与取消
│   ├── layout.js              # ⑦ A4 真实尺寸 / 单张A4 / PDF（契约就绪，待填充）
│   ├── rolls.js               # ⑧ 胶卷会话（契约就绪，待填充）
│   └── modules.css            # 模块自注入 UI 的样式（仅 .ext-*/信息区块/暗盒库/图标）
├── workers/  test/  docs/      # 我方工程化资源（1.3.0 Release 包不含）
```

**模块依赖**  `film-edge-art.js` 和 `film-edges.js` 按此顺序在 `app.js` 之前加载。`resolveStock()` 合并当前型号参数，预览与导出共享解析后的配置。大图流式导出依赖 `png-scanlines.js` 和 `png-stream.js`。暗盒选择器需要 `canister-search.js` 和 `infoblock.js`。停用扩展时请同时检查调用方。

## 二、模块划分与耦合边界

| 模块 | 职责 | 依赖 | 是否改动 1.3.0 内部 |
|---|---|---|---|
| `theme` | 三态循环、跟随系统实时生效、持久化 | 无 | 否（接管 H10 按钮点击） |
| `loupe` | 灵敏度纯函数 `1/mag`（1x 保持原参） | 无 | 否（覆盖 H9 变量） |
| `history` | 快照 / 延迟释放 / 快捷键 / UI 自注入 | `FilmRuntime` | 否（H8 系列） |
| `presets` | 侧栏值收集 / 应用 / JSON 导入导出 | 无（`.step-body` + localStorage） | 否 |
| `infoblock` | 左栏信息栏设置、字段、暗盒、模板与材质、布局预留、缩略预览和导出资源准备 | `FilmRuntime`、`FilmFrameShared` | H3/H4/H5 和 `prepareExport` |
| `canister` | 暗盒库数据源（Pages→raw→jsDelivr）、分词 AND 搜索、应用原图 | `infoblock.setCanisterImage` | 否（无钩子） |
| `layout` | A4 竖向/横向 行距与页边自适应（已实现）、A4 真实尺寸分页 / 单张A4 / PDF（待填充） | helpers（H6 注入） | 否（H6） |
| `rolls` | IndexedDB 照片 + 配置、自动保存 | `FilmRuntime.loadFiles` + `presets` | 否 |

**统一约定**
- 模块只挂 `window.FilmModules.<name>`；跨模块调用走 `FilmModules.<mod>.<method>`（如 `canister → infoblock`）。
- 需要 1.3.0 能力时经 `window.FilmRuntime`（只读引用 + 受控函数），不直接改 app.js 私有变量。
- UI 全部**自注入**：信息区块/占比/暗盒库/暗盒菜单的 DOM 在 `init()` 内创建，HTML 里没有一行。
- 钩子调用一律可选链 + 分发器 try/catch，模块缺失或抛错时 1.3.0 行为不变。

## 三、与 1.3.0 的衔接点（15 处 MERGE HOOK）

| 编号 | 位置 | 作用 | 侵入量 |
|---|---|---|---|
| H1 | IIFE 末尾 | 暴露 `FilmRuntime` + 触发 `FilmModules.init()` | ~22 行 |
| H3 | `computeLayout` | 分发器 → 模块可接管布局（区块预留 / A4 分页） | 4 行 |
| H4 | `paintIndex` 行循环前 | 分发器 → 叠加绘制（信息区块 / 纸面） | 2 行 |
| H5 | `render()` 开头 | 广播 `beforeRender`，清空照片时同步收起信息栏缩略图 | 2 行 |
| H6 | `getExportRenderLayout` | 分发器允许模块提供 A4 布局，信息栏使用 `options.renderScale` | 10 行 |
| H6b | `createExportPageLayout` | 页面居中偏移叠加内容内部预留（`contentX/contentY`） | 2 行（等价替换） |
| H7 | `openExportModal` | 导出增强 UI 状态同步 | 2 行 |
| H8a–c | `reorderItems` / `removeItem` / `loadFiles` | 变更前记录历史 | 各 2 行 |
| H8d–e | 删除 / 清空释放处 | 可延迟释放（撤销支持） | 2 + 5 行 |
| H9 | 观片台灵敏度 | 模块覆盖 `sensitivity` | 3 行 |
| H10 | 主题按钮点击 | 模块接管三态循环 | 2 行 |

**分发机制**：`registry.js` 提供 `FilmModules.computeLayout / paintOverlay / getExportRenderLayout / beforeRender`
四个聚合器（按注册顺序遍历模块，布局类取首个非空，绘制类全部执行），因此
`infoblock` 与 `layout` 可以各自实现同名钩子而互不覆盖。

## 四、功能对照：本工程 vs 我方 1.2.0

| 功能 | 1.2.0 | 本工程 | 位置 |
|---|---|---|---|
| 顶部信息区块（5 模板 × 8 材质 / 羽化 / 圆角 / 字重 / 占比） | 4 模板 | ✅ | `modules/infoblock.js` |
| 暗盒图（左右位置、50%–300% 缩放、等宽磁吸、点图弹菜单） | ✅ | ✅ | `modules/infoblock.js` |
| 暗盒图片库选择器（Pages 实时源 + 分词 AND 搜索） | ✅ | ✅ | `modules/canister.js` |
| 信息栏实时预览 | 滑块悬浮预览 | 侧栏缩略预览 | `modules/infoblock.js` + `modules.css` |
| 120 画幅区块等比自适应 | ✅ | ✅ | `infoblock.computeLayout` |
| 主题三态（跟随系统 / 浅 / 暗） | ✅ | ✅ | `modules/theme.js` |
| 观片台灵敏度线性 `1/mag` | ✅ | ✅ | `modules/loupe.js` |
| 撤销 / 重做（45s 延迟释放） | ✅ | ✅ | `modules/history.js` |
| 排版预设 | ✅ | ✅ | `modules/presets.js` |
| 胶卷会话（IndexedDB） | ✅ | ⏳ | `modules/rolls.js` 骨架 |
| A4 竖向真实底片（多页 / 合并 / 分页） | ✅ | ⏳ | `modules/layout.js` 骨架 |
| 单张 A4 自适应 | ✅ | ⏳ | `modules/layout.js` 骨架 |
| 零依赖 PDF 导出 | ✅ | ⏳ | `modules/layout.js` 骨架 |
| 片头方向（左右切换，照片与边字保持正向） | ✅ | ✅ | `app.js` + `film-frame-135.js` + `modules/film-edges.js` |
| 帧号按照片位序号（跨行唯一） | ✅ | ⏳ | 1.3.0 用 `mark.index+1` |
| 物理打印 / 齿孔三模式 / 条带投影开关 / 透明背景 | ❌ | ✅（1.3.0 原生） | `app.js` + `print-physical.js` |
| 步骤式侧栏导航（01–06 + 状态徽标） | ❌ | ✅（1.3.0 原生） | `app.js` |
| 中英双语 | ❌（已移除） | ❌（未引入） | — |

## 五、后续填充步骤（每模块同一套）

1. **提取**：从我方 1.2.0 把函数块搬入 `modules/<name>.js`（函数体不改，只把外部依赖改为参数/`FilmRuntime`）。
2. **接线**：在对应钩子内实现同名方法（注册表分发器已就位），缺省返回 `undefined` 保证回退。
3. **UI 自注入**：优先复用 `.field / .checkbox-row / .text-button / .frame-export-*` 与设计 token。
4. **验证**：模块级断言 + 1.3.0 基线回归（步骤徽标 / 打印 / 透明背景 / 单帧导出）。
5. **合并复核**  通过 `git diff` 检查模块衔接点、导入与导出流程以及响应式样式。

### 剩余模块迁移清单

- **layout**：`isA4RealPreset` / `syncA4RealControls` / `exportA4RealPages` / `drawPageSheets` / `getRowY`；
  `getSingleA4Layout`；`buildPdfDocument` / `exportIndexPdf`。落点 H3（a4 分页 rowOffsets）、
  H4（`drawPageSheets` 纸张）、H6（导出布局分支）、H7（PDF 按钮与页面比例选项）。
- **rolls**：IndexedDB `haidai-rolls`（rolls + blobs），`saveRollTo` / `openRoll`（经 `FilmRuntime.loadFiles`
  恢复照片）/ `scheduleRollAutosave` / 卷列表弹窗。

## 六、首次模块合并的历史验证

| 层级 | 方法 | 结果 |
|---|---|---|
| 语法 | `node --check app.js modules/*.js` | ✅ 全通过 |
| 信息区块 | 19 项 CDP 真机断言 | ✅ 19/19 |
| 导出链路 | 端到端导出 + 尺寸比对 + 120 自适应 + 主题图标 | ✅ 6/6 |
| 视觉 | 截图核对：区块渲染 / 导出弹窗字段 / 暗盒库 / 羽化圆角 / peek / 暗色 | ✅ 与 1.3.0 风格一致 |
| 1.3.0 基线 | 步骤徽标、打印读数、透明背景、单帧导出、观片台 | ✅ 未回退 |
| 上游血缘 | `styles.css` 逐字节一致；`app.js` 仅钩子与 4 处等价替换 | ✅ |


## 七、变更记录

### 2026-10-25（第二轮）

| 项 | 内容 | 位置 |
|---|---|---|
| A4 间距自适应（页边距锁定） | **页边距在所有页面比例下完全一致**：A4 竖向/横向不放大 `sheetPad`（实测 free / 竖向 / 横向均为 76），因此数值与视觉比例都不随画幅变化；A4 多出的纵向高度只由「元素间距」吸收（行间 + 信息区块与首行，信息区块间距即 `rowGap`），每处增量上限 0.5 × 帧宽、单轮分配；选列时按「扩展成 A4 比例后的未填充面积」评分，优先选中本身贴近 A4 纵横比的列数 → 多数情况下完全不需要拉伸 | `modules/layout.js`（H6）；`toPageLayout` 保留 `infoBlockRect` 供信息区块定位 |
| 成像覆盖修复 | 主因：`getRenderOptions` 用 `isWide135 &&` 把两个开关写死为 false，`updateFrameModeControls` 又用 `disabled = !wide135` 禁用控件 → 135 全画幅 / 半格 / 120 下「完全失效」。改为 `!is120 && checked` 并放开控件（120 仍禁用，渲染器无覆盖能力）；次因：`createSingleFrame135Options` 的形参未包含两个标志、内部硬编码 false → 单帧导出丢失效果，已补默认参数与透传 | `app.js`（getRenderOptions ×2、updateFrameModeControls）、`film-frame-135.js`（createSingleFrame135Options） |
| 关于面板 | 作者改 ohsobrkn、删除小红书/抖音、邮箱改 `ohso_6rkn@Foxmail.com`，GitHub 主页下新增「暗盒图片库」入口（`.about-links` 纵向双按钮）；邮箱链接改用主题强调色 | `index.html`、`modules/modules.css` |
| 跟随系统图标 | 由显示器图标改为「左半太阳（含光线）+ 右半月亮（月牙弧）」的线描图标，与其他两枚同风格同线宽 | `index.html`（`.icon-auto`） |

### 2026-10-25（第三轮）

| 项 | 内容 | 位置 |
|---|---|---|
| A4 页边距锁定 | 用户以 1.2.0 导出截图为基准：页边距在任何页面比例下都必须与「当前比例」同值同比例。改为 `sheetPad` 不参与 A4 余量分配（只拉伸行距），并在选列时用「A4 比例下未填充面积」评分，优先选择本身接近 √2 纵横比的列数。实测 48 / 84 张时三种比例的行距均为 59（零拉伸），24 张时仅竖向 149.8，页边距恒为 76 | `modules/layout.js` |

## 八、工程来源与提交历史（归档说明）

### 8.1 现在的目录分工

| 位置 | 含义 |
|---|---|
| **本仓库（原目录名 `film-index-generator-1.2.0`）** | **唯一开发目录**。工作树内容 = v1.3.1（1.3.0 底座 + `modules/`），跟踪 `origin/main`，Push 即触发 GitHub Pages 与 WorkBuddy 托管更新 |
| `E:/code/film-index-generator-1.3.0-modular` | 已收编归档（2026-10-30 移入回收站）。它的内容与 `main` 完全相同，历史已并入本仓库（见 8.2） |
| 标签 `v1.2.0` / 提交 `f7704f1` | 1.2.0 系列（A4 真实底片尺寸分页、PDF 导出、胶卷会话、片头朝右、帧号修复）的完整代码，随时可取 |

> 目录名 `film-index-generator-1.2.0` 是历史遗留，**它装的不是 1.2.0**。若需改名，`git` 不受影响（`.git` 自带路径），直接重命名文件夹即可。

### 8.2 提交历史如何保留

`main` 上的 `b530b95`（v1.3.1）是把模块化工程的完整内容**压缩成的一次导入提交**，方便发布与回滚；它背后的 7 个原始开发提交保留在两处：

```
refs/archive/v130-modular           # 本仓库内的归档引用（不随 push 上传）
.git/archive/v130-modular-all.bundle # 76MB 全量 bundle（bundle verify = complete history）
```

7 个提交（新→旧）：

| 提交 | 内容 |
|---|---|
| `122a6c3` | 资源目录改回仓库根 `fonts/`、`textures/`（复用已有 blob） |
| `de0436c` | A4 页边距锁定为当前比例数值 |
| `105672a` | A4 间距/边距对齐 1.2.0 参数 |
| `b0cd396` | A4 行距自适应 + 成像覆盖修复 + 关于面板 + 三态图标 |
| `aac1ea6` | 三态主题修复 + 顶部信息区块与暗盒图片库移植 |
| `4a06a39` | 血缘描述修正 |
| `7653d78` | 以 1.3.0 为底座的模块化工程（P0–P1） |

核对过 `refs/archive/v130-modular^{tree}` 与 `main^{tree}` 同为 `1d99dbc…`，即归档引用与 `main` 内容完全一致，可安全用于逐提交 diff。

### 8.3 恢复 / 查看方法

```bash
# 直接看某个提交的改动
git show 7653d78 --stat
git diff 4a06a39 aac1ea6 -- modules/

# 把归档引用变成普通分支（需要时）
git branch v130-modular refs/archive/v130-modular

# 万一本仓库被重建、归档引用丢失，从 bundle 恢复
git fetch .git/archive/v130-modular-all.bundle refs/heads/master:refs/archive/v130-modular
```

**注意**：`refs/archive/*` 属于本地引用，`git push` 默认不会上传；`bundle` 位于 `.git/` 内也不会入库。若需异地备份，请把该 bundle 复制到仓库之外。
