import { describe, it, expect, beforeEach } from 'vitest';
import { WorkspaceSearchIndex } from '../utils/searchEngine';
import { JotDocument } from '../types';
import type { FileTreeNode } from '../components/RealtimeFileExplorer';

describe('WorkspaceSearchIndex', () => {
  let index: WorkspaceSearchIndex;

  const docs: JotDocument[] = [
    {
      id: 'doc-1',
      workspaceId: 'ws-physics',
      title: 'Quantum Mechanics Wavefunction',
      author: 'Alice',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
      tags: ['Physics', 'Schrodinger'],
      blocks: [
        {
          id: 'b1',
          type: 'paragraph',
          content: 'The time-dependent Schrodinger equation governs quantum state evolution.',
        },
        {
          id: 'b2',
          type: 'table',
          content: '',
          tableData: {
            headers: ['Observable', 'Operator'],
            rows: [['Momentum', '-i*hbar*grad']],
          },
        },
      ],
    },
    {
      id: 'doc-2',
      workspaceId: 'ws-cs',
      title: 'Distributed CRDT Sync Engine',
      author: 'Bob',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-03T00:00:00.000Z',
      tags: ['Architecture', 'Yjs'],
      blocks: [
        {
          id: 'b3',
          type: 'question',
          content: '',
          questionItems: [
            {
              id: 'q1',
              question: 'Why use Yjs over last-writer-wins?',
              answer: 'Character-level conflict resolution prevents silent overwrites.',
            },
          ],
        },
      ],
    },
  ];

  const refFiles: FileTreeNode[] = [
    {
      id: 'file-1',
      name: 'schrodinger_solver.py',
      type: 'file',
      parentId: 'ws-physics',
      workspaceId: 'ws-physics',
      language: 'python',
      content: 'def solve_hamiltonian(psi, dt): return psi * dt',
    },
  ];

  beforeEach(() => {
    index = new WorkspaceSearchIndex();
    index.rebuild(docs, refFiles);
  });

  it('indexes titles, tags, tables, questions, and uploaded reference files with ranked scoring', () => {
    const hits = index.search('schrodinger');
    expect(hits.length).toBe(2);
    expect(hits[0].id).toBe('doc:doc-1'); // higher weight due to title/tag match
    expect(hits[1].id).toBe('file:file-1');
    expect(hits[1].kind).toBe('reference-file');
  });

  it('supports prefix token matching and extracts snippets from question blocks', () => {
    const hits = index.search('overwrit');
    expect(hits.length).toBe(1);
    expect(hits[0].docId).toBe('doc-2');
    expect(hits[0].snippet.toLowerCase()).toContain('overwrites');
  });

  it('filters results by workspaceId and respects includeReferenceFiles=false', () => {
    const csOnly = index.search('schrodinger', { workspaceId: 'ws-cs' });
    expect(csOnly).toHaveLength(0);

    const docsOnly = index.search('schrodinger', { includeReferenceFiles: false });
    expect(docsOnly).toHaveLength(1);
    expect(docsOnly[0].kind).toBe('document');
  });
});
