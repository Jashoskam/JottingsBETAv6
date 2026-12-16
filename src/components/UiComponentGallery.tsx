import React, { useState } from 'react';
import { ArrowUpRight, Layers, Play, Sigma } from 'lucide-react';
import { UI_COMPONENT_SHOWCASE, UiComponentShowcaseItem } from '../utils/uiComponentShowcase';
import type { CanvasWidgetType } from '../utils/canvasApiConfig';
import {
  RealWorkspaceBlockPreview,
  type RealBlockPreviewKind,
} from './RealWorkspaceBlockPreview';

interface UiComponentGalleryProps {
  compact?: boolean;
  excludeIds?: Array<UiComponentShowcaseItem['id']>;
  onTryWidget?: (widget: CanvasWidgetType) => void;
  onOpenDocs?: () => void;
}

const LIVE_BLOCK_PREVIEW_MAP: Partial<Record<UiComponentShowcaseItem['id'], RealBlockPreviewKind>> = {
  canvas: 'canvas',
  latex: 'latex',
  code: 'code',
  diagram: 'diagram',
  table: 'table',
};

const ComponentPreviewFrame: React.FC<{ item: UiComponentShowcaseItem }> = ({ item }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const liveKind = LIVE_BLOCK_PREVIEW_MAP[item.id];

  if (liveKind) {
    return (
      <div className="relative w-full bg-slate-50 dark:bg-[#090b10] border-b border-slate-200 dark:border-white/[0.08]">
        <RealWorkspaceBlockPreview kind={liveKind} compact={false} />
      </div>
    );
  }

  if (item.imageSrc && !imgFailed) {
    return (
      <div className="relative aspect-video w-full bg-slate-100 dark:bg-[#07090F] border-b border-slate-200 dark:border-white/[0.08] overflow-hidden">
        <img
          src={item.imageSrc}
          alt={item.imageAlt}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.02]"
        />
      </div>
    );
  }

  return (
    <div className="relative aspect-video w-full bg-gradient-to-br from-slate-100 via-slate-50 to-white dark:from-[#0D1017] dark:via-[#090B11] dark:to-[#05060A] border-b border-slate-200 dark:border-white/[0.08] p-6 flex flex-col items-center justify-center text-center gap-2">
      {item.id === 'latex' ? (
        <Sigma className="w-7 h-7 text-sky-600 dark:text-sky-400" />
      ) : (
        <Layers className="w-7 h-7 text-sky-600 dark:text-sky-400" />
      )}
      <div className="text-sm font-semibold text-slate-900 dark:text-white">{item.title}</div>
      <div className="text-xs text-slate-500 dark:text-slate-400">{item.subtitle}</div>
    </div>
  );
};

export const UiComponentGallery: React.FC<UiComponentGalleryProps> = ({
  compact = false,
  excludeIds = [],
  onTryWidget,
  onOpenDocs,
}) => {
  const excludedSet = new Set<UiComponentShowcaseItem['id']>(['usage-profile', ...excludeIds]);
  const visibleItems = UI_COMPONENT_SHOWCASE.filter((item) => !excludedSet.has(item.id));

  if (visibleItems.length === 0) return null;

  return (
    <div className={compact ? 'grid grid-cols-1 md:grid-cols-2 gap-4' : 'grid grid-cols-1 lg:grid-cols-12 gap-5'}>
      {visibleItems.map((item, idx) => {
        const colSpanClass = compact
          ? ''
          : visibleItems.length === 1
          ? 'lg:col-span-12'
          : visibleItems.length === 2
          ? 'lg:col-span-6'
          : visibleItems.length === 3
          ? idx === 2
            ? 'lg:col-span-12'
            : 'lg:col-span-6'
          : 'lg:col-span-6';

        return (
          <article
            key={item.id}
            className={`${colSpanClass} group rounded-2xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0B0D13] overflow-hidden flex flex-col justify-between transition-colors hover:border-sky-400/50 dark:hover:border-sky-400/35 shadow-sm dark:shadow-none`}
          >
            <div>
              <ComponentPreviewFrame item={item} />
              <div className="p-5 space-y-2.5">
                <div className="text-xs text-sky-700 dark:text-sky-300/80 font-medium">{item.subtitle}</div>
                <h3 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white tracking-tight">
                  {item.title}
                </h3>
                <p className="text-xs sm:text-[13px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  {item.description}
                </p>
              </div>
            </div>

            <div className="px-5 pb-5 pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/80 dark:border-white/[0.06]">
              <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                {item.highlights.map((h, i) => (
                  <React.Fragment key={h}>
                    {i > 0 && <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">·</span>}
                    <span>{h}</span>
                  </React.Fragment>
                ))}
              </div>

              {item.sdkWidget && onTryWidget ? (
                <button
                  type="button"
                  onClick={() => onTryWidget(item.sdkWidget!)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 dark:text-sky-300 hover:text-slate-950 dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Play className="w-3 h-3" />
                  <span>Try live</span>
                </button>
              ) : onOpenDocs ? (
                <button
                  type="button"
                  onClick={onOpenDocs}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 dark:text-sky-300 hover:text-slate-950 dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span>Inspect API</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              ) : null}
            </div>
          </article>
        );
      })}
    </div>
  );
};
