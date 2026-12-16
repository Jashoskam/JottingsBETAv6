import { JotDocument, ContentBlock, BlockType, CalloutType, CodeLanguage, ExecutionResult, WorkspaceNotepad } from '../types';
import {
  normalizeCodeFences,
  mapCodeLanguageToken,
  normalizeMarkdownTables,
  isMarkdownTableRowLine,
  isMarkdownTableSeparatorLine,
  parseMarkdownTable,
} from './clipboardParser';
import { detectCodeLanguage, mapLanguageToBlockCodeLanguage } from './codeLanguageUtils';

/**
 * Serializes a ContentBlock to Markdown representation.
 * Supports standard Markdown format (compatible with Jotting, VS Code, Logseq, Typora)
 * and includes an embedded HTML comment for lossless Jottings block property roundtripping.
 */
export function blockToMarkdown(block: ContentBlock): string {
  let mdText = '';

  switch (block.type) {
    case 'heading': {
      const level = block.headingLevel || 1;
      const prefix = '#'.repeat(level);
      mdText = `${prefix} ${block.content || ''}`;
      break;
    }

    case 'paragraph': {
      mdText = block.content || '';
      break;
    }

    case 'code': {
      const lang = block.language || '';
      const codeFence = `\`\`\`${lang}\n${block.content || ''}\n\`\`\``;
      const execRes = block.executionResult;
      const hasExecOutput = Boolean(
        execRes &&
          (execRes.stdout ||
            execRes.stderr ||
            execRes.exitCode !== undefined ||
            execRes.status === 'success' ||
            execRes.status === 'failed' ||
            execRes.status === 'error')
      );
      const fallbackOutput = !hasExecOutput && block.output ? block.output : '';

      if (hasExecOutput || fallbackOutput) {
        const displayParts: string[] = [];
        if (execRes?.stdout) {
          displayParts.push(execRes.stdout.replace(/\n$/, ''));
        } else if (fallbackOutput) {
          displayParts.push(fallbackOutput.replace(/\n$/, ''));
        }
        if (execRes?.stderr) {
          displayParts.push(`[Diagnostic / stderr]\n${execRes.stderr.replace(/\n$/, '')}`);
        }
        const safeOutputBody = displayParts.join('\n\n') || '(No output produced)';
        const outputFence = safeOutputBody.includes('```') ? '````' : '```';
        const metaPayload = JSON.stringify(
          execRes || {
            stdout: fallbackOutput,
            stderr: '',
            status: 'success',
          }
        );
        mdText = `${codeFence}\n\n${outputFence}output\n${safeOutputBody}\n${outputFence}\n<!-- jottings-code-output: ${metaPayload} -->`;
      } else {
        mdText = codeFence;
      }
      break;
    }

    case 'latex': {
      const latexContent = block.content || block.equationLatex || '';
      mdText = `$$\n${latexContent}\n$$`;
      break;
    }

    case 'equationSolver': {
      const latex = block.equationLatex || block.content || '';
      const solution = block.equationSolution ? `\n> **Solution**: ${block.equationSolution}` : '';
      mdText = `$$\n${latex}\n$$${solution}`;
      break;
    }

    case 'callout': {
      const type = block.calloutType || 'note';
      const lines = (block.content || '').split('\n');
      if (type === 'quote') {
        mdText = lines.map((l) => `> ${l}`).join('\n');
      } else {
        const formattedLines = lines.map((l) => `> ${l}`).join('\n');
        mdText = `> [!${type.toLowerCase()}]\n${formattedLines}`;
      }
      break;
    }

    case 'quote': {
      const lines = (block.content || '').split('\n');
      mdText = lines.map((l) => `> ${l}`).join('\n');
      break;
    }

    case 'image': {
      const caption = block.caption || 'Image';
      const url = block.imageUrl || '';
      mdText = `![${caption}](${url})`;
      break;
    }

    case 'todo': {
      const isDone = block.checked || block.todoChecked;
      mdText = `- [${isDone ? 'x' : ' '}] ${block.content || ''}`;
      break;
    }

    case 'banner': {
      const title = block.bannerTitle || 'Banner';
      const summary = block.customSummary || block.content || '';
      mdText = `> [!abstract] ${title}\n> ${summary}`;
      break;
    }

    case 'table': {
      if (block.tableData && block.tableData.rows) {
        const headers = block.tableData.headers || [];
        const rows = block.tableData.rows || [];
        const colCount = Math.max(headers.length, ...rows.map((r) => r.length));

        const headerRow = '| ' + Array.from({ length: colCount }, (_, i) => headers[i] || `Column ${i + 1}`).join(' | ') + ' |';
        const separatorRow = '| ' + Array.from({ length: colCount }, () => '---').join(' | ') + ' |';
        const dataRows = rows.map((r) => '| ' + Array.from({ length: colCount }, (_, i) => r[i] || '').join(' | ') + ' |').join('\n');

        mdText = `${headerRow}\n${separatorRow}\n${dataRows}`;
      } else {
        mdText = block.content || '| Table |';
      }
      break;
    }

    case 'mindmap': {
      const rootText = block.mindmapData?.text || block.content || 'Mindmap Root';
      mdText = `\`\`\`mindmap\n${rootText}\n\`\`\``;
      break;
    }

    case 'diagram': {
      const code = block.diagramCode || block.content || 'graph TD\nA-->B';
      mdText = `\`\`\`mermaid\n${code}\n\`\`\``;
      break;
    }

    case 'circuit': {
      const payload = JSON.stringify({
        id: block.id,
        type: 'circuit',
        content: block.content || '',
        circuitData: block.circuitData,
      });
      mdText = `<!-- jottings-block: ${payload} -->\n\`\`\`circuit\n// Digital Logic Circuit (${block.circuitData?.gates?.length || 0} gates)\n${block.content || ''}\n\`\`\`\n<!-- /jottings-block -->`;
      break;
    }

    case 'cad3d': {
      const payload = JSON.stringify({
        id: block.id,
        type: 'cad3d',
        content: block.content || '',
        cadModelData: block.cadModelData,
      });
      mdText = `<!-- jottings-block: ${payload} -->\n\`\`\`cad3d\n// 3D CAD Component: ${block.cadModelData?.geometryType || 'gear'}\n\`\`\`\n<!-- /jottings-block -->`;
      break;
    }

    case 'audio': {
      const payload = JSON.stringify({
        id: block.id,
        type: 'audio',
        content: block.content || block.audioData?.transcript || '',
        audioData: block.audioData,
      });
      const transcriptText = block.audioData?.transcript || block.content || '';
      mdText = `<!-- jottings-block: ${payload} -->\n> **Voice Transcript:** ${transcriptText}\n<!-- /jottings-block -->`;
      break;
    }

    case 'pdfAnnotation': {
      const payload = JSON.stringify({
        id: block.id,
        type: 'pdfAnnotation',
        content: block.content || block.pdfAnnotationData?.selectedText || '',
        pdfAnnotationData: block.pdfAnnotationData,
      });
      const pdfTitle = block.pdfAnnotationData?.pdfTitle || 'PDF Document';
      const pageNum = block.pdfAnnotationData?.pageNumber || 1;
      const quote = block.pdfAnnotationData?.selectedText || block.content || '';
      const note = block.pdfAnnotationData?.note ? `\n> *Note:* ${block.pdfAnnotationData.note}` : '';
      mdText = `<!-- jottings-block: ${payload} -->\n> **[PDF Annotation · ${pdfTitle} · p.${pageNum}]** "${quote}"${note}\n<!-- /jottings-block -->`;
      break;
    }

    case 'spacedRepetition': {
      const payload = JSON.stringify({
        id: block.id,
        type: 'spacedRepetition',
        content: block.content || '',
        spacedRepetitionData: block.spacedRepetitionData,
      });
      mdText = `<!-- jottings-block: ${payload} -->\n> **Spaced Repetition Deck:** ${block.spacedRepetitionData?.deckTitle || 'Active SM-2 Review Queue'}\n<!-- /jottings-block -->`;
      break;
    }

    case 'capsule': {
      const name = block.capsuleName || 'Resource Capsule';
      const url = block.capsuleUrl || '';
      mdText = `[📌 **${name}**](${url})\n*Platform: ${block.capsulePlatform || 'Web'}*`;
      break;
    }

    case 'pagebreak': {
      mdText = '---';
      break;
    }

    case 'question': {
      const items = block.questionItems || [];
      const readableSections = items
        .map((it) => {
          const parts: string[] = [`### Q: ${it.question || 'Question'}`];
          if (it.subtitle) parts.push(`*${it.subtitle}*`);
          if (it.answer) parts.push(it.answer);
          if (it.moreDetails) parts.push(`\n<details>\n<summary>Show more</summary>\n\n${it.moreDetails}\n\n</details>`);
          return parts.join('\n\n');
        })
        .join('\n\n---\n\n');
      const payload = JSON.stringify({
        id: block.id,
        type: 'question',
        content: block.content || items[0]?.question || '',
        questionItems: items,
      });
      mdText = `<!-- jottings-question: ${payload} -->\n${readableSections || `### Q: ${block.content || ''}`}\n<!-- /jottings-question -->`;
      break;
    }

    case 'interactive': {
      const payload = JSON.stringify({
        id: block.id,
        type: 'interactive',
        content: block.interactiveTitle ?? block.content ?? '',
        interactiveTitle: block.interactiveTitle ?? '',
        interactiveHtml: block.interactiveHtml || '',
        interactiveCss: block.interactiveCss || undefined,
        interactiveJs: block.interactiveJs || undefined,
        interactiveMode: block.interactiveMode || (block.interactiveHtml?.trim() ? 'preview' : 'code'),
      });
      mdText = `<!-- jottings-interactive: ${payload} -->`;
      break;
    }

    default: {
      mdText = block.content || '';
      break;
    }
  }

  return mdText;
}

/**
 * Converts a JotDocument into Markdown string with YAML Frontmatter metadata.
 */
export function exportDocumentToMarkdown(doc: JotDocument): string {
  const tags = doc.tags && doc.tags.length > 0 ? doc.tags : ['Jotting'];
  const tagsYaml = tags.map((t) => `  - ${JSON.stringify(t)}`).join('\n');

  const frontmatter = [
    '---',
    `id: ${JSON.stringify(doc.id)}`,
    `title: ${JSON.stringify(doc.title || 'Untitled Document')}`,
    `author: ${JSON.stringify(doc.author || 'Author')}`,
    `createdAt: ${JSON.stringify(doc.createdAt || new Date().toISOString())}`,
    `updatedAt: ${JSON.stringify(doc.updatedAt || new Date().toISOString())}`,
    doc.workspaceId ? `workspaceId: ${JSON.stringify(doc.workspaceId)}` : null,
    `tags:\n${tagsYaml}`,
    `generator: "JottingLabs Workspace"`,
    `version: "1.0"`,
    '---',
    '',
  ]
    .filter(Boolean)
    .join('\n');

  const blocksMarkdown = (doc.blocks || []).map(blockToMarkdown).join('\n\n');
  const notepadsComment =
    doc.notepads && doc.notepads.length > 0
      ? `\n\n<!-- jottings-notepads: ${JSON.stringify(doc.notepads)} -->`
      : '';

  return `${frontmatter}\n${blocksMarkdown}${notepadsComment}\n`;
}

/**
 * Helper to parse YAML frontmatter from Markdown string
 */
function parseFrontmatter(markdownText: string): {
  metadata: Record<string, any>;
  bodyText: string;
} {
  const frontmatterRegex = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;
  const match = markdownText.match(frontmatterRegex);

  if (!match) {
    return { metadata: {}, bodyText: markdownText };
  }

  const rawYaml = match[1];
  const bodyText = markdownText.slice(match[0].length);
  const metadata: Record<string, any> = {};

  const lines = rawYaml.split('\n');
  let currentKey = '';
  let inList = false;

  lines.forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) return;

    if (trimmed.startsWith('- ') && currentKey && inList) {
      const val = trimmed.replace(/^- /, '').trim().replace(/^["']|["']$/g, '');
      if (!Array.isArray(metadata[currentKey])) {
        metadata[currentKey] = [];
      }
      metadata[currentKey].push(val);
      return;
    }

    const colonIndex = trimmed.indexOf(':');
    if (colonIndex !== -1) {
      const key = trimmed.slice(0, colonIndex).trim();
      const value = trimmed.slice(colonIndex + 1).trim();

      currentKey = key;

      if (!value) {
        inList = true;
        metadata[key] = [];
      } else {
        inList = false;
        // Clean quotes
        const unquoted = value.replace(/^["']|["']$/g, '');
        metadata[key] = unquoted;
      }
    }
  });

  return { metadata, bodyText };
}

/**
 * Parses Markdown text (with or without frontmatter) into a structured JotDocument.
 */
export function importMarkdownToDocument(markdownText: string, defaultFileName: string): JotDocument {
  const { metadata, bodyText } = parseFrontmatter(markdownText);

  // Extract Metadata
  const cleanTitleFromFileName = defaultFileName.replace(/\.(md|markdown|txt)$/i, '');
  let title = metadata.title || cleanTitleFromFileName;
  const author = metadata.author || 'Imported Author';
  const createdAt = metadata.createdAt || new Date().toISOString();
  const updatedAt = metadata.updatedAt || new Date().toISOString();
  const docId = metadata.id || `doc-${Date.now()}`;
  const workspaceId = metadata.workspaceId;

  let tags: string[] = ['Markdown'];
  if (Array.isArray(metadata.tags) && metadata.tags.length > 0) {
    tags = metadata.tags;
  } else if (typeof metadata.tags === 'string' && metadata.tags.trim()) {
    tags = [metadata.tags.trim()];
  }

  // Parse Body Blocks (normalize ''' and ' code fences and spaced Markdown tables first)
  const blocks: ContentBlock[] = [];
  let notepads: WorkspaceNotepad[] | undefined;
  const normalizedBody = normalizeMarkdownTables(normalizeCodeFences(bodyText));
  const lines = normalizedBody.split('\n');

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    // Check for Lossless Jottings Document Notepads Comment
    if (trimmed.startsWith('<!-- jottings-notepads:') && trimmed.endsWith('-->')) {
      try {
        const jsonStr = trimmed.replace(/^<!-- jottings-notepads:\s*/, '').replace(/\s*-->$/, '');
        const parsedPads = JSON.parse(jsonStr);
        if (Array.isArray(parsedPads)) {
          notepads = parsedPads;
        }
      } catch {
        // Ignore malformed notepads metadata
      }
      i++;
      continue;
    }

    // Check for Lossless Jottings Collapsible Question Block
    if (trimmed.startsWith('<!-- jottings-question:') && trimmed.endsWith('-->')) {
      try {
        const jsonStr = trimmed.replace(/^<!-- jottings-question:\s*/, '').replace(/\s*-->$/, '');
        const qBlock = JSON.parse(jsonStr) as ContentBlock;
        if (qBlock && qBlock.type === 'question') {
          blocks.push({
            ...qBlock,
            id: qBlock.id || `blk-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          });
          i++;
          while (i < lines.length && lines[i].trim() !== '<!-- /jottings-question -->') {
            i++;
          }
          if (i < lines.length && lines[i].trim() === '<!-- /jottings-question -->') {
            i++;
          }
          continue;
        }
      } catch {
        // Fallback to standard parsing if malformed
      }
    }

    // Check for Lossless Jottings Interactive Preview Block
    if (trimmed.startsWith('<!-- jottings-interactive:') && trimmed.endsWith('-->')) {
      try {
        const jsonStr = trimmed.replace(/^<!-- jottings-interactive:\s*/, '').replace(/\s*-->$/, '');
        const iBlock = JSON.parse(jsonStr) as ContentBlock;
        if (iBlock && iBlock.type === 'interactive') {
          blocks.push({
            ...iBlock,
            id: iBlock.id || `blk-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          });
          i++;
          if (lines.slice(i).some((l) => l.trim() === '<!-- /jottings-interactive -->')) {
            while (i < lines.length && lines[i].trim() !== '<!-- /jottings-interactive -->') {
              i++;
            }
            if (i < lines.length && lines[i].trim() === '<!-- /jottings-interactive -->') {
              i++;
            }
          }
          continue;
        }
      } catch {
        // Fallback to standard parsing if malformed
      }
    }

    // Check for Lossless Jottings Block Comment
    if (trimmed.startsWith('<!-- jottings-block:') && trimmed.endsWith('-->')) {
      try {
        const jsonStr = trimmed.replace(/^<!-- jottings-block:\s*/, '').replace(/\s*-->$/, '');
        const block = JSON.parse(jsonStr) as ContentBlock;
        if (block && block.id && block.type) {
          blocks.push(block);
          i++;
          // If readable fallback lines follow up to <!-- /jottings-block -->, skip them to prevent duplicate blocks
          let scan = i;
          let foundClose = false;
          while (scan < lines.length && scan < i + 25) {
            if (lines[scan].trim() === '<!-- /jottings-block -->') {
              foundClose = true;
              i = scan + 1;
              break;
            }
            if (lines[scan].trim().startsWith('<!-- jottings-')) break;
            scan++;
          }
          if (!foundClose) {
            // Leave i at i (line right after comment)
          }
          continue;
        }
      } catch (err) {
        // Fallback to standard line parsing
      }
    }

    // Check for Lossless Jottings Code Execution Output Comment
    if (trimmed.startsWith('<!-- jottings-code-output:') && trimmed.endsWith('-->')) {
      try {
        const jsonStr = trimmed.replace(/^<!-- jottings-code-output:\s*/, '').replace(/\s*-->$/, '');
        const parsedResult = JSON.parse(jsonStr) as ExecutionResult;
        const lastBlock = blocks[blocks.length - 1];
        if (lastBlock && lastBlock.type === 'code' && parsedResult) {
          lastBlock.executionResult = parsedResult;
          lastBlock.output = parsedResult.stdout || parsedResult.stderr || lastBlock.output || '';
        }
      } catch {
        // Ignore malformed code output metadata comment
      }
      i++;
      continue;
    }

    // Check for Fenced Code Block
    if (trimmed.startsWith('```')) {
      const fenceMatch = trimmed.match(/^(`{3,})([a-zA-Z0-9_+#-]*)/);
      const fenceTicks = fenceMatch ? fenceMatch[1] : '```';
      const rawLang = fenceMatch ? fenceMatch[2] : '';
      const closingFenceRegex = new RegExp(`^\`{${fenceTicks.length},}$`);
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !closingFenceRegex.test(lines[i].trim())) {
        codeLines.push(lines[i]);
        i++;
      }
      i++; // Skip closing fence

      const normalizedLang = rawLang.toLowerCase();
      const lastBlock = blocks[blocks.length - 1];
      if ((normalizedLang === 'output' || normalizedLang === 'console') && lastBlock?.type === 'code') {
        const outputText = codeLines.join('\n');
        if (!lastBlock.executionResult) {
          lastBlock.output = outputText;
          lastBlock.executionResult = {
            stdout: outputText,
            stderr: '',
            status: 'success',
          };
        }
        continue;
      }

      const codeStr = codeLines.join('\n');
      const detected = detectCodeLanguage(codeStr, rawLang);
      const language = rawLang
        ? mapCodeLanguageToken(rawLang, mapLanguageToBlockCodeLanguage(detected))
        : mapLanguageToBlockCodeLanguage(detected);
      blocks.push({
        id: `blk-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        type: 'code',
        language,
        content: codeStr,
      });
      continue;
    }

    // Check for LaTeX Block
    if (trimmed === '$$') {
      const latexLines: string[] = [];
      i++;
      while (i < lines.length && lines[i].trim() !== '$$') {
        latexLines.push(lines[i]);
        i++;
      }
      i++; // Skip closing $$

      blocks.push({
        id: `blk-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        type: 'latex',
        content: latexLines.join('\n'),
        equationLatex: latexLines.join('\n'),
      });
      continue;
    }

    // Check for Headings (#, ##, ###)
    if (trimmed.startsWith('#')) {
      const headingMatch = trimmed.match(/^(#{1,6})\s+(.*)/);
      if (headingMatch) {
        const level = Math.min(3, headingMatch[1].length) as 1 | 2 | 3;
        const headingText = headingMatch[2];

        // If title wasn't set from frontmatter, use first H1
        if (!metadata.title && level === 1 && !title) {
          title = headingText;
        }

        blocks.push({
          id: `blk-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          type: 'heading',
          headingLevel: level,
          content: headingText,
        });
        i++;
        continue;
      }
    }

    // Check for Callout (> [!type])
    if (trimmed.startsWith('> [!')) {
      const calloutMatch = trimmed.match(/^>\s*\[!(\w+)\]\s*(.*)/);
      const calloutType = (calloutMatch ? calloutMatch[1].toLowerCase() : 'note') as CalloutType;
      const calloutHeader = calloutMatch ? calloutMatch[2] : '';

      const calloutLines: string[] = [];
      if (calloutHeader) calloutLines.push(calloutHeader);

      i++;
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        calloutLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }

      blocks.push({
        id: `blk-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        type: 'callout',
        calloutType: ['info', 'warning', 'tip', 'note', 'quote', 'cite'].includes(calloutType) ? calloutType : 'note',
        content: calloutLines.join('\n'),
      });
      continue;
    }

    // Check for Standard Markdown Blockquote (> Quote)
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }

      blocks.push({
        id: `blk-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        type: 'callout',
        calloutType: 'quote',
        content: quoteLines.join('\n'),
      });
      continue;
    }

    // Check for Todo Checklist (- [ ] or - [x])
    if (/^-\s*\[[ xX]\]/.test(trimmed)) {
      const isChecked = /^-\s*\[[xX]\]/.test(trimmed);
      const content = trimmed.replace(/^-\s*\[[ xX]\]\s*/, '');

      blocks.push({
        id: `blk-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        type: 'todo',
        checked: isChecked,
        todoChecked: isChecked,
        content,
      });
      i++;
      continue;
    }

    // Check for Markdown Image (![alt](url))
    if (/^!\[.*?\]\(.*?\)$/.test(trimmed)) {
      const imgMatch = trimmed.match(/^!\[(.*?)\]\((.*?)\)$/);
      if (imgMatch) {
        blocks.push({
          id: `blk-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          type: 'image',
          caption: imgMatch[1],
          imageUrl: imgMatch[2],
        });
        i++;
        continue;
      }
    }

    // Check for Markdown Table (| Col 1 | Col 2 | followed by | --- | --- |)
    if (isMarkdownTableRowLine(trimmed) && i + 1 < lines.length && isMarkdownTableSeparatorLine(lines[i + 1].trim())) {
      const tableLines: string[] = [];
      while (i < lines.length && isMarkdownTableRowLine(lines[i].trim())) {
        tableLines.push(lines[i].trim());
        i++;
      }
      const parsedTable = parseMarkdownTable(tableLines.join('\n'));
      if (parsedTable) {
        blocks.push({
          id: `blk-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          type: 'table',
          content: parsedTable.content || tableLines.join('\n'),
          tableData: parsedTable.tableData,
        });
        continue;
      }
    }

    // Check for Horizontal Rule / Pagebreak (--- or ***)
    if (trimmed === '---' || trimmed === '***') {
      blocks.push({
        id: `blk-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        type: 'pagebreak',
      });
      i++;
      continue;
    }

    // Skip empty lines or treat non-empty as paragraph
    if (trimmed) {
      // Check if previous block was HTML comment (jottings-block) to avoid duplicates
      const lastBlock = blocks[blocks.length - 1];
      if (!lastBlock || lastBlock.content !== trimmed) {
        blocks.push({
          id: `blk-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          type: 'paragraph',
          content: line,
        });
      }
    }

    i++;
  }

  // Ensure document has at least one default paragraph block if empty
  if (blocks.length === 0) {
    blocks.push({
      id: `blk-${Date.now()}-1`,
      type: 'paragraph',
      content: 'Imported notebook content...',
    });
  }

  return {
    id: docId,
    title: title || cleanTitleFromFileName || 'Imported Notebook',
    author,
    createdAt,
    updatedAt,
    tags,
    blocks,
    workspaceId,
    ...(notepads && notepads.length > 0 ? { notepads } : {}),
  };
}
