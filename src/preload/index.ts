import { contextBridge, ipcRenderer } from 'electron';
import type { BoardData, ElectronAPI } from '@shared/types';

const electronAPI: ElectronAPI = {
  openWorkspaceDialog: () => ipcRenderer.invoke('workspace:openDialog'),
  openSampleWorkspace: () => ipcRenderer.invoke('workspace:openSample'),
  loadWorkspace: (rootPath: string) => ipcRenderer.invoke('workspace:load', rootPath),
  getLastWorkspace: () => ipcRenderer.invoke('workspace:getLast'),
  writeMarkdownFile: (rootPath: string, relPath: string, content: string) =>
    ipcRenderer.invoke('workspace:writeFile', rootPath, relPath, content),
  createMarkdownFile: (rootPath: string, relPath: string, content: string) =>
    ipcRenderer.invoke('workspace:createFile', rootPath, relPath, content),
  createFolder: (rootPath: string, relPath: string) =>
    ipcRenderer.invoke('workspace:createFolder', rootPath, relPath),
  renameEntry: (rootPath: string, oldRelPath: string, newRelPath: string) =>
    ipcRenderer.invoke('workspace:renameEntry', rootPath, oldRelPath, newRelPath),
  deleteEntry: (rootPath: string, relPath: string) =>
    ipcRenderer.invoke('workspace:deleteEntry', rootPath, relPath),
  saveBoard: (rootPath: string, board: BoardData) =>
    ipcRenderer.invoke('workspace:saveBoard', rootPath, board),
  openWorkspaceInExplorer: (rootPath: string) =>
    ipcRenderer.invoke('workspace:openInExplorer', rootPath),
  toggleFullScreen: () => ipcRenderer.invoke('window:toggleFullScreen'),
  isFullScreen: () => ipcRenderer.invoke('window:isFullScreen')
};

contextBridge.exposeInMainWorld('electronAPI', electronAPI);
