import { isHostedStudioOwner } from './productionRuntime';
import type http from 'node:http';
import crypto from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { getStudioProjectById } from './studioStore';

export interface PeerClient {
  id: string;
  ws: WebSocket;
  projectId: string;
  userName: string;
  userEmail: string;
  color: string;
  role: 'owner' | 'editor' | 'viewer';
  cursor?: { x: number; y: number };
  selectedNodeIds: string[];
  isAlive: boolean;
}

interface RoomState {
  revision: number;
  peers: Map<string, PeerClient>;
  seenOpIds: string[];
  seenOpSet: Set<string>;
  latestNodes?: any[];
  latestEdges?: any[];
  appStates?: Record<string, any>;
}

const COLORS = ['#2E6F4E', '#2563EB', '#D97706', '#9333EA', '#DC2626', '#0D9488'];
const MAX_SEEN_OPS = 300;

// Registry of active rooms so HTTP/SSE/MCP routes can broadcast live updates to WebSocket collaborators
const activeRooms = new Map<string, RoomState>();

function stripPrivateNodeFields(node: any): any {
  if (!node || typeof node !== 'object') return node;
  const copy = { ...node };
  delete copy.localFilePath;
  return copy;
}

function getOrCreateRoom(projectId: string): RoomState {
  let room = activeRooms.get(projectId);
  if (room) return room;
  const stored = (() => {
    try {
      return getStudioProjectById(projectId);
    } catch {
      return null;
    }
  })();
  room = {
    revision: 1,
    peers: new Map<string, PeerClient>(),
    seenOpIds: [],
    seenOpSet: new Set<string>(),
    latestNodes: stored?.nodes ? stored.nodes.map(stripPrivateNodeFields) : undefined,
    latestEdges: stored?.edges ? [...stored.edges] : undefined,
    appStates: {},
  };
  activeRooms.set(projectId, room);
  return room;
}

function recordOpId(room: RoomState, opId: string): boolean {
  if (!opId) return true;
  if (room.seenOpSet.has(opId)) return false; // Duplicate/retry op
  room.seenOpSet.add(opId);
  room.seenOpIds.push(opId);
  if (room.seenOpIds.length > MAX_SEEN_OPS) {
    const evicted = room.seenOpIds.shift();
    if (evicted) room.seenOpSet.delete(evicted);
  }
  return true;
}

export function broadcastToStudioProject(
  projectId: string,
  payload: Record<string, unknown>,
  excludePeerId?: string
): number {
  const room = activeRooms.get(projectId);
  if (!room) return 0;

  if (payload.type === 'node:upsert' && Array.isArray((payload as any).nodes)) {
    const upserts = ((payload as any).nodes as any[]).map(stripPrivateNodeFields);
    const current = Array.isArray(room.latestNodes) ? [...room.latestNodes] : [];
    for (const node of upserts) {
      if (!node?.id) continue;
      const idx = current.findIndex((n) => n.id === node.id);
      if (idx >= 0) current[idx] = node;
      else current.push(node);
    }
    room.latestNodes = current;
    room.revision += 1;
  } else if (payload.type === 'node:delete' && Array.isArray((payload as any).nodeIds)) {
    const delSet = new Set(((payload as any).nodeIds as unknown[]).map(String));
    if (Array.isArray(room.latestNodes)) {
      room.latestNodes = room.latestNodes.filter((n) => !delSet.has(String(n?.id)));
    }
    room.revision += 1;
  } else if (payload.type === 'canvas-patch' && (payload as any).patch?.nodes) {
    room.latestNodes = ((payload as any).patch.nodes as any[]).map(stripPrivateNodeFields);
    if (Array.isArray((payload as any).patch?.edges)) {
      room.latestEdges = [...(payload as any).patch.edges];
    }
    room.revision += 1;
  } else if ((payload.type === 'app:synced' || payload.type === 'app:sync') && (payload as any).nodeId) {
    room.appStates = room.appStates || {};
    room.appStates[String((payload as any).nodeId)] = (payload as any).connection || payload;
    room.revision += 1;
  }

  const outbound = JSON.stringify({
    ...payload,
    revision: room.revision,
    serverTimestamp: new Date().toISOString(),
  });

  let sent = 0;
  for (const peer of room.peers.values()) {
    if (excludePeerId && peer.id === excludePeerId) continue;
    if (peer.ws.readyState === WebSocket.OPEN) {
      peer.ws.send(outbound);
      sent += 1;
    }
  }
  return sent;
}

export interface AttachStudioCollabWsOptions {
  verifySupabaseJwt: (token: string) => Promise<{ id: string; email?: string } | null>;
  isDeveloperAccount: (email?: string | null) => boolean;
}

export function attachStudioCollabWebSocket(
  server: http.Server,
  options?: AttachStudioCollabWsOptions
): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024, perMessageDeflate: false });

  const broadcastPresence = (projectId: string) => {
    const room = activeRooms.get(projectId);
    if (!room) return;
    const peers = Array.from(room.peers.values()).map((p) => ({
      id: p.id,
      userName: p.userName,
      color: p.color,
      role: p.role,
      cursor: p.cursor,
      selectedNodeIds: p.selectedNodeIds,
    }));
    const msg = JSON.stringify({ type: 'presence', peers, revision: room.revision });
    for (const client of room.peers.values()) {
      if (client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(msg);
      }
    }
  };

  // Heartbeat sweep every 30s to clean up half-open browser tabs cleanly
  const heartbeatInterval = setInterval(() => {
    for (const [projectId, room] of activeRooms.entries()) {
      let changed = false;
      for (const [peerId, peer] of room.peers.entries()) {
        if (!peer.isAlive) {
          room.peers.delete(peerId);
          peer.ws.terminate();
          changed = true;
          continue;
        }
        peer.isAlive = false;
        if (peer.ws.readyState === WebSocket.OPEN) {
          peer.ws.ping();
        }
      }
      if (room.peers.size === 0) {
        activeRooms.delete(projectId);
      } else if (changed) {
        broadcastPresence(projectId);
      }
    }
  }, 30000);
  heartbeatInterval.unref?.();

  wss.on('close', () => {
    clearInterval(heartbeatInterval);
  });

  server.on('upgrade', async (req, socket, head) => {
    try {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1:3000');
      if (reqUrl.pathname !== '/ws/studio') return;

      const authHeader = req.headers.authorization || '';
      const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const token = bearer || String(reqUrl.searchParams.get('token') || '').trim();

      if (!options?.verifySupabaseJwt || !options?.isDeveloperAccount || !token) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }

      const verifiedUser = await options.verifySupabaseJwt(token);
      if (!verifiedUser?.id) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }

      if (!options.isDeveloperAccount(verifiedUser.email) || !isHostedStudioOwner(verifiedUser.id)) {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }

      const projectId = reqUrl.searchParams.get('projectId') || '';
      if (process.env.NODE_ENV === 'production' && (!projectId || !getStudioProjectById(projectId) || wss.clients.size >= 32)) {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req, reqUrl, verifiedUser.email || '');
      });
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', (ws: WebSocket, _req: http.IncomingMessage, reqUrl?: URL, verifiedEmail?: string) => {
    const params = reqUrl?.searchParams || new URLSearchParams();
    const projectId = (params.get('projectId') || 'default').slice(0, 120);
    const userName = (params.get('name') || verifiedEmail?.split('@')[0] || 'Developer').slice(0, 80);
    const userEmail = (verifiedEmail || '').slice(0, 120);
    const rawRole = params.get('role');
    const role: PeerClient['role'] =
      process.env.NODE_ENV === 'production' ? 'owner' : rawRole === 'viewer' ? 'viewer' : rawRole === 'editor' ? 'editor' : 'owner';

    const peerId = `peer-${crypto.randomBytes(4).toString('hex')}`;
    const room = getOrCreateRoom(projectId);

    const peer: PeerClient = {
      id: peerId,
      ws,
      projectId,
      userName,
      userEmail,
      color: COLORS[room.peers.size % COLORS.length],
      role,
      selectedNodeIds: [],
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
        color: peer.color,
        role: peer.role,
        revision: room.revision,
      })
    );
    broadcastPresence(projectId);

    ws.on('message', (rawData) => {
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
            const fresh = (() => {
              try {
                return getStudioProjectById(projectId);
              } catch {
                return null;
              }
            })();
            const nodes = room.latestNodes || fresh?.nodes?.map(stripPrivateNodeFields) || [];
            const edges = room.latestEdges || fresh?.edges || [];
            ws.send(
              JSON.stringify({
                type: 'sync:state',
                projectId,
                revision: room.revision,
                nodes,
                edges,
                appStates: room.appStates || {},
              })
            );
          }
          return;
        }

        if (msg.type === 'cursor') {
          peer.cursor =
            typeof msg.x === 'number' && typeof msg.y === 'number'
              ? { x: msg.x, y: msg.y }
              : undefined;
          peer.selectedNodeIds = Array.isArray(msg.selectedNodeIds)
            ? msg.selectedNodeIds.slice(0, 50).map(String)
            : [];
          broadcastPresence(projectId);
          return;
        }

        // Reject mutating broadcasts from read-only viewer peers
        if (peer.role === 'viewer') {
          ws.send(JSON.stringify({ type: 'error', error: 'Viewer role cannot broadcast workspace edits.' }));
          return;
        }

        const opId = typeof msg.opId === 'string' ? msg.opId.slice(0, 80) : '';
        if (opId && !recordOpId(room, opId)) {
          // Idempotent duplicate from reconnect queue — acknowledge cleanly without re-broadcasting
          ws.send(JSON.stringify({ type: 'ack', opId, revision: room.revision, duplicate: true }));
          return;
        }

        if (
          msg.type === 'yjs-update' ||
          msg.type === 'canvas-patch' ||
          msg.type === 'node:upsert' ||
          msg.type === 'node:delete' ||
          msg.type === 'comment-added' ||
          msg.type === 'app:sync' ||
          msg.type === 'app:synced' ||
          msg.type === 'showcase:sync'
        ) {
          const sanitized = JSON.parse(JSON.stringify(msg));
          if (sanitized?.patch?.nodes && Array.isArray(sanitized.patch.nodes)) {
            sanitized.patch.nodes = sanitized.patch.nodes.map(stripPrivateNodeFields);
          }
          if (Array.isArray(sanitized?.nodes)) {
            sanitized.nodes = sanitized.nodes.map(stripPrivateNodeFields);
          }
          broadcastToStudioProject(
            projectId,
            { ...sanitized, senderId: peerId, senderName: peer.userName },
            peerId
          );
          if (opId) {
            ws.send(JSON.stringify({ type: 'ack', opId, revision: room.revision }));
          }
        }
      } catch {
        // ignore malformed frame
      }
    });

    ws.on('close', () => {
      room.peers.delete(peerId);
      if (room.peers.size === 0) {
        activeRooms.delete(projectId);
      } else {
        broadcastPresence(projectId);
      }
    });
  });

  return wss;
}
