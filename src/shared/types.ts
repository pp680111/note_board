export type CardDisplayMode = 'small' | 'medium' | 'large';

export interface CardLayout {
  id: string;
  /** Relative POSIX path from the workspace root, e.g. "notes/architecture.md" */
  filePath: string;
  x: number;
  y: number;
  width: number;
  displayMode: CardDisplayMode;
  mediumHeight: number;
}

export interface EdgeEndpoint {
  cardId: string;
  /** Present on source when linked from a highlighted text span; null when targeting whole card */
  anchorId: string | null;
}

export interface BoardEdge {
  id: string;
  source: EdgeEndpoint;
  target: EdgeEndpoint;
}

export interface BoardViewport {
  x: number;
  y: number;
  zoom: number;
}

export interface BoardData {
  version: 1;
  viewport: BoardViewport;
  cards: Record<string, CardLayout>;
  edges: BoardEdge[];
}

export interface FileTreeNode {
  name: string;
  relPath: string;
  type: 'folder' | 'file';
  children?: FileTreeNode[];
}

export interface WorkspaceData {
  rootPath: string;
  tree: FileTreeNode[];
  documents: Record<string, string>;
  board: BoardData;
}

export interface ElectronAPI {
  openWorkspaceDialog: () => Promise<WorkspaceData | null>;
  openSampleWorkspace: () => Promise<WorkspaceData>;
  loadWorkspace: (rootPath: string) => Promise<WorkspaceData>;
  writeMarkdownFile: (rootPath: string, relPath: string, content: string) => Promise<void>;
  createMarkdownFile: (rootPath: string, relPath: string, content: string) => Promise<void>;
  createFolder: (rootPath: string, relPath: string) => Promise<void>;
  renameEntry: (rootPath: string, oldRelPath: string, newRelPath: string) => Promise<void>;
  deleteEntry: (rootPath: string, relPath: string) => Promise<void>;
  saveBoard: (rootPath: string, board: BoardData) => Promise<void>;
  getLastWorkspace: () => Promise<string | null>;
  openWorkspaceInExplorer: (rootPath: string) => Promise<void>;
  toggleFullScreen: () => Promise<boolean>;
  isFullScreen: () => Promise<boolean>;
}
