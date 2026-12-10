import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type EdgeChangeset,
  type NodeChangeset,
  type Viewport
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useWorkspaceStore } from '@renderer/store/useWorkspaceStore';
import {
  generateAnchorId,
  insertAnchorInMarkdown,
  suggestTitleFromSelection,
  type MappedMarkdownSelection
} from '@renderer/utils/markdownAnchors';
import { MarkdownCardNode, type MarkdownCardNodeType } from './MarkdownCardNode';
import { AnchorEdge, type AnchorEdgeType } from './AnchorEdge';
import { NewLinkedCardModal } from '../NewLinkedCardModal';

const nodeTypes = {
  markdownCard: MarkdownCardNode
};

const edgeTypes = {
  anchorEdge: AnchorEdge
};

interface PendingLinkCreation {
  sourceCardId: string;
  sourceFilePath: string;
  selection: MappedMarkdownSelection;
}

const WhiteboardCanvasInner: React.FC = () => {
  const board = useWorkspaceStore((s) => s.board);
  const documents = useWorkspaceStore((s) => s.documents);
  const pendingPanToCardId = useWorkspaceStore((s) => s.pendingPanToCardId);
  const clearPendingPan = useWorkspaceStore((s) => s.clearPendingPan);
  const updateCardLayout = useWorkspaceStore((s) => s.updateCardLayout);
  const setViewport = useWorkspaceStore((s) => s.setViewport);
  const createLinkedCard = useWorkspaceStore((s) => s.createLinkedCard);
  const deleteEdge = useWorkspaceStore((s) => s.deleteEdge);

  const { setCenter, getZoom } = useReactFlow();

  const [pendingLink, setPendingLink] = useState<PendingLinkCreation | null>(null);
  const [selectedNodeIds, setSelectedNodeIds] = useState<Record<string, boolean>>({});
  const [selectedEdgeIds, setSelectedEdgeIds] = useState<Record<string, boolean>>({});
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 2600);
  }, []);

  // Pan smoothly to a card when jumping from single-document editor view
  useEffect(() => {
    if (!pendingPanToCardId) return;
    const card = board.cards[pendingPanToCardId];
    if (card) {
      const targetZoom = Math.max(0.85, Math.min(1.15, getZoom() || 0.95));
      setCenter(card.x + card.width / 2, card.y + 110, {
        zoom: targetZoom,
        duration: 380
      });
    }
    clearPendingPan();
  }, [pendingPanToCardId, board.cards, clearPendingPan, setCenter, getZoom]);

  const nodes: MarkdownCardNodeType[] = useMemo(() => {
    return Object.values(board.cards).map((card) => ({
      id: card.id,
      type: 'markdownCard',
      position: { x: card.x, y: card.y },
      selected: Boolean(selectedNodeIds[card.id]),
      data: {
        cardId: card.id,
        onRequestCreateLinkedCard: (payload) => setPendingLink(payload),
        onToast: showToast
      },
      dragHandle: '.wb-card-header'
    }));
  }, [board.cards, selectedNodeIds, showToast]);

  const edges: AnchorEdgeType[] = useMemo(() => {
    return board.edges.map((edge) => ({
      id: edge.id,
      type: 'anchorEdge',
      source: edge.source.cardId,
      target: edge.target.cardId,
      selected: Boolean(selectedEdgeIds[edge.id]),
      data: {
        anchorId: edge.source.anchorId
      }
    }));
  }, [board.edges, selectedEdgeIds]);

  const handleNodesChange = useCallback(
    (changes: NodeChangeset<MarkdownCardNodeType>) => {
      for (const change of changes.getByType('position')) {
        if (change.position) {
          updateCardLayout(change.id, {
            x: Math.round(change.position.x),
            y: Math.round(change.position.y)
          });
        }
      }
      const selectChanges = changes.getByType('select');
      if (selectChanges.length > 0) {
        setSelectedNodeIds((prev) => {
          const next = { ...prev };
          for (const ch of selectChanges) {
            next[ch.id] = ch.selected;
          }
          return next;
        });
      }
    },
    [updateCardLayout]
  );

  const handleEdgesChange = useCallback((changes: EdgeChangeset<AnchorEdgeType>) => {
    const selectChanges = changes.getByType('select');
    if (selectChanges.length > 0) {
      setSelectedEdgeIds((prev) => {
        const next = { ...prev };
        for (const ch of selectChanges) {
          next[ch.id] = ch.selected;
        }
        return next;
      });
    }
  }, []);

  const handleEdgesDelete = useCallback(
    (deleted: AnchorEdgeType[]) => {
      for (const edge of deleted) {
        deleteEdge(edge.id);
      }
    },
    [deleteEdge]
  );

  const handleMoveEnd = useCallback(
    (_event: unknown, viewport: Viewport) => {
      setViewport({
        x: Math.round(viewport.x),
        y: Math.round(viewport.y),
        zoom: Number(viewport.zoom.toFixed(3))
      });
    },
    [setViewport]
  );

  const handleConfirmNewLinkedCard = async (title: string) => {
    if (!pendingLink) return;
    const currentMarkdown = documents[pendingLink.sourceFilePath] ?? '';
    const anchorId = generateAnchorId();
    const updatedSourceMarkdown = insertAnchorInMarkdown(
      currentMarkdown,
      pendingLink.selection.mdStart,
      pendingLink.selection.mdEnd,
      anchorId
    );

    if (!updatedSourceMarkdown) {
      showToast('无法将锚点写入源文档，请重新划词或进入单文档视图操作');
      setPendingLink(null);
      return;
    }

    await createLinkedCard({
      sourceCardId: pendingLink.sourceCardId,
      sourceFilePath: pendingLink.sourceFilePath,
      anchorId,
      updatedSourceMarkdown,
      newTitle: title,
      excerpt: pendingLink.selection.selectedText
    });

    setPendingLink(null);
    showToast(`已新建关联卡片「${title}」`);
  };

  return (
    <div className="whiteboard-container">
      <ReactFlow<MarkdownCardNodeType, AnchorEdgeType>
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        defaultViewport={board.viewport}
        onNodesChange={handleNodesChange}
        onEdgesChange={handleEdgesChange}
        onEdgesDelete={handleEdgesDelete}
        onMoveEnd={handleMoveEnd}
        minZoom={0.2}
        maxZoom={2}
        panOnScroll={false}
        zoomOnScroll={true}
        zoomOnDoubleClick={false}
        selectionOnDrag={false}
        deleteKeyCode={['Backspace', 'Delete']}
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1.2} color="#cbd5e1" />
        <Controls position="bottom-left" showInteractive={false} />
        <MiniMap
          position="bottom-right"
          pannable
          zoomable
          nodeColor="#cbd5e1"
          maskColor="rgba(241, 245, 249, 0.72)"
        />
      </ReactFlow>

      <div className="whiteboard-hint-bar">
        <span>只读画板视图：拖拽标题栏移动卡片 · 拖底边定高滚动 · 划词右键新建关联卡 · 双击标题进入编辑</span>
      </div>

      {toast && <div className="toast-banner">{toast}</div>}

      <NewLinkedCardModal
        isOpen={pendingLink !== null}
        defaultTitle={pendingLink ? suggestTitleFromSelection(pendingLink.selection.selectedText) : ''}
        excerpt={pendingLink?.selection.selectedText ?? ''}
        onCancel={() => setPendingLink(null)}
        onConfirm={handleConfirmNewLinkedCard}
      />
    </div>
  );
};

export const WhiteboardView: React.FC = () => (
  <ReactFlowProvider>
    <WhiteboardCanvasInner />
  </ReactFlowProvider>
);
