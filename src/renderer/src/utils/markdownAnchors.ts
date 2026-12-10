export function generateAnchorId(): string {
  return `anc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function generateCardId(): string {
  return `card_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function generateEdgeId(): string {
  return `edge_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function extractTitleFromMarkdown(markdown: string, filePath: string): string {
  const lines = markdown.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const headingMatch = trimmed.match(/^#{1,6}\s+(.+)$/);
    if (headingMatch) {
      // Strip inline HTML mark tags if title itself contains an anchor
      return headingMatch[1].replace(/<\/?mark[^>]*>/gi, '').trim();
    }
    break;
  }
  const baseName = filePath.split('/').pop() ?? filePath;
  return baseName.replace(/\.md$/i, '');
}

export function extractAnchorIds(markdown: string): Set<string> {
  const ids = new Set<string>();
  const regex = /<mark\b[^>]*data-anchor=["']([^"']+)["'][^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(markdown)) !== null) {
    if (match[1]) ids.add(match[1]);
  }
  return ids;
}

export function sanitizeFileName(raw: string): string {
  const cleaned = raw
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 48);
  return cleaned || '关联笔记';
}

export function suggestTitleFromSelection(selectedText: string): string {
  const normalized = selectedText.replace(/\s+/g, ' ').trim();
  if (!normalized) return '关联笔记';
  if (normalized.length <= 24) return normalized;
  return `${normalized.slice(0, 24)}…`;
}

export function createUniqueFilePath(
  dirRelPath: string,
  title: string,
  existingDocs: Record<string, string>
): string {
  const baseName = sanitizeFileName(title);
  const prefix = dirRelPath ? `${dirRelPath}/` : '';
  let candidate = `${prefix}${baseName}.md`;
  let counter = 2;
  while (Object.prototype.hasOwnProperty.call(existingDocs, candidate)) {
    candidate = `${prefix}${baseName} (${counter}).md`;
    counter += 1;
  }
  return candidate;
}

export function buildLinkedCardMarkdown(title: string, excerpt: string): string {
  const cleanExcerpt = excerpt
    .trim()
    .split(/\r?\n/)
    .map((line) => `> ${line}`)
    .join('\n');

  return `# ${title}\n\n${cleanExcerpt}\n\n在此补充与该片段相关的思考与展开内容...\n`;
}

export function insertAnchorInMarkdown(
  markdown: string,
  mdStart: number,
  mdEnd: number,
  anchorId: string
): string | null {
  if (mdStart < 0 || mdEnd <= mdStart || mdEnd > markdown.length) {
    return null;
  }
  const slice = markdown.slice(mdStart, mdEnd);
  if (!slice.trim()) return null;
  if (/<\/?mark\b/i.test(slice)) return null;

  return `${markdown.slice(0, mdStart)}<mark data-anchor="${anchorId}">${slice}</mark>${markdown.slice(mdEnd)}`;
}

const BLOCK_SELECTOR = 'p, li, h1, h2, h3, h4, h5, h6, blockquote, td, th';
const INLINE_FORMAT_SELECTOR = 'strong, em, del, code, a';

function findOffsetSpan(node: Node, containerEl: HTMLElement, atEnd: boolean): HTMLElement | null {
  if (node.nodeType === Node.TEXT_NODE) {
    const parent = node.parentElement;
    if (parent && containerEl.contains(parent) && parent.hasAttribute('data-md-start')) {
      return parent;
    }
  }
  if (node instanceof HTMLElement && containerEl.contains(node)) {
    if (node.hasAttribute('data-md-start')) return node;
    const spans = node.querySelectorAll<HTMLElement>('[data-md-start]');
    if (spans.length > 0) {
      return atEnd ? spans[spans.length - 1] : spans[0];
    }
  }
  return null;
}

function getInlineFormatAncestor(el: HTMLElement | null, blockEl: Element): HTMLElement | null {
  if (!el) return null;
  const candidate = el.closest<HTMLElement>(INLINE_FORMAT_SELECTOR);
  if (candidate && blockEl.contains(candidate) && candidate.hasAttribute('data-md-start')) {
    return candidate;
  }
  return null;
}

export interface MappedMarkdownSelection {
  mdStart: number;
  mdEnd: number;
  selectedText: string;
}

export type SelectionMapResult =
  | { ok: true; value: MappedMarkdownSelection }
  | { ok: false; reason: string };

export function mapDomSelectionToMarkdownRange(
  selection: Selection,
  containerEl: HTMLElement
): SelectionMapResult {
  if (selection.rangeCount === 0 || selection.isCollapsed) {
    return { ok: false, reason: '请先选中一段文本' };
  }

  const range = selection.getRangeAt(0);
  if (!containerEl.contains(range.commonAncestorContainer)) {
    return { ok: false, reason: '选区不在当前卡片内容区内' };
  }

  const selectedText = selection.toString().trim();
  if (!selectedText) {
    return { ok: false, reason: '选区不能为空白字符' };
  }

  // Prevent overlapping existing <mark data-anchor> tags
  const existingMarks = containerEl.querySelectorAll('mark[data-anchor]');
  for (const markEl of existingMarks) {
    if (range.intersectsNode(markEl)) {
      return { ok: false, reason: '该区域已包含关联划线，请选中未关联的文本' };
    }
  }

  const startEl =
    range.startContainer instanceof HTMLElement
      ? range.startContainer
      : range.startContainer.parentElement;
  const endEl =
    range.endContainer instanceof HTMLElement
      ? range.endContainer
      : range.endContainer.parentElement;

  const startBlock = startEl?.closest(BLOCK_SELECTOR) ?? null;
  const endBlock = endEl?.closest(BLOCK_SELECTOR) ?? null;
  if (!startBlock || !endBlock || startBlock !== endBlock) {
    return { ok: false, reason: '第一阶段仅支持在同一个段落或列表项内划词关联' };
  }

  const startSpan = findOffsetSpan(range.startContainer, containerEl, false);
  const endSpan = findOffsetSpan(range.endContainer, containerEl, true);
  if (!startSpan || !endSpan) {
    return { ok: false, reason: '当前选中区域暂不支持源码定位，请选中正文段落文字' };
  }

  const rawStartBase = Number(startSpan.dataset.mdStart);
  const rawStartEnd = Number(startSpan.dataset.mdEnd);
  const rawEndBase = Number(endSpan.dataset.mdStart);
  const rawEndEnd = Number(endSpan.dataset.mdEnd);

  if (
    Number.isNaN(rawStartBase) ||
    Number.isNaN(rawStartEnd) ||
    Number.isNaN(rawEndBase) ||
    Number.isNaN(rawEndEnd)
  ) {
    return { ok: false, reason: '无法定位文本源码偏移' };
  }

  let mdStart =
    range.startContainer.nodeType === Node.TEXT_NODE
      ? Math.min(rawStartEnd, rawStartBase + range.startOffset)
      : rawStartBase;
  let mdEnd =
    range.endContainer.nodeType === Node.TEXT_NODE
      ? Math.min(rawEndEnd, rawEndBase + range.endOffset)
      : rawEndEnd;

  // Snap across inline formatting delimiters (**bold**, *em*, `code`) if partially crossed
  const startFmt = getInlineFormatAncestor(startSpan, startBlock);
  const endFmt = getInlineFormatAncestor(endSpan, endBlock);
  if (startFmt && startFmt !== endFmt) {
    const fmtStart = Number(startFmt.dataset.mdStart);
    if (!Number.isNaN(fmtStart)) {
      mdStart = Math.min(mdStart, fmtStart);
    }
  }
  if (endFmt && endFmt !== startFmt) {
    const fmtEnd = Number(endFmt.dataset.mdEnd);
    if (!Number.isNaN(fmtEnd)) {
      mdEnd = Math.max(mdEnd, fmtEnd);
    }
  }

  if (mdEnd <= mdStart) {
    return { ok: false, reason: '无法计算有效选区范围' };
  }

  return {
    ok: true,
    value: {
      mdStart,
      mdEnd,
      selectedText
    }
  };
}
