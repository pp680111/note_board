import { promises as fs } from 'fs';
import path from 'path';
import type { BoardData, CardLayout, FileTreeNode, WorkspaceData } from '@shared/types';

const BOARD_DIR = '.whiteboard';
const BOARD_FILE = 'board.json';
const IGNORED_DIRS = new Set(['.whiteboard', '.git', 'node_modules', '.obsidian', '.vscode']);

function toPosix(relPath: string): string {
  return relPath.split(path.sep).join('/');
}

export function resolveSafePath(rootPath: string, relPath: string): string {
  const normalizedRoot = path.resolve(rootPath);
  const target = path.resolve(normalizedRoot, relPath);
  const relative = path.relative(normalizedRoot, target);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error(`Invalid path outside workspace root: ${relPath}`);
  }
  return target;
}

function createCardId(index: number): string {
  return `card_${Date.now().toString(36)}_${index.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

async function scanDirectory(
  rootPath: string,
  dirPath: string,
  documents: Record<string, string>
): Promise<FileTreeNode[]> {
  const entries = await fs.readdir(dirPath, { withFileTypes: true });
  const sorted = entries.sort((a, b) => {
    if (a.isDirectory() && !b.isDirectory()) return -1;
    if (!a.isDirectory() && b.isDirectory()) return 1;
    return a.name.localeCompare(b.name, 'zh-CN');
  });

  const nodes: FileTreeNode[] = [];

  for (const entry of sorted) {
    if (entry.name.startsWith('.') || IGNORED_DIRS.has(entry.name)) {
      continue;
    }

    const fullPath = path.join(dirPath, entry.name);
    const relPath = toPosix(path.relative(rootPath, fullPath));

    if (entry.isDirectory()) {
      const children = await scanDirectory(rootPath, fullPath, documents);
      nodes.push({
        name: entry.name,
        relPath,
        type: 'folder',
        children
      });
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
      const content = await fs.readFile(fullPath, 'utf-8');
      documents[relPath] = content;
      nodes.push({
        name: entry.name,
        relPath,
        type: 'file'
      });
    }
  }

  return nodes;
}

function defaultBoard(): BoardData {
  return {
    version: 1,
    viewport: { x: 80, y: 80, zoom: 0.9 },
    cards: {},
    edges: []
  };
}

export async function loadWorkspace(rootPath: string): Promise<WorkspaceData> {
  const resolvedRoot = path.resolve(rootPath);
  const documents: Record<string, string> = {};
  const tree = await scanDirectory(resolvedRoot, resolvedRoot, documents);

  const boardFilePath = path.join(resolvedRoot, BOARD_DIR, BOARD_FILE);
  let board: BoardData = defaultBoard();

  try {
    const raw = await fs.readFile(boardFilePath, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<BoardData>;
    board = {
      version: 1,
      viewport: parsed.viewport ?? { x: 80, y: 80, zoom: 0.9 },
      cards: parsed.cards ?? {},
      edges: parsed.edges ?? []
    };
  } catch {
    // Initialize a new board layout file on first open.
  }

  let boardChanged = false;
  const existingFiles = new Set(Object.keys(documents));
  const trackedFiles = new Set<string>();
  const validCardIds = new Set<string>();

  // Prune cards whose markdown files were deleted externally
  for (const [cardId, card] of Object.entries(board.cards)) {
    if (!existingFiles.has(card.filePath)) {
      delete board.cards[cardId];
      boardChanged = true;
    } else {
      trackedFiles.add(card.filePath);
      validCardIds.add(cardId);
    }
  }

  // Prune edges referencing missing cards
  const filteredEdges = board.edges.filter(
    (edge) => validCardIds.has(edge.source.cardId) && validCardIds.has(edge.target.cardId)
  );
  if (filteredEdges.length !== board.edges.length) {
    board.edges = filteredEdges;
    boardChanged = true;
  }

  // Auto-place unboarded markdown files in a tidy grid
  let autoIndex = Object.keys(board.cards).length;
  for (const filePath of Object.keys(documents)) {
    if (!trackedFiles.has(filePath)) {
      const col = autoIndex % 3;
      const row = Math.floor(autoIndex / 3);
      const id = createCardId(autoIndex);
      const layout: CardLayout = {
        id,
        filePath,
        x: col * 420,
        y: row * 340,
        width: 340,
        displayMode: 'medium',
        mediumHeight: 220
      };
      board.cards[id] = layout;
      autoIndex += 1;
      boardChanged = true;
    }
  }

  if (boardChanged) {
    await saveBoard(resolvedRoot, board);
  }

  return {
    rootPath: resolvedRoot,
    tree,
    documents,
    board
  };
}

export async function saveBoard(rootPath: string, board: BoardData): Promise<void> {
  const boardDir = path.join(path.resolve(rootPath), BOARD_DIR);
  await fs.mkdir(boardDir, { recursive: true });
  const boardFilePath = path.join(boardDir, BOARD_FILE);
  await fs.writeFile(boardFilePath, JSON.stringify(board, null, 2), 'utf-8');
}

export async function writeMarkdownFile(
  rootPath: string,
  relPath: string,
  content: string
): Promise<void> {
  const target = resolveSafePath(rootPath, relPath);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, content, 'utf-8');
}

export async function createMarkdownFile(
  rootPath: string,
  relPath: string,
  content: string
): Promise<void> {
  const target = resolveSafePath(rootPath, relPath);
  await fs.mkdir(path.dirname(target), { recursive: true });
  try {
    await fs.access(target);
    throw new Error(`File already exists: ${relPath}`);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw err;
    }
  }
  await fs.writeFile(target, content, 'utf-8');
}

export async function createFolder(rootPath: string, relPath: string): Promise<void> {
  const target = resolveSafePath(rootPath, relPath);
  await fs.mkdir(target, { recursive: true });
}

export async function renameEntry(
  rootPath: string,
  oldRelPath: string,
  newRelPath: string
): Promise<void> {
  const src = resolveSafePath(rootPath, oldRelPath);
  const dest = resolveSafePath(rootPath, newRelPath);
  await fs.mkdir(path.dirname(dest), { recursive: true });
  await fs.rename(src, dest);
}

export async function deleteEntry(rootPath: string, relPath: string): Promise<void> {
  const target = resolveSafePath(rootPath, relPath);
  await fs.rm(target, { recursive: true, force: true });
}

export async function ensureSampleWorkspace(sampleRoot: string): Promise<WorkspaceData> {
  const boardPath = path.join(sampleRoot, BOARD_DIR, BOARD_FILE);
  let initialized = false;
  try {
    await fs.access(boardPath);
    initialized = true;
  } catch {
    initialized = false;
  }

  if (!initialized) {
    await fs.mkdir(path.join(sampleRoot, '架构设计'), { recursive: true });
    await fs.mkdir(path.join(sampleRoot, BOARD_DIR), { recursive: true });

    const docOverview = `# 白板笔记工作台总览

欢迎来到 **Markdown Board** 第一阶段原型！当前处于**白板只读视图**，你可以自由缩放画布、拖拽卡片，或切换到右上角的「文件编辑视图」。

## 核心交互亮点

1. **三态卡片展示**：
   - **小（标题态）**：仅显示文档标题，适合做结构总览。
   - **中（固定高度可滚动）**：拖动卡片**底部边缘**即可自定义高度，内容区支持独立滚轮滚动，不触发画布缩放！
   - **大（完整展开）**：一次性完整展示整篇 Markdown 文档。

2. **精准文本级关联**：
   尝试选中任何一段文字并右键，选择 **「新建关联卡片」**。例如这一句：<mark data-anchor="anc_scroll_clamp">当“中”卡片内容滚动时，连线起点会精准跟随划线文本行高并在滚动区上下边缘自动吸附。</mark>

3. **更多延伸内容**：
   在长文档中，如果下方还有关联锚点，你可以继续往下滚动查看：<mark data-anchor="anc_single_source">所有卡片与左侧 VS Code 式文件树共享同一份本地文件夹数据源，1 文件 = 1 卡片。</mark>

---

> 提示：双击卡片标题或点击右上角编辑按钮，即可进入 **TipTap 所见即所得单文档编辑器**。在编辑视图中点击高亮划线文本，还可以直接悬浮预览或跳转到关联卡片。

### 补充段落（用于测试长文档滚动）

当你把卡片高度拖到中等尺寸时，超出视口的内容可以通过内部滚动条浏览。连线端点会根据当前滚动位置动态计算：
- 锚点在可视区域内：连线准确对齐该文字所在行；
- 锚点滚出顶边：连线吸附到滚动容器上沿并展示向上箭头；
- 锚点滚出底边：连线吸附到滚动容器下沿并展示向下箭头；
- 切换为“小”折叠态：所有连线统一收拢到标题胶囊两侧。
`;

    const docScrollClamp = `# 动态连线与 Clamp 吸附

> 摘录：当“中”卡片内容滚动时，连线起点会精准跟随划线文本行高并在滚动区上下边缘自动吸附。

## 实现原理

- 通过 \`getBoundingClientRect()\` 获取 \`<mark data-anchor>\` 在屏幕中的位置；
- 除以画布当前的缩放倍率 \`zoom\` 换算为节点内部偏移；
- 对卡片滚动容器的 \`[top, bottom]\` 边界进行 \`clamp()\` 限制。

这样即便卡片处于**固定高度可滚动**状态，连线也不会飞到卡片外面去。
`;

    const docSingleSource = `# 本地目录 = 单一白板数据源

> 摘录：所有卡片与左侧 VS Code 式文件树共享同一份本地文件夹数据源，1 文件 = 1 卡片。

## 目录结构

- \`*.md\`：原生本地 Markdown 文档，内容包含 \`<mark data-anchor="...">\` 行内锚点；
- \`.whiteboard/board.json\`：独立保存卡片坐标、三态高度与连线拓扑关系。

## 好处

1. 不需要复杂的跨白板同步逻辑；
2. 卡片内容与空间位置彻底解耦；
3. 随时可以用外部编辑器或 Git 管理你的笔记仓库。
`;

    const docTiptap = `# TipTap 编辑与行内锚点

在**单文档编辑视图**中，我们采用开源 MIT 协议的 **TipTap + @tiptap/markdown**：

- 自定义 \`AnchorMark\` 扩展直接映射 HTML \`<mark data-anchor="anc_xxx">\`；
- 支持选中文本后通过右键菜单或浮动工具栏一键创建关联卡片；
- 保存时自动检测已被删除的 \`anchorId\`，优雅降级为整卡连线，避免断链崩溃。
`;

    await fs.writeFile(path.join(sampleRoot, '白板笔记工作台总览.md'), docOverview, 'utf-8');
    await fs.writeFile(path.join(sampleRoot, '架构设计', '动态连线与Clamp吸附.md'), docScrollClamp, 'utf-8');
    await fs.writeFile(path.join(sampleRoot, '架构设计', '本地目录数据源.md'), docSingleSource, 'utf-8');
    await fs.writeFile(path.join(sampleRoot, 'TipTap编辑与行内锚点.md'), docTiptap, 'utf-8');

    const sampleBoard: BoardData = {
      version: 1,
      viewport: { x: 60, y: 60, zoom: 0.9 },
      cards: {
        card_overview: {
          id: 'card_overview',
          filePath: '白板笔记工作台总览.md',
          x: 40,
          y: 40,
          width: 380,
          displayMode: 'medium',
          mediumHeight: 260
        },
        card_clamp: {
          id: 'card_clamp',
          filePath: '架构设计/动态连线与Clamp吸附.md',
          x: 540,
          y: 20,
          width: 340,
          displayMode: 'large',
          mediumHeight: 220
        },
        card_source: {
          id: 'card_source',
          filePath: '架构设计/本地目录数据源.md',
          x: 540,
          y: 340,
          width: 340,
          displayMode: 'medium',
          mediumHeight: 210
        },
        card_tiptap: {
          id: 'card_tiptap',
          filePath: 'TipTap编辑与行内锚点.md',
          x: 80,
          y: 410,
          width: 300,
          displayMode: 'small',
          mediumHeight: 200
        }
      },
      edges: [
        {
          id: 'edge_sample_1',
          source: { cardId: 'card_overview', anchorId: 'anc_scroll_clamp' },
          target: { cardId: 'card_clamp', anchorId: null }
        },
        {
          id: 'edge_sample_2',
          source: { cardId: 'card_overview', anchorId: 'anc_single_source' },
          target: { cardId: 'card_source', anchorId: null }
        }
      ]
    };

    await saveBoard(sampleRoot, sampleBoard);
  }

  return loadWorkspace(sampleRoot);
}
