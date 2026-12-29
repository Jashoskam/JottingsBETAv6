/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

export interface DesktopVaultFileEntry {
  relativePath: string;
  sizeBytes: number;
  mtimeMs: number;
}

export interface DesktopSystemStats {
  ok: boolean;
  platform: string;
  arch: string;
  cpuCount: number;
  totalMemoryBytes: number;
  freeMemoryBytes: number;
  processRssBytes: number;
  heapUsedBytes: number;
  heapTotalBytes: number;
  directoryFileCount: number;
  directoryTotalBytes: number;
  directoryFiles: DesktopVaultFileEntry[];
  error?: string;
}

export interface VaultExternalChangeEvent {
  directoryPath: string;
  eventType: string;
  filename: string | null;
  timestamp: number;
}

export interface JottingDesktopBridge {
  isElectron: true;
  platform: 'darwin' | 'win32' | 'linux' | string;
  arch: string;
  appVersion: string;
  getHostedApiOrigin?: () => Promise<string | null>;
  pickVaultDirectory: () => Promise<{ canceled: boolean; directoryPath?: string; directoryName?: string }>;
  getSavedVaultDirectory: () => Promise<{ directoryPath: string; directoryName: string } | null>;
  clearSavedVaultDirectory: () => Promise<void>;
  readVaultFiles: (
    directoryPath: string
  ) => Promise<{
    ok: boolean;
    vaultJson?: string | null;
    markdownFiles: Array<{ relativePath: string; content: string; mtimeMs: number }>;
    metaFiles: Array<{ docId: string; content: string; mtimeMs: number }>;
    error?: string;
  }>;
  readRelativeFile: (
    directoryPath: string,
    relativePath: string
  ) => Promise<{ ok: boolean; content?: string; sizeBytes?: number; mtimeMs?: number; error?: string }>;
  writeRelativeFile: (
    directoryPath: string,
    relativePath: string,
    content: string
  ) => Promise<{ ok: boolean; sizeBytes?: number; error?: string }>;
  deleteRelativeFile: (
    directoryPath: string,
    relativePath: string
  ) => Promise<{ ok: boolean; error?: string }>;
  moveRelativeFile: (
    directoryPath: string,
    fromRelativePath: string,
    toRelativePath: string
  ) => Promise<{ ok: boolean; error?: string }>;
  revealVaultInOs: (directoryPath: string) => Promise<void>;
  getSystemStats: (directoryPath?: string | null) => Promise<DesktopSystemStats>;
  watchVaultDirectory: (directoryPath: string) => Promise<{ ok: boolean; error?: string }>;
  unwatchVaultDirectory: () => Promise<void>;
  onVaultExternalChange: (callback: (event: VaultExternalChangeEvent) => void) => () => void;
}

declare global {
  interface Window {
    jottingDesktop?: JottingDesktopBridge;
    showDirectoryPicker?: (options?: {
      id?: string;
      mode?: 'read' | 'readwrite';
      startIn?: 'desktop' | 'documents' | 'downloads' | 'music' | 'pictures' | 'videos';
    }) => Promise<FileSystemDirectoryHandle>;
  }
}
