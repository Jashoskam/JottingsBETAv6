import React from 'react';
import { FileText, Sparkles, Tag, Clock, Link2, ArrowRight, Plus } from 'lucide-react';
import { JotDocument } from '../types';

interface WikilinkAutocompleteMenuProps {
  query: string;
  isOpen: boolean;
  documents: JotDocument[];
  currentDocId?: string;
  selectedIndex?: number;
  onSelect?: (doc: JotDocument) => void;
  onSelectDocument?: (doc: JotDocument) => void;
  onCreateAndSelect?: (title: string) => void;
  onClose: () => void;
  position?: { top: number; left: number };
}

export const WikilinkAutocompleteMenu: React.FC<WikilinkAutocompleteMenuProps> = ({
  query,
  isOpen,
  documents,
  currentDocId,
  selectedIndex = 0,
  onSelect,
  onSelectDocument,
  onCreateAndSelect,
  position,
}) => {
  const handleSelect = onSelectDocument || onSelect || (() => {});
  if (!isOpen) return null;

  const rawQuery = query.replace(/^\[\[/, '').trim();
  const cleanQuery = rawQuery.toLowerCase();

  // Filter out current document and match query
  const filteredDocs = documents.filter((doc) => {
    if (doc.id === currentDocId) return false;
    if (!cleanQuery) return true;
    return (
      doc.title.toLowerCase().includes(cleanQuery) ||
      doc.tags.some((t) => t.toLowerCase().includes(cleanQuery)) ||
      doc.blocks.some((b) => b.content && b.content.toLowerCase().includes(cleanQuery))
    );
  });

  const hasExactMatch =
    !!cleanQuery &&
    documents.some((doc) => doc.title.toLowerCase().trim() === cleanQuery);

  return (
    <div
      className="fixed z-50 w-80 bg-neutral-900/95 border border-indigo-500/50 rounded-2xl shadow-2xl backdrop-blur-md overflow-hidden text-xs text-neutral-200 py-1 font-sans transition-all animate-in fade-in zoom-in-95"
      style={{
        top: position ? `${position.top}px` : '100%',
        left: position ? `${position.left}px` : '0px',
      }}
    >
      {/* Header */}
      <div className="px-3 py-1.5 bg-neutral-950/90 border-b border-neutral-800 flex items-center justify-between text-[11px] text-indigo-400 font-bold">
        <span className="flex items-center gap-1.5">
          <Link2 className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
          <span>Link to Jotting</span>
        </span>
        <span className="text-[10px] text-neutral-500 font-mono">↑↓ Navigate · ↵ Select</span>
      </div>

      {/* Options List */}
      <div className="max-h-60 overflow-y-auto py-1 scrollbar-thin scrollbar-thumb-neutral-700 space-y-0.5">
        {filteredDocs.length === 0 ? (
          <div className="px-3 py-2.5 text-center text-neutral-500 text-[11px]">
            No matching jottings found in workspace.
          </div>
        ) : (
          filteredDocs.map((doc, idx) => {
            const isSelected = idx === selectedIndex % filteredDocs.length;
            const snippet =
              doc.blocks.find((b) => b.content && b.content.trim().length > 0)?.content ||
              'Empty notebook document';
            const cleanSnippet = snippet.length > 70 ? `${snippet.substring(0, 70)}...` : snippet;

            return (
              <button
                key={doc.id}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleSelect(doc);
                }}
                className={`w-full text-left px-3 py-2 cursor-pointer transition-all flex flex-col gap-1 ${
                  isSelected
                    ? 'bg-indigo-950/80 text-white border-l-2 border-indigo-400 pl-3.5'
                    : 'hover:bg-neutral-800/60 text-neutral-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-bold truncate text-[11.5px] text-indigo-200">
                    <FileText className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                    <span>[[{doc.title}]]</span>
                  </div>
                  <span className="text-[9.5px] font-mono text-neutral-500 shrink-0 flex items-center gap-1">
                    <Clock className="w-3 h-3 text-neutral-600" />
                    {doc.updatedAt ? new Date(doc.updatedAt).toLocaleDateString() : 'Recent'}
                  </span>
                </div>

                {/* Inline Snippet Preview */}
                <p className="text-[10.5px] text-neutral-400 line-clamp-1 italic font-mono pl-5">
                  "{cleanSnippet}"
                </p>

                {/* Tags */}
                {doc.tags && doc.tags.length > 0 && (
                  <div className="flex items-center gap-1 pl-5">
                    {doc.tags.slice(0, 3).map((tag) => (
                      <span
                        key={tag}
                        className="text-[9px] px-1.5 py-0.2 rounded bg-neutral-950 text-indigo-300 border border-indigo-900/60 font-mono"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}
              </button>
            );
          })
        )}

        {onCreateAndSelect && rawQuery.length > 0 && !hasExactMatch && (
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              onCreateAndSelect(rawQuery);
            }}
            className="w-full text-left px-3 py-2 mt-1 border-t border-neutral-800 bg-indigo-950/40 hover:bg-indigo-900/50 text-indigo-200 hover:text-white cursor-pointer flex items-center gap-2 transition-colors"
          >
            <Plus className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
            <span className="truncate font-semibold">Create &amp; link [[{rawQuery}]]</span>
          </button>
        )}
      </div>

      {/* Footer hint */}
      <div className="px-3 py-1 bg-neutral-950/90 border-t border-neutral-800 text-[9.5px] text-neutral-400 flex items-center justify-between font-mono">
        <span className="flex items-center gap-1 text-emerald-400">
          <Sparkles className="w-3 h-3" /> Auto-Sync Backlinks
        </span>
        <span className="text-neutral-500">2-Way Connected</span>
      </div>
    </div>
  );
};
