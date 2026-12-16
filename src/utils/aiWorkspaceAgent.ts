import { Attachment, BlockType, CodeLanguage, ContentBlock, Flashcard, JotDocument, Workspace } from '../types';
import { importMarkdownToDocument } from './markdownUtils';
import { validateAndSanitizeDocument } from './dataIntegrity';

export type WorkspaceToolActionType =
  | 'list_documents'
  | 'read_document'
  | 'search_workspace'
  | 'list_flashcards'
  | 'create_document'
  | 'rename_document'
  | 'insert_blocks'
  | 'update_block'
  | 'delete_block'
  | 'update_tags'
  | 'create_flashcards';

export interface WorkspaceAgentAction {
  id: string;
  kind: 'read' | 'write';
  type: WorkspaceToolActionType;
  label: string;
  summary: string;
  payload: Record<string, any>;
}

export interface WorkspaceSnapshot {
  currentDocument?: JotDocument;
  allDocs: JotDocument[];
  workspaces: Workspace[];
  activeWorkspaceId?: string;
  attachments?: Attachment[];
  flashcards?: Flashcard[];
}

const READ_TOOL_TYPES = new Set<string>([
  'list_documents',
  'read_document',
  'search_workspace',
  'list_flashcards',
]);

export function resolveWorkspaceDoc(
  docIdOrTitle: string | undefined,
  allDocs: JotDocument[],
  currentDocument?: JotDocument
): JotDocument | undefined {
  const key = (docIdOrTitle || '').trim();
  if (!key || key === 'active' || key === 'current') {
    return currentDocument;
  }
  const byId = allDocs.find((d) => !d.isDeleted && d.id === key);
  if (byId) return byId;

  const lower = key.toLowerCase();
  return (
    allDocs.find((d) => !d.isDeleted && (d.title || '').trim().toLowerCase() === lower) ||
    allDocs.find((d) => !d.isDeleted && (d.title || '').toLowerCase().includes(lower))
  );
}

export function serializeDocBlocksForTool(doc: JotDocument): string {
  const blocksText = (doc.blocks || [])
    .map((b, idx) => {
      const tag = `[${idx + 1}] id="${b.id}" type=${b.type}${
        b.type === 'heading' ? ` h${b.headingLevel || 1}` : ''
      }${b.type === 'code' ? ` lang=${b.language || 'text'}` : ''}`;
      const body =
        b.type === 'latex' || b.type === 'equationSolver'
          ? b.equationLatex || b.content || ''
          : b.type === 'table' && b.tableData
          ? JSON.stringify(b.tableData)
          : b.content || b.bannerTitle || b.customSummary || '';
      return `${tag}\n${body}`;
    })
    .join('\n---\n');

  return [
    `Document: "${doc.title}" (id=${doc.id}, workspaceId=${doc.workspaceId || 'default'})`,
    `Tags: ${(doc.tags || []).join(', ') || 'None'}`,
    `Blocks (${doc.blocks?.length || 0}):`,
    blocksText || '(Empty document)',
  ].join('\n');
}

export function executeWorkspaceReadTool(
  action: WorkspaceAgentAction,
  snapshot: WorkspaceSnapshot
): string {
  const { allDocs, currentDocument, workspaces, attachments = [], flashcards = [] } = snapshot;
  const activeDocs = allDocs.filter((d) => !d.isDeleted);

  switch (action.type) {
    case 'list_documents': {
      const wsFilter = (action.payload.workspaceId || '').trim();
      const filtered = wsFilter
        ? activeDocs.filter((d) => d.workspaceId === wsFilter)
        : activeDocs;
      const wsMap = new Map(workspaces.map((w) => [w.id, w.name]));
      const lines = filtered.slice(0, 100).map(
        (d) =>
          `- "${d.title}" (id=${d.id}, workspace="${wsMap.get(d.workspaceId || '') || d.workspaceId || 'default'}", blocks=${d.blocks?.length || 0}, tags=${(d.tags || []).join(',') || 'none'})`
      );
      const attachmentLines =
        attachments.length > 0
          ? `\nReference Attachments (${attachments.length}):\n` +
            attachments.slice(0, 30).map((a) => `- ${a.name} (${a.type}, id=${a.id})`).join('\n')
          : '';
      return `Workspace Documents (${filtered.length}):\n${lines.join('\n') || '(none)'}${attachmentLines}`;
    }

    case 'read_document': {
      const target = resolveWorkspaceDoc(
        action.payload.docIdOrTitle || action.payload.docId || action.payload.title,
        activeDocs,
        currentDocument
      );
      if (!target) {
        return `Document not found for "${action.payload.docIdOrTitle || action.payload.title || ''}".`;
      }
      return serializeDocBlocksForTool(target);
    }

    case 'search_workspace': {
      const q = String(action.payload.query || '').trim().toLowerCase();
      if (!q) return 'Search query was empty.';
      const terms = q.split(/\s+/).filter(Boolean);
      const hits: string[] = [];

      for (const doc of activeDocs) {
        const titleMatch = (doc.title || '').toLowerCase().includes(q);
        const matchingBlocks: string[] = [];
        for (const b of doc.blocks || []) {
          const text = [b.content, b.bannerTitle, b.customSummary, b.equationLatex]
            .filter(Boolean)
            .join(' ');
          const lower = text.toLowerCase();
          if (terms.every((t) => lower.includes(t)) || lower.includes(q)) {
            matchingBlocks.push(`  • [${b.type} id=${b.id}]: ${text.slice(0, 220)}`);
          }
        }
        if (titleMatch || matchingBlocks.length > 0) {
          hits.push(
            `Note "${doc.title}" (id=${doc.id}):\n${
              matchingBlocks.slice(0, 5).join('\n') || '  • (Matched title)'
            }`
          );
        }
        if (hits.length >= 12) break;
      }

      const fileHits = attachments
        .filter((a) => a.name.toLowerCase().includes(q))
        .slice(0, 6)
        .map((a) => `- Attachment "${a.name}" (${a.type}, id=${a.id})`);

      return (
        [
          hits.length > 0 ? `Matching Notes (${hits.length}):\n${hits.join('\n\n')}` : 'No matching notes found.',
          fileHits.length > 0 ? `Matching Attachments:\n${fileHits.join('\n')}` : '',
        ]
          .filter(Boolean)
          .join('\n\n')
      );
    }

    case 'list_flashcards': {
      const topic = String(action.payload.topic || '').trim().toLowerCase();
      const filtered = topic
        ? flashcards.filter((f) => (f.topic || '').toLowerCase().includes(topic))
        : flashcards;
      if (filtered.length === 0) return 'No flashcards found.';
      return filtered
        .slice(0, 40)
        .map((f, i) => `${i + 1}. [${f.topic || 'General'}] Q: ${f.question} | A: ${f.answer}`)
        .join('\n');
    }

    default:
      return 'Read tool executed.';
  }
}

function summarizeAction(type: WorkspaceToolActionType, payload: Record<string, any>): { label: string; summary: string } {
  switch (type) {
    case 'list_documents':
      return { label: 'List Workspace Notes', summary: 'Inspect notes and files across workspace' };
    case 'read_document':
      return {
        label: `Read "${payload.docIdOrTitle || payload.title || 'Note'}"`,
        summary: 'Load full block contents into assistant context',
      };
    case 'search_workspace':
      return {
        label: `Search "${payload.query || ''}"`,
        summary: 'Full-text query across workspace notes',
      };
    case 'list_flashcards':
      return { label: 'List Flashcards', summary: 'Read study flashcards deck' };
    case 'create_document':
      return {
        label: `Create Note "${payload.title || 'AI Note'}"`,
        summary: `New note (${String(payload.markdown || payload.content || '').length} chars)`,
      };
    case 'rename_document':
      return {
        label: `Rename to "${payload.newTitle || payload.title || 'Untitled'}"`,
        summary: payload.docIdOrTitle ? `Target: ${payload.docIdOrTitle}` : 'Active note',
      };
    case 'insert_blocks': {
      const preview = String(payload.markdown || payload.content || '').trim();
      return {
        label: `Insert into ${payload.docIdOrTitle ? `"${payload.docIdOrTitle}"` : 'Active Note'}`,
        summary: preview.split('\n')[0]?.slice(0, 72) || 'Append formatted blocks',
      };
    }
    case 'update_block':
      return {
        label: `Update Block ${payload.blockId ? `#${String(payload.blockId).slice(0, 10)}` : ''}`,
        summary: String(payload.content || '').slice(0, 72) || 'Edit block text',
      };
    case 'delete_block':
      return {
        label: `Delete Block ${payload.blockId ? `#${String(payload.blockId).slice(0, 10)}` : ''}`,
        summary: payload.docIdOrTitle ? `In "${payload.docIdOrTitle}"` : 'In active note',
      };
    case 'update_tags':
      return {
        label: 'Update Tags',
        summary: Array.isArray(payload.tags) ? payload.tags.join(', ') : String(payload.tags || ''),
      };
    case 'create_flashcards': {
      const count = Array.isArray(payload.cards) ? payload.cards.length : 1;
      return {
        label: `Add ${count} Flashcard${count === 1 ? '' : 's'}`,
        summary: payload.topic ? `Topic: ${payload.topic}` : 'Add to study deck',
      };
    }
    default:
      return { label: 'Workspace Action', summary: 'Apply change to workspace' };
  }
}

export function parseWorkspaceActionsFromResponse(rawText: string): {
  cleanText: string;
  actions: WorkspaceAgentAction[];
} {
  const actions: WorkspaceAgentAction[] = [];
  let cleanText = rawText || '';

  // 1. Parse fenced ```jotting-tool or ```jotting-action JSON blocks
  const fencedRegex = /```(?:jotting-tool|jotting_tool|jotting-action)\s*\n([\s\S]*?)```/gi;
  cleanText = cleanText.replace(fencedRegex, (_, jsonBody: string) => {
    try {
      const parsed = JSON.parse(jsonBody.trim());
      const items = Array.isArray(parsed) ? parsed : [parsed];
      for (const item of items) {
        const rawType = String(item?.action || item?.tool || item?.type || '').trim();
        if (!rawType) continue;
        const normalizedType = normalizeToolActionType(rawType);
        if (!normalizedType) continue;
        const payload = item.args && typeof item.args === 'object' ? item.args : { ...item };
        delete payload.action;
        delete payload.tool;
        const kind = READ_TOOL_TYPES.has(normalizedType) ? 'read' : 'write';
        const { label, summary } = summarizeAction(normalizedType, payload);
        actions.push({
          id: `act-${actions.length}-${Math.random().toString(36).slice(2, 7)}`,
          kind,
          type: normalizedType,
          label: item.label || label,
          summary,
          payload,
        });
      }
      return '';
    } catch {
      return '';
    }
  });

  // 2. Legacy [[ACTION:...|...]] compatibility
  const legacyRegex = /\[\[ACTION:([A-Z_]+)\|([\s\S]*?)\]\]/g;
  cleanText = cleanText.replace(legacyRegex, (_, rawAction: string, rawParams: string) => {
    const payload: Record<string, any> = {};
    let label = '';
    for (const pair of rawParams.split('|')) {
      const eq = pair.indexOf('=');
      if (eq === -1) continue;
      const k = pair.slice(0, eq).trim();
      const v = pair.slice(eq + 1).trim();
      if (k === 'label') label = v;
      else payload[k] = v;
    }
    const mapped = normalizeToolActionType(rawAction.toLowerCase());
    if (mapped) {
      const meta = summarizeAction(mapped, payload);
      actions.push({
        id: `act-${actions.length}-${Math.random().toString(36).slice(2, 7)}`,
        kind: READ_TOOL_TYPES.has(mapped) ? 'read' : 'write',
        type: mapped,
        label: label || meta.label,
        summary: meta.summary,
        payload,
      });
    }
    return '';
  });

  return {
    cleanText: cleanText.replace(/\n{3,}/g, '\n\n').trim(),
    actions,
  };
}

function normalizeToolActionType(raw: string): WorkspaceToolActionType | null {
  switch (raw) {
    case 'list_documents':
    case 'list_notes':
      return 'list_documents';
    case 'read_document':
    case 'read_note':
      return 'read_document';
    case 'search_workspace':
    case 'search_notes':
      return 'search_workspace';
    case 'list_flashcards':
      return 'list_flashcards';
    case 'create_document':
    case 'create_note':
      return 'create_document';
    case 'rename_document':
    case 'update_title':
      return 'rename_document';
    case 'insert_blocks':
    case 'add_markdown':
    case 'add_code':
    case 'add_math':
    case 'insert_text':
      return 'insert_blocks';
    case 'update_block':
    case 'edit_block':
      return 'update_block';
    case 'delete_block':
    case 'remove_block':
      return 'delete_block';
    case 'update_tags':
      return 'update_tags';
    case 'create_flashcards':
    case 'add_flashcards':
      return 'create_flashcards';
    default:
      return null;
  }
}

export function buildWorkspaceAgentSystemInstruction(options: {
  providerName: string;
  agentToolsEnabled: boolean;
  contextScope: 'workspace' | 'document' | 'none';
}): string {
  const toolSpec = options.agentToolsEnabled
    ? `
WORKSPACE READ & EDIT CAPABILITIES:
You can inspect and modify the user's JottingLabs workspace using structured \`\`\`jotting-tool\`\`\` JSON code blocks.
- READ tools (automatically executed and returned to you):
  • {"action":"list_documents"}
  • {"action":"read_document","docIdOrTitle":"<id or exact title>"}
  • {"action":"search_workspace","query":"<keywords>"}
  • {"action":"list_flashcards"}
- WRITE tools (rendered as one-click Apply cards or auto-applied when Auto-Edit is active):
  • {"action":"insert_blocks","docIdOrTitle":"active","position":"end","markdown":"<markdown content>"}
  • {"action":"update_block","docIdOrTitle":"active","blockId":"<exact block id>","content":"<updated content>","blockType":"paragraph"}
  • {"action":"delete_block","docIdOrTitle":"active","blockId":"<exact block id>"}
  • {"action":"create_document","title":"<Note Title>","tags":["tag"],"markdown":"<full markdown>"}
  • {"action":"rename_document","docIdOrTitle":"active","newTitle":"<New Title>"}
  • {"action":"update_tags","docIdOrTitle":"active","tags":["tag1","tag2"]}
  • {"action":"create_flashcards","topic":"<Topic>","cards":[{"question":"...","answer":"..."}]}

RULES FOR WORKSPACE TOOLS:
1. Only cite facts or block IDs actually observed in the workspace context or returned by a read tool.
2. When you need full blocks of a non-active note, emit a read_document \`\`\`jotting-tool\`\`\` block first and wait for the returned workspace data.
3. When the user asks to edit, append, refactor, or create notes in the workspace, emit the appropriate write \`\`\`jotting-tool\`\`\` block alongside a brief explanation.`
    : '';

  return [
    `You are ${options.providerName}, an engineering, scientific, and knowledge assistant inside JottingLabs.`,
    `Context scope: ${options.contextScope}.`,
    `Formatting guidelines:
- Use crisp Markdown headings, concise bullet points, and GFM tables for comparisons.
- Use KaTeX math ($...$ inline, $$...$$ display) and fenced syntax-highlighted code blocks (\`\`\`python, \`\`\`ts, \`\`\`cpp, etc.).
- When citing another note in the workspace, write [[Exact Note Title]] cleanly without wrapping it in inline backticks.`,
    toolSpec,
  ]
    .filter(Boolean)
    .join('\n\n');
}

export interface WorkspaceMutationResult {
  applied: boolean;
  message: string;
  documents: JotDocument[];
  workspaces: Workspace[];
  activeDocumentId?: string;
  flashcards: Flashcard[];
  mutatedDoc?: JotDocument;
  createdFlashcards?: Flashcard[];
}

function makeFreshBlockId(docId: string, index: number): string {
  return `blk-${docId.slice(-6)}-${Date.now().toString(36)}-${index}-${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Pure, immutable workspace document mutation executor for write actions.
 * Handles `create_document`, `rename_document`, `insert_blocks`, `update_block`,
 * `delete_block`, `update_tags`, and `create_flashcards` with data-integrity validation.
 */
export function applyWorkspaceWriteAction(
  snapshot: WorkspaceSnapshot,
  action: WorkspaceAgentAction
): WorkspaceMutationResult {
  const nowIso = new Date().toISOString();
  const baseDocs = [...(snapshot.allDocs || [])];
  const baseWorkspaces = [...(snapshot.workspaces || [])];
  const baseFlashcards = [...(snapshot.flashcards || [])];
  const activeDocId = snapshot.currentDocument?.id;

  const unchanged = (message: string): WorkspaceMutationResult => ({
    applied: false,
    message,
    documents: baseDocs,
    workspaces: baseWorkspaces,
    activeDocumentId: activeDocId,
    flashcards: baseFlashcards,
  });

  if (action.kind === 'read') {
    return unchanged('Read actions do not mutate workspace state.');
  }

  switch (action.type) {
    case 'create_document': {
      const title = String(action.payload.title || 'Untitled Note').trim() || 'Untitled Note';
      const rawMarkdown = String(action.payload.markdown || action.payload.content || '');
      const targetWsId =
        String(action.payload.workspaceId || '').trim() ||
        snapshot.activeWorkspaceId ||
        baseWorkspaces[0]?.id ||
        'ws-default';

      const parsed = importMarkdownToDocument(rawMarkdown, `${title}.md`);
      const newDocId = `doc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const tagsInput: string[] = Array.isArray(action.payload.tags)
        ? action.payload.tags.map((t: unknown) => String(t).trim()).filter(Boolean)
        : parsed.tags || ['Jotting'];

      const rekeyedBlocks = (parsed.blocks || []).map((b, idx) => ({
        ...b,
        id: makeFreshBlockId(newDocId, idx),
      }));

      const candidate: JotDocument = {
        ...parsed,
        id: newDocId,
        title,
        workspaceId: targetWsId,
        author: parsed.author || 'Workspace AI',
        tags: tagsInput.length > 0 ? Array.from(new Set(tagsInput)) : ['Jotting'],
        blocks: rekeyedBlocks,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const validated = validateAndSanitizeDocument(candidate);
      if (!validated.valid || !validated.value) {
        return unchanged(validated.errors.join('; ') || 'Created document failed integrity check.');
      }

      const nextDocs = [...baseDocs, validated.value];
      const nextWorkspaces = baseWorkspaces.map((ws) =>
        ws.id === targetWsId
          ? {
              ...ws,
              documentIds: Array.from(new Set([...(ws.documentIds || []), newDocId])),
              updatedAt: nowIso,
            }
          : ws
      );

      return {
        applied: true,
        message: `Created document "${validated.value.title}" (${validated.value.blocks.length} blocks).`,
        documents: nextDocs,
        workspaces: nextWorkspaces,
        activeDocumentId: newDocId,
        flashcards: baseFlashcards,
        mutatedDoc: validated.value,
      };
    }

    case 'rename_document': {
      const target = resolveWorkspaceDoc(
        action.payload.docIdOrTitle || action.payload.docId || action.payload.title,
        baseDocs,
        snapshot.currentDocument
      );
      if (!target) {
        return unchanged('Target document for rename could not be resolved.');
      }
      const newTitle = String(action.payload.newTitle || action.payload.title || '').trim();
      if (!newTitle) {
        return unchanged('New document title cannot be empty.');
      }
      const updatedDoc: JotDocument = {
        ...target,
        title: newTitle,
        updatedAt: nowIso,
      };
      const nextDocs = baseDocs.map((d) => (d.id === target.id ? updatedDoc : d));
      return {
        applied: true,
        message: `Renamed document to "${newTitle}".`,
        documents: nextDocs,
        workspaces: baseWorkspaces,
        activeDocumentId: activeDocId || target.id,
        flashcards: baseFlashcards,
        mutatedDoc: updatedDoc,
      };
    }

    case 'insert_blocks': {
      const target = resolveWorkspaceDoc(
        action.payload.docIdOrTitle || action.payload.docId,
        baseDocs,
        snapshot.currentDocument
      );
      if (!target) {
        return unchanged('Target document for insert_blocks was not found.');
      }
      const rawMarkdown = String(action.payload.markdown || action.payload.content || '').trim();
      if (!rawMarkdown) {
        return unchanged('No markdown or block content provided to insert.');
      }

      const parsed = importMarkdownToDocument(rawMarkdown, `${target.title || 'Note'}.md`);
      const incomingBlocks: ContentBlock[] = (parsed.blocks || [])
        .filter((b) => Boolean(b))
        .map((b, idx) => ({
          ...b,
          id: makeFreshBlockId(target.id, idx),
        }));

      if (incomingBlocks.length === 0) {
        return unchanged('Parsed 0 insertable blocks.');
      }

      const existingBlocks = [...(target.blocks || [])];
      const position = String(action.payload.position || 'end').toLowerCase();
      const anchorId = String(action.payload.anchorBlockId || action.payload.blockId || '').trim();

      let nextBlocks: ContentBlock[];
      if (position === 'top' || position === 'start') {
        nextBlocks = [...incomingBlocks, ...existingBlocks];
      } else if ((position === 'before' || position === 'after') && anchorId) {
        const idx = existingBlocks.findIndex((b) => b.id === anchorId);
        if (idx === -1) {
          nextBlocks = [...existingBlocks, ...incomingBlocks];
        } else {
          const insertAt = position === 'before' ? idx : idx + 1;
          nextBlocks = [
            ...existingBlocks.slice(0, insertAt),
            ...incomingBlocks,
            ...existingBlocks.slice(insertAt),
          ];
        }
      } else {
        // Trim single trailing empty placeholder paragraph when appending to fresh blank doc
        const trimmedExisting =
          existingBlocks.length === 1 &&
          existingBlocks[0].type === 'paragraph' &&
          !(existingBlocks[0].content || '').trim()
            ? []
            : existingBlocks;
        nextBlocks = [...trimmedExisting, ...incomingBlocks];
      }

      const validated = validateAndSanitizeDocument({
        ...target,
        blocks: nextBlocks,
        updatedAt: nowIso,
      });
      if (!validated.valid || !validated.value) {
        return unchanged(validated.errors.join('; ') || 'Updated document failed validation.');
      }

      const nextDocs = baseDocs.map((d) => (d.id === target.id ? validated.value! : d));
      return {
        applied: true,
        message: `Inserted ${incomingBlocks.length} block(s) into "${target.title}".`,
        documents: nextDocs,
        workspaces: baseWorkspaces,
        activeDocumentId: activeDocId || target.id,
        flashcards: baseFlashcards,
        mutatedDoc: validated.value,
      };
    }

    case 'update_block': {
      const target = resolveWorkspaceDoc(
        action.payload.docIdOrTitle || action.payload.docId,
        baseDocs,
        snapshot.currentDocument
      );
      if (!target) {
        return unchanged('Target document for update_block was not found.');
      }
      const blockId = String(action.payload.blockId || '').trim();
      if (!blockId) {
        return unchanged('blockId is required for update_block.');
      }
      const targetBlockIdx = (target.blocks || []).findIndex((b) => b.id === blockId);
      if (targetBlockIdx === -1) {
        return unchanged(`Block "${blockId}" not found in "${target.title}".`);
      }

      const nextBlocks = (target.blocks || []).map((b, idx) => {
        if (idx !== targetBlockIdx) return b;
        const nextType = (action.payload.blockType || action.payload.type || b.type) as BlockType;
        return {
          ...b,
          type: nextType,
          content: action.payload.content !== undefined ? String(action.payload.content) : b.content,
          ...(action.payload.language ? { language: String(action.payload.language) as CodeLanguage } : {}),
          ...(typeof action.payload.headingLevel === 'number' ? { headingLevel: action.payload.headingLevel as 1 | 2 | 3 } : {}),
          ...(action.payload.equationLatex !== undefined ? { equationLatex: String(action.payload.equationLatex) } : {}),
          ...(typeof action.payload.checked === 'boolean'
            ? { checked: action.payload.checked, todoChecked: action.payload.checked }
            : {}),
        };
      });

      const validated = validateAndSanitizeDocument({
        ...target,
        blocks: nextBlocks,
        updatedAt: nowIso,
      });
      if (!validated.valid || !validated.value) {
        return unchanged(validated.errors.join('; ') || 'Block update failed validation.');
      }

      const nextDocs = baseDocs.map((d) => (d.id === target.id ? validated.value! : d));
      return {
        applied: true,
        message: `Updated block #${blockId} in "${target.title}".`,
        documents: nextDocs,
        workspaces: baseWorkspaces,
        activeDocumentId: activeDocId || target.id,
        flashcards: baseFlashcards,
        mutatedDoc: validated.value,
      };
    }

    case 'delete_block': {
      const target = resolveWorkspaceDoc(
        action.payload.docIdOrTitle || action.payload.docId,
        baseDocs,
        snapshot.currentDocument
      );
      if (!target) {
        return unchanged('Target document for delete_block was not found.');
      }
      const blockId = String(action.payload.blockId || '').trim();
      if (!blockId) {
        return unchanged('blockId is required for delete_block.');
      }
      const exists = (target.blocks || []).some((b) => b.id === blockId);
      if (!exists) {
        return unchanged(`Block "${blockId}" not found in "${target.title}".`);
      }

      const remaining = (target.blocks || []).filter((b) => b.id !== blockId);
      const validated = validateAndSanitizeDocument({
        ...target,
        blocks: remaining,
        updatedAt: nowIso,
      });
      if (!validated.valid || !validated.value) {
        return unchanged(validated.errors.join('; ') || 'Block deletion failed validation.');
      }

      const nextDocs = baseDocs.map((d) => (d.id === target.id ? validated.value! : d));
      return {
        applied: true,
        message: `Deleted block #${blockId} from "${target.title}".`,
        documents: nextDocs,
        workspaces: baseWorkspaces,
        activeDocumentId: activeDocId || target.id,
        flashcards: baseFlashcards,
        mutatedDoc: validated.value,
      };
    }

    case 'update_tags': {
      const target = resolveWorkspaceDoc(
        action.payload.docIdOrTitle || action.payload.docId,
        baseDocs,
        snapshot.currentDocument
      );
      if (!target) {
        return unchanged('Target document for update_tags was not found.');
      }
      const rawTags = Array.isArray(action.payload.tags)
        ? action.payload.tags.map((t: unknown) => String(t).trim()).filter(Boolean)
        : String(action.payload.tags || '')
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean);

      const dedupedTags = Array.from(new Set(rawTags));
      const updatedDoc: JotDocument = {
        ...target,
        tags: dedupedTags.length > 0 ? dedupedTags : ['Jotting'],
        updatedAt: nowIso,
      };
      const nextDocs = baseDocs.map((d) => (d.id === target.id ? updatedDoc : d));
      return {
        applied: true,
        message: `Updated tags on "${target.title}" to [${updatedDoc.tags.join(', ')}].`,
        documents: nextDocs,
        workspaces: baseWorkspaces,
        activeDocumentId: activeDocId || target.id,
        flashcards: baseFlashcards,
        mutatedDoc: updatedDoc,
      };
    }

    case 'create_flashcards': {
      const target = resolveWorkspaceDoc(
        action.payload.docIdOrTitle || action.payload.docId,
        baseDocs,
        snapshot.currentDocument
      );
      const rawCards: Array<{ question?: unknown; answer?: unknown; topic?: unknown }> = Array.isArray(
        action.payload.cards
      )
        ? action.payload.cards
        : action.payload.question || action.payload.answer
        ? [{ question: action.payload.question, answer: action.payload.answer }]
        : [];

      const defaultTopic = String(action.payload.topic || target?.title || 'General').trim();
      const created: Flashcard[] = rawCards
        .filter((c) => String(c?.question || '').trim() && String(c?.answer || '').trim())
        .map((c, idx) => ({
          id: `fc-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          question: String(c.question).trim(),
          answer: String(c.answer).trim(),
          topic: String(c.topic || defaultTopic),
          docId: target?.id,
          sourceDocId: target?.id,
          sourceDocTitle: target?.title,
          createdAt: nowIso,
          box: 1,
          repetitions: 0,
          intervalDays: 1,
          easeFactor: 2.5,
          nextReviewAt: nowIso,
        }));

      if (created.length === 0) {
        return unchanged('No valid flashcard question/answer pairs provided.');
      }

      return {
        applied: true,
        message: `Created ${created.length} flashcard(s).`,
        documents: baseDocs,
        workspaces: baseWorkspaces,
        activeDocumentId: activeDocId,
        flashcards: [...baseFlashcards, ...created],
        createdFlashcards: created,
      };
    }

    default:
      return unchanged(`Unsupported write action type "${action.type}".`);
  }
}
