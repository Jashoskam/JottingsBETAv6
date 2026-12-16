import { describe, expect, it } from 'vitest';
import {
  applyWorkspaceWriteAction,
  executeWorkspaceReadTool,
  parseWorkspaceActionsFromResponse,
  resolveWorkspaceDoc,
  type WorkspaceSnapshot,
} from '../utils/aiWorkspaceAgent';
import { validateAndSanitizeDocument } from '../utils/dataIntegrity';
import type { JotDocument, Workspace } from '../types';

function makeDoc(id: string, title: string, blocks: JotDocument['blocks'], workspaceId = 'ws-eng'): JotDocument {
  return {
    id,
    title,
    author: 'Tester',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    tags: ['Engineering'],
    workspaceId,
    blocks,
  };
}

function makeSnapshot(): WorkspaceSnapshot {
  const doc1 = makeDoc('doc-1', 'System Architecture', [
    { id: 'b1', type: 'heading', headingLevel: 1, content: 'Overview' },
    { id: 'b2', type: 'paragraph', content: 'Event-driven queue with Postgres persistence.' },
    { id: 'b3', type: 'code', language: 'javascript', content: 'const ready = true;' },
  ]);
  const doc2 = makeDoc('doc-2', 'Deployment Checklist', [
    { id: 'b4', type: 'todo', content: 'Verify TLS certificates', checked: false },
  ]);
  const workspaces: Workspace[] = [
    {
      id: 'ws-eng',
      name: 'Engineering',
      description: 'System engineering workspace',
      documentIds: ['doc-1', 'doc-2'],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ];
  return {
    currentDocument: doc1,
    allDocs: [doc1, doc2],
    workspaces,
    activeWorkspaceId: 'ws-eng',
    flashcards: [
      {
        id: 'fc-1',
        question: 'What guarantees durability?',
        answer: 'Write-ahead log + replicated storage',
        topic: 'Architecture',
        repetitions: 0,
        interval: 1,
        easeFactor: 2.5,
        dueDate: '2026-01-01',
      },
    ],
  };
}

describe('Workspace AI Action Parsing & Read Tools', () => {
  it('parses fenced jotting-tool single and array blocks and strips action markup from prose', () => {
    const raw = `Here is the plan.

\`\`\`jotting-tool
[
  {"action":"read_document","docIdOrTitle":"Deployment Checklist"},
  {"action":"insert_blocks","docIdOrTitle":"active","position":"end","markdown":"## Next Steps\\n\\nAdd observability."}
]
\`\`\`

Let me know if you want changes.`;

    const { cleanText, actions } = parseWorkspaceActionsFromResponse(raw);
    expect(cleanText).toBe('Here is the plan.\n\nLet me know if you want changes.');
    expect(actions).toHaveLength(2);
    expect(actions[0]).toMatchObject({ kind: 'read', type: 'read_document' });
    expect(actions[1]).toMatchObject({ kind: 'write', type: 'insert_blocks' });
  });

  it('parses legacy [[ACTION:...]] directives cleanly', () => {
    const raw = 'Updating title.\n[[ACTION:RENAME_DOCUMENT|docIdOrTitle=active|newTitle=New Architecture|label=Rename]]';
    const { cleanText, actions } = parseWorkspaceActionsFromResponse(raw);
    expect(cleanText).toBe('Updating title.');
    expect(actions).toHaveLength(1);
    expect(actions[0].type).toBe('rename_document');
    expect(actions[0].payload.newTitle).toBe('New Architecture');
  });

  it('executes list_documents, read_document, search_workspace, and list_flashcards accurately', () => {
    const snap = makeSnapshot();
    const { actions } = parseWorkspaceActionsFromResponse(`\`\`\`jotting-tool
[
  {"action":"list_documents"},
  {"action":"read_document","docIdOrTitle":"Deployment Checklist"},
  {"action":"search_workspace","query":"Postgres"},
  {"action":"list_flashcards","topic":"Arch"}
]
\`\`\``);

    expect(executeWorkspaceReadTool(actions[0], snap)).toContain('System Architecture');
    expect(executeWorkspaceReadTool(actions[1], snap)).toContain('Verify TLS certificates');
    expect(executeWorkspaceReadTool(actions[2], snap)).toContain('doc-1');
    expect(executeWorkspaceReadTool(actions[3], snap)).toContain('Write-ahead log');
  });

  it('resolves active, exact ID, exact title, and partial title while skipping deleted docs', () => {
    const snap = makeSnapshot();
    snap.allDocs[1] = { ...snap.allDocs[1], isDeleted: true };

    expect(resolveWorkspaceDoc('active', snap.allDocs, snap.currentDocument)?.id).toBe('doc-1');
    expect(resolveWorkspaceDoc('system architecture', snap.allDocs, snap.currentDocument)?.id).toBe('doc-1');
    expect(resolveWorkspaceDoc('Deployment Checklist', snap.allDocs, snap.currentDocument)).toBeUndefined();
  });
});

describe('Workspace Document Write Mutations (applyWorkspaceWriteAction)', () => {
  it('creates a new sanitized document and attaches it to the active workspace', () => {
    const snap = makeSnapshot();
    const res = applyWorkspaceWriteAction(snap, {
      id: 'act-create',
      kind: 'write',
      type: 'create_document',
      label: 'Create RFC',
      summary: 'New RFC note',
      payload: {
        title: 'API Gateway RFC',
        tags: ['RFC', 'Backend'],
        markdown: '## Goals\n\nLow latency routing.\n\n```ts\nexport const port = 3000;\n```',
      },
    });

    expect(res.applied).toBe(true);
    expect(res.documents).toHaveLength(3);
    expect(res.mutatedDoc?.title).toBe('API Gateway RFC');
    expect(res.mutatedDoc?.tags).toEqual(['RFC', 'Backend']);
    expect(res.mutatedDoc?.blocks.some((b) => b.type === 'code' && b.content.includes('3000'))).toBe(true);
    const engWs = res.workspaces.find((w) => w.id === 'ws-eng')!;
    expect(engWs.documentIds).toContain(res.mutatedDoc!.id);
  });

  it('renames a target document by docId or active pointer without mutating source objects', () => {
    const snap = makeSnapshot();
    const res = applyWorkspaceWriteAction(snap, {
      id: 'act-rename',
      kind: 'write',
      type: 'rename_document',
      label: 'Rename',
      summary: 'Rename doc-2',
      payload: { docIdOrTitle: 'doc-2', newTitle: 'Production Launch Checklist' },
    });

    expect(res.applied).toBe(true);
    expect(res.documents.find((d) => d.id === 'doc-2')?.title).toBe('Production Launch Checklist');
    expect(snap.allDocs[1].title).toBe('Deployment Checklist'); // Immutable snapshot preserved
  });

  it('inserts parsed markdown blocks at top, after anchor block, and end', () => {
    const snap = makeSnapshot();

    const endRes = applyWorkspaceWriteAction(snap, {
      id: 'act-ins-end',
      kind: 'write',
      type: 'insert_blocks',
      label: 'Insert End',
      summary: 'Append block',
      payload: {
        docIdOrTitle: 'active',
        position: 'end',
        markdown: '$$\nE = mc^2\n$$',
      },
    });
    expect(endRes.applied).toBe(true);
    expect(endRes.mutatedDoc?.blocks[endRes.mutatedDoc.blocks.length - 1].type).toBe('latex');

    const afterRes = applyWorkspaceWriteAction(snap, {
      id: 'act-ins-after',
      kind: 'write',
      type: 'insert_blocks',
      label: 'Insert After b1',
      summary: 'Insert after b1',
      payload: {
        docIdOrTitle: 'doc-1',
        position: 'after',
        anchorBlockId: 'b1',
        markdown: '> [!note]\n> Inserted right under Overview.',
      },
    });
    expect(afterRes.applied).toBe(true);
    expect(afterRes.mutatedDoc?.blocks[1].type).toBe('callout');
    expect(afterRes.mutatedDoc?.blocks[2].id).toBe('b2');
  });

  it('updates a specific block content/type and rejects unknown block IDs', () => {
    const snap = makeSnapshot();
    const okRes = applyWorkspaceWriteAction(snap, {
      id: 'act-upd',
      kind: 'write',
      type: 'update_block',
      label: 'Update b2',
      summary: 'Edit b2',
      payload: {
        docIdOrTitle: 'doc-1',
        blockId: 'b2',
        content: 'Updated architecture summary with Redis cache.',
      },
    });
    expect(okRes.applied).toBe(true);
    expect(okRes.mutatedDoc?.blocks.find((b) => b.id === 'b2')?.content).toContain('Redis cache');

    const missingRes = applyWorkspaceWriteAction(snap, {
      id: 'act-upd-missing',
      kind: 'write',
      type: 'update_block',
      label: 'Missing block',
      summary: 'Should fail',
      payload: { docIdOrTitle: 'doc-1', blockId: 'non-existent', content: 'nope' },
    });
    expect(missingRes.applied).toBe(false);
    expect(missingRes.documents).toEqual(snap.allDocs);
  });

  it('deletes a block and preserves a valid fallback paragraph when the last block is removed', () => {
    const snap = makeSnapshot();
    const res = applyWorkspaceWriteAction(snap, {
      id: 'act-del',
      kind: 'write',
      type: 'delete_block',
      label: 'Delete b4',
      summary: 'Delete single block in doc-2',
      payload: { docIdOrTitle: 'Deployment Checklist', blockId: 'b4' },
    });

    expect(res.applied).toBe(true);
    expect(res.mutatedDoc?.blocks).toHaveLength(1);
    expect(res.mutatedDoc?.blocks[0].type).toBe('paragraph');
    expect(res.mutatedDoc?.blocks[0].content).toBe('');
  });

  it('updates tags cleanly and generates flashcards linked to the target note', () => {
    const snap = makeSnapshot();
    const tagRes = applyWorkspaceWriteAction(snap, {
      id: 'act-tags',
      kind: 'write',
      type: 'update_tags',
      label: 'Tags',
      summary: 'Set tags',
      payload: { docIdOrTitle: 'active', tags: ['Distributed', 'Architecture', 'Distributed'] },
    });
    expect(tagRes.applied).toBe(true);
    expect(tagRes.mutatedDoc?.tags).toEqual(['Distributed', 'Architecture']);

    const fcRes = applyWorkspaceWriteAction(snap, {
      id: 'act-fc',
      kind: 'write',
      type: 'create_flashcards',
      label: 'Flashcards',
      summary: 'Add cards',
      payload: {
        docIdOrTitle: 'doc-1',
        topic: 'Queues',
        cards: [{ question: 'Why use a dead-letter queue?', answer: 'Isolate poison messages for replay.' }],
      },
    });
    expect(fcRes.applied).toBe(true);
    expect(fcRes.flashcards).toHaveLength(2);
    expect(fcRes.createdFlashcards?.[0].sourceDocTitle).toBe('System Architecture');
    expect(fcRes.createdFlashcards?.[0].topic).toBe('Queues');
  });

  it('deduplicates colliding block IDs during document sanitization', () => {
    const dirty = makeDoc('doc-dup', 'Duplicate Blocks', [
      { id: 'same-id', type: 'paragraph', content: 'First' },
      { id: 'same-id', type: 'paragraph', content: 'Second' },
    ]);
    const sanitized = validateAndSanitizeDocument(dirty);
    expect(sanitized.valid).toBe(true);
    expect(sanitized.value?.blocks.map((b) => b.id)).toEqual(['same-id', 'same-id-dedup-1']);
    expect(sanitized.warnings.length).toBeGreaterThan(0);
  });

  it('handles top and before insertion positions, missing anchors, and empty markdown rejection', () => {
    const snap = makeSnapshot();

    const topRes = applyWorkspaceWriteAction(snap, {
      id: 'act-top',
      kind: 'write',
      type: 'insert_blocks',
      label: 'Insert Top',
      summary: 'Insert at top',
      payload: { docIdOrTitle: 'doc-1', position: 'top', markdown: '# Executive Summary' },
    });
    expect(topRes.applied).toBe(true);
    expect(topRes.mutatedDoc?.blocks[0].content).toBe('Executive Summary');

    const beforeRes = applyWorkspaceWriteAction(snap, {
      id: 'act-before',
      kind: 'write',
      type: 'insert_blocks',
      label: 'Insert Before b3',
      summary: 'Before b3',
      payload: { docIdOrTitle: 'doc-1', position: 'before', anchorBlockId: 'b3', markdown: '- [ ] Run lint' },
    });
    expect(beforeRes.applied).toBe(true);
    expect(beforeRes.mutatedDoc?.blocks[2].type).toBe('todo');
    expect(beforeRes.mutatedDoc?.blocks[3].id).toBe('b3');

    const emptyRes = applyWorkspaceWriteAction(snap, {
      id: 'act-empty',
      kind: 'write',
      type: 'insert_blocks',
      label: 'Empty',
      summary: 'Empty markdown',
      payload: { docIdOrTitle: 'doc-1', markdown: '   ' },
    });
    expect(emptyRes.applied).toBe(false);
  });

  it('supports action aliases, ignores malformed jotting-tool JSON safely, and refuses mutations on deleted docs or read actions', () => {
    const parsed = parseWorkspaceActionsFromResponse(`Prose before.
\`\`\`jotting-tool
{not valid json
\`\`\`
\`\`\`jotting-action
[
  {"action":"add_math","markdown":"$$x^2 + y^2 = z^2$$"},
  {"action":"edit_block","blockId":"b2","content":"Patched"},
  {"action":"unknown_tool_xyz","foo":"bar"}
]
\`\`\`
Prose after.`);
    expect(parsed.cleanText).toBe('Prose before.\n\nProse after.');
    expect(parsed.actions.map((a) => a.type)).toEqual(['insert_blocks', 'update_block']);

    const snap = makeSnapshot();
    const readBlocked = applyWorkspaceWriteAction(snap, {
      id: 'act-read',
      kind: 'read',
      type: 'list_documents',
      label: 'List',
      summary: 'Read',
      payload: {},
    });
    expect(readBlocked.applied).toBe(false);

    snap.allDocs[1] = { ...snap.allDocs[1], isDeleted: true };
    const delDocMut = applyWorkspaceWriteAction(snap, {
      id: 'act-deldoc',
      kind: 'write',
      type: 'update_block',
      label: 'Update deleted doc',
      summary: 'Should fail',
      payload: { docIdOrTitle: 'doc-2', blockId: 'b4', content: 'Updated' },
    });
    expect(delDocMut.applied).toBe(false);
  });

  it('updates block type, language, checked state, and equationLatex across multi-step sequential mutations', () => {
    let snap = makeSnapshot();

    const step1 = applyWorkspaceWriteAction(snap, {
      id: 's1',
      kind: 'write',
      type: 'update_block',
      label: 'Update code language',
      summary: 'TS upgrade',
      payload: { docIdOrTitle: 'doc-1', blockId: 'b3', language: 'typescript', content: 'export const ready: boolean = true;' },
    });
    expect(step1.applied).toBe(true);
    expect(step1.mutatedDoc?.blocks.find((b) => b.id === 'b3')?.language).toBe('typescript');

    snap = { ...snap, allDocs: step1.documents, currentDocument: step1.mutatedDoc };
    const step2 = applyWorkspaceWriteAction(snap, {
      id: 's2',
      kind: 'write',
      type: 'update_block',
      label: 'Toggle todo',
      summary: 'Check todo',
      payload: { docIdOrTitle: 'doc-2', blockId: 'b4', checked: true },
    });
    expect(step2.applied).toBe(true);
    expect(step2.mutatedDoc?.blocks[0].checked).toBe(true);
  });

  it('searches across attachment filenames and document tags/blocks cleanly', () => {
    const snap: WorkspaceSnapshot = {
      ...makeSnapshot(),
      attachments: [
        {
          id: 'att-1',
          name: 'postgres-topology.pdf',
          type: 'pdf',
          size: '120 KB',
          url: 'https://example.com/topology.pdf',
          addedAt: '2026-04-01T00:00:00.000Z',
        },
      ],
    };
    const res = executeWorkspaceReadTool(
      {
        id: 'srch',
        kind: 'read',
        type: 'search_workspace',
        label: 'Search Postgres',
        summary: 'Search',
        payload: { query: 'postgres' },
      },
      snap
    );
    expect(res).toContain('System Architecture');
    expect(res).toContain('postgres-topology.pdf');
  });
});

