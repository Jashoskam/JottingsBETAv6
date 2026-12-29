import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import WebSocket from 'ws';
import { createWorkspaceSyncHarnessRuntime } from '../server/workspaceSyncHarness';
import { createLocalBridgeServer } from '../../bridge/localBridgeServer';
import type { JotDocument, Workspace } from '../types';

function waitForWsEvent(
  ws: WebSocket,
  predicate: (msg: any) => boolean,
  timeoutMs = 3500
): Promise<any> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.off('message', onMsg);
      reject(new Error(`Timed out waiting for workspace.sync WS event after ${timeoutMs}ms`));
    }, timeoutMs);

    const onMsg = (raw: WebSocket.RawData) => {
      try {
        const parsed = JSON.parse(raw.toString('utf8'));
        if (predicate(parsed)) {
          clearTimeout(timer);
          ws.off('message', onMsg);
          resolve(parsed);
        }
      } catch {}
    };
    ws.on('message', onMsg);
  });
}

function connectWorkspaceWs(url: string): Promise<{ ws: WebSocket; welcome: any }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const timer = setTimeout(() => {
      ws.terminate();
      reject(new Error('workspace.sync WebSocket connect timeout'));
    }, 3500);

    ws.on('message', function onFirst(raw) {
      try {
        const msg = JSON.parse(raw.toString('utf8'));
        if (msg.type === 'welcome') {
          clearTimeout(timer);
          ws.off('message', onFirst);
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

describe('Bidirectional workspace.sync AI Harness Bridge (Claude Code + ChatGPT Extensions)', () => {
  let appServer: http.Server;
  let baseHttpUrl: string;
  let baseWsUrl: string;
  let harnessTmpDir: string;

  let bridgeInstance: ReturnType<typeof createLocalBridgeServer>;
  let bridgeUrl: string;
  let bridgeTmpDir: string;
  let bridgeToken: string;

  const sampleWorkspaces: Workspace[] = [
    {
      id: 'ws-core',
      name: 'Core Workspace',
      description: 'Live harness workspace',
      documentIds: ['doc-live-1'],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ];

  const sampleDocs: JotDocument[] = [
    {
      id: 'doc-live-1',
      title: 'Distributed Sync Spec',
      author: 'Developer',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      workspaceId: 'ws-core',
      tags: ['Sync', 'Architecture'],
      blocks: [
        { id: 'blk-1', type: 'heading', headingLevel: 1, content: 'Overview' },
        { id: 'blk-2', type: 'paragraph', content: 'Initial draft before AI harness edits.' },
      ],
    },
  ];

  beforeAll(async () => {
    harnessTmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jl-wsync-test-'));
    const app = express();
    app.use(express.json());

    const runtime = createWorkspaceSyncHarnessRuntime({
      stateDir: harnessTmpDir,
      requireAuth: (req, res, next) => {
        if (req.headers['x-test-user']) {
          req.authUser = { id: String(req.headers['x-test-user']), email: 'dev@example.com' };
          return next();
        }
        return res.status(401).json({ error: 'Authentication required.' });
      },
      isDeveloperAccount: (email) => email === 'dev@example.com',
    });
    runtime.registerRoutes(app);

    appServer = http.createServer(app);
    runtime.attachWebSocket(appServer);
    await new Promise<void>((resolve) => appServer.listen(0, '127.0.0.1', () => resolve()));
    const addr = appServer.address() as AddressInfo;
    baseHttpUrl = `http://127.0.0.1:${addr.port}`;
    baseWsUrl = `ws://127.0.0.1:${addr.port}`;

    bridgeTmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jl-bridge-wsync-'));
    bridgeInstance = createLocalBridgeServer({ port: 0, host: '127.0.0.1', stateDir: bridgeTmpDir });
    await bridgeInstance.start();
    const bAddr = bridgeInstance.server.address() as AddressInfo;
    bridgeUrl = `http://127.0.0.1:${bAddr.port}`;

    const initRes = await fetch(`${bridgeUrl}/bridge/pair/init`, { method: 'POST' });
    const initJson: any = await initRes.json();
    const confirmRes = await fetch(`${bridgeUrl}/bridge/pair/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: initJson.pairingCode }),
    });
    const confirmJson: any = await confirmRes.json();
    bridgeToken = confirmJson.token;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => appServer.close(() => resolve()));
    await bridgeInstance.stop();
    fs.rmSync(harnessTmpDir, { recursive: true, force: true });
    fs.rmSync(bridgeTmpDir, { recursive: true, force: true });
  });

  it('enforces scoped SHA-256 harness tokens, read-only guards, and authenticates WS upgrades', async () => {
    // 1. Unauthenticated access rejected
    const unauth = await fetch(`${baseHttpUrl}/api/workspace/sync/docs`);
    expect(unauth.status).toBe(401);

    // 2. Mint read-write and read-only tokens as authenticated user
    const rwRes = await fetch(`${baseHttpUrl}/api/workspace/sync/tokens`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-user': 'user-auth-1' },
      body: JSON.stringify({ label: 'Claude Code', clientType: 'claude-code', scopes: ['sync:read', 'sync:write'] }),
    });
    expect(rwRes.status).toBe(201);
    const rwJson: any = await rwRes.json();
    expect(rwJson.token).toMatch(/^jl_sync_/);

    const roRes = await fetch(`${baseHttpUrl}/api/workspace/sync/tokens`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-user': 'user-auth-1' },
      body: JSON.stringify({ label: 'Read Only Observer', clientType: 'chatgpt-extension', scopes: ['sync:read'] }),
    });
    const roJson: any = await roRes.json();

    // 3. Read-only token can list docs, cannot mutate (HTTP 403)
    const roList = await fetch(`${baseHttpUrl}/api/workspace/sync/docs`, {
      headers: { Authorization: `Bearer ${roJson.token}` },
    });
    expect(roList.status).toBe(200);

    const roMut = await fetch(`${baseHttpUrl}/api/workspace/sync/docs/mutate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${roJson.token}` },
      body: JSON.stringify({ action: 'create_document', title: 'Blocked' }),
    });
    expect(roMut.status).toBe(403);

    // 4. Token listing masks secret hash/raw token, and revoking invalidates token immediately
    const listTokRes = await fetch(`${baseHttpUrl}/api/workspace/sync/tokens`, {
      headers: { 'x-test-user': 'user-auth-1' },
    });
    const listTokJson: any = await listTokRes.json();
    expect(listTokJson.tokens.length).toBeGreaterThanOrEqual(2);
    expect(listTokJson.tokens[0].tokenHash).toBeUndefined();

    await fetch(`${baseHttpUrl}/api/workspace/sync/tokens/${encodeURIComponent(roJson.summary.id)}`, {
      method: 'DELETE',
      headers: { 'x-test-user': 'user-auth-1' },
    });
    const afterRevoke = await fetch(`${baseHttpUrl}/api/workspace/sync/docs`, {
      headers: { Authorization: `Bearer ${roJson.token}` },
    });
    expect(afterRevoke.status).toBe(401);

    // 5. Unauthenticated WebSocket upgrade is rejected
    await expect(connectWorkspaceWs(`${baseWsUrl}/ws/workspace-sync?token=jl_sync_invalid`)).rejects.toThrow();
  });

  it('connects Browser WebSocket, Claude Code MCP, and ChatGPT Extension OpenAPI/REST bidirectionally in real time', async () => {
    const userId = `user-bidir-${Date.now()}`;

    // Mint harness token for Claude Code & ChatGPT Extension
    const tokRes = await fetch(`${baseHttpUrl}/api/workspace/sync/tokens`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-user': userId },
      body: JSON.stringify({ label: 'Bidirectional Harness', clientType: 'universal', scopes: ['sync:read', 'sync:write'] }),
    });
    const { token: harnessToken } = (await tokRes.json()) as { token: string };

    // Mint ephemeral WS ticket for Browser Editor and connect WebSocket
    const ticketRes = await fetch(`${baseHttpUrl}/api/workspace/sync/ws-ticket`, {
      method: 'POST',
      headers: { 'x-test-user': userId },
    });
    const { ticket } = (await ticketRes.json()) as { ticket: string };

    const browser = await connectWorkspaceWs(
      `${baseWsUrl}/ws/workspace-sync?ticket=${encodeURIComponent(ticket)}&clientName=BrowserTab`
    );

    // 1. Browser pushes live workspace state to workspace.sync
    const pushAckP = waitForWsEvent(browser.ws, (m) => m.type === 'ack' && m.opId === 'push-1');
    browser.ws.send(
      JSON.stringify({
        type: 'workspace:push',
        opId: 'push-1',
        workspaces: sampleWorkspaces,
        documents: sampleDocs,
        activeDocumentId: 'doc-live-1',
      })
    );
    const pushAck = await pushAckP;
    expect(pushAck.revision).toBe(2);

    // 2. Claude Code connects via MCP (/api/workspace/sync/mcp), lists tools, reads Markdown, and mutates live doc
    const mcpToolsRes = await fetch(`${baseHttpUrl}/api/workspace/sync/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${harnessToken}`,
        'X-Agent-Client': 'claude-code',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
    });
    const mcpTools: any = await mcpToolsRes.json();
    expect(mcpTools.result.tools.map((t: any) => t.name)).toContain('workspace_apply_action');

    const browserUpsertFromClaudeP = waitForWsEvent(
      browser.ws,
      (m) => m.type === 'workspace:doc-upsert' && m.actor.includes('Claude Code')
    );

    const claudeMutRes = await fetch(`${baseHttpUrl}/api/workspace/sync/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${harnessToken}`,
        'X-Agent-Client': 'claude-code',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: {
          name: 'workspace_apply_action',
          arguments: {
            action: 'insert_blocks',
            docIdOrTitle: 'Distributed Sync Spec',
            position: 'end',
            markdown: '## Claude Code Invariants\n\n- Idempotent opIds across reconnects.',
            expectedRevision: 2,
            opId: 'claude-op-1',
          },
        },
      }),
    });
    const claudeMutJson: any = await claudeMutRes.json();
    expect(claudeMutJson.result.isError).toBeUndefined();

    // Browser receives Claude Code's mutation live over WebSocket
    const browserMsgFromClaude = await browserUpsertFromClaudeP;
    expect(browserMsgFromClaude.revision).toBe(3);
    expect(
      browserMsgFromClaude.document.blocks.some((b: any) => b.content.includes('Claude Code Invariants'))
    ).toBe(true);

    // 3. ChatGPT Extension inspects OpenAPI 3.1 schema and mutates via REST + tests optimistic conflict (409)
    const openapiRes = await fetch(`${baseHttpUrl}/api/workspace/sync/openapi.json`);
    const openapi: any = await openapiRes.json();
    expect(openapi.openapi).toBe('3.1.0');
    expect(openapi.paths['/api/workspace/sync/docs/mutate']).toBeDefined();

    // Stale expectedRevision (2 instead of 3) triggers 409 Conflict
    const conflictRes = await fetch(`${baseHttpUrl}/api/workspace/sync/docs/mutate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${harnessToken}`,
        'X-Agent-Client': 'chatgpt-extension',
      },
      body: JSON.stringify({
        action: 'update_tags',
        docIdOrTitle: 'doc-live-1',
        tags: ['Stale'],
        expectedRevision: 2,
      }),
    });
    expect(conflictRes.status).toBe(409);

    // Valid revision succeeds and pushes back to Browser WebSocket + Claude Code can read it immediately
    const browserUpsertFromGptP = waitForWsEvent(
      browser.ws,
      (m) => m.type === 'workspace:doc-upsert' && m.actor.includes('ChatGPT')
    );

    const gptMutRes = await fetch(`${baseHttpUrl}/api/workspace/sync/docs/mutate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${harnessToken}`,
        'X-Agent-Client': 'chatgpt-extension',
      },
      body: JSON.stringify({
        action: 'create_document',
        title: 'ChatGPT Implementation Notes',
        markdown: '# ChatGPT Notes\n\nVerified REST + OpenAPI action pipeline.',
        tags: ['ChatGPT', 'OpenAPI'],
        expectedRevision: 3,
      }),
    });
    expect(gptMutRes.status).toBe(200);
    const gptMsg = await browserUpsertFromGptP;
    expect(gptMsg.document.title).toBe('ChatGPT Implementation Notes');
    expect(gptMsg.revision).toBe(4);

    // 4. Reverse direction: Browser WebSocket pushes a rename action, and Claude Code MCP reads the updated state
    const ackRenameP = waitForWsEvent(browser.ws, (m) => m.type === 'ack' && m.opId === 'browser-rename-1');
    browser.ws.send(
      JSON.stringify({
        type: 'workspace:action',
        opId: 'browser-rename-1',
        actor: 'Browser Author',
        action: {
          type: 'rename_document',
          payload: { docIdOrTitle: gptMsg.document.id, newTitle: 'ChatGPT & Claude Joint Spec' },
        },
      })
    );
    const ackRename = await ackRenameP;
    expect(ackRename.revision).toBe(5);

    const claudeReadRes = await fetch(`${baseHttpUrl}/api/workspace/sync/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${harnessToken}`,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: {
          name: 'workspace_read_doc',
          arguments: { docIdOrTitle: 'ChatGPT & Claude Joint Spec', format: 'markdown' },
        },
      }),
    });
    const claudeReadJson: any = await claudeReadRes.json();
    expect(claudeReadJson.result.isError).toBeUndefined();
    expect(claudeReadJson.result.content[0].text).toContain('Verified REST + OpenAPI action pipeline.');

    browser.ws.close();
  });

  it('syncs and mutates documents locally via paired Local Bridge /bridge/workspace/* & MCP', async () => {
    const pushRes = await fetch(`${bridgeUrl}/bridge/workspace/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bridgeToken}`,
      },
      body: JSON.stringify({
        workspaces: sampleWorkspaces,
        documents: sampleDocs,
        activeDocumentId: 'doc-live-1',
      }),
    });
    expect(pushRes.status).toBe(200);
    const pushJson: any = await pushRes.json();
    expect(pushJson.documentCount).toBe(1);

    const mcpMutRes = await fetch(`${bridgeUrl}/bridge/workspace/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bridgeToken}`,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 10,
        method: 'tools/call',
        params: {
          name: 'workspace_apply_action',
          arguments: {
            action: 'insert_blocks',
            docIdOrTitle: 'Distributed Sync Spec',
            markdown: '## Bridge Sync\n\nAppended locally via paired bridge.',
          },
        },
      }),
    });
    expect(mcpMutRes.status).toBe(200);
    const mcpMutJson: any = await mcpMutRes.json();
    const inner = JSON.parse(mcpMutJson.result.content[0].text);
    expect(inner.ok).toBe(true);

    const pullRes = await fetch(`${bridgeUrl}/bridge/workspace/sync`, {
      headers: { Authorization: `Bearer ${bridgeToken}` },
    });
    const pullJson: any = await pullRes.json();
    expect(pullJson.documents[0].blocks.some((b: any) => b.content.includes('Bridge Sync'))).toBe(true);
  });
});
