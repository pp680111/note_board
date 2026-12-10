import React from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  Position,
  useInternalNode,
  type Edge,
  type EdgeProps
} from '@xyflow/react';
import { useWorkspaceStore } from '@renderer/store/useWorkspaceStore';

export interface AnchorEdgeData extends Record<string, unknown> {
  anchorId: string | null;
}

export type AnchorEdgeType = Edge<AnchorEdgeData, 'anchorEdge'>;

export const AnchorEdge: React.FC<EdgeProps<AnchorEdgeType>> = ({
  id,
  source,
  target,
  data,
  selected
}) => {
  const sourceInternal = useInternalNode(source);
  const targetInternal = useInternalNode(target);

  const sourceCard = useWorkspaceStore((s) => s.board.cards[source]);
  const targetCard = useWorkspaceStore((s) => s.board.cards[target]);
  const anchorId = data?.anchorId ?? null;
  const measure = useWorkspaceStore((s) =>
    anchorId ? s.anchorMeasures[source]?.[anchorId] : undefined
  );
  const highlightedAnchorId = useWorkspaceStore((s) => s.highlightedAnchorId);
  const highlightedEdgeId = useWorkspaceStore((s) => s.highlightedEdgeId);
  const setHighlightedAnchor = useWorkspaceStore((s) => s.setHighlightedAnchor);
  const setHighlightedEdge = useWorkspaceStore((s) => s.setHighlightedEdge);

  if (!sourceInternal || !targetInternal) {
    return null;
  }

  const sw = sourceInternal.measured?.width ?? sourceCard?.width ?? 340;
  const sh = sourceInternal.measured?.height ?? 180;
  const tw = targetInternal.measured?.width ?? targetCard?.width ?? 340;
  const th = targetInternal.measured?.height ?? 180;

  const sxPos = sourceInternal.internals.positionAbsolute.x;
  const syPos = sourceInternal.internals.positionAbsolute.y;
  const txPos = targetInternal.internals.positionAbsolute.x;
  const tyPos = targetInternal.internals.positionAbsolute.y;

  let sourceX: number;
  let targetX: number;
  let sourcePosition: Position;
  let targetPosition: Position;

  if (txPos >= sxPos + sw - 20) {
    sourceX = sxPos + sw;
    sourcePosition = Position.Right;
    targetX = txPos;
    targetPosition = Position.Left;
  } else if (sxPos >= txPos + tw - 20) {
    sourceX = sxPos;
    sourcePosition = Position.Left;
    targetX = txPos + tw;
    targetPosition = Position.Right;
  } else {
    sourceX = sxPos + sw;
    sourcePosition = Position.Right;
    targetX = txPos + tw;
    targetPosition = Position.Right;
  }

  let sourceY: number;
  let clipped: 'none' | 'above' | 'below' = 'none';

  if (sourceCard?.displayMode === 'small') {
    sourceY = syPos + Math.min(22, sh / 2);
  } else if (measure) {
    sourceY = syPos + Math.max(12, Math.min(sh - 8, measure.localY));
    clipped = measure.clipped;
  } else {
    sourceY = syPos + Math.min(44, sh / 2);
  }

  const targetY =
    tyPos + (targetCard?.displayMode === 'small' ? Math.min(22, th / 2) : Math.min(44, th / 2));

  const [edgePath] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    curvature: 0.35
  });

  const isActive =
    selected ||
    highlightedEdgeId === id ||
    (anchorId !== null && highlightedAnchorId === anchorId);

  const isOrphaned = anchorId === null;
  const strokeColor = isActive ? '#2563eb' : isOrphaned ? '#94a3b8' : '#6366f1';

  return (
    <g
      onMouseEnter={() => {
        setHighlightedEdge(id);
        if (anchorId) setHighlightedAnchor(anchorId);
      }}
      onMouseLeave={() => {
        setHighlightedEdge(null);
        setHighlightedAnchor(null);
      }}
    >
      <BaseEdge
        id={id}
        path={edgePath}
        interactionWidth={18}
        style={{
          stroke: strokeColor,
          strokeWidth: isActive ? 2.6 : 1.8,
          strokeDasharray: isOrphaned ? '5 4' : undefined,
          transition: 'stroke 120ms ease, stroke-width 120ms ease'
        }}
      />

      {/* Anchor source marker dot */}
      <circle
        cx={sourceX}
        cy={sourceY}
        r={isActive ? 5.5 : 4.2}
        fill={clipped !== 'none' ? '#f59e0b' : strokeColor}
        stroke="#ffffff"
        strokeWidth={1.6}
      />

      {/* Target arrival dot */}
      <circle
        cx={targetX}
        cy={targetY}
        r={isActive ? 4.8 : 3.6}
        fill="#ffffff"
        stroke={strokeColor}
        strokeWidth={2}
      />

      {clipped !== 'none' && (
        <EdgeLabelRenderer>
          <div
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${sourceX + (sourcePosition === Position.Right ? 10 : -10)}px, ${sourceY}px)`,
              pointerEvents: 'none'
            }}
            className="edge-clip-indicator"
            title={clipped === 'above' ? '关联文本位于上方滚动区外' : '关联文本位于下方滚动区外'}
          >
            {clipped === 'above' ? '↑' : '↓'}
          </div>
        </EdgeLabelRenderer>
      )}
    </g>
  );
};
