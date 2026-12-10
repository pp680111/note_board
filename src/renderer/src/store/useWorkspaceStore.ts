import { create } from 'zustand';
import type {
  BoardData,
  BoardEdge,
  BoardViewport,
  CardDisplayMode,
  CardLayout,
  FileTreeNode,
  WorkspaceData
} from '@shared/types';
import {
  buildLinkedCardMarkdown,
  createUniqueFilePath,
  extractAnchorIds,
  generateCardId,
  generateEdgeId
} from '@renderer/utils/markdownAnchors';

export type ViewMode = 'board' | 'editor';

export interface AnchorMeasure {
  /** Y offset relative to the card's top border in React Flow node coordinates */
  localY: number;
  clipped: 'none' | 'above' | 'below';
}

export interface CreateLinkedCardArgs {
  sourceCardId: string;
  sourceFilePath: string;
  anchorId: string;
  updatedSourceMarkdown: string;
  newTitle: string;
  excerpt: string;
}

interface WorkspaceStore {
  rootPath: string | null;
  tree: FileTreeNode[];
  documents: Record<string, string>;
  board: BoardData;
  isLoading: boolean;
  errorMessage: string | null;

  viewMode: ViewMode;
  openTabs: string[];
  activeFilePath: string | null;

  focusedCardId: string | null;
  pendingPanToCardId: string | null;
  highlightedAnchorId: string | null;
  highlightedEdgeId: string | null;
  anchorMeasures: Record<string, Record<string, AnchorMeasure>>;

  initApp: () => Promise<void>;
  openWorkspaceDialog: () => Promise<void>;
  openSampleWorkspace: () => Promise<void>;
  reloadWorkspace: () => Promise<void>;
  setErrorMessage: (msg: string | null) => void;

  setViewMode: (mode: ViewMode) => void;
  openFileInEditor: (filePath: string, switchToEditor?: boolean) => void;
  closeTab: (filePath: string) => void;
  focusCardOnBoard: (cardId: string) => void;
  clearPendingPan: () => void;

  setHighlightedAnchor: (anchorId: string | null) => void;
  setHighlightedEdge: (edgeId: string | null) => void;
  setAnchorMeasuresForCard: (cardId: string, measures: Record<string, AnchorMeasure>) => void;

  updateDocumentContent: (filePath: string, content: string, immediate?: boolean) => Promise<void>;
  updateCardLayout: (cardId: string, patch: Partial<CardLayout>) => void;
  setCardDisplayMode: (cardId: string, mode: CardDisplayMode) => void;
  setViewport: (viewport: BoardViewport) => void;

  createLinkedCard: (args: CreateLinkedCardArgs) => Promise<{ cardId: string; filePath: string }>;
  createNewMarkdownFile: (parentDirRelPath: string, fileName: string) => Promise<string | null>;
  createNewFolder: (parentDirRelPath: string, folderName: string) => Promise<void>;
  renameEntry: (oldRelPath: string, newName: string) => Promise<void>;
  deleteEntry: (relPath: string) => Promise<void>;
  deleteEdge: (edgeId: string) => void;
}

const emptyBoard = (): BoardData => ({
  version: 1,
  viewport: { x: 80, y: 80, zoom: 0.9 },
  cards: {},
  edges: []
});

let boardSaveTimer: ReturnType<typeof setTimeout> | null = null;
const fileSaveTimers = new Map<string, ReturnType<typeof setTimeout>>();

function scheduleBoardSave(rootPath: string | null, getBoard: () => BoardData): void {
  if (!rootPath) return;
  if (boardSaveTimer) clearTimeout(boardSaveTimer);
  boardSaveTimer = setTimeout(() => {
    window.electronAPI.saveBoard(rootPath, getBoard()).catch(console.error);
  }, 280);
}

function getCardByFilePath(board: BoardData, filePath: string): CardLayout | undefined {
  return Object.values(board.cards).find((c) => c.filePath === filePath);
}

function findNonOverlappingPosition(
  sourceCard: CardLayout,
  allCards: Record<string, CardLayout>
): { x: number; y: number } {
  const gapX = 90;
  const candidateX = sourceCard.x + sourceCard.width + gapX;
  let candidateY = sourceCard.y;

  const others = Object.values(allCards);
  for (let attempt = 0; attempt < 16; attempt += 1) {
    const collides = others.some((c) => {
      const xOverlap = Math.abs(c.x - candidateX) < 300;
      const yOverlap = Math.abs(c.y - candidateY) < 200;
      return xOverlap && yOverlap;
    });
    if (!collides) {
      return { x: candidateX, y: candidateY };
    }
    candidateY += 230;
  }
  return { x: candidateX, y: sourceCard.y };
}

function applyWorkspaceData(
  data: WorkspaceData,
  prevActiveFile: string | null,
  prevTabs: string[]
): Partial<WorkspaceStore> {
  const validTabs = prevTabs.filter((p) => Object.prototype.hasOwnProperty.call(data.documents, p));
  const firstFile = Object.keys(data.documents)[0] ?? null;
  const activeFilePath =
    prevActiveFile && Object.prototype.hasOwnProperty.call(data.documents, prevActiveFile)
      ? prevActiveFile
      : validTabs[0] ?? firstFile;

  const openTabs =
    validTabs.length > 0 ? validTabs : activeFilePath ? [activeFilePath] : [];

  return {
    rootPath: data.rootPath,
    tree: data.tree,
    documents: data.documents,
    board: data.board,
    openTabs,
    activeFilePath,
    isLoading: false,
    errorMessage: null
  };
}

export const useWorkspaceStore = create<WorkspaceStore>((set, get) => ({
  rootPath: null,
  tree: [],
  documents: {},
  board: emptyBoard(),
  isLoading: true,
  errorMessage: null,

  viewMode: 'board',
  openTabs: [],
  activeFilePath: null,

  focusedCardId: null,
  pendingPanToCardId: null,
  highlightedAnchorId: null,
  highlightedEdgeId: null,
  anchorMeasures: {},

  setErrorMessage: (msg) => set({ errorMessage: msg }),

  initApp: async () => {
    set({ isLoading: true });
    try {
      const last = await window.electronAPI.getLastWorkspace();
      const data = last
        ? await window.electronAPI.loadWorkspace(last)
        : await window.electronAPI.openSampleWorkspace();
      set((state) => applyWorkspaceData(data, state.activeFilePath, state.openTabs));
    } catch (err) {
      console.error(err);
      const fallback = await window.electronAPI.openSampleWorkspace();
      set((state) => applyWorkspaceData(fallback, state.activeFilePath, state.openTabs));
    }
  },

  openWorkspaceDialog: async () => {
    try {
      const data = await window.electronAPI.openWorkspaceDialog();
      if (!data) return;
      set({
        ...applyWorkspaceData(data, null, []),
        viewMode: 'board',
        focusedCardId: null,
        anchorMeasures: {}
      });
    } catch (err) {
      set({ errorMessage: (err as Error).message });
    }
  },

  openSampleWorkspace: async () => {
    try {
      const data = await window.electronAPI.openSampleWorkspace();
      set({
        ...applyWorkspaceData(data, null, []),
        viewMode: 'board',
        focusedCardId: null,
        anchorMeasures: {}
      });
    } catch (err) {
      set({ errorMessage: (err as Error).message });
    }
  },

  reloadWorkspace: async () => {
    const { rootPath, activeFilePath, openTabs } = get();
    if (!rootPath) return;
    const data = await window.electronAPI.loadWorkspace(rootPath);
    set(applyWorkspaceData(data, activeFilePath, openTabs));
  },

  setViewMode: (mode) => set({ viewMode: mode }),

  openFileInEditor: (filePath, switchToEditor = true) => {
    set((state) => {
      const openTabs = state.openTabs.includes(filePath)
        ? state.openTabs
        : [...state.openTabs, filePath];
      return {
        openTabs,
        activeFilePath: filePath,
        viewMode: switchToEditor ? 'editor' : state.viewMode
      };
    });
  },

  closeTab: (filePath) => {
    set((state) => {
      const nextTabs = state.openTabs.filter((t) => t !== filePath);
      let nextActive = state.activeFilePath;
      if (nextActive === filePath) {
        const closedIdx = state.openTabs.indexOf(filePath);
        nextActive = nextTabs[Math.min(closedIdx, nextTabs.length - 1)] ?? null;
      }
      return {
        openTabs: nextTabs,
        activeFilePath: nextActive
      };
    });
  },

  focusCardOnBoard: (cardId) => {
    set({
      viewMode: 'board',
      focusedCardId: cardId,
      pendingPanToCardId: cardId
    });
  },

  clearPendingPan: () => set({ pendingPanToCardId: null }),

  setHighlightedAnchor: (anchorId) => set({ highlightedAnchorId: anchorId }),
  setHighlightedEdge: (edgeId) => set({ highlightedEdgeId: edgeId }),

  setAnchorMeasuresForCard: (cardId, measures) => {
    set((state) => {
      const prev = state.anchorMeasures[cardId];
      if (prev) {
        const prevKeys = Object.keys(prev);
        const nextKeys = Object.keys(measures);
        if (
          prevKeys.length === nextKeys.length &&
          nextKeys.every(
            (k) =>
              prev[k] &&
              Math.abs(prev[k].localY - measures[k].localY) < 0.5 &&
              prev[k].clipped === measures[k].clipped
          )
        ) {
          return state;
        }
      }
      return {
        anchorMeasures: {
          ...state.anchorMeasures,
          [cardId]: measures
        }
      };
    });
  },

  updateDocumentContent: async (filePath, content, immediate = false) => {
    const { rootPath, board } = get();
    if (!rootPath) return;

    // Detect deleted anchor marks on this file and degrade orphaned edges gracefully
    const card = getCardByFilePath(board, filePath);
    let nextBoard = board;
    let boardDirty = false;
    if (card) {
      const survivingAnchors = extractAnchorIds(content);
      const nextEdges = board.edges.map((edge) => {
        if (
          edge.source.cardId === card.id &&
          edge.source.anchorId &&
          !survivingAnchors.has(edge.source.anchorId)
        ) {
          boardDirty = true;
          return {
            ...edge,
            source: { ...edge.source, anchorId: null }
          };
        }
        return edge;
      });
      if (boardDirty) {
        nextBoard = { ...board, edges: nextEdges };
      }
    }

    set((state) => ({
      documents: {
        ...state.documents,
        [filePath]: content
      },
      board: boardDirty ? nextBoard : state.board
    }));

    if (boardDirty) {
      scheduleBoardSave(rootPath, () => get().board);
    }

    const existingTimer = fileSaveTimers.get(filePath);
    if (existingTimer) clearTimeout(existingTimer);

    if (immediate) {
      await window.electronAPI.writeMarkdownFile(rootPath, filePath, content);
    } else {
      const timer = setTimeout(() => {
        window.electronAPI.writeMarkdownFile(rootPath, filePath, content).catch(console.error);
      }, 280);
      fileSaveTimers.set(filePath, timer);
    }
  },

  updateCardLayout: (cardId, patch) => {
    const { rootPath } = get();
    set((state) => {
      const existing = state.board.cards[cardId];
      if (!existing) return state;
      return {
        board: {
          ...state.board,
          cards: {
            ...state.board.cards,
            [cardId]: { ...existing, ...patch }
          }
        }
      };
    });
    scheduleBoardSave(rootPath, () => get().board);
  },

  setCardDisplayMode: (cardId, mode) => {
    get().updateCardLayout(cardId, { displayMode: mode });
  },

  setViewport: (viewport) => {
    const { rootPath } = get();
    set((state) => ({
      board: {
        ...state.board,
        viewport
      }
    }));
    scheduleBoardSave(rootPath, () => get().board);
  },

  createLinkedCard: async ({
    sourceCardId,
    sourceFilePath,
    anchorId,
    updatedSourceMarkdown,
    newTitle,
    excerpt
  }) => {
    const { rootPath, board, documents } = get();
    if (!rootPath) throw new Error('Workspace not loaded');

    const sourceCard = board.cards[sourceCardId];
    if (!sourceCard) throw new Error('Source card not found');

    const dirParts = sourceFilePath.split('/');
    dirParts.pop();
    const dirRelPath = dirParts.join('/');

    const newFilePath = createUniqueFilePath(dirRelPath, newTitle, documents);
    const newContent = buildLinkedCardMarkdown(newTitle, excerpt);
    const newCardId = generateCardId();
    const pos = findNonOverlappingPosition(sourceCard, board.cards);

    const newCard: CardLayout = {
      id: newCardId,
      filePath: newFilePath,
      x: pos.x,
      y: pos.y,
      width: 340,
      displayMode: 'medium',
      mediumHeight: 220
    };

    const newEdge: BoardEdge = {
      id: generateEdgeId(),
      source: { cardId: sourceCardId, anchorId },
      target: { cardId: newCardId, anchorId: null }
    };

    const nextBoard: BoardData = {
      ...board,
      cards: {
        ...board.cards,
        [newCardId]: newCard
      },
      edges: [...board.edges, newEdge]
    };

    // Persist both markdown files and board layout
    await window.electronAPI.writeMarkdownFile(rootPath, sourceFilePath, updatedSourceMarkdown);
    await window.electronAPI.createMarkdownFile(rootPath, newFilePath, newContent);
    await window.electronAPI.saveBoard(rootPath, nextBoard);

    const refreshed = await window.electronAPI.loadWorkspace(rootPath);
    set((state) => ({
      ...applyWorkspaceData(refreshed, state.activeFilePath, state.openTabs),
      focusedCardId: newCardId,
      highlightedAnchorId: anchorId,
      highlightedEdgeId: newEdge.id
    }));

    return { cardId: newCardId, filePath: newFilePath };
  },

  createNewMarkdownFile: async (parentDirRelPath, fileName) => {
    const { rootPath, documents } = get();
    if (!rootPath) return null;

    const cleanName = fileName.replace(/\.md$/i, '').trim() || '新建笔记';
    const relPath = createUniqueFilePath(parentDirRelPath, cleanName, documents);
    const initialContent = `# ${cleanName}\n\n`;
    await window.electronAPI.createMarkdownFile(rootPath, relPath, initialContent);

    const refreshed = await window.electronAPI.loadWorkspace(rootPath);
    set((state) => ({
      ...applyWorkspaceData(refreshed, relPath, [
        ...state.openTabs,
        relPath
      ])
    }));
    return relPath;
  },

  createNewFolder: async (parentDirRelPath, folderName) => {
    const { rootPath } = get();
    if (!rootPath) return;
    const clean = folderName.trim();
    if (!clean) return;
    const relPath = parentDirRelPath ? `${parentDirRelPath}/${clean}` : clean;
    await window.electronAPI.createFolder(rootPath, relPath);
    await get().reloadWorkspace();
  },

  renameEntry: async (oldRelPath, newName) => {
    const { rootPath, board, openTabs, activeFilePath } = get();
    if (!rootPath) return;

    const parts = oldRelPath.split('/');
    const oldName = parts.pop() ?? '';
    const parentDir = parts.join('/');
    const isMd = oldName.toLowerCase().endsWith('.md');
    const cleanNewName = isMd && !newName.toLowerCase().endsWith('.md') ? `${newName}.md` : newName;
    const newRelPath = parentDir ? `${parentDir}/${cleanNewName}` : cleanNewName;
    if (newRelPath === oldRelPath) return;

    await window.electronAPI.renameEntry(rootPath, oldRelPath, newRelPath);

    // Update card filePath references in board.json (supports both single file & folder prefix rename)
    const updatedCards: Record<string, CardLayout> = {};
    for (const [id, card] of Object.entries(board.cards)) {
      if (card.filePath === oldRelPath) {
        updatedCards[id] = { ...card, filePath: newRelPath };
      } else if (card.filePath.startsWith(`${oldRelPath}/`)) {
        updatedCards[id] = {
          ...card,
          filePath: `${newRelPath}${card.filePath.slice(oldRelPath.length)}`
        };
      } else {
        updatedCards[id] = card;
      }
    }

    const nextBoard: BoardData = { ...board, cards: updatedCards };
    await window.electronAPI.saveBoard(rootPath, nextBoard);

    const nextTabs = openTabs.map((t) =>
      t === oldRelPath
        ? newRelPath
        : t.startsWith(`${oldRelPath}/`)
          ? `${newRelPath}${t.slice(oldRelPath.length)}`
          : t
    );
    const nextActive =
      activeFilePath === oldRelPath
        ? newRelPath
        : activeFilePath?.startsWith(`${oldRelPath}/`)
          ? `${newRelPath}${activeFilePath.slice(oldRelPath.length)}`
          : activeFilePath;

    const refreshed = await window.electronAPI.loadWorkspace(rootPath);
    set({
      ...applyWorkspaceData(refreshed, nextActive ?? null, nextTabs)
    });
  },

  deleteEntry: async (relPath) => {
    const { rootPath } = get();
    if (!rootPath) return;
    await window.electronAPI.deleteEntry(rootPath, relPath);
    await get().reloadWorkspace();
  },

  deleteEdge: (edgeId) => {
    const { rootPath } = get();
    set((state) => ({
      board: {
        ...state.board,
        edges: state.board.edges.filter((e) => e.id !== edgeId)
      }
    }));
    scheduleBoardSave(rootPath, () => get().board);
  }
}));
