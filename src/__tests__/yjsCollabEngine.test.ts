import { describe, it, expect, beforeEach } from 'vitest';
import * as Y from 'yjs';
import {
  syncLocalDocToYjs,
  applyRemoteYjsUpdate,
  undoLocalYjsEdit,
  redoLocalYjsEdit,
  applyStringDiffToYText,
  clearUserYjsSnapshots,
} from '../utils/yjsCollabEngine';
import { JotDocument } from '../types';

function makeBaseDoc(content = 'Hello world'): JotDocument {
  return {
    id: 'doc-crdt-test',
    title: 'CRDT Sync Test',
    author: 'Tester',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    tags: ['Engineering'],
    blocks: [
      {
        id: 'b1',
        type: 'paragraph',
        content,
      },
    ],
  };
}

describe('yjsCollabEngine', () => {
  beforeEach(async () => {
    await clearUserYjsSnapshots();
  });

  it('splices prefix/suffix diffs cleanly into Y.Text', () => {
    const doc = new Y.Doc();
    const yText = doc.getText('content');
    yText.insert(0, 'Hello world!');

    applyStringDiffToYText(yText, 'Hello collaborative world!');
    expect(yText.toString()).toBe('Hello collaborative world!');

    applyStringDiffToYText(yText, 'Hello world!');
    expect(yText.toString()).toBe('Hello world!');
  });

  it('merges concurrent character edits inside the same paragraph from two peers without clobbering', () => {
    const initial = makeBaseDoc('Alpha Bravo Charlie');

    // Peer A & Peer B start from identical replicated Y.Doc state
    const docA = makeBaseDoc('Alpha Bravo Charlie');
    const docB = makeBaseDoc('Alpha Bravo Charlie');

    syncLocalDocToYjs('user-peer-a', docA, 'bootstrap');
    syncLocalDocToYjs('user-peer-b', docB, 'bootstrap');

    // Peer A inserts at the start; Peer B appends at the end concurrently
    const editedA: JotDocument = {
      ...docA,
      blocks: [{ ...docA.blocks[0], content: '[A] Alpha Bravo Charlie' }],
    };
    const editedB: JotDocument = {
      ...docB,
      blocks: [{ ...docB.blocks[0], content: 'Alpha Bravo Charlie [B]' }],
    };

    const deltaA = syncLocalDocToYjs('user-peer-a', editedA, 'local');
    const deltaB = syncLocalDocToYjs('user-peer-b', editedB, 'local');

    expect(deltaA).not.toBeNull();
    expect(deltaB).not.toBeNull();

    // Cross-apply binary updates
    const mergedAtA = applyRemoteYjsUpdate('user-peer-a', editedA, deltaB!);
    const mergedAtB = applyRemoteYjsUpdate('user-peer-b', editedB, deltaA!);

    expect(mergedAtA?.blocks[0].content).toBe('[A] Alpha Bravo Charlie [B]');
    expect(mergedAtB?.blocks[0].content).toBe('[A] Alpha Bravo Charlie [B]');
    expect(initial.blocks[0].content).toBe('Alpha Bravo Charlie');
  });

  it('undoes and redoes only local user edits without reverting remote collaborator text', () => {
    const base = makeBaseDoc('Shared line');
    syncLocalDocToYjs('user-local', base, 'bootstrap');
    syncLocalDocToYjs('user-remote', base, 'bootstrap');

    // Local adds prefix
    const localEdit: JotDocument = {
      ...base,
      blocks: [{ ...base.blocks[0], content: 'LOCAL: Shared line' }],
    };
    const localDelta = syncLocalDocToYjs('user-local', localEdit, 'local');
    expect(localDelta).not.toBeNull();

    // Remote appends suffix concurrently
    const remoteEdit: JotDocument = {
      ...base,
      blocks: [{ ...base.blocks[0], content: 'Shared line (REMOTE)' }],
    };
    const remoteDelta = syncLocalDocToYjs('user-remote', remoteEdit, 'local');
    expect(remoteDelta).not.toBeNull();

    // Local receives remote delta
    const afterRemote = applyRemoteYjsUpdate('user-local', localEdit, remoteDelta!);
    expect(afterRemote?.blocks[0].content).toBe('LOCAL: Shared line (REMOTE)');

    // Local triggers collaborator-safe Undo: only "LOCAL: " is undone; " (REMOTE)" stays intact
    const undone = undoLocalYjsEdit('user-local', afterRemote!);
    expect(undone).not.toBeNull();
    expect(undone!.doc.blocks[0].content).toBe('Shared line (REMOTE)');

    // Redo restores "LOCAL: " while keeping " (REMOTE)"
    const redone = redoLocalYjsEdit('user-local', undone!.doc);
    expect(redone).not.toBeNull();
    expect(redone!.doc.blocks[0].content).toBe('LOCAL: Shared line (REMOTE)');
  });
});
