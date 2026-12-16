import { ContentBlock, Flashcard, JotDocument, UnisonUser, Workspace } from '../types';

export interface WorkspaceContextInput {
  currentDocument?: JotDocument;
  allDocs?: JotDocument[];
  workspaces?: Workspace[];
  activeWorkspaceId?: string;
  flashcards?: Flashcard[];
  user?: UnisonUser | null;
  scope?: 'workspace' | 'document';
  userQuery?: string;
}

function serializeBlockForAi(block: ContentBlock, idx: number): string {
  const num = idx + 1;
  switch (block.type) {
    case 'heading': {
      const prefix = '#'.repeat(block.headingLevel || 1);
      return `[Block ${num} | heading | id=${block.id}]: ${prefix} ${block.content || ''}`;
    }
    case 'code': {
      const lang = block.language || 'text';
      const out = block.executionResult?.stdout || block.output || '';
      const err = block.executionResult?.stderr || '';
      return `[Block ${num} | code (${lang}) | id=${block.id}]:\n\`\`\`${lang}\n${block.content || ''}\n\`\`\`${
        out ? `\nExecution stdout:\n${out.slice(0, 600)}` : ''
      }${err ? `\nExecution stderr:\n${err.slice(0, 400)}` : ''}`;
    }
    case 'latex':
    case 'equationSolver': {
      return `[Block ${num} | ${block.type} | id=${block.id}]: $$${block.equationLatex || block.content || ''}$$`;
    }
    case 'table': {
      if (block.tableData?.rows?.length) {
        const headers = block.tableData.headers || [];
        const headerLine = headers.length ? `| ${headers.join(' | ')} |\n| ${headers.map(() => '---').join(' | ')} |` : '';
        const rowLines = block.tableData.rows.slice(0, 40).map((r) => `| ${(r || []).join(' | ')} |`).join('\n');
        return `[Block ${num} | table | id=${block.id}]:\n${headerLine ? headerLine + '\n' : ''}${rowLines}`;
      }
      return `[Block ${num} | table | id=${block.id}]: ${block.content || ''}`;
    }
    case 'question': {
      const items = (block.questionItems || []).map(
        (q, qi) =>
          `  Q${qi + 1}: ${q.question}${q.subtitle ? ` (${q.subtitle})` : ''}\n  A${qi + 1}: ${q.answer}${
            q.moreDetails ? `\n  Details: ${q.moreDetails}` : ''
          }`
      );
      return `[Block ${num} | question_accordion | id=${block.id}]:\n${items.join('\n') || block.content || ''}`;
    }
    case 'diagram': {
      return `[Block ${num} | diagram (${block.diagramType || 'mermaid'}) | id=${block.id}]:\n\`\`\`mermaid\n${block.diagramCode || block.content || ''}\n\`\`\``;
    }
    case 'interactive': {
      const title = block.interactiveTitle || block.content || 'Preview Block';
      return `[Block ${num} | Preview Block | id=${block.id}]: ${title}`;
    }
    case 'mindmap': {
      const rootText = block.mindmapData?.text || block.content || 'Mind Map';
      return `[Block ${num} | mindmap | id=${block.id}]: Root="${rootText}" JSON=${JSON.stringify(block.mindmapData || {}).slice(0, 1200)}`;
    }
    case 'banner': {
      return `[Block ${num} | banner | id=${block.id}]: ${block.bannerTitle || ''} — ${block.customSummary || block.content || ''}`;
    }
    case 'image': {
      return `[Block ${num} | image | id=${block.id}]: caption="${block.caption || ''}" url="${(block.imageUrl || '').slice(0, 140)}"`;
    }
    case 'todo': {
      return `[Block ${num} | todo (${block.checked ? 'done' : 'open'}) | id=${block.id}]: ${block.content || ''}`;
    }
    case 'callout':
    case 'quote': {
      return `[Block ${num} | ${block.type} (${block.calloutType || ''}) | id=${block.id}]: ${block.content || ''}`;
    }
    default: {
      return `[Block ${num} | ${block.type} | id=${block.id}]: ${block.content || ''}`;
    }
  }
}

function scoreDocRelevance(doc: JotDocument, query: string): number {
  const words = query
    .toLowerCase()
    .split(/[^a-z0-9_+#]+/)
    .filter((w) => w.length >= 3);
  if (words.length === 0) return 0;

  const titleLower = (doc.title || '').toLowerCase();
  const tagsLower = (doc.tags || []).join(' ').toLowerCase();
  const bodyText = (doc.blocks || [])
    .map((b) =>
      [
        b.content,
        b.bannerTitle,
        ...(b.questionItems || []).map((q) => `${q.question} ${q.answer}`),
      ]
        .filter(Boolean)
        .join(' ')
    )
    .join(' ')
    .toLowerCase();

  let score = 0;
  for (const w of words) {
    if (titleLower.includes(w)) score += 6;
    if (tagsLower.includes(w)) score += 4;
    if (bodyText.includes(w)) score += 2;
  }
  return score;
}

export function buildFullWorkspaceContext(input: WorkspaceContextInput): string {
  const {
    currentDocument,
    allDocs = [],
    workspaces = [],
    activeWorkspaceId,
    flashcards = [],
    user,
    scope = 'workspace',
    userQuery = '',
  } = input;

  const sections: string[] = [];

  if (user) {
    sections.push(
      `=== USER SESSION ===\nName: ${user.name || 'User'}\nEmail: ${user.email || 'unknown'}\nUnison ID: ${user.unisonId || ''}`
    );
  }

  if (currentDocument) {
    const activeBlocks = (currentDocument.blocks || []).map(serializeBlockForAi).join('\n\n');
    const notepads = (currentDocument.notepads || [])
      .map((p, idx) => `- Sticky Note #${idx + 1}: ${p.content}`)
      .join('\n');
    const props = (currentDocument.properties || [])
      .map((p) => `- ${p.key}: ${Array.isArray(p.value) ? p.value.join(', ') : String(p.value ?? '')}`)
      .join('\n');

    sections.push(
      `=== ACTIVE JOTTING DOCUMENT ===
ID: ${currentDocument.id}
Title: ${currentDocument.title}
Workspace ID: ${currentDocument.workspaceId || activeWorkspaceId || 'default'}
Tags: ${(currentDocument.tags || []).join(', ') || 'None'}
Updated At: ${currentDocument.updatedAt}
${props ? `Properties:\n${props}\n` : ''}${notepads ? `Sticky Notepads:\n${notepads}\n` : ''}
Document Blocks (${currentDocument.blocks?.length || 0} total):
${activeBlocks || '(Empty document)'}
=== END ACTIVE DOCUMENT ===`
    );
  }

  if (scope === 'workspace') {
    if (workspaces.length > 0) {
      const wsSummary = workspaces
        .map((w) => `- Workspace "${w.name}" (id=${w.id}, docs=${allDocs.filter((d) => d.workspaceId === w.id).length})`)
        .join('\n');
      sections.push(`=== ALL WORKSPACES (${workspaces.length}) ===\n${wsSummary}`);
    }

    if (allDocs.length > 0) {
      const docIndex = allDocs
        .slice(0, 80)
        .map((d) => {
          const headings = (d.blocks || [])
            .filter((b) => b.type === 'heading')
            .map((b) => b.content)
            .filter(Boolean)
            .slice(0, 6)
            .join(' | ');
          const preview = (d.blocks || [])
            .map((b) => b.content || b.bannerTitle || '')
            .filter(Boolean)
            .join(' ')
            .replace(/\s+/g, ' ')
            .slice(0, 180);
          return `- "${d.title}" [id=${d.id}, workspace=${d.workspaceId || 'none'}, tags=${(d.tags || []).join(',') || 'none'}]${
            headings ? ` Headings: ${headings}` : ''
          }${preview ? ` Preview: ${preview}` : ''}`;
        })
        .join('\n');
      sections.push(`=== WORKSPACE DOCUMENT INDEX (${allDocs.length} documents) ===\n${docIndex}`);

      // Cross-document full excerpts matching current query (or most recently updated docs)
      const otherDocs = allDocs.filter((d) => d.id !== currentDocument?.id);
      const ranked = otherDocs
        .map((d) => ({ doc: d, score: userQuery ? scoreDocRelevance(d, userQuery) : 0 }))
        .sort((a, b) => {
          if (b.score !== a.score) return b.score - a.score;
          return new Date(b.doc.updatedAt || 0).getTime() - new Date(a.doc.updatedAt || 0).getTime();
        })
        .slice(0, 5);

      if (ranked.length > 0) {
        const excerptText = ranked
          .map(({ doc, score }) => {
            const snippet = (doc.blocks || [])
              .slice(0, 12)
              .map(serializeBlockForAi)
              .join('\n')
              .slice(0, 1600);
            return `--- Related/Recent Note: "${doc.title}" (id=${doc.id}, relevance=${score}) ---\n${snippet}`;
          })
          .join('\n\n');
        sections.push(`=== RELEVANT CROSS-DOCUMENT CONTENT ===\n${excerptText}`);
      }
    }

    if (flashcards.length > 0) {
      const fcSummary = flashcards
        .slice(0, 25)
        .map((f) => `- [${f.topic || 'General'}] Q: ${f.question} | A: ${f.answer}`)
        .join('\n');
      sections.push(`=== USER FLASHCARDS (${flashcards.length} total) ===\n${fcSummary}`);
    }
  }

  return sections.join('\n\n');
}
