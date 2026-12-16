import { describe, it, expect } from 'vitest';
import {
  validateAndSanitizeDocument,
  mergeDocumentsBlockLevel,
  resolveSafeNonRegressiveDocumentMerge,
} from '../utils/dataIntegrity';
import { JotDocument } from '../types';

describe('dataIntegrity', () => {
  it('sanitizes corrupt blocks, deduplicates IDs, and ensures valid non-empty document structure', () => {
    const raw: any = {
      id: 'doc-sanitize-1',
      title: 'Sanitization Test',
      blocks: [
        null,
        { id: 'dup-1', type: 'paragraph', content: 12345 },
        { id: 'dup-1', type: 'table', tableData: { headers: ['A', null], rows: [['1', null]] } },
      ],
    };

    const result = validateAndSanitizeDocument(raw);
    expect(result.valid).toBe(true);
    expect(result.value).not.toBeNull();
    expect(result.value!.blocks).toHaveLength(2);
    expect(result.value!.blocks[0].id).toBe('dup-1');
    expect(result.value!.blocks[0].content).toBe('12345');
    expect(result.value!.blocks[1].id).toBe('dup-1-dedup-2');
    expect(result.value!.blocks[1].tableData?.headers).toEqual(['A', '']);
    expect(result.value!.blocks[1].tableData?.rows).toEqual([['1', '']]);
  });

  it('rejects invalid ephemeral document IDs', () => {
    const emptyDoc = validateAndSanitizeDocument({ id: 'empty-jotting', blocks: [] });
    expect(emptyDoc.valid).toBe(false);
    expect(emptyDoc.value).toBeNull();
  });

  it('merges concurrent edits across separate blocks without dropping either side', () => {
    const localDoc: JotDocument = {
      id: 'doc-merge-1',
      title: 'Note',
      author: 'User',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:01:00.000Z',
      tags: ['Jotting'],
      blocks: [
        { id: 'b-local-edit', type: 'paragraph', content: 'Updated locally right now' },
        { id: 'b-shared', type: 'paragraph', content: 'Shared unchanged' },
      ],
    };

    const remoteDoc: JotDocument = {
      id: 'doc-merge-1',
      title: 'Note',
      author: 'User',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:02:00.000Z',
      tags: ['Jotting'],
      blocks: [
        { id: 'b-local-edit', type: 'paragraph', content: 'Old remote text' },
        { id: 'b-shared', type: 'paragraph', content: 'Shared unchanged' },
        { id: 'b-remote-new', type: 'heading', headingLevel: 2, content: 'Remote Section' },
      ],
    };

    const merged = mergeDocumentsBlockLevel(localDoc, remoteDoc, {
      isLocalDirty: true,
      protectedBlockIds: new Set(['b-local-edit']),
    });

    expect(merged.blocks.find((b) => b.id === 'b-local-edit')?.content).toBe('Updated locally right now');
    expect(merged.blocks.find((b) => b.id === 'b-remote-new')?.content).toBe('Remote Section');
  });

  it('protects rich dirty local content against stale/empty remote snapshots', () => {
    const localDoc: JotDocument = {
      id: 'doc-guard-1',
      title: 'Important Notes',
      author: 'User',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:10.000Z',
      tags: ['Jotting'],
      blocks: [
        {
          id: 'b-rich',
          type: 'paragraph',
          content: 'Long detailed research notes that have not finished syncing yet to the cloud server.',
        },
      ],
    };

    const emptyRemote: JotDocument = {
      ...localDoc,
      updatedAt: '2026-01-01T00:01:00.000Z',
      blocks: [{ id: 'b-rich', type: 'paragraph', content: '' }],
    };

    const resolved = resolveSafeNonRegressiveDocumentMerge(localDoc, emptyRemote, {
      isLocalDirty: true,
    });
    expect(resolved.preferLocal).toBe(true);
    expect(resolved.winner.blocks[0].content).toContain('Long detailed research notes');
  });
});
