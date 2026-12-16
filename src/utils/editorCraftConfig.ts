import React from 'react';
import {
  BlockCraftStyle,
  DocumentCanvasStyleConfig,
  DocumentHeaderConfig,
} from '../types';

export const WORKSPACE_UI_DEFAULTS_KEY = 'jotting_workspace_ui_craft_defaults_v1';

export const DEFAULT_HEADER_CONFIG: DocumentHeaderConfig = {
  placement: 'top',
  align: 'left',
  fontFamily: 'Plus Jakarta Sans',
  fontSizePx: 32,
  fontWeight: 800,
  minHeightPx: 68,
  paddingX: 16,
  paddingY: 14,
  surface: 'card',
  borderRadiusPx: 16,
  showBorder: true,
  showExportPdf: true,
  showAddCover: true,
  showWordCount: false,
  showAuthorDate: false,
  showQuickReadToggle: false,
  showPropertiesBar: true,
};

export const DEFAULT_CANVAS_STYLE: DocumentCanvasStyleConfig = {
  blockGapPx: 16,
  pagePaddingY: 24,
  pageRadiusPx: 20,
  showPageBorder: true,
  paperShadow: 'elevated',
  showFloatingSidebarPills: true,
};

export function clampNumber(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

export function resolveHeaderConfig(
  docHeader?: Partial<DocumentHeaderConfig>,
  workspaceDefault?: Partial<DocumentHeaderConfig>
): DocumentHeaderConfig {
  const merged = {
    ...DEFAULT_HEADER_CONFIG,
    ...(workspaceDefault || {}),
    ...(docHeader || {}),
  };
  return {
    ...merged,
    fontSizePx: clampNumber(merged.fontSizePx, 20, 72, DEFAULT_HEADER_CONFIG.fontSizePx),
    minHeightPx: clampNumber(merged.minHeightPx, 44, 260, DEFAULT_HEADER_CONFIG.minHeightPx),
    paddingX: clampNumber(merged.paddingX, 0, 56, DEFAULT_HEADER_CONFIG.paddingX),
    paddingY: clampNumber(merged.paddingY, 4, 56, DEFAULT_HEADER_CONFIG.paddingY),
    borderRadiusPx: clampNumber(merged.borderRadiusPx, 0, 32, DEFAULT_HEADER_CONFIG.borderRadiusPx),
  };
}

export function resolveCanvasStyle(
  docCanvas?: Partial<DocumentCanvasStyleConfig>,
  workspaceDefault?: Partial<DocumentCanvasStyleConfig>
): DocumentCanvasStyleConfig {
  const merged = {
    ...DEFAULT_CANVAS_STYLE,
    ...(workspaceDefault || {}),
    ...(docCanvas || {}),
  };
  return {
    ...merged,
    blockGapPx: clampNumber(merged.blockGapPx, 4, 44, DEFAULT_CANVAS_STYLE.blockGapPx),
    pagePaddingY: clampNumber(merged.pagePaddingY, 10, 64, DEFAULT_CANVAS_STYLE.pagePaddingY),
    pageRadiusPx: clampNumber(merged.pageRadiusPx, 0, 32, DEFAULT_CANVAS_STYLE.pageRadiusPx),
  };
}

export function clampBlockCraftStyle(raw?: BlockCraftStyle): BlockCraftStyle {
  if (!raw) return {};
  const next: BlockCraftStyle = { ...raw };
  if (next.minHeightPx !== undefined) next.minHeightPx = clampNumber(next.minHeightPx, 32, 520, 48);
  if (next.paddingX !== undefined) next.paddingX = clampNumber(next.paddingX, 0, 56, 12);
  if (next.paddingY !== undefined) next.paddingY = clampNumber(next.paddingY, 0, 48, 12);
  if (next.marginTopPx !== undefined) next.marginTopPx = clampNumber(next.marginTopPx, 0, 72, 0);
  if (next.marginBottomPx !== undefined) next.marginBottomPx = clampNumber(next.marginBottomPx, 0, 72, 0);
  if (next.borderRadiusPx !== undefined) next.borderRadiusPx = clampNumber(next.borderRadiusPx, 0, 36, 16);
  if (next.borderWidthPx !== undefined) next.borderWidthPx = clampNumber(next.borderWidthPx, 0, 6, 1);
  if (next.fontSizePx !== undefined) next.fontSizePx = clampNumber(next.fontSizePx, 11, 64, 16);
  if (next.lineHeight !== undefined) next.lineHeight = clampNumber(next.lineHeight, 1.1, 2.4, 1.6);
  if (next.letterSpacingEm !== undefined) next.letterSpacingEm = clampNumber(next.letterSpacingEm, -0.04, 0.18, 0);
  if (next.opacity !== undefined) next.opacity = clampNumber(next.opacity, 0.4, 1, 1);
  return next;
}

export function buildBlockCraftInlineStyle(craft?: BlockCraftStyle): React.CSSProperties {
  if (!craft) return {};
  const c = clampBlockCraftStyle(craft);
  const style: React.CSSProperties = {};
  if (c.textAlign) style.textAlign = c.textAlign;
  if (c.minHeightPx !== undefined) style.minHeight = `${c.minHeightPx}px`;
  if (c.paddingX !== undefined) {
    style.paddingLeft = `${c.paddingX}px`;
    style.paddingRight = `${c.paddingX}px`;
  }
  if (c.paddingY !== undefined) {
    style.paddingTop = `${c.paddingY}px`;
    style.paddingBottom = `${c.paddingY}px`;
  }
  if (c.marginTopPx !== undefined) style.marginTop = `${c.marginTopPx}px`;
  if (c.marginBottomPx !== undefined) style.marginBottom = `${c.marginBottomPx}px`;
  if (c.borderRadiusPx !== undefined) style.borderRadius = `${c.borderRadiusPx}px`;
  if (c.borderStyle) {
    style.borderStyle = c.borderStyle;
    if (c.borderStyle === 'none') {
      style.borderWidth = '0px';
    } else if (c.borderWidthPx !== undefined) {
      style.borderWidth = `${c.borderWidthPx}px`;
    }
  } else if (c.borderWidthPx !== undefined) {
    style.borderWidth = `${c.borderWidthPx}px`;
  }
  if (c.borderColor) style.borderColor = c.borderColor;
  if (c.backgroundColor) style.backgroundColor = c.backgroundColor;
  if (c.textColor) style.color = c.textColor;
  if (c.fontFamily) style.fontFamily = c.fontFamily;
  if (c.fontSizePx !== undefined) style.fontSize = `${c.fontSizePx}px`;
  if (c.fontWeight !== undefined) style.fontWeight = c.fontWeight;
  if (c.lineHeight !== undefined) style.lineHeight = c.lineHeight;
  if (c.letterSpacingEm !== undefined) style.letterSpacing = `${c.letterSpacingEm}em`;
  if (c.opacity !== undefined && c.opacity < 1) style.opacity = c.opacity;
  if (c.shadow === 'none') style.boxShadow = 'none';
  else if (c.shadow === 'sm') style.boxShadow = '0 1px 3px rgba(0,0,0,0.08)';
  else if (c.shadow === 'md') style.boxShadow = '0 8px 24px rgba(0,0,0,0.12)';
  else if (c.shadow === 'lg') style.boxShadow = '0 18px 42px rgba(0,0,0,0.22)';
  return style;
}

export interface StoredWorkspaceUiDefaults {
  headerConfig?: Partial<DocumentHeaderConfig>;
  canvasStyle?: Partial<DocumentCanvasStyleConfig>;
}

export function loadWorkspaceUiDefaults(): StoredWorkspaceUiDefaults {
  try {
    const raw = localStorage.getItem(WORKSPACE_UI_DEFAULTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveWorkspaceUiDefaults(defaults: StoredWorkspaceUiDefaults): void {
  try {
    localStorage.setItem(WORKSPACE_UI_DEFAULTS_KEY, JSON.stringify(defaults));
  } catch {}
}

export const BLOCK_CRAFT_PRESETS: Array<{
  id: string;
  label: string;
  style: BlockCraftStyle;
}> = [
  {
    id: 'editorial-clean',
    label: 'Frameless Ink',
    style: {
      borderStyle: 'none',
      backgroundColor: 'transparent',
      paddingX: 4,
      paddingY: 6,
      shadow: 'none',
    },
  },
  {
    id: 'studio-card',
    label: 'Elevated Card',
    style: {
      borderStyle: 'solid',
      borderWidthPx: 1,
      borderRadiusPx: 20,
      paddingX: 22,
      paddingY: 18,
      shadow: 'md',
    },
  },
  {
    id: 'hero-callout',
    label: 'Accent Banner',
    style: {
      textAlign: 'center',
      paddingX: 28,
      paddingY: 24,
      borderRadiusPx: 24,
      borderStyle: 'solid',
      borderWidthPx: 1,
      borderColor: '#6366f1',
      backgroundColor: 'rgba(99, 102, 241, 0.10)',
      fontWeight: 700,
      shadow: 'sm',
    },
  },
  {
    id: 'blueprint-dashed',
    label: 'Blueprint Box',
    style: {
      borderStyle: 'dashed',
      borderWidthPx: 2,
      borderColor: '#0ea5e9',
      backgroundColor: 'rgba(14, 165, 233, 0.06)',
      borderRadiusPx: 14,
      paddingX: 18,
      paddingY: 14,
    },
  },
];
