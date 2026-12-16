import { JotDocument, ContentBlock } from '../types';
import type { FileTreeNode } from '../components/RealtimeFileExplorer';

export interface SearchHit {
  id: string;
  kind: 'document' | 'reference-file';
  title: string;
  subtitle: string;
  snippet: string;
  score: number;
  workspaceId?: string;
  docId?: string;
  blockId?: string;
  fileNode?: FileTreeNode;
  tags?: string[];
  updatedAt?: string;
}

interface IndexedEntry {
  id: string;
  kind: 'document' | 'reference-file';
  title: string;
  titleLower: string;
  tagsLower: string[];
  body: string;
  bodyLower: string;
  workspaceId?: string;
  docId?: string;
  topBlockId?: string;
  fileNode?: FileTreeNode;
  tags?: string[];
  updatedAt?: string;
}

function tokenizeQuery(text: string): string[] {
  return String(text || '')
    .toLowerCase()
    .split(/[^a-z0-9_.\-+#]+/i)
    .map((t) => t.trim())
    .filter((t) => t.length >= 1);
}

function extractBlockSearchText(block: ContentBlock): string {
  const parts: string[] = [];
  if (block.content) parts.push(block.content);
  if (block.bannerTitle) parts.push(block.bannerTitle);
  if (block.customSummary) parts.push(block.customSummary);
  if (block.caption) parts.push(block.caption);
  if (block.equationLatex) parts.push(block.equationLatex);
  if (block.equationSolution) parts.push(block.equationSolution);
  if (block.interactiveTitle) parts.push(block.interactiveTitle);
  if (block.interactiveHtml) parts.push(block.interactiveHtml.replace(/<[^>]+>/g, ' '));
  if (block.tableData) {
    if (Array.isArray(block.tableData.headers)) parts.push(block.tableData.headers.join(' '));
    if (Array.isArray(block.tableData.rows)) {
      parts.push(block.tableData.rows.map((r) => (Array.isArray(r) ? r.join(' ') : '')).join(' '));
    }
  }
  if (Array.isArray(block.questionItems)) {
    for (const q of block.questionItems) {
      if (q.question) parts.push(q.question);
      if (q.answer) parts.push(q.answer);
      if (q.moreDetails) parts.push(q.moreDetails);
    }
  }
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

function buildSnippet(body: string, tokens: string[], maxLen = 140): string {
  if (!body) return '';
  const lower = body.toLowerCase();
  let bestPos = -1;
  for (const tok of tokens) {
    const idx = lower.indexOf(tok);
    if (idx !== -1 && (bestPos === -1 || idx < bestPos)) {
      bestPos = idx;
    }
  }
  if (bestPos === -1) {
    return body.length > maxLen ? `${body.slice(0, maxLen)}…` : body;
  }
  const start = Math.max(0, bestPos - 42);
  const end = Math.min(body.length, start + maxLen);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < body.length ? '…' : '';
  return `${prefix}${body.slice(start, end).trim()}${suffix}`;
}

/**
 * Inverted-token client full-text search index across all workspace documents,
 * blocks, tags, and uploaded reference files.
 */
export class WorkspaceSearchIndex {
  private entries = new Map<string, IndexedEntry>();
  private inverted = new Map<string, Set<string>>();

  clear(): void {
    this.entries.clear();
    this.inverted.clear();
  }

  private addToken(token: string, entryId: string): void {
    // Index prefixes down to 2 chars for fast autocomplete/prefix lookup
    const maxPrefix = Math.min(token.length, 16);
    for (let len = Math.min(2, token.length); len <= maxPrefix; len++) {
      const prefix = token.slice(0, len);
      let bucket = this.inverted.get(prefix);
      if (!bucket) {
        bucket = new Set();
        this.inverted.set(prefix, bucket);
      }
      bucket.add(entryId);
    }
  }

  rebuild(documents: JotDocument[], fileNodes: FileTreeNode[] = []): void {
    this.clear();

    for (const doc of documents) {
      if (!doc || doc.isDeleted) continue;
      const blockTexts: string[] = [];
      let firstMatchedBlockId: string | undefined;
      for (const b of doc.blocks || []) {
        if (!firstMatchedBlockId) firstMatchedBlockId = b.id;
        const txt = extractBlockSearchText(b);
        if (txt) blockTexts.push(txt);
      }
      const body = blockTexts.join(' · ');
      const title = doc.title || 'Untitled Jotting';
      const tags = Array.isArray(doc.tags) ? doc.tags : [];
      const entry: IndexedEntry = {
        id: `doc:${doc.id}`,
        kind: 'document',
        title,
        titleLower: title.toLowerCase(),
        tagsLower: tags.map((t) => t.toLowerCase()),
        body,
        bodyLower: body.toLowerCase(),
        workspaceId: doc.workspaceId,
        docId: doc.id,
        topBlockId: firstMatchedBlockId,
        tags,
        updatedAt: doc.updatedAt,
      };
      this.entries.set(entry.id, entry);

      const allTokens = new Set([
        ...tokenizeQuery(title),
        ...tokenizeQuery(tags.join(' ')),
        ...tokenizeQuery(body.slice(0, 24000)),
      ]);
      allTokens.forEach((tok) => this.addToken(tok, entry.id));
    }

    for (const node of fileNodes) {
      if (!node || node.type !== 'file') continue;
      const rawContent = typeof node.content === 'string' ? node.content.slice(0, 24000) : '';
      const meta = [node.language, node.mimeType, node.size].filter(Boolean).join(' ');
      const body = `${meta} ${rawContent}`.trim();
      const entry: IndexedEntry = {
        id: `file:${node.id}`,
        kind: 'reference-file',
        title: node.name,
        titleLower: node.name.toLowerCase(),
        tagsLower: node.language ? [node.language.toLowerCase()] : [],
        body,
        bodyLower: body.toLowerCase(),
        workspaceId: node.workspaceId,
        fileNode: node,
        updatedAt: node.updatedAt,
      };
      this.entries.set(entry.id, entry);

      const allTokens = new Set([
        ...tokenizeQuery(node.name),
        ...tokenizeQuery(body),
      ]);
      allTokens.forEach((tok) => this.addToken(tok, entry.id));
    }
  }

  search(
    query: string,
    options?: { workspaceId?: string; limit?: number; includeReferenceFiles?: boolean }
  ): SearchHit[] {
    const cleanQuery = String(query || '').trim().toLowerCase();
    const limit = options?.limit ?? 25;
    const includeRefs = options?.includeReferenceFiles ?? true;

    if (!cleanQuery) return [];
    const tokens = tokenizeQuery(cleanQuery);
    if (tokens.length === 0) return [];

    // Intersect candidate sets across query tokens using inverted prefix index
    let candidateIds: Set<string> | null = null;
    for (const tok of tokens) {
      const lookupKey = tok.length > 16 ? tok.slice(0, 16) : tok;
      const bucket = this.inverted.get(lookupKey);
      if (!bucket) {
        candidateIds = new Set();
        break;
      }
      if (candidateIds === null) {
        candidateIds = new Set(bucket);
      } else {
        const next = new Set<string>();
        candidateIds.forEach((id) => {
          if (bucket.has(id)) next.add(id);
        });
        candidateIds = next;
      }
    }

    const hits: SearchHit[] = [];
    const idsToCheck = candidateIds && candidateIds.size > 0 ? Array.from(candidateIds) : Array.from(this.entries.keys());

    for (const entryId of idsToCheck) {
      const entry = this.entries.get(entryId);
      if (!entry) continue;
      if (!includeRefs && entry.kind === 'reference-file') continue;
      if (options?.workspaceId && entry.workspaceId && entry.workspaceId !== options.workspaceId) continue;

      let score = 0;
      let matchedAll = true;

      if (entry.titleLower === cleanQuery) score += 120;
      else if (entry.titleLower.startsWith(cleanQuery)) score += 80;
      else if (entry.titleLower.includes(cleanQuery)) score += 55;

      if (entry.tagsLower.some((t) => t === cleanQuery)) score += 60;
      else if (entry.tagsLower.some((t) => t.includes(cleanQuery))) score += 35;

      if (entry.bodyLower.includes(cleanQuery)) score += 30;

      for (const tok of tokens) {
        const inTitle = entry.titleLower.includes(tok);
        const inTag = entry.tagsLower.some((t) => t.includes(tok));
        const inBody = entry.bodyLower.includes(tok);
        if (!inTitle && !inTag && !inBody) {
          matchedAll = false;
          break;
        }
        if (inTitle) score += 24;
        if (inTag) score += 16;
        if (inBody) score += 8;
      }

      if (!matchedAll || score === 0) continue;

      hits.push({
        id: entry.id,
        kind: entry.kind,
        title: entry.title,
        subtitle:
          entry.kind === 'document'
            ? entry.tags?.slice(0, 3).join(' · ') || 'Document'
            : entry.fileNode?.mimeType || entry.fileNode?.language || 'Reference File',
        snippet: buildSnippet(entry.body || entry.title, tokens),
        score,
        workspaceId: entry.workspaceId,
        docId: entry.docId,
        blockId: entry.topBlockId,
        fileNode: entry.fileNode,
        tags: entry.tags,
        updatedAt: entry.updatedAt,
      });
    }

    hits.sort((a, b) => b.score - a.score);
    return hits.slice(0, limit);
  }
}

export const workspaceSearchIndex = new WorkspaceSearchIndex();
