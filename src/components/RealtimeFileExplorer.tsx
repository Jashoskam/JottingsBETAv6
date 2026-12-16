import React, { useState, useEffect, useRef } from 'react';
import {
  Folder,
  FolderOpen,
  FolderPlus,
  FileCode,
  FileText,
  FileJson,
  Image as ImageIcon,
  Settings,
  Terminal,
  FilePlus,
  MoreVertical,
  Edit3,
  Trash2,
  Play,
  ChevronRight,
  ChevronDown,
  Search,
  File,
  RefreshCw,
  Code2,
  X,
  Check,
  Upload,
  Layers,
  Database,
  Sparkles,
  Zap,
  Globe,
  Share2,
  Star,
  Bookmark,
  Network,
  Workflow,
  BrainCircuit,
  Move,
  CheckSquare,
  FolderInput,
  FileSpreadsheet,
  ListOrdered,
} from 'lucide-react';
import { ContentBlock, Workspace, JotDocument } from '../types';
import {
  InlineFileNameSpotlight,
  ensureDefaultMdExtension,
} from './InlineFileNameSpotlight';
import {
  CLIENT_INSTANCE_ID,
  resolveSyncUserId,
  isAuthenticatedSyncUser,
  getSignedWorkspaceFileUrl,
  fetchWorkspaceFiles,
  saveWorkspaceFile,
  saveWorkspaceFilesBatch,
  deleteWorkspaceFile,
  uploadFileToSupabaseStorage,
  WorkspaceFileRecord,
} from '../lib/supabase';
import {
  enqueueOfflineAction,
  getRealtimeTreeStorageKey,
  removeOfflineActionsByTargets,
} from '../utils/offlineStorage';
import { saveFileBlobToLocal, deleteFileBlobFromLocal } from '../utils/fileBlobStorage';
import { readSyncCursor } from '../utils/supabaseEgressGuard';

export interface FileTreeNode {
  id: string;
  name: string;
  type: 'file' | 'folder';
  parentId: string | null;
  workspaceId?: string;
  content?: string;
  language?: string;
  mimeType?: string;
  sizeBytes?: number;
  size?: string;
  updatedAt?: string;
  isExpanded?: boolean;
  childrenIds?: string[];
  isJottingFile?: boolean;
  blockId?: string;
  isStarred?: boolean;
  storagePath?: string;
  publicUrl?: string;
  autoEdit?: boolean;
  openAsTab?: boolean;
}

interface RealtimeFileExplorerProps {
  userId?: string;
  blocks?: ContentBlock[];
  workspaces?: Workspace[];
  activeWorkspaceId?: string;
  activeDocId?: string;
  documentTitle?: string;
  allDocs?: JotDocument[];
  onOpenFile?: (node: FileTreeNode) => void;
  onOpenReferenceFile?: (node: FileTreeNode) => void;
  onRunFile?: (node: FileTreeNode) => void;
  onDeleteDocument?: (docId: string) => void;
  onRenameDocument?: (docId: string, newTitle: string) => void;
  onBulkDeleteDocuments?: (docIds: string[]) => void;
  onBulkMoveDocuments?: (docIds: string[], targetWorkspaceId: string) => void;
  onCreateWorkspaceDir?: (workspaceName: string) => void;
  onSelectWorkspace?: (wsId: string) => void;
  onRenameWorkspace?: (wsId: string, newName: string) => void;
  onAddToWorkspaceContext?: (node: FileTreeNode) => void;
  inlineCreateRequest?: { nonce: number; preferJottingsFolder?: boolean } | null;
}

export const RealtimeFileExplorer: React.FC<RealtimeFileExplorerProps> = ({
  userId: propUserId,
  blocks = [],
  workspaces = [],
  activeWorkspaceId,
  activeDocId,
  documentTitle = 'Untitled Workspace',
  allDocs = [],
  onOpenFile,
  onOpenReferenceFile,
  onRunFile,
  onDeleteDocument,
  onRenameDocument,
  onBulkDeleteDocuments,
  onBulkMoveDocuments,
  onCreateWorkspaceDir,
  onSelectWorkspace,
  onRenameWorkspace,
  onAddToWorkspaceContext,
  inlineCreateRequest,
}) => {
  const effectiveUserId = resolveSyncUserId(propUserId);
  const canSyncCloud = isAuthenticatedSyncUser(effectiveUserId);
  const treeStorageKey = getRealtimeTreeStorageKey(canSyncCloud ? effectiveUserId : null);
  const workspacesRef = useRef<Workspace[]>(workspaces);
  workspacesRef.current = workspaces;

  const nodeToWorkspaceFile = (n: FileTreeNode): Omit<WorkspaceFileRecord, 'userId'> => ({
    id: n.id,
    workspaceId: n.workspaceId,
    parentId: n.parentId ?? null,
    name: n.name,
    nodeType: n.type,
    mimeType: n.mimeType,
    language: n.language,
    content: n.content,
    storagePath: n.storagePath,
    publicUrl: n.publicUrl,
    sizeBytes: n.sizeBytes,
    sizeLabel: n.size,
    isExpanded: n.isExpanded ?? true,
    isStarred: Boolean(n.isStarred),
    isJottingFile: Boolean(n.isJottingFile),
  });

  const persistWorkspaceNode = (n: FileTreeNode) => {
    if (!canSyncCloud || !effectiveUserId || n.isJottingFile) return;
    const record = nodeToWorkspaceFile(n);
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      enqueueOfflineAction({
        type: 'SAVE_WORKSPACE_FILE',
        userId: effectiveUserId,
        entityId: record.id,
        payload: record,
      });
      return;
    }
    saveWorkspaceFile(effectiveUserId, record)
      .then((ok) => {
        if (ok) {
          removeOfflineActionsByTargets([{ domain: 'workspace_file', key: record.id }]);
        } else {
          enqueueOfflineAction({
            type: 'SAVE_WORKSPACE_FILE',
            userId: effectiveUserId,
            entityId: record.id,
            payload: record,
          });
        }
      })
      .catch(() => {
        enqueueOfflineAction({
          type: 'SAVE_WORKSPACE_FILE',
          userId: effectiveUserId,
          entityId: record.id,
          payload: record,
        });
      });
  };

  const persistWorkspaceNodesBatch = (list: FileTreeNode[]) => {
    const valid = list.filter((n) => !n.isJottingFile && !n.id.startsWith('jotting-doc-'));
    if (!canSyncCloud || !effectiveUserId || valid.length === 0) return;
    const records = valid.map(nodeToWorkspaceFile);
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      records.forEach((r) =>
        enqueueOfflineAction({
          type: 'SAVE_WORKSPACE_FILE',
          userId: effectiveUserId,
          entityId: r.id,
          payload: r,
        })
      );
      return;
    }
    saveWorkspaceFilesBatch(effectiveUserId, records)
      .then((ok) => {
        if (ok) {
          removeOfflineActionsByTargets(
            records.map((r) => ({ domain: 'workspace_file', key: r.id }))
          );
        } else {
          records.forEach((r) =>
            enqueueOfflineAction({
              type: 'SAVE_WORKSPACE_FILE',
              userId: effectiveUserId,
              entityId: r.id,
              payload: r,
            })
          );
        }
      })
      .catch(() => {});
  };

  const removeWorkspaceNodeRemote = (dn: FileTreeNode) => {
    if (!canSyncCloud || !effectiveUserId || dn.isJottingFile) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      enqueueOfflineAction({
        type: 'DELETE_WORKSPACE_FILE',
        userId: effectiveUserId,
        entityId: dn.id,
        payload: { id: dn.id, storagePath: dn.storagePath },
      });
      return;
    }
    deleteWorkspaceFile(effectiveUserId, dn.id, dn.storagePath)
      .then((ok) => {
        if (ok) {
          removeOfflineActionsByTargets([{ domain: 'workspace_file', key: dn.id }]);
        } else {
          enqueueOfflineAction({
            type: 'DELETE_WORKSPACE_FILE',
            userId: effectiveUserId,
            entityId: dn.id,
            payload: { id: dn.id, storagePath: dn.storagePath },
          });
        }
      })
      .catch(() => {});
  };

  const workspaceFileToNode = (rec: WorkspaceFileRecord): FileTreeNode => ({
    id: rec.id,
    name: rec.name,
    type: rec.nodeType,
    parentId: rec.parentId ?? null,
    workspaceId: rec.workspaceId,
    content: rec.content,
    language: rec.language,
    mimeType: rec.mimeType,
    sizeBytes: rec.sizeBytes,
    size: rec.sizeLabel,
    isExpanded: rec.isExpanded ?? true,
    isStarred: Boolean(rec.isStarred),
    isJottingFile: Boolean(rec.isJottingFile),
    storagePath: rec.storagePath,
    publicUrl: rec.publicUrl,
    updatedAt: rec.updatedAt
      ? new Date(rec.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  });
  // Construct real workspaces directory tree without dummy files
  const buildRealWorkspaceNodes = (): FileTreeNode[] => {
    const list: FileTreeNode[] = [];

    const effectiveWorkspaces: Partial<Workspace>[] = workspaces.length > 0
      ? workspaces
      : [{ id: activeWorkspaceId || 'ws-main', name: 'main-workspace', description: 'Primary collaborative environment' }];

    effectiveWorkspaces.forEach((ws) => {
      const wsId = ws.id || 'ws-main';
      const wsName = ws.name || 'My Workspace';

      // Workspace Root Folder
      list.push({
        id: wsId,
        name: wsName,
        type: 'folder',
        parentId: null,
        workspaceId: wsId,
        isExpanded: true,
      });

      // Asset Folder
      list.push({
        id: `${wsId}-assets`,
        name: 'assets',
        type: 'folder',
        parentId: wsId,
        workspaceId: wsId,
        isExpanded: false,
      });

      // Jottings Folder
      list.push({
        id: `${wsId}-jottings`,
        name: 'jottings',
        type: 'folder',
        parentId: wsId,
        workspaceId: wsId,
        isExpanded: true,
      });

      // Src Folder
      list.push({
        id: `${wsId}-src`,
        name: 'src',
        type: 'folder',
        parentId: wsId,
        workspaceId: wsId,
        isExpanded: true,
      });

      // Add real document files to jottings directory
      const wsDocs = (allDocs || []).filter((d) => 
        (d.workspaceId === wsId) || (!d.workspaceId && (wsId.includes('main') || wsId.includes('default')))
      );
      wsDocs.forEach((d) => {
        list.push({
          id: `jotting-doc-${d.id}`,
          name: `${d.title || 'Untitled'}.md`,
          type: 'file',
          parentId: `${wsId}-jottings`,
          workspaceId: wsId,
          language: 'markdown',
          isJottingFile: true,
          content: (d.blocks || []).map((b) => b.content || '').join('\n\n'),
          size: `${Math.max(0.1, Math.round(((d.blocks || []).reduce((acc, b) => acc + (b.content?.length || 0), 0) || 50) / 102.4) / 10)} KB`,
          updatedAt: new Date(d.updatedAt || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        });
      });

      // Graph Finder Master Node
      list.push({
        id: `graph-finder-file`,
        name: 'Graph Finder.canvas',
        type: 'file',
        parentId: `${wsId}-jottings`,
        workspaceId: wsId,
        language: 'json',
        isJottingFile: true,
        content: `# Graph Finder\n\nInteractive Workspace Knowledge Graph Finder.\n`,
        size: '250 B',
        updatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      });

      // README.md File
      list.push({
        id: `${wsId}-readme`,
        name: 'README.md',
        type: 'file',
        parentId: wsId,
        workspaceId: wsId,
        language: 'markdown',
        content: `# Workspace: ${ws.name || 'Main Workspace'}\n\n${ws.description || 'Local & Cloud Workspace.'}\n\n## Structure\n- **assets/**: Media & static assets\n- **jottings/**: Synced document notes\n- **src/**: Executable code files & models\n`,
        size: '220 B',
        updatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      });
    });

    return list;
  };

  const reconcileNodesWithWorkspaces = (list: FileTreeNode[], wsList: Workspace[]): FileTreeNode[] => {
    if (!wsList || wsList.length === 0) return list;
    const wsById = new Map(wsList.map((w) => [w.id, w]));
    const hasDummyMain = !wsById.has('ws-main');

    let next = list
      .filter((n) => {
        if (hasDummyMain && (n.id === 'ws-main' || n.workspaceId === 'ws-main')) {
          return false;
        }
        return true;
      })
      .map((n) => {
        if (n.parentId === null && n.type === 'folder') {
          const matchedWs = wsById.get(n.id) || (n.workspaceId ? wsById.get(n.workspaceId) : undefined);
          if (matchedWs) {
            const desiredName = matchedWs.name || n.name;
            if (n.name !== desiredName) {
              return { ...n, name: desiredName };
            }
          }
        }
        return n;
      });

    const existingRootIds = new Set(next.filter((n) => n.parentId === null).map((n) => n.id));
    for (const ws of wsList) {
      if (!existingRootIds.has(ws.id)) {
        const wsName = ws.name || 'Workspace';
        next.push(
          {
            id: ws.id,
            name: wsName,
            type: 'folder',
            parentId: null,
            workspaceId: ws.id,
            isExpanded: true,
          },
          {
            id: `${ws.id}-assets`,
            name: 'assets',
            type: 'folder',
            parentId: ws.id,
            workspaceId: ws.id,
            isExpanded: false,
          },
          {
            id: `${ws.id}-jottings`,
            name: 'jottings',
            type: 'folder',
            parentId: ws.id,
            workspaceId: ws.id,
            isExpanded: true,
          },
          {
            id: `${ws.id}-src`,
            name: 'src',
            type: 'folder',
            parentId: ws.id,
            workspaceId: ws.id,
            isExpanded: true,
          },
          {
            id: `${ws.id}-readme`,
            name: 'README.md',
            type: 'file',
            parentId: ws.id,
            workspaceId: ws.id,
            language: 'markdown',
            content: `# ${wsName}\n\n${ws.description || 'Workspace directory'}\n`,
            size: '140 B',
            updatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          }
        );
      }
    }

    return next;
  };

  const loadInitialNodesForKey = (storageKey: string): FileTreeNode[] => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const cleaned = parsed.filter(
            (n) =>
              !n.id.includes('jotting-file') &&
              !n.name.includes('jotting-block') &&
              !n.name.includes('block-') &&
              !n.id.includes('-block-') &&
              !/jotting-block/i.test(n.name) &&
              !/jotting-file/i.test(n.id)
          );
          if (cleaned.length > 0) return reconcileNodesWithWorkspaces(cleaned, workspacesRef.current);
        }
      }
    } catch (e) {
      console.error('Failed to parse saved file tree:', e);
    }
    return buildRealWorkspaceNodes();
  };

  const [nodes, setNodes] = useState<FileTreeNode[]>(() => loadInitialNodesForKey(treeStorageKey));

  // Reset / reload tree when authenticated user changes so file trees never leak across accounts
  const prevTreeKeyRef = useRef<string>(treeStorageKey);
  useEffect(() => {
    if (prevTreeKeyRef.current !== treeStorageKey) {
      prevTreeKeyRef.current = treeStorageKey;
      setNodes(loadInitialNodesForKey(treeStorageKey));
    }
  }, [treeStorageKey]);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  // Auto-sync selected file in explorer with activeDocId and auto-expand containing folder
  useEffect(() => {
    if (activeDocId) {
      const targetId = `jotting-doc-${activeDocId}`;
      const found = nodes.find(
        (n) => n.id === targetId || n.id === activeDocId || n.id === `${targetId}-mindmap`
      );
      if (found) {
        setSelectedNodeId(found.id);
        if (found.parentId) {
          setNodes((prev) =>
            prev.map((n) => (n.id === found.parentId && !n.isExpanded ? { ...n, isExpanded: true } : n))
          );
        }
      }
    }
  }, [activeDocId, nodes.length]);

  const [searchQuery, setSearchQuery] = useState('');

  // Context Menu state
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    targetNodeId: string | null;
  } | null>(null);

  // Modals & Inputs (createFile and rename are now inline inside the directory tree)
  const [activeModal, setActiveModal] = useState<
    'createFolder' | 'createWorkspace' | 'fileEditor' | 'confirmResetTree' | null
  >(null);
  const [inputValue, setInputValue] = useState('');
  const [targetParentId, setTargetParentId] = useState<string | null>(null);
  const [editingFile, setEditingFile] = useState<FileTreeNode | null>(null);
  const [fileContent, setFileContent] = useState('');

  // Inline Create File & Rename state (no dialog box; blurs everything else with arrow cue)
  const [inlineEdit, setInlineEdit] = useState<{
    mode: 'createFile' | 'rename';
    parentId: string | null;
    nodeId?: string;
    isFolder?: boolean;
    value: string;
  } | null>(null);
  const inlineRowRef = useRef<HTMLDivElement | null>(null);
  const inlineInputRef = useRef<HTMLInputElement | null>(null);
  const lastInlineRequestNonceRef = useRef<number | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const broadcastChannelRef = useRef<BroadcastChannel | null>(null);

  // Drag and drop state for moving files and folders into directories
  const [draggedNodeId, setDraggedNodeId] = useState<string | null>(null);
  const [dragOverFolderId, setDragOverFolderId] = useState<string | null>(null);
  const [dropNotification, setDropNotification] = useState<{ message: string; type: 'success' | 'info' } | null>(null);

  // Bulk Selection Mode for Document Jottings
  const [isBulkMode, setIsBulkMode] = useState(false);
  const [selectedDocIds, setSelectedDocIds] = useState<Set<string>>(new Set());
  const [isBulkMoveModalOpen, setIsBulkMoveModalOpen] = useState(false);
  const [targetBulkWorkspaceId, setTargetBulkWorkspaceId] = useState<string>(() => {
    return activeWorkspaceId || workspaces[0]?.id || 'ws-default-my-workspace';
  });

  useEffect(() => {
    const validIds = new Set(workspaces.map((w) => w.id));
    if (activeWorkspaceId && validIds.has(activeWorkspaceId)) {
      setTargetBulkWorkspaceId(activeWorkspaceId);
    } else if (!validIds.has(targetBulkWorkspaceId) && workspaces[0]?.id) {
      setTargetBulkWorkspaceId(workspaces[0].id);
    }
  }, [activeWorkspaceId, workspaces]);

  const toggleDocSelection = (docId: string) => {
    setSelectedDocIds((prev) => {
      const next = new Set(prev);
      if (next.has(docId)) {
        next.delete(docId);
      } else {
        next.add(docId);
      }
      return next;
    });
  };

  const handleSelectAllDocs = () => {
    const activeRoot = getActiveWorkspaceRootNode(nodes);
    const activeScopeId = activeRoot?.workspaceId || activeRoot?.id || activeWorkspaceId;
    const scopedDocIds = new Set<string>();
    nodes.forEach((n) => {
      const inScope = !activeScopeId || n.workspaceId === activeScopeId || n.id === activeRoot?.id;
      if (inScope && (n.id.startsWith('jotting-doc-') || n.isJottingFile)) {
        const docId = n.id.replace('jotting-doc-', '').replace(/-mindmap$/, '');
        if (allDocs.some((d) => d.id === docId)) {
          scopedDocIds.add(docId);
        }
      }
    });
    setSelectedDocIds(scopedDocIds);
  };

  const handleClearSelection = () => {
    setSelectedDocIds(new Set());
  };

  const handleExecuteBulkDelete = () => {
    if (selectedDocIds.size === 0) return;
    const docIdsArray = Array.from(selectedDocIds);
    if (onBulkDeleteDocuments) {
      onBulkDeleteDocuments(docIdsArray);
    } else if (onDeleteDocument) {
      docIdsArray.forEach((id) => onDeleteDocument(id));
    }
    setSelectedDocIds(new Set());
    setIsBulkMode(false);
  };

  const handleExecuteBulkMove = (workspaceId: string) => {
    if (selectedDocIds.size === 0 || !workspaceId) return;
    const docIdsArray = Array.from(selectedDocIds);

    if (onBulkMoveDocuments) {
      onBulkMoveDocuments(docIdsArray, workspaceId);
    }

    // Update nodes in tree
    setNodes((prev) => {
      const jottingFolder = prev.find((n) => n.name === 'jottings' && (n.parentId === workspaceId || n.workspaceId === workspaceId));
      const targetParentId = jottingFolder ? jottingFolder.id : workspaceId;

      const updated = prev.map((n) => {
        const matchingDocId = docIdsArray.find((id) => n.id === `jotting-doc-${id}` || n.id === id);
        if (matchingDocId) {
          return {
            ...n,
            parentId: targetParentId,
            workspaceId,
            updatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          };
        }
        return n;
      });
      return updated;
    });

    const targetWsName = workspaces.find((w) => w.id === workspaceId)?.name || 'target workspace';
    setDropNotification({
      message: `Moved ${docIdsArray.length} notes into "${targetWsName}"`,
      type: 'success',
    });
    setTimeout(() => setDropNotification(null), 3000);

    setSelectedDocIds(new Set());
    setIsBulkMoveModalOpen(false);
    setIsBulkMode(false);
  };

  // Helper: prevent cycle when dragging folder into its own descendant
  const isDescendant = (allNodes: FileTreeNode[], parentId: string, candidateChildId: string): boolean => {
    if (parentId === candidateChildId) return true;
    const children = allNodes.filter((n) => n.parentId === parentId);
    for (const child of children) {
      if (child.id === candidateChildId) return true;
      if (child.type === 'folder' && isDescendant(allNodes, child.id, candidateChildId)) {
        return true;
      }
    }
    return false;
  };

  // Move a file or folder into a directory
  const handleMoveNode = (sourceId: string, targetFolderId: string | null) => {
    const sourceNode = nodes.find((n) => n.id === sourceId);
    if (!sourceNode) return;

    // Disallow dropping on current parent
    if (sourceNode.parentId === targetFolderId) return;

    // Disallow dropping into self or into any child/grandchild folder
    if (targetFolderId && isDescendant(nodes, sourceId, targetFolderId)) {
      return;
    }

    let targetFolder: FileTreeNode | undefined;
    if (targetFolderId) {
      targetFolder = nodes.find((n) => n.id === targetFolderId);
      if (!targetFolder || targetFolder.type !== 'folder') return;
    }

    let movedNode: FileTreeNode | undefined;
    const updated = nodes.map((n) => {
      if (n.id === sourceId) {
        movedNode = {
          ...n,
          parentId: targetFolderId,
          workspaceId: targetFolder?.workspaceId || n.workspaceId,
          updatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };
        return movedNode;
      }
      // Auto-expand target directory so moved item is visible
      if (targetFolderId && n.id === targetFolderId && n.type === 'folder') {
        return {
          ...n,
          isExpanded: true,
        };
      }
      return n;
    });

    setNodes(updated);
    broadcastTree(updated);
    if (effectiveUserId && movedNode && !movedNode.isJottingFile) {
      persistWorkspaceNode(movedNode);
    }

    const targetName = targetFolder ? targetFolder.name : 'root';
    setDropNotification({
      message: `Moved "${sourceNode.name}" into "${targetName}"`,
      type: 'success',
    });
    setTimeout(() => {
      setDropNotification(null);
    }, 3000);
  };

  // Re-sync workspaces structure if workspaces prop changes and seed new workspace dirs to Supabase
  useEffect(() => {
    if (workspaces.length > 0) {
      const addedNodesToSync: FileTreeNode[] = [];
      const updatedWsNameById = new Map(workspaces.map((ws) => [ws.id, ws.name || 'My Workspace']));
      setNodes((prev) => {
        const existingWsIds = new Set(prev.filter((n) => n.parentId === null).map((n) => n.id));
        let changed = false;
        const newNodes = prev.map((n) => {
          if (n.parentId === null && updatedWsNameById.has(n.id)) {
            const expectedName = updatedWsNameById.get(n.id)!;
            if (n.name !== expectedName) {
              changed = true;
              const updatedNode = { ...n, name: expectedName };
              addedNodesToSync.push(updatedNode);
              return updatedNode;
            }
          }
          return n;
        });

        workspaces.forEach((ws) => {
          if (!existingWsIds.has(ws.id)) {
            changed = true;
            const wsName = ws.name || 'My Workspace';
            const wsBatch: FileTreeNode[] = [
              { id: ws.id, name: wsName, type: 'folder', parentId: null, workspaceId: ws.id, isExpanded: true },
              { id: `${ws.id}-assets`, name: 'assets', type: 'folder', parentId: ws.id, workspaceId: ws.id, isExpanded: false },
              { id: `${ws.id}-jottings`, name: 'jottings', type: 'folder', parentId: ws.id, workspaceId: ws.id, isExpanded: true },
              { id: `${ws.id}-src`, name: 'src', type: 'folder', parentId: ws.id, workspaceId: ws.id, isExpanded: true },
              {
                id: `${ws.id}-readme`,
                name: 'README.md',
                type: 'file',
                parentId: ws.id,
                workspaceId: ws.id,
                language: 'markdown',
                content: `# ${ws.name}\n\n${ws.description || 'Workspace directory'}\n`,
                size: '140 B',
                updatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              },
            ];
            newNodes.push(...wsBatch);
            addedNodesToSync.push(...wsBatch);
          }
        });

        return changed ? newNodes : prev;
      });
      if (addedNodesToSync.length > 0) {
        persistWorkspaceNodesBatch(addedNodesToSync);
      }
    }
  }, [workspaces, effectiveUserId]);

  // Ensure the currently active workspace root directory is expanded when switching workspaces
  useEffect(() => {
    if (!activeWorkspaceId) return;
    setNodes((prev) => {
      let changed = false;
      const next = prev.map((n) => {
        if (n.parentId === null && (n.workspaceId === activeWorkspaceId || n.id === activeWorkspaceId) && !n.isExpanded) {
          changed = true;
          return { ...n, isExpanded: true };
        }
        return n;
      });
      return changed ? next : prev;
    });
  }, [activeWorkspaceId]);

  // Dynamically sync document jottings into jottings/ folder for workspaces
  useEffect(() => {
    setNodes((prev) => {
      const activeDocIds = new Set(allDocs.map((d) => d.id));
      let updated = prev.filter((n) => {
        if (
          n.id.includes('jotting-file') ||
          n.name.includes('jotting-block') ||
          n.name.includes('block-') ||
          n.id.includes('-block-') ||
          /jotting-block/i.test(n.name) ||
          /jotting-file/i.test(n.id)
        ) {
          return false;
        }
        if (n.id.startsWith('jotting-doc-')) {
          const baseId = n.id.replace('jotting-doc-', '').replace(/-mindmap$/, '');
          return activeDocIds.has(baseId);
        }
        return true;
      });

      // Ensure all workspace jottings folders are expanded
      updated = updated.map((n) => (n.name === 'jottings' ? { ...n, isExpanded: true } : n));

      const defaultWsId = activeWorkspaceId || updated.find((n) => n.parentId === null)?.id || 'ws-main';

      // Sync each document from allDocs into its own workspace's jottings/ folder
      allDocs.forEach((doc, idx) => {
        const docWsId = doc.workspaceId || defaultWsId;
        const jottingFolder =
          updated.find((n) => n.name === 'jottings' && (n.parentId === docWsId || n.workspaceId === docWsId)) ||
          updated.find((n) => n.name === 'jottings');
        if (!jottingFolder) return;

        const fileId = `jotting-doc-${doc.id}`;
        const baseTitle = doc.title?.trim() || `Jotting ${idx + 1}`;
        const isStandaloneMindmap = doc.type === 'mindmap';
        const fileExt = isStandaloneMindmap ? 'canvas' : 'md';
        const language = isStandaloneMindmap ? 'json' : 'markdown';

        // Clean filename matching the document title directly without duplicate extensions
        let cleanBase = baseTitle.replace(new RegExp(`\\.${fileExt}$`, 'i'), '').trim();
        if (!cleanBase) cleanBase = 'Untitled';
        const fileName = `${cleanBase}.${fileExt}`;

        const blocksContent = (doc.blocks || [])
          .map((b) => b.content)
          .filter(Boolean)
          .join('\n\n');
        const content = `# ${doc.title || 'Untitled Note'}\n\nAuthor: ${doc.author || 'Collaborator'}\nUpdated: ${doc.updatedAt}\n\n${blocksContent || '_Empty Note Document_'}`;

        // 1. Sync primary document file (.md)
        const existingIdx = updated.findIndex((n) => n.id === fileId);
        if (existingIdx >= 0) {
          updated[existingIdx] = {
            ...updated[existingIdx],
            name: fileName,
            parentId: jottingFolder.id,
            workspaceId: jottingFolder.workspaceId || docWsId,
            content,
            language,
            isJottingFile: true,
            updatedAt: doc.updatedAt || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          };
        } else {
          updated.push({
            id: fileId,
            name: fileName,
            type: 'file',
            parentId: jottingFolder.id,
            workspaceId: jottingFolder.workspaceId || docWsId,
            language,
            content,
            size: `${(content.length / 1024).toFixed(1)} KB`,
            isJottingFile: true,
            updatedAt: doc.updatedAt || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          });
        }

        // 2. If the document has an embedded mindmap block, create/sync a separate .canvas file
        const hasEmbeddedMindmap = doc.blocks?.some((b) => b.type === 'mindmap' || b.type === 'diagram');
        if (hasEmbeddedMindmap && !isStandaloneMindmap) {
          const mindmapFileId = `jotting-doc-${doc.id}-mindmap`;
          const mindmapFileName = `${cleanBase}-mindmap.canvas`;
          const mindmapBlock = doc.blocks?.find((b) => b.type === 'mindmap' || b.type === 'diagram');
          const mindmapContent = mindmapBlock?.content || JSON.stringify({ title: doc.title, type: 'canvas' }, null, 2);

          const existingMindmapIdx = updated.findIndex((n) => n.id === mindmapFileId);
          if (existingMindmapIdx >= 0) {
            updated[existingMindmapIdx] = {
              ...updated[existingMindmapIdx],
              name: mindmapFileName,
              parentId: jottingFolder.id,
              workspaceId: jottingFolder.workspaceId || docWsId,
              content: mindmapContent,
              language: 'json',
              isJottingFile: true,
              updatedAt: doc.updatedAt || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            };
          } else {
            updated.push({
              id: mindmapFileId,
              name: mindmapFileName,
              type: 'file',
              parentId: jottingFolder.id,
              workspaceId: jottingFolder.workspaceId || docWsId,
              language: 'json',
              content: mindmapContent,
              size: `${(mindmapContent.length / 1024).toFixed(1)} KB`,
              isJottingFile: true,
              updatedAt: doc.updatedAt || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            });
          }
        }
      });

      // Remove any non-jotting file-* duplicate inside a jottings/ folder that shadows a real jotting-doc-* .md/.canvas file
      const canonicalNamesByParent = new Map<string, Set<string>>();
      updated.forEach((n) => {
        if (n.type === 'file' && (n.isJottingFile || n.id.startsWith('jotting-doc-'))) {
          const pKey = n.parentId || '';
          const set = canonicalNamesByParent.get(pKey) || new Set<string>();
          set.add(n.name.toLowerCase());
          canonicalNamesByParent.set(pKey, set);
        }
      });
      updated = updated.filter((n) => {
        if (n.type === 'file' && !n.isJottingFile && !n.id.startsWith('jotting-doc-') && n.parentId) {
          const shadows = canonicalNamesByParent.get(n.parentId)?.has(n.name.toLowerCase());
          if (shadows) return false;
        }
        return true;
      });

      return updated;
    });
  }, [allDocs, activeWorkspaceId]);

  // Debounced persist tree to local storage (prevents UI lag on large file trees)
  useEffect(() => {
    if (!canSyncCloud) return;
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(treeStorageKey, JSON.stringify(nodes));
      } catch (e) {
        console.warn('Failed saving workspace tree locally:', e);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [nodes, treeStorageKey, canSyncCloud]);

  // Close active modal on Escape key press
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (activeModal) {
          setActiveModal(null);
        }
        if (contextMenu) {
          setContextMenu(null);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeModal, contextMenu]);

  // Load persisted files from Supabase `workspace_files` using incremental delta cursor (zero Postgres WAL self-echo)
  useEffect(() => {
    if (!canSyncCloud || !effectiveUserId) return;
    let isMounted = true;

    const hydrateAndSeedFromSupabase = async () => {
      const existingLocalNodes = nodes.filter((n) => !n.isJottingFile && !n.id.startsWith('jotting-doc-'));
      const savedCursor = existingLocalNodes.length > 0 ? readSyncCursor(effectiveUserId, 'workspace_files') : null;
      const isDeltaSync = Boolean(savedCursor);
      const remoteFiles = await fetchWorkspaceFiles(
        effectiveUserId,
        savedCursor ? { sinceIso: savedCursor } : undefined
      );
      if (!isMounted) return;

      if (remoteFiles.length > 0) {
        const remoteById = new Map(remoteFiles.map((rf) => [rf.id, workspaceFileToNode(rf)]));
        const authoritativeWs = new Map(workspacesRef.current.map((w) => [w.id, w]));
        let toSeed: FileTreeNode[] = [];
        const updatedRootNodesToPush: FileTreeNode[] = [];
        setNodes((prev) => {
          const mergedMap = new Map<string, FileTreeNode>();
          for (const localNode of prev) {
            mergedMap.set(localNode.id, localNode);
          }
          for (const [id, rNode] of remoteById.entries()) {
            const existing = mergedMap.get(id);
            const mergedNode = !existing
              ? rNode
              : {
                  ...existing,
                  ...rNode,
                  isExpanded: existing.isExpanded ?? rNode.isExpanded,
                };
            if (mergedNode.parentId === null && mergedNode.type === 'folder') {
              const authWs = authoritativeWs.get(mergedNode.id) || (mergedNode.workspaceId ? authoritativeWs.get(mergedNode.workspaceId) : undefined);
              if (authWs && authWs.name && authWs.name !== mergedNode.name) {
                mergedNode.name = authWs.name;
                updatedRootNodesToPush.push(mergedNode);
              }
            }
            mergedMap.set(id, mergedNode);
          }
          // Only seed unuploaded local nodes during a full initial hydrate (not during delta fetch)
          toSeed = isDeltaSync
            ? []
            : prev.filter((n) => !n.isJottingFile && !n.id.startsWith('jotting-doc-') && !remoteById.has(n.id));
          return reconcileNodesWithWorkspaces(Array.from(mergedMap.values()), workspacesRef.current);
        });
        const pushList = [...toSeed, ...updatedRootNodesToPush];
        if (pushList.length > 0) {
          saveWorkspaceFilesBatch(effectiveUserId, pushList.map(nodeToWorkspaceFile))
            .then((ok) => {
              if (ok) {
                removeOfflineActionsByTargets(
                  pushList.map((n) => ({ domain: 'workspace_file', key: n.id }))
                );
              }
            })
            .catch(() => {});
        }
      } else if (!isDeltaSync) {
        // First time syncing explorer tree to Supabase: seed non-jotting files & folders
        const seedNodes = existingLocalNodes;
        if (seedNodes.length > 0) {
          saveWorkspaceFilesBatch(effectiveUserId, seedNodes.map(nodeToWorkspaceFile))
            .then((ok) => {
              if (ok) {
                removeOfflineActionsByTargets(
                  seedNodes.map((n) => ({ domain: 'workspace_file', key: n.id }))
                );
              }
            })
            .catch(() => {});
        }
      }
    };

    void hydrateAndSeedFromSupabase();

    return () => {
      isMounted = false;
    };
  }, [effectiveUserId, canSyncCloud]);

  // Instant same-browser multi-tab BroadcastChannel sync (0 Supabase Realtime egress)
  useEffect(() => {
    const scopeId = effectiveUserId || 'anon';
    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        bc = new BroadcastChannel(`jottings_workspace_tree_${scopeId}`);
        broadcastChannelRef.current = bc;
        bc.onmessage = (event) => {
          if (
            event.data?.type === 'file_tree_sync' &&
            event.data?.origin !== CLIENT_INSTANCE_ID &&
            event.data?.userId === scopeId &&
            Array.isArray(event.data.tree)
          ) {
            setNodes(reconcileNodesWithWorkspaces(event.data.tree, workspacesRef.current));
          }
        };
      } catch {}
    }

    return () => {
      if (bc) bc.close();
      broadcastChannelRef.current = null;
    };
  }, [effectiveUserId]);

  const broadcastTree = (updatedTree: FileTreeNode[]) => {
    const scopeId = effectiveUserId || 'anon';
    try {
      broadcastChannelRef.current?.postMessage({
        type: 'file_tree_sync',
        origin: CLIENT_INSTANCE_ID,
        userId: scopeId,
        tree: updatedTree,
      });
    } catch {}
  };

  // Close context menu on outside click
  useEffect(() => {
    const handleClick = () => setContextMenu(null);
    window.addEventListener('click', handleClick);
    return () => window.removeEventListener('click', handleClick);
  }, []);

  const getFileIcon = (name: string, isFolder: boolean, isExpanded?: boolean, isWorkspaceRoot?: boolean) => {
    if (isFolder) {
      if (isWorkspaceRoot || name.toLowerCase().includes('workspace') || name.startsWith('ws-')) {
        return <Layers className="w-4 h-4 text-indigo-400 shrink-0" />;
      }
      return isExpanded ? (
        <FolderOpen className="w-4 h-4 text-cyan-400 shrink-0" />
      ) : (
        <Folder className="w-4 h-4 text-cyan-400/80 shrink-0" />
      );
    }

    const lower = name.toLowerCase();
    const ext = name.split('.').pop()?.toLowerCase();

    // Mindmap / Concept Graph / Canvas File Icon
    if (
      lower.includes('mindmap') ||
      lower.includes('graph') ||
      lower.includes('canvas') ||
      ext === 'mindmap' ||
      ext === 'canvas' ||
      ext === 'xmind' ||
      ext === 'mymind'
    ) {
      return <BrainCircuit className="w-4 h-4 text-fuchsia-400 shrink-0" />;
    }

    if (ext === 'pdf') return <FileText className="w-4 h-4 text-rose-400 shrink-0" />;
    if (ext === 'csv' || ext === 'tsv' || ext === 'xlsx' || ext === 'xls')
      return <FileSpreadsheet className="w-4 h-4 text-emerald-400 shrink-0" />;
    if (ext === 'py') return <Code2 className="w-4 h-4 text-amber-400 shrink-0" />;
    if (ext === 'ts' || ext === 'tsx' || ext === 'js' || ext === 'jsx')
      return <FileCode className="w-4 h-4 text-sky-400 shrink-0" />;
    if (ext === 'json') return <FileJson className="w-4 h-4 text-amber-300 shrink-0" />;
    if (ext === 'md' || ext === 'txt') return <FileText className="w-4 h-4 text-slate-300 shrink-0" />;
    if (ext === 'png' || ext === 'jpg' || ext === 'jpeg' || ext === 'svg' || ext === 'gif' || ext === 'webp')
      return <ImageIcon className="w-4 h-4 text-emerald-400 shrink-0" />;
    if (ext === 'yaml' || ext === 'yml' || ext === 'example' || ext === 'gitignore')
      return <Settings className="w-4 h-4 text-neutral-400 shrink-0" />;
    if (ext === 'sh' || ext === 'bash') return <Terminal className="w-4 h-4 text-green-400 shrink-0" />;

    return <File className="w-4 h-4 text-neutral-400 shrink-0" />;
  };

  const toggleFolder = (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setNodes((prev) =>
      prev.map((n) => (n.id === id ? { ...n, isExpanded: !n.isExpanded } : n))
    );
  };

  const handleRightClick = (e: React.MouseEvent, nodeId: string | null) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu({
      x: Math.min(e.clientX, window.innerWidth - 220),
      y: Math.min(e.clientY, window.innerHeight - 240),
      targetNodeId: nodeId,
    });
  };

  const handleCreateWorkspace = () => {
    setInputValue('');
    setActiveModal('createWorkspace');
    setContextMenu(null);
  };

  const getActiveWorkspaceRootNode = (list: FileTreeNode[] = nodes) =>
    list.find((n) => n.parentId === null && (n.workspaceId === activeWorkspaceId || n.id === activeWorkspaceId)) ||
    list.find((n) => n.parentId === null);

  const resolveTargetFolderId = (parentId: string | null): string | null => {
    const activeRoot = getActiveWorkspaceRootNode();
    const rawCandidate = parentId ? nodes.find((n) => n.id === parentId) : undefined;
    // If a file is currently selected, create the new item inside that file's parent folder (never parented under a file!)
    const folderCandidate =
      rawCandidate?.type === 'folder'
        ? rawCandidate
        : rawCandidate?.parentId
        ? nodes.find((n) => n.id === rawCandidate.parentId && n.type === 'folder')
        : undefined;
    const activeRootWsId = activeRoot?.workspaceId || activeRoot?.id;
    const belongsToActiveWs =
      folderCandidate &&
      (!activeRootWsId ||
        folderCandidate.workspaceId === activeRootWsId ||
        folderCandidate.id === activeRootWsId);
    return belongsToActiveWs && folderCandidate ? folderCandidate.id : activeRoot?.id || null;
  };

  const expandFolderAncestors = (folderId: string | null) => {
    if (!folderId) return;
    setNodes((prev) => {
      const ancestorIds = new Set<string>();
      let curId: string | null = folderId;
      while (curId) {
        ancestorIds.add(curId);
        const cur = prev.find((n) => n.id === curId);
        curId = cur?.parentId ?? null;
      }
      let changed = false;
      const next = prev.map((n) => {
        if (ancestorIds.has(n.id) && n.type === 'folder' && !n.isExpanded) {
          changed = true;
          return { ...n, isExpanded: true };
        }
        return n;
      });
      return changed ? next : prev;
    });
  };

  const handleCreateFile = (parentId: string | null = null, preferJottingsFolder = false) => {
    let resolvedParent = resolveTargetFolderId(parentId);
    if (preferJottingsFolder) {
      const activeRoot = getActiveWorkspaceRootNode(nodes);
      const activeWsId = activeRoot?.workspaceId || activeRoot?.id || activeWorkspaceId;
      const jottingsFolder = nodes.find(
        (n) =>
          n.type === 'folder' &&
          n.name.toLowerCase() === 'jottings' &&
          (!activeWsId || n.workspaceId === activeWsId || n.parentId === activeRoot?.id)
      );
      if (jottingsFolder) {
        resolvedParent = jottingsFolder.id;
      } else if (activeRoot) {
        resolvedParent = activeRoot.id;
      }
    }
    setSearchQuery('');
    setShowStarredOnly(false);
    setContextMenu(null);
    expandFolderAncestors(resolvedParent);
    setInlineEdit({
      mode: 'createFile',
      parentId: resolvedParent,
      isFolder: false,
      value: '',
    });
  };

  useEffect(() => {
    if (!inlineCreateRequest || inlineCreateRequest.nonce === lastInlineRequestNonceRef.current) {
      return;
    }
    lastInlineRequestNonceRef.current = inlineCreateRequest.nonce;
    handleCreateFile(null, Boolean(inlineCreateRequest.preferJottingsFolder));
  }, [inlineCreateRequest]);

  useEffect(() => {
    if (!inlineEdit) return;
    const raf = window.requestAnimationFrame(() => {
      inlineRowRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      const input = inlineInputRef.current;
      if (input) {
        input.focus();
        if (inlineEdit.mode === 'rename') {
          const val = input.value;
          const dotIdx = !inlineEdit.isFolder ? val.lastIndexOf('.') : -1;
          if (dotIdx > 0) {
            input.setSelectionRange(0, dotIdx);
          } else {
            input.select();
          }
        }
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [inlineEdit?.mode, inlineEdit?.nodeId, inlineEdit?.parentId]);

  const handleCreateFolder = (parentId: string | null = null) => {
    setTargetParentId(resolveTargetFolderId(parentId));
    setInputValue('');
    setActiveModal('createFolder');
    setContextMenu(null);
  };

  const [showStarredOnly, setShowStarredOnly] = useState(false);

  const toggleStar = (nodeId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    let updatedNode: FileTreeNode | undefined;
    setNodes((prev) => {
      const updated = prev.map((n) => {
        if (n.id === nodeId) {
          updatedNode = { ...n, isStarred: !n.isStarred };
          return updatedNode;
        }
        return n;
      });
      broadcastTree(updated);
      return updated;
    });
    if (effectiveUserId && updatedNode && !updatedNode.isJottingFile) {
      persistWorkspaceNode(updatedNode);
    }
  };

  const handleRename = (nodeId: string) => {
    const node = nodes.find((n) => n.id === nodeId);
    if (!node) return;
    setSelectedNodeId(nodeId);
    setContextMenu(null);
    expandFolderAncestors(node.parentId);
    setInlineEdit({
      mode: 'rename',
      nodeId: node.id,
      parentId: node.parentId,
      isFolder: node.type === 'folder',
      value: node.name,
    });
  };

  const executeRemoveLocalExplorerNode = (nodeId: string) => {
    const deletedNodes: FileTreeNode[] = [];
    setNodes((prev) => {
      const idsToDelete = new Set<string>();
      const collect = (id: string) => {
        idsToDelete.add(id);
        prev.filter((n) => n.parentId === id).forEach((child) => collect(child.id));
      };
      collect(nodeId);
      prev.forEach((n) => {
        if (idsToDelete.has(n.id) && !n.isJottingFile) deletedNodes.push(n);
      });
      const updated = prev.filter((n) => !idsToDelete.has(n.id));
      broadcastTree(updated);
      return updated;
    });
    if (deletedNodes.length > 0) {
      const ownerScope = effectiveUserId || 'anon';
      deletedNodes.forEach((dn) => {
        deleteFileBlobFromLocal(ownerScope, dn.id).catch(() => {});
        if (effectiveUserId) {
          removeWorkspaceNodeRemote(dn);
        }
      });
    }
  };

  const handleDelete = (nodeId: string) => {
    const node = nodes.find((n) => n.id === nodeId);
    if (!node) return;

    // Trigger unified confirmation & deletion flow in App.tsx if it's a jotting file
    if ((node.id.startsWith('jotting-doc-') || node.isJottingFile) && onDeleteDocument) {
      const docId = node.id.replace('jotting-doc-', '').replace(/-mindmap$/, '');
      onDeleteDocument(docId);
      setContextMenu(null);
      return;
    }

    executeRemoveLocalExplorerNode(nodeId);
    setContextMenu(null);
  };

  const submitCreateWorkspace = (e: React.FormEvent) => {
    e.preventDefault();
    const rawName = inputValue.trim();
    if (!rawName) return;

    if (onCreateWorkspaceDir) {
      onCreateWorkspaceDir(rawName);
      setActiveModal(null);
      setInputValue('');
      return;
    }

    const wsId = `ws-${Date.now()}`;
    const newWsNodes: FileTreeNode[] = [
      { id: wsId, name: rawName, type: 'folder', parentId: null, workspaceId: wsId, isExpanded: true },
      { id: `${wsId}-assets`, name: 'assets', type: 'folder', parentId: wsId, workspaceId: wsId, isExpanded: false },
      { id: `${wsId}-jottings`, name: 'jottings', type: 'folder', parentId: wsId, workspaceId: wsId, isExpanded: true },
      { id: `${wsId}-src`, name: 'src', type: 'folder', parentId: wsId, workspaceId: wsId, isExpanded: true },
      {
        id: `${wsId}-readme`,
        name: 'README.md',
        type: 'file',
        parentId: wsId,
        workspaceId: wsId,
        language: 'markdown',
        content: `# Workspace: ${rawName}\n\nNew realtime workspace created with assets, jottings, and src directories.\n`,
        size: '130 B',
        updatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ];

    setNodes((prev) => {
      const updated = [...prev, ...newWsNodes];
      broadcastTree(updated);
      return updated;
    });
    if (effectiveUserId) {
      persistWorkspaceNodesBatch(newWsNodes);
    }
    setActiveModal(null);
    setInputValue('');
  };

  const createFileByName = (rawName: string, explicitParentId: string | null) => {
    const name = ensureDefaultMdExtension(rawName, false);
    if (!name) return;

    const hasExt = name.includes('.') && !name.endsWith('.');
    const ext = hasExt ? name.split('.').pop()?.toLowerCase() || '' : 'md';
    let lang = 'markdown';
    let defaultContent = '';

    if (ext === 'py') {
      lang = 'python';
      defaultContent = `# ${name}\n\n`;
    } else if (ext === 'ts' || ext === 'tsx') {
      lang = 'typescript';
      defaultContent = `// ${name}\n\n`;
    } else if (ext === 'js' || ext === 'jsx' || ext === 'mjs' || ext === 'cjs') {
      lang = 'javascript';
      defaultContent = `// ${name}\n\n`;
    } else if (ext === 'json' || ext === 'geojson') {
      lang = 'json';
      defaultContent = '{\n  \n}\n';
    } else if (ext === 'md' || ext === 'mdx' || ext === 'markdown') {
      lang = 'markdown';
      defaultContent = `# ${name.replace(/\.(md|mdx|markdown)$/i, '')}\n\n`;
    } else if (ext === 'canvas') {
      lang = 'canvas';
      defaultContent = JSON.stringify({ nodes: [], edges: [] }, null, 2);
    } else if (ext === 'html' || ext === 'htm') {
      lang = 'html';
      defaultContent = '<!DOCTYPE html>\n<html>\n  <body>\n    \n  </body>\n</html>\n';
    } else if (ext === 'csv') {
      lang = 'csv';
      defaultContent = 'Column 1,Column 2\n';
    } else {
      lang = 'plaintext';
      defaultContent = '';
    }

    const resolvedParentId = resolveTargetFolderId(explicitParentId);
    const parentNode = resolvedParentId ? nodes.find((n) => n.id === resolvedParentId) : undefined;
    const inheritedWsId = parentNode?.workspaceId || activeWorkspaceId;
    const newId = `file-${Date.now()}`;
    const newNode: FileTreeNode = {
      id: newId,
      name,
      type: 'file',
      parentId: resolvedParentId,
      workspaceId: inheritedWsId,
      language: lang,
      content: defaultContent,
      size: `${Math.max(1, new TextEncoder().encode(defaultContent).length)} B`,
      updatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const parentNameLower = parentNode?.name?.toLowerCase() || '';
    const isInsideJottingsFolder = parentNameLower === 'jottings';
    const isWorkspaceRoot = !parentNode || parentNode.parentId === null;
    const isMarkdownNote = name.toLowerCase().endsWith('.md') || lang === 'markdown';
    const isCanvasFile = name.toLowerCase().endsWith('.canvas') || lang === 'canvas';
    const shouldCreateAsJotting = Boolean(
      onOpenFile && (isMarkdownNote || isCanvasFile) && (isInsideJottingsFolder || isWorkspaceRoot)
    );

    if (!shouldCreateAsJotting) {
      setNodes((prev) => {
        const ancestorIds = new Set<string>();
        let curId: string | null = resolvedParentId;
        while (curId) {
          ancestorIds.add(curId);
          const cur = prev.find((n) => n.id === curId);
          curId = cur?.parentId ?? null;
        }
        const updated = [
          ...prev.map((n) => (ancestorIds.has(n.id) && n.type === 'folder' ? { ...n, isExpanded: true } : n)),
          newNode,
        ];
        broadcastTree(updated);
        return updated;
      });
      if (effectiveUserId) {
        persistWorkspaceNode(newNode);
      }
      setSelectedNodeId(newNode.id);
    }

    if (shouldCreateAsJotting && onOpenFile) {
      onOpenFile({ ...newNode, autoEdit: true });
      return;
    }

    const editableNewNode: FileTreeNode = { ...newNode, autoEdit: true };
    if (onOpenReferenceFile) {
      onOpenReferenceFile(editableNewNode);
    } else if (onOpenFile && (isMarkdownNote || isCanvasFile)) {
      onOpenFile(editableNewNode);
    } else {
      setEditingFile(editableNewNode);
      setFileContent(editableNewNode.content || '');
      setActiveModal('fileEditor');
    }
  };

  const submitCreateFolder = (e: React.FormEvent) => {
    e.preventDefault();
    const name = inputValue.trim();
    if (!name) return;

    const resolvedParentId = resolveTargetFolderId(targetParentId);
    const parentNode = resolvedParentId ? nodes.find((n) => n.id === resolvedParentId) : undefined;
    const inheritedWsId = parentNode?.workspaceId || activeWorkspaceId;
    const newId = `folder-${Date.now()}`;
    const newNode: FileTreeNode = {
      id: newId,
      name,
      type: 'folder',
      parentId: resolvedParentId,
      workspaceId: inheritedWsId,
      isExpanded: true,
    };

    setNodes((prev) => {
      const ancestorIds = new Set<string>();
      let curId: string | null = resolvedParentId;
      while (curId) {
        ancestorIds.add(curId);
        const cur = prev.find((n) => n.id === curId);
        curId = cur?.parentId ?? null;
      }
      const updated = [
        ...prev.map((n) => (ancestorIds.has(n.id) && n.type === 'folder' ? { ...n, isExpanded: true } : n)),
        newNode,
      ];
      broadcastTree(updated);
      return updated;
    });
    if (effectiveUserId) {
      persistWorkspaceNode(newNode);
    }
    setSelectedNodeId(newNode.id);
    setActiveModal(null);
    setInputValue('');
  };

  const renameNodeById = (nodeId: string, rawName: string) => {
    const node = nodes.find((n) => n.id === nodeId);
    if (!node) return;

    const isFolderNode = node.type === 'folder';
    const newName = ensureDefaultMdExtension(rawName, isFolderNode);
    if (!newName || newName === node.name) return;

    const isWorkspaceRoot =
      workspaces.some((w) => w.id === nodeId) ||
      (node.parentId === null && isFolderNode);

    if (isWorkspaceRoot && onRenameWorkspace) {
      onRenameWorkspace(nodeId, newName);
    } else if (node.id.startsWith('jotting-doc-') && onRenameDocument) {
      const docId = node.id.replace('jotting-doc-', '').replace(/-mindmap$/, '');
      const cleanTitle = newName.replace(/\.(md|canvas)$/i, '');
      onRenameDocument(docId, cleanTitle);
    }

    let renamedNode: FileTreeNode | undefined;
    const nextNodes = nodes.map((n) => {
      if (n.id === nodeId) {
        renamedNode = { ...n, name: newName };
        return renamedNode;
      }
      return n;
    });
    setNodes(nextNodes);
    broadcastTree(nextNodes);
    if (effectiveUserId && renamedNode && !renamedNode.isJottingFile) {
      persistWorkspaceNode(renamedNode);
    }
  };

  const commitInlineEdit = () => {
    if (!inlineEdit) return;
    const snapshot = inlineEdit;
    setInlineEdit(null);
    if (!snapshot.value.trim()) return;
    if (snapshot.mode === 'createFile') {
      createFileByName(snapshot.value, snapshot.parentId);
    } else if (snapshot.mode === 'rename' && snapshot.nodeId) {
      renameNodeById(snapshot.nodeId, snapshot.value);
    }
  };

  const cancelInlineEdit = () => {
    setInlineEdit(null);
  };

  const handleOpenFileEditor = async (node: FileTreeNode) => {
    let resolvedNode = node;
    if (node.storagePath && canSyncCloud) {
      const freshSignedUrl = await getSignedWorkspaceFileUrl(node.storagePath, 3600);
      if (freshSignedUrl) {
        resolvedNode = { ...node, publicUrl: freshSignedUrl };
        setNodes((prev) =>
          prev.map((n) => (n.id === node.id ? { ...n, publicUrl: freshSignedUrl } : n))
        );
      }
    }

    const parentFolder = node.parentId ? nodes.find((n) => n.id === node.parentId) : undefined;
    const isNestedNonJottingFile =
      !node.isJottingFile &&
      !node.id.startsWith('jotting-doc-') &&
      node.id.startsWith('file-') &&
      parentFolder?.name?.toLowerCase() !== 'jottings' &&
      parentFolder?.parentId !== null;

    const isPlainJottingMarkdown =
      node.isJottingFile ||
      node.id.startsWith('jotting-doc-') ||
      (!isNestedNonJottingFile &&
        !node.storagePath &&
        !node.publicUrl &&
        !node.id.startsWith('imported-') &&
        (resolvedNode.name.toLowerCase().endsWith('.md') ||
          resolvedNode.name.toLowerCase().endsWith('.canvas') ||
          resolvedNode.language === 'markdown'));

    if (!isPlainJottingMarkdown && onOpenReferenceFile) {
      onOpenReferenceFile(resolvedNode);
      return;
    }

    if (onOpenFile) onOpenFile(resolvedNode);

    if (!isPlainJottingMarkdown && !onOpenReferenceFile) {
      setEditingFile(resolvedNode);
      setFileContent(resolvedNode.content || '');
      setActiveModal('fileEditor');
    }
  };

  const handleSaveFileContent = () => {
    if (!editingFile) return;
    let savedNode: FileTreeNode | undefined;
    setNodes((prev) => {
      const updated = prev.map((n) => {
        if (n.id === editingFile.id) {
          savedNode = {
            ...n,
            content: fileContent,
            updatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          };
          return savedNode;
        }
        return n;
      });
      broadcastTree(updated);
      return updated;
    });
    if (effectiveUserId && savedNode && !savedNode.isJottingFile) {
      persistWorkspaceNode(savedNode);
    }
    setActiveModal(null);
    setEditingFile(null);
  };

  // Resolve the path segments inside a workspace for any folder node
  const resolveFolderPathSegments = (folderNodeId: string | null): { workspaceId: string; targetParentId: string; pathSegments: string[] } => {
    const defaultWsId = activeWorkspaceId || nodes.find((n) => n.parentId === null)?.id || 'ws-default-my-workspace';
    const selectedNode = folderNodeId ? nodes.find((n) => n.id === folderNodeId) : undefined;
    const targetFolderNode =
      selectedNode?.type === 'folder'
        ? selectedNode
        : selectedNode?.parentId
        ? nodes.find((n) => n.id === selectedNode.parentId)
        : undefined;

    if (!targetFolderNode) {
      const defaultAssets = nodes.find((n) => n.name === 'assets' && (n.parentId === defaultWsId || n.workspaceId === defaultWsId));
      return {
        workspaceId: defaultWsId,
        targetParentId: defaultAssets?.id || defaultWsId,
        pathSegments: defaultAssets ? ['assets'] : [],
      };
    }

    const chain: FileTreeNode[] = [];
    let cur: FileTreeNode | undefined = targetFolderNode;
    const seen = new Set<string>();
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      chain.unshift(cur);
      cur = cur.parentId ? nodes.find((n) => n.id === cur!.parentId) : undefined;
    }

    const rootNode = chain[0];
    const wsId = rootNode?.workspaceId || rootNode?.id || defaultWsId;
    const subSegments = chain.slice(rootNode?.parentId === null ? 1 : 0).map((n) => n.name);
    return {
      workspaceId: wsId,
      targetParentId: targetFolderNode.id,
      pathSegments: subSegments,
    };
  };

  const isCodeOrTextImport = (fName: string) =>
    /\.(py|ts|tsx|js|jsx|json|md|txt|c|cpp|h|hpp|rs|go|java|kt|swift|sh|yaml|yml|toml|ini|env|csv|tsv|html|htm|css|scss|sql|xml|svg|canvas|log)$/i.test(
      fName
    );

  const importFilesWithPaths = async (
    entries: Array<{ file: File; relativePath?: string }>,
    explicitTargetNodeId?: string | null
  ) => {
    if (!entries || entries.length === 0) return;
    const anchorNodeId = explicitTargetNodeId !== undefined ? explicitTargetNodeId : selectedNodeId;
    const { workspaceId, targetParentId: resolvedParentId, pathSegments } = resolveFolderPathSegments(anchorNodeId);
    const hasExplicitFolderDrop = explicitTargetNodeId !== undefined && explicitTargetNodeId !== null;
    const ownerScope = effectiveUserId || 'anon';

    const existingNodesSnapshot = nodes;
    const folderLookup = new Map<string, FileTreeNode>();
    for (const n of existingNodesSnapshot) {
      if (n.type === 'folder') {
        folderLookup.set(`${n.parentId || 'ROOT'}::${n.name}`, n);
      }
    }

    const createdFolders: FileTreeNode[] = [];
    const createdFiles: FileTreeNode[] = [];
    let supabaseCount = 0;

    const ensureNestedParentId = (relDirs: string[], rootParent: string): string => {
      let curParent = rootParent;
      for (const dirName of relDirs) {
        const cleanDir = dirName.trim();
        if (!cleanDir) continue;
        const key = `${curParent || 'ROOT'}::${cleanDir}`;
        const existing = folderLookup.get(key);
        if (existing) {
          curParent = existing.id;
        } else {
          const newFolderId = `folder-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
          const folderNode: FileTreeNode = {
            id: newFolderId,
            name: cleanDir,
            type: 'folder',
            parentId: curParent,
            workspaceId,
            isExpanded: true,
          };
          folderLookup.set(key, folderNode);
          createdFolders.push(folderNode);
          curParent = newFolderId;
        }
      }
      return curParent;
    };

    for (const { file: f, relativePath } of entries) {
      if (f.name.startsWith('.DS_Store') || f.name === 'Thumbs.db') continue;
      const cleanRel = (relativePath || (f as any).webkitRelativePath || '').replace(/\\/g, '/');
      const parts = cleanRel ? cleanRel.split('/').filter(Boolean) : [];
      const relDirs = parts.length > 1 ? parts.slice(0, -1) : [];

      let baseParentId = resolvedParentId;
      if (relDirs.length > 0) {
        const wsRootId =
          existingNodesSnapshot.find((n) => n.parentId === null && (n.workspaceId === workspaceId || n.id === workspaceId))?.id ||
          workspaceId;
        const folderAnchor = hasExplicitFolderDrop || pathSegments.length > 0 ? resolvedParentId : wsRootId;
        baseParentId = ensureNestedParentId(relDirs, folderAnchor);
      } else if (!hasExplicitFolderDrop && pathSegments.length === 0) {
        baseParentId =
          existingNodesSnapshot.find(
            (n) =>
              n.name === (isCodeOrTextImport(f.name) ? 'src' : 'assets') &&
              (n.parentId === workspaceId || n.workspaceId === workspaceId)
          )?.id || resolvedParentId;
      }

      const newId = `imported-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      const ext = f.name.split('.').pop()?.toLowerCase() || '';
      const isTextLike = isCodeOrTextImport(f.name);
      const inferredMime = f.type || (ext === 'pdf' ? 'application/pdf' : isTextLike ? 'text/plain' : 'application/octet-stream');

      // Store actual binary/text file in IndexedDB scoped to owner for instant local rendering of PDFs, images, etc.
      await saveFileBlobToLocal({
        ownerUid: ownerScope,
        fileId: newId,
        workspaceId,
        name: f.name,
        mimeType: inferredMime,
        sizeBytes: f.size,
        blob: f,
      }).catch(() => {});

      const textContent = isTextLike ? await f.text().catch(() => '') : undefined;

      const uploadRes: { synced: boolean; storagePath?: string; publicUrl?: string } = effectiveUserId
        ? await uploadFileToSupabaseStorage(effectiveUserId, f, workspaceId, baseParentId, newId, textContent)
        : { synced: false };
      if (uploadRes.synced) supabaseCount++;

      const inferredLang =
        ext === 'py'
          ? 'python'
          : ext === 'ts' || ext === 'tsx'
          ? 'typescript'
          : ext === 'js' || ext === 'jsx'
          ? 'javascript'
          : ext === 'json'
          ? 'json'
          : ext === 'md'
          ? 'markdown'
          : ext === 'csv' || ext === 'tsv'
          ? 'csv'
          : ext === 'html' || ext === 'htm'
          ? 'html'
          : ext === 'pdf'
          ? 'pdf'
          : undefined;

      const newNode: FileTreeNode = {
        id: newId,
        name: f.name,
        type: 'file',
        parentId: baseParentId,
        workspaceId,
        language: inferredLang,
        mimeType: f.type || (ext === 'pdf' ? 'application/pdf' : isTextLike ? 'text/plain' : 'application/octet-stream'),
        sizeBytes: f.size,
        storagePath: uploadRes.storagePath,
        publicUrl: uploadRes.publicUrl,
        content: isTextLike
          ? textContent || ''
          : uploadRes.publicUrl
          ? `[Stored Reference File: ${f.name}](${uploadRes.publicUrl})`
          : `[Reference File stored locally: ${f.name}]`,
        size:
          f.size >= 1024 * 1024
            ? `${(f.size / (1024 * 1024)).toFixed(1)} MB`
            : `${Math.max(0.1, f.size / 1024).toFixed(1)} KB`,
        updatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      createdFiles.push(newNode);
    }

    if (createdFolders.length > 0 || createdFiles.length > 0) {
      const replacedKeys = new Set(createdFiles.map((cf) => `${cf.parentId || 'ROOT'}::${cf.name}`));
      setNodes((prev) => {
        const prevClean = prev.filter((n) => n.type === 'folder' || !replacedKeys.has(`${n.parentId || 'ROOT'}::${n.name}`));
        const prevIds = new Set(prevClean.map((n) => n.id));
        const uniqueFolders = createdFolders.filter((cf) => !prevIds.has(cf.id));
        const updated = [...prevClean, ...uniqueFolders, ...createdFiles];
        broadcastTree(updated);
        return updated;
      });
      if (effectiveUserId) {
        persistWorkspaceNodesBatch([...createdFolders, ...createdFiles]);
      }

      const summaryParts = [`${createdFiles.length} file${createdFiles.length === 1 ? '' : 's'}`];
      if (createdFolders.length > 0) {
        summaryParts.push(`${createdFolders.length} folder${createdFolders.length === 1 ? '' : 's'}`);
      }
      if (supabaseCount > 0) summaryParts.push(`${supabaseCount} synced`);
      setDropNotification({
        message: `Added ${summaryParts.join(' • ')}`,
        type: 'success',
      });
      setTimeout(() => setDropNotification(null), 3500);
    }
  };

  const handleImportLocalFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    const entries = Array.from(e.target.files).map((file) => ({
      file,
      relativePath: (file as any).webkitRelativePath || '',
    }));
    e.target.value = '';
    await importFilesWithPaths(entries);
  };

  const collectDroppedEntries = async (
    dataTransfer: DataTransfer
  ): Promise<Array<{ file: File; relativePath: string }>> => {
    const collected: Array<{ file: File; relativePath: string }> = [];
    const items = dataTransfer.items ? Array.from(dataTransfer.items) : [];

    const readAllEntries = async (dirReader: any): Promise<any[]> => {
      const out: any[] = [];
      while (true) {
        const batch: any[] = await new Promise((resolve) => {
          try {
            dirReader.readEntries(
              (res: any[]) => resolve(res || []),
              () => resolve([])
            );
          } catch {
            resolve([]);
          }
        });
        if (!batch || batch.length === 0) break;
        out.push(...batch);
      }
      return out;
    };

    const walkEntry = async (entry: any, prefixPath: string) => {
      if (!entry) return;
      if (entry.isFile) {
        const file: File | null = await new Promise((resolve) => {
          try {
            entry.file(
              (f: File) => resolve(f),
              () => resolve(null)
            );
          } catch {
            resolve(null);
          }
        });
        if (file) {
          const rel = prefixPath ? `${prefixPath}/${file.name}` : file.name;
          collected.push({ file, relativePath: rel });
        }
      } else if (entry.isDirectory) {
        const nextPrefix = prefixPath ? `${prefixPath}/${entry.name}` : entry.name;
        const reader = entry.createReader();
        const children = await readAllEntries(reader);
        for (const child of children) {
          await walkEntry(child, nextPrefix);
        }
      }
    };

    const entries = items
      .map((item) => (typeof (item as any).webkitGetAsEntry === 'function' ? (item as any).webkitGetAsEntry() : null))
      .filter(Boolean);

    if (entries.length > 0) {
      for (const entry of entries) {
        await walkEntry(entry, '');
      }
      return collected;
    }

    return Array.from(dataTransfer.files || []).map((file) => ({
      file,
      relativePath: (file as any).webkitRelativePath || file.name,
    }));
  };

  const resetTreeToDefault = () => {
    setActiveModal('confirmResetTree');
  };

  const confirmResetTree = () => {
    const resetNodes = buildRealWorkspaceNodes();
    setNodes(resetNodes);
    broadcastTree(resetNodes);
    setActiveModal(null);
  };

  const activeRootWorkspaceNode = getActiveWorkspaceRootNode(nodes);
  const activeWsScopeId = activeRootWorkspaceNode?.workspaceId || activeRootWorkspaceNode?.id || activeWorkspaceId;
  const activeWorkspaceNodes = nodes.filter(
    (n) => !activeWsScopeId || n.workspaceId === activeWsScopeId || n.id === activeRootWorkspaceNode?.id
  );

  const renderTreeNodes = (parentId: string | null = null, depth = 0) => {
    const currentLevelNodes = activeWorkspaceNodes.filter((n) => {
      if (showStarredOnly && !n.isStarred) {
        return false;
      }
      if (searchQuery.trim()) {
        return n.name.toLowerCase().includes(searchQuery.toLowerCase());
      }
      if (parentId === null) {
        if (activeRootWorkspaceNode) {
          return n.id === activeRootWorkspaceNode.id;
        }
        return n.parentId === null;
      }
      return n.parentId === parentId || (showStarredOnly && parentId === null);
    });

    const showInlineCreateHere =
      inlineEdit?.mode === 'createFile' && inlineEdit.parentId === parentId;

    if (currentLevelNodes.length === 0 && parentId === null && !searchQuery && !showInlineCreateHere) {
      return (
        <div className="p-4 text-center text-neutral-500 text-xs">
          {showStarredOnly ? 'No starred files yet. Click star icon on any file to favorite it!' : 'No files in workspace. Right-click or click New File to begin.'}
        </div>
      );
    }

    const inlineCreatePaddingPx = depth * 14 + 8;
    const inlineCreateRow = showInlineCreateHere ? (
      <div
        key="__inline-create-file-row__"
        ref={inlineRowRef}
        style={{ paddingLeft: `${inlineCreatePaddingPx}px` }}
        className="relative z-[160] flex items-center gap-1.5 py-1.5 px-2 my-0.5 rounded-lg bg-white dark:bg-[#141724] border border-amber-400/90 shadow-md"
      >
        <span className="w-3.5 shrink-0" />
        {getFileIcon(ensureDefaultMdExtension(inlineEdit.value || 'untitled.md', false), false)}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            commitInlineEdit();
          }}
          className="flex-1 min-w-0 flex items-center gap-1"
        >
          <input
            ref={inlineInputRef}
            type="text"
            value={inlineEdit.value}
            onChange={(e) =>
              setInlineEdit((prev) => (prev ? { ...prev, value: e.target.value } : null))
            }
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                cancelInlineEdit();
              }
            }}
            placeholder="notes.md"
            autoFocus
            className="flex-1 min-w-0 bg-transparent text-[12px] font-sans font-medium text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none"
          />
          <button
            type="submit"
            title="Create file (Enter)"
            className="p-0.5 rounded bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer shrink-0"
          >
            <Check className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={cancelInlineEdit}
            title="Cancel (Esc)"
            className="p-0.5 rounded bg-slate-200 dark:bg-neutral-800 hover:bg-slate-300 dark:hover:bg-neutral-700 text-slate-700 dark:text-neutral-300 cursor-pointer shrink-0"
          >
            <X className="w-3 h-3" />
          </button>
        </form>
      </div>
    ) : null;

    return (
      <>
        {inlineCreateRow}
        {currentLevelNodes.map((node) => {
      const isFolder = node.type === 'folder';
      const isSelected = selectedNodeId === node.id;
      const isDragging = draggedNodeId === node.id;
      const isDropTarget = isFolder && dragOverFolderId === node.id && draggedNodeId !== node.id && !isDescendant(nodes, draggedNodeId || '', node.id);
      const isRenamingThisNode = inlineEdit?.mode === 'rename' && inlineEdit.nodeId === node.id;
      const paddingLeftPx = depth * 14 + 8;

      if (isRenamingThisNode) {
        return (
          <React.Fragment key={node.id}>
            <div
              ref={inlineRowRef}
              style={{ paddingLeft: `${paddingLeftPx}px` }}
              className="relative z-[160] flex items-center gap-1.5 py-1.5 px-2 my-0.5 rounded-lg bg-white dark:bg-[#141724] border border-amber-400/90 shadow-md"
            >
              {isFolder ? (
                <ChevronDown className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              ) : (
                <span className="w-3.5 shrink-0" />
              )}
              {getFileIcon(
                ensureDefaultMdExtension(inlineEdit.value || node.name, isFolder),
                isFolder,
                node.isExpanded,
                node.parentId === null
              )}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  commitInlineEdit();
                }}
                className="flex-1 min-w-0 flex items-center gap-1"
              >
                <input
                  ref={inlineInputRef}
                  type="text"
                  value={inlineEdit.value}
                  onChange={(e) =>
                    setInlineEdit((prev) => (prev ? { ...prev, value: e.target.value } : null))
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      e.stopPropagation();
                      cancelInlineEdit();
                    }
                  }}
                  placeholder={isFolder ? 'folder-name' : 'file-name.md'}
                  autoFocus
                  className="flex-1 min-w-0 bg-transparent text-[12px] font-sans font-medium text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none"
                />
                <button
                  type="submit"
                  title="Save name (Enter)"
                  className="p-0.5 rounded bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer shrink-0"
                >
                  <Check className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={cancelInlineEdit}
                  title="Cancel (Esc)"
                  className="p-0.5 rounded bg-slate-200 dark:bg-neutral-800 hover:bg-slate-300 dark:hover:bg-neutral-700 text-slate-700 dark:text-neutral-300 cursor-pointer shrink-0"
                >
                  <X className="w-3 h-3" />
                </button>
              </form>
            </div>
            {isFolder && node.isExpanded && !searchQuery && renderTreeNodes(node.id, depth + 1)}
          </React.Fragment>
        );
      }

      return (
        <React.Fragment key={node.id}>
          <div
            draggable={true}
            onDragStart={(e) => {
              e.dataTransfer.setData('text/plain', node.id);
              if (node.type === 'file') {
                if (node.id.startsWith('jotting-doc-') && !node.id.endsWith('-mindmap')) {
                  e.dataTransfer.setData(
                    'application/x-jotting-doc-id',
                    node.id.replace(/^jotting-doc-/, '')
                  );
                }
                if (node.name.toLowerCase().endsWith('.md') || node.language === 'markdown') {
                  e.dataTransfer.setData(
                    'application/x-jotting-file-node',
                    JSON.stringify({
                      id: node.id,
                      name: node.name,
                      content: node.content,
                      workspaceId: node.workspaceId,
                    })
                  );
                }
              }
              e.dataTransfer.effectAllowed = 'copyMove';
              setDraggedNodeId(node.id);
            }}
            onDragEnd={() => {
              setDraggedNodeId(null);
              setDragOverFolderId(null);
            }}
            onDragOver={(e) => {
              const hasOsFiles = Array.from(e.dataTransfer.types || []).includes('Files');
              if (isFolder && (hasOsFiles || (draggedNodeId && draggedNodeId !== node.id && !isDescendant(nodes, draggedNodeId, node.id)))) {
                e.preventDefault();
                e.stopPropagation();
                e.dataTransfer.dropEffect = hasOsFiles ? 'copy' : 'move';
                if (dragOverFolderId !== node.id) {
                  setDragOverFolderId(node.id);
                }
              }
            }}
            onDragEnter={(e) => {
              const hasOsFiles = Array.from(e.dataTransfer.types || []).includes('Files');
              if (isFolder && (hasOsFiles || (draggedNodeId && draggedNodeId !== node.id && !isDescendant(nodes, draggedNodeId, node.id)))) {
                e.preventDefault();
                e.stopPropagation();
                setDragOverFolderId(node.id);
              }
            }}
            onDragLeave={(e) => {
              e.stopPropagation();
              if (dragOverFolderId === node.id) {
                setDragOverFolderId(null);
              }
            }}
            onDrop={async (e) => {
              if (isFolder) {
                e.preventDefault();
                e.stopPropagation();
                const hasOsFiles =
                  (e.dataTransfer.files && e.dataTransfer.files.length > 0) ||
                  Array.from(e.dataTransfer.types || []).includes('Files');
                if (hasOsFiles && !draggedNodeId) {
                  const droppedEntries = await collectDroppedEntries(e.dataTransfer);
                  setDragOverFolderId(null);
                  await importFilesWithPaths(droppedEntries, node.id);
                  return;
                }
                const sourceId = e.dataTransfer.getData('text/plain') || draggedNodeId;
                if (sourceId && sourceId !== node.id && !isDescendant(nodes, sourceId, node.id)) {
                  handleMoveNode(sourceId, node.id);
                }
                setDraggedNodeId(null);
                setDragOverFolderId(null);
              }
            }}
            onClick={() => {
              const isJotDoc = node.id.startsWith('jotting-doc-') || node.isJottingFile;
              const docId = node.id.replace('jotting-doc-', '').replace('-mindmap', '');

              if (isBulkMode && isJotDoc) {
                toggleDocSelection(docId);
                return;
              }

              setSelectedNodeId(node.id);
              if (isFolder) {
                if (node.parentId === null && onSelectWorkspace) {
                  const targetWsId = node.workspaceId || node.id;
                  onSelectWorkspace(targetWsId);
                  if (!node.isExpanded) {
                    toggleFolder(node.id);
                  }
                } else {
                  toggleFolder(node.id);
                }
              } else {
                handleOpenFileEditor(node);
              }
            }}
            onContextMenu={(e) => handleRightClick(e, node.id)}
            style={{ paddingLeft: `${paddingLeftPx}px` }}
            className={`group relative flex items-center justify-between py-1 px-2 text-xs font-mono rounded-lg transition-all cursor-pointer select-none ${
              isDragging
                ? 'opacity-40 border border-dashed border-indigo-400 bg-indigo-950/40 scale-[0.99]'
                : isDropTarget
                ? 'ring-2 ring-cyan-400 bg-cyan-950/80 border border-cyan-400/80 text-cyan-200 shadow-md shadow-cyan-950/80 scale-[1.01]'
                : isSelected
                ? 'bg-indigo-950/80 text-white font-bold border border-indigo-700/60 shadow-sm'
                : 'text-neutral-300 hover:bg-neutral-900/90 hover:text-white'
            }`}
          >
            <div className="flex items-center gap-1.5 min-w-0 pr-2">
              {/* Bulk Mode Checkbox for Document notes */}
              {isBulkMode && (node.id.startsWith('jotting-doc-') || node.isJottingFile) && (
                <input
                  type="checkbox"
                  checked={selectedDocIds.has(node.id.replace('jotting-doc-', '').replace('-mindmap', ''))}
                  onChange={(e) => {
                    e.stopPropagation();
                    toggleDocSelection(node.id.replace('jotting-doc-', '').replace('-mindmap', ''));
                  }}
                  onClick={(e) => e.stopPropagation()}
                  className="rounded bg-neutral-900 border-neutral-700 text-indigo-600 focus:ring-0 cursor-pointer w-3.5 h-3.5 mr-0.5 shrink-0"
                />
              )}

              {isFolder ? (
                <button
                  onClick={(e) => toggleFolder(node.id, e)}
                  className="text-neutral-500 hover:text-white p-0.5 cursor-pointer"
                >
                  {node.isExpanded ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5" />
                  )}
                </button>
              ) : (
                <span className="w-3.5 shrink-0" />
              )}

              {getFileIcon(node.name, isFolder, node.isExpanded, node.parentId === null)}

              <span className="truncate text-[12px] font-sans flex items-center gap-1.5">
                <span className="truncate">{node.name}</span>
                {node.isStarred && (
                  <Star className="w-3 h-3 fill-amber-400 text-amber-400 shrink-0" />
                )}
                {node.isJottingFile && (
                  <span className="text-[9px] bg-indigo-50 dark:bg-indigo-900/80 text-indigo-700 dark:text-indigo-300 px-1.5 py-0.5 rounded font-mono font-semibold border border-indigo-200 dark:border-indigo-700/50">
                    jot
                  </span>
                )}
              </span>
            </div>

            {isDropTarget && (
              <span className="text-[10px] bg-cyan-500/20 text-cyan-300 border border-cyan-400/60 px-1.5 py-0.5 rounded font-mono font-semibold flex items-center gap-1 animate-pulse mr-1">
                <Move className="w-2.5 h-2.5" />
                <span>Move here</span>
              </span>
            )}

            <div className={`flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity ${isDropTarget ? 'hidden' : ''}`}>
              <button
                onClick={(e) => toggleStar(node.id, e)}
                className="p-1 hover:bg-neutral-800 rounded text-neutral-400 hover:text-amber-400 cursor-pointer"
                title={node.isStarred ? 'Unstar file' : 'Star file'}
              >
                <Star className={`w-3 h-3 ${node.isStarred ? 'fill-amber-400 text-amber-400' : ''}`} />
              </button>

              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleRename(node.id);
                }}
                className="p-1 hover:bg-neutral-800 rounded text-neutral-400 hover:text-amber-300 cursor-pointer"
                title="Rename file"
              >
                <Edit3 className="w-3 h-3 text-amber-400/90" />
              </button>

              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleDelete(node.id);
                }}
                className="p-1 hover:bg-neutral-800 rounded text-neutral-400 hover:text-rose-400 cursor-pointer"
                title="Delete file"
              >
                <Trash2 className="w-3 h-3 text-rose-400/90" />
              </button>

              {!isFolder && (node.name.endsWith('.py') || node.name.endsWith('.ts') || node.name.endsWith('.js')) && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    if (onRunFile) onRunFile(node);
                    else handleOpenFileEditor(node);
                  }}
                  className="p-1 hover:bg-neutral-800 rounded text-emerald-400 hover:text-emerald-300 cursor-pointer"
                  title="Run code file"
                >
                  <Play className="w-3 h-3 fill-emerald-400/20" />
                </button>
              )}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleRightClick(e, node.id);
                }}
                className="p-1 hover:bg-neutral-800 rounded text-neutral-400 hover:text-white cursor-pointer"
                title="Options menu"
              >
                <MoreVertical className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {isFolder && node.isExpanded && !searchQuery && renderTreeNodes(node.id, depth + 1)}
        </React.Fragment>
      );
        })}
      </>
    );
  };

  return (
    <div
      onContextMenu={(e) => handleRightClick(e, null)}
      className="flex flex-col h-full bg-black text-white select-none relative overflow-hidden"
    >
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleImportLocalFiles}
        className="hidden"
        multiple
      />
      <input
        type="file"
        ref={folderInputRef}
        onChange={handleImportLocalFiles}
        className="hidden"
        multiple
        {...({ webkitdirectory: '', directory: '' } as any)}
      />

      {/* Filter Search + Action Controls */}
      <div className="px-2.5 py-2 border-b border-neutral-800/80 bg-black space-y-2">
        <div className="flex items-center gap-2 px-2.5 py-1.5 bg-neutral-900/90 border border-neutral-800 focus-within:border-indigo-500/60 rounded-lg transition-colors">
          <Search className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter files & jottings..."
            className="w-full min-w-0 bg-transparent text-xs text-white placeholder-neutral-500 focus:outline-none"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="text-neutral-400 hover:text-white cursor-pointer shrink-0"
              title="Clear filter"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => setShowStarredOnly((prev) => !prev)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer transition-all border whitespace-nowrap shrink-0 ${
                showStarredOnly
                  ? 'bg-amber-950 text-amber-300 border-amber-600 shadow-sm'
                  : 'bg-neutral-900 text-neutral-300 hover:text-white border-neutral-800 hover:border-neutral-700'
              }`}
              title="Filter Starred Files"
            >
              <Star className={`w-3.5 h-3.5 shrink-0 ${showStarredOnly ? 'fill-amber-400 text-amber-400' : 'text-neutral-400'}`} />
              <span>Starred</span>
            </button>

            {/* Bulk Select Mode Toggle Button */}
            <button
              onClick={() => {
                setIsBulkMode((prev) => !prev);
                setSelectedDocIds(new Set());
              }}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer transition-all border whitespace-nowrap shrink-0 ${
                isBulkMode
                  ? 'bg-indigo-950 text-indigo-300 border-indigo-600 shadow-sm'
                  : 'bg-neutral-900 text-neutral-300 hover:text-white border-neutral-800 hover:border-neutral-700'
              }`}
              title="Toggle Bulk Select Mode"
            >
              <CheckSquare className={`w-3.5 h-3.5 shrink-0 ${isBulkMode ? 'text-indigo-400' : 'text-neutral-400'}`} />
              <span>Bulk</span>
            </button>
          </div>

          <div className="flex items-center gap-1 shrink-0 pl-2 border-l border-neutral-800/90">
            <button
              onClick={() => handleCreateFile(selectedNodeId)}
              className="p-1.5 hover:bg-neutral-800/90 rounded-lg text-neutral-400 hover:text-white transition-colors cursor-pointer"
              title="New File"
            >
              <FilePlus className="w-3.5 h-3.5 text-indigo-400" />
            </button>
            <button
              onClick={() => handleCreateFolder(selectedNodeId)}
              className="p-1.5 hover:bg-neutral-800/90 rounded-lg text-neutral-400 hover:text-white transition-colors cursor-pointer"
              title="New Folder"
            >
              <FolderPlus className="w-3.5 h-3.5 text-cyan-400" />
            </button>
            <button
              onClick={() => fileInputRef.current?.click()}
              className="p-1.5 hover:bg-neutral-800/90 rounded-lg text-neutral-400 hover:text-white transition-colors cursor-pointer"
              title="Upload Files (PDF, Images, CSV, Code, etc.)"
            >
              <Upload className="w-3.5 h-3.5 text-emerald-400" />
            </button>
            <button
              onClick={() => folderInputRef.current?.click()}
              className="p-1.5 hover:bg-neutral-800/90 rounded-lg text-neutral-400 hover:text-white transition-colors cursor-pointer"
              title="Upload Folder (Preserves subfolders)"
            >
              <FolderInput className="w-3.5 h-3.5 text-sky-400" />
            </button>
            <button
              onClick={resetTreeToDefault}
              className="p-1.5 hover:bg-neutral-800/90 rounded-lg text-neutral-400 hover:text-white transition-colors cursor-pointer"
              title="Re-initialize Tree Structure"
            >
              <RefreshCw className="w-3.5 h-3.5 text-neutral-400" />
            </button>
          </div>
        </div>
      </div>

      {/* Bulk Action Bar when Bulk Mode is Active */}
      {isBulkMode && (
        <div className="p-2 bg-indigo-950/95 border-b border-indigo-700/80 text-xs flex flex-col gap-1.5 shadow-lg animate-in fade-in duration-100">
          <div className="flex items-center justify-between text-neutral-200">
            <span className="font-semibold text-white flex items-center gap-1.5 text-[11px]">
              <CheckSquare className="w-3.5 h-3.5 text-indigo-400" />
              <span>{selectedDocIds.size} note{selectedDocIds.size === 1 ? '' : 's'} selected</span>
            </span>
            <div className="flex items-center gap-2 text-[10px]">
              <button
                onClick={handleSelectAllDocs}
                className="text-indigo-300 hover:underline cursor-pointer"
              >
                Select All
              </button>
              <span className="text-neutral-600">•</span>
              <button
                onClick={handleClearSelection}
                className="text-neutral-400 hover:text-white cursor-pointer"
              >
                Clear
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5 pt-1">
            <button
              onClick={() => setIsBulkMoveModalOpen(true)}
              disabled={selectedDocIds.size === 0}
              className={`flex-1 py-1 px-2 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                selectedDocIds.size > 0
                  ? 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs'
                  : 'bg-neutral-900 text-neutral-500 cursor-not-allowed border border-neutral-800'
              }`}
            >
              <FolderInput className="w-3.5 h-3.5" />
              <span>Move to...</span>
            </button>

            <button
              onClick={handleExecuteBulkDelete}
              disabled={selectedDocIds.size === 0}
              className={`py-1 px-2.5 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                selectedDocIds.size > 0
                  ? 'bg-rose-950/80 hover:bg-rose-900 border border-rose-700/80 text-rose-300 hover:text-white'
                  : 'bg-neutral-900 text-neutral-500 cursor-not-allowed border border-neutral-800'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5 text-rose-400" />
              <span>Delete</span>
            </button>

            <button
              onClick={() => {
                setIsBulkMode(false);
                setSelectedDocIds(new Set());
              }}
              className="py-1 px-2 text-[11px] text-neutral-400 hover:text-white bg-neutral-900 border border-neutral-800 rounded-lg cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* Dragging Status / Destination Helper Banner */}
      {draggedNodeId && (
        <div className="px-2.5 py-1.5 bg-indigo-950/95 border-b border-indigo-700/80 text-[11px] text-indigo-200 font-mono flex items-center justify-between shadow-lg">
          <span className="flex items-center gap-1.5 truncate">
            <Move className="w-3 h-3 text-cyan-400 shrink-0 animate-bounce" />
            <span className="truncate">
              Dragging: <strong className="text-white font-semibold">"{nodes.find((n) => n.id === draggedNodeId)?.name || 'item'}"</strong>
            </span>
          </span>
          <span className="text-[10px] text-sky-700 dark:text-cyan-300 font-medium shrink-0 ml-2 bg-indigo-50 dark:bg-indigo-900/80 px-1.5 py-0.5 rounded border border-indigo-200 dark:border-indigo-700/50">
            Drop into folder or root
          </span>
        </div>
      )}

      {/* Drop feedback notification toast */}
      {dropNotification && (
        <div className="px-2.5 py-1 bg-emerald-950/95 border-b border-emerald-700/80 text-[11px] text-emerald-300 font-mono flex items-center gap-1.5 shadow-md">
          <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span className="truncate">{dropNotification.message}</span>
        </div>
      )}

      {/* File Tree Container with Drop Zone for Root Directory */}
      <div 
        onDragOver={(e) => {
          const hasOsFiles = Array.from(e.dataTransfer.types || []).includes('Files');
          if (draggedNodeId || hasOsFiles) {
            e.preventDefault();
            e.dataTransfer.dropEffect = hasOsFiles && !draggedNodeId ? 'copy' : 'move';
            if (dragOverFolderId !== 'root') {
              setDragOverFolderId('root');
            }
          }
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target && dragOverFolderId === 'root') {
            setDragOverFolderId(null);
          }
        }}
        onDrop={async (e) => {
          e.preventDefault();
          const hasOsFiles =
            (e.dataTransfer.files && e.dataTransfer.files.length > 0) ||
            Array.from(e.dataTransfer.types || []).includes('Files');
          if (hasOsFiles && !draggedNodeId) {
            const rootWs = getActiveWorkspaceRootNode();
            const droppedEntries = await collectDroppedEntries(e.dataTransfer);
            setDragOverFolderId(null);
            await importFilesWithPaths(droppedEntries, rootWs ? rootWs.id : null);
            return;
          }
          const sourceId = e.dataTransfer.getData('text/plain') || draggedNodeId;
          if (sourceId) {
            const rootWs = getActiveWorkspaceRootNode();
            handleMoveNode(sourceId, rootWs ? rootWs.id : null);
          }
          setDraggedNodeId(null);
          setDragOverFolderId(null);
        }}
        className={`flex-1 overflow-y-auto p-1.5 custom-scrollbar space-y-0.5 transition-colors ${
          dragOverFolderId === 'root' ? 'bg-indigo-950/30 ring-1 ring-inset ring-cyan-500/30' : ''
        }`}
      >
        {renderTreeNodes(null, 0)}
      </div>

      {/* Footer Info */}
      <div className="p-2 border-t border-neutral-800/80 bg-neutral-950 text-[10px] text-neutral-500 flex items-center justify-between">
        <span className="flex items-center gap-1 text-emerald-400 font-mono">
          <Sparkles className="w-3 h-3 text-emerald-400" />
          <span>Realtime Synced</span>
        </span>
        <span className="font-mono text-cyan-400">{activeWorkspaceNodes.length} items</span>
      </div>

      {/* Context Menu */}
      {contextMenu && (
        <div
          style={{ top: contextMenu.y, left: contextMenu.x }}
          className="fixed z-50 w-52 bg-neutral-900 border border-neutral-700/90 rounded-xl shadow-2xl p-1 text-xs text-white backdrop-blur-md animate-in fade-in duration-100"
        >
          <button
            onClick={() => handleCreateFile(contextMenu.targetNodeId)}
            className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-neutral-800 flex items-center gap-2 cursor-pointer transition-colors"
          >
            <FilePlus className="w-3.5 h-3.5 text-indigo-400" />
            <span>New File...</span>
          </button>
          <button
            onClick={() => handleCreateFolder(contextMenu.targetNodeId)}
            className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-neutral-800 flex items-center gap-2 cursor-pointer transition-colors"
          >
            <FolderPlus className="w-3.5 h-3.5 text-cyan-400" />
            <span>New Folder...</span>
          </button>
          <button
            onClick={() => {
              if (contextMenu.targetNodeId) setSelectedNodeId(contextMenu.targetNodeId);
              setContextMenu(null);
              fileInputRef.current?.click();
            }}
            className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-neutral-800 flex items-center gap-2 cursor-pointer transition-colors"
          >
            <Upload className="w-3.5 h-3.5 text-emerald-400" />
            <span>Upload Files...</span>
          </button>
          <button
            onClick={() => {
              if (contextMenu.targetNodeId) setSelectedNodeId(contextMenu.targetNodeId);
              setContextMenu(null);
              folderInputRef.current?.click();
            }}
            className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-neutral-800 flex items-center gap-2 cursor-pointer transition-colors"
          >
            <FolderInput className="w-3.5 h-3.5 text-sky-400" />
            <span>Upload Folder...</span>
          </button>

          <div className="my-1 border-t border-neutral-800" />

          <button
            onClick={handleCreateWorkspace}
            className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-neutral-800 flex items-center gap-2 cursor-pointer transition-colors text-indigo-300 font-semibold"
          >
            <Layers className="w-3.5 h-3.5 text-indigo-400" />
            <span>New Workspace Directory...</span>
          </button>

          {contextMenu.targetNodeId && (
            <>
              {(() => {
                const targetNode = nodes.find((n) => n.id === contextMenu.targetNodeId);
                const isMdFile =
                  targetNode &&
                  targetNode.type === 'file' &&
                  (targetNode.name.toLowerCase().endsWith('.md') || targetNode.language === 'markdown') &&
                  !targetNode.id.endsWith('-mindmap');
                if (!isMdFile || !onAddToWorkspaceContext) return null;
                return (
                  <button
                    onClick={() => {
                      onAddToWorkspaceContext(targetNode);
                      setContextMenu(null);
                    }}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-neutral-800 text-indigo-300 flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <ListOrdered className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Add to Workspace Context</span>
                  </button>
                );
              })()}
              <div className="my-1 border-t border-neutral-800" />
              <button
                onClick={() => handleRename(contextMenu.targetNodeId!)}
                className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-neutral-800 flex items-center gap-2 cursor-pointer transition-colors"
              >
                <Edit3 className="w-3.5 h-3.5 text-amber-400" />
                <span>Rename</span>
              </button>
              <button
                onClick={() => handleDelete(contextMenu.targetNodeId!)}
                className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-neutral-800 hover:bg-rose-950/60 text-rose-300 flex items-center gap-2 cursor-pointer transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                <span>Delete</span>
              </button>
            </>
          )}
        </div>
      )}

      {/* Inline Create File / Rename Blur Spotlight Overlay */}
      <InlineFileNameSpotlight
        isOpen={Boolean(inlineEdit)}
        targetRef={inlineRowRef}
        mode={inlineEdit?.mode ?? 'createFile'}
        isFolder={inlineEdit?.isFolder}
        currentValue={inlineEdit?.value ?? ''}
        onBackdropClick={commitInlineEdit}
      />

      {/* Create Folder / Workspace Modals */}
      {(activeModal === 'createFolder' || activeModal === 'createWorkspace') && (
        <div
          className="fixed inset-0 bg-slate-950/55 dark:bg-black/75 backdrop-blur-sm z-[130] flex items-center justify-center p-4 cursor-pointer"
          onClick={() => setActiveModal(null)}
        >
          <div
            className="bg-white dark:bg-[#11131b] border border-slate-200 dark:border-white/12 rounded-2xl p-5 w-full max-w-md shadow-2xl space-y-4 cursor-default text-slate-900 dark:text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-indigo-50 dark:bg-indigo-500/15 border border-indigo-200/80 dark:border-indigo-500/30 flex items-center justify-center">
                  {activeModal === 'createFolder' && <FolderPlus className="w-4 h-4 text-sky-600 dark:text-cyan-400" />}
                  {activeModal === 'createWorkspace' && <Layers className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />}
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white leading-tight">
                    {activeModal === 'createFolder' && 'Create New Folder'}
                    {activeModal === 'createWorkspace' && 'Create Workspace Directory'}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={
                activeModal === 'createFolder'
                  ? submitCreateFolder
                  : submitCreateWorkspace
              }
              className="space-y-3.5"
            >
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-neutral-300">
                  {activeModal === 'createWorkspace'
                    ? 'Workspace Directory Name'
                    : 'Folder Name'}
                </label>
                <input
                  type="text"
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  placeholder={
                    activeModal === 'createWorkspace'
                      ? 'my-workspace'
                      : 'folder-name'
                  }
                  autoFocus
                  required
                  className="w-full bg-slate-50 dark:bg-[#090b10] border border-slate-300 dark:border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500 font-mono transition-all"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => setActiveModal(null)}
                  className="px-3.5 py-2 bg-slate-100 dark:bg-white/[0.06] hover:bg-slate-200 dark:hover:bg-white/[0.12] text-slate-700 dark:text-neutral-200 text-xs font-medium rounded-xl cursor-pointer transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-xl shadow-xs cursor-pointer transition-colors"
                >
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Reset Tree Modal */}
      {activeModal === 'confirmResetTree' && (
        <div
          className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 cursor-pointer"
          onClick={() => setActiveModal(null)}
        >
          <div
            className="bg-neutral-900 border border-neutral-700 rounded-2xl p-4 w-full max-w-sm shadow-2xl space-y-3 cursor-default"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-neutral-800 pb-2">
              <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
                <RefreshCw className="w-4 h-4 text-amber-400" />
                <span>Re-initialize File Tree?</span>
              </h3>
              <button onClick={() => setActiveModal(null)} className="text-neutral-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-neutral-300">
              Rebuild the workspace folder view from your current documents and workspaces? Your notes remain untouched.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="px-3 py-1 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-xs font-semibold rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmResetTree}
                className="px-4 py-1 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-lg shadow-sm cursor-pointer"
              >
                Rebuild Tree
              </button>
            </div>
          </div>
        </div>
      )}

      {/* File Editor Modal */}
      {activeModal === 'fileEditor' && editingFile && (
        <div 
          className="fixed inset-0 bg-black/85 backdrop-blur-md z-50 flex items-center justify-center p-4 cursor-pointer"
          onClick={() => setActiveModal(null)}
        >
          <div 
            className="bg-neutral-900 border border-neutral-700 rounded-2xl p-4 w-full max-w-2xl h-[75vh] flex flex-col shadow-2xl space-y-3 cursor-default"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-neutral-800 pb-2">
              <div className="flex items-center gap-2">
                {getFileIcon(editingFile.name, false)}
                <span className="text-xs font-bold font-mono text-white">{editingFile.name}</span>
                <span className="text-[10px] bg-neutral-800 text-cyan-400 px-2 py-0.5 rounded border border-neutral-700 font-mono">
                  {editingFile.language || 'text'}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={handleSaveFileContent}
                  className="px-3 py-1 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-lg flex items-center gap-1 shadow-sm cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Save Content</span>
                </button>
                <button
                  onClick={() => setActiveModal(null)}
                  className="p-1 text-neutral-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 bg-black rounded-xl border border-neutral-800 p-2 overflow-hidden flex flex-col">
              <textarea
                value={fileContent}
                onChange={(e) => setFileContent(e.target.value)}
                placeholder="Write code or text content here..."
                className="w-full h-full bg-transparent text-xs text-neutral-200 font-mono focus:outline-none resize-none leading-relaxed custom-scrollbar p-2"
              />
            </div>

            <div className="flex items-center justify-between text-[11px] text-neutral-500 font-mono">
              <span>Lines: {fileContent.split('\n').length}</span>
              <span>Updated: {editingFile.updatedAt || 'Just now'}</span>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Move to Workspace Modal */}
      {isBulkMoveModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4 animate-in fade-in duration-150">
          <div className="bg-[#111218] border border-neutral-700/90 rounded-2xl p-4 w-full max-w-sm shadow-2xl space-y-3 text-neutral-200">
            <div className="flex items-center justify-between pb-2 border-b border-neutral-800">
              <h3 className="text-xs font-bold text-white flex items-center gap-2">
                <FolderInput className="w-4 h-4 text-indigo-400" />
                Move {selectedDocIds.size} Notes to Workspace
              </h3>
              <button
                onClick={() => setIsBulkMoveModalOpen(false)}
                className="text-neutral-500 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5 max-h-56 overflow-y-auto custom-scrollbar">
              {(workspaces.length > 0 ? workspaces : [{ id: 'ws-default-my-workspace', name: 'My Workspace', description: 'Primary master folder' }]).map((ws) => (
                <div
                  key={ws.id}
                  onClick={() => setTargetBulkWorkspaceId(ws.id)}
                  className={`p-2.5 rounded-xl border flex items-center justify-between cursor-pointer transition-all ${
                    targetBulkWorkspaceId === ws.id
                      ? 'bg-indigo-950/80 border-indigo-600 text-white font-semibold shadow-xs'
                      : 'bg-neutral-900/60 hover:bg-neutral-900 border-neutral-800 text-neutral-300'
                  }`}
                >
                  <div className="flex items-center gap-2 truncate">
                    <Folder className="w-4 h-4 text-indigo-400 shrink-0" />
                    <div className="truncate">
                      <span className="text-xs truncate block">{ws.name}</span>
                      {ws.description && (
                        <span className="text-[10px] text-neutral-500 truncate block">{ws.description}</span>
                      )}
                    </div>
                  </div>
                  {targetBulkWorkspaceId === ws.id && (
                    <Check className="w-4 h-4 text-indigo-400 shrink-0" />
                  )}
                </div>
              ))}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-800">
              <button
                onClick={() => setIsBulkMoveModalOpen(false)}
                className="px-3 py-1.5 rounded-lg text-xs text-neutral-400 hover:text-white bg-neutral-900 border border-neutral-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={() => handleExecuteBulkMove(targetBulkWorkspaceId)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 shadow-sm cursor-pointer"
              >
                Move Notes Now
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
