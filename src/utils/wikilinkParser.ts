import { JotDocument, ContentBlock } from '../types';

export interface WikilinkMatch {
  raw: string;
  targetTitle: string;
}

export interface TransclusionMatch {
  raw: string;
  blockId: string;
}

export interface DocumentBacklink {
  sourceDocId: string;
  sourceDocTitle: string;
  sourceBlockId?: string;
  snippet: string;
}

export interface GraphNode {
  id: string;
  label: string;
  type: 'parent' | 'document';
  docId: string;
  color: string;
  glowColor: string;
  radius: number;
  isParent?: boolean;
  x?: number;
  y?: number;
  vx?: number;
  vy?: number;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  sourceDocId: string;
  targetDocId: string;
  label?: string;
  weight?: number;
  isMutual?: boolean;
}

/**
 * Returns true only for active, non-trashed Markdown (.md) jotting documents.
 * Excludes trashed notes, synthetic graph views, and standalone .canvas mindmaps.
 */
export function isMarkdownJottingDoc(doc: JotDocument | null | undefined): doc is JotDocument {
  if (!doc || !doc.id) return false;
  if (doc.isDeleted || Boolean(doc.deletedAt)) return false;
  if (doc.id === 'view-graph') return false;
  if (doc.type === 'mindmap') return false;
  if (doc.id.endsWith('-mindmap')) return false;
  const trimmedTitle = (doc.title || '').trim().toLowerCase();
  if (trimmedTitle.endsWith('.canvas')) return false;
  if (
    Array.isArray(doc.blocks) &&
    doc.blocks.length > 0 &&
    doc.blocks.every((b) => b.type === 'mindmap')
  ) {
    return false;
  }
  return true;
}

/**
 * Normalizes a wikilink target, markdown filename, or document title into a canonical lookup key.
 * Handles [[Note|Alias]], [[Note#Heading]], [[Note.md]], and URL-encoded ./Note%20Title.md.
 */
export function normalizeJottingLookupKey(raw: string): string {
  if (!raw) return '';
  let cleaned = raw.trim();
  if (cleaned.startsWith('!')) {
    cleaned = cleaned.slice(1).trim();
  }
  // Ignore internal block-reference syntax like [[ref:block-123|label]]
  if (/^ref:/i.test(cleaned)) return '';

  // Strip |alias and #heading anchor
  const pipeIdx = cleaned.indexOf('|');
  if (pipeIdx !== -1) cleaned = cleaned.slice(0, pipeIdx);
  const hashIdx = cleaned.indexOf('#');
  if (hashIdx !== -1) cleaned = cleaned.slice(0, hashIdx);

  // Safe URL decode for markdown relative links
  try {
    cleaned = decodeURIComponent(cleaned);
  } catch {
    // keep raw string if malformed percent-encoding
  }

  // Strip leading ./ or folder prefix if present in relative markdown links
  const lastSlash = cleaned.lastIndexOf('/');
  if (lastSlash !== -1) {
    cleaned = cleaned.slice(lastSlash + 1);
  }

  // Strip trailing .md extension
  cleaned = cleaned.replace(/\.md$/i, '').trim();
  return cleaned.replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Extracts all [[Document Title]] and ![[Document Title]] matches from raw text.
 */
export function extractWikilinks(text: string): WikilinkMatch[] {
  if (!text) return [];
  const regex = /\[\[([^\]]+)\]\]/g;
  const matches: WikilinkMatch[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const inner = match[1]?.trim();
    if (!inner || /^ref:/i.test(inner)) continue;
    const targetTitle = inner.split('|')[0].split('#')[0].trim();
    if (targetTitle) {
      matches.push({
        raw: match[0],
        targetTitle,
      });
    }
  }
  return matches;
}

/**
 * Extracts local Markdown (.md) file links like [label](Other Note.md) or [label](./Other%20Note.md#sec).
 * Ignores external URLs (http://, https://, mailto:, etc.).
 */
export function extractMarkdownFileLinks(text: string): WikilinkMatch[] {
  if (!text) return [];
  const regex = /\[[^\]]*\]\(([^)\s]+(?:\s[^)]*)?)\)/g;
  const matches: WikilinkMatch[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const rawHref = (match[1] || '').trim().replace(/^<|>$/g, '');
    if (!rawHref) continue;
    if (/^(https?:|mailto:|tel:|data:|javascript:|#)/i.test(rawHref)) continue;
    const withoutAnchor = rawHref.split('#')[0].trim();
    if (!/\.md$/i.test(withoutAnchor)) continue;
    matches.push({
      raw: match[0],
      targetTitle: withoutAnchor,
    });
  }
  return matches;
}

/**
 * Extracts all ((block-id)) transclusion matches from raw text.
 */
export function extractTransclusions(text: string): TransclusionMatch[] {
  if (!text) return [];
  const regex = /\(\((.*?)\)\)/g;
  const matches: TransclusionMatch[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (match[1] && match[1].trim()) {
      matches.push({
        raw: match[0],
        blockId: match[1].trim(),
      });
    }
  }
  return matches;
}

/**
 * Collects all text segments in a document that may contain markdown links or wikilinks.
 */
export function extractDocumentTextSegments(
  doc: JotDocument
): Array<{ blockId?: string; text: string }> {
  const segments: Array<{ blockId?: string; text: string }> = [];

  (doc.blocks || []).forEach((block) => {
    const blockTexts: string[] = [];
    if (block.content) blockTexts.push(block.content);
    if (block.customSummary) blockTexts.push(block.customSummary);
    if (block.caption) blockTexts.push(block.caption);
    if (block.equationLatex) blockTexts.push(block.equationLatex);
    if (block.diagramCode) blockTexts.push(block.diagramCode);

    if (Array.isArray(block.questionItems)) {
      block.questionItems.forEach((item) => {
        if (item.question) blockTexts.push(item.question);
        if (item.subtitle) blockTexts.push(item.subtitle);
        if (item.answer) blockTexts.push(item.answer);
        if (item.moreDetails) blockTexts.push(item.moreDetails);
      });
    }

    if (block.tableData) {
      if (block.tableData.caption) blockTexts.push(block.tableData.caption);
      (block.tableData.headers || []).forEach((h) => h && blockTexts.push(h));
      (block.tableData.rows || []).forEach((row) =>
        (row || []).forEach((cell) => cell && blockTexts.push(cell))
      );
    }

    if (blockTexts.length > 0) {
      segments.push({ blockId: block.id, text: blockTexts.join('\n') });
    }
  });

  (doc.notepads || []).forEach((pad) => {
    if (pad.content) {
      segments.push({ blockId: pad.anchorBlockId, text: pad.content });
    }
  });

  return segments;
}

/**
 * Computes all incoming backlinks for a target .md jotting across all .md jottings.
 */
export function computeBacklinks(
  targetDocTitle: string,
  targetDocId: string,
  allDocs: JotDocument[]
): DocumentBacklink[] {
  const backlinks: DocumentBacklink[] = [];
  const targetKey = normalizeJottingLookupKey(targetDocTitle);
  if (!targetKey) return backlinks;

  const targetDoc = allDocs.find((d) => d.id === targetDocId);
  const targetSlugKey = targetDoc?.shareSlug
    ? normalizeJottingLookupKey(targetDoc.shareSlug)
    : '';

  allDocs.filter(isMarkdownJottingDoc).forEach((doc) => {
    if (doc.id === targetDocId) return;

    const segments = extractDocumentTextSegments(doc);
    segments.forEach(({ blockId, text }) => {
      const candidates = [...extractWikilinks(text), ...extractMarkdownFileLinks(text)];
      const matchedLink = candidates.find((l) => {
        const key = normalizeJottingLookupKey(l.targetTitle);
        return key === targetKey || (targetSlugKey && key === targetSlugKey);
      });

      if (matchedLink) {
        const idx = text.toLowerCase().indexOf(matchedLink.raw.toLowerCase());
        const start = Math.max(0, idx - 35);
        const end = Math.min(text.length, (idx >= 0 ? idx : 0) + matchedLink.raw.length + 45);
        const snippet = `"...${text.substring(start, end).replace(/\s+/g, ' ').trim()}..."`;

        backlinks.push({
          sourceDocId: doc.id,
          sourceDocTitle: doc.title || 'Untitled Note',
          sourceBlockId: blockId,
          snippet,
        });
      }
    });
  });

  return backlinks;
}

/**
 * Finds source block anywhere in all documents for transclusion live sync.
 */
export function findSourceBlockByTransclusion(
  blockId: string,
  allDocs: JotDocument[]
): { sourceBlock?: ContentBlock; sourceDoc?: JotDocument } {
  for (const doc of allDocs) {
    const found = (doc.blocks || []).find((b) => b.id === blockId);
    if (found) {
      return { sourceBlock: found, sourceDoc: doc };
    }
  }
  return {};
}

export interface JottingsBacklinkGraphResult {
  jottings: JotDocument[];
  nodes: GraphNode[];
  edges: GraphEdge[];
  incomingByDocId: Record<string, string[]>;
  outgoingByDocId: Record<string, string[]>;
}

/**
 * Builds a pure Markdown (.md) Jottings-only backlinks graph.
 * - Nodes: ONLY active .md jotting files (no tags, no unresolved concepts, no external links, no .canvas mindmaps).
 * - Edges: ONLY real backlinks between existing .md jotting files ([[Wikilinks]] and relative .md links).
 */
export function buildJottingsBacklinkGraph(
  allDocs: JotDocument[],
  activeDocId?: string
): JottingsBacklinkGraphResult {
  const jottings = (allDocs || []).filter(isMarkdownJottingDoc);
  if (jottings.length === 0) {
    return {
      jottings: [],
      nodes: [],
      edges: [],
      incomingByDocId: {},
      outgoingByDocId: {},
    };
  }

  // Canonical lookup map from normalized title / slug / id -> JotDocument
  const lookupMap = new Map<string, JotDocument>();
  jottings.forEach((doc) => {
    const titleKey = normalizeJottingLookupKey(doc.title || '');
    if (titleKey && !lookupMap.has(titleKey)) {
      lookupMap.set(titleKey, doc);
    }
    if (doc.shareSlug) {
      const slugKey = normalizeJottingLookupKey(doc.shareSlug);
      if (slugKey && !lookupMap.has(slugKey)) {
        lookupMap.set(slugKey, doc);
      }
    }
  });

  const activeDoc = jottings.find((d) => d.id === activeDocId) || jottings[0];
  const activeResolvedId = activeDoc?.id || '';

  const nodes: GraphNode[] = jottings.map((doc) => {
    const isActive = doc.id === activeResolvedId;
    return {
      id: `doc-${doc.id}`,
      label: (doc.title || 'Untitled Note').replace(/\.md$/i, ''),
      type: isActive ? 'parent' : 'document',
      docId: doc.id,
      color: isActive ? '#a855f7' : '#6366f1',
      glowColor: isActive ? '#8b5cf6' : '#4f46e5',
      radius: isActive ? 16 : 11,
      isParent: isActive,
    };
  });

  const incomingSetByDoc = new Map<string, Set<string>>();
  const outgoingSetByDoc = new Map<string, Set<string>>();
  jottings.forEach((d) => {
    incomingSetByDoc.set(d.id, new Set());
    outgoingSetByDoc.set(d.id, new Set());
  });

  // Track directed links first so we can merge mutual links into clean single edges
  const directedPairs = new Set<string>();
  const undirectedEdgesMap = new Map<string, GraphEdge>();

  jottings.forEach((sourceDoc) => {
    const segments = extractDocumentTextSegments(sourceDoc);
    segments.forEach(({ text }) => {
      const links = [...extractWikilinks(text), ...extractMarkdownFileLinks(text)];
      links.forEach((link) => {
        const key = normalizeJottingLookupKey(link.targetTitle);
        if (!key) return;
        const targetDoc = lookupMap.get(key);
        if (!targetDoc || targetDoc.id === sourceDoc.id) return;

        outgoingSetByDoc.get(sourceDoc.id)?.add(targetDoc.id);
        incomingSetByDoc.get(targetDoc.id)?.add(sourceDoc.id);
        directedPairs.add(`${sourceDoc.id}->${targetDoc.id}`);

        const sortedPair = [sourceDoc.id, targetDoc.id].sort();
        const pairKey = `${sortedPair[0]}<->${sortedPair[1]}`;
        const existingEdge = undirectedEdgesMap.get(pairKey);

        if (existingEdge) {
          const isMutual =
            directedPairs.has(`${sourceDoc.id}->${targetDoc.id}`) &&
            directedPairs.has(`${targetDoc.id}->${sourceDoc.id}`);
          existingEdge.isMutual = isMutual;
          existingEdge.weight = isMutual ? 2 : 1;
        } else {
          undirectedEdgesMap.set(pairKey, {
            id: `backlink-${pairKey}`,
            source: `doc-${sourceDoc.id}`,
            target: `doc-${targetDoc.id}`,
            sourceDocId: sourceDoc.id,
            targetDocId: targetDoc.id,
            label: 'backlink',
            weight: 1,
            isMutual: false,
          });
        }
      });
    });
  });

  const incomingByDocId: Record<string, string[]> = {};
  const outgoingByDocId: Record<string, string[]> = {};
  jottings.forEach((d) => {
    incomingByDocId[d.id] = Array.from(incomingSetByDoc.get(d.id) || []);
    outgoingByDocId[d.id] = Array.from(outgoingSetByDoc.get(d.id) || []);
  });

  return {
    jottings,
    nodes,
    edges: Array.from(undirectedEdgesMap.values()),
    incomingByDocId,
    outgoingByDocId,
  };
}

/**
 * Generates nodes and edges for the Interactive Force Knowledge Graph.
 * Strictly returns .md jottings and their backlinks only (no tags or extra links).
 */
export function generateKnowledgeGraphData(
  allDocs: JotDocument[],
  activeDocId?: string
): {
  nodes: GraphNode[];
  edges: GraphEdge[];
} {
  const { nodes, edges } = buildJottingsBacklinkGraph(allDocs, activeDocId);
  return { nodes, edges };
}
