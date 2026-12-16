import React from 'react';
import { Layers, ExternalLink, RefreshCw, AlertCircle } from 'lucide-react';
import { JotDocument, ContentBlock } from '../types';
import { findSourceBlockByTransclusion } from '../utils/wikilinkParser';
import { FormattedContent } from './FormattedContent';

interface TranscludedBlockViewProps {
  sourceBlockId: string;
  allDocs: JotDocument[];
  onSelectDocument: (docId: string) => void;
}

export const TranscludedBlockView: React.FC<TranscludedBlockViewProps> = ({
  sourceBlockId,
  allDocs,
  onSelectDocument,
}) => {
  const { sourceBlock, sourceDoc } = React.useMemo(() => {
    return findSourceBlockByTransclusion(sourceBlockId, allDocs);
  }, [sourceBlockId, allDocs]);

  if (!sourceBlock || !sourceDoc) {
    return (
      <div className="p-3 bg-neutral-900 border border-neutral-800 rounded-lg text-xs text-neutral-400 flex items-center gap-2">
        <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
        <span>Transclusion source block (<code>{sourceBlockId}</code>) not found in workspace.</span>
      </div>
    );
  }

  return (
    <div className="my-2 border border-indigo-500/40 bg-neutral-900/90 rounded-xl overflow-hidden shadow-md">
      {/* Transclusion Header Badge */}
      <div className="px-3 py-1.5 bg-indigo-950/80 border-b border-indigo-800/50 flex items-center justify-between text-xs">
        <div className="flex items-center gap-1.5 text-indigo-200 font-bold">
          <Layers className="w-3.5 h-3.5 text-indigo-400 animate-pulse" />
          <span>Live Transclusion</span>
          <span className="text-[10px] text-neutral-400 font-mono">({sourceBlock.type})</span>
        </div>

        <button
          onClick={() => onSelectDocument(sourceDoc.id)}
          className="flex items-center gap-1 text-[11px] font-semibold text-indigo-300 hover:text-white transition-colors cursor-pointer"
        >
          <span>Source: {sourceDoc.title}</span>
          <ExternalLink className="w-3 h-3" />
        </button>
      </div>

      {/* Render Live Content */}
      <div className="p-3 bg-neutral-950/60 text-xs text-white">
        {sourceBlock.content ? (
          <FormattedContent
            content={sourceBlock.content}
            allDocs={allDocs}
            onSelectDocument={onSelectDocument}
          />
        ) : sourceBlock.equationLatex ? (
          <div className="p-2 bg-neutral-900 rounded font-mono text-indigo-300">
            {sourceBlock.equationLatex}
          </div>
        ) : (
          <p className="text-neutral-500 italic">No text content in source block.</p>
        )}
      </div>
    </div>
  );
};
