import { app, BrowserWindow, dialog, ipcMain, Menu, shell } from 'electron';
import { promises as fs } from 'fs';
import path from 'path';
import type { BoardData } from '@shared/types';
import {
  createFolder,
  createMarkdownFile,
  deleteEntry,
  ensureSampleWorkspace,
  loadWorkspace,
  renameEntry,
  saveBoard,
  writeMarkdownFile
} from './workspace';

const APP_STATE_FILE = 'app-state.json';

async function getAppStatePath(): Promise<string> {
  return path.join(app.getPath('userData'), APP_STATE_FILE);
}

async function readLastWorkspace(): Promise<string | null> {
  try {
    const raw = await fs.readFile(await getAppStatePath(), 'utf-8');
    const parsed = JSON.parse(raw) as { lastWorkspace?: string };
    if (parsed.lastWorkspace) {
      await fs.access(parsed.lastWorkspace);
      return parsed.lastWorkspace;
    }
  } catch {
    // Ignore missing/invalid app state
  }
  return null;
}

async function saveLastWorkspace(rootPath: string): Promise<void> {
  try {
    await fs.mkdir(app.getPath('userData'), { recursive: true });
    await fs.writeFile(
      await getAppStatePath(),
      JSON.stringify({ lastWorkspace: rootPath }, null, 2),
      'utf-8'
    );
  } catch {
    // Non-fatal
  }
}

function createWindow(): void {
  const isMac = process.platform === 'darwin';

  const mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 960,
    minHeight: 640,
    show: false,
    title: 'Markdown Board',
    backgroundColor: '#f8fafc',
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    ...(isMac
      ? { trafficLightPosition: { x: 14, y: 16 } }
      : {
          titleBarOverlay: {
            color: '#ffffff',
            symbolColor: '#475569',
            height: 47
          }
        }),
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true
    }
  });

  if (!isMac) {
    mainWindow.removeMenu();
    mainWindow.setMenuBarVisibility(false);
  }

  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;

    const isAccel = isMac ? input.meta : input.control;

    if (input.key === 'F11' && !input.control && !input.meta && !input.alt && !input.shift) {
      event.preventDefault();
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
      return;
    }

    if (
      (input.key === 'F12' && !input.control && !input.meta && !input.alt && !input.shift) ||
      (isAccel && input.shift && input.key.toLowerCase() === 'i')
    ) {
      event.preventDefault();
      mainWindow.webContents.toggleDevTools();
      return;
    }

    if (isAccel && !input.alt && !input.shift && input.key.toLowerCase() === 'r') {
      event.preventDefault();
      mainWindow.webContents.reload();
    }
  });

  mainWindow.on('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url);
    return { action: 'deny' };
  });

  if (process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL']);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
  }
}

app.whenReady().then(() => {
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null);
  }
  ipcMain.handle('workspace:openDialog', async () => {
    const result = await dialog.showOpenDialog({
      title: '选择白板知识库根目录文件夹',
      properties: ['openDirectory', 'createDirectory']
    });
    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }
    const rootPath = result.filePaths[0];
    await saveLastWorkspace(rootPath);
    return loadWorkspace(rootPath);
  });

  ipcMain.handle('workspace:openSample', async () => {
    const sampleRoot = path.join(app.getPath('userData'), 'sample-workspace');
    const data = await ensureSampleWorkspace(sampleRoot);
    await saveLastWorkspace(sampleRoot);
    return data;
  });

  ipcMain.handle('workspace:load', async (_event, rootPath: string) => {
    await saveLastWorkspace(rootPath);
    return loadWorkspace(rootPath);
  });

  ipcMain.handle('workspace:getLast', async () => {
    return readLastWorkspace();
  });

  ipcMain.handle(
    'workspace:writeFile',
    async (_event, rootPath: string, relPath: string, content: string) => {
      await writeMarkdownFile(rootPath, relPath, content);
    }
  );

  ipcMain.handle(
    'workspace:createFile',
    async (_event, rootPath: string, relPath: string, content: string) => {
      await createMarkdownFile(rootPath, relPath, content);
    }
  );

  ipcMain.handle('workspace:createFolder', async (_event, rootPath: string, relPath: string) => {
    await createFolder(rootPath, relPath);
  });

  ipcMain.handle(
    'workspace:renameEntry',
    async (_event, rootPath: string, oldRelPath: string, newRelPath: string) => {
      await renameEntry(rootPath, oldRelPath, newRelPath);
    }
  );

  ipcMain.handle('workspace:deleteEntry', async (_event, rootPath: string, relPath: string) => {
    await deleteEntry(rootPath, relPath);
  });

  ipcMain.handle('workspace:saveBoard', async (_event, rootPath: string, board: BoardData) => {
    await saveBoard(rootPath, board);
  });

  ipcMain.handle('workspace:openInExplorer', async (_event, rootPath: string) => {
    if (!rootPath) return;
    const resolved = path.resolve(rootPath);
    const stat = await fs.stat(resolved);
    if (!stat.isDirectory()) {
      throw new Error(`Not a directory: ${resolved}`);
    }
    const errMsg = await shell.openPath(resolved);
    if (errMsg) {
      throw new Error(errMsg);
    }
  });

  ipcMain.handle('window:toggleFullScreen', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return false;
    const next = !win.isFullScreen();
    win.setFullScreen(next);
    return next;
  });

  ipcMain.handle('window:isFullScreen', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    return win ? win.isFullScreen() : false;
  });

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
