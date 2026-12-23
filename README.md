# 海带索引图 FILM

把一卷扫描件整理成一张可放大检视、打印和分享的胶片索引图（contact sheet）。支持 **135、半格、XPan 和 120 中画幅**，提供 **25 款可调仿真边字**。本地照片在浏览器中处理，无需上传。

[在线制作索引图](https://ohsobrkn.github.io/film-index-generator/) · [暗盒图片库](https://ohsobrkn.github.io/canister-library/) · [下载 ZIP](https://github.com/ohsobrkn/film-index-generator/archive/refs/heads/main.zip)

![海带索引图的 5207 仿真参数与整卷预览](docs/images/vision3-5207-editor.jpg)

## 一卷 5207

这卷 **Kodak VISION3 250D / 5207** 共 36 张。按扫描清单选取主文件，在「导入与排序」中选择「名称」并勾选「倒序」，从 `000009990036.jpg` 排到 `000009990001.jpg`。每行 6 张，关闭片头片尾，背景选高斯模糊，信息栏选「胶片档案」。其中日期为扫描日期。

[![5207 的 36 张倒序索引图，点击查看大图](docs/images/vision3-5207-roll.jpg)](docs/images/vision3-5207-roll.jpg)

## 仿真边字

在「胶卷型号」中搜索 `仿真`，选择带「仿真」标记的型号。下方的「仿真边字参数」会随型号和画幅切换。调整后可直接看预览，整卷和单帧导出沿用相同参数。各型号在当前浏览器内独立保存，点击「恢复该型号默认值」可单独重置。

| 系列 | 可调整的边字细节 |
| --- | --- |
| Kodak VISION3 5203 / 5207 / 5219 | 起始节位、六位卷号、起始英尺数、片边年份。卷号和英尺数同步写入边字与条码 |
| HARMAN PHOENIX II 200 | 上下轨墨色、首帧、DX 主副码、实扫批次码 `4187-11` 的开关与所在帧 |
| Kodak 彩负与 Ektachrome | 型号字样、第 3 帧的 KODAK FILM 标记。带 DX 的型号可改主副码 |
| Fujichrome Velvia / Provia | 135 半格箭头和 A 号，120 乳剂号 |
| Fujicolor / Superia | 红绿识别带、DX 主副码。Fujicolor 100 和 Premium 400 还可切换上轨光学码 |
| Fujifilm 200 / 400 | 感光度标记与 DX 主副码 |
| 乐凯 C200 / C400 | 厂标、C200 图标或 400T 字样 |

以下对照图均使用上面这卷 **5207** 的照片。切换边框只改变片边、齿孔和标记，保留照片原有色彩。点击图片可放大查看细节。

### VISION3、蓝凤凰二代与乐凯

[![5207、5203、5219、HARMAN PHOENIX II 200、乐凯 C200 与 C400 的边字对比](docs/images/edge-cinema.jpg)](docs/images/edge-cinema.jpg)

<details>
<summary>Kodak 彩负与反转片 · 10 款</summary>

[![Kodak E100、E100VS、Ektar、Image、Color Plus、Gold、Ultra Max 和三款 Portra](docs/images/edge-kodak.jpg)](docs/images/edge-kodak.jpg)

</details>

<details>
<summary>Fujichrome、Fujicolor 与 Fujifilm · 9 款</summary>

[![Velvia、Provia、Fujicolor、Superia 和 Fujifilm 的边字与识别带](docs/images/edge-fuji.jpg)](docs/images/edge-fuji.jpg)

</details>

25 款均支持 135 系列，其中 14 款提供专用 120 边字，其余在 120 下使用通用边字。仿真图案用于视觉排版，码值由预设或手动输入生成。[查看字形参考、参数范围和适用画幅](docs/film-edge-simulations.md)。

## 索引图示例

<table>
  <tr>
    <th align="center">135 底片</th>
    <th align="center">6×6 中画幅</th>
    <th align="center">6×9 中画幅</th>
  </tr>
  <tr>
    <td align="center" width="33%"><img src="docs/images/135索引.png" alt="135 底片索引图" width="100%"></td>
    <td align="center" width="33%"><img src="docs/images/66画幅索引.png" alt="6×6 底片索引图" width="100%"></td>
    <td align="center" width="33%"><img src="docs/images/69画幅索引.png" alt="6×9 底片索引图" width="100%"></td>
  </tr>
  <tr>
    <th align="center" colspan="3">XPan 135 宽幅（65×24mm）</th>
  </tr>
  <tr>
    <td align="center" colspan="3"><img src="docs/images/xpan索引.png" alt="XPan 135 宽幅索引图" width="100%"></td>
  </tr>
</table>


## 快速开始

### 1. 在线使用

打开[海带索引图 FILM](https://ohsobrkn.github.io/film-index-generator/)。手机和平板可展开各步骤，点击「适合」按可用宽度查看整行。

### 2. 下载压缩包

本项目是纯前端静态网页，无需安装依赖或运行构建命令。

1. 下载[当前主分支的 ZIP 压缩包](https://github.com/ohsobrkn/film-index-generator/archive/refs/heads/main.zip)。
2. 将压缩包完整解压到本地文件夹。
3. 进入解压后的目录，用浏览器打开 `index.html`。

### 3. 使用 Git Clone

如需获取最新源码或参与开发，可以克隆仓库：

```bash
git clone https://github.com/ohsobrkn/film-index-generator.git
cd film-index-generator
```

然后用浏览器打开 `index.html`。

### 使用方法

1. 点击“选择或拖入扫描件”，或直接把 JPG/PNG/WebP 文件拖入窗口。
2. 等待图片加载完成，自动生成索引图。
3. 在侧栏选择胶卷和画幅，调整齿孔与边字。背景可选纸底、纯白、透明 PNG 或高斯模糊。在「胶片外观」勾选「模拟片头片尾」后，可选择「片头方向」为左（默认）或右。选右时每行从右向左排，照片和边字本身不会翻转。勾选「仅片头」可让片尾恢复普通圆角。120 画幅不模拟片头片尾。
4. 点击“观片台”或按 `F` 进入沉浸检片模式。移动鼠标在整张索引上使用观片器，滚轮无极调节倍率（1X–60X）；左键单击切换聚焦/非聚焦模式，按 `Esc` 退出。触控设备可点按切换聚焦。
5. 点击“导出索引图”下载 PNG 或 JPG。导出弹窗可保持当前比例，也可选择 A4 竖向（1:√2）或横向（√2:1）；A4 模式会自动优化每行张数并居中扩展画布，不裁切照片。

观片器会放大整张索引内容（图片、齿孔、边字、片基与空白）。图片区直接读取裁切、旋转后的最终原分辨率画面，而不是放大预览图。通过百度网盘导入的照片会在首次稳定检视当前帧时按需获取原图。

### 原图级大图导出

选择「导出索引图 → 输出质量 → 原图级」。大幅索引图采用无损 PNG 分块压缩，不再设置 1.5 GiB 文件大小上限，不会自动降低分辨率。

- **直接写入磁盘**：在支持文件选择器和流式压缩的浏览器中，大图默认勾选此项。确认导出后先选择保存位置，压缩数据分批写入，保存完成后才提交文件。取消时会中止写入，不会再触发下载。
- **浏览器下载**：取消勾选或浏览器不支持直接写盘时，分块压缩后合并下载。此模式需要缓存完整文件，超大图优先使用直接写盘。请预留足够的存储空间；两种模式仍需内存来解码照片和绘制分块。
- **进度**：预览区显示已处理的图像行数百分比、已生成体积、预计文件大小和剩余时间。不同区域的压缩率和绘制耗时不同，估算会变化。可在压缩期间点击「取消导出」。

## 支持格式

| 画幅 | 比例 | 每行张数 | 方向 | 说明 |
|------|------|---------|------|------|
| 135 全画幅 | 36×24mm | 可选择 2–8 | 横图 | 默认选项，带齿孔和边字 |
| 135 宽幅 | XPan 65×24mm / 约 84×24mm | 自动 3 / 2 | 横图 | 通过宽幅规格选择，共享 135 宽幅渲染规则 |
| 半格（单张裁切） | 18×24mm | 固定 12 | 竖图 | 每个文件作为一个竖向半格，片头首行 10 张 |
| 半格（单张未裁切） | 3:2 | 可选择 4–8 | 横图 | 双格扫描文件作为一张完整图片 |
| 6×6 | 56×56mm | 固定 3 | 不限 | 120 中画幅，窄边带、无齿孔 |
| 6×4.5 | 41.5×56mm | 固定 4 | 竖槽 | 照片自动旋转 90° 进槽 |
| 6×7 | 69.5×56mm | 固定 2 | 不限 | 120 中画幅 |
| 6×9 | 84×56mm | 固定 2 | 不限 | 120 中画幅，与 135 宽幅 84×24 不同 |
| 6×12 | 112×56mm | 固定 3 | 不限 | 120 宽幅中画幅 |
| 6×17 | 168×56mm | 固定 2 | 不限 | 120 宽幅中画幅 |



## 编辑单帧

在预览图的某一帧上右键，打开帧操作菜单。

<p align="center">
  <img src="docs/images/03-frame-menu.png" alt="帧操作菜单" width="680">
</p>

### 裁切

打开裁切弹窗，拖动四个角调整裁切区域，点击"应用裁切"确认。

<p align="center">
  <img src="docs/images/04-crop-editor.png" alt="裁切编辑器" width="680">
</p>

### 旋转

每点击一次将帧顺时针旋转 90°，支持多次旋转。

### 插入

在当前位置前插入一张空白帧，用于占位或标记。

### 导出单帧

在帧操作菜单中选择“导出单帧”，可将当前画面导出为独立的片基单帧图片。输出会沿用当前图片的裁切、旋转和方向处理，并使用当前索引的画幅、胶卷型号、边字、齿孔、宽幅成像覆盖设置以及排序后的帧号。

正式版仅提供片基单帧效果，不包含拍立得或幻灯片片夹样式。弹窗支持 PNG、JPG，以及 1x、2x、3x 和原图级输出；原图级仅支持 PNG。若原图级单帧超过浏览器画布上限，页面会提示改用 3x。

### 删除

从索引图中移除该帧。


## 胶卷型号

### 内置型号

提供常见胶卷型号下拉选择，每种型号包含名称、边字字样、冲洗工艺等预设信息。

### 自定义型号

在"自定义型号"面板中可新增、编辑、删除胶卷型号：

- **名称**：显示名称
- **边字字样**：出现在索引图边字区域，留空表示底片无边字
- **冲洗工艺**：C-41 彩色负片、黑白负片、E-6 反转片、ECN-2 电影卷
- **高级外观**：可自定义边字颜色、交替字样、帧号格式

自定义型号保存在浏览器 localStorage 中，支持 JSON 导入导出。

## 信息栏排版

「信息栏设置」中的胶卷、日期、相机 / 镜头和备注可分别开关。隐藏的栏位保留输入，其他栏按原比例分配空位。全部关闭且没有暗盒时，照片上方不再预留信息栏高度。

展开「分栏字体与字号」，可分别选择栏名和内容的字体，并按栏调整两种字号（60% 到 150%）。五种模板共用这些设置。排版预设保留开关、字体、字号和栏宽，不包含每卷填写的文字和照片。

「框圆角」会自动保存在当前浏览器中，下次打开时恢复上次的百分比。「边缘羽化」只柔化材质，文字、框线和暗盒保持清晰。

本软件使用 [HarmonyOS Sans](fonts/HarmonyOS-Sans-LICENSE.txt)（含简体中文字库，Copyright 2021 Huawei Device Co., Ltd.）和 [OPPO Sans 4.0](fonts/OPPO-Sans-LICENSE.txt)（Copyright 2024 Guangdong OPPO Mobile Telecommunications Corp., Ltd.）。字体原件随软件提供，按需加载，分别适用所附协议。

## 隐私说明

- 本地扫描件在浏览器中读取、绘制和导出。使用网盘导入、在线暗盒库或外部字体等功能时会发起相应的网络请求。
- 自定义型号、仿真参数和排版预设保存在当前浏览器中，清除站点数据会丢失。自定义型号的 JSON 导出仅包含自建型号。
- 原图级 PNG 对大图采用分块输出。可用分辨率受设备内存和浏览器限制，真实尺寸打印会写入打印密度。

## 开发与致谢

本项目基于 [Judian99/film-index-generator](https://github.com/Judian99/film-index-generator) 二次开发。有关模块划分、性能测试与移动端验证，见[架构说明](ARCHITECTURE.md)和[优化记录](docs/optimization-2026-12-15.md)。

在仓库根目录使用 Node.js 运行回归测试。

```bash
node --test test/*.test.js workers/test/*.test.js
```

### 原作者

- 小红书：3661182800
- 抖音：69530829181
- 邮箱：1946378724@qq.com
