import { ContentBlock, Attachment, QuickLink } from '../types';

export interface RealtimeSource {
  id: string;
  name: string;
  type: 'file' | 'link' | 'citation' | 'video';
  url?: string;
  subtitle?: string;
  videoStatus?: 'active' | 'removed';
  duration?: string;
  note?: string;
  blockId?: string; // Target block ID in document where citation or link lives
  blockType?: string;
  category?: string;
  addedAt?: string;
  size?: string;
  extractedBlocks?: ContentBlock[];
}

/**
 * Extracts real-time sources from document blocks, uploaded attachments, and quick links.
 */
export function extractRealtimeSources(
  blocks: ContentBlock[] = [],
  attachments: Attachment[] = [],
  quickLinks: QuickLink[] = []
): RealtimeSource[] {
  const sources: RealtimeSource[] = [];
  const seenUrls = new Set<string>();
  const seenKeys = new Set<string>();

  // 1. Process User Uploaded Attachments (Files)
  attachments.forEach((att) => {
    const key = `file-${att.id}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      sources.push({
        id: att.id,
        name: att.name,
        type: 'file',
        category: att.type.toUpperCase(),
        size: att.size || 'Attachment',
        addedAt: att.addedAt || 'Uploaded',
        extractedBlocks: att.extractedBlocks as ContentBlock[],
      });
    }
  });

  // 2. Process Quick / Custom Web Links & Video Sources
  quickLinks.forEach((link) => {
    if (link.url) seenUrls.add(link.url.toLowerCase());
    const key = `link-${link.id}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      const isVideo =
        link.category === 'Video Lecture' ||
        link.iconName === 'Video' ||
        link.url.includes('youtube.com') ||
        link.url.includes('vimeo.com') ||
        link.url.includes('youtu.be');

      const isRemoved =
        link.videoStatus === 'removed' ||
        link.url.includes('unavailable') ||
        link.url.includes('removed');

      sources.push({
        id: link.id,
        name: link.name,
        type: isVideo ? 'video' : 'link',
        url: link.url,
        subtitle: link.subtitle,
        videoStatus: isRemoved ? 'removed' : (link.videoStatus || 'active'),
        duration: link.duration,
        category: link.category || (isVideo ? 'Video Lecture' : 'Web Link'),
        note: link.description,
      });
    }
  });

  // 3. Auto-extract Citations, Links & Files directly from Document Blocks in Real Time
  blocks.forEach((block) => {
    const text = (block.content || '') + ' ' + (block.caption || '') + ' ' + (block.sourceTitle || '');

    // a. Inline <cite title="..." url="..." note="...">Ref Label</cite>
    const citeRegex = /<cite\s*(?:title="([^"]*)")?\s*(?:url="([^"]*)")?\s*(?:note="([^"]*)")?[^>]*>(.*?)<\/cite>/gi;
    let citeMatch: RegExpExecArray | null;
    while ((citeMatch = citeRegex.exec(text)) !== null) {
      const titleAttr = citeMatch[1] || '';
      const urlAttr = citeMatch[2] || '';
      const noteAttr = citeMatch[3] || '';
      const labelText = citeMatch[4] || titleAttr || 'Citation';

      const sourceName = titleAttr || labelText || 'Citation Reference';
      const sourceKey = `cite-${block.id}-${sourceName}-${urlAttr}`;

      if (!seenKeys.has(sourceKey.toLowerCase())) {
        seenKeys.add(sourceKey.toLowerCase());
        if (urlAttr) seenUrls.add(urlAttr.toLowerCase());
        sources.push({
          id: `src-${block.id}-${Math.random().toString(36).substr(2, 6)}`,
          name: sourceName,
          type: 'citation',
          url: urlAttr || undefined,
          note: noteAttr || `Cited in block #${block.id.slice(0, 6)}`,
          blockId: block.id,
          blockType: block.type,
          category: 'Document Citation',
        });
      }
    }

    // b. Markdown Links: [Label](http...)
    const mdLinkRegex = /\[([^\]]+)\]\((https?:\/\/[^\s\)]+)\)/gi;
    let mdMatch: RegExpExecArray | null;
    while ((mdMatch = mdLinkRegex.exec(text)) !== null) {
      const label = mdMatch[1].trim();
      const url = mdMatch[2].trim();

      if (!seenUrls.has(url.toLowerCase())) {
        seenUrls.add(url.toLowerCase());

        const isVideo =
          label.toLowerCase().includes('video') ||
          label.toLowerCase().includes('watch') ||
          url.includes('youtube.com') ||
          url.includes('vimeo.com') ||
          url.includes('youtu.be');

        let displayName = label;
        const cleanedBlockContent = text
          .replace(/\[([^\]]+)\]\((https?:\/\/[^\s\)]+)\)/gi, '')
          .replace(/<[^>]+>/g, '')
          .trim();

        const subtitle = cleanedBlockContent
          ? cleanedBlockContent.slice(0, 75) + (cleanedBlockContent.length > 75 ? '...' : '')
          : `Extracted from document block #${block.id.slice(0, 6)}`;

        if (
          !displayName ||
          displayName.toLowerCase() === 'watch video' ||
          displayName.toLowerCase() === 'link' ||
          displayName.toLowerCase() === 'click here'
        ) {
          if (block.sourceTitle) {
            displayName = `Watch Video: ${block.sourceTitle}`;
          } else if (cleanedBlockContent) {
            const topic = cleanedBlockContent
              .slice(0, 45)
              .replace(/[#\*_\.`]/g, '')
              .trim();
            displayName = isVideo ? `Watch Video: ${topic}` : topic;
          } else {
            let hostName = url;
            try {
              hostName = new URL(url).hostname;
            } catch (e) {}
            displayName = isVideo ? `Watch Video (${hostName})` : hostName;
          }
        }

        sources.push({
          id: `src-md-${block.id}-${Math.random().toString(36).substr(2, 6)}`,
          name: displayName,
          type: isVideo ? 'video' : 'link',
          url,
          subtitle,
          blockId: block.id,
          blockType: block.type,
          category: isVideo ? 'Video Lecture' : 'Document Link',
          note: subtitle,
        });
      }
    }

    // c. Bracketed Perplexity Citations e.g. [1], [2], [Source Title]
    const pxRegex = /\[(\d+|Source:[^\]]+)\]/gi;
    let pxMatch: RegExpExecArray | null;
    while ((pxMatch = pxRegex.exec(text)) !== null) {
      const citationRef = pxMatch[1];
      const pxKey = `px-${block.id}-${citationRef}`;

      if (!seenKeys.has(pxKey.toLowerCase())) {
        seenKeys.add(pxKey.toLowerCase());
        sources.push({
          id: `src-px-${block.id}-${Math.random().toString(36).substr(2, 6)}`,
          name: `Citation [${citationRef}]`,
          type: 'citation',
          note: `Extracted from block #${block.id.slice(0, 6)}`,
          blockId: block.id,
          blockType: block.type,
          category: 'Perplexity Citation',
        });
      }
    }

    // d. Raw HTTP/HTTPS URLs in block
    const rawUrlRegex = /(https?:\/\/[^\s\<">]+)/gi;
    let urlMatch: RegExpExecArray | null;
    while ((urlMatch = rawUrlRegex.exec(text)) !== null) {
      const url = urlMatch[1].replace(/[\.,\)]+$/, '');
      if (!seenUrls.has(url.toLowerCase())) {
        seenUrls.add(url.toLowerCase());
        let hostName = url;
        try {
          hostName = new URL(url).hostname;
        } catch (e) {}

        const isVideo =
          url.includes('youtube.com') ||
          url.includes('vimeo.com') ||
          url.includes('youtu.be');

        const cleanedBlockContent = text
          .replace(/(https?:\/\/[^\s\<">]+)/gi, '')
          .replace(/<[^>]+>/g, '')
          .trim();

        const subtitle = cleanedBlockContent
          ? cleanedBlockContent.slice(0, 75) + (cleanedBlockContent.length > 75 ? '...' : '')
          : `Extracted from document block #${block.id.slice(0, 6)}`;

        sources.push({
          id: `src-url-${block.id}-${Math.random().toString(36).substr(2, 6)}`,
          name: isVideo ? `Watch Video (${hostName})` : hostName,
          type: isVideo ? 'video' : 'link',
          url,
          subtitle,
          blockId: block.id,
          blockType: block.type,
          category: isVideo ? 'Video Lecture' : 'Web URL',
          note: subtitle,
        });
      }
    }

    // e. Capsule or Embed blocks
    if (block.type === 'capsule' && block.capsuleUrl) {
      const capKey = `blk-cap-${block.id}`;
      if (!seenKeys.has(capKey)) {
        seenKeys.add(capKey);
        sources.push({
          id: `src-cap-${block.id}`,
          name: block.capsuleName || 'Notebook Capsule',
          type: 'link',
          url: block.capsuleUrl,
          blockId: block.id,
          blockType: block.type,
          category: (block.capsulePlatform || 'Capsule').toUpperCase(),
        });
      }
    }
  });

  return sources;
}

/**
 * Copies text or prompt outputs containing citations, preserving both plain text and HTML citation pills.
 */
export async function copyContentWithCitationPills(content: string, title?: string): Promise<boolean> {
  if (!content) return false;

  // Transform cite tags, markdown links, and bracket citations into styled citation pill HTML
  const htmlContent = content
    .replace(/<cite\s*(?:title="([^"]*)")?\s*(?:url="([^"]*)")?[^>]*>(.*?)<\/cite>/gi, (_, t, url, lbl) => {
      const citeTitle = t || lbl || 'Citation';
      const linkAttr = url ? ` href="${url}"` : '';
      return `<span class="citation-pill" style="display:inline-flex;align-items:center;padding:2px 8px;background:#1e1b4b;color:#a5b4fc;border:1px solid #4338ca;border-radius:9999px;font-size:11px;font-weight:600;margin:0 2px;"><a${linkAttr} style="color:#a5b4fc;text-decoration:none;">📌 ${citeTitle}</a></span>`;
    })
    .replace(/\[(\d+)\]/g, (match, num) => {
      return `<span class="citation-pill" style="display:inline-flex;align-items:center;padding:2px 6px;background:#1e1b4b;color:#a5b4fc;border:1px solid #4338ca;border-radius:9999px;font-size:11px;font-weight:600;margin:0 2px;">[${num}]</span>`;
    })
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\)]+)\)/g, (match, label, url) => {
      return `<span class="citation-pill" style="display:inline-flex;align-items:center;padding:2px 8px;background:#1e1b4b;color:#a5b4fc;border:1px solid #4338ca;border-radius:9999px;font-size:11px;font-weight:600;margin:0 2px;"><a href="${url}" style="color:#a5b4fc;text-decoration:none;">🔗 ${label}</a></span>`;
    });

  const plainText = content
    .replace(/<cite\s*(?:title="([^"]*)")?\s*(?:url="([^"]*)")?[^>]*>(.*?)<\/cite>/gi, '$3 ($1)')
    .replace(/<[^>]+>/g, '');

  if (navigator.clipboard && window.ClipboardItem) {
    try {
      const htmlBlob = new Blob([`<div style="font-family:sans-serif;color:#ffffff;background:#000000;padding:8px;">${htmlContent}</div>`], { type: 'text/html' });
      const textBlob = new Blob([plainText], { type: 'text/plain' });
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': htmlBlob,
          'text/plain': textBlob,
        }),
      ]);
      return true;
    } catch (e) {
      console.warn('Clipboard write HTML fallback:', e);
    }
  }

  try {
    await navigator.clipboard.writeText(plainText);
    return true;
  } catch (err) {
    return false;
  }
}
