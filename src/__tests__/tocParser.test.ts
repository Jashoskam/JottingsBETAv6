import { describe, expect, it } from 'vitest';
import { ContentBlock } from '../types';
import {
  buildNestedTocTree,
  extractDocumentHeadings,
  filterTocTree,
  tocTreeToMarkdown,
} from '../utils/tocParser';

describe('tocParser', () => {
  it('extracts standalone heading blocks and #, ##, ### lines inside paragraph blocks', () => {
    const blocks: ContentBlock[] = [
      { id: 'b1', type: 'heading', headingLevel: 1, content: 'Overview' },
      {
        id: 'b2',
        type: 'paragraph',
        content: [
          'Intro paragraph with #notAHeader hashtag.',
          '# Paragraph Chapter',
          'Some details here.',
          '## Sub Header One',
          '### Deep Detail A',
          '```markdown',
          '# Ignored Inside Code Fence',
          '```',
          '## Sub Header Two',
        ].join('\n'),
      },
    ];

    const flat = extractDocumentHeadings(blocks);
    expect(flat.map((h) => ({ level: h.level, text: h.text, source: h.source }))).toEqual([
      { level: 1, text: 'Overview', source: 'block' },
      { level: 1, text: 'Paragraph Chapter', source: 'paragraph' },
      { level: 2, text: 'Sub Header One', source: 'paragraph' },
      { level: 3, text: 'Deep Detail A', source: 'paragraph' },
      { level: 2, text: 'Sub Header Two', source: 'paragraph' },
    ]);
  });

  it('nests sub-headers inside parent headers in hierarchical order', () => {
    const blocks: ContentBlock[] = [
      {
        id: 'p1',
        type: 'paragraph',
        content: [
          '# Section 1',
          '## Subsection 1.1',
          '### Detail 1.1.1',
          '### Detail 1.1.2',
          '## Subsection 1.2',
          '# Section 2',
          '### Direct H3 Child',
        ].join('\n'),
      },
    ];

    const tree = buildNestedTocTree(extractDocumentHeadings(blocks));
    expect(tree).toHaveLength(2);
    expect(tree[0].text).toBe('Section 1');
    expect(tree[0].children.map((c) => c.text)).toEqual(['Subsection 1.1', 'Subsection 1.2']);
    expect(tree[0].children[0].children.map((c) => c.text)).toEqual([
      'Detail 1.1.1',
      'Detail 1.1.2',
    ]);
    expect(tree[1].text).toBe('Section 2');
    expect(tree[1].children.map((c) => c.text)).toEqual(['Direct H3 Child']);

    const md = tocTreeToMarkdown(tree);
    expect(md).toContain('  - [Subsection 1.1](#subsection-1-1)');
    expect(md).toContain('    - [Detail 1.1.1](#detail-1-1-1)');
  });

  it('preserves parent headers when filtering matching nested sub-headers', () => {
    const blocks: ContentBlock[] = [
      {
        id: 'p1',
        type: 'paragraph',
        content: [
          '# Thermodynamics',
          '## Entropy',
          '### Boltzmann Formula',
          '# Electromagnetism',
          '## Gauss Law',
        ].join('\n'),
      },
    ];

    const tree = buildNestedTocTree(extractDocumentHeadings(blocks));
    const filtered = filterTocTree(tree, 'boltzmann');

    expect(filtered).toHaveLength(1);
    expect(filtered[0].text).toBe('Thermodynamics');
    expect(filtered[0].children).toHaveLength(1);
    expect(filtered[0].children[0].text).toBe('Entropy');
    expect(filtered[0].children[0].children[0].text).toBe('Boltzmann Formula');
  });
});
