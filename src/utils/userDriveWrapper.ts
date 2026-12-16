import type { JotDocument, Workspace } from '../types';
import {
  deleteCustomFileFromLocalFolder,
  detectLocalVaultDriver,
  disconnectLocalVaultFolder,
  exportVaultAsMarkdownZip,
  getPersistedVaultBinding,
  getSystemMemoryAndDirectorySnapshot,
  importLocalFolderViaFileInput,
  inspectExistingLocalVault,
  isCrossOriginSubframe,
  pickLocalVaultFolder,
  readCustomFileFromLocalFolder,
  reconnectLocalVaultFolder,
  revealActiveLocalVaultInOs,
  sanitizeFsSegment,
  writeCustomFileToLocalFolder,
  type LocalVaultBindingRecord,
} from './localFolderVault';

export interface DriveFileItem {
  path: string;
  name: string;
  folder: string;
  sizeBytes: number;
  sizeLabel: string;
  modifiedAt: number;
}

export interface UserDriveSummary {
  locationLabel: string;
  fullPath: string | null;
  isFolderLinked: boolean;
  needsReconnect: boolean;
  canLinkFolder: boolean;
  isEmbeddedSubframe: boolean;
  isDesktopApp: boolean;
  fileCount: number;
  totalSizeLabel: string;
  files: DriveFileItem[];
  binding: LocalVaultBindingRecord;
}

function formatHumanSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 1024) return `${Math.max(0, Math.round(bytes || 0))} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

type BrowserWindowFilePickers = Window & {
  showOpenFilePicker?: (options?: {
    multiple?: boolean;
    types?: Array<{ description?: string; accept: Record<string, string[]> }>;
  }) => Promise<FileSystemFileHandle[]>;
  showSaveFilePicker?: (options?: {
    suggestedName?: string;
    types?: Array<{ description?: string; accept: Record<string, string[]> }>;
  }) => Promise<FileSystemFileHandle>;
};

/**
 * Clean, user-friendly wrapper over Electron native filesystem, Browser File System Access,
 * native Save/Open file pickers, and offline browser storage.
 * Callers never need to deal with storage drivers or platform differences.
 */
export const userDrive = {
  async getSummary(): Promise<UserDriveSummary> {
    const driver = detectLocalVaultDriver();
    const [inspected, snap] = await Promise.all([
      inspectExistingLocalVault(),
      getSystemMemoryAndDirectorySnapshot(),
    ]);

    const isFolderLinked =
      inspected.permission === 'granted' && (driver === 'electron' || driver === 'fsa');
    const needsReconnect = inspected.permission === 'needs-reconnect' && driver === 'fsa';

    const files: DriveFileItem[] = (snap.directoryFiles || []).map((f) => {
      const parts = f.relativePath.split('/');
      const name = parts.pop() || f.relativePath;
      const folder = parts.join('/');
      return {
        path: f.relativePath,
        name,
        folder,
        sizeBytes: f.sizeBytes,
        sizeLabel: formatHumanSize(f.sizeBytes),
        modifiedAt: f.mtimeMs,
      };
    });

    const binding = inspected.binding || getPersistedVaultBinding();

    return {
      locationLabel: isFolderLinked
        ? inspected.directoryName || binding.targetLabel || 'My Computer Folder'
        : needsReconnect
        ? inspected.directoryName || binding.targetLabel || 'Previous Folder'
        : binding.mode === 'imported-folder' && binding.directoryName
        ? `Browser Vault (${binding.directoryName})`
        : 'Browser Local Vault (Auto-Saved)',
      fullPath: inspected.directoryPath,
      isFolderLinked,
      needsReconnect,
      canLinkFolder: (driver === 'electron' || driver === 'fsa') && !isCrossOriginSubframe(),
      isEmbeddedSubframe: isCrossOriginSubframe(),
      isDesktopApp: driver === 'electron',
      fileCount: snap.directoryFileCount,
      totalSizeLabel: formatHumanSize(snap.directoryTotalBytes),
      files,
      binding,
    };
  },

  async pickFolder() {
    return pickLocalVaultFolder();
  },

  async importFolderFromComputer() {
    return importLocalFolderViaFileInput();
  },

  async reconnectFolder() {
    return reconnectLocalVaultFolder();
  },

  async unlinkFolder() {
    return disconnectLocalVaultFolder();
  },

  async openFolderInOs() {
    return revealActiveLocalVaultInOs();
  },

  /**
   * Read a file inside the user's connected folder (or device offline files).
   */
  async readFile(relativePath: string) {
    return readCustomFileFromLocalFolder(relativePath);
  },

  /**
   * Write a file directly into the user's connected folder (or device offline files).
   */
  async writeFile(relativePath: string, content: string) {
    return writeCustomFileToLocalFolder(relativePath, content);
  },

  /**
   * Delete a file from the user's connected folder (or device offline files).
   */
  async deleteFile(relativePath: string) {
    return deleteCustomFileFromLocalFolder(relativePath);
  },

  /**
   * Lets any user pick and read a Markdown or text file directly from anywhere on their drive.
   * Works on every browser & desktop OS (native file picker with universal input fallback).
   */
  async openFileFromComputer(): Promise<{
    ok: boolean;
    canceled?: boolean;
    fileName?: string;
    content?: string;
    error?: string;
  }> {
    const win = window as BrowserWindowFilePickers;

    if (typeof win.showOpenFilePicker === 'function' && !isCrossOriginSubframe()) {
      try {
        const [handle] = await win.showOpenFilePicker({
          multiple: false,
          types: [
            {
              description: 'Notes & Text Files',
              accept: {
                'text/markdown': ['.md', '.markdown'],
                'text/plain': ['.txt', '.json', '.csv'],
              },
            },
          ],
        });
        if (!handle) return { ok: false, canceled: true };
        const file = await handle.getFile();
        const content = await file.text();
        return { ok: true, fileName: file.name, content };
      } catch (err: any) {
        if (err?.name === 'AbortError') return { ok: false, canceled: true };
        // Fall through to universal file input if picker is blocked in an iframe
      }
    }

    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.md,.markdown,.txt,.json,.csv,text/markdown,text/plain';
      input.style.display = 'none';
      let settled = false;

      const finish = (result: { ok: boolean; canceled?: boolean; fileName?: string; content?: string; error?: string }) => {
        if (settled) return;
        settled = true;
        input.remove();
        resolve(result);
      };

      input.addEventListener('change', async () => {
        const file = input.files?.[0];
        if (!file) {
          finish({ ok: false, canceled: true });
          return;
        }
        try {
          const content = await file.text();
          finish({ ok: true, fileName: file.name, content });
        } catch (err: any) {
          finish({ ok: false, error: err?.message || 'Could not read that file.' });
        }
      });

      input.addEventListener('cancel', () => finish({ ok: false, canceled: true }));
      document.body.appendChild(input);
      input.click();
    });
  },

  /**
   * Writes a note directly to any location on the user's computer drive.
   * Uses the native Save As dialog when available, with an instant download fallback.
   */
  async saveFileToComputer(
    suggestedName: string,
    content: string
  ): Promise<{ ok: boolean; canceled?: boolean; fileName?: string; error?: string }> {
    const cleanBase = sanitizeFsSegment(suggestedName.replace(/\.md$/i, ''), 'Note');
    const finalName = suggestedName.includes('.') ? sanitizeFsSegment(suggestedName, `${cleanBase}.md`) : `${cleanBase}.md`;
    const win = window as BrowserWindowFilePickers;

    if (typeof win.showSaveFilePicker === 'function' && !isCrossOriginSubframe()) {
      try {
        const handle = await win.showSaveFilePicker({
          suggestedName: finalName,
          types: [
            {
              description: 'Markdown Note',
              accept: { 'text/markdown': ['.md'], 'text/plain': ['.txt'] },
            },
          ],
        });
        const writable = await handle.createWritable();
        await writable.write(content);
        await writable.close();
        return { ok: true, fileName: handle.name || finalName };
      } catch (err: any) {
        if (err?.name === 'AbortError') return { ok: false, canceled: true };
        // Fall through to instant download if blocked by iframe/browser policy
      }
    }

    try {
      const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = finalName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      return { ok: true, fileName: finalName };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Could not save file to your computer.' };
    }
  },

  async downloadBackupZip(workspaces: Workspace[], documents: JotDocument[], folderLabel?: string | null) {
    return exportVaultAsMarkdownZip(workspaces, documents, folderLabel || 'My-JottingLabs-Notes');
  },
};
