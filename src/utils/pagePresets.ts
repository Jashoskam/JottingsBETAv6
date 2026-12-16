import { DocumentPageLayout, PageSizePresetId } from '../types';

export interface PageSizePresetOption {
  id: PageSizePresetId;
  label: string;
  shortLabel: string;
  dimensionsLabel: string;
  pageWidthMode: DocumentPageLayout['pageWidthMode'];
  widthPx: number;
  category: 'print' | 'screen';
}

export const PAGE_SIZE_PRESETS: PageSizePresetOption[] = [
  {
    id: 'a4',
    label: 'A4 Portrait',
    shortLabel: 'A4',
    dimensionsLabel: '210 × 297 mm · 794px',
    pageWidthMode: 'custom',
    widthPx: 794,
    category: 'print',
  },
  {
    id: 'letter',
    label: 'US Letter',
    shortLabel: 'Letter',
    dimensionsLabel: '8.5 × 11 in · 816px',
    pageWidthMode: 'custom',
    widthPx: 816,
    category: 'print',
  },
  {
    id: 'a5',
    label: 'A5 Compact',
    shortLabel: 'A5',
    dimensionsLabel: '148 × 210 mm · 559px',
    pageWidthMode: 'custom',
    widthPx: 559,
    category: 'print',
  },
  {
    id: 'a3',
    label: 'A3 Broadsheet',
    shortLabel: 'A3',
    dimensionsLabel: '297 × 420 mm · 1123px',
    pageWidthMode: 'custom',
    widthPx: 1123,
    category: 'print',
  },
  {
    id: 'legal',
    label: 'US Legal',
    shortLabel: 'Legal',
    dimensionsLabel: '8.5 × 14 in · 816px',
    pageWidthMode: 'custom',
    widthPx: 816,
    category: 'print',
  },
  {
    id: 'slide16x9',
    label: '16:9 Presentation',
    shortLabel: '16:9',
    dimensionsLabel: 'Widescreen · 1280px',
    pageWidthMode: 'custom',
    widthPx: 1280,
    category: 'screen',
  },
  {
    id: 'standard',
    label: 'Editorial Standard',
    shortLabel: 'Editorial',
    dimensionsLabel: 'Balanced · 896px',
    pageWidthMode: 'standard',
    widthPx: 896,
    category: 'screen',
  },
  {
    id: 'wide',
    label: 'Wide Studio',
    shortLabel: 'Wide',
    dimensionsLabel: 'Spacious · 1152px',
    pageWidthMode: 'wide',
    widthPx: 1152,
    category: 'screen',
  },
  {
    id: 'full',
    label: 'Full Fluid Width',
    shortLabel: 'Full',
    dimensionsLabel: '100% viewport',
    pageWidthMode: 'full',
    widthPx: 1400,
    category: 'screen',
  },
];

export const PAGE_SCALE_OPTIONS = [0.75, 0.85, 0.9, 1, 1.15, 1.25] as const;

export function resolveActivePagePreset(layout?: DocumentPageLayout): PageSizePresetOption {
  if (layout?.pagePreset) {
    const exact = PAGE_SIZE_PRESETS.find((p) => p.id === layout.pagePreset);
    if (exact) return exact;
  }
  if (!layout || layout.pageWidthMode === 'standard') {
    return PAGE_SIZE_PRESETS.find((p) => p.id === 'standard')!;
  }
  if (layout.pageWidthMode === 'wide') {
    return PAGE_SIZE_PRESETS.find((p) => p.id === 'wide')!;
  }
  if (layout.pageWidthMode === 'full') {
    return PAGE_SIZE_PRESETS.find((p) => p.id === 'full')!;
  }
  const byWidth = PAGE_SIZE_PRESETS.find(
    (p) => p.pageWidthMode === 'custom' && Math.abs(p.widthPx - layout.customWidthPx) <= 2
  );
  if (byWidth) return byWidth;
  return {
    id: 'custom',
    label: `Custom (${layout.customWidthPx}px)`,
    shortLabel: `${layout.customWidthPx}px`,
    dimensionsLabel: `${layout.customWidthPx}px width`,
    pageWidthMode: 'custom',
    widthPx: layout.customWidthPx,
    category: 'screen',
  };
}
