import React, { useEffect, useMemo, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Markdown } from '@tiptap/markdown';
import {
  ArrowUpRight,
  Bold,
  Code,
  FileText,
  Heading1,
  Heading2,
  Italic,
  LayoutGrid,
  Link2,
  List,
  ListOrdered,
  Quote,
  X
} from 'lucide-react';
import { AnchorMark } from '@renderer/extensions/AnchorMark';
import { useWorkspaceStore } from '@renderer/store/useWorkspaceStore';
import {
  extractTitleFromMarkdown,
  generateAnchorId,
  suggestTitleFromSelection
} from '@renderer/utils/markdownAnchors';
import { renderReadonlyCardMarkdown } from '@renderer/utils/markdownRenderer';
import { FileExplorer } from './FileExplorer';
import { NewLinkedCardModal } from '../NewLinkedCardModal';

interface EditorSelectionRange {
  from: number;
  to: number;
  text: string;
}

export const SingleDocumentView: React.FC = () => {
  const documents = useWorkspaceStore((s) => s.documents);
  const board = useWorkspaceStore((s) => s.board);
  const openTabs = useWorkspaceStore((s) => s.openTabs);
  const activeFilePath = useWorkspaceStore((s) => s.activeFilePath);
  const openFileInEditor = useWorkspaceStore((s) => s.openFileInEditor);
  const closeTab = useWorkspaceStore((s) => s.closeTab);
  const updateDocumentContent = useWorkspaceStore((s) => s.updateDocumentContent);
  const createLinkedCard = useWorkspaceStore((s) => s.createLinkedCard);
  const focusCardOnBoard = useWorkspaceStore((s) => s.focusCardOnBoard);

  const activeContent = activeFilePath ? documents[activeFilePath] ?? '' : '';
  const activeCard = useMemo(
    () =>
      activeFilePath
        ? Object.values(board.cards).find((c) => c.filePath === activeFilePath) ?? null
        : null,
    [board.cards, activeFilePath]
  );

  const activeFileRef = useRef<string | null>(activeFilePath);
  const lastEmittedRef = useRef<{ path: string | null; markdown: string }>({
    path: activeFilePath,
    markdown: activeContent
  });

  const [selectionCoords, setSelectionCoords] = useState<{
    x: number;
    y: number;
    range: EditorSelectionRange;
  } | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    range: EditorSelectionRange | null;
    errorReason?: string;
  } | null>(null);
  const [pendingLinkRange, setPendingLinkRange] = useState<EditorSelectionRange | null>(null);
  const [peekAnchorId, setPeekAnchorId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2400);
  };

  const editor = useEditor({
    extensions: [
      StarterKit,
      Markdown,
      AnchorMark
    ],
    content: activeContent,
    contentType: 'markdown',
    editorProps: {
      attributes: {
        class: 'tiptap-prose'
      }
    },
    onUpdate: ({ editor: ed }) => {
      const currentPath = activeFileRef.current;
      if (!currentPath) return;
      const md = ed.getMarkdown();
      lastEmittedRef.current = { path: currentPath, markdown: md };
      updateDocumentContent(currentPath, md);
    },
    onSelectionUpdate: ({ editor: ed }) => {
      const { from, to, empty } = ed.state.selection;
      if (empty) {
        setSelectionCoords(null);
        return;
      }
      const text = ed.state.doc.textBetween(from, to, ' ').trim();
      if (!text) {
        setSelectionCoords(null);
        return;
      }
      try {
        const startCoords = ed.view.coordsAtPos(from);
        const endCoords = ed.view.coordsAtPos(to);
        setSelectionCoords({
          x: (startCoords.left + endCoords.right) / 2,
          y: Math.min(startCoords.top, endCoords.top) - 10,
          range: { from, to, text }
        });
      } catch {
        setSelectionCoords(null);
      }
    }
  });

  // Sync editor content when switching tabs or when markdown changes externally (e.g. from board)
  useEffect(() => {
    activeFileRef.current = activeFilePath;
    setPeekAnchorId(null);
    setSelectionCoords(null);
    setContextMenu(null);

    if (!editor || !activeFilePath) return;
    if (
      lastEmittedRef.current.path === activeFilePath &&
      lastEmittedRef.current.markdown === activeContent
    ) {
      return;
    }

    lastEmittedRef.current = { path: activeFilePath, markdown: activeContent };
    editor.commands.setContent(activeContent, {
      emitUpdate: false,
      contentType: 'markdown'
    });
  }, [editor, activeFilePath, activeContent]);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [contextMenu]);

  // Outgoing & incoming links for the currently open card
  const relatedEdges = useMemo(() => {
    if (!activeCard) return { outgoing: [], incoming: [] };
    const outgoing = board.edges.filter((e) => e.source.cardId === activeCard.id);
    const incoming = board.edges.filter((e) => e.target.cardId === activeCard.id);
    return { outgoing, incoming };
  }, [board.edges, activeCard]);

  const peekedTargetCard = useMemo(() => {
    if (!peekAnchorId || !activeCard) return null;
    const edge = board.edges.find(
      (e) => e.source.cardId === activeCard.id && e.source.anchorId === peekAnchorId
    );
    if (!edge) return null;
    return board.cards[edge.target.cardId] ?? null;
  }, [peekAnchorId, activeCard, board.edges, board.cards]);

  const validateEditorSelection = (): {
    range: EditorSelectionRange | null;
    errorReason?: string;
  } => {
    if (!editor) return { range: null };
    const { from, to, empty } = editor.state.selection;
    if (empty) return { range: null };
    const text = editor.state.doc.textBetween(from, to, ' ').trim();
    if (!text) return { range: null, errorReason: '选区不能为空白字符' };

    // Prevent overlapping existing anchorMark
    let hasExistingAnchor = false;
    editor.state.doc.nodesBetween(from, to, (node) => {
      if (node.marks.some((m) => m.type.name === 'anchorMark')) {
        hasExistingAnchor = true;
      }
    });
    if (hasExistingAnchor) {
      return { range: null, errorReason: '该区域已包含关联划线，请选中未关联的文本' };
    }
    return { range: { from, to, text } };
  };

  const openNewLinkPrompt = (range: EditorSelectionRange) => {
    if (!editor) return;
    let hasExistingAnchor = false;
    editor.state.doc.nodesBetween(range.from, range.to, (node) => {
      if (node.marks.some((m) => m.type.name === 'anchorMark')) {
        hasExistingAnchor = true;
      }
    });
    if (hasExistingAnchor) {
      showToast('该区域已包含关联划线，请选中未关联的文本');
      return;
    }
    setPendingLinkRange(range);
  };

  const handleConfirmCreateLinkedCard = async (title: string) => {
    if (!editor || !pendingLinkRange || !activeFilePath || !activeCard) return;

    const anchorId = generateAnchorId();
    editor
      .chain()
      .focus()
      .setTextSelection({ from: pendingLinkRange.from, to: pendingLinkRange.to })
      .setAnchorMark(anchorId)
      .run();

    const updatedSourceMarkdown = editor.getMarkdown();
    lastEmittedRef.current = { path: activeFilePath, markdown: updatedSourceMarkdown };

    await createLinkedCard({
      sourceCardId: activeCard.id,
      sourceFilePath: activeFilePath,
      anchorId,
      updatedSourceMarkdown,
      newTitle: title,
      excerpt: pendingLinkRange.text
    });

    setPendingLinkRange(null);
    setSelectionCoords(null);
    setPeekAnchorId(anchorId);
    showToast(`已新建关联卡片「${title}」`);
  };

  const handleEditorClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    const markEl = target?.closest<HTMLElement>('mark[data-anchor]');
    if (markEl?.dataset.anchor) {
      setPeekAnchorId(markEl.dataset.anchor);
    }
  };

  const handleEditorContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    const { range, errorReason } = validateEditorSelection();
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      range,
      errorReason
    });
  };

  return (
    <div className="editor-workspace">
      <FileExplorer />

      <div className="editor-main">
        {/* VS Code-style Tabs */}
        <div className="editor-tabs-bar">
          <div className="editor-tabs-list">
            {openTabs.map((tabPath) => {
              const isActive = tabPath === activeFilePath;
              const label = tabPath.split('/').pop()?.replace(/\.md$/i, '') ?? tabPath;
              return (
                <div
                  key={tabPath}
                  className={`editor-tab ${isActive ? 'is-active' : ''}`}
                  onClick={() => openFileInEditor(tabPath, false)}
                  title={tabPath}
                >
                  <FileText size={13} />
                  <span className="editor-tab-label">{label}</span>
                  <button
                    type="button"
                    className="editor-tab-close"
                    onClick={(e) => {
                      e.stopPropagation();
                      closeTab(tabPath);
                    }}
                    aria-label="关闭标签"
                  >
                    <X size={12} />
                  </button>
                </div>
              );
            })}
          </div>

          {activeCard && (
            <button
              type="button"
              className="btn-locate-board"
              onClick={() => focusCardOnBoard(activeCard.id)}
              title="切换回白板视图并定位该卡片"
            >
              <LayoutGrid size={13} />
              <span>在白板中定位</span>
            </button>
          )}
        </div>

        {activeFilePath && editor ? (
          <>
            {/* Formatting & quick link toolbar */}
            <div className="editor-toolbar">
              <button
                type="button"
                className={`tb-btn ${editor.isActive('heading', { level: 1 }) ? 'is-active' : ''}`}
                onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
                title="一级标题"
              >
                <Heading1 size={15} />
              </button>
              <button
                type="button"
                className={`tb-btn ${editor.isActive('heading', { level: 2 }) ? 'is-active' : ''}`}
                onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
                title="二级标题"
              >
                <Heading2 size={15} />
              </button>
              <div className="tb-divider" />
              <button
                type="button"
                className={`tb-btn ${editor.isActive('bold') ? 'is-active' : ''}`}
                onClick={() => editor.chain().focus().toggleBold().run()}
                title="加粗"
              >
                <Bold size={15} />
              </button>
              <button
                type="button"
                className={`tb-btn ${editor.isActive('italic') ? 'is-active' : ''}`}
                onClick={() => editor.chain().focus().toggleItalic().run()}
                title="斜体"
              >
                <Italic size={15} />
              </button>
              <button
                type="button"
                className={`tb-btn ${editor.isActive('code') ? 'is-active' : ''}`}
                onClick={() => editor.chain().focus().toggleCode().run()}
                title="行内代码"
              >
                <Code size={15} />
              </button>
              <button
                type="button"
                className={`tb-btn ${editor.isActive('blockquote') ? 'is-active' : ''}`}
                onClick={() => editor.chain().focus().toggleBlockquote().run()}
                title="引用块"
              >
                <Quote size={15} />
              </button>
              <button
                type="button"
                className={`tb-btn ${editor.isActive('bulletList') ? 'is-active' : ''}`}
                onClick={() => editor.chain().focus().toggleBulletList().run()}
                title="无序列表"
              >
                <List size={15} />
              </button>
              <button
                type="button"
                className={`tb-btn ${editor.isActive('orderedList') ? 'is-active' : ''}`}
                onClick={() => editor.chain().focus().toggleOrderedList().run()}
                title="有序列表"
              >
                <ListOrdered size={15} />
              </button>

              <div className="tb-spacer" />

              {selectionCoords && (
                <button
                  type="button"
                  className="tb-link-btn"
                  onClick={() => openNewLinkPrompt(selectionCoords.range)}
                >
                  <Link2 size={14} />
                  <span>选中文本新建关联卡片</span>
                </button>
              )}
            </div>

            <div className="editor-content-area">
              <div
                className="editor-scroll-pane"
                onClick={handleEditorClick}
                onContextMenu={handleEditorContextMenu}
                onScroll={() => setSelectionCoords(null)}
              >
                <div className="editor-page-sheet">
                  <div className="editor-breadcrumb">{activeFilePath}</div>
                  <EditorContent editor={editor} />
                </div>
              </div>

              {/* Right Peek & Connections Panel */}
              <aside className="editor-links-panel">
                <div className="links-panel-section">
                  <div className="links-panel-heading">当前关联预览</div>
                  {peekedTargetCard ? (
                    <div className="peek-card">
                      <div className="peek-card-header">
                        <span className="peek-card-title">
                          {extractTitleFromMarkdown(
                            documents[peekedTargetCard.filePath] ?? '',
                            peekedTargetCard.filePath
                          )}
                        </span>
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={() => setPeekAnchorId(null)}
                          aria-label="收起预览"
                        >
                          <X size={13} />
                        </button>
                      </div>
                      <div className="peek-card-body markdown-prose">
                        {renderReadonlyCardMarkdown(documents[peekedTargetCard.filePath] ?? '', {
                          highlightedAnchorId: null
                        })}
                      </div>
                      <div className="peek-card-actions">
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          onClick={() => openFileInEditor(peekedTargetCard.filePath, false)}
                        >
                          <ArrowUpRight size={13} />
                          打开编辑
                        </button>
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          onClick={() => focusCardOnBoard(peekedTargetCard.id)}
                        >
                          <LayoutGrid size={13} />
                          在白板查看
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="links-empty-hint">
                      点击正文中的黄色关联划线文本，即可在此悬浮预览对应卡片内容。
                    </div>
                  )}
                </div>

                <div className="links-panel-section">
                  <div className="links-panel-heading">
                    由此文档连出 ({relatedEdges.outgoing.length})
                  </div>
                  {relatedEdges.outgoing.length === 0 ? (
                    <div className="links-empty-hint">选中段落文本右键即可新建关联卡片</div>
                  ) : (
                    <div className="links-list">
                      {relatedEdges.outgoing.map((edge) => {
                        const targetCard = board.cards[edge.target.cardId];
                        if (!targetCard) return null;
                        const targetTitle = extractTitleFromMarkdown(
                          documents[targetCard.filePath] ?? '',
                          targetCard.filePath
                        );
                        return (
                          <div key={edge.id} className="link-item-card">
                            <button
                              type="button"
                              className="link-item-main"
                              onClick={() => {
                                if (edge.source.anchorId) {
                                  setPeekAnchorId(edge.source.anchorId);
                                } else {
                                  openFileInEditor(targetCard.filePath, false);
                                }
                              }}
                            >
                              <Link2 size={13} />
                              <span>{targetTitle}</span>
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              title="打开此文档"
                              onClick={() => openFileInEditor(targetCard.filePath, false)}
                            >
                              <ArrowUpRight size={13} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="links-panel-section">
                  <div className="links-panel-heading">
                    被其他卡片关联 ({relatedEdges.incoming.length})
                  </div>
                  {relatedEdges.incoming.length === 0 ? (
                    <div className="links-empty-hint">暂无反向关联</div>
                  ) : (
                    <div className="links-list">
                      {relatedEdges.incoming.map((edge) => {
                        const sourceCard = board.cards[edge.source.cardId];
                        if (!sourceCard) return null;
                        const sourceTitle = extractTitleFromMarkdown(
                          documents[sourceCard.filePath] ?? '',
                          sourceCard.filePath
                        );
                        return (
                          <div key={edge.id} className="link-item-card">
                            <button
                              type="button"
                              className="link-item-main"
                              onClick={() => openFileInEditor(sourceCard.filePath, false)}
                            >
                              <FileText size={13} />
                              <span>{sourceTitle}</span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </aside>
            </div>
          </>
        ) : (
          <div className="editor-empty-state">
            <FileText size={32} />
            <p>从左侧文件浏览器选择一份 Markdown 文档开始编辑</p>
          </div>
        )}
      </div>

      {/* Floating bubble button when text is selected */}
      {selectionCoords && !contextMenu && (
        <div
          className="editor-selection-bubble"
          style={{ left: selectionCoords.x, top: selectionCoords.y }}
          onMouseDown={(e) => e.preventDefault()}
        >
          <button
            type="button"
            className="bubble-action-btn"
            onClick={() => openNewLinkPrompt(selectionCoords.range)}
          >
            <Link2 size={13} />
            <span>新建关联卡片</span>
          </button>
        </div>
      )}

      {/* Right-click context menu inside TipTap editor */}
      {contextMenu && (
        <div
          className="context-menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          {contextMenu.range ? (
            <button
              type="button"
              className="context-menu-item is-primary"
              onClick={() => {
                const r = contextMenu.range!;
                setContextMenu(null);
                openNewLinkPrompt(r);
              }}
            >
              <Link2 size={14} />
              <span>新建关联卡片</span>
            </button>
          ) : (
            <div className="context-menu-hint">
              {contextMenu.errorReason ?? '选中一段文本后右键可新建关联卡片'}
            </div>
          )}
        </div>
      )}

      {toast && <div className="toast-banner">{toast}</div>}

      <NewLinkedCardModal
        isOpen={pendingLinkRange !== null}
        defaultTitle={pendingLinkRange ? suggestTitleFromSelection(pendingLinkRange.text) : ''}
        excerpt={pendingLinkRange?.text ?? ''}
        onCancel={() => setPendingLinkRange(null)}
        onConfirm={handleConfirmCreateLinkedCard}
      />
    </div>
  );
};
