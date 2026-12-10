import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  Check,
  ChevronDown,
  ExternalLink,
  FileEdit,
  FilePlus,
  FolderOpen,
  LayoutGrid,
  Maximize2,
  Menu,
  Minimize2,
  RefreshCw
} from 'lucide-react';
import { useWorkspaceStore } from '@renderer/store/useWorkspaceStore';

interface MenuPosition {
  left: number;
  top: number;
}

export const AppMenu: React.FC = () => {
  const rootPath = useWorkspaceStore((s) => s.rootPath);
  const viewMode = useWorkspaceStore((s) => s.viewMode);
  const openWorkspaceDialog = useWorkspaceStore((s) => s.openWorkspaceDialog);
  const openSampleWorkspace = useWorkspaceStore((s) => s.openSampleWorkspace);
  const reloadWorkspace = useWorkspaceStore((s) => s.reloadWorkspace);
  const createNewMarkdownFile = useWorkspaceStore((s) => s.createNewMarkdownFile);
  const setViewMode = useWorkspaceStore((s) => s.setViewMode);
  const setErrorMessage = useWorkspaceStore((s) => s.setErrorMessage);

  const [isOpen, setIsOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<MenuPosition>({ left: 12, top: 52 });
  const [isFullScreen, setIsFullScreen] = useState(false);

  const triggerRef = useRef<HTMLButtonElement>(null);

  const updateMenuPosition = useCallback(() => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    setMenuPos({
      left: Math.max(8, Math.round(rect.left)),
      top: Math.round(rect.bottom + 6)
    });
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    updateMenuPosition();

    void window.electronAPI
      .isFullScreen()
      .then(setIsFullScreen)
      .catch(() => {});

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    const onBlur = () => setIsOpen(false);
    const onResize = () => updateMenuPosition();

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('blur', onBlur);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('resize', onResize);
    };
  }, [isOpen, updateMenuPosition]);

  const runAndClose = (action: () => void | Promise<void>) => {
    setIsOpen(false);
    Promise.resolve(action()).catch((err) => {
      setErrorMessage((err as Error).message);
    });
  };

  return (
    <div className="app-menu-wrapper">
      <button
        ref={triggerRef}
        type="button"
        className={`app-menu-trigger ${isOpen ? 'is-open' : ''}`}
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label="应用菜单"
        aria-expanded={isOpen}
        aria-haspopup="menu"
        title="应用菜单"
      >
        <Menu size={15} />
        <span>菜单</span>
        <ChevronDown size={12} className={`app-menu-chevron ${isOpen ? 'is-open' : ''}`} />
      </button>

      {isOpen &&
        createPortal(
          <>
            <div className="app-menu-backdrop" onMouseDown={() => setIsOpen(false)} />
            <div
              className="app-menu-dropdown"
              role="menu"
              aria-label="应用主菜单"
              style={{ left: menuPos.left, top: menuPos.top }}
            >
              <div className="app-menu-section-label">工作区与文件</div>

              <button
                type="button"
                role="menuitem"
                className="app-menu-item"
                onClick={() => runAndClose(() => openWorkspaceDialog())}
              >
                <FolderOpen size={14} className="app-menu-icon" />
                <span className="app-menu-label">打开本地文件夹...</span>
                <span className="app-menu-shortcut">Ctrl+O</span>
              </button>

              <button
                type="button"
                role="menuitem"
                className="app-menu-item"
                onClick={() => runAndClose(() => openSampleWorkspace())}
              >
                <BookOpen size={14} className="app-menu-icon" />
                <span className="app-menu-label">打开示例工作区</span>
              </button>

              <button
                type="button"
                role="menuitem"
                className="app-menu-item"
                disabled={!rootPath}
                onClick={() => runAndClose(() => reloadWorkspace())}
              >
                <RefreshCw size={14} className="app-menu-icon" />
                <span className="app-menu-label">从硬盘刷新工作区</span>
              </button>

              <button
                type="button"
                role="menuitem"
                className="app-menu-item"
                disabled={!rootPath}
                onClick={() =>
                  runAndClose(async () => {
                    const created = await createNewMarkdownFile('', '新建笔记');
                    if (created) {
                      setViewMode('editor');
                    }
                  })
                }
              >
                <FilePlus size={14} className="app-menu-icon" />
                <span className="app-menu-label">新建 Markdown 笔记</span>
              </button>

              <button
                type="button"
                role="menuitem"
                className="app-menu-item"
                disabled={!rootPath}
                onClick={() =>
                  runAndClose(async () => {
                    if (rootPath) {
                      await window.electronAPI.openWorkspaceInExplorer(rootPath);
                    }
                  })
                }
              >
                <ExternalLink size={14} className="app-menu-icon" />
                <span className="app-menu-label">在文件管理器中打开</span>
              </button>

              <div className="app-menu-divider" />
              <div className="app-menu-section-label">视图与显示</div>

              <button
                type="button"
                role="menuitemradio"
                aria-checked={viewMode === 'board'}
                className={`app-menu-item ${viewMode === 'board' ? 'is-active' : ''}`}
                onClick={() => runAndClose(() => setViewMode('board'))}
              >
                <LayoutGrid size={14} className="app-menu-icon" />
                <span className="app-menu-label">白板视图（只读）</span>
                <span className="app-menu-trailing">
                  {viewMode === 'board' ? <Check size={13} /> : <span className="app-menu-shortcut">Ctrl+E</span>}
                </span>
              </button>

              <button
                type="button"
                role="menuitemradio"
                aria-checked={viewMode === 'editor'}
                className={`app-menu-item ${viewMode === 'editor' ? 'is-active' : ''}`}
                onClick={() => runAndClose(() => setViewMode('editor'))}
              >
                <FileEdit size={14} className="app-menu-icon" />
                <span className="app-menu-label">文件编辑视图</span>
                <span className="app-menu-trailing">
                  {viewMode === 'editor' ? <Check size={13} /> : <span className="app-menu-shortcut">Ctrl+E</span>}
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                className={`app-menu-item ${isFullScreen ? 'is-active' : ''}`}
                onClick={() =>
                  runAndClose(async () => {
                    const next = await window.electronAPI.toggleFullScreen();
                    setIsFullScreen(next);
                  })
                }
              >
                {isFullScreen ? (
                  <Minimize2 size={14} className="app-menu-icon" />
                ) : (
                  <Maximize2 size={14} className="app-menu-icon" />
                )}
                <span className="app-menu-label">{isFullScreen ? '退出全屏' : '全屏显示'}</span>
                <span className="app-menu-shortcut">F11</span>
              </button>
            </div>
          </>,
          document.body
        )}
    </div>
  );
};
