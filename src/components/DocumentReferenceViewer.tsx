import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  File as FileIcon,
  FileCode,
  FileJson,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Maximize2,
  PanelRight,
  PlusCircle,
  RefreshCw,
  Save,
  Search,
  Table as TableIcon,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { FileTreeNode } from './RealtimeFileExplorer';
import { createFileBlobObjectUrl, saveFileBlobToLocal } from '../utils/fileBlobStorage';
import { getSignedWorkspaceFileUrl, isAuthenticatedSyncUser } from '../lib/supabase';
import { FormattedContent } from './FormattedContent';

export interface DocumentReferenceViewerProps {
  file: FileTreeNode;
  userId?: string;
  mode: 'floating-sidebar' | 'tab';
  onClose: () => void;
  onExpandToTab?: (file: FileTreeNode) => void;
  onFloatSideBySide?: (file: FileTreeNode) => void;
  onInsertReferenceIntoDoc?: (file: FileTreeNode) => void;
  onSaveFileContent?: (fileId: string, newContent: string) => void;
}

type ViewerCategory =
  | 'pdf'
  | 'image'
  | 'csv'
  | 'markdown'
  | 'json'
  | 'html'
  | 'code'
  | 'text'
  | 'binary';

function hasStoragePlaceholderMarker(content?: string): boolean {
  if (!content) return false;
  const trimmed = content.trim();
  return (
    trimmed.startsWith('[Stored in Supabase Storage:') ||
    trimmed.startsWith('[Binary / Media Asset') ||
    trimmed.startsWith('[Private Vault File:')
  );
}

const KNOWN_BINARY_EXTENSIONS = new Set([
  'zip', 'tar', 'gz', 'bz2', 'xz', '7z', 'rar', 'exe', 'dll', 'so', 'dylib', 'bin',
  'woff', 'woff2', 'ttf', 'otf', 'eot', 'mp4', 'mkv', 'avi', 'mov', 'webm',
  'mp3', 'wav', 'flac', 'ogg', 'aac', 'm4a', 'docx', 'xlsx', 'pptx', 'odt', 'ods',
  'sqlite', 'db', 'wasm', 'class', 'pyc', 'o', 'obj',
]);

export function detectViewerCategory(file: FileTreeNode): ViewerCategory {
  const name = (file.name || '').toLowerCase();
  const mime = (file.mimeType || '').toLowerCase();
  const ext = name.includes('.') ? name.split('.').pop() || '' : '';

  if (ext === 'pdf' || mime === 'application/pdf') return 'pdf';
  if (
    ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'ico', 'svg', 'avif'].includes(ext) ||
    mime.startsWith('image/')
  ) {
    return 'image';
  }
  if (['csv', 'tsv'].includes(ext) || mime === 'text/csv' || mime === 'text/tab-separated-values') {
    return 'csv';
  }
  if (['md', 'mdx', 'markdown'].includes(ext) || file.language === 'markdown') {
    return 'markdown';
  }
  if (['json', 'canvas', 'ipynb', 'geojson'].includes(ext) || mime === 'application/json') {
    return 'json';
  }
  if (['html', 'htm'].includes(ext) || mime === 'text/html') {
    return 'html';
  }
  if (
    [
      'py', 'ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'c', 'h', 'cpp', 'hpp', 'cc',
      'rs', 'go', 'java', 'kt', 'swift', 'rb', 'php', 'sh', 'bash', 'zsh', 'sql',
      'yaml', 'yml', 'toml', 'xml', 'css', 'scss', 'v', 'sv', 'vhd',
    ].includes(ext)
  ) {
    return 'code';
  }
  if (
    ['txt', 'log', 'env', 'ini', 'conf', 'tex', 'bib', 'rtf'].includes(ext) ||
    mime.startsWith('text/')
  ) {
    return 'text';
  }
  if (
    KNOWN_BINARY_EXTENSIONS.has(ext) ||
    mime.startsWith('video/') ||
    mime.startsWith('audio/') ||
    mime === 'application/octet-stream'
  ) {
    return 'binary';
  }
  if (
    !hasStoragePlaceholderMarker(file.content) &&
    (typeof file.content === 'string' || (!file.storagePath && !file.publicUrl))
  ) {
    return 'text';
  }
  return 'binary';
}

function parseDelimitedTable(rawText: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < rawText.length; i++) {
    const ch = rawText[i];
    const next = rawText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    rows.push(row);
  }

  return rows.filter((r) => r.some((c) => c.length > 0));
}

function isPlaceholderStorageNote(content?: string): boolean {
  if (!content) return true;
  const trimmed = content.trim();
  return (
    trimmed.startsWith('[Stored in Supabase Storage:') ||
    trimmed.startsWith('[Binary / Media Asset') ||
    trimmed.startsWith('[Private Vault File:')
  );
}

export const DocumentReferenceViewer: React.FC<DocumentReferenceViewerProps> = ({
  file,
  userId,
  mode,
  onClose,
  onExpandToTab,
  onFloatSideBySide,
  onInsertReferenceIntoDoc,
  onSaveFileContent,
}) => {
  const category = useMemo(() => detectViewerCategory(file), [file]);
  const [sidebarWidthMode, setSidebarWidthMode] = useState<'compact' | 'medium' | 'wide'>('medium');
  const [resolvedResourceUrl, setResolvedResourceUrl] = useState<string | null>(file.publicUrl || null);
  const [fetchedTextContent, setFetchedTextContent] = useState<string | null>(null);
  const [isLoadingResource, setIsLoadingResource] = useState<boolean>(false);
  const [resourceError, setResourceError] = useState<string | null>(null);

  const [imageZoom, setImageZoom] = useState<number>(100);
  const [imageCheckerboard, setImageCheckerboard] = useState<boolean>(true);
  const [tableFilter, setTableFilter] = useState<string>('');
  const [showRawMode, setShowRawMode] = useState<boolean>(false);
  const canEditCategory = ['markdown', 'json', 'code', 'text', 'csv', 'html'].includes(category);
  const canEditAsText = Boolean(onSaveFileContent && canEditCategory);
  const effectiveTextContent = useMemo(() => {
    if (fetchedTextContent !== null) return fetchedTextContent;
    if (typeof file.content === 'string' && !isPlaceholderStorageNote(file.content)) {
      return file.content;
    }
    return '';
  }, [fetchedTextContent, file.content]);

  const [isEditingText, setIsEditingText] = useState<boolean>(() =>
    Boolean(onSaveFileContent && canEditCategory && (file.autoEdit || mode === 'tab'))
  );
  const [editorPaneMode, setEditorPaneMode] = useState<'edit' | 'split' | 'preview'>('edit');
  const [wordWrap, setWordWrap] = useState<boolean>(true);
  const [showFindBar, setShowFindBar] = useState<boolean>(false);
  const [findQuery, setFindQuery] = useState<string>('');
  const [replaceQuery, setReplaceQuery] = useState<string>('');
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [formatError, setFormatError] = useState<string | null>(null);
  const [draftText, setDraftText] = useState<string>(file.content || '');
  const [copiedState, setCopiedState] = useState<'ref' | 'content' | null>(null);
  const [refreshNonce, setRefreshNonce] = useState<number>(0);
  const gutterRef = React.useRef<HTMLDivElement>(null);
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);

  const isDirty = isEditingText && draftText !== effectiveTextContent;
  const supportsPreview = category === 'markdown' || category === 'html' || category === 'json';

  const fileStats = useMemo(() => {
    const src = isEditingText ? draftText : effectiveTextContent;
    const lines = src.length === 0 ? 1 : src.split('\n').length;
    const words = src.trim() ? src.trim().split(/\s+/).length : 0;
    const chars = src.length;
    return { lines, words, chars };
  }, [isEditingText, draftText, effectiveTextContent]);

  useEffect(() => {
    setDraftText(effectiveTextContent);
    setIsEditingText(Boolean(onSaveFileContent && canEditCategory && (file.autoEdit || mode === 'tab')));
    setEditorPaneMode(category === 'markdown' ? 'split' : 'edit');
    setTableFilter('');
    setShowRawMode(false);
    setShowFindBar(false);
    setFindQuery('');
    setReplaceQuery('');
    setFormatError(null);
    setLastSavedAt(null);
    setImageZoom(100);
  }, [file.id, file.autoEdit]);

  useEffect(() => {
    if (!isEditingText) {
      setDraftText(effectiveTextContent);
    }
  }, [effectiveTextContent, isEditingText]);

  // Resolve local IndexedDB blob URL first (instant, zero latency, offline-ready), then Supabase signed URL
  useEffect(() => {
    let active = true;
    let revokeFn: (() => void) | null = null;

    const loadResource = async () => {
      setResourceError(null);
      setFetchedTextContent(null);
      setIsLoadingResource(true);

      try {
        const owner = userId || 'anon';
        const localBlobRes = await createFileBlobObjectUrl(owner, file.id);
        if (!active) {
          localBlobRes?.revoke();
          return;
        }

        if (localBlobRes) {
          revokeFn = localBlobRes.revoke;
          setResolvedResourceUrl(localBlobRes.url);

          if (
            ['csv', 'markdown', 'json', 'html', 'code', 'text'].includes(category) &&
            isPlaceholderStorageNote(file.content)
          ) {
            try {
              const resp = await fetch(localBlobRes.url);
              const txt = await resp.text();
              if (active) setFetchedTextContent(txt);
            } catch {}
          }
          setIsLoadingResource(false);
          return;
        }

        let cloudUrl = file.publicUrl || null;
        if (file.storagePath && userId && isAuthenticatedSyncUser(userId)) {
          const fresh = await getSignedWorkspaceFileUrl(file.storagePath, 3600);
          if (fresh) cloudUrl = fresh;
        }

        if (!active) return;

        // Download once from Supabase Storage and cache permanently in local IndexedDB
        if (cloudUrl) {
          try {
            const resp = await fetch(cloudUrl);
            if (resp.ok) {
              const blob = await resp.blob();
              if (!active) return;

              if (blob.size > 0 && blob.size <= 40 * 1024 * 1024) {
                void saveFileBlobToLocal({
                  ownerUid: owner,
                  fileId: file.id,
                  workspaceId: file.workspaceId,
                  name: file.name,
                  mimeType: blob.type || file.mimeType || 'application/octet-stream',
                  sizeBytes: blob.size,
                  blob,
                }).catch(() => {});
              }

              const localObjUrl = URL.createObjectURL(blob);
              revokeFn = () => URL.revokeObjectURL(localObjUrl);
              setResolvedResourceUrl(localObjUrl);

              if (
                ['csv', 'markdown', 'json', 'html', 'code', 'text'].includes(category) &&
                isPlaceholderStorageNote(file.content)
              ) {
                try {
                  const txt = await blob.text();
                  if (active) setFetchedTextContent(txt);
                } catch {}
              }
              return;
            }
          } catch {
            // Fall back to direct URL if fetch is blocked by third-party CORS
          }
        }

        setResolvedResourceUrl(cloudUrl);
      } catch (err: any) {
        if (active) {
          setResourceError(err?.message || 'Unable to load preview for this file.');
        }
      } finally {
        if (active) setIsLoadingResource(false);
      }
    };

    void loadResource();

    return () => {
      active = false;
      if (revokeFn) revokeFn();
    };
  }, [file.id, file.storagePath, file.publicUrl, file.content, userId, category, refreshNonce]);

  const parsedCsv = useMemo(() => {
    if (category !== 'csv' || !effectiveTextContent) return null;
    const isTsv = file.name.toLowerCase().endsWith('.tsv');
    const rows = parseDelimitedTable(effectiveTextContent, isTsv ? '\t' : ',');
    if (rows.length === 0) return null;
    const headers = rows[0];
    const body = rows.slice(1);
    const q = tableFilter.trim().toLowerCase();
    const filteredBody = q
      ? body.filter((r) => r.some((cell) => cell.toLowerCase().includes(q)))
      : body;
    return { headers, body, filteredBody };
  }, [category, effectiveTextContent, file.name, tableFilter]);

  const formattedJson = useMemo(() => {
    const src = isEditingText ? draftText : effectiveTextContent;
    if (category !== 'json' || !src) return src;
    try {
      return JSON.stringify(JSON.parse(src), null, 2);
    } catch {
      return src;
    }
  }, [category, draftText, effectiveTextContent, isEditingText]);

  const saveDraft = (closeAfter = false) => {
    if (!onSaveFileContent) return;
    onSaveFileContent(file.id, draftText);
    setFetchedTextContent(draftText);
    setFormatError(null);
    setLastSavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    if (closeAfter) {
      setIsEditingText(false);
    }
  };

  const handleFormatJson = () => {
    try {
      const parsed = JSON.parse(draftText);
      setDraftText(JSON.stringify(parsed, null, 2));
      setFormatError(null);
    } catch (err: any) {
      setFormatError(err?.message || 'Invalid JSON syntax');
    }
  };

  const findMatchCount = useMemo(() => {
    if (!findQuery) return 0;
    const escaped = findQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const matches = draftText.match(new RegExp(escaped, 'gi'));
    return matches ? matches.length : 0;
  }, [draftText, findQuery]);

  const handleReplaceAll = () => {
    if (!findQuery) return;
    const escaped = findQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    setDraftText((prev) => prev.replace(new RegExp(escaped, 'g'), replaceQuery));
  };

  const handleCopy = async (kind: 'ref' | 'content') => {
    const text =
      kind === 'ref'
        ? `[[${file.name}]]`
        : (isEditingText ? draftText : effectiveTextContent) || resolvedResourceUrl || file.name;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedState(kind);
      setTimeout(() => setCopiedState(null), 1800);
    } catch {}
  };

  const handleDownload = async () => {
    try {
      const contentToSave = isEditingText ? draftText : effectiveTextContent;
      if (canEditCategory && typeof contentToSave === 'string') {
        const blob = new Blob([contentToSave], { type: file.mimeType || 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = file.name;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        return;
      }
      if (resolvedResourceUrl) {
        const a = document.createElement('a');
        a.href = resolvedResourceUrl;
        a.download = file.name;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
    } catch {}
  };

  const renderCategoryIcon = () => {
    switch (category) {
      case 'pdf':
        return <FileText className="w-4 h-4 text-rose-500 dark:text-rose-400 shrink-0" />;
      case 'image':
        return <ImageIcon className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />;
      case 'csv':
        return <FileSpreadsheet className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />;
      case 'json':
        return <FileJson className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />;
      case 'code':
        return <FileCode className="w-4 h-4 text-sky-600 dark:text-cyan-400 shrink-0" />;
      case 'html':
        return <Code2 className="w-4 h-4 text-orange-600 dark:text-orange-400 shrink-0" />;
      default:
        return <FileIcon className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />;
    }
  };

  const sidebarWidthClass =
    sidebarWidthMode === 'compact'
      ? 'w-[360px]'
      : sidebarWidthMode === 'wide'
      ? 'w-[580px]'
      : 'w-[450px]';

  const containerClass =
    mode === 'floating-sidebar'
      ? `${sidebarWidthClass} max-w-[92vw] h-full flex flex-col bg-white/95 dark:bg-[#0c0d12]/95 border border-slate-200 dark:border-neutral-800/90 rounded-2xl shadow-2xl shadow-slate-900/15 dark:shadow-black/70 backdrop-blur-xl overflow-hidden text-slate-900 dark:text-white`
      : 'flex-1 h-full w-full flex flex-col bg-white dark:bg-[#08090d] text-slate-900 dark:text-white overflow-hidden';

  const renderViewerBody = () => {
    if (isLoadingResource && !resolvedResourceUrl && !effectiveTextContent) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center gap-3 text-slate-500 dark:text-neutral-400">
          <RefreshCw className="w-6 h-6 text-indigo-500 dark:text-indigo-400 animate-spin" />
          <p className="text-xs">Loading local file...</p>
        </div>
      );
    }

    if (resourceError && !resolvedResourceUrl && !effectiveTextContent) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center gap-3">
          <FileIcon className="w-8 h-8 text-rose-500 dark:text-rose-400" />
          <p className="text-xs text-rose-600 dark:text-rose-300">{resourceError}</p>
          <button
            type="button"
            onClick={() => setRefreshNonce((n) => n + 1)}
            className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-neutral-900 hover:bg-slate-200 dark:hover:bg-neutral-800 border border-slate-200 dark:border-neutral-700 text-xs text-slate-800 dark:text-white cursor-pointer"
          >
            Retry
          </button>
        </div>
      );
    }

    if (category === 'pdf') {
      if (!resolvedResourceUrl) {
        return (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center gap-3">
            <FileText className="w-10 h-10 text-rose-500/80 dark:text-rose-400/80" />
            <div className="space-y-1 max-w-sm">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">PDF preview unavailable yet</p>
              <p className="text-xs text-slate-500 dark:text-neutral-400">
                Re-import the PDF file into your local vault or refresh to load it.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setRefreshNonce((n) => n + 1)}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white cursor-pointer inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh PDF</span>
            </button>
          </div>
        );
      }

      return (
        <div className="flex-1 flex flex-col min-h-0 bg-slate-100 dark:bg-[#121319]">
          <iframe
            key={`${file.id}-${refreshNonce}`}
            src={resolvedResourceUrl}
            title={file.name}
            className="w-full flex-1 border-0 bg-white"
          />
        </div>
      );
    }

    if (category === 'image') {
      if (!resolvedResourceUrl) {
        return (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center gap-3 text-slate-500 dark:text-neutral-400">
            <ImageIcon className="w-9 h-9 text-emerald-500/70" />
            <p className="text-xs">Image preview unavailable. Try refreshing.</p>
            <button
              type="button"
              onClick={() => setRefreshNonce((n) => n + 1)}
              className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-neutral-900 border border-slate-200 dark:border-neutral-700 text-xs text-slate-800 dark:text-white cursor-pointer"
            >
              Refresh Image
            </button>
          </div>
        );
      }

      return (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="px-3 py-1.5 bg-slate-50 dark:bg-[#0e0f15] border-b border-slate-200 dark:border-neutral-800/80 flex items-center justify-between gap-2 text-[11px] shrink-0">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setImageZoom((z) => Math.max(25, z - 25))}
                className="p-1 rounded hover:bg-slate-200 dark:hover:bg-neutral-800 text-slate-600 dark:text-neutral-300 cursor-pointer"
                title="Zoom Out"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono tabular-nums text-slate-700 dark:text-neutral-300 w-11 text-center">{imageZoom}%</span>
              <button
                type="button"
                onClick={() => setImageZoom((z) => Math.min(300, z + 25))}
                className="p-1 rounded hover:bg-slate-200 dark:hover:bg-neutral-800 text-slate-600 dark:text-neutral-300 cursor-pointer"
                title="Zoom In"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setImageZoom(100)}
                className="px-2 py-0.5 rounded bg-white dark:bg-neutral-900 hover:bg-slate-100 dark:hover:bg-neutral-800 border border-slate-200 dark:border-neutral-800 text-slate-700 dark:text-neutral-300 cursor-pointer ml-1"
              >
                Reset
              </button>
            </div>
            <button
              type="button"
              onClick={() => setImageCheckerboard((v) => !v)}
              className={`px-2 py-0.5 rounded border text-[10px] cursor-pointer ${
                imageCheckerboard
                  ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-300 dark:border-indigo-600/50 text-indigo-700 dark:text-indigo-300'
                  : 'bg-white dark:bg-neutral-900 border-slate-200 dark:border-neutral-800 text-slate-600 dark:text-neutral-400'
              }`}
            >
              Grid BG
            </button>
          </div>
          <div className="flex-1 overflow-auto p-4 flex items-center justify-center custom-scrollbar bg-slate-100 dark:bg-[#08090d]">
            <img
              src={resolvedResourceUrl}
              alt={file.name}
              style={{
                width: imageZoom === 100 ? 'auto' : `${imageZoom}%`,
                maxWidth: imageZoom <= 100 ? '100%' : 'none',
                maxHeight: imageZoom <= 100 ? '100%' : 'none',
              }}
              className="object-contain rounded-lg shadow-xl transition-all duration-150"
            />
          </div>
        </div>
      );
    }

    // INDUSTRIAL-STANDARD LOCAL FILE EDITOR
    if (isEditingText && canEditAsText) {
      const lineCount = Math.max(1, draftText.split('\n').length);
      return (
        <div className="flex-1 flex flex-col min-h-0 bg-white dark:bg-[#090b10]">
          {/* Editor Sub-Toolbar */}
          <div className="px-3 py-1.5 bg-slate-50 dark:bg-[#0f1118] border-b border-slate-200 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2 shrink-0 text-[11px]">
            <div className="flex items-center gap-1.5">
              {supportsPreview && (
                <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/70 dark:bg-white/[0.06] border border-slate-200 dark:border-white/[0.08]">
                  {(['edit', 'split', 'preview'] as const).map((pane) => (
                    <button
                      key={pane}
                      type="button"
                      onClick={() => setEditorPaneMode(pane)}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-medium capitalize transition-colors cursor-pointer ${
                        editorPaneMode === pane
                          ? 'bg-white dark:bg-[#1a1d2a] text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {pane}
                    </button>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowFindBar((v) => !v)}
                className={`px-2 py-1 rounded-md border text-[11px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer ${
                  showFindBar
                    ? 'bg-indigo-50 dark:bg-indigo-500/15 border-indigo-300 dark:border-indigo-500/40 text-indigo-700 dark:text-indigo-300'
                    : 'bg-white dark:bg-white/[0.03] border-slate-200 dark:border-white/10 text-slate-600 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-white/[0.07]'
                }`}
                title="Find & Replace (Cmd/Ctrl+F)"
              >
                <Search className="w-3 h-3" />
                <span className="hidden sm:inline">Find</span>
              </button>

              <button
                type="button"
                onClick={() => setWordWrap((v) => !v)}
                className={`px-2 py-1 rounded-md border text-[11px] font-medium transition-colors cursor-pointer ${
                  wordWrap
                    ? 'bg-indigo-50 dark:bg-indigo-500/15 border-indigo-300 dark:border-indigo-500/40 text-indigo-700 dark:text-indigo-300'
                    : 'bg-white dark:bg-white/[0.03] border-slate-200 dark:border-white/10 text-slate-600 dark:text-neutral-300'
                }`}
                title="Toggle line wrapping"
              >
                Wrap
              </button>

              {category === 'json' && (
                <button
                  type="button"
                  onClick={handleFormatJson}
                  className="px-2 py-1 rounded-md border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] hover:bg-slate-100 dark:hover:bg-white/[0.07] text-slate-700 dark:text-neutral-200 text-[11px] font-medium cursor-pointer"
                  title="Prettify JSON"
                >
                  Format JSON
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleCopy('content')}
                className="px-2 py-1 rounded-md border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] hover:bg-slate-100 dark:hover:bg-white/[0.07] text-slate-700 dark:text-neutral-300 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                title="Copy full file content"
              >
                {copiedState === 'content' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                <span className="hidden sm:inline">{copiedState === 'content' ? 'Copied' : 'Copy'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setDraftText(effectiveTextContent);
                  setIsEditingText(false);
                }}
                className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] hover:bg-slate-100 dark:hover:bg-white/[0.08] text-slate-700 dark:text-neutral-300 text-[11px] font-medium cursor-pointer"
              >
                Read View
              </button>

              <button
                type="button"
                onClick={() => saveDraft(false)}
                className={`px-3 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  isDirty
                    ? 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs'
                    : 'bg-slate-900 dark:bg-white/10 hover:bg-slate-800 dark:hover:bg-white/15 text-white'
                }`}
                title="Save file to local vault (Cmd/Ctrl+S)"
              >
                <Save className="w-3 h-3" />
                <span>{isDirty ? 'Save*' : 'Saved'}</span>
              </button>
            </div>
          </div>

          {/* Find & Replace Drawer */}
          {showFindBar && (
            <div className="px-3 py-2 bg-slate-100/90 dark:bg-[#131622] border-b border-slate-200 dark:border-white/10 flex flex-wrap items-center gap-2 text-xs shrink-0">
              <input
                type="text"
                value={findQuery}
                onChange={(e) => setFindQuery(e.target.value)}
                placeholder="Find..."
                className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#090b10] border border-slate-300 dark:border-white/15 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 w-40"
              />
              <input
                type="text"
                value={replaceQuery}
                onChange={(e) => setReplaceQuery(e.target.value)}
                placeholder="Replace with..."
                className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#090b10] border border-slate-300 dark:border-white/15 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 w-40"
              />
              <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-neutral-400">
                {findQuery ? `${findMatchCount} match${findMatchCount === 1 ? '' : 'es'}` : 'Type to search'}
              </span>
              <button
                type="button"
                onClick={handleReplaceAll}
                disabled={!findQuery || findMatchCount === 0}
                className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-[11px] font-medium cursor-pointer"
              >
                Replace All
              </button>
              <button
                type="button"
                onClick={() => setShowFindBar(false)}
                className="ml-auto p-1 rounded text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                aria-label="Close find bar"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {formatError && (
            <div className="px-3 py-1.5 bg-rose-50 dark:bg-rose-950/50 border-b border-rose-200 dark:border-rose-500/30 text-[11px] text-rose-700 dark:text-rose-200 font-mono">
              JSON Error: {formatError}
            </div>
          )}

          {/* Main Code / Split / Preview Canvas */}
          <div className={`flex-1 min-h-0 flex ${editorPaneMode === 'split' && supportsPreview ? 'flex-col lg:flex-row divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-white/10' : ''}`}>
            {editorPaneMode !== 'preview' && (
              <div className="flex-1 min-w-0 min-h-0 flex overflow-hidden bg-white dark:bg-[#090b10]">
                {/* Synchronized Line Numbers Gutter */}
                <div
                  ref={gutterRef}
                  aria-hidden="true"
                  className="select-none py-3 px-2.5 bg-slate-50 dark:bg-[#0d0f17] border-r border-slate-200 dark:border-white/[0.06] text-right font-mono text-[11px] leading-[1.6] text-slate-400 dark:text-neutral-600 overflow-hidden shrink-0 min-w-[44px] tabular-nums"
                >
                  {Array.from({ length: lineCount }, (_, idx) => (
                    <div key={idx}>{idx + 1}</div>
                  ))}
                </div>

                {/* Industrial Code/Text Editor */}
                <textarea
                  ref={textareaRef}
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                  onScroll={(e) => {
                    if (gutterRef.current) {
                      gutterRef.current.scrollTop = e.currentTarget.scrollTop;
                    }
                  }}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
                      e.preventDefault();
                      e.stopPropagation();
                      saveDraft(false);
                    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
                      e.preventDefault();
                      e.stopPropagation();
                      setShowFindBar(true);
                    } else if (e.key === 'Tab') {
                      e.preventDefault();
                      const el = e.currentTarget;
                      const start = el.selectionStart;
                      const end = el.selectionEnd;
                      const next = `${draftText.slice(0, start)}  ${draftText.slice(end)}`;
                      setDraftText(next);
                      requestAnimationFrame(() => {
                        el.selectionStart = el.selectionEnd = start + 2;
                      });
                    }
                  }}
                  autoFocus
                  placeholder={`Start editing ${file.name}...`}
                  spellCheck={category === 'markdown' || category === 'text'}
                  wrap={wordWrap ? 'soft' : 'off'}
                  className={`flex-1 w-full h-full bg-transparent p-3 text-xs font-mono text-slate-900 dark:text-neutral-100 leading-[1.6] focus:outline-none resize-none custom-scrollbar ${
                    wordWrap ? 'whitespace-pre-wrap' : 'whitespace-pre overflow-x-auto'
                  }`}
                />
              </div>
            )}

            {supportsPreview && editorPaneMode !== 'edit' && (
              <div className="flex-1 min-w-0 min-h-0 flex flex-col bg-slate-50/60 dark:bg-[#0b0d14] overflow-hidden">
                <div className="px-3 py-1 border-b border-slate-200 dark:border-white/[0.06] text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-neutral-400 shrink-0">
                  Live {category.toUpperCase()} Preview
                </div>
                {category === 'html' ? (
                  <iframe
                    sandbox=""
                    srcDoc={draftText || '<p style="font-family:sans-serif;padding:16px">Empty HTML file</p>'}
                    title={`${file.name} preview`}
                    className="w-full flex-1 border-0 bg-white"
                  />
                ) : category === 'json' ? (
                  <pre className="flex-1 overflow-auto p-4 text-xs font-mono text-slate-800 dark:text-neutral-200 custom-scrollbar whitespace-pre-wrap">
                    {formattedJson}
                  </pre>
                ) : (
                  <div className="flex-1 overflow-y-auto p-5 text-sm text-slate-900 dark:text-neutral-100 leading-relaxed custom-scrollbar">
                    <FormattedContent content={draftText || '*Start typing Markdown to see live preview...*'} />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Industrial Status Strip */}
          <div className="px-3 py-1.5 bg-slate-50 dark:bg-[#0e1017] border-t border-slate-200 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-mono tabular-nums text-slate-500 dark:text-neutral-400 shrink-0">
            <div className="flex items-center gap-2.5">
              <span>{fileStats.lines} ln</span>
              <span>·</span>
              <span>{fileStats.words} words</span>
              <span>·</span>
              <span>{fileStats.chars} chars</span>
              <span>·</span>
              <span className="uppercase">{file.language || category}</span>
              <span>·</span>
              <span>UTF-8</span>
            </div>
            <div className="flex items-center gap-2">
              {isDirty ? (
                <span className="text-amber-600 dark:text-amber-400 font-semibold">Unsaved · Press ⌘S</span>
              ) : lastSavedAt ? (
                <span className="text-emerald-600 dark:text-emerald-400">Saved locally {lastSavedAt}</span>
              ) : (
                <span>Local Vault Ready</span>
              )}
            </div>
          </div>
        </div>
      );
    }

    if (category === 'csv' && parsedCsv && !showRawMode) {
      return (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="px-3 py-2 bg-slate-50 dark:bg-[#0e0f15] border-b border-slate-200 dark:border-neutral-800/80 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 px-2.5 py-1 rounded-lg bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 flex-1 max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-400 dark:text-neutral-500 shrink-0" />
              <input
                type="text"
                value={tableFilter}
                onChange={(e) => setTableFilter(e.target.value)}
                placeholder="Filter rows..."
                className="w-full bg-transparent text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-neutral-400 shrink-0">
              <span className="font-mono tabular-nums">
                {parsedCsv.filteredBody.length}/{parsedCsv.body.length} rows
              </span>
              <button
                type="button"
                onClick={() => setShowRawMode(true)}
                className="px-2 py-1 rounded bg-white dark:bg-neutral-900 hover:bg-slate-100 dark:hover:bg-neutral-800 border border-slate-200 dark:border-neutral-700 text-slate-700 dark:text-neutral-200 cursor-pointer"
              >
                Raw
              </button>
            </div>
          </div>
          <div className="flex-1 overflow-auto custom-scrollbar">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-100 dark:bg-[#14161f] border-b border-slate-200 dark:border-neutral-700/80 z-10">
                <tr>
                  <th className="px-2.5 py-2 text-[10px] font-mono text-slate-500 dark:text-neutral-500 border-r border-slate-200 dark:border-neutral-800/80 w-10">
                    #
                  </th>
                  {parsedCsv.headers.map((h, i) => (
                    <th
                      key={i}
                      className="px-3 py-2 font-semibold text-indigo-700 dark:text-cyan-300 border-r border-slate-200 dark:border-neutral-800/80 whitespace-nowrap"
                    >
                      {h || `Col ${i + 1}`}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-neutral-800/60">
                {parsedCsv.filteredBody.slice(0, 500).map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-slate-50 dark:hover:bg-indigo-950/25 transition-colors">
                    <td className="px-2.5 py-1.5 font-mono text-[10px] text-slate-400 dark:text-neutral-500 border-r border-slate-200 dark:border-neutral-800/60 tabular-nums">
                      {rIdx + 1}
                    </td>
                    {parsedCsv.headers.map((_, cIdx) => (
                      <td
                        key={cIdx}
                        className="px-3 py-1.5 text-slate-800 dark:text-neutral-200 border-r border-slate-200 dark:border-neutral-800/60 max-w-[260px] truncate"
                        title={row[cIdx] || ''}
                      >
                        {row[cIdx] || ''}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    if (category === 'html') {
      return (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="px-3 py-1.5 bg-slate-50 dark:bg-[#0e0f15] border-b border-slate-200 dark:border-neutral-800/80 flex items-center justify-between text-[11px] shrink-0">
            <span className="text-slate-600 dark:text-neutral-400">
              {showRawMode ? 'HTML Source (Escaped)' : 'Sandboxed HTML Preview'}
            </span>
            <button
              type="button"
              onClick={() => setShowRawMode((v) => !v)}
              className="px-2 py-0.5 rounded bg-white dark:bg-neutral-900 hover:bg-slate-100 dark:hover:bg-neutral-800 border border-slate-200 dark:border-neutral-700 text-slate-700 dark:text-neutral-200 cursor-pointer"
            >
              {showRawMode ? 'Preview' : 'View Source'}
            </button>
          </div>
          {showRawMode ? (
            <pre className="flex-1 overflow-auto p-4 text-xs font-mono text-slate-800 dark:text-neutral-200 whitespace-pre-wrap custom-scrollbar bg-white dark:bg-[#090a0f]">
              {effectiveTextContent}
            </pre>
          ) : (
            <iframe
              sandbox=""
              srcDoc={effectiveTextContent || '<p style="font-family:sans-serif;padding:16px">Empty HTML file</p>'}
              title={file.name}
              className="w-full flex-1 border-0 bg-white"
            />
          )}
        </div>
      );
    }

    if (category === 'markdown' && !showRawMode && effectiveTextContent) {
      return (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="px-3 py-1.5 bg-slate-50 dark:bg-[#0e0f15] border-b border-slate-200 dark:border-neutral-800/80 flex items-center justify-between text-[11px] shrink-0">
            <span className="text-slate-600 dark:text-neutral-400 flex items-center gap-1.5">
              <Eye className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400" />
              <span>Formatted Markdown</span>
            </span>
            <button
              type="button"
              onClick={() => setShowRawMode(true)}
              className="px-2 py-0.5 rounded bg-white dark:bg-neutral-900 hover:bg-slate-100 dark:hover:bg-neutral-800 border border-slate-200 dark:border-neutral-700 text-slate-700 dark:text-neutral-200 cursor-pointer"
            >
              Raw Source
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-5 text-sm text-slate-900 dark:text-neutral-100 leading-relaxed custom-scrollbar bg-white dark:bg-[#0a0b10]">
            <FormattedContent content={effectiveTextContent} />
          </div>
        </div>
      );
    }

    if (['code', 'json', 'text', 'markdown', 'csv'].includes(category)) {
      const displayText = category === 'json' && !showRawMode ? formattedJson : effectiveTextContent;
      const lines = (displayText || '').split('\n');
      return (
        <div className="flex-1 flex flex-col min-h-0">
          {(category === 'markdown' || category === 'csv') && (
            <div className="px-3 py-1.5 bg-slate-50 dark:bg-[#0e0f15] border-b border-slate-200 dark:border-neutral-800/80 flex items-center justify-between text-[11px] shrink-0">
              <span className="text-slate-600 dark:text-neutral-400">Raw Source View</span>
              <button
                type="button"
                onClick={() => setShowRawMode(false)}
                className="px-2 py-0.5 rounded bg-white dark:bg-neutral-900 hover:bg-slate-100 dark:hover:bg-neutral-800 border border-slate-200 dark:border-neutral-700 text-slate-700 dark:text-neutral-200 cursor-pointer inline-flex items-center gap-1"
              >
                <TableIcon className="w-3 h-3" />
                <span>Formatted View</span>
              </button>
            </div>
          )}
          <div
            onDoubleClick={() => {
              if (canEditAsText) setIsEditingText(true);
            }}
            className="flex-1 overflow-auto bg-white dark:bg-[#090a0f] p-3 font-mono text-xs text-slate-800 dark:text-neutral-200 custom-scrollbar"
          >
            {displayText ? (
              <table className="w-full border-collapse">
                <tbody>
                  {lines.map((line, idx) => (
                    <tr key={idx} className="hover:bg-slate-100/70 dark:hover:bg-white/[0.03]">
                      <td className="select-none pr-3 text-right text-[10px] text-slate-400 dark:text-neutral-600 align-top w-10 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="whitespace-pre-wrap break-words text-slate-800 dark:text-neutral-200">
                        {line || ' '}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="h-full flex flex-col items-center justify-center p-8 text-center gap-3 text-slate-500 dark:text-neutral-500">
                <p className="text-xs">Empty local file</p>
                {canEditAsText && (
                  <button
                    type="button"
                    onClick={() => setIsEditingText(true)}
                    className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Open Local Editor</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      );
    }

    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center gap-4 bg-slate-50 dark:bg-[#0a0b10]">
        <div className="w-14 h-14 rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-500/30 flex items-center justify-center">
          {renderCategoryIcon()}
        </div>
        <div className="space-y-1 max-w-sm">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">{file.name}</h3>
          <p className="text-xs text-slate-500 dark:text-neutral-400">
            {file.mimeType || 'Binary reference file'} · {file.size || 'Stored locally'}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-neutral-500 pt-1">
            Inline browser preview isn&apos;t supported for this binary format. You can download or insert a workspace citation into your active note.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {resolvedResourceUrl && (
            <button
              type="button"
              onClick={handleDownload}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download File</span>
            </button>
          )}
          {onInsertReferenceIntoDoc && (
            <button
              type="button"
              onClick={() => onInsertReferenceIntoDoc(file)}
              className="px-3.5 py-2 rounded-xl bg-white dark:bg-neutral-900 hover:bg-slate-100 dark:hover:bg-neutral-800 border border-slate-200 dark:border-neutral-700 text-xs font-semibold text-slate-800 dark:text-neutral-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <PlusCircle className="w-3.5 h-3.5 text-sky-600 dark:text-cyan-400" />
              <span>Cite in Note</span>
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <aside
      aria-label={`Local file editor for ${file.name}`}
      className={containerClass}
    >
      {/* Header Bar */}
      <div className="px-3 py-2.5 bg-slate-50 dark:bg-[#111218] border-b border-slate-200 dark:border-neutral-800/90 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {renderCategoryIcon()}
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 dark:text-white truncate flex items-center gap-1.5" title={file.name}>
              <span className="truncate">{file.name}</span>
              {isDirty && (
                <span className="text-[10px] font-mono text-amber-600 dark:text-amber-400 shrink-0">
                  ● Modified
                </span>
              )}
            </div>
            <div className="text-[10px] text-slate-500 dark:text-neutral-400 flex items-center gap-1.5 truncate">
              <span className="uppercase font-mono text-indigo-600 dark:text-indigo-300">{category}</span>
              {file.size && (
                <>
                  <span>·</span>
                  <span>{file.size}</span>
                </>
              )}
              <span>·</span>
              <span>{mode === 'floating-sidebar' ? 'Side-by-Side' : 'Local File Mode'}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {mode === 'floating-sidebar' && (
            <div className="hidden sm:flex items-center bg-white dark:bg-black/50 border border-slate-200 dark:border-neutral-800 rounded-lg p-0.5 mr-1 text-[10px] font-mono">
              {(['compact', 'medium', 'wide'] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setSidebarWidthMode(sz)}
                  className={`px-1.5 py-0.5 rounded cursor-pointer uppercase transition-colors ${
                    sidebarWidthMode === sz
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                  title={`Sidebar width: ${sz}`}
                >
                  {sz[0]}
                </button>
              ))}
            </div>
          )}

          {canEditAsText && !isEditingText && (
            <button
              type="button"
              onClick={() => setIsEditingText(true)}
              className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
              title="Edit local file"
            >
              <Edit3 className="w-3 h-3" />
              <span>Edit</span>
            </button>
          )}

          {onInsertReferenceIntoDoc && (
            <button
              type="button"
              onClick={() => onInsertReferenceIntoDoc(file)}
              className="px-2 py-1 rounded-lg bg-sky-50 dark:bg-cyan-500/15 hover:bg-sky-100 dark:hover:bg-cyan-500/25 border border-sky-200 dark:border-cyan-500/30 text-sky-700 dark:text-cyan-300 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
              title="Insert citation reference into active document"
            >
              <PlusCircle className="w-3 h-3" />
              <span className="hidden md:inline">Cite</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => handleCopy('ref')}
            className="p-1.5 rounded-lg hover:bg-slate-200/80 dark:hover:bg-neutral-800 text-slate-600 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white cursor-pointer"
            title="Copy wikilink reference"
          >
            {copiedState === 'ref' ? (
              <Check className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </button>

          {(resolvedResourceUrl || effectiveTextContent || isEditingText) && (
            <button
              type="button"
              onClick={handleDownload}
              className="p-1.5 rounded-lg hover:bg-slate-200/80 dark:hover:bg-neutral-800 text-slate-600 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white cursor-pointer"
              title="Download local file"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
          )}

          {mode === 'floating-sidebar' && onExpandToTab && (
            <button
              type="button"
              onClick={() => onExpandToTab(file)}
              className="px-2 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer shadow-xs"
              title="Expand file into full editor tab"
            >
              <Maximize2 className="w-3 h-3" />
              <span className="hidden sm:inline">Expand</span>
            </button>
          )}

          {mode === 'tab' && onFloatSideBySide && (
            <button
              type="button"
              onClick={() => onFloatSideBySide(file)}
              className="px-2.5 py-1 rounded-lg bg-slate-200/80 dark:bg-white/[0.08] hover:bg-slate-300/80 dark:hover:bg-white/[0.14] text-slate-800 dark:text-white text-[11px] font-medium flex items-center gap-1.5 cursor-pointer"
              title="Dock into Right Floating Sidebar for side-by-side viewing"
            >
              <PanelRight className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Side-by-Side</span>
            </button>
          )}

          {resolvedResourceUrl && category === 'pdf' && (
            <a
              href={resolvedResourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="p-1.5 rounded-lg hover:bg-slate-200/80 dark:hover:bg-neutral-800 text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              title="Open raw URL in browser"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/70 text-slate-500 dark:text-neutral-400 hover:text-rose-600 dark:hover:text-rose-300 cursor-pointer"
            title={mode === 'floating-sidebar' ? 'Close reference sidebar' : 'Close file tab'}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main Content */}
      {renderViewerBody()}
    </aside>
  );
};
