import { describe, it, expect } from 'vitest';
import { JotDocument } from '../types';
import {
  resolveWorkspaceContextSequence,
  reorderWorkspaceContextIds,
} from '../components/WorkspaceContextPanel';
import { isMarkdownJottingDoc } from '../utils/wikilinkParser';

const makeDoc = (overrides: Partial<JotDocument>): JotDocument => ({
  id: 'doc-1',
  title: 'Note',
  author: 'User',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  tags: ['Jotting'],
  blocks: [{ id: 'b-1', type: 'paragraph', content: 'Hello' }],
  ...overrides,
});

describe('workspaceContext sequence logic', () => {
  it('excludes non-markdown, canvas mindmaps, graph views, and trashed notes from the sequence', () => {
    const docs: JotDocument[] = [
      makeDoc({ id: 'md-1', title: '01 Intro' }),
      makeDoc({ id: 'md-2', title: '02 Memory.md' }),
      makeDoc({ id: 'canvas-1', title: 'Architecture.canvas', type: 'mindmap' }),
      makeDoc({ id: 'doc-3-mindmap', title: 'Diagram' }),
      makeDoc({ id: 'view-graph', title: 'Graph View' }),
      makeDoc({ id: 'trashed-1', title: 'Deleted Note', isDeleted: true }),
    ];

    expect(isMarkdownJottingDoc(docs[0])).toBe(true);
    expect(isMarkdownJottingDoc(docs[1])).toBe(true);
    expect(isMarkdownJottingDoc(docs[2])).toBe(false);
    expect(isMarkdownJottingDoc(docs[3])).toBe(false);
    expect(isMarkdownJottingDoc(docs[4])).toBe(false);
    expect(isMarkdownJottingDoc(docs[5])).toBe(false);

    const sequence = resolveWorkspaceContextSequence(
      ['md-2', 'canvas-1', 'md-1', 'md-2', 'trashed-1', 'missing-id'],
      docs
    );

    expect(sequence.map((d) => d.id)).toEqual(['md-2', 'md-1']);
  });

  it('keeps explicit subset order without automatically including other directory files', () => {
    const docs: JotDocument[] = [
      makeDoc({ id: 'md-a', title: 'Alpha' }),
      makeDoc({ id: 'md-b', title: 'Beta' }),
      makeDoc({ id: 'md-c', title: 'Gamma' }),
    ];

    const sequence = resolveWorkspaceContextSequence(['md-c', 'md-a'], docs);
    expect(sequence.map((d) => d.id)).toEqual(['md-c', 'md-a']);
  });

  it('reorders sequence items accurately in both forward and backward directions', () => {
    const initial = ['doc-1', 'doc-2', 'doc-3', 'doc-4'];

    expect(reorderWorkspaceContextIds(initial, 0, 3)).toEqual([
      'doc-2',
      'doc-3',
      'doc-1',
      'doc-4',
    ]);
    expect(reorderWorkspaceContextIds(initial, 3, 1)).toEqual([
      'doc-1',
      'doc-4',
      'doc-2',
      'doc-3',
    ]);
  });
});
