import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FilePlus,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Link2,
  Pencil,
  Search,
  Trash2
} from 'lucide-react';
import type { FileTreeNode } from '@shared/types';
import { useWorkspaceStore } from '@renderer/store/useWorkspaceStore';
import { extractTitleFromMarkdown } from '@renderer/utils/markdownAnchors';

export const FileExplorer: React.FC = () => {
  const tree = useWorkspaceStore((s) => s.tree);
  const documents = useWorkspaceStore((s) => s.documents);
  const board = useWorkspaceStore((s) => s.board);
  const activeFilePath = useWorkspaceStore((s) => s.activeFilePath);
  const openFileInEditor = useWorkspaceStore((s) => s.openFileInEditor);
  const createNewMarkdownFile = useWorkspaceStore((s) => s.createNewMarkdownFile);
  const createNewFolder = useWorkspaceStore((s) => s.createNewFolder);
  const renameEntry = useWorkspaceStore((s) => s.renameEntry);
  const deleteEntry = useWorkspaceStore((s) => s.deleteEntry);

  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});
  const [searchQuery, setSearchQuery] = useState('');
  const [creatingType, setCreatingType] = useState<'file' | 'folder' | null>(null);
  const [creatingParent, setCreatingParent] = useState('');
  const [creatingName, setCreatingName] = useState('');
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renamingValue, setRenamingValue] = useState('');

  const linkCountByFile = useMemo(() => {
    const map: Record<string, number> = {};
    for (const edge of board.edges) {
      const srcFile = board.cards[edge.source.cardId]?.filePath;
      const dstFile = board.cards[edge.target.cardId]?.filePath;
      if (srcFile) map[srcFile] = (map[srcFile] ?? 0) + 1;
      if (dstFile) map[dstFile] = (map[dstFile] ?? 0) + 1;
    }
    return map;
  }, [board]);

  const toggleFolder = (relPath: string) => {
    setExpandedFolders((prev) => ({
      ...prev,
      [relPath]: prev[relPath] === undefined ? false : !prev[relPath]
    }));
  };

  const isFolderOpen = (relPath: string) => expandedFolders[relPath] !== false;

  const startCreate = (type: 'file' | 'folder', parentRelPath = '') => {
    setCreatingType(type);
    setCreatingParent(parentRelPath);
    setCreatingName('');
    if (parentRelPath) {
      setExpandedFolders((prev) => ({ ...prev, [parentRelPath]: true }));
    }
  };

  const submitCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = creatingName.trim();
    if (!trimmed) {
      setCreatingType(null);
      return;
    }
    if (creatingType === 'file') {
      await createNewMarkdownFile(creatingParent, trimmed);
    } else if (creatingType === 'folder') {
      await createNewFolder(creatingParent, trimmed);
    }
    setCreatingType(null);
    setCreatingName('');
  };

  const submitRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingPath) return;
    const trimmed = renamingValue.trim();
    const target = renamingPath;
    setRenamingPath(null);
    if (trimmed) {
      await renameEntry(target, trimmed);
    }
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const matchesFilter = (node: FileTreeNode): boolean => {
    if (!normalizedQuery) return true;
    if (node.type === 'file') {
      const title = extractTitleFromMarkdown(documents[node.relPath] ?? '', node.relPath);
      return (
        node.name.toLowerCase().includes(normalizedQuery) ||
        title.toLowerCase().includes(normalizedQuery)
      );
    }
    return (node.children ?? []).some(matchesFilter);
  };

  const renderNodes = (nodes: FileTreeNode[], depth = 0): React.ReactNode => {
    return nodes.filter(matchesFilter).map((node) => {
      if (node.type === 'folder') {
        const open = normalizedQuery ? true : isFolderOpen(node.relPath);
        return (
          <div key={node.relPath}>
            <div
              className="tree-row tree-folder-row"
              style={{ paddingLeft: 10 + depth * 14 }}
              onClick={() => toggleFolder(node.relPath)}
            >
              <span className="tree-chevron">
                {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
              </span>
              {open ? <FolderOpen size={14} className="tree-folder-icon" /> : <Folder size={14} className="tree-folder-icon" />}
              {renamingPath === node.relPath ? (
                <form onSubmit={submitRename} className="tree-inline-form" onClick={(e) => e.stopPropagation()}>
                  <input
                    autoFocus
                    className="tree-inline-input"
                    value={renamingValue}
                    onChange={(e) => setRenamingValue(e.target.value)}
                    onBlur={submitRename}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') setRenamingPath(null);
                    }}
                  />
                </form>
              ) : (
                <span className="tree-label">{node.name}</span>
              )}

              <div className="tree-row-actions" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  className="tree-action-btn"
                  title="在此文件夹新建笔记"
                  onClick={() => startCreate('file', node.relPath)}
                >
                  <FilePlus size={12} />
                </button>
                <button
                  type="button"
                  className="tree-action-btn"
                  title="重命名文件夹"
                  onClick={() => {
                    setRenamingPath(node.relPath);
                    setRenamingValue(node.name);
                  }}
                >
                  <Pencil size={12} />
                </button>
                <button
                  type="button"
                  className="tree-action-btn is-danger"
                  title="删除文件夹"
                  onClick={() => {
                    if (window.confirm(`确定删除文件夹「${node.name}」及其内所有文件吗？`)) {
                      deleteEntry(node.relPath);
                    }
                  }}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>

            {open && (
              <div>
                {creatingType && creatingParent === node.relPath && (
                  <form
                    onSubmit={submitCreate}
                    className="tree-create-row"
                    style={{ paddingLeft: 24 + (depth + 1) * 14 }}
                  >
                    <input
                      autoFocus
                      className="tree-inline-input"
                      placeholder={creatingType === 'file' ? '输入文件名...' : '输入文件夹名...'}
                      value={creatingName}
                      onChange={(e) => setCreatingName(e.target.value)}
                      onBlur={submitCreate}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') setCreatingType(null);
                      }}
                    />
                  </form>
                )}
                {renderNodes(node.children ?? [], depth + 1)}
              </div>
            )}
          </div>
        );
      }

      const isActive = activeFilePath === node.relPath;
      const linkCount = linkCountByFile[node.relPath] ?? 0;
      const displayName = node.name.replace(/\.md$/i, '');

      return (
        <div
          key={node.relPath}
          className={`tree-row tree-file-row ${isActive ? 'is-active' : ''}`}
          style={{ paddingLeft: 26 + depth * 14 }}
          onClick={() => openFileInEditor(node.relPath, true)}
        >
          <FileText size={14} className="tree-file-icon" />
          {renamingPath === node.relPath ? (
            <form onSubmit={submitRename} className="tree-inline-form" onClick={(e) => e.stopPropagation()}>
              <input
                autoFocus
                className="tree-inline-input"
                value={renamingValue}
                onChange={(e) => setRenamingValue(e.target.value)}
                onBlur={submitRename}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setRenamingPath(null);
                }}
              />
            </form>
          ) : (
            <span className="tree-label" title={node.relPath}>
              {displayName}
            </span>
          )}

          {linkCount > 0 && (
            <span className="tree-link-count" title="关联连线数">
              <Link2 size={10} />
              {linkCount}
            </span>
          )}

          <div className="tree-row-actions" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="tree-action-btn"
              title="重命名"
              onClick={() => {
                setRenamingPath(node.relPath);
                setRenamingValue(displayName);
              }}
            >
              <Pencil size={12} />
            </button>
            <button
              type="button"
              className="tree-action-btn is-danger"
              title="删除文件"
              onClick={() => {
                if (window.confirm(`确定删除笔记「${node.name}」吗？相关连线也会一并移除。`)) {
                  deleteEntry(node.relPath);
                }
              }}
            >
              <Trash2 size={12} />
            </button>
          </div>
        </div>
      );
    });
  };

  return (
    <aside className="explorer-sidebar">
      <div className="explorer-header">
        <span className="explorer-title">资源管理器</span>
        <div className="explorer-header-actions">
          <button
            type="button"
            className="icon-btn"
            title="新建 Markdown 文档"
            onClick={() => startCreate('file', '')}
          >
            <FilePlus size={15} />
          </button>
          <button
            type="button"
            className="icon-btn"
            title="新建文件夹"
            onClick={() => startCreate('folder', '')}
          >
            <FolderPlus size={15} />
          </button>
        </div>
      </div>

      <div className="explorer-search">
        <Search size={13} className="explorer-search-icon" />
        <input
          type="text"
          className="explorer-search-input"
          placeholder="筛选笔记..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
      </div>

      <div className="explorer-tree">
        {creatingType && creatingParent === '' && (
          <form onSubmit={submitCreate} className="tree-create-row" style={{ paddingLeft: 18 }}>
            <input
              autoFocus
              className="tree-inline-input"
              placeholder={creatingType === 'file' ? '输入文件名...' : '输入文件夹名...'}
              value={creatingName}
              onChange={(e) => setCreatingName(e.target.value)}
              onBlur={submitCreate}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setCreatingType(null);
              }}
            />
          </form>
        )}
        {tree.length === 0 ? (
          <div className="explorer-empty">工作区暂无 Markdown 文档</div>
        ) : (
          renderNodes(tree)
        )}
      </div>
    </aside>
  );
};
