import { ContentBlock } from '../types';

export interface ParsedTocHeading {
  id: string;
  blockId: string;
  index: number;
  headingIndexInBlock: number;
  level: 1 | 2 | 3;
  text: string;
  raw: string;
  source: 'block' | 'paragraph';
}

export interface TocTreeNode extends ParsedTocHeading {
  children: TocTreeNode[];
}

function cleanHeadingDisplayText(rawText: string): string {
  let text = rawText.trim();
  // Strip trailing ATX closing hashes like "## Title ##"
  text = text.replace(/\s+#+\s*$/, '').trim();
  // Unwrap [[target|alias]] -> alias, [[target]] -> target
  text = text.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2');
  text = text.replace(/\[\[([^\]]+)\]\]/g, '$1');
  // Unwrap markdown links [label](url) -> label
  text = text.replace(/\[([^\]]+)\]\((?:[^)]+)\)/g, '$1');
  // Unwrap inline bold/italic/code markers
  text = text.replace(/\*\*([^*]+)\*\*/g, '$1');
  text = text.replace(/__([^_]+)__/g, '$1');
  text = text.replace(/`([^`]+)`/g, '$1');
  // Strip simple HTML tags if any
  text = text.replace(/<[^>]+>/g, '');
  return text.replace(/\s+/g, ' ').trim();
}

function extractParagraphHeadings(rawContent: string): Array<{ level: 1 | 2 | 3; text: string; raw: string }> {
  if (!rawContent) return [];

  // Normalize line breaks and <br> tags into newlines
  const normalized = rawContent
    .replace(/\r\n?/g, '\n')
    .replace(/<br\s*\/?>/gi, '\n');

  const lines = normalized.split('\n');
  const results: Array<{ level: 1 | 2 | 3; text: string; raw: string }> = [];

  let activeFenceChar: string | null = null;
  let activeFenceLen = 0;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    // Track fenced code blocks (```, ''', ~~~) so comments inside code aren't treated as headings
    const fenceMatch = trimmed.match(/^(`{3,}|'{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      const char = marker[0];
      if (!activeFenceChar) {
        activeFenceChar = char;
        activeFenceLen = marker.length;
        continue;
      } else if (char === activeFenceChar && marker.length >= activeFenceLen && trimmed === marker) {
        activeFenceChar = null;
        activeFenceLen = 0;
        continue;
      }
    }

    if (activeFenceChar) continue;

    // Unwrap accidental bold wrapper around a markdown heading line e.g. **## Subheading**
    const unwrappedBold = trimmed.replace(/^\*\*([ \t]*#{1,6}[ \t]+.+?)\*\*$/, '$1').trim();

    // Match markdown # / ## / ### (or ####-###### clamped to H3) with required whitespace after hashes
    const mdMatch = unwrappedBold.match(/^(#{1,6})[ \t]+(.+)$/);
    if (mdMatch) {
      const hashCount = mdMatch[1].length;
      const level = Math.min(Math.max(hashCount, 1), 3) as 1 | 2 | 3;
      const cleaned = cleanHeadingDisplayText(mdMatch[2]);
      if (cleaned) {
        results.push({ level, text: cleaned, raw: trimmed });
      }
      continue;
    }

    // Also support explicit HTML heading tags inside paragraph content (<h1>...</h1>, etc.)
    const htmlMatch = trimmed.match(/^<h([1-6])\b[^>]*>([\s\S]+?)<\/h\1>$/i);
    if (htmlMatch) {
      const tagLevel = parseInt(htmlMatch[1], 10);
      const level = Math.min(Math.max(tagLevel, 1), 3) as 1 | 2 | 3;
      const cleaned = cleanHeadingDisplayText(htmlMatch[2]);
      if (cleaned) {
        results.push({ level, text: cleaned, raw: trimmed });
      }
    }
  }

  return results;
}

export function extractDocumentHeadings(blocks: ContentBlock[] = []): ParsedTocHeading[] {
  const headings: ParsedTocHeading[] = [];
  let runningIndex = 0;

  for (const block of blocks) {
    if (!block) continue;

    if (block.type === 'heading') {
      const rawContent = (block.content || '').trim();
      const hashMatch = rawContent.match(/^(#{1,6})\s*(.*)$/);
      let level: number = block.headingLevel || 1;
      let cleanText = rawContent;

      if (hashMatch) {
        level = hashMatch[1].length || 1;
        cleanText = hashMatch[2];
      }

      cleanText = cleanHeadingDisplayText(cleanText);
      runningIndex += 1;
      if (!cleanText) {
        cleanText = `Untitled Section ${runningIndex}`;
      }

      headings.push({
        id: block.id,
        blockId: block.id,
        index: runningIndex,
        headingIndexInBlock: 0,
        level: Math.min(Math.max(level, 1), 3) as 1 | 2 | 3,
        text: cleanText,
        raw: rawContent,
        source: 'block',
      });
    } else if (block.type === 'paragraph' && block.content) {
      const nested = extractParagraphHeadings(block.content);
      nested.forEach((item, idxInBlock) => {
        runningIndex += 1;
        headings.push({
          id: `${block.id}::p-${idxInBlock}`,
          blockId: block.id,
          index: runningIndex,
          headingIndexInBlock: idxInBlock,
          level: item.level,
          text: item.text,
          raw: item.raw,
          source: 'paragraph',
        });
      });
    }
  }

  return headings;
}

export function buildNestedTocTree(flatHeadings: ParsedTocHeading[]): TocTreeNode[] {
  const roots: TocTreeNode[] = [];
  const stack: TocTreeNode[] = [];

  for (const heading of flatHeadings) {
    const node: TocTreeNode = {
      ...heading,
      children: [],
    };

    while (stack.length > 0 && stack[stack.length - 1].level >= node.level) {
      stack.pop();
    }

    if (stack.length === 0) {
      roots.push(node);
    } else {
      stack[stack.length - 1].children.push(node);
    }

    stack.push(node);
  }

  return roots;
}

export function filterTocTree(nodes: TocTreeNode[], query: string): TocTreeNode[] {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return nodes;

  const filtered: TocTreeNode[] = [];
  for (const node of nodes) {
    const matchedChildren = filterTocTree(node.children, trimmed);
    const selfMatches = node.text.toLowerCase().includes(trimmed);
    if (selfMatches || matchedChildren.length > 0) {
      filtered.push({
        ...node,
        children: selfMatches && matchedChildren.length === 0 ? node.children : matchedChildren,
      });
    }
  }
  return filtered;
}

export function tocTreeToMarkdown(nodes: TocTreeNode[], depth = 0): string {
  const lines: string[] = [];
  for (const node of nodes) {
    const indent = '  '.repeat(depth);
    const anchor = node.text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    lines.push(`${indent}- [${node.text}](#${anchor || 'section'})`);
    if (node.children.length > 0) {
      lines.push(tocTreeToMarkdown(node.children, depth + 1));
    }
  }
  return lines.join('\n');
}

export function scrollToTocHeading(
  heading: Pick<ParsedTocHeading, 'id' | 'blockId' | 'headingIndexInBlock' | 'source' | 'text'>
): boolean {
  if (typeof document === 'undefined') return false;

  const blockEl =
    document.getElementById(`block-${heading.blockId}`) ||
    document.getElementById(`block-read-${heading.blockId}`) ||
    document.getElementById(`block-${heading.id}`);

  if (!blockEl) return false;

  let targetEl: HTMLElement = blockEl;

  if (heading.source === 'paragraph') {
    const headingEls = Array.from(
      blockEl.querySelectorAll('h1, h2, h3, h4, h5, h6')
    ) as HTMLElement[];

    if (headingEls.length > 0) {
      const normalizedTarget = heading.text.trim().toLowerCase();
      const byIndex = headingEls[heading.headingIndexInBlock];
      const byText = headingEls.find(
        (el) => (el.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase() === normalizedTarget
      );
      if (byIndex && (byIndex.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase() === normalizedTarget) {
        targetEl = byIndex;
      } else if (byText) {
        targetEl = byText;
      } else if (byIndex) {
        targetEl = byIndex;
      }
    }
  }

  targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
  targetEl.classList.add('ring-2', 'ring-indigo-500', 'bg-indigo-950/30', 'rounded-xl', 'transition-all');
  window.setTimeout(() => {
    targetEl.classList.remove('ring-2', 'ring-indigo-500', 'bg-indigo-950/30');
  }, 1800);

  return true;
}
