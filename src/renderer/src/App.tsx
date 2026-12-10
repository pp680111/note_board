import React, { useEffect } from 'react';
import { FileEdit, LayoutGrid } from 'lucide-react';
import { useWorkspaceStore } from '@renderer/store/useWorkspaceStore';
import { AppMenu } from './components/AppMenu';
import { WhiteboardView } from './components/whiteboard/WhiteboardView';
import { SingleDocumentView } from './components/editor/SingleDocumentView';

export const App: React.FC = () => {
  const isLoading = useWorkspaceStore((s) => s.isLoading);
  const errorMessage = useWorkspaceStore((s) => s.errorMessage);
  const viewMode = useWorkspaceStore((s) => s.viewMode);

  const initApp = useWorkspaceStore((s) => s.initApp);
  const openWorkspaceDialog = useWorkspaceStore((s) => s.openWorkspaceDialog);
  const setViewMode = useWorkspaceStore((s) => s.setViewMode);
  const setErrorMessage = useWorkspaceStore((s) => s.setErrorMessage);

  useEffect(() => {
    void initApp();
  }, [initApp]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
        const key = e.key.toLowerCase();
        if (key === 'e') {
          e.preventDefault();
          setViewMode(viewMode === 'board' ? 'editor' : 'board');
        } else if (key === 'o') {
          e.preventDefault();
          void openWorkspaceDialog();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [viewMode, setViewMode, openWorkspaceDialog]);

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="header-left">
          <AppMenu />
        </div>

        <div className="header-center">
          <div className="view-switcher" role="tablist" aria-label="视图切换">
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'board'}
              className={`view-switch-btn ${viewMode === 'board' ? 'is-active' : ''}`}
              onClick={() => setViewMode('board')}
            >
              <LayoutGrid size={14} />
              <span>白板视图（只读）</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'editor'}
              className={`view-switch-btn ${viewMode === 'editor' ? 'is-active' : ''}`}
              onClick={() => setViewMode('editor')}
            >
              <FileEdit size={14} />
              <span>文件编辑视图</span>
            </button>
          </div>
        </div>

        <div className="header-right">
          <span className="shortcut-hint">Ctrl+E 切换视图</span>
        </div>
      </header>

      {errorMessage && (
        <div className="error-banner">
          <span>{errorMessage}</span>
          <button type="button" onClick={() => setErrorMessage(null)}>
            关闭
          </button>
        </div>
      )}

      <main className="app-main">
        {isLoading ? (
          <div className="loading-screen">正在加载工作区...</div>
        ) : viewMode === 'board' ? (
          <WhiteboardView />
        ) : (
          <SingleDocumentView />
        )}
      </main>
    </div>
  );
};
