import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Handle, Position, useReactFlow, useUpdateNodeInternals, type Node, type NodeProps } from '@xyflow/react';
import { ExternalLink, FileText, Link2 } from 'lucide-react';
import type { CardDisplayMode, CardLayout } from '@shared/types';
import { useWorkspaceStore, type AnchorMeasure } from '@renderer/store/useWorkspaceStore';
import { renderReadonlyCardMarkdown } from '@renderer/utils/markdownRenderer';
import {
  extractTitleFromMarkdown,
  mapDomSelectionToMarkdownRange,
  type MappedMarkdownSelection
} from '@renderer/utils/markdownAnchors';

export interface MarkdownCardNodeData extends Record<string, unknown> {
  cardId: string;
  onRequestCreateLinkedCard: (payload: {
    sourceCardId: string;
    sourceFilePath: string;
    selection: MappedMarkdownSelection;
  }) => void;
  onToast: (message: string) => void;
}

export type MarkdownCardNodeType = Node<MarkdownCardNodeData, 'markdownCard'>;

const MODE_LABELS: Record<CardDisplayMode, string> = {
  small: '小',
  medium: '中',
  large: '大'
};

export const MarkdownCardNode: React.FC<NodeProps<MarkdownCardNodeType>> = ({
  id,
  data,
  selected
}) => {
  const card: CardLayout | undefined = useWorkspaceStore((s) => s.board.cards[data.cardId]);
  const markdown = useWorkspaceStore((s) =>
    card ? s.documents[card.filePath] ?? '' : ''
  );
  const edges = useWorkspaceStore((s) => s.board.edges);
  const highlightedAnchorId = useWorkspaceStore((s) => s.highlightedAnchorId);
  const focusedCardId = useWorkspaceStore((s) => s.focusedCardId);
  const setCardDisplayMode = useWorkspaceStore((s) => s.setCardDisplayMode);
  const updateCardLayout = useWorkspaceStore((s) => s.updateCardLayout);
  const openFileInEditor = useWorkspaceStore((s) => s.openFileInEditor);
  const setHighlightedAnchor = useWorkspaceStore((s) => s.setHighlightedAnchor);
  const setAnchorMeasuresForCard = useWorkspaceStore((s) => s.setAnchorMeasuresForCard);

  const { getZoom } = useReactFlow();
  const updateNodeInternals = useUpdateNodeInternals();

  const cardRef = useRef<HTMLDivElement>(null);
  const scrollBodyRef = useRef<HTMLDivElement>(null);
  const scrollRafRef = useRef<number | null>(null);

  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    selection: MappedMarkdownSelection | null;
    errorReason?: string;
  } | null>(null);

  const title = useMemo(
    () => (card ? extractTitleFromMarkdown(markdown, card.filePath) : ''),
    [markdown, card]
  );

  const linkCounts = useMemo(() => {
    if (!card) return { out: 0, in: 0 };
    let outCount = 0;
    let inCount = 0;
    for (const edge of edges) {
      if (edge.source.cardId === card.id) outCount += 1;
      if (edge.target.cardId === card.id) inCount += 1;
    }
    return { out: outCount, in: inCount };
  }, [edges, card]);

  const measureAnchors = useCallback(() => {
    if (!card || !cardRef.current) return;
    if (card.displayMode === 'small') {
      setAnchorMeasuresForCard(card.id, {});
      return;
    }

    const cardRect = cardRef.current.getBoundingClientRect();
    if (cardRect.width === 0 || cardRect.height === 0) return;

    const currentZoom = getZoom() || 1;
    const marks = cardRef.current.querySelectorAll<HTMLElement>('mark[data-anchor]');
    const nextMeasures: Record<string, AnchorMeasure> = {};

    const bodyEl = scrollBodyRef.current;
    const isMedium = card.displayMode === 'medium' && bodyEl !== null;
    const minY = isMedium ? bodyEl.offsetTop + 8 : 12;
    const maxY = isMedium
      ? bodyEl.offsetTop + bodyEl.clientHeight - 8
      : cardRef.current.offsetHeight - 10;

    marks.forEach((markEl) => {
      const anchorId = markEl.dataset.anchor;
      if (!anchorId) return;
      const markRect = markEl.getBoundingClientRect();
      const markCenterY = (markRect.top + markRect.height / 2 - cardRect.top) / currentZoom;

      if (isMedium) {
        if (markCenterY < minY) {
          nextMeasures[anchorId] = { localY: minY, clipped: 'above' };
        } else if (markCenterY > maxY) {
          nextMeasures[anchorId] = { localY: maxY, clipped: 'below' };
        } else {
          nextMeasures[anchorId] = { localY: markCenterY, clipped: 'none' };
        }
      } else {
        nextMeasures[anchorId] = { localY: markCenterY, clipped: 'none' };
      }
    });

    setAnchorMeasuresForCard(card.id, nextMeasures);
  }, [card, getZoom, setAnchorMeasuresForCard]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      updateNodeInternals(id);
      measureAnchors();
    });
    return () => cancelAnimationFrame(frame);
  }, [id, markdown, card?.displayMode, card?.mediumHeight, card?.width, updateNodeInternals, measureAnchors]);

  useEffect(() => {
    if (!cardRef.current) return;
    const observer = new ResizeObserver(() => {
      updateNodeInternals(id);
      measureAnchors();
    });
    observer.observe(cardRef.current);
    return () => observer.disconnect();
  }, [id, updateNodeInternals, measureAnchors]);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    window.addEventListener('mousedown', close);
    window.addEventListener('wheel', close, { passive: true });
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('wheel', close);
    };
  }, [contextMenu]);

  const handleScroll = () => {
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null;
      measureAnchors();
    });
  };

  const handleAnchorClick = useCallback(
    (anchorId: string) => {
      const targetEdge = edges.find(
        (e) => e.source.cardId === data.cardId && e.source.anchorId === anchorId
      );
      if (targetEdge) {
        const focus = useWorkspaceStore.getState().focusCardOnBoard;
        focus(targetEdge.target.cardId);
      }
    },
    [edges, data.cardId]
  );

  const renderedMarkdown = useMemo(
    () =>
      renderReadonlyCardMarkdown(markdown, {
        highlightedAnchorId,
        onAnchorClick: (anchorId) => handleAnchorClick(anchorId),
        onAnchorHover: (anchorId) => setHighlightedAnchor(anchorId)
      }),
    [markdown, highlightedAnchorId, handleAnchorClick, setHighlightedAnchor]
  );

  if (!card) return null;

  const handleBottomResizeStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    const startClientY = e.clientY;
    const currentBodyHeight =
      card.displayMode === 'small'
        ? 140
        : scrollBodyRef.current?.offsetHeight ?? card.mediumHeight;
    const currentZoom = getZoom() || 1;

    const onMove = (moveEvent: PointerEvent) => {
      const deltaY = (moveEvent.clientY - startClientY) / currentZoom;
      const nextHeight = Math.round(Math.max(100, Math.min(820, currentBodyHeight + deltaY)));
      updateCardLayout(card.id, {
        displayMode: 'medium',
        mediumHeight: nextHeight
      });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleRightResizeStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    const startClientX = e.clientX;
    const startWidth = card.width;
    const currentZoom = getZoom() || 1;

    const onMove = (moveEvent: PointerEvent) => {
      const deltaX = (moveEvent.clientX - startClientX) / currentZoom;
      const nextWidth = Math.round(Math.max(240, Math.min(720, startWidth + deltaX)));
      updateCardLayout(card.id, { width: nextWidth });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleBodyContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();

    const bodyEl = scrollBodyRef.current;
    const selection = window.getSelection();
    if (!bodyEl || !selection || selection.isCollapsed) {
      setContextMenu({
        x: e.clientX,
        y: e.clientY,
        selection: null
      });
      return;
    }

    const mapped = mapDomSelectionToMarkdownRange(selection, bodyEl);
    if (mapped.ok) {
      setContextMenu({
        x: e.clientX,
        y: e.clientY,
        selection: mapped.value
      });
    } else {
      setContextMenu({
        x: e.clientX,
        y: e.clientY,
        selection: null,
        errorReason: mapped.reason
      });
    }
  };

  const isHighlightedCard = selected || focusedCardId === card.id;
  const folderLabel = card.filePath.includes('/')
    ? card.filePath.slice(0, card.filePath.lastIndexOf('/'))
    : null;

  return (
    <div
      ref={cardRef}
      style={{ width: card.width }}
      className={`wb-card wb-card--${card.displayMode} ${isHighlightedCard ? 'is-selected' : ''}`}
    >
      {/* Hidden handles kept so React Flow tracks node bounds cleanly */}
      <Handle type="source" position={Position.Right} className="wb-hidden-handle" />
      <Handle type="target" position={Position.Left} className="wb-hidden-handle" />

      {/* Drag handle header */}
      <div
        className="wb-card-header"
        onDoubleClick={(e) => {
          e.stopPropagation();
          openFileInEditor(card.filePath, true);
        }}
        title="拖拽移动卡片；双击进入单文档编辑"
      >
        <div className="wb-card-title-wrap">
          <FileText size={14} className="wb-card-icon" />
          <div className="wb-card-title-text">
            <span className="wb-card-title">{title}</span>
            {folderLabel && card.displayMode !== 'small' && (
              <span className="wb-card-folder">{folderLabel}</span>
            )}
          </div>
        </div>

        <div className="wb-card-controls nodrag" onMouseDown={(e) => e.stopPropagation()}>
          {(linkCounts.out > 0 || linkCounts.in > 0) && (
            <span className="wb-link-badge" title={`连出 ${linkCounts.out} / 连入 ${linkCounts.in}`}>
              <Link2 size={11} />
              {linkCounts.out + linkCounts.in}
            </span>
          )}

          <div className="wb-mode-group" role="group" aria-label="卡片展示大小">
            {(['small', 'medium', 'large'] as CardDisplayMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                className={`wb-mode-btn ${card.displayMode === mode ? 'is-active' : ''}`}
                onClick={() => setCardDisplayMode(card.id, mode)}
                title={
                  mode === 'small'
                    ? '小：只显示标题'
                    : mode === 'medium'
                      ? '中：固定高度可滚动'
                      : '大：完整展示文档'
                }
              >
                {MODE_LABELS[mode]}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="wb-edit-btn"
            onClick={() => openFileInEditor(card.filePath, true)}
            title="在单文档编辑器中打开"
          >
            <ExternalLink size={12} />
          </button>
        </div>
      </div>

      {/* Card body (Medium = fixed height scrollable, Large = full auto height) */}
      {card.displayMode !== 'small' && (
        <div
          ref={scrollBodyRef}
          onScroll={handleScroll}
          onContextMenu={handleBodyContextMenu}
          style={
            card.displayMode === 'medium'
              ? { height: card.mediumHeight, overflowY: 'auto' }
              : { height: 'auto', overflowY: 'visible' }
          }
          className={`wb-card-body nodrag ${card.displayMode === 'medium' ? 'nowheel is-medium' : 'is-large'}`}
        >
          <div className="markdown-prose">{renderedMarkdown}</div>
        </div>
      )}

      {/* Draggable bottom edge to set/adjust medium fixed height */}
      <div
        className="wb-resize-bottom nodrag"
        onPointerDown={handleBottomResizeStart}
        title="拖拽底边设定固定高度（切换为中尺寸可滚动卡片）"
      >
        <span className="wb-resize-pill" />
      </div>

      {/* Draggable right edge to adjust card width */}
      <div
        className="wb-resize-right nodrag"
        onPointerDown={handleRightResizeStart}
        title="拖拽调整卡片宽度"
      />

      {/* Context menu rendered via portal to avoid CSS transform breaking position: fixed */}
      {contextMenu &&
        createPortal(
          <div
            className="context-menu"
            style={{
              left: Math.min(contextMenu.x, window.innerWidth - 220),
              top: Math.min(contextMenu.y, window.innerHeight - 130)
            }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            {contextMenu.selection ? (
              <button
                type="button"
                className="context-menu-item is-primary"
                onClick={() => {
                  const sel = contextMenu.selection!;
                  setContextMenu(null);
                  window.getSelection()?.removeAllRanges();
                  data.onRequestCreateLinkedCard({
                    sourceCardId: card.id,
                    sourceFilePath: card.filePath,
                    selection: sel
                  });
                }}
              >
                <Link2 size={14} />
                <span>新建关联卡片</span>
              </button>
            ) : contextMenu.errorReason ? (
              <div className="context-menu-hint">{contextMenu.errorReason}</div>
            ) : (
              <div className="context-menu-hint">选中段落内文字后右键可新建关联卡片</div>
            )}
            <div className="context-menu-divider" />
            <button
              type="button"
              className="context-menu-item"
              onClick={() => {
                setContextMenu(null);
                openFileInEditor(card.filePath, true);
              }}
            >
              <ExternalLink size={14} />
              <span>在单文档视图中编辑</span>
            </button>
          </div>,
          document.body
        )}
    </div>
  );
};
