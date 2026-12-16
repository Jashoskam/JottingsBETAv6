import { describe, it, expect } from 'vitest';
import {
  TYPING_DEBOUNCE_MS,
  cloneBlocksFast,
  shouldDebounceTypingSnapshot,
} from '../hooks/useDocumentHistory';
import type { ContentBlock } from '../types';

describe('Document history typing debounce & cloning optimizations', () => {
  it('debounces consecutive typing snapshots within the 750ms window', () => {
    const baseTime = 1_700_000_000_000;
    const lastMeta = {
      docId: 'doc-1',
      timestamp: baseTime,
      description: 'Edit block',
    };

    expect(
      shouldDebounceTypingSnapshot({
        isTyping: true,
        docId: 'doc-1',
        description: 'Edit block',
        now: baseTime + 200,
        lastMeta,
      })
    ).toBe(true);

    expect(
      shouldDebounceTypingSnapshot({
        isTyping: true,
        docId: 'doc-1',
        description: 'Edit block',
        now: baseTime + TYPING_DEBOUNCE_MS,
        lastMeta,
      })
    ).toBe(false);
  });

  it('does not debounce forced snapshots, non-typing edits, or different documents', () => {
    const baseTime = 1_700_000_000_000;
    const lastMeta = {
      docId: 'doc-1',
      timestamp: baseTime,
      description: 'Edit block',
    };

    expect(
      shouldDebounceTypingSnapshot({
        isTyping: true,
        force: true,
        docId: 'doc-1',
        description: 'Edit block',
        now: baseTime + 50,
        lastMeta,
      })
    ).toBe(false);

    expect(
      shouldDebounceTypingSnapshot({
        isTyping: false,
        docId: 'doc-1',
        description: 'Edit block',
        now: baseTime + 50,
        lastMeta,
      })
    ).toBe(false);

    expect(
      shouldDebounceTypingSnapshot({
        isTyping: true,
        docId: 'doc-2',
        description: 'Edit block',
        now: baseTime + 50,
        lastMeta,
      })
    ).toBe(false);
  });

  it('deep clones content blocks without mutating the original array or nested objects', () => {
    const original: ContentBlock[] = [
      {
        id: 'b-1',
        type: 'paragraph',
        content: 'Initial text',
        tableData: {
          headers: ['A', 'B'],
          rows: [['1', '2']],
        },
      },
    ];
    const cloned = cloneBlocksFast(original);
    expect(cloned).toEqual(original);
    cloned[0].content = 'Modified';
    cloned[0].tableData!.headers[0] = 'Z';
    expect(original[0].content).toBe('Initial text');
    expect(original[0].tableData!.headers[0]).toBe('A');
  });
});
