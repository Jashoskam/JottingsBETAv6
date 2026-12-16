import React, { useState } from 'react';
import { FileText, ArrowRight } from 'lucide-react';
import { JotDocument } from '../types';
import { normalizeJottingLookupKey } from '../utils/wikilinkParser';

interface WikilinkPillProps {
  targetTitle: string;
  allDocs: JotDocument[];
  onSelectDocument: (docId: string) => void;
}

export const WikilinkPill: React.FC<WikilinkPillProps> = ({
  targetTitle,
  allDocs,
  onSelectDocument,
}) => {
  const [isHovered, setIsHovered] = useState(false);

  // Find target doc using canonical lookup key (handles [[Title|Alias]], [[Title#Heading]], [[Title.md]], and slugs)
  const targetDoc = React.useMemo(() => {
    const lookupKey = normalizeJottingLookupKey(targetTitle);
    const trimmedRaw = targetTitle.trim();
    return allDocs.find((d) => {
      if (d.id === trimmedRaw) return true;
      if (lookupKey && normalizeJottingLookupKey(d.title || '') === lookupKey) return true;
      if (lookupKey && d.shareSlug && normalizeJottingLookupKey(d.shareSlug) === lookupKey) return true;
      return false;
    });
  }, [allDocs, targetTitle]);

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (targetDoc) {
      onSelectDocument(targetDoc.id);
    }
  };

  // Extract snippet preview from first non-empty block
  const previewSnippet = React.useMemo(() => {
    if (!targetDoc) return 'Document not found in workspace.';
    const block = targetDoc.blocks.find((b) => b.content && b.content.trim().length > 0);
    if (block && block.content) {
      return block.content.length > 100
        ? `${block.content.substring(0, 100)}...`
        : block.content;
    }
    return 'Empty notebook document.';
  }, [targetDoc]);

  return (
    <span
      className="relative inline-block my-0.5 mx-0.5"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <button
        type="button"
        onClick={handleClick}
        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
          targetDoc
            ? 'bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/70 dark:hover:bg-indigo-900 border border-indigo-200 dark:border-indigo-700/70 text-indigo-700 dark:text-indigo-200'
            : 'bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-700/60 text-amber-800 dark:text-amber-300'
        }`}
      >
        <FileText className="w-3 h-3 shrink-0" />
        <span>[[{targetTitle}]]</span>
      </button>

      {/* Hover Preview Popover */}
      {isHovered && targetDoc && (
        <div className="absolute left-0 bottom-full mb-1.5 w-64 p-3 bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-700 rounded-xl shadow-xl z-50 text-xs text-slate-900 dark:text-white space-y-2 pointer-events-auto">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-neutral-800 pb-1.5">
            <span className="font-semibold truncate text-indigo-600 dark:text-indigo-300">{targetDoc.title}</span>
            <span className="text-[10px] text-slate-500 dark:text-neutral-400 tabular-nums">{targetDoc.blocks.length} blocks</span>
          </div>

          <p className="text-[11px] text-slate-600 dark:text-neutral-300 line-clamp-3 italic">
            "{previewSnippet}"
          </p>

          {targetDoc.tags && targetDoc.tags.length > 0 && (
            <div className="flex items-center gap-1 flex-wrap">
              {targetDoc.tags.map((t) => (
                <span
                  key={t}
                  className="px-1.5 py-0.5 bg-slate-100 dark:bg-neutral-800 text-slate-700 dark:text-neutral-300 rounded text-[9.5px]"
                >
                  #{t}
                </span>
              ))}
            </div>
          )}

          <div className="pt-1 border-t border-slate-200 dark:border-neutral-800 flex items-center justify-between text-[10px] text-slate-500 dark:text-neutral-400">
            <span>Click to navigate</span>
            <ArrowRight className="w-3 h-3 text-indigo-500 dark:text-indigo-400" />
          </div>
        </div>
      )}
    </span>
  );
};
