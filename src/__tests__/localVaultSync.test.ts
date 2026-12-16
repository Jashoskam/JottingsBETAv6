import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import {
  deleteCustomFileFromLocalFolder,
  disconnectLocalVaultFolder,
  exportVaultAsMarkdownZip,
  loadVaultFromLocalFolder,
  pickLocalVaultFolder,
  readCustomFileFromLocalFolder,
  sanitizeFsSegment,
  syncVaultToLocalFolder,
  writeCustomFileToLocalFolder,
} from '../utils/localFolderVault';
import type { JotDocument, Workspace } from '../types';

interface VirtualFileRecord {
  content: string;
  mtimeMs: number;
}

function installVirtualElectronVault(initialFiles: Record<string, VirtualFileRecord> = {}) {
  const disk = new Map<string, VirtualFileRecord>(Object.entries(initialFiles));
  const vaultRoot = '/virtual/jottinglabs-vault';
  const writes: string[] = [];
  const deletes: string[] = [];
  let capturedZipBlob: Blob | null = null;

  const memStorage = new Map<string, string>();
  const localStorageMock = {
    getItem: (k: string) => memStorage.get(k) ?? null,
    setItem: (k: string, v: string) => {
      memStorage.set(k, v);
    },
    removeItem: (k: string) => {
      memStorage.delete(k);
    },
    clear: () => memStorage.clear(),
  };

  (globalThis as any).document = {
    createElement: () => ({
      href: '',
      download: '',
      click: () => {},
    }),
    body: {
      appendChild: () => {},
      removeChild: () => {},
    },
  };

  const origCreateObjUrl = URL.createObjectURL;
  const origRevokeObjUrl = URL.revokeObjectURL;
  URL.createObjectURL = ((obj: Blob) => {
    capturedZipBlob = obj;
    return 'blob:virtual-zip';
  }) as typeof URL.createObjectURL;
  URL.revokeObjectURL = (() => {}) as typeof URL.revokeObjectURL;

  (globalThis as any).window = {
    self: {},
    top: {},
    location: { origin: 'http://localhost:3000' },
    localStorage: localStorageMock,
    jottingDesktop: {
      isElectron: true,
      getSavedVaultDirectory: async () => ({ directoryName: 'JottingVault', directoryPath: vaultRoot }),
      pickVaultDirectory: async () => ({
        ok: true,
        canceled: false,
        directoryName: 'JottingVault',
        directoryPath: vaultRoot,
      }),
      clearSavedVaultDirectory: async () => {},
      unwatchVaultDirectory: async () => {},
      watchVaultDirectory: async () => ({ ok: true }),
      onVaultExternalChange: () => () => {},
      revealVaultInOs: async () => {},
      readVaultFiles: async () => {
        const vaultJson = disk.get('.jottinglabs/vault.json')?.content ?? null;
        const markdownFiles: Array<{ relativePath: string; content: string; mtimeMs: number }> = [];
        const metaFiles: Array<{ docId: string; content: string; mtimeMs: number }> = [];

        for (const [relPath, rec] of disk.entries()) {
          if (relPath.startsWith('.jottinglabs/meta/') && relPath.endsWith('.json')) {
            metaFiles.push({
              docId: relPath.replace('.jottinglabs/meta/', '').replace(/\.json$/, ''),
              content: rec.content,
              mtimeMs: rec.mtimeMs,
            });
          } else if (!relPath.startsWith('.jottinglabs/') && /\.(md|markdown)$/i.test(relPath)) {
            markdownFiles.push({
              relativePath: relPath,
              content: rec.content,
              mtimeMs: rec.mtimeMs,
            });
          }
        }
        return { ok: true, vaultJson, markdownFiles, metaFiles };
      },
      writeRelativeFile: async (_root: string, relPath: string, content: string) => {
        writes.push(relPath);
        disk.set(relPath, { content, mtimeMs: Date.now() });
        return { ok: true, sizeBytes: Buffer.byteLength(content, 'utf8'), mtimeMs: Date.now() };
      },
      readRelativeFile: async (_root: string, relPath: string) => {
        const rec = disk.get(relPath);
        if (!rec) return { ok: false, error: 'ENOENT' };
        return { ok: true, content: rec.content, sizeBytes: rec.content.length, mtimeMs: rec.mtimeMs };
      },
      deleteRelativeFile: async (_root: string, relPath: string) => {
        deletes.push(relPath);
        disk.delete(relPath);
        return { ok: true };
      },
      getSystemStats: async () => null,
    },
  };
  (globalThis as any).window.self = (globalThis as any).window;
  (globalThis as any).window.top = (globalThis as any).window;

  return {
    disk,
    writes,
    deletes,
    getCapturedZipBlob: () => capturedZipBlob,
    restoreUrlMocks: () => {
      URL.createObjectURL = origCreateObjUrl;
      URL.revokeObjectURL = origRevokeObjUrl;
    },
  };
}

function makeFixtureVault(): { workspaces: Workspace[]; docs: JotDocument[] } {
  const workspaces: Workspace[] = [
    {
      id: 'ws-research',
      name: 'Research & Notes',
      description: 'Physics and energy research vault',
      documentIds: ['doc-a', 'doc-b'],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ];
  const docs: JotDocument[] = [
    {
      id: 'doc-a',
      title: 'Thermodynamics: Entropy',
      author: 'Researcher',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      workspaceId: 'ws-research',
      tags: ['Physics'],
      blocks: [{ id: 'b-a1', type: 'paragraph', content: 'dS >= dQ / T' }],
    },
    {
      id: 'doc-b',
      title: 'Battery Lab',
      author: 'Researcher',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      workspaceId: 'ws-research',
      tags: ['Energy'],
      blocks: [{ id: 'b-b1', type: 'heading', headingLevel: 2, content: 'Cathode Chemistry' }],
    },
  ];
  return { workspaces, docs };
}

describe('Local Folder Vault Sync & Security', () => {
  let cleanupUrlMocks: (() => void) | null = null;

  beforeEach(async () => {
    const env = installVirtualElectronVault();
    cleanupUrlMocks = env.restoreUrlMocks;
    await disconnectLocalVaultFolder();
  });

  afterEach(async () => {
    await disconnectLocalVaultFolder();
    cleanupUrlMocks?.();
    delete (globalThis as any).window;
    delete (globalThis as any).document;
  });

  it('sanitizes invalid filesystem path segments safely', () => {
    expect(sanitizeFsSegment('..bad:file?/name*')).toBe('badfilename');
    expect(sanitizeFsSegment('....', 'Fallback')).toBe('Fallback');
  });

  it('performs full initial sync, incremental no-op skip, rename cleanup, and trash handling', async () => {
    const { disk, writes, deletes } = installVirtualElectronVault();
    const conn = await pickLocalVaultFolder();
    expect(conn.ok).toBe(true);
    expect(conn.driver).toBe('electron');

    const { workspaces, docs } = makeFixtureVault();

    // 1. Initial sync writes 2 markdown files, 2 sidecar meta files, and vault.json
    const first = await syncVaultToLocalFolder(workspaces, docs);
    expect(first.ok).toBe(true);
    expect(first.writtenCount).toBe(2);
    expect(first.skippedCount).toBe(0);
    expect(disk.has('Research & Notes/Thermodynamics Entropy.md')).toBe(true);
    expect(disk.has('Research & Notes/Battery Lab.md')).toBe(true);
    expect(disk.has('.jottinglabs/meta/doc-a.json')).toBe(true);
    expect(disk.has('.jottinglabs/vault.json')).toBe(true);

    // 2. Unchanged second sync skips all docs cleanly (0 disk writes)
    writes.length = 0;
    const second = await syncVaultToLocalFolder(workspaces, docs);
    expect(second.ok).toBe(true);
    expect(second.writtenCount).toBe(0);
    expect(second.skippedCount).toBe(2);
    expect(writes).toHaveLength(0);

    // 3. Renaming doc-b cleans up old filename and writes new path
    const renamedDocs = docs.map((d) => (d.id === 'doc-b' ? { ...d, title: 'Solid State Battery' } : d));
    const third = await syncVaultToLocalFolder(workspaces, renamedDocs);
    expect(third.writtenCount).toBe(1);
    expect(third.skippedCount).toBe(1);
    expect(deletes).toContain('Research & Notes/Battery Lab.md');
    expect(disk.has('Research & Notes/Solid State Battery.md')).toBe(true);

    // 4. Soft-deleting doc-a moves it into .jottinglabs/trash and removes live .md
    const trashedDocs = renamedDocs.map((d) => (d.id === 'doc-a' ? { ...d, isDeleted: true } : d));
    const fourth = await syncVaultToLocalFolder(workspaces, trashedDocs);
    expect(fourth.ok).toBe(true);
    expect(disk.has('Research & Notes/Thermodynamics Entropy.md')).toBe(false);
    expect(disk.has('.jottinglabs/trash/doc-a.md')).toBe(true);
  });

  it('reconciles external .md edits when mtimeMs exceeds sidecar mdWrittenAtMs + 2500ms', async () => {
    const { disk } = installVirtualElectronVault();
    await pickLocalVaultFolder();
    const { workspaces, docs } = makeFixtureVault();
    await syncVaultToLocalFolder(workspaces, docs);

    // Simulate external editor (VS Code / Obsidian) modifying the .md file later
    const mdPath = 'Research & Notes/Battery Lab.md';
    const current = disk.get(mdPath)!;
    const futureMs = current.mtimeMs + 10_000;
    disk.set(mdPath, {
      content: `${current.content}\n## External Section\n\nEdited externally in Vim.`,
      mtimeMs: futureMs,
    });

    const loaded = await loadVaultFromLocalFolder();
    expect(loaded.ok).toBe(true);
    const battery = loaded.documents.find((d) => d.id === 'doc-b');
    expect(battery).toBeDefined();
    expect(battery?.blocks.some((b) => b.content.includes('External Section'))).toBe(true);
    expect(battery?.blocks.some((b) => b.content.includes('Edited externally in Vim'))).toBe(true);
  });

  it('blocks path traversal and sidecar tampering on custom file read/write/delete operations', async () => {
    installVirtualElectronVault();
    await pickLocalVaultFolder();

    const travWrite = await writeCustomFileToLocalFolder('../secrets.txt', 'nope');
    expect(travWrite.ok).toBe(false);

    const sidecarWrite = await writeCustomFileToLocalFolder('.jottinglabs/vault.json', '{}');
    expect(sidecarWrite.ok).toBe(false);

    const validWrite = await writeCustomFileToLocalFolder('notes/scratch.txt', 'hello vault');
    expect(validWrite.ok).toBe(true);

    const readOk = await readCustomFileFromLocalFolder('notes/scratch.txt');
    expect(readOk.ok).toBe(true);
    expect(readOk.content).toBe('hello vault');

    const delBad = await deleteCustomFileFromLocalFolder('../notes/scratch.txt');
    expect(delBad.ok).toBe(false);

    const delOk = await deleteCustomFileFromLocalFolder('notes/scratch.txt');
    expect(delOk.ok).toBe(true);
  });

  it('exports active vault documents and sidecar registry into a valid ZIP archive', async () => {
    const env = installVirtualElectronVault();
    cleanupUrlMocks = env.restoreUrlMocks;
    const { workspaces, docs } = makeFixtureVault();

    const exportSummary = await exportVaultAsMarkdownZip(workspaces, [
      ...docs,
      { ...docs[0], id: 'doc-deleted', title: 'Hidden', isDeleted: true },
    ]);

    expect(exportSummary.docCount).toBe(2);
    expect(exportSummary.filename).toContain('JottingLabs-Vault_');
    const blob = env.getCapturedZipBlob();
    expect(blob).toBeTruthy();

    const arrBuf = await blob!.arrayBuffer();
    const zip = await JSZip.loadAsync(arrBuf);
    const fileNames = Object.keys(zip.files);

    expect(fileNames).toContain('.jottinglabs/vault.json');
    expect(fileNames).toContain('Research & Notes/Thermodynamics Entropy.md');
    expect(fileNames).toContain('Research & Notes/Battery Lab.md');
    expect(fileNames.some((f) => f.includes('Hidden'))).toBe(false);
  });

  it('disambiguates duplicate document titles in the same workspace and removes permanent deletes from disk', async () => {
    const { disk } = installVirtualElectronVault();
    await pickLocalVaultFolder();
    const { workspaces } = makeFixtureVault();
    const dupDocs: JotDocument[] = [
      {
        id: 'doc-dup-1',
        title: 'Sprint Notes',
        author: 'A',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        workspaceId: 'ws-research',
        tags: [],
        blocks: [{ id: 'b1', type: 'paragraph', content: 'First sprint note' }],
      },
      {
        id: 'doc-dup-2',
        title: 'Sprint Notes',
        author: 'A',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        workspaceId: 'ws-research',
        tags: [],
        blocks: [{ id: 'b2', type: 'paragraph', content: 'Second sprint note' }],
      },
    ];

    const res = await syncVaultToLocalFolder(workspaces, dupDocs);
    expect(res.ok).toBe(true);
    expect(res.writtenCount).toBe(2);

    const mdKeys = Array.from(disk.keys()).filter((k) => k.endsWith('.md') && !k.startsWith('.jottinglabs/'));
    expect(mdKeys).toHaveLength(2);
    expect(new Set(mdKeys).size).toBe(2);

    // Permanently removing doc-dup-2 deletes both its .md file and its sidecar meta JSON
    const reduced = await syncVaultToLocalFolder(workspaces, [dupDocs[0]]);
    expect(reduced.ok).toBe(true);
    expect(disk.has('.jottinglabs/meta/doc-dup-2.json')).toBe(false);
    const mdKeysAfter = Array.from(disk.keys()).filter((k) => k.endsWith('.md') && !k.startsWith('.jottinglabs/'));
    expect(mdKeysAfter).toHaveLength(1);
  });

  it('discovers brand-new external Markdown files created on disk by external agents like Claude Code', async () => {
    const { disk } = installVirtualElectronVault();
    await pickLocalVaultFolder();
    const { workspaces, docs } = makeFixtureVault();
    await syncVaultToLocalFolder(workspaces, docs);

    // External agent writes a brand-new .md file directly into workspace folder
    disk.set('Research & Notes/Claude Architecture Review.md', {
      content: '# Claude Architecture Review\n\nAll invariants verified.\n',
      mtimeMs: Date.now() + 5000,
    });

    const loaded = await loadVaultFromLocalFolder();
    expect(loaded.ok).toBe(true);
    const created = loaded.documents.find((d) => d.title === 'Claude Architecture Review');
    expect(created).toBeDefined();
    expect(created?.workspaceId).toBe('ws-research');
    expect(created?.blocks.some((b) => b.content.includes('All invariants verified'))).toBe(true);
  });

  it('syncs and reloads via the Browser File System Access (fsa) directory handle driver', async () => {
    const fsaFiles = new Map<string, { content: string; lastModified: number }>();

    const makeDirHandle = (prefix: string, name: string): any => ({
      kind: 'directory',
      name,
      queryPermission: async () => 'granted',
      requestPermission: async () => 'granted',
      getDirectoryHandle: async (sub: string) => makeDirHandle(prefix ? `${prefix}/${sub}` : sub, sub),
      getFileHandle: async (fileName: string, opts?: { create?: boolean }) => {
        const rel = prefix ? `${prefix}/${fileName}` : fileName;
        if (!opts?.create && !fsaFiles.has(rel)) {
          throw new Error(`NotFoundError: ${rel}`);
        }
        return {
          kind: 'file',
          name: fileName,
          createWritable: async () => {
            let buf = '';
            return {
              write: async (chunk: string) => {
                buf += chunk;
              },
              close: async () => {
                fsaFiles.set(rel, { content: buf, lastModified: Date.now() });
              },
            };
          },
          getFile: async () => {
            const rec = fsaFiles.get(rel)!;
            return {
              text: async () => rec.content,
              size: rec.content.length,
              lastModified: rec.lastModified,
            };
          },
        };
      },
      removeEntry: async (entryName: string) => {
        const rel = prefix ? `${prefix}/${entryName}` : entryName;
        fsaFiles.delete(rel);
      },
      entries: async function* () {
        const seenDirs = new Set<string>();
        const prefixDot = prefix ? `${prefix}/` : '';
        for (const key of fsaFiles.keys()) {
          if (prefix && !key.startsWith(prefixDot)) continue;
          const rest = prefix ? key.slice(prefixDot.length) : key;
          const slash = rest.indexOf('/');
          if (slash === -1) {
            yield [rest, await (makeDirHandle(prefix, name) as any).getFileHandle(rest, { create: false })];
          } else {
            const subDir = rest.slice(0, slash);
            if (!seenDirs.has(subDir)) {
              seenDirs.add(subDir);
              yield [subDir, makeDirHandle(prefix ? `${prefix}/${subDir}` : subDir, subDir)];
            }
          }
        }
      },
    });

    const rootHandle = makeDirHandle('', 'FsaVault');
    (globalThis as any).window.jottingDesktop = undefined;
    (globalThis as any).window.showDirectoryPicker = async () => rootHandle;

    const picked = await pickLocalVaultFolder();
    expect(picked.ok).toBe(true);
    expect(picked.driver).toBe('fsa');

    const { workspaces, docs } = makeFixtureVault();
    const synced = await syncVaultToLocalFolder(workspaces, docs);
    expect(synced.ok).toBe(true);
    expect(synced.writtenCount).toBe(2);
    expect(fsaFiles.has('Research & Notes/Battery Lab.md')).toBe(true);
    expect(fsaFiles.has('.jottinglabs/vault.json')).toBe(true);

    const reloaded = await loadVaultFromLocalFolder();
    expect(reloaded.ok).toBe(true);
    expect(reloaded.documents).toHaveLength(2);
  });
});

