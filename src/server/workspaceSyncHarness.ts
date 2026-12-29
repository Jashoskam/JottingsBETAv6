import { stateDirectory } from './stateDirectory';
import type http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Express, NextFunction, Request, Response } from 'express';
import { distributedRateLimit } from "./distributedRateLimit";
import { WebSocket, WebSocketServer } from 'ws';
import type { Flashcard, JotDocument, Workspace } from '../types';
import {
  applyWorkspaceWriteAction,
  executeWorkspaceReadTool,
  type WorkspaceAgentAction,
  type WorkspaceSnapshot,
  type WorkspaceToolActionType,
} from '../utils/aiWorkspaceAgent';
import { validateAndSanitizeDocument } from '../utils/dataIntegrity';
import { exportDocumentToMarkdown, importMarkdownToDocument } from '../utils/markdownUtils';

export type WorkspaceSyncScope = 'sync:read' | 'sync:write';

export interface WorkspaceSyncAuthUser {
  id: string;
  email?: string;
}

export interface WorkspaceSyncRequest extends Request {
  authUser?: WorkspaceSyncAuthUser;
  authToken?: string;
  harnessActor?: {
    ownerId: string;
    tokenId?: string;
    label: string;
    client: 'claude-code' | 'chatgpt-extension' | 'browser' | 'bridge' | 'external';
    scopes: WorkspaceSyncScope[];
  };
}

export interface StoredHarnessToken {
  id: string;
  ownerId: string;
  label: string;
  clientType: 'claude-code' | 'chatgpt-extension' | 'universal';
  prefix: string;
  tokenHash: string;
  scopes: WorkspaceSyncScope[];
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

export interface WorkspaceSyncActivityEntry {
  id: string;
  timestamp: string;
  actor: string;
  client: string;
  summary: string;
  revision: number;
  docId?: string;
  docTitle?: string;
}

interface WorkspaceSyncRoom {
  ownerId: string;
  revision: number;
  workspaces: Workspace[];
  documents: JotDocument[];
  flashcards: Flashcard[];
  activeDocumentId?: string;
  updatedAt: string;
  seenOpIds: string[];
  seenOpSet: Set<string>;
  activityLog: WorkspaceSyncActivityEntry[];
  peers: Map<string, WorkspaceWsPeer>;
  sseClients: Set<Response>;
}

interface WorkspaceWsPeer {
  id: string;
  ws: WebSocket;
  ownerId: string;
  clientName: string;
  clientType: string;
  scopes: WorkspaceSyncScope[];
  tokenId?: string;
  isAlive: boolean;
}

export interface WorkspaceSyncHarnessOptions {
  stateDir?: string;
  requireAuth: (req: WorkspaceSyncRequest, res: Response, next: NextFunction) => void;
  isDeveloperAccount: (email?: string | null) => boolean;
  verifySupabaseJwt?: (token: string) => Promise<WorkspaceSyncAuthUser | null>;
  hasCloudStorage?: (userId: string) => Promise<boolean>;
}

const MAX_SEEN_OPS = 400;
const MAX_ACTIVITY_ENTRIES = 100;

const WORKSPACE_SYNC_MCP_TOOLS = [
  {
    name: 'workspace_sync_status',
    description:
      'Inspect live JottingLabs workspace.sync revision, connected browser/bridge clients, workspace folders, and recent Claude Code / ChatGPT activity.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'workspace_list_docs',
    description: 'List active notes across the live JottingLabs workspace.sync state.',
    inputSchema: {
      type: 'object',
      properties: {
        workspaceId: { type: 'string', description: 'Optional workspace ID filter' },
      },
    },
  },
  {
    name: 'workspace_read_doc',
    description:
      'Read a live note from workspace.sync by ID, exact title, or "active". Supports JSON block view or Markdown export.',
    inputSchema: {
      type: 'object',
      properties: {
        docIdOrTitle: { type: 'string', description: 'Document ID, exact title, or "active"' },
        format: { type: 'string', enum: ['structured', 'markdown', 'both'], default: 'both' },
      },
      required: ['docIdOrTitle'],
    },
  },
  {
    name: 'workspace_search',
    description: 'Full-text search across notes and blocks in the live JottingLabs workspace.sync.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search terms' },
      },
      required: ['query'],
    },
  },
  {
    name: 'workspace_apply_action',
    description:
      'Apply a structured workspace mutation (create_document, rename_document, insert_blocks, update_block, delete_block, update_tags, create_flashcards) to live workspace.sync and stream updates immediately to all open JottingLabs clients.',
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: [
            'create_document',
            'rename_document',
            'insert_blocks',
            'update_block',
            'delete_block',
            'update_tags',
            'create_flashcards',
          ],
        },
        docIdOrTitle: { type: 'string' },
        title: { type: 'string' },
        newTitle: { type: 'string' },
        workspaceId: { type: 'string' },
        markdown: { type: 'string' },
        content: { type: 'string' },
        position: { type: 'string', enum: ['top', 'end', 'before', 'after'] },
        anchorBlockId: { type: 'string' },
        blockId: { type: 'string' },
        blockType: { type: 'string' },
        tags: { type: 'array', items: { type: 'string' } },
        topic: { type: 'string' },
        cards: {
          type: 'array',
          items: {
            type: 'object',
            properties: { question: { type: 'string' }, answer: { type: 'string' } },
          },
        },
        expectedRevision: { type: 'number', description: 'Optional optimistic concurrency check' },
        opId: { type: 'string', description: 'Optional idempotency key' },
        actor: { type: 'string', description: 'Optional agent label e.g. Claude Code' },
      },
      required: ['action'],
    },
  },
  {
    name: 'workspace_import_markdown',
    description:
      'Import or overwrite a live JottingLabs note from raw Markdown (with optional YAML frontmatter) and sync immediately to connected browser tabs and local folder vaults.',
    inputSchema: {
      type: 'object',
      properties: {
        fileName: { type: 'string', description: 'Target file name e.g. "API Design.md"' },
        markdown: { type: 'string', description: 'Full Markdown content (optionally with YAML frontmatter)' },
        workspaceId: { type: 'string' },
        docId: { type: 'string', description: 'Optional existing docId to update in place' },
        expectedRevision: { type: 'number' },
        actor: { type: 'string' },
      },
      required: ['markdown'],
    },
  },
];

function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function sanitizeOwnerKey(ownerId: string): string {
  const cleaned = String(ownerId || 'default')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 96);
  return cleaned && cleaned !== '.' && cleaned !== '..' ? cleaned : 'default';
}

function resolveSafeOriginBase(req: Request): string {
  const configured = (process.env.APP_URL || '').trim();
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.origin;
      }
    } catch {
      // fall through
    }
  }
  const rawProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const safeProto = rawProto === 'http' || rawProto === 'https' ? rawProto : 'https';
  const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000')
    .split(',')[0]
    .trim();
  const safeHost = /^[a-zA-Z0-9.-]+(?::\d{1,5})?$/.test(rawHost) ? rawHost : 'localhost:3000';
  return `${safeProto}://${safeHost}`;
}

function sanitizeWorkspaceList(raw: unknown): Workspace[] {
  if (!Array.isArray(raw)) return [];
  const now = new Date().toISOString();
  const out: Workspace[] = [];
  for (const item of raw.slice(0, 100)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 96) : '';
    if (!id) continue;
    out.push({
      id,
      name: typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 120) : 'My Workspace',
      description: typeof obj.description === 'string' ? obj.description.slice(0, 500) : '',
      documentIds: Array.isArray(obj.documentIds)
        ? obj.documentIds.slice(0, 2000).map((d) => String(d))
        : [],
      createdAt: typeof obj.createdAt === 'string' && obj.createdAt ? obj.createdAt : now,
      updatedAt: typeof obj.updatedAt === 'string' && obj.updatedAt ? obj.updatedAt : now,
    });
  }
  return out;
}

function sanitizeDocumentList(raw: unknown): JotDocument[] {
  if (!Array.isArray(raw)) return [];
  const out: JotDocument[] = [];
  for (const item of raw.slice(0, 1000)) {
    if (!item || typeof item !== 'object') continue;
    const checked = validateAndSanitizeDocument(item as JotDocument);
    if (checked.valid && checked.value) {
      out.push(checked.value);
    }
  }
  return out;
}

function detectClientLabel(
  req: Request,
  fallback: 'claude-code' | 'chatgpt-extension' | 'external' = 'external'
): { client: 'claude-code' | 'chatgpt-extension' | 'browser' | 'bridge' | 'external'; actor: string } {
  const hdr = String(req.headers['x-agent-client'] || req.headers['user-agent'] || '').toLowerCase();
  if (hdr.includes('claude')) {
    return { client: 'claude-code', actor: 'Claude Code' };
  }
  if (hdr.includes('openai') || hdr.includes('chatgpt') || hdr.includes('codex')) {
    return { client: 'chatgpt-extension', actor: 'ChatGPT Extension' };
  }
  if (hdr.includes('bridge')) {
    return { client: 'bridge', actor: 'Local Bridge' };
  }
  if (fallback === 'claude-code') return { client: 'claude-code', actor: 'Claude Code' };
  if (fallback === 'chatgpt-extension') return { client: 'chatgpt-extension', actor: 'ChatGPT Extension' };
  return { client: 'external', actor: 'External AI Agent' };
}

export function createWorkspaceSyncHarnessRuntime(options: WorkspaceSyncHarnessOptions) {
  const stateDir = options.stateDir || path.join(stateDirectory('.jottinglabs-agent'), 'workspace-sync');
  const roomsDir = path.join(stateDir, 'rooms');
  const tokensFile = path.join(stateDir, 'tokens.json');
  const ticketSecret =
    (process.env.WORKSPACE_SYNC_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');

  const rooms = new Map<string, WorkspaceSyncRoom>();
  const sseTokenIds = new Map<Response, string>();
  let tokensCache: StoredHarnessToken[] | null = null;

  const ensureDirs = () => {
    fs.mkdirSync(roomsDir, { recursive: true, mode: 0o700 });
  };

  const loadTokens = (): StoredHarnessToken[] => {
    if (tokensCache) return tokensCache;
    try {
      if (fs.existsSync(tokensFile)) {
        const parsed = JSON.parse(fs.readFileSync(tokensFile, 'utf8'));
        if (Array.isArray(parsed)) {
          tokensCache = parsed;
          return tokensCache;
        }
      }
    } catch (err) {
      console.warn('[WorkspaceSyncHarness] Token store load notice:', err);
    }
    tokensCache = [];
    return tokensCache;
  };

  const saveTokens = (tokens: StoredHarnessToken[]) => {
    tokensCache = tokens;
    try {
      ensureDirs();
      const tmp = `${tokensFile}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(tokens, null, 2), { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmp, tokensFile);
    } catch (err) {
      console.warn('[WorkspaceSyncHarness] Token store save notice:', err);
    }
  };

  const getRoomFilePath = (ownerId: string): string => {
    const safeKey = sanitizeOwnerKey(ownerId);
    const resolved = path.resolve(roomsDir, `${safeKey}.json`);
    const base = path.resolve(roomsDir);
    if (!resolved.startsWith(base + path.sep)) {
      throw new Error('Invalid workspace room key.');
    }
    return resolved;
  };

  const saveRoomSnapshot = (room: WorkspaceSyncRoom) => {
    try {
      ensureDirs();
      const targetFile = getRoomFilePath(room.ownerId);
      const tmp = `${targetFile}.tmp`;
      const payload = {
        ownerId: room.ownerId,
        revision: room.revision,
        workspaces: room.workspaces,
        documents: room.documents,
        flashcards: room.flashcards,
        activeDocumentId: room.activeDocumentId,
        updatedAt: room.updatedAt,
        activityLog: room.activityLog.slice(-MAX_ACTIVITY_ENTRIES),
      };
      fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmp, targetFile);
    } catch (err) {
      console.warn('[WorkspaceSyncHarness] Room save notice:', err);
    }
  };

  const getOrCreateRoom = (ownerId: string): WorkspaceSyncRoom => {
    const existing = rooms.get(ownerId);
    if (existing) return existing;

    let loaded: Partial<WorkspaceSyncRoom> | null = null;
    try {
      const targetFile = getRoomFilePath(ownerId);
      if (fs.existsSync(targetFile)) {
        loaded = JSON.parse(fs.readFileSync(targetFile, 'utf8'));
      }
    } catch {
      loaded = null;
    }

    const now = new Date().toISOString();
    const defaultWs: Workspace = {
      id: 'ws-default-my-workspace',
      name: 'My Workspace',
      description: 'Primary synced workspace',
      documentIds: [],
      createdAt: now,
      updatedAt: now,
    };

    const room: WorkspaceSyncRoom = {
      ownerId,
      revision: typeof loaded?.revision === 'number' && loaded.revision >= 1 ? loaded.revision : 1,
      workspaces:
        Array.isArray(loaded?.workspaces) && loaded.workspaces.length > 0
          ? loaded.workspaces
          : [defaultWs],
      documents: Array.isArray(loaded?.documents) ? loaded.documents : [],
      flashcards: Array.isArray(loaded?.flashcards) ? loaded.flashcards : [],
      activeDocumentId:
        typeof loaded?.activeDocumentId === 'string' ? loaded.activeDocumentId : undefined,
      updatedAt: typeof loaded?.updatedAt === 'string' ? loaded.updatedAt : now,
      seenOpIds: [],
      seenOpSet: new Set<string>(),
      activityLog: Array.isArray(loaded?.activityLog) ? loaded.activityLog : [],
      peers: new Map<string, WorkspaceWsPeer>(),
      sseClients: new Set<Response>(),
    };

    rooms.set(ownerId, room);
    return room;
  };

  const recordOpId = (room: WorkspaceSyncRoom, opId: string): boolean => {
    if (!opId) return true;
    if (room.seenOpSet.has(opId)) return false;
    room.seenOpSet.add(opId);
    room.seenOpIds.push(opId);
    if (room.seenOpIds.length > MAX_SEEN_OPS) {
      const evicted = room.seenOpIds.shift();
      if (evicted) room.seenOpSet.delete(evicted);
    }
    return true;
  };

  const pushActivity = (
    room: WorkspaceSyncRoom,
    entry: Omit<WorkspaceSyncActivityEntry, 'id' | 'timestamp' | 'revision'>
  ): WorkspaceSyncActivityEntry => {
    const full: WorkspaceSyncActivityEntry = {
      id: `act-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      timestamp: new Date().toISOString(),
      revision: room.revision,
      ...entry,
    };
    room.activityLog.push(full);
    if (room.activityLog.length > MAX_ACTIVITY_ENTRIES) {
      room.activityLog = room.activityLog.slice(-MAX_ACTIVITY_ENTRIES);
    }
    return full;
  };

  const broadcastToRoom = (
    room: WorkspaceSyncRoom,
    eventType: string,
    payload: Record<string, unknown>,
    excludePeerId?: string
  ) => {
    const envelope = {
      type: eventType,
      ownerId: room.ownerId,
      revision: room.revision,
      serverTimestamp: new Date().toISOString(),
      ...payload,
    };
    const serialized = JSON.stringify(envelope);

    for (const peer of room.peers.values()) {
      if (excludePeerId && peer.id === excludePeerId) continue;
      if (peer.ws.readyState === WebSocket.OPEN) {
        peer.ws.send(serialized);
      }
    }

    const ssePayload = `event: ${eventType}\ndata: ${serialized}\n\n`;
    for (const sseRes of Array.from(room.sseClients)) {
      if (sseRes.writableEnded) {
        room.sseClients.delete(sseRes);
      } else {
        sseRes.write(ssePayload);
      }
    }
  };

  const signWsTicket = (payload: { uid: string; email?: string; exp: number }): string => {
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = crypto.createHmac('sha256', ticketSecret).update(encoded).digest('base64url');
    return `jlwst_${encoded}.${sig}`;
  };

  const verifyWsTicket = (ticket: string): { uid: string; email?: string; exp: number } | null => {
    if (!ticket || !ticket.startsWith('jlwst_')) return null;
    const raw = ticket.slice(6);
    const dot = raw.lastIndexOf('.');
    if (dot <= 0) return null;
    const encoded = raw.slice(0, dot);
    const sig = raw.slice(dot + 1);
    const expected = crypto.createHmac('sha256', ticketSecret).update(encoded).digest('base64url');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    try {
      const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
      if (!parsed?.uid || !parsed?.exp || Date.now() > Number(parsed.exp)) return null;
      return parsed;
    } catch {
      return null;
    }
  };

  const hasStorageAccess = async (userId: string) => {
    if (!options.hasCloudStorage) return process.env.NODE_ENV !== 'production';
    if (process.env.NODE_ENV !== 'production' && userId.startsWith('local-dev')) return true;
    try { return await options.hasCloudStorage(userId); } catch { return false; }
  };
  const authenticateUserSession = (req: WorkspaceSyncRequest, res: Response, next: NextFunction) => {
    const hasSupabase = Boolean(
      (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim()
    );
    if (!hasSupabase && process.env.NODE_ENV !== 'production') {
      const localDevEmail = String(req.headers['x-studio-dev-email'] || '').trim();
      if (localDevEmail && options.isDeveloperAccount(localDevEmail)) {
        req.authUser = { id: `local-dev-${localDevEmail}`, email: localDevEmail };
        return next();
      }
    }
    return options.requireAuth(req, res, () => {
      void hasStorageAccess(req.authUser?.id || '').then(allowed => {
        if (!allowed) return res.status(403).json({ error: 'Cloud sync requires a paid plan.' });
        return next();
      });
    });
  };

  const resolveHarnessTokenRecord = (rawToken: string): StoredHarnessToken | null => {
    if (!rawToken || !rawToken.startsWith('jl_sync_')) return null;
    const hashed = hashToken(rawToken);
    const tokens = loadTokens();
    const matched = tokens.find((t) => t.tokenHash === hashed && !t.revokedAt) || null;
    return matched;
  };

  const noteHarnessTokenUse = (id: string) => {
    const tokens = loadTokens();
    const token = tokens.find(t => t.id === id && !t.revokedAt);
    if (token && (!token.lastUsedAt || Date.now() - Date.parse(token.lastUsedAt) > 60_000)) {
      token.lastUsedAt = new Date().toISOString();
      saveTokens(tokens);
    }
  };

  const requireWorkspaceSyncAccess = (requiredScope: WorkspaceSyncScope) => {
    return async (req: WorkspaceSyncRequest, res: Response, next: NextFunction) => {
      const authHeader = String(req.headers.authorization || '');
      const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const rawHarnessToken =
        (bearer.startsWith('jl_sync_') ? bearer : '') ||
        String(req.headers['x-harness-token'] || '').trim();

      if (rawHarnessToken) {
        const matched = resolveHarnessTokenRecord(rawHarnessToken);
        if (!matched) {
          return res.status(401).json({
            error: 'Invalid or revoked workspace.sync harness token.',
          });
        }
        if (!(await hasStorageAccess(matched.ownerId))) return res.status(403).json({ error: "Cloud sync requires a paid plan." });
        if (!matched.scopes.includes(requiredScope)) {
          return res.status(403).json({
            error: `Harness token lacks required "${requiredScope}" permission.`,
          });
        }
        noteHarnessTokenUse(matched.id);
        const detected = detectClientLabel(
          req,
          matched.clientType === 'claude-code'
            ? 'claude-code'
            : matched.clientType === 'chatgpt-extension'
            ? 'chatgpt-extension'
            : 'external'
        );
        req.authUser = { id: matched.ownerId };
        req.harnessActor = {
          ownerId: matched.ownerId,
          tokenId: matched.id,
          label: `${detected.actor} (${matched.label})`,
          client: detected.client,
          scopes: matched.scopes,
        };
        return next();
      }

      return authenticateUserSession(req, res, () => {
        const ownerId = req.authUser?.id || 'local-default';
        const detected = detectClientLabel(req, 'external');
        req.harnessActor = {
          ownerId,
          label: req.authUser?.email || detected.actor,
          client: req.headers['x-agent-client'] ? detected.client : 'browser',
          scopes: ['sync:read', 'sync:write'],
        };
        return next();
      });
    };
  };

  const applyMutationToRoom = (params: {
    room: WorkspaceSyncRoom;
    actionType: WorkspaceToolActionType;
    payload: Record<string, unknown>;
    actor: string;
    client: string;
    opId?: string;
    expectedRevision?: number;
    excludePeerId?: string;
  }): {
    status: number;
    ok: boolean;
    duplicate?: boolean;
    conflict?: boolean;
    error?: string;
    message: string;
    revision: number;
    mutatedDoc?: JotDocument;
    activeDocumentId?: string;
    workspaces: Workspace[];
    documents: JotDocument[];
  } => {
    const { room, actionType, payload, actor, client, opId, expectedRevision, excludePeerId } = params;

    if (opId && !recordOpId(room, opId)) {
      return {
        status: 200,
        ok: true,
        duplicate: true,
        message: 'Duplicate opId skipped idempotently.',
        revision: room.revision,
        activeDocumentId: room.activeDocumentId,
        workspaces: room.workspaces,
        documents: room.documents,
      };
    }

    if (typeof expectedRevision === 'number' && expectedRevision !== room.revision) {
      return {
        status: 409,
        ok: false,
        conflict: true,
        error: `Revision conflict: workspace.sync is at revision ${room.revision}, caller expected ${expectedRevision}.`,
        message: 'Revision conflict',
        revision: room.revision,
        activeDocumentId: room.activeDocumentId,
        workspaces: room.workspaces,
        documents: room.documents,
      };
    }

    const currentDoc =
      room.documents.find((d) => !d.isDeleted && d.id === room.activeDocumentId) ||
      room.documents.find((d) => !d.isDeleted);

    const snapshot: WorkspaceSnapshot = {
      currentDocument: currentDoc,
      allDocs: room.documents,
      workspaces: room.workspaces,
      activeWorkspaceId: currentDoc?.workspaceId || room.workspaces[0]?.id,
      flashcards: room.flashcards,
    };

    const action: WorkspaceAgentAction = {
      id: opId || `hact-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      kind: 'write',
      type: actionType,
      label: actionType,
      summary: `${actor}: ${actionType}`,
      payload,
    };

    const result = applyWorkspaceWriteAction(snapshot, action);
    if (!result.applied) {
      return {
        status: 400,
        ok: false,
        error: result.message,
        message: result.message,
        revision: room.revision,
        activeDocumentId: room.activeDocumentId,
        workspaces: room.workspaces,
        documents: room.documents,
      };
    }

    room.documents = result.documents;
    room.workspaces = result.workspaces;
    room.flashcards = result.flashcards;
    if (result.activeDocumentId) {
      room.activeDocumentId = result.activeDocumentId;
    }
    room.revision += 1;
    room.updatedAt = new Date().toISOString();

    const activity = pushActivity(room, {
      actor,
      client,
      summary: result.message,
      docId: result.mutatedDoc?.id,
      docTitle: result.mutatedDoc?.title,
    });
    saveRoomSnapshot(room);

    if (result.mutatedDoc) {
      broadcastToRoom(
        room,
        'workspace:doc-upsert',
        {
          actor,
          client,
          opId,
          message: result.message,
          document: result.mutatedDoc,
          workspaces: room.workspaces,
          activeDocumentId: room.activeDocumentId,
          activity,
        },
        excludePeerId
      );
    } else {
      broadcastToRoom(
        room,
        'workspace:snapshot',
        {
          actor,
          client,
          opId,
          message: result.message,
          workspaces: room.workspaces,
          documents: room.documents,
          flashcards: room.flashcards,
          activeDocumentId: room.activeDocumentId,
          activity,
        },
        excludePeerId
      );
    }

    return {
      status: 200,
      ok: true,
      message: result.message,
      revision: room.revision,
      mutatedDoc: result.mutatedDoc,
      activeDocumentId: room.activeDocumentId,
      workspaces: room.workspaces,
      documents: room.documents,
    };
  };

  const applyMarkdownImportToRoom = (params: {
    room: WorkspaceSyncRoom;
    markdown: string;
    fileName?: string;
    docId?: string;
    workspaceId?: string;
    actor: string;
    client: string;
    expectedRevision?: number;
  }) => {
    const { room, markdown, fileName, docId, workspaceId, actor, client, expectedRevision } = params;
    if (typeof expectedRevision === 'number' && expectedRevision !== room.revision) {
      return {
        status: 409,
        ok: false,
        error: `Revision conflict: workspace.sync is at revision ${room.revision}, caller expected ${expectedRevision}.`,
        revision: room.revision,
      };
    }

    const parsed = importMarkdownToDocument(markdown, fileName || 'Imported Note.md');
    const existing =
      (docId ? room.documents.find((d) => !d.isDeleted && d.id === docId) : undefined) ||
      room.documents.find((d) => !d.isDeleted && d.id === parsed.id) ||
      room.documents.find(
        (d) =>
          !d.isDeleted &&
          d.title.trim().toLowerCase() === parsed.title.trim().toLowerCase()
      );

    const targetWsId =
      workspaceId ||
      existing?.workspaceId ||
      parsed.workspaceId ||
      room.workspaces[0]?.id ||
      'ws-default-my-workspace';

    const now = new Date().toISOString();
    const candidate: JotDocument = {
      ...parsed,
      id: existing?.id || docId || parsed.id || `doc-sync-${Date.now()}`,
      workspaceId: targetWsId,
      createdAt: existing?.createdAt || parsed.createdAt || now,
      updatedAt: now,
      author: existing?.author || actor,
    };

    const checked = validateAndSanitizeDocument(candidate);
    if (!checked.valid || !checked.value) {
      return {
        status: 400,
        ok: false,
        error: checked.errors.join('; ') || 'Imported Markdown document failed validation.',
        revision: room.revision,
      };
    }

    if (existing) {
      room.documents = room.documents.map((d) => (d.id === existing.id ? checked.value! : d));
    } else {
      room.documents = [...room.documents, checked.value];
    }

    room.workspaces = room.workspaces.map((ws) =>
      ws.id === targetWsId
        ? {
            ...ws,
            documentIds: Array.from(new Set([...(ws.documentIds || []), checked.value!.id])),
            updatedAt: now,
          }
        : ws
    );
    room.activeDocumentId = checked.value.id;
    room.revision += 1;
    room.updatedAt = now;

    const message = `${existing ? 'Updated' : 'Imported'} "${checked.value.title}" via Markdown`;
    const activity = pushActivity(room, {
      actor,
      client,
      summary: message,
      docId: checked.value.id,
      docTitle: checked.value.title,
    });
    saveRoomSnapshot(room);

    broadcastToRoom(room, 'workspace:doc-upsert', {
      actor,
      client,
      message,
      document: checked.value,
      workspaces: room.workspaces,
      activeDocumentId: room.activeDocumentId,
      activity,
    });

    return {
      status: 200,
      ok: true,
      message,
      revision: room.revision,
      document: checked.value,
    };
  };

  function registerRoutes(app: Express): void {
    const syncLimiter = distributedRateLimit("workspaceSyncHarness:syncLimiter", {
      windowMs: 60 * 1000,
      max: 240,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: 'workspace.sync rate limit exceeded. Retry shortly.' },
    });

    // CORS preflight for external ChatGPT extensions / Custom GPT Actions / Claude HTTP MCP
    app.options('/api/workspace/sync/*splat', (req: Request, res: Response) => {
      const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
      if (origin) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
      }
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Authorization, Content-Type, X-Harness-Token, X-Agent-Client'
      );
      return res.status(204).end();
    });

    // Apply scoped CORS echo ONLY when caller authenticates with explicit Bearer/Harness token (never cookies)
    app.use('/api/workspace/sync', (req: Request, res: Response, next: NextFunction) => {
      const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
      if (origin && (req.headers.authorization || req.headers['x-harness-token'])) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
      }
      next();
    });

    // Public OpenAPI 3.1.0 specification for ChatGPT Custom GPT Actions & ChatGPT Extensions
    app.get('/api/workspace/sync/openapi.json', (req: Request, res: Response) => {
      const originBase = resolveSafeOriginBase(req);
      return res.json({
        openapi: '3.1.0',
        info: {
          title: 'JottingLabs workspace.sync Bidirectional Harness API',
          version: '1.0.0',
          description:
            'Bidirectional live bridge connecting ChatGPT extensions, Custom GPT Actions, and Claude Code directly to the live JottingLabs workspace.sync state and local vault.',
        },
        servers: [{ url: originBase }],
        components: {
          securitySchemes: {
            HarnessBearerAuth: {
              type: 'http',
              scheme: 'bearer',
              bearerFormat: 'jl_sync_...',
              description: 'Scoped workspace.sync harness token minted inside JottingLabs.',
            },
          },
        },
        security: [{ HarnessBearerAuth: [] }],
        paths: {
          '/api/workspace/sync/status': {
            get: {
              operationId: 'getWorkspaceSyncStatus',
              summary: 'Get live workspace.sync revision, connected peers, workspaces, and agent activity',
              responses: { '200': { description: 'Live sync status' } },
            },
          },
          '/api/workspace/sync/docs': {
            get: {
              operationId: 'listWorkspaceDocuments',
              summary: 'List all active documents in the live JottingLabs workspace',
              parameters: [
                { name: 'workspaceId', in: 'query', required: false, schema: { type: 'string' } },
                { name: 'includeBlocks', in: 'query', required: false, schema: { type: 'boolean' } },
              ],
              responses: { '200': { description: 'Document list' } },
            },
          },
          '/api/workspace/sync/docs/{docIdOrTitle}': {
            get: {
              operationId: 'readWorkspaceDocument',
              summary: 'Read a live document and its Markdown representation from workspace.sync',
              parameters: [
                { name: 'docIdOrTitle', in: 'path', required: true, schema: { type: 'string' } },
                { name: 'format', in: 'query', required: false, schema: { type: 'string', enum: ['json', 'markdown', 'both'] } },
              ],
              responses: { '200': { description: 'Document payload and Markdown' }, '404': { description: 'Document not found' } },
            },
          },
          '/api/workspace/sync/docs/mutate': {
            post: {
              operationId: 'mutateWorkspaceDocument',
              summary: 'Apply a structured mutation (create_document, rename_document, insert_blocks, update_block, delete_block, update_tags, create_flashcards) or Markdown import to live workspace.sync',
              requestBody: {
                required: true,
                content: {
                  'application/json': {
                    schema: {
                      type: 'object',
                      properties: {
                        action: {
                          type: 'string',
                          enum: [
                            'create_document',
                            'rename_document',
                            'insert_blocks',
                            'update_block',
                            'delete_block',
                            'update_tags',
                            'create_flashcards',
                            'import_markdown',
                          ],
                        },
                        docIdOrTitle: { type: 'string' },
                        title: { type: 'string' },
                        newTitle: { type: 'string' },
                        markdown: { type: 'string' },
                        content: { type: 'string' },
                        position: { type: 'string', enum: ['top', 'end', 'before', 'after'] },
                        anchorBlockId: { type: 'string' },
                        blockId: { type: 'string' },
                        tags: { type: 'array', items: { type: 'string' } },
                        expectedRevision: { type: 'integer' },
                        opId: { type: 'string' },
                        actor: { type: 'string' },
                      },
                      required: ['action'],
                    },
                  },
                },
              },
              responses: {
                '200': { description: 'Mutation applied and broadcast to live workspace' },
                '409': { description: 'Optimistic concurrency revision conflict' },
              },
            },
          },
          '/api/workspace/sync/push': {
            post: {
              operationId: 'pushWorkspaceSnapshot',
              summary: 'Push a full workspace snapshot into live workspace.sync',
              responses: { '200': { description: 'Snapshot accepted' } },
            },
          },
        },
      });
    });

    // Mint an ephemeral HMAC WebSocket ticket for browser tabs authenticated via Supabase
    app.post('/api/workspace/sync/ws-ticket', syncLimiter, authenticateUserSession, (req: WorkspaceSyncRequest, res) => {
      const uid = req.authUser?.id;
      if (!uid) {
        return res.status(401).json({ error: 'Authentication required.' });
      }
      const exp = Date.now() + 5 * 60_000;
      const ticket = signWsTicket({ uid, email: req.authUser?.email, exp });
      return res.json({ ticket, ownerId: uid, expiresAt: new Date(exp).toISOString() });
    });

    // Manage scoped harness tokens (`jl_sync_...`) for Claude Code & ChatGPT Extensions
    app.get('/api/workspace/sync/tokens', syncLimiter, authenticateUserSession, (req: WorkspaceSyncRequest, res) => {
      const uid = req.authUser?.id;
      if (!uid) return res.status(401).json({ error: 'Authentication required.' });
      const tokens = loadTokens()
        .filter((t) => t.ownerId === uid && !t.revokedAt)
        .map(({ tokenHash: _h, ...safe }) => safe);
      return res.json({ tokens });
    });

    app.post('/api/workspace/sync/tokens', syncLimiter, authenticateUserSession, (req: WorkspaceSyncRequest, res) => {
      const uid = req.authUser?.id;
      if (!uid) return res.status(401).json({ error: 'Authentication required.' });
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const label = String(body.label || 'AI Harness Bridge Token').trim().slice(0, 80) || 'AI Harness Bridge Token';
      const clientType =
        body.clientType === 'claude-code' || body.clientType === 'chatgpt-extension'
          ? body.clientType
          : 'universal';
      const rawScopes = body.scopes === undefined ? ['sync:read'] : body.scopes;
      if (!Array.isArray(rawScopes) || rawScopes.length === 0 || rawScopes.some((scope: unknown) => scope !== 'sync:read' && scope !== 'sync:write')) {
        return res.status(400).json({ error: 'Choose valid harness token scopes.' });
      }
      const scopes = rawScopes.filter(
        (s: unknown): s is WorkspaceSyncScope => s === 'sync:read' || s === 'sync:write'
      );
      const finalScopes: WorkspaceSyncScope[] = Array.from(new Set(scopes));

      const rawToken = `jl_sync_${crypto.randomBytes(24).toString('hex')}`;
      const record: StoredHarnessToken = {
        id: `htok_${crypto.randomBytes(6).toString('hex')}`,
        ownerId: uid,
        label,
        clientType,
        prefix: `${rawToken.slice(0, 14)}...${rawToken.slice(-4)}`,
        tokenHash: hashToken(rawToken),
        scopes: finalScopes,
        createdAt: new Date().toISOString(),
        lastUsedAt: null,
        revokedAt: null,
      };

      const tokens = loadTokens();
      tokens.push(record);
      saveTokens(tokens);

      const { tokenHash: _h, ...safeSummary } = record;
      return res.status(201).json({
        token: rawToken,
        summary: safeSummary,
      });
    });

    app.delete('/api/workspace/sync/tokens/:id', syncLimiter, authenticateUserSession, (req: WorkspaceSyncRequest, res) => {
      const uid = req.authUser?.id;
      if (!uid) return res.status(401).json({ error: 'Authentication required.' });
      const tokens = loadTokens();
      const target = tokens.find((t) => t.id === req.params.id && t.ownerId === uid && !t.revokedAt);
      if (!target) {
        return res.status(404).json({ error: 'Harness token not found.' });
      }
      target.revokedAt = new Date().toISOString();
      saveTokens(tokens);
      const room = rooms.get(uid);
      if (room) {
        for (const peer of room.peers.values()) if (peer.tokenId === target.id) peer.ws.close(1008, 'Token revoked');
        for (const stream of room.sseClients) if (sseTokenIds.get(stream) === target.id) stream.end();
      }
      return res.json({ ok: true, id: target.id });
    });

    // Live workspace.sync Status
    app.get('/api/workspace/sync/status', syncLimiter, requireWorkspaceSyncAccess('sync:read'), (req: WorkspaceSyncRequest, res) => {
      const ownerId = req.harnessActor?.ownerId || req.authUser?.id || 'local-default';
      const room = getOrCreateRoom(ownerId);
      const activeDocs = room.documents.filter((d) => !d.isDeleted);
      return res.json({
        ownerId: room.ownerId,
        revision: room.revision,
        updatedAt: room.updatedAt,
        activeDocumentId: room.activeDocumentId,
        workspaceCount: room.workspaces.length,
        documentCount: activeDocs.length,
        connectedPeers: Array.from(room.peers.values()).map((p) => ({
          id: p.id,
          clientName: p.clientName,
          clientType: p.clientType,
        })),
        workspaces: room.workspaces,
        recentActivity: room.activityLog.slice(-15).reverse(),
      });
    });

    // List live workspace.sync documents
    app.get('/api/workspace/sync/docs', syncLimiter, requireWorkspaceSyncAccess('sync:read'), (req: WorkspaceSyncRequest, res) => {
      const ownerId = req.harnessActor?.ownerId || req.authUser?.id || 'local-default';
      const room = getOrCreateRoom(ownerId);
      const wsFilter = String(req.query.workspaceId || '').trim();
      const includeBlocks = req.query.includeBlocks === 'true' || req.query.includeBlocks === '1';

      const docs = room.documents
        .filter((d) => !d.isDeleted && (!wsFilter || d.workspaceId === wsFilter))
        .map((d) =>
          includeBlocks
            ? d
            : {
                id: d.id,
                title: d.title,
                workspaceId: d.workspaceId,
                tags: d.tags,
                blockCount: d.blocks?.length || 0,
                updatedAt: d.updatedAt,
              }
        );

      return res.json({
        revision: room.revision,
        activeDocumentId: room.activeDocumentId,
        workspaces: room.workspaces,
        documents: docs,
      });
    });

    // Read a single live workspace.sync document (JSON + Markdown)
    app.get('/api/workspace/sync/docs/:docIdOrTitle', syncLimiter, requireWorkspaceSyncAccess('sync:read'), (req: WorkspaceSyncRequest, res) => {
      const ownerId = req.harnessActor?.ownerId || req.authUser?.id || 'local-default';
      const room = getOrCreateRoom(ownerId);
      const key = String(req.params.docIdOrTitle || '').trim();
      const activeDocs = room.documents.filter((d) => !d.isDeleted);
      const current =
        activeDocs.find((d) => d.id === room.activeDocumentId) || activeDocs[0];

      const doc =
        key === 'active' || key === 'current'
          ? current
          : activeDocs.find((d) => d.id === key) ||
            activeDocs.find((d) => d.title.trim().toLowerCase() === key.toLowerCase()) ||
            activeDocs.find((d) => d.title.toLowerCase().includes(key.toLowerCase()));

      if (!doc) {
        return res.status(404).json({ error: `Document "${key}" not found in workspace.sync.`, revision: room.revision });
      }

      const format = String(req.query.format || 'both');
      const markdown = format === 'json' ? undefined : exportDocumentToMarkdown(doc);
      return res.json({
        revision: room.revision,
        document: format === 'markdown' ? undefined : doc,
        markdown,
      });
    });

    // Push full workspace snapshot from Browser / Local Vault / Extension into workspace.sync
    app.post('/api/workspace/sync/push', syncLimiter, requireWorkspaceSyncAccess('sync:write'), (req: WorkspaceSyncRequest, res) => {
      const ownerId = req.harnessActor?.ownerId || req.authUser?.id || 'local-default';
      const room = getOrCreateRoom(ownerId);
      const body = req.body && typeof req.body === 'object' ? req.body : {};

      const opId = typeof body.opId === 'string' ? body.opId.slice(0, 80) : '';
      if (opId && !recordOpId(room, opId)) {
        return res.json({ ok: true, duplicate: true, revision: room.revision });
      }
      if (typeof body.expectedRevision === 'number' && body.expectedRevision !== room.revision) {
        return res.status(409).json({
          error: `Revision conflict: workspace.sync is at revision ${room.revision}, caller expected ${body.expectedRevision}.`,
          revision: room.revision,
        });
      }

      const nextWorkspaces = sanitizeWorkspaceList(body.workspaces);
      const nextDocuments = sanitizeDocumentList(body.documents);

      if (nextWorkspaces.length > 0) room.workspaces = nextWorkspaces;
      room.documents = nextDocuments;
      if (Array.isArray(body.flashcards)) {
        room.flashcards = body.flashcards.slice(0, 1000);
      }
      if (typeof body.activeDocumentId === 'string' && body.activeDocumentId.trim()) {
        room.activeDocumentId = body.activeDocumentId.trim();
      }
      room.revision += 1;
      room.updatedAt = new Date().toISOString();

      const actor = String(body.actor || req.harnessActor?.label || 'JottingLabs Browser');
      const client = String(body.source || req.harnessActor?.client || 'browser');
      const activity = pushActivity(room, {
        actor,
        client,
        summary: `Synced workspace snapshot (${room.documents.filter((d) => !d.isDeleted).length} active docs)`,
      });
      saveRoomSnapshot(room);

      broadcastToRoom(room, 'workspace:snapshot', {
        actor,
        client,
        opId: opId || undefined,
        workspaces: room.workspaces,
        documents: room.documents,
        flashcards: room.flashcards,
        activeDocumentId: room.activeDocumentId,
        activity,
      });

      return res.json({
        ok: true,
        revision: room.revision,
        updatedAt: room.updatedAt,
        documentCount: room.documents.filter((d) => !d.isDeleted).length,
      });
    });

    // Mutate live workspace.sync via REST (ChatGPT Extensions / Custom GPT Actions / CLI scripts)
    app.post('/api/workspace/sync/docs/mutate', syncLimiter, requireWorkspaceSyncAccess('sync:write'), (req: WorkspaceSyncRequest, res) => {
      const ownerId = req.harnessActor?.ownerId || req.authUser?.id || 'local-default';
      const room = getOrCreateRoom(ownerId);
      const body = req.body && typeof req.body === 'object' ? req.body : {};

      const rawAction = String(body.action || '').trim();
      const actor = String(body.actor || req.harnessActor?.label || 'ChatGPT Extension').slice(0, 80);
      const client = req.harnessActor?.client || 'chatgpt-extension';

      if (rawAction === 'import_markdown') {
        const markdown = typeof body.markdown === 'string' ? body.markdown : '';
        if (!markdown.trim()) {
          return res.status(400).json({ error: 'markdown is required for import_markdown.' });
        }
        const imported = applyMarkdownImportToRoom({
          room,
          markdown,
          fileName: typeof body.fileName === 'string' ? body.fileName : undefined,
          docId: typeof body.docId === 'string' ? body.docId : undefined,
          workspaceId: typeof body.workspaceId === 'string' ? body.workspaceId : undefined,
          actor,
          client,
          expectedRevision: typeof body.expectedRevision === 'number' ? body.expectedRevision : undefined,
        });
        return res.status(imported.status).json(imported);
      }

      const allowedWriteTypes = new Set<string>([
        'create_document',
        'rename_document',
        'insert_blocks',
        'update_block',
        'delete_block',
        'update_tags',
        'create_flashcards',
      ]);
      if (!allowedWriteTypes.has(rawAction)) {
        return res.status(400).json({
          error: `Unsupported workspace.sync mutation action "${rawAction}".`,
        });
      }

      const result = applyMutationToRoom({
        room,
        actionType: rawAction as WorkspaceToolActionType,
        payload: body,
        actor,
        client,
        opId: typeof body.opId === 'string' ? body.opId : undefined,
        expectedRevision: typeof body.expectedRevision === 'number' ? body.expectedRevision : undefined,
      });

      return res.status(result.status).json({
        ok: result.ok,
        duplicate: result.duplicate,
        conflict: result.conflict,
        error: result.error,
        message: result.message,
        revision: result.revision,
        activeDocumentId: result.activeDocumentId,
        document: result.mutatedDoc,
        markdown: result.mutatedDoc ? exportDocumentToMarkdown(result.mutatedDoc) : undefined,
      });
    });

    // Real-time SSE stream of live workspace.sync mutations (for ChatGPT IDE/Browser extensions)
    app.get('/api/workspace/sync/events', requireWorkspaceSyncAccess('sync:read'), (req: WorkspaceSyncRequest, res: Response) => {
      const ownerId = req.harnessActor?.ownerId || req.authUser?.id || 'local-default';
      const room = getOrCreateRoom(ownerId);
      if (room.sseClients.size >= 8) return res.status(429).json({ error: 'Too many live streams.' });

      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      room.sseClients.add(res);
      if (req.harnessActor?.tokenId) sseTokenIds.set(res, req.harnessActor.tokenId);
      res.write(
        `event: workspace:ready\ndata: ${JSON.stringify({
          ownerId: room.ownerId,
          revision: room.revision,
          activeDocumentId: room.activeDocumentId,
          documentCount: room.documents.filter((d) => !d.isDeleted).length,
        })}\n\n`
      );

      const keepalive = setInterval(() => {
        if (!res.writableEnded) res.write(': ping\n\n');
      }, 25_000);
      keepalive.unref?.();

      res.on('close', () => {
        clearInterval(keepalive);
        room.sseClients.delete(res);
        sseTokenIds.delete(res);
      });
    });

    // Bidirectional MCP JSON-RPC 2.0 endpoint specifically for live workspace.sync (Claude Code & Codex CLI)
    app.post('/api/workspace/sync/mcp', syncLimiter, requireWorkspaceSyncAccess('sync:read'), (req: WorkspaceSyncRequest, res: Response) => {
      const rpc = req.body;
      const rpcId = rpc && typeof rpc === 'object' && 'id' in rpc ? rpc.id : null;
      if (!rpc || typeof rpc !== 'object' || rpc.jsonrpc !== '2.0' || typeof rpc.method !== 'string') {
        return res.status(400).json({
          jsonrpc: '2.0',
          id: rpcId,
          error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request.' },
        });
      }

      const method = rpc.method;
      const params = (rpc.params && typeof rpc.params === 'object' ? rpc.params : {}) as Record<string, unknown>;
      const ownerId = req.harnessActor?.ownerId || req.authUser?.id || 'local-default';
      const room = getOrCreateRoom(ownerId);

      if (method === 'initialize') {
        return res.json({
          jsonrpc: '2.0',
          id: rpcId,
          result: {
            protocolVersion: '2024-11-05',
            capabilities: { tools: {} },
            serverInfo: { name: 'jottinglabs-workspace-sync-mcp', version: '1.0.0' },
          },
        });
      }

      if (method === 'notifications/initialized') {
        return res.json({ jsonrpc: '2.0', id: rpcId, result: {} });
      }

      if (method === 'tools/list') {
        return res.json({
          jsonrpc: '2.0',
          id: rpcId,
          result: { tools: WORKSPACE_SYNC_MCP_TOOLS },
        });
      }

      if (method === 'tools/call') {
        const toolName = String(params.name || '').trim();
        const args = (params.arguments && typeof params.arguments === 'object' ? params.arguments : {}) as Record<string, unknown>;
        const activeDocs = room.documents.filter((d) => !d.isDeleted);
        const currentDoc = activeDocs.find((d) => d.id === room.activeDocumentId) || activeDocs[0];
        const snapshot: WorkspaceSnapshot = {
          currentDocument: currentDoc,
          allDocs: room.documents,
          workspaces: room.workspaces,
          activeWorkspaceId: currentDoc?.workspaceId || room.workspaces[0]?.id,
          flashcards: room.flashcards,
        };

        if (toolName === 'workspace_sync_status') {
          return res.json({
            jsonrpc: '2.0',
            id: rpcId,
            result: {
              content: [
                {
                  type: 'text',
                  text: JSON.stringify(
                    {
                      ownerId: room.ownerId,
                      revision: room.revision,
                      activeDocumentId: room.activeDocumentId,
                      workspaces: room.workspaces,
                      documentCount: activeDocs.length,
                      connectedPeers: Array.from(room.peers.values()).map((p) => p.clientName),
                      recentActivity: room.activityLog.slice(-10).reverse(),
                    },
                    null,
                    2
                  ),
                },
              ],
            },
          });
        }

        if (toolName === 'workspace_list_docs') {
          const text = executeWorkspaceReadTool(
            {
              id: 'mcp-list',
              kind: 'read',
              type: 'list_documents',
              label: 'List Docs',
              summary: 'List workspace.sync docs',
              payload: args,
            },
            snapshot
          );
          return res.json({
            jsonrpc: '2.0',
            id: rpcId,
            result: { content: [{ type: 'text', text: `${text}\n\n(workspace.sync revision=${room.revision})` }] },
          });
        }

        if (toolName === 'workspace_read_doc') {
          const docKey = String(args.docIdOrTitle || 'active');
          const found =
            docKey === 'active' || docKey === 'current'
              ? currentDoc
              : activeDocs.find((d) => d.id === docKey) ||
                activeDocs.find((d) => d.title.trim().toLowerCase() === docKey.toLowerCase()) ||
                activeDocs.find((d) => d.title.toLowerCase().includes(docKey.toLowerCase()));
          if (!found) {
            return res.json({
              jsonrpc: '2.0',
              id: rpcId,
              result: { isError: true, content: [{ type: 'text', text: `Document "${docKey}" not found.` }] },
            });
          }
          const format = String(args.format || 'both');
          const structured = executeWorkspaceReadTool(
            {
              id: 'mcp-read',
              kind: 'read',
              type: 'read_document',
              label: 'Read Doc',
              summary: 'Read doc',
              payload: { docIdOrTitle: found.id },
            },
            snapshot
          );
          const md = exportDocumentToMarkdown(found);
          const outText =
            format === 'markdown'
              ? md
              : format === 'structured'
              ? structured
              : `${structured}\n\n--- MARKDOWN ---\n${md}`;

          return res.json({
            jsonrpc: '2.0',
            id: rpcId,
            result: { content: [{ type: 'text', text: outText }] },
          });
        }

        if (toolName === 'workspace_search') {
          const text = executeWorkspaceReadTool(
            {
              id: 'mcp-search',
              kind: 'read',
              type: 'search_workspace',
              label: 'Search',
              summary: 'Search workspace.sync',
              payload: args,
            },
            snapshot
          );
          return res.json({
            jsonrpc: '2.0',
            id: rpcId,
            result: { content: [{ type: 'text', text }] },
          });
        }

        // Write tools require `sync:write` scope
        const scopes = req.harnessActor?.scopes || ['sync:read'];
        if (!scopes.includes('sync:write')) {
          return res.json({
            jsonrpc: '2.0',
            id: rpcId,
            result: {
              isError: true,
              content: [{ type: 'text', text: 'Permission denied: token lacks "sync:write" scope.' }],
            },
          });
        }

        const actor = String(args.actor || req.harnessActor?.label || 'Claude Code').slice(0, 80);
        const client = req.harnessActor?.client || 'claude-code';

        if (toolName === 'workspace_apply_action') {
          const actionType = String(args.action || '').trim() as WorkspaceToolActionType;
          const resMut = applyMutationToRoom({
            room,
            actionType,
            payload: args,
            actor,
            client,
            opId: typeof args.opId === 'string' ? args.opId : undefined,
            expectedRevision: typeof args.expectedRevision === 'number' ? args.expectedRevision : undefined,
          });
          return res.json({
            jsonrpc: '2.0',
            id: rpcId,
            result: {
              isError: !resMut.ok ? true : undefined,
              content: [
                {
                  type: 'text',
                  text: JSON.stringify(
                    {
                      ok: resMut.ok,
                      conflict: resMut.conflict,
                      revision: resMut.revision,
                      message: resMut.message,
                      error: resMut.error,
                      docId: resMut.mutatedDoc?.id,
                      docTitle: resMut.mutatedDoc?.title,
                    },
                    null,
                    2
                  ),
                },
              ],
            },
          });
        }

        if (toolName === 'workspace_import_markdown') {
          const md = typeof args.markdown === 'string' ? args.markdown : '';
          const resImp = applyMarkdownImportToRoom({
            room,
            markdown: md,
            fileName: typeof args.fileName === 'string' ? args.fileName : undefined,
            docId: typeof args.docId === 'string' ? args.docId : undefined,
            workspaceId: typeof args.workspaceId === 'string' ? args.workspaceId : undefined,
            actor,
            client,
            expectedRevision: typeof args.expectedRevision === 'number' ? args.expectedRevision : undefined,
          });
          return res.json({
            jsonrpc: '2.0',
            id: rpcId,
            result: {
              isError: !resImp.ok ? true : undefined,
              content: [
                {
                  type: 'text',
                  text: JSON.stringify(
                    {
                      ok: resImp.ok,
                      revision: resImp.revision,
                      message: (resImp as any).message,
                      error: (resImp as any).error,
                      docId: (resImp as any).document?.id,
                      docTitle: (resImp as any).document?.title,
                    },
                    null,
                    2
                  ),
                },
              ],
            },
          });
        }

        return res.json({
          jsonrpc: '2.0',
          id: rpcId,
          error: { code: -32601, message: `Unknown workspace.sync MCP tool "${toolName}".` },
        });
      }

      return res.json({
        jsonrpc: '2.0',
        id: rpcId,
        error: { code: -32601, message: `Unsupported MCP method "${method}".` },
      });
    });
  }

  function attachWebSocket(server: http.Server): WebSocketServer {
    const wss = new WebSocketServer({ noServer: true, maxPayload: 8 * 1024 * 1024, perMessageDeflate: false });

    const heartbeat = setInterval(() => {
      for (const room of rooms.values()) {
        if (room.peers.size || room.sseClients.size) void hasStorageAccess(room.ownerId).then(allowed => {
          if (!allowed) {
            for (const peer of room.peers.values()) peer.ws.close(1008, 'Cloud plan required');
            for (const stream of room.sseClients) stream.end();
          }
        });
        for (const [peerId, peer] of room.peers.entries()) {
          if (!peer.isAlive) {
            room.peers.delete(peerId);
            peer.ws.terminate();
            continue;
          }
          peer.isAlive = false;
          if (peer.ws.readyState === WebSocket.OPEN) {
            peer.ws.ping();
          }
        }
      }
    }, 30_000);
    heartbeat.unref?.();

    wss.on('close', () => clearInterval(heartbeat));

    server.on('upgrade', async (req, socket, head) => {
      try {
        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1:3000');
        if (reqUrl.pathname !== '/ws/workspace-sync') return;

        const params = reqUrl.searchParams;
        const authHeader = String(req.headers.authorization || '');
        const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
        const rawHarness =
          (bearer.startsWith('jl_sync_') ? bearer : '') ||
          String(params.get('token') || '').trim();
        const ticket = String(params.get('ticket') || '').trim();
        const accessToken =
          (bearer && !bearer.startsWith('jl_sync_') ? bearer : '') ||
          String(params.get('accessToken') || '').trim();

        let ownerId: string | null = null;
        let tokenId: string | undefined;
        let scopes: WorkspaceSyncScope[] = ['sync:read', 'sync:write'];
        let clientName = String(params.get('clientName') || 'JottingLabs Client').slice(0, 80);
        let clientType = String(params.get('clientType') || 'browser').slice(0, 40);

        if (rawHarness) {
          const matched = resolveHarnessTokenRecord(rawHarness);
          if (!matched) {
            socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
            socket.destroy();
            return;
          }
          ownerId = matched.ownerId;
          tokenId = matched.id;
          scopes = matched.scopes;
          clientType = matched.clientType;
          clientName = params.get('clientName') || matched.label;
        } else if (ticket) {
          const verified = verifyWsTicket(ticket);
          if (!verified) {
            socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
            socket.destroy();
            return;
          }
          ownerId = verified.uid;
        } else if (accessToken && options.verifySupabaseJwt) {
          const user = await options.verifySupabaseJwt(accessToken);
          if (!user) {
            socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
            socket.destroy();
            return;
          }
          ownerId = user.id;
        } else {
          const allowDisableAuth =
            process.env.DISABLE_API_AUTH === 'true' && process.env.NODE_ENV !== 'production';
          if (allowDisableAuth) {
            ownerId = String(params.get('ownerId') || 'local-dev').slice(0, 80);
          } else {
            socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
            socket.destroy();
            return;
          }
        }

        if (!ownerId || !(await hasStorageAccess(ownerId)) || !scopes.includes('sync:read') || wss.clients.size >= 256 || (rooms.get(ownerId)?.peers.size || 0) >= 16) {
          socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
          socket.destroy();
          return;
        }
        if (tokenId) noteHarnessTokenUse(tokenId);
        wss.handleUpgrade(req, socket, head, (ws) => {
          wss.emit('connection', ws, req, { ownerId, scopes, clientName, clientType, tokenId });
        });
      } catch {
        socket.destroy();
      }
    });

    wss.on(
      'connection',
      (
        ws: WebSocket,
        _req: http.IncomingMessage,
        meta: { ownerId: string; scopes: WorkspaceSyncScope[]; clientName: string; clientType: string; tokenId?: string }
      ) => {
        const room = getOrCreateRoom(meta.ownerId);
        const peerId = `wsync-${crypto.randomBytes(4).toString('hex')}`;
        const peer: WorkspaceWsPeer = {
          id: peerId,
          ws,
          ownerId: meta.ownerId,
          clientName: meta.clientName,
          clientType: meta.clientType,
          scopes: meta.scopes,
          tokenId: meta.tokenId,
          isAlive: true,
        };
        room.peers.set(peerId, peer);

        ws.on('pong', () => {
          peer.isAlive = true;
        });

        ws.send(
          JSON.stringify({
            type: 'welcome',
            peerId,
            ownerId: meta.ownerId,
            revision: room.revision,
            clientName: peer.clientName,
            scopes: peer.scopes,
          })
        );

        let messages = 0, windowStart = Date.now(), lastEntitlementCheck = Date.now();
        let entitlementCheck: Promise<boolean> | null = null;
        ws.on('message', async (rawData) => {
          if (Date.now() - windowStart >= 60_000) { messages = 0; windowStart = Date.now(); }
          if (++messages > 180) { ws.close(1008, 'Rate limit'); return; }
          if (Date.now() - lastEntitlementCheck >= 5000) {
            entitlementCheck ??= hasStorageAccess(meta.ownerId);
            const allowed = await entitlementCheck;
            entitlementCheck = null;
            if (!allowed) { ws.close(1008, 'Cloud plan required'); return; }
            lastEntitlementCheck = Date.now();
          }
          if (ws.readyState !== WebSocket.OPEN) return;
          peer.isAlive = true;
          try {
            const text = typeof rawData === 'string' ? rawData : rawData.toString('utf8');
            const msg = JSON.parse(text);
            if (!msg || typeof msg !== 'object') return;

            if (msg.type === 'ping') {
              ws.send(JSON.stringify({ type: 'pong', ts: Date.now(), revision: room.revision }));
              return;
            }

            if (msg.type === 'sync:request') {
              const clientRev = typeof msg.lastRevision === 'number' ? msg.lastRevision : 0;
              if (clientRev < room.revision || msg.force) {
                ws.send(
                  JSON.stringify({
                    type: 'workspace:state',
                    ownerId: room.ownerId,
                    revision: room.revision,
                    workspaces: room.workspaces,
                    documents: room.documents,
                    flashcards: room.flashcards,
                    activeDocumentId: room.activeDocumentId,
                    activityLog: room.activityLog.slice(-15),
                  })
                );
              }
              return;
            }

            if (!peer.scopes.includes('sync:write')) {
              ws.send(
                JSON.stringify({
                  type: 'error',
                  error: 'Read-only harness peer cannot mutate workspace.sync.',
                })
              );
              return;
            }

            const opId = typeof msg.opId === 'string' ? msg.opId.slice(0, 80) : undefined;
            const expectedRevision =
              typeof msg.expectedRevision === 'number' ? msg.expectedRevision : undefined;

            if (msg.type === 'workspace:push') {
              if (opId && !recordOpId(room, opId)) {
                ws.send(
                  JSON.stringify({
                    type: 'ack',
                    opId,
                    revision: room.revision,
                    duplicate: true,
                  })
                );
                return;
              }
              if (expectedRevision !== undefined && expectedRevision !== room.revision) {
                ws.send(
                  JSON.stringify({
                    type: 'conflict',
                    opId,
                    expectedRevision,
                    currentRevision: room.revision,
                  })
                );
                return;
              }
              const nextWorkspaces = sanitizeWorkspaceList(msg.workspaces);
              const nextDocs = sanitizeDocumentList(msg.documents);
              if (nextWorkspaces.length > 0) room.workspaces = nextWorkspaces;
              room.documents = nextDocs;
              if (typeof msg.activeDocumentId === 'string' && msg.activeDocumentId.trim()) {
                room.activeDocumentId = msg.activeDocumentId.trim();
              }
              room.revision += 1;
              room.updatedAt = new Date().toISOString();
              saveRoomSnapshot(room);

              broadcastToRoom(
                room,
                'workspace:snapshot',
                {
                  actor: peer.clientName,
                  client: peer.clientType,
                  opId,
                  workspaces: room.workspaces,
                  documents: room.documents,
                  activeDocumentId: room.activeDocumentId,
                },
                peerId
              );
              ws.send(JSON.stringify({ type: 'ack', opId, revision: room.revision }));
              return;
            }

            if (msg.type === 'workspace:action' && msg.action && typeof msg.action === 'object') {
              const actionType = String(msg.action.type || '').trim() as WorkspaceToolActionType;
              const payload =
                msg.action.payload && typeof msg.action.payload === 'object'
                  ? msg.action.payload
                  : msg.action;
              const resMut = applyMutationToRoom({
                room,
                actionType,
                payload,
                actor: String(msg.actor || peer.clientName),
                client: peer.clientType,
                opId,
                expectedRevision,
                excludePeerId: peerId,
              });

              if (resMut.conflict) {
                ws.send(
                  JSON.stringify({
                    type: 'conflict',
                    opId,
                    expectedRevision,
                    currentRevision: room.revision,
                  })
                );
              } else if (!resMut.ok) {
                ws.send(JSON.stringify({ type: 'error', opId, error: resMut.error }));
              } else {
                ws.send(
                  JSON.stringify({
                    type: 'ack',
                    opId,
                    revision: room.revision,
                    duplicate: resMut.duplicate,
                    document: resMut.mutatedDoc,
                  })
                );
              }
            }
          } catch {
            // ignore malformed frames
          }
        });

        ws.on('close', () => {
          room.peers.delete(peerId);
        });
      }
    );

    return wss;
  }

  return {
    registerRoutes,
    attachWebSocket,
    getOrCreateRoom,
  };
}
