# Markdown Board (Phase 1 MVP)

白板 + Markdown 编辑器桌面端原型（Electron + Vite + React + React Flow + TipTap）。

## 核心特性（Phase 1）

1. **单根目录 = 单白板（1 `.md` 文件 = 1 张卡片）**
   - 打开任意本地文件夹即可自动扫描目录内所有 Markdown 文档并生成 `.whiteboard/board.json`。
   - 也可一键打开内置「示例工作区」直接体验。
2. **白板视图（只读展示）**
   - **三态卡片**：
     - **小**：折叠胶囊，仅显示文档标题。
     - **中**：拖拽卡片底边自由设定固定高度，内容区支持独立滚轮滚动（不误触缩放画布）。
     - **大**：自适应高度完整展示整篇 Markdown 文档。
   - **动态 Clamped 锚点连线**：连线起点精准对齐 `<mark data-anchor="...">` 所在行；在“中”尺寸滚动时自动吸附到滚动区上下边缘并显示 `↑/↓` 指示；在“小”尺寸折叠时统一收敛到标题两侧。
   - **只读卡片划词新建关联卡片**：在白板卡片正文直接选中段落文字并右键 →「新建关联卡片」，系统自动通过 AST 源码偏移定位写入 `<mark data-anchor="...">` 并创建新文档与连线。
3. **VS Code 式文件浏览器 + TipTap 单文档编辑视图**
   - 支持文件夹展开、筛选、新建/重命名/删除文档与文件夹、多标签页切换。
   - 使用开源 MIT 协议的 **TipTap + `@tiptap/markdown`** 与自定义 `AnchorMark` 扩展实现所见即所得编辑与 `<mark data-anchor="...">` 双向无损序列化。
   - 在编辑视图选中文本可通过气泡按钮或右键菜单新建关联卡片；点击正文划线文本可在右侧悬浮预览（Peek）关联卡片并跳转编辑或定位白板。

## 本地运行（Node >= 20）

当前环境若默认 Node 版本较低（如 v14），请先切换到 Node 22：

```powershell
nvm use 22.14.0
npm run dev
```

生产构建与类型检查：

```powershell
npm run typecheck
npm run build
```
