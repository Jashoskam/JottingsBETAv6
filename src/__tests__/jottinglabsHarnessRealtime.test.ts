import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import WebSocket from 'ws';
import { attachStudioCollabWebSocket, broadcastToStudioProject } from '../server/collabWsServer';
import { registerStudioRoutes } from '../server/studioRoutes';
import { createLocalBridgeServer } from '../../bridge/localBridgeServer';

function waitForWsMessage(
  ws: WebSocket,
  predicate: (msg: any) => boolean,
  timeoutMs = 3000
): Promise<any> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.off('message', onMsg);
      reject(new Error(`Timed out waiting for WebSocket message after ${timeoutMs}ms`));
    }, timeoutMs);

    const onMsg = (raw: WebSocket.RawData) => {
      try {
        const parsed = JSON.parse(raw.toString('utf8'));
        if (predicate(parsed)) {
          clearTimeout(timer);
          ws.off('message', onMsg);
          resolve(parsed);
        }
      } catch {
        // ignore non-json
      }
    };
    ws.on('message', onMsg);
  });
}

function connectWs(url: string): Promise<{ ws: WebSocket; welcome: any }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const timer = setTimeout(() => {
      ws.terminate();
      reject(new Error('WebSocket connect timeout'));
    }, 3000);

    ws.on('message', function firstHandler(raw) {
      try {
        const msg = JSON.parse(raw.toString('utf8'));
        if (msg.type === 'welcome') {
          clearTimeout(timer);
          ws.off('message', firstHandler);
          resolve({ ws, welcome: msg });
        }
      } catch {}
    });
    ws.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

describe('Real-Time WebSocket Sync, Local Bridge Harness & Studio MCP Server', () => {
  let appServer: http.Server;
  let baseHttpUrl: string;
  let baseWsUrl: string;
  let createdProjectId: string | null = null;

  let bridgeInstance: ReturnType<typeof createLocalBridgeServer>;
  let bridgeUrl: string;
  let bridgeTmpDir: string;

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    const devEmail = 'dev@example.com';
    const userEmail = 'member@example.com';

    const verifyTestJwt = async (token: string) => {
      if (token === 'dev-token') return { id: 'test-dev-1', email: devEmail };
      if (token === 'user-token') return { id: 'test-user-2', email: userEmail };
      return null;
    };
    const isTestDeveloper = (email?: string | null) =>
      String(email || '').trim().toLowerCase() === devEmail;

    registerStudioRoutes(app, {
      requireAuth: (req, res, next) => {
        if (req.headers['x-test-unauth'] === '1') {
          return res.status(401).json({ error: 'Authentication required.' });
        }
        const email = req.headers['x-test-user-email']
          ? String(req.headers['x-test-user-email'])
          : devEmail;
        req.authUser = { id: 'test-dev-1', email };
        return next();
      },
      isDeveloperAccount: isTestDeveloper,
    });

    appServer = http.createServer(app);
    attachStudioCollabWebSocket(appServer, {
      verifySupabaseJwt: verifyTestJwt,
      isDeveloperAccount: isTestDeveloper,
    });
    await new Promise<void>((resolve) => appServer.listen(0, '127.0.0.1', () => resolve()));
    const addr = appServer.address() as AddressInfo;
    baseHttpUrl = `http://127.0.0.1:${addr.port}`;
    baseWsUrl = `ws://127.0.0.1:${addr.port}`;

    bridgeTmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jl-bridge-test-'));
    bridgeInstance = createLocalBridgeServer({ port: 0, host: '127.0.0.1', stateDir: bridgeTmpDir });
    await bridgeInstance.start();
    const bAddr = bridgeInstance.server.address() as AddressInfo;
    bridgeUrl = `http://127.0.0.1:${bAddr.port}`;
  });

  afterAll(async () => {
    if (createdProjectId) {
      await fetch(`${baseHttpUrl}/api/studio/projects/${encodeURIComponent(createdProjectId)}`, {
        method: 'DELETE',
      }).catch(() => {});
    }
    await new Promise<void>((resolve) => appServer.close(() => resolve()));
    await bridgeInstance.stop();
    fs.rmSync(bridgeTmpDir, { recursive: true, force: true });
  });

  it('propagates delta node upserts, strips private paths, enforces viewer permissions, deduplicates opIds, and catches up via sync:request', async () => {
    const projectId = `proj-ws-test-${Date.now()}`;
    // Reject unauthenticated and non-developer /ws/studio upgrades + HTTP routes (out of bounds)
    await expect(connectWs(`${baseWsUrl}/ws/studio?projectId=${projectId}&name=Anon&role=owner`)).rejects.toThrow();
    await expect(
      connectWs(`${baseWsUrl}/ws/studio?projectId=${projectId}&name=User&role=owner&token=user-token`)
    ).rejects.toThrow();

    const outOfBoundsRes = await fetch(`${baseHttpUrl}/api/studio/projects`, {
      headers: { 'x-test-user-email': 'member@example.com' },
    });
    expect(outOfBoundsRes.status).toBe(403);
    const outOfBoundsJson: any = await outOfBoundsRes.json();
    expect(outOfBoundsJson.code).toBe('JOTTINGLABS_OUT_OF_BOUNDS');

    const ownerConn = await connectWs(`${baseWsUrl}/ws/studio?projectId=${projectId}&name=Owner&role=owner&token=dev-token`);
    const editorConn = await connectWs(`${baseWsUrl}/ws/studio?projectId=${projectId}&name=Editor&role=editor&token=dev-token`);
    const viewerConn = await connectWs(`${baseWsUrl}/ws/studio?projectId=${projectId}&name=Viewer&role=viewer&token=dev-token`);

    expect(ownerConn.welcome.role).toBe('owner');
    expect(editorConn.welcome.role).toBe('editor');
    expect(viewerConn.welcome.role).toBe('viewer');

    // 1. Owner sends node:upsert with private localFilePath -> Editor receives stripped node & Owner gets ack
    const opId = 'op-upsert-1';
    const editorReceiveP = waitForWsMessage(
      editorConn.ws,
      (m) => m.type === 'node:upsert' && Array.isArray(m.nodes) && m.nodes[0]?.id === 'n-live-1'
    );
    const ownerAckP = waitForWsMessage(ownerConn.ws, (m) => m.type === 'ack' && m.opId === opId);

    ownerConn.ws.send(
      JSON.stringify({
        type: 'node:upsert',
        opId,
        nodes: [
          {
            id: 'n-live-1',
            projectId,
            kind: 'document',
            title: 'Live Sync Spec',
            x: 120,
            y: 80,
            width: 320,
            height: 200,
            zIndex: 2,
            localFilePath: '/Users/private/secret/project.blend',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        ],
      })
    );

    const [editorMsg, ownerAck] = await Promise.all([editorReceiveP, ownerAckP]);
    expect(editorMsg.nodes[0].title).toBe('Live Sync Spec');
    expect(editorMsg.nodes[0].localFilePath).toBeUndefined();
    expect(ownerAck.revision).toBeGreaterThan(1);

    // 2. Duplicate opId from reconnect queue is idempotent (acked with duplicate: true)
    const dupAckP = waitForWsMessage(ownerConn.ws, (m) => m.type === 'ack' && m.opId === opId && m.duplicate === true);
    ownerConn.ws.send(
      JSON.stringify({
        type: 'node:upsert',
        opId,
        nodes: [{ id: 'n-live-1', title: 'Should Not Rebroadcast' }],
      })
    );
    const dupAck = await dupAckP;
    expect(dupAck.duplicate).toBe(true);

    // 3. Viewer write attempts are rejected
    const viewerErrP = waitForWsMessage(viewerConn.ws, (m) => m.type === 'error');
    viewerConn.ws.send(JSON.stringify({ type: 'node:upsert', nodes: [{ id: 'bad', title: 'Blocked' }] }));
    const viewerErr = await viewerErrP;
    expect(viewerErr.error).toMatch(/Viewer role/i);

    // 4. Reconnect catch-up: editor disconnects, missed server broadcast happens, editor reconnects and requests sync
    const revBeforeDisconnect = editorMsg.revision as number;
    editorConn.ws.close();
    await new Promise((r) => setTimeout(r, 40));

    broadcastToStudioProject(projectId, {
      type: 'node:upsert',
      nodes: [{ id: 'n-missed-1', projectId, kind: 'note', title: 'Missed While Offline', x: 300, y: 200, width: 220, height: 140, zIndex: 4 }],
    });

    const reconnected = await connectWs(`${baseWsUrl}/ws/studio?projectId=${projectId}&name=Editor&role=editor&token=dev-token`);
    const syncStateP = waitForWsMessage(reconnected.ws, (m) => m.type === 'sync:state');
    reconnected.ws.send(JSON.stringify({ type: 'sync:request', lastRevision: revBeforeDisconnect }));
    const syncState = await syncStateP;
    expect(syncState.nodes.some((n: any) => n.id === 'n-missed-1')).toBe(true);

    // 5. Agent live event broadcast reaches connected peers
    const agentEvP = waitForWsMessage(reconnected.ws, (m) => m.type === 'agent:event');
    broadcastToStudioProject(projectId, {
      type: 'agent:event',
      event: { type: 'assistant:delta', runId: 'run-1', delta: 'Claude finished step 1' },
    });
    const agentEv = await agentEvP;
    expect(agentEv.event.delta).toBe('Claude finished step 1');

    ownerConn.ws.close();
    viewerConn.ws.close();
    reconnected.ws.close();
  });

  it('enforces Local Bridge origin allowlist, pairing auth, execute permissions, and provider validation on /bridge/harness/run', async () => {
    // Untrusted Origin -> 403
    const badOriginRes = await fetch(`${bridgeUrl}/bridge/health`, {
      headers: { Origin: 'https://malicious.example.com' },
    });
    expect(badOriginRes.status).toBe(403);

    // Missing Bearer Token -> 401
    const unauthRunRes = await fetch(`${bridgeUrl}/bridge/harness/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ providerId: 'claude-code', prompt: 'hello' }),
    });
    expect(unauthRunRes.status).toBe(401);

    // Complete cryptographic pairing
    const initRes = await fetch(`${bridgeUrl}/bridge/pair/init`, { method: 'POST' });
    const initJson: any = await initRes.json();
    expect(initJson.pairingCode).toMatch(/^\d{6}$/);

    const confirmRes = await fetch(`${bridgeUrl}/bridge/pair/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: initJson.pairingCode }),
    });
    const confirmJson: any = await confirmRes.json();
    expect(confirmJson.ok).toBe(true);
    const token = confirmJson.token as string;

    // Invalid providerId -> 400
    const badProvRes = await fetch(`${bridgeUrl}/bridge/harness/run`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ providerId: 'unsupported-cli', prompt: 'test' }),
    });
    expect(badProvRes.status).toBe(400);

    // Disable execute permission -> 403
    await fetch(`${bridgeUrl}/bridge/permissions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ permissions: { execute: false } }),
    });
    const deniedExecRes = await fetch(`${bridgeUrl}/bridge/harness/run`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ providerId: 'claude-code', prompt: 'hello' }),
    });
    expect(deniedExecRes.status).toBe(403);
  });

  it('exposes bidirectional MCP tools that mutate the board and broadcast live WebSocket updates, plus ensemble harness validation & SSE streaming', async () => {
    // Create temporary project for clean isolation
    const createRes = await fetch(`${baseHttpUrl}/api/studio/projects`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'MCP Harness Test Project', workspaceName: 'Test Workspace' }),
    });
    expect(createRes.status).toBe(201);
    const createJson: any = await createRes.json();
    createdProjectId = createJson.project.id as string;

    // Connect live WebSocket client to observe MCP mutations in real time
    const peer = await connectWs(`${baseWsUrl}/ws/studio?projectId=${encodeURIComponent(createdProjectId)}&name=ClaudeUser&role=owner&token=dev-token`);

    // 1. MCP initialize
    const mcpInit = await fetch(`${baseHttpUrl}/api/studio/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
    });
    const mcpInitJson: any = await mcpInit.json();
    expect(mcpInitJson.result.serverInfo.name).toBe('jottinglabs-studio-mcp');

    // 2. MCP tools/list
    const mcpList = await fetch(`${baseHttpUrl}/api/studio/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }),
    });
    const mcpListJson: any = await mcpList.json();
    const toolNames = mcpListJson.result.tools.map((t: any) => t.name);
    expect(toolNames).toContain('jottinglabs_upsert_canvas_node');
    expect(toolNames).toContain('jottinglabs_list_projects');

    // 3. MCP tools/call jottinglabs_upsert_canvas_node triggers live WS node:upsert
    const liveUpsertP = waitForWsMessage(
      peer.ws,
      (m) => m.type === 'node:upsert' && Array.isArray(m.nodes) && m.nodes[0]?.title === 'Claude Architecture Spec'
    );

    const mcpCall = await fetch(`${baseHttpUrl}/api/studio/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: {
          name: 'jottinglabs_upsert_canvas_node',
          arguments: {
            projectId: createdProjectId,
            title: 'Claude Architecture Spec',
            kind: 'document',
            content: '# Architecture\n\nLive MCP push verified.',
            sourceApplication: 'Claude Code',
          },
        },
      }),
    });
    const mcpCallJson: any = await mcpCall.json();
    expect(mcpCallJson.result.isError).toBeUndefined();
    const liveMsg = await liveUpsertP;
    expect(liveMsg.nodes[0].sourceApplication).toBe('Claude Code');

    peer.ws.close();

    // 4. Ensemble Harness rejects invalid mode cleanly
    const badEnsemble = await fetch(`${baseHttpUrl}/api/studio/harness/ensemble`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'invalid', objective: 'hi' }),
    });
    expect(badEnsemble.status).toBe(400);

    // 5. Ensemble Harness SSE streams member_start + honest status + done without hanging
    const sseRes = await fetch(`${baseHttpUrl}/api/studio/harness/ensemble`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'parallel',
        objective: 'Compare Claude and ChatGPT architecture',
        projectId: createdProjectId,
        claude: { providerId: 'anthropic-api', apiKey: '' },
        chatgpt: { providerId: 'openai-api', apiKey: '' },
      }),
    });
    expect(sseRes.status).toBe(200);
    expect(sseRes.headers.get('content-type')).toContain('text/event-stream');
    const sseText = await sseRes.text();
    expect(sseText).toContain('event: member_start');
    expect(sseText).toContain('event: done');
  });
});
