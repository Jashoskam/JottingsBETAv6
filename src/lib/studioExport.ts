import type { StudioArtifact, StudioCanvasNode } from '../types/studio';

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function safeSlug(title: string): string {
  return (title || 'jottinglabs_asset')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64) || 'asset';
}

function escapeXml(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function renderArtboardToSvg(node: StudioCanvasNode): string {
  const w = Math.max(320, node.width || 480);
  const h = Math.max(200, node.height || 300);
  const ab = node.artboard;
  const bgMatch = ab?.gradient?.match(/#[0-9a-fA-F]{3,8}/g) || [];
  const c1 = bgMatch[0] || '#161917';
  const c2 = bgMatch[1] || '#2E6F4E';
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    <linearGradient id="ab-grad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${c1}" />
      <stop offset="100%" stop-color="${c2}" />
    </linearGradient>
  </defs>
  <rect width="${w}" height="${h}" rx="12" fill="url(#ab-grad)" />
  <text x="28" y="38" fill="rgba(255,255,255,0.72)" font-family="ui-monospace, monospace" font-size="11" letter-spacing="1.5">${escapeXml(ab?.eyebrow || 'JOTTINGLABS')}</text>
  <text x="28" y="${Math.round(h * 0.48)}" fill="#ffffff" font-family="system-ui, sans-serif" font-size="22" font-weight="600">${escapeXml(ab?.headline || node.title)}</text>
  <text x="28" y="${Math.round(h * 0.62)}" fill="rgba(255,255,255,0.82)" font-family="system-ui, sans-serif" font-size="13">${escapeXml((ab?.subcopy || '').slice(0, 96))}</text>
  <text x="28" y="${h - 28}" fill="#ffffff" font-family="system-ui, sans-serif" font-size="12" text-decoration="underline">${escapeXml(ab?.cta || 'Explore')}</text>
</svg>`;
}

export async function downloadArtifactAsset(artifact: StudioArtifact): Promise<void> {
  const base = safeSlug(artifact.title);

  if (artifact.url && (artifact.url.startsWith('data:') || artifact.url.startsWith('blob:') || artifact.url.startsWith('http'))) {
    try {
      const resp = await fetch(artifact.url);
      const blob = await resp.blob();
      const ext =
        artifact.mimeType?.includes('svg')
          ? 'svg'
          : artifact.mimeType?.includes('png')
          ? 'png'
          : artifact.mimeType?.includes('jpeg') || artifact.mimeType?.includes('jpg')
          ? 'jpg'
          : artifact.mimeType?.includes('webm')
          ? 'webm'
          : artifact.mimeType?.includes('mp4')
          ? 'mp4'
          : artifact.mimeType?.includes('mpeg')
          ? 'mp3'
          : 'bin';
      triggerBlobDownload(blob, `${base}_v${artifact.version}.${ext}`);
      return;
    } catch {
      // Fall through to content serialization if URL fetch fails
    }
  }

  const text = artifact.content || JSON.stringify(artifact, null, 2);
  let ext = 'txt';
  let mime = artifact.mimeType || 'text/plain;charset=utf-8';
  if (artifact.kind === 'model3d' || mime.includes('json')) {
    ext = 'json';
    mime = 'application/json;charset=utf-8';
  } else if (artifact.kind === 'svg' || mime.includes('svg')) {
    ext = 'svg';
    mime = 'image/svg+xml;charset=utf-8';
  } else if (mime.includes('python') || text.includes('import bpy')) {
    ext = 'py';
    mime = 'text/x-python;charset=utf-8';
  } else if (mime.includes('html') || artifact.kind === 'html') {
    ext = 'html';
    mime = 'text/html;charset=utf-8';
  } else if (mime.includes('markdown') || artifact.kind === 'document') {
    ext = 'md';
    mime = 'text/markdown;charset=utf-8';
  } else if (artifact.kind === 'code') {
    ext = 'ts';
  }
  triggerBlobDownload(new Blob([text], { type: mime }), `${base}_v${artifact.version}.${ext}`);
}

export async function downloadCanvasNodeAsset(node: StudioCanvasNode): Promise<void> {
  const base = safeSlug(node.title);
  if (node.mediaUrl && (node.kind === 'image' || node.kind === 'svg' || node.kind === 'video' || node.kind === 'audio')) {
    try {
      const resp = await fetch(node.mediaUrl);
      const blob = await resp.blob();
      const ext =
        node.kind === 'svg'
          ? 'svg'
          : node.kind === 'video'
          ? 'webm'
          : node.kind === 'audio'
          ? 'mp3'
          : 'png';
      triggerBlobDownload(blob, `${base}.${ext}`);
      return;
    } catch {}
  }

  if (node.kind === 'artboard') {
    const svg = renderArtboardToSvg(node);
    triggerBlobDownload(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `${base}.svg`);
    return;
  }

  if (node.kind === 'sheet' && Array.isArray(node.sheetData)) {
    const csv = node.sheetData
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    triggerBlobDownload(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `${base}.csv`);
    return;
  }

  const content = node.content || node.noteText || JSON.stringify(node, null, 2);
  const ext =
    node.kind === 'model3d'
      ? 'json'
      : node.kind === 'code'
      ? content.includes('import bpy')
        ? 'py'
        : 'ts'
      : node.kind === 'html'
      ? 'html'
      : 'md';
  triggerBlobDownload(new Blob([content], { type: 'text/plain;charset=utf-8' }), `${base}.${ext}`);
}
