# 深邃渐变 · Deep Gradient

给 Obsidian 铺一层会呼吸的极光夜空：三条丝绸质感的极光帘幕缓慢起伏，星星按各自随机周期渐隐渐现，全窗环境光随极光一起明暗；同时把 Markdown 排版整体重做一遍。

> An Obsidian theme plugin that paints a living aurora sky behind your notes — three silk-like aurora curtains drifting slowly, stars fading in and out on their own random cycles, ambient light breathing with the sky, plus a full Markdown typography pass.

没有截图，因为它是一层会动的背景 —— 静态图看不出效果，装上跑起来才算。

## 特性

**夜空**

- 三条极光帘幕：青绿、青紫、淡紫，位置均匀分布在画面上，各自不同的速度与方向缓慢起伏
- 每条帘幕由密集的垂直光柱组成，每列的长度、亮度都带独立随机量，不会像梳子一样整齐
- 帘子底边有一条横向移动的亮脉，光会沿着帘子流动
- 帘子背后的辉光跟着摆动一起移动，光是「从帘子里透出来的」
- 星星：5–18 秒的随机显隐周期，相位也随机，所以任意时刻都有不同数量的星在不同阶段
- 全窗环境光：一块会随极光一起明暗起伏的底光，四个角也有，不会出现「只有中间亮」
- 四周极轻压暗，让内容区像浮在夜空里

**界面**

- 统一配色：改写 Obsidian 自己的界面色变量，侧栏、标签栏、状态栏、面板同源同色
- 半透明面板 + 阅读底板：背景能透上来，文字靠底板保持对比
- 标题流光、当前行光晕、卡片流光描边、阅读进度条、滚动条着色

**Markdown 排版**（阅读视图与实时预览两套都覆盖）

- 标题：字重、字距、留白重排，二级标题下一条渐隐细线
- 加粗变主题蓝，行内代码做成胶囊
- 表格：圆角、首行浅底、横向分隔线、隔行斑马纹，去掉竖线
- 代码块：圆角卡片 + 顶部高光细线
- 引用块、Callout、标签、图片、分隔线全部重做

## 安装

### 手动（推荐，最稳）

1. 下载本仓库的 `main.js`、`manifest.json`、`styles.css`
2. 放进 `<你的库>/.obsidian/plugins/deep-gradient/`
3. 打开 Obsidian → 设置 → 第三方插件 → 关闭「限制模式」→ 刷新列表 → 启用「深邃渐变」
4. 按 `Ctrl+P` 输入 `reload`，选「Reload app without saving」，让样式完全加载

### 用 Git 直接克隆

```bash
cd <你的库>/.obsidian/plugins
git clone https://github.com/adattack/obsidian-deep-gradient.git deep-gradient
```

克隆后同样要重载一次。

## 设置项

设置 → 第三方插件 → 深邃渐变 → 齿轮。改动即时生效。

### 灯光

| 项目 | 键 | 默认 | 说明 |
| --- | --- | --- | --- |
| 极光帘幕 | `aurora` | 开 | 三条丝绸质感的帘幕 |
| 星空 | `stars` | 开 | 星点按随机周期渐隐渐现 |
| 星星密度 | `starDensity` | 100 | 20–200%，基准 300 颗 |
| 标题流光 | `shimmer` | 开 | 标题渐变缓慢流动 |
| 卡片流光描边 | `borderFlow` | 关 | Callout 与代码块边缘有光绕圈 |
| 当前行光晕 | `activeLine` | 开 | 光标行左侧光条 + 内发光 |

### 背景与可读性

| 项目 | 键 | 默认 | 说明 |
| --- | --- | --- | --- |
| 点阵纹理 | `texture` | 关 | 18px 点阵；开星空时一般不需要 |
| 四周压暗 | `vignette` | 开 | 边缘极轻压暗 |
| 阅读底板 | `plate` | 开 | 正文深色托底；关掉最通透但更费眼 |
| 渐变背景 | `gradient` | 开 | 笔记区背后一层柔光 |

### 配色

| 项目 | 键 | 默认 | 说明 |
| --- | --- | --- | --- |
| 统一配色 | `palette` | 开 | 改写界面色变量 |
| 动画 | `motion` | 开 | 总开关；关掉后夜空停在当前帧 |
| 强度 | `intensity` | 85 | 极光、星光、环境光的浓淡 |
| 极光周期 | `speed` | 60 | 帘子起伏一次所需秒数，20–240 |

### Markdown 排版与细节

`markdown`（总开关）、`glow`（标题微光）、`zebra`（表格斑马纹）、`codeCard`（代码块卡片）、`progress`（阅读进度条）、`scrollbar`（滚动条着色）。

## 兼容性

- 最低 Obsidian 版本：`1.0.0`（`manifest.json` 的 `minAppVersion`）
- 实际开发与测试版本：Obsidian `1.15.1`，Windows
- 纯 CSS + Canvas，不依赖其他插件
- 桌面端效果最佳；移动端能跑，但四层模糊在低端机上会有开销

## 实现要点

完整原理见 [docs/原理与实现.md](docs/原理与实现.md)。这里只留三条最容易踩的：

1. **图层顺序决定成败**：`body` 底色 → 画布 → 透明的 `.app-container` → 透明的嵌套工作区 → 半透明表面 → 正文底板 → 文字。中间任何一层不透明，背景就看不见。
2. **光靠离屏 + 多重模糊**：极光先画到 0.34 倍分辨率的离屏画布，再放大贴回，配四层不同半径的模糊。「丝绸感」来自低分辨率放大本身。
3. **强度用 `opacity` 缩放，不写进 `rgba()` 的 `calc()`**：一旦变量取值异常，整条 `background-image` 会判定无效、直接不渲染。

## 开发

```
.
├── main.js          # 插件主体：画布渲染、进度条、设置面板
├── styles.css       # 全部视觉规则
├── manifest.json    # 插件声明
├── versions.json    # 版本与最低应用版本对照
├── docs/
│   └── 原理与实现.md
├── CHANGELOG.md
└── LICENSE
```

- 改完 `main.js` 或 `styles.css`，必须重载 Obsidian（`Ctrl+P` → `reload`）才生效
- `main.js` 是手写的 CommonJS，没有构建步骤，改完直接跑
- 调参数先看 `main.js` 顶部的 `CURTAINS` 常量（帘子位置、长度、亮度、颜色）

## 许可

MIT，见 [LICENSE](LICENSE)。

## 变更

见 [CHANGELOG.md](CHANGELOG.md)。