import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { JotDocument } from '../types';
import {
  orderDocsByWorkspaceContext,
  resolveLiveWorkspaceDocuments,
  liveJottingToSharedViewerResult,
  liveWorkspaceToSharedViewerResult,
  type LiveJottingFull,
  type LiveWorkspaceFull,
} from '../lib/profileLiveApi';

const makeDoc = (overrides: Partial<JotDocument>): JotDocument => ({
  id: 'doc-1',
  title: 'Untitled',
  author: 'Jash',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  tags: ['Jotting'],
  blocks: [{ id: 'b-1', type: 'paragraph', content: 'Body' }],
  ...overrides,
});

describe('Live Jottings Reading Mode & Context Ordering', () => {
  it('preserves user-assigned context ordering in orderDocsByWorkspaceContext and resolveLiveWorkspaceDocuments', () => {
    const docs: JotDocument[] = [
      makeDoc({ id: 'doc-a', title: 'Alpha (first alphabetically)', workspaceId: 'ws-1' }),
      makeDoc({ id: 'doc-b', title: 'Beta (middle)', workspaceId: 'ws-1' }),
      makeDoc({ id: 'doc-z', title: 'Zebra (should be first per user)', workspaceId: 'ws-1' }),
      makeDoc({ id: 'doc-m', title: 'Middle Extra (unassigned)', workspaceId: 'ws-1' }),
    ];

    const contextIds = ['doc-z', 'doc-b', 'doc-a'];
    expect(orderDocsByWorkspaceContext(docs, contextIds).map((d) => d.id)).toEqual([
      'doc-z',
      'doc-b',
      'doc-a',
      'doc-m',
    ]);

    const contextModeDocs = resolveLiveWorkspaceDocuments({
      workspaceId: 'ws-1',
      allDocuments: docs,
      contextMode: 'context',
      workspaceContextDocIds: contextIds,
    });
    expect(contextModeDocs.map((d) => d.id)).toEqual(['doc-z', 'doc-b', 'doc-a']);

    const allModeDocs = resolveLiveWorkspaceDocuments({
      workspaceId: 'ws-1',
      allDocuments: docs,
      contextMode: 'all',
      workspaceContextDocIds: contextIds,
    });
    expect(allModeDocs.map((d) => d.id)).toEqual(['doc-z', 'doc-b', 'doc-a', 'doc-m']);
  });

  it('converts a LiveJottingFull into a PublicDocumentViewer-compatible reading mode document with full block fidelity', () => {
    const liveJot: LiveJottingFull = {
      slug: 'architecture-notes',
      docId: 'doc-arch',
      workspaceId: 'ws-1',
      workspaceName: 'Engineering',
      ownerHandle: 'jash',
      ownerDisplayName: 'Jash',
      ownerAvatarUrl: '',
      ownerAccentColor: 'indigo',
      title: 'Architecture Notes',
      author: 'Jash',
      type: 'markdown',
      summary: 'System overview',
      tags: ['Architecture', 'Live'],
      properties: [{ id: 'p-1', key: 'Status', type: 'text', value: 'Published' }],
      notepads: [
        {
          id: 'pad-1',
          x: 40,
          y: 80,
          content: 'Margin note',
          collapsed: false,
          locked: false,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      blocks: [
        {
          id: 'b-banner',
          type: 'banner',
          content: '',
          bannerTitle: 'Overview Banner',
          customSummary: 'Key architecture choices',
          useCustomSummary: true,
        },
        {
          id: 'b-q',
          type: 'question',
          content: 'FAQ',
          questionItems: [{ id: 'q-1', question: 'Why Vite?', answer: 'Fast ESM builds.' }],
        },
        {
          id: 'b-int',
          type: 'interactive',
          content: '',
          interactiveTitle: 'Latency Calc',
          interactiveHtml: '<div>Widget</div>',
          interactiveMode: 'preview',
        },
      ],
      views: 12,
      publishedAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
    };

    const result = liveJottingToSharedViewerResult(liveJot);
    expect(result.document.id).toBe('doc-arch');
    expect(result.document.author).toBe('Jash');
    expect(result.document.shareScope).toBe('file');
    expect(result.document.properties).toHaveLength(1);
    expect(result.document.notepads).toHaveLength(1);
    expect(result.document.blocks).toHaveLength(3);
    expect(result.document.blocks[0].bannerTitle).toBe('Overview Banner');
    expect((result.document.blocks[1] as any).questionItems?.[0]?.question).toBe('Why Vite?');
    expect((result.document.blocks[2] as any).interactiveHtml).toBe('<div>Widget</div>');
    expect(result.graphDocuments).toHaveLength(1);
  });

  it('converts a LiveWorkspaceFull into a reading-mode tree ordered by contextDocIds and resolves note selection', () => {
    const liveWs: LiveWorkspaceFull = {
      slug: 'my-live-ws',
      workspaceId: 'ws-1',
      ownerHandle: 'jash',
      ownerDisplayName: 'Jash',
      ownerAvatarUrl: '',
      ownerAccentColor: 'indigo',
      title: 'My Live Workspace',
      description: 'Ordered reading tree',
      themeAccent: 'indigo',
      contextMode: 'context',
      contextDocIds: ['doc-2', 'doc-1'],
      documents: [
        {
          id: 'doc-1',
          title: 'Alpha Second',
          tags: [],
          updatedAt: '2026-01-01T00:00:00.000Z',
          createdAt: '2026-01-01T00:00:00.000Z',
          blocks: [{ id: 'b1', type: 'paragraph', content: 'Second in context' }],
        },
        {
          id: 'doc-2',
          title: 'Zebra First',
          tags: [],
          updatedAt: '2026-01-01T00:00:00.000Z',
          createdAt: '2026-01-01T00:00:00.000Z',
          blocks: [{ id: 'b2', type: 'paragraph', content: 'First in context' }],
        },
      ],
      docCount: 2,
      views: 5,
      publishedAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };

    const defaultRes = liveWorkspaceToSharedViewerResult(liveWs);
    expect(defaultRes.graphDocuments.map((d) => d.id)).toEqual(['doc-2', 'doc-1']);
    expect(defaultRes.document?.id).toBe('doc-2');
    expect(defaultRes.document?.treeRootDocId).toBe('doc-2');
    expect(defaultRes.document?.treeShareSlug).toBe('my-live-ws');

    const targetedRes = liveWorkspaceToSharedViewerResult(liveWs, 'doc-1');
    expect(targetedRes.document?.id).toBe('doc-1');
  });

  describe('liveProfileStore persistence fidelity & URL sanitization', () => {
    let tempDir = '';

    beforeEach(() => {
      vi.resetModules();
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jottinglabs-live-test-'));
      vi.spyOn(process, 'cwd').mockReturnValue(tempDir);
    });

    afterEach(() => {
      vi.restoreAllMocks();
      if (tempDir && fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    });

    it('preserves rich block metadata and context ordering while stripping unsafe URLs', async () => {
      const store = await import('../server/liveProfileStore');
      const owner = store.getOrCreateUserProfile({
        userId: 'user-1',
        email: 'jash@example.com',
        displayName: 'Jash',
        planTier: 'developer',
        isPro: true,
      });

      const publishedWs = store.publishLiveWorkspace({
        owner,
        workspaceId: 'ws-dev',
        title: 'Dev Workspace',
        contextMode: 'context',
        contextDocIds: ['doc-2', 'doc-1'],
        documents: [
          {
            id: 'doc-1',
            title: 'Alpha Note',
            author: 'Jash',
            type: 'markdown',
            tags: ['Specs'],
            properties: [{ id: 'p1', key: 'Env', type: 'text', value: 'Prod' }],
            notepads: [{ id: 'n1', x: 10, y: 20, content: 'Sticky', collapsed: false, locked: false }],
            blocks: [
              {
                id: 'b-img',
                type: 'image',
                content: '',
                imageUrl: '/assets/aistudio/jottinglabs-monogram-white.png',
                sourceUrl: 'javascript:alert(1)',
                caption: 'Monogram',
              },
              {
                id: 'b-cap',
                type: 'capsule',
                content: '',
                capsuleName: 'Repo',
                capsuleUrl: 'https://github.com/example/repo',
              },
            ],
          },
          {
            id: 'doc-2',
            title: 'Zebra First',
            blocks: [{ id: 'b-h', type: 'heading', level: 2, content: 'Start Here' }],
          },
        ],
      });

      expect(publishedWs.liveWorkspace).toBeDefined();
      const ws = publishedWs.liveWorkspace!;
      expect(ws.documents.map((d) => d.id)).toEqual(['doc-2', 'doc-1']);
      const doc1 = ws.documents[1];
      expect(doc1.properties).toHaveLength(1);
      expect(doc1.notepads).toHaveLength(1);
      expect(doc1.blocks[0].imageUrl).toBe('/assets/aistudio/jottinglabs-monogram-white.png');
      expect(doc1.blocks[0].sourceUrl).toBeUndefined();
      expect(doc1.blocks[1].capsuleUrl).toBe('https://github.com/example/repo');

      const publishedJot = store.publishLiveJotting({
        owner,
        docId: 'doc-1',
        title: 'Alpha Note',
        author: 'Jash',
        type: 'markdown',
        properties: [{ id: 'p1', key: 'Env', type: 'text', value: 'Prod' }],
        notepads: [{ id: 'n1', x: 10, y: 20, content: 'Sticky', collapsed: false, locked: false }],
        blocks: [
          {
            id: 'b-banner',
            type: 'banner',
            content: '',
            bannerTitle: 'Header',
            useCustomSummary: true,
            customSummary: 'Summary text',
          },
        ],
      });

      expect(publishedJot.liveJotting).toBeDefined();
      expect(publishedJot.liveJotting?.properties).toHaveLength(1);
      expect(publishedJot.liveJotting?.notepads).toHaveLength(1);
      expect(publishedJot.liveJotting?.blocks[0].bannerTitle).toBe('Header');
    });
  });
});
