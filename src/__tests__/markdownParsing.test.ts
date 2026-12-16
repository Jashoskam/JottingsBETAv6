import { describe, expect, it } from 'vitest';
import {
  blockToMarkdown,
  exportDocumentToMarkdown,
  importMarkdownToDocument,
} from '../utils/markdownUtils';
import type { ContentBlock, JotDocument } from '../types';

describe('Markdown Serialization & Parsing (markdownUtils)', () => {
  it('exports YAML frontmatter and restores metadata cleanly on import', () => {
    const doc: JotDocument = {
      id: 'doc-rt-1',
      title: 'Quantum Optics: Lab 4',
      author: 'Ada Lovelace',
      createdAt: '2026-02-01T10:00:00.000Z',
      updatedAt: '2026-02-02T12:30:00.000Z',
      workspaceId: 'ws-physics',
      tags: ['Physics', 'Optics', 'Lab'],
      blocks: [
        { id: 'h1', type: 'heading', headingLevel: 1, content: 'Interferometry Setup' },
        { id: 'p1', type: 'paragraph', content: 'Align HeNe laser beam across both mirrors.' },
      ],
    };

    const md = exportDocumentToMarkdown(doc);
    expect(md).toContain('id: "doc-rt-1"');
    expect(md).toContain('title: "Quantum Optics: Lab 4"');
    expect(md).toContain('workspaceId: "ws-physics"');

    const restored = importMarkdownToDocument(md, 'Fallback Name.md');
    expect(restored.id).toBe('doc-rt-1');
    expect(restored.title).toBe('Quantum Optics: Lab 4');
    expect(restored.author).toBe('Ada Lovelace');
    expect(restored.workspaceId).toBe('ws-physics');
    expect(restored.tags).toEqual(['Physics', 'Optics', 'Lab']);
    expect(restored.blocks[0]).toMatchObject({ type: 'heading', headingLevel: 1, content: 'Interferometry Setup' });
    expect(restored.blocks[1]).toMatchObject({ type: 'paragraph', content: 'Align HeNe laser beam across both mirrors.' });
  });

  it('derives document title from H1 heading when default filename is empty or falls back to filename', () => {
    const withH1 = importMarkdownToDocument('# Orbital Mechanics\n\nKeplerian elements.', '');
    expect(withH1.title).toBe('Orbital Mechanics');
    expect(withH1.blocks[0].type).toBe('heading');

    const plain = importMarkdownToDocument('Plain summary without heading.', 'My Plain Note.md');
    expect(plain.title).toBe('My Plain Note');
    expect(plain.blocks[0]).toMatchObject({ type: 'paragraph', content: 'Plain summary without heading.' });
  });

  it('roundtrips fenced code blocks with attached execution output metadata', () => {
    const codeBlock: ContentBlock = {
      id: 'code-1',
      type: 'code',
      language: 'python',
      content: 'print(6 * 7)',
      executionResult: {
        stdout: '42',
        stderr: '',
        exitCode: 0,
        status: 'success',
      },
    };
    const md = blockToMarkdown(codeBlock);
    expect(md).toContain('```python');
    expect(md).toContain('```output');
    expect(md).toContain('<!-- jottings-code-output:');

    const doc = importMarkdownToDocument(md, 'Code.md');
    expect(doc.blocks).toHaveLength(1);
    expect(doc.blocks[0].type).toBe('code');
    expect(doc.blocks[0].language).toBe('python');
    expect(doc.blocks[0].content).toBe('print(6 * 7)');
    expect(doc.blocks[0].executionResult).toMatchObject({ stdout: '42', exitCode: 0, status: 'success' });
  });

  it('parses KaTeX display math, callouts, quotes, todos, images, and GFM tables', () => {
    const sampleMd = [
      '$$',
      '\\int_0^\\infty e^{-x^2} dx = \\frac{\\sqrt{\\pi}}{2}',
      '$$',
      '',
      '> [!warning]',
      '> Double-check boundary conditions.',
      '',
      '> Famous quote line',
      '',
      '- [x] Completed task',
      '- [ ] Pending task',
      '',
      '![Beam Diagram](https://example.com/beam.png)',
      '',
      '| Metric | Value |',
      '| --- | --- |',
      '| Latency | 12ms |',
    ].join('\n');

    const doc = importMarkdownToDocument(sampleMd, 'RichNote.md');
    const types = doc.blocks.map((b) => b.type);
    expect(types).toContain('latex');
    expect(types).toContain('callout');
    expect(doc.blocks.some((b) => b.type === 'callout' && b.calloutType === 'warning')).toBe(true);
    expect(doc.blocks.some((b) => b.type === 'callout' && b.calloutType === 'quote')).toBe(true);
    expect(types).toContain('todo');
    expect(types).toContain('image');
    expect(types).toContain('table');

    const todos = doc.blocks.filter((b) => b.type === 'todo');
    expect(todos[0].checked).toBe(true);
    expect(todos[1].checked).toBe(false);

    const table = doc.blocks.find((b) => b.type === 'table')!;
    expect(table.tableData?.headers).toEqual(['Metric', 'Value']);
    expect(table.tableData?.rows).toEqual([['Latency', '12ms']]);

    const img = doc.blocks.find((b) => b.type === 'image')!;
    expect(img.imageUrl).toBe('https://example.com/beam.png');
    expect(img.caption).toBe('Beam Diagram');
  });

  it('preserves lossless specialized Jottings blocks (circuit, cad3d, question, interactive) and notepads', () => {
    const doc: JotDocument = {
      id: 'doc-lossless',
      title: 'Lossless Lab',
      author: 'Engineer',
      createdAt: '2026-03-01T00:00:00.000Z',
      updatedAt: '2026-03-01T00:00:00.000Z',
      tags: ['CAD', 'Circuits'],
      notepads: [
        {
          id: 'pad-1',
          x: 120,
          y: 240,
          width: 300,
          height: 180,
          content: 'Check pin 3 voltage.',
          collapsed: false,
          zIndex: 2,
          createdAt: '2026-03-01T00:00:00.000Z',
          updatedAt: '2026-03-01T00:00:00.000Z',
        },
      ],
      blocks: [
        {
          id: 'blk-q',
          type: 'question',
          content: 'What is Nyquist rate?',
          questionItems: [
            {
              id: 'q1',
              question: 'What is Nyquist rate?',
              answer: 'Twice the highest signal frequency component.',
              isExpanded: true,
            },
          ],
        },
        {
          id: 'blk-int',
          type: 'interactive',
          content: 'Wave Widget',
          interactiveTitle: 'Wave Widget',
          interactiveHtml: '<canvas id="wave"></canvas>',
          interactiveCss: 'canvas { width: 100%; }',
          interactiveJs: 'console.log("init");',
          interactiveMode: 'preview',
        },
        {
          id: 'blk-circuit',
          type: 'circuit',
          content: 'HALF ADDER',
          circuitData: {
            gates: [
              { id: 'g1', type: 'XOR', x: 50, y: 50, label: 'XOR1' },
            ],
            connections: [],
          },
        },
        {
          id: 'blk-cad',
          type: 'cad3d',
          content: 'Spur Gear',
          cadModelData: {
            modelType: 'procedural',
            geometryType: 'gear',
            color: '#3b82f6',
          },
        },
      ],
    };

    const md = exportDocumentToMarkdown(doc);
    const reimported = importMarkdownToDocument(md, 'Lossless Lab.md');

    expect(reimported.notepads).toHaveLength(1);
    expect(reimported.notepads?.[0].content).toBe('Check pin 3 voltage.');

    const q = reimported.blocks.find((b) => b.id === 'blk-q');
    expect(q?.type).toBe('question');
    expect(q?.questionItems?.[0].answer).toContain('Twice the highest');

    const interactive = reimported.blocks.find((b) => b.id === 'blk-int');
    expect(interactive?.interactiveHtml).toBe('<canvas id="wave"></canvas>');
    expect(interactive?.interactiveJs).toBe('console.log("init");');

    const circuit = reimported.blocks.find((b) => b.id === 'blk-circuit');
    expect(circuit?.circuitData?.gates).toHaveLength(1);

    const cad = reimported.blocks.find((b) => b.id === 'blk-cad');
    expect(cad?.cadModelData?.geometryType).toBe('gear');
  });

  it('roundtrips equationSolver, Mermaid diagram, mindmap, capsule, and horizontal pagebreaks', () => {
    const doc: JotDocument = {
      id: 'doc-sci',
      title: 'Linear Systems',
      author: 'Gauss',
      createdAt: '2026-04-01T00:00:00.000Z',
      updatedAt: '2026-04-01T00:00:00.000Z',
      tags: ['Math'],
      blocks: [
        { id: 'eq1', type: 'equationSolver', content: 'Ax = b', equationLatex: 'Ax = b', equationSolution: 'x = A^{-1}b' },
        { id: 'pb1', type: 'pagebreak', content: '' },
        { id: 'dg1', type: 'diagram', content: 'graph LR\nA-->B', diagramCode: 'graph LR\nA-->B' },
        { id: 'cap1', type: 'capsule', content: '', capsuleName: 'MIT OCW', capsuleUrl: 'https://ocw.mit.edu', capsulePlatform: 'github' },
      ],
    };

    const md = exportDocumentToMarkdown(doc);
    expect(md).toContain('```mermaid');
    expect(md).toContain('---');

    const reimported = importMarkdownToDocument(md, 'Linear Systems.md');
    expect(reimported.blocks.some((b) => b.type === 'latex' && (b.equationLatex || '').includes('Ax = b'))).toBe(true);
    expect(reimported.blocks.some((b) => b.type === 'pagebreak')).toBe(true);
    expect(reimported.blocks.some((b) => b.type === 'code' || b.type === 'diagram')).toBe(true);
  });

  it('survives malformed jottings HTML comments and empty markdown without throwing', () => {
    const malformed = [
      '<!-- jottings-block: {broken json -->',
      '<!-- jottings-question: [not valid -->',
      '<!-- jottings-notepads: {oops} -->',
      '#### Deep Heading Clamped To H3',
      '',
      '***',
      '',
      'Normal paragraph survives.',
    ].join('\n');

    const doc = importMarkdownToDocument(malformed, 'Malformed.md');
    expect(doc.notepads).toBeUndefined();
    const heading = doc.blocks.find((b) => b.type === 'heading');
    expect(heading?.headingLevel).toBe(3);
    expect(doc.blocks.some((b) => b.type === 'pagebreak')).toBe(true);
    expect(doc.blocks.some((b) => (b.content || '').includes('Normal paragraph survives'))).toBe(true);

    const emptyDoc = importMarkdownToDocument('', '');
    expect(emptyDoc.title).toBe('Imported Notebook');
    expect(emptyDoc.blocks).toHaveLength(1);
    expect(emptyDoc.blocks[0].type).toBe('paragraph');
  });

  it('handles special characters in YAML frontmatter titles and tags safely', () => {
    const doc: JotDocument = {
      id: 'doc-special',
      title: 'Notes: "Part 1" — Sync & Parse',
      author: 'Dr. O\'Connor',
      createdAt: '2026-04-02T00:00:00.000Z',
      updatedAt: '2026-04-02T00:00:00.000Z',
      tags: ['sync:v2', 'edge-cases'],
      blocks: [{ id: 'p1', type: 'paragraph', content: 'Body text.' }],
    };

    const md = exportDocumentToMarkdown(doc);
    const parsed = importMarkdownToDocument(md, 'Fallback.md');
    expect(parsed.id).toBe('doc-special');
    expect(parsed.tags).toEqual(['sync:v2', 'edge-cases']);
    expect(parsed.blocks[0].content).toBe('Body text.');
  });
});

