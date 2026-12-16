import React, { useState, useEffect } from 'react';
import { JotDocument } from '../types';
import { exportDocumentToMarkdown, importMarkdownToDocument } from '../utils/markdownUtils';
import { Code2, Copy, Check, Sparkles, FileText, Zap, LayoutGrid, Terminal } from 'lucide-react';

interface SourceModeEditorProps {
  document: JotDocument;
  onUpdateDocumentMarkdown: (markdownText: string) => void;
  onSwitchToLivePreview: () => void;
  showLineNumbers?: boolean;
}

export const SourceModeEditor: React.FC<SourceModeEditorProps> = ({
  document,
  onUpdateDocumentMarkdown,
  onSwitchToLivePreview,
  showLineNumbers = true,
}) => {
  const [rawMarkdown, setRawMarkdown] = useState<string>(() => exportDocumentToMarkdown(document));
  const [copied, setCopied] = useState(false);

  // Sync internal rawMarkdown when document changes externally (unless user is actively typing)
  useEffect(() => {
    const exported = exportDocumentToMarkdown(document);
    setRawMarkdown(exported);
  }, [document.id]);

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setRawMarkdown(val);
    onUpdateDocumentMarkdown(val);
  };

  const handleCopyRaw = () => {
    navigator.clipboard.writeText(rawMarkdown);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const lines = rawMarkdown.split('\n');

  return (
    <div className="w-full flex-1 flex flex-col min-h-0 bg-[#090a0f] border border-neutral-800 rounded-2xl overflow-hidden shadow-2xl my-2">
      {/* Top Source Mode Toolbar */}
      <div className="px-4 py-2.5 bg-[#12131b] border-b border-neutral-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2">
          <span className="px-2.5 py-1 rounded-md bg-[#5855E5]/20 border border-[#5855E5]/50 text-[#AFA9FF] text-xs font-mono font-bold flex items-center gap-1.5">
            <Code2 className="w-3.5 h-3.5 text-[#7C78F3] animate-pulse" />
            <span>SOURCE MODE</span>
          </span>
          <span className="text-xs text-neutral-400 font-mono hidden sm:inline">
            Editing raw Markdown syntax for &quot;{document.title}&quot;
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopyRaw}
            className="px-2.5 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white text-xs font-mono font-medium transition-all flex items-center gap-1.5 cursor-pointer"
            title="Copy Raw Markdown"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Copy Raw'}</span>
          </button>

          <button
            type="button"
            onClick={onSwitchToLivePreview}
            className="px-3 py-1 rounded-lg bg-gradient-to-r from-[#5855E5] via-[#7C78F3] to-[#AFA9FF] text-white text-xs font-semibold shadow-md hover:opacity-90 transition-all flex items-center gap-1.5 cursor-pointer"
            title="Switch to Interactive Live Preview Mode"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Live Preview</span>
          </button>
        </div>
      </div>

      {/* Editor Main Canvas with Line Numbers */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {/* Line Numbers Column */}
        {showLineNumbers && (
          <div className="w-12 bg-[#0c0d12] border-r border-neutral-800/80 py-4 text-right pr-3 select-none font-mono text-xs text-neutral-600 leading-relaxed overflow-hidden shrink-0">
            {lines.map((_, idx) => (
              <div key={`line-${idx + 1}`}>{idx + 1}</div>
            ))}
          </div>
        )}

        {/* Text Area Raw Markdown Input */}
        <textarea
          value={rawMarkdown}
          onChange={handleChange}
          spellCheck={false}
          className="flex-1 w-full h-full bg-[#090a0f] text-neutral-100 font-mono text-xs md:text-sm leading-relaxed p-4 focus:outline-none resize-none custom-scrollbar selection:bg-[#5855E5]/40 selection:text-white"
          placeholder="Type or paste raw Markdown content here... (# Heading, **bold**, [[Wikilink]], $$math$$)"
        />
      </div>

      {/* Bottom Status & Quick Syntax Reference Bar */}
      <div className="px-4 py-1.5 bg-[#0e0f15] border-t border-neutral-800/80 flex flex-wrap items-center justify-between text-[11px] font-mono text-neutral-400 gap-2 shrink-0">
        <div className="flex items-center gap-3">
          <span>{lines.length} lines</span>
          <span>{rawMarkdown.length} characters</span>
        </div>
        <div className="flex items-center gap-2 text-neutral-500">
          <span>Markdown Syntax:</span>
          <span className="text-[#A09BFD]"># Heading</span>
          <span className="text-[#837FF5]">**bold**</span>
          <span className="text-[#6E6AEE]">[[Wikilink]]</span>
          <span className="text-emerald-400">- [ ] Task</span>
          <span className="text-amber-400">$$Math$$</span>
        </div>
      </div>
    </div>
  );
};
