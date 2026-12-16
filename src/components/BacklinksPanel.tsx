import React, { useState, useMemo } from 'react';
import { 
  Link2, 
  FileText, 
  ArrowRight, 
  Sparkles, 
  Plus, 
  Search, 
  Zap, 
  Sigma, 
  Layers, 
  ExternalLink,
  Tag,
  Share2,
  Atom,
  Link as LinkIcon,
  Copy,
  Check
} from 'lucide-react';
import { JotDocument, ContentBlock } from '../types';
import { computeBacklinks, extractWikilinks, DocumentBacklink } from '../utils/wikilinkParser';

interface BacklinksPanelProps {
  currentDocument: JotDocument;
  allDocs: JotDocument[];
  onSelectDocument: (docId: string) => void;
  onAddConceptWikilink?: (conceptTitle: string, targetDocId?: string) => void;
  onAddBlockToDoc?: (type: ContentBlock['type'], content: string) => void;
}

export const BacklinksPanel: React.FC<BacklinksPanelProps> = ({
  currentDocument,
  allDocs,
  onSelectDocument,
  onAddConceptWikilink,
  onAddBlockToDoc,
}) => {
  const [activeTab, setActiveTab] = useState<'backlinks' | 'outgoing' | 'synthesizer'>('backlinks');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSynthesizeTarget, setSelectedSynthesizeTarget] = useState<JotDocument | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Incoming backlinks
  const backlinks: DocumentBacklink[] = useMemo(() => {
    if (!currentDocument) return [];
    return computeBacklinks(currentDocument.title, currentDocument.id, allDocs);
  }, [currentDocument, allDocs]);

  // Outgoing wikilinks and tags from current document
  const outgoingConcepts = useMemo(() => {
    if (!currentDocument) return [];
    const conceptsMap = new Map<string, { title: string; docId?: string; type: 'doc' | 'concept' }>();

    currentDocument.blocks.forEach((block) => {
      const text = block.content || block.equationLatex || '';
      const matches = extractWikilinks(text);
      matches.forEach((m) => {
        const title = m.targetTitle;
        const targetDoc = allDocs.find((d) => d.title.toLowerCase().trim() === title.toLowerCase().trim());
        conceptsMap.set(title.toLowerCase(), {
          title,
          docId: targetDoc?.id,
          type: targetDoc ? 'doc' : 'concept',
        });
      });
    });

    (currentDocument.tags || []).forEach((t) => {
      if (!conceptsMap.has(t.toLowerCase())) {
        conceptsMap.set(t.toLowerCase(), {
          title: `#${t}`,
          type: 'concept',
        });
      }
    });

    return Array.from(conceptsMap.values());
  }, [currentDocument, allDocs]);

  // Real-time Concept Synthesis between current document & target document
  const synthesisResult = useMemo(() => {
    if (!selectedSynthesizeTarget || !currentDocument) return null;

    const sourceEquations = currentDocument.blocks
      .filter((b) => b.equationLatex || b.type === 'latex')
      .map((b) => b.equationLatex || b.content);

    const targetEquations = selectedSynthesizeTarget.blocks
      .filter((b) => b.equationLatex || b.type === 'latex')
      .map((b) => b.equationLatex || b.content);

    const sharedTags = (currentDocument.tags || []).filter((t) =>
      (selectedSynthesizeTarget.tags || []).includes(t)
    );

    const isDirectlyLinked =
      outgoingConcepts.some((c) => c.docId === selectedSynthesizeTarget.id) ||
      backlinks.some((b) => b.sourceDocId === selectedSynthesizeTarget.id);

    return {
      sharedTags,
      isDirectlyLinked,
      sourceEquations,
      targetEquations,
      bridgeSummary: `Realtime concept bridge generated between "${currentDocument.title}" and "${selectedSynthesizeTarget.title}". ${
        sharedTags.length > 0 ? `Shared domains: ${sharedTags.join(', ')}.` : ''
      } ${isDirectlyLinked ? 'Direct bi-directional wikilink connection active.' : 'Connected via global workspace graph.'}`,
    };
  }, [selectedSynthesizeTarget, currentDocument, outgoingConcepts, backlinks]);

  const handleQuickAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim() || !onAddConceptWikilink) return;
    onAddConceptWikilink(searchQuery.trim(), currentDocument.id);
    setSearchQuery('');
  };

  const handleCopyTransclusion = (blockId: string) => {
    const text = `(( ${blockId} ))`;
    navigator.clipboard.writeText(text);
    setCopiedId(blockId);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleInsertTransclusion = (blockId: string, blockContent: string) => {
    if (onAddBlockToDoc) {
      onAddBlockToDoc('paragraph', `(( ${blockId} ))`);
    }
  };

  return (
    <div className="bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 rounded-2xl p-3 space-y-3 text-xs text-slate-900 dark:text-white shadow-sm dark:shadow-xl">
      {/* Realtime Quick Link Input */}
      {onAddConceptWikilink && (
        <form onSubmit={handleQuickAddSubmit} className="flex items-center gap-1.5 bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded-xl p-1.5 focus-within:border-indigo-500 transition-all">
          <Search className="w-3.5 h-3.5 text-slate-400 dark:text-neutral-400 ml-1 shrink-0" />
          <input
            type="text"
            placeholder="Link concept in realtime... e.g. [[Neural Nets]]"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="bg-transparent text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-neutral-500 focus:outline-none w-full"
          />
          <button
            type="submit"
            disabled={!searchQuery.trim()}
            className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white rounded-lg text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer shrink-0"
          >
            <Plus className="w-3 h-3" />
            <span>Link</span>
          </button>
        </form>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-1 bg-slate-100 dark:bg-neutral-950 p-1 rounded-xl border border-slate-200 dark:border-neutral-800/80">
        <button
          onClick={() => setActiveTab('backlinks')}
          className={`flex-1 py-1.5 text-[11px] font-bold rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1 ${
            activeTab === 'backlinks'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Link2 className="w-3 h-3" />
          <span>Backlinks ({backlinks.length})</span>
        </button>
        <button
          onClick={() => setActiveTab('outgoing')}
          className={`flex-1 py-1.5 text-[11px] font-bold rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1 ${
            activeTab === 'outgoing'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Share2 className="w-3 h-3" />
          <span>Outgoing ({outgoingConcepts.length})</span>
        </button>
        <button
          onClick={() => setActiveTab('synthesizer')}
          className={`flex-1 py-1.5 text-[11px] font-bold rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1 ${
            activeTab === 'synthesizer'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Atom className="w-3 h-3 text-sky-500 dark:text-sky-400" />
          <span>Synthesizer</span>
        </button>
      </div>

      {/* Tab 1: Backlinks */}
      {activeTab === 'backlinks' && (
        <div className="space-y-2">
          {backlinks.length === 0 ? (
            <div className="text-center py-5 px-3 bg-slate-50 dark:bg-neutral-950 rounded-xl border border-slate-200 dark:border-neutral-800/60 space-y-1.5">
              <Sparkles className="w-5 h-5 mx-auto text-indigo-600 dark:text-indigo-400" />
              <p className="font-bold text-slate-700 dark:text-neutral-300">No incoming backlinks yet</p>
              <p className="text-[10.5px] text-slate-500 dark:text-neutral-400">
                Mention <code className="text-indigo-700 dark:text-indigo-300 font-mono">[[{currentDocument.title}]]</code> in another notebook to auto-connect them in real time.
              </p>
            </div>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {backlinks.map((link, idx) => (
                <div
                  key={`${link.sourceDocId}-${idx}`}
                  className="p-2.5 bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 hover:border-slate-300 dark:hover:border-neutral-700 rounded-xl transition-all space-y-1.5 group"
                >
                  <div className="flex items-center justify-between">
                    <button
                      onClick={() => onSelectDocument(link.sourceDocId)}
                      className="font-bold text-indigo-700 dark:text-indigo-300 group-hover:text-indigo-600 dark:group-hover:text-indigo-200 flex items-center gap-1.5 text-xs text-left cursor-pointer hover:underline truncate"
                    >
                      <FileText className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                      <span className="truncate">{link.sourceDocTitle}</span>
                    </button>

                    {link.sourceBlockId && (
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => handleCopyTransclusion(link.sourceBlockId!)}
                          className="p-1 bg-white dark:bg-neutral-900 hover:bg-slate-100 dark:hover:bg-neutral-800 text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white rounded border border-slate-200 dark:border-neutral-800 text-[10px] font-mono cursor-pointer flex items-center gap-1"
                          title="Copy Transclusion Tag"
                        >
                          {copiedId === link.sourceBlockId ? (
                            <Check className="w-3 h-3 text-emerald-500 dark:text-emerald-400" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>((id))</span>
                        </button>

                        {onAddBlockToDoc && (
                          <button
                            onClick={() => handleInsertTransclusion(link.sourceBlockId!, link.snippet)}
                            className="p-1 bg-sky-50 dark:bg-sky-950 hover:bg-sky-100 dark:hover:bg-sky-900 text-sky-700 dark:text-sky-300 rounded border border-sky-200 dark:border-sky-800 text-[10px] font-bold cursor-pointer flex items-center gap-1"
                            title="Insert Live Transcluded Block into Document"
                          >
                            <Plus className="w-3 h-3" />
                            <span>Embed</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <p className="text-[11px] text-slate-600 dark:text-neutral-400 line-clamp-2 italic bg-white dark:bg-neutral-900/60 p-1.5 rounded-lg border border-slate-200 dark:border-neutral-800/40">
                    {link.snippet}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Outgoing Concepts */}
      {activeTab === 'outgoing' && (
        <div className="space-y-2">
          {outgoingConcepts.length === 0 ? (
            <div className="text-center py-5 px-3 bg-slate-50 dark:bg-neutral-950 rounded-xl border border-slate-200 dark:border-neutral-800/60 space-y-1.5">
              <Share2 className="w-5 h-5 mx-auto text-indigo-600 dark:text-indigo-400" />
              <p className="font-bold text-slate-700 dark:text-neutral-300">No outgoing concepts</p>
              <p className="text-[10.5px] text-slate-500 dark:text-neutral-400">
                Type <code className="text-indigo-700 dark:text-indigo-300 font-mono">[[Concept Name]]</code> in your blocks to create live concept links.
              </p>
            </div>
          ) : (
            <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
              {outgoingConcepts.map((item, idx) => (
                <div
                  key={idx}
                  className="p-2 bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded-xl flex items-center justify-between gap-2 hover:border-slate-300 dark:hover:border-neutral-700 transition-all"
                >
                  <div className="flex items-center gap-2 truncate">
                    {item.type === 'doc' ? (
                      <FileText className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                    ) : (
                      <Tag className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    )}
                    <span className="font-semibold text-slate-900 dark:text-white truncate text-xs">{item.title}</span>
                  </div>

                  <div className="flex items-center gap-1">
                    {item.docId && (
                      <button
                        onClick={() => onSelectDocument(item.docId!)}
                        className="p-1 bg-white dark:bg-neutral-900 hover:bg-slate-100 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-300 rounded-md border border-slate-200 dark:border-neutral-800 cursor-pointer text-[11px] flex items-center gap-1 font-bold"
                      >
                        <ExternalLink className="w-3 h-3 text-sky-600 dark:text-sky-400" />
                        <span>Open</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Realtime Concept Synthesizer */}
      {activeTab === 'synthesizer' && (
        <div className="space-y-3">
          <p className="text-[11px] text-slate-500 dark:text-neutral-400">
            Select another notebook in your workspace to synthesize real-time mathematical & concept relations:
          </p>

          <select
            value={selectedSynthesizeTarget?.id || ''}
            onChange={(e) => {
              const target = allDocs.find((d) => d.id === e.target.value);
              setSelectedSynthesizeTarget(target || null);
            }}
            className="w-full bg-white dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded-xl p-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
          >
            <option value="">Select Target Notebook...</option>
            {allDocs
              .filter((d) => d.id !== currentDocument.id)
              .map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.title}
                </option>
              ))}
          </select>

          {synthesisResult && selectedSynthesizeTarget ? (
            <div className="p-3 bg-slate-50 dark:bg-neutral-950 border border-indigo-200 dark:border-indigo-900/60 rounded-xl space-y-2.5">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-neutral-800 pb-1.5">
                <span className="font-bold text-sky-700 dark:text-sky-400 flex items-center gap-1.5 text-xs">
                  <Zap className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                  Concept Bridge
                </span>
                <span className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800">
                  Live Computed
                </span>
              </div>

              <p className="text-[11px] text-slate-700 dark:text-neutral-300 leading-relaxed">
                {synthesisResult.bridgeSummary}
              </p>

              {synthesisResult.sourceEquations.length > 0 && (
                <div className="space-y-1 pt-1">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-neutral-400 flex items-center gap-1">
                    <Sigma className="w-3 h-3 text-amber-600 dark:text-amber-400" /> Source Formulas
                  </span>
                  <div className="p-1.5 bg-white dark:bg-neutral-900 rounded-lg text-[10.5px] font-mono text-amber-700 dark:text-amber-300 border border-slate-200 dark:border-neutral-800 truncate">
                    {synthesisResult.sourceEquations[0]}
                  </div>
                </div>
              )}

              {onAddBlockToDoc && (
                <button
                  onClick={() =>
                    onAddBlockToDoc(
                      'paragraph',
                      `Concept Synthesis Bridge between [[${currentDocument.title}]] and [[${selectedSynthesizeTarget.title}]]: ${synthesisResult.bridgeSummary}`
                    )
                  }
                  className="w-full py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 shadow-sm"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Insert Bridge Summary to Notebook</span>
                </button>
              )}
            </div>
          ) : (
            <div className="text-center py-4 text-slate-500 dark:text-neutral-500 text-[11px]">
              Choose a notebook above to calculate cross-concept bridge & shared equations.
            </div>
          )}
        </div>
      )}
    </div>
  );
};
