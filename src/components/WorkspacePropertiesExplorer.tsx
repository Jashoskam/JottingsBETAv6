import React, { useMemo, useState } from 'react';
import {
  Tag,
  Search,
  X,
  ChevronRight,
  ChevronDown,
  FileText,
  Calendar,
  CheckSquare,
  Sliders,
  Eye,
  EyeOff,
} from 'lucide-react';
import { DocumentProperty, JotDocument } from '../types';

interface WorkspacePropertiesExplorerProps {
  currentDocument?: JotDocument;
  allDocs?: JotDocument[];
  activeWorkspaceId?: string;
  viewMode?: 'edit' | 'reading' | 'mindmap' | 'graph';
  showPropertiesInReadingMode?: boolean;
  onTogglePropertiesInReadingMode?: () => void;
  onSelectDocument?: (docId: string, options?: { preserveReadingMode?: boolean }) => void;
  onUpdateTags?: (tags: string[]) => void;
  onUpdateProperties?: (properties: DocumentProperty[]) => void;
}

function getPropertyDotClass(key: string, value: unknown): string | null {
  const k = key.toLowerCase();
  const v = String(value || '').toLowerCase();
  if (k === 'status') {
    if (v === 'active' || v === 'published' || v === 'done' || v === 'complete') return 'bg-emerald-500';
    if (v === 'in review' || v === 'review' || v === 'pending') return 'bg-amber-500';
    if (v === 'blocked' || v === 'archived') return 'bg-rose-500';
    return 'bg-slate-400 dark:bg-neutral-500';
  }
  if (k === 'priority') {
    if (v === 'urgent' || v === 'critical') return 'bg-rose-500';
    if (v === 'high') return 'bg-amber-500';
    if (v === 'medium') return 'bg-indigo-500';
    return 'bg-slate-400 dark:bg-neutral-500';
  }
  return null;
}

export const WorkspacePropertiesExplorer: React.FC<WorkspacePropertiesExplorerProps> = ({
  currentDocument,
  allDocs = [],
  activeWorkspaceId,
  viewMode = 'edit',
  showPropertiesInReadingMode = true,
  onTogglePropertiesInReadingMode,
  onSelectDocument,
  onUpdateTags,
  onUpdateProperties,
}) => {
  const [filterQuery, setFilterQuery] = useState('');
  const [tagDraft, setTagDraft] = useState('');
  const [expandedTag, setExpandedTag] = useState<string | null>(null);
  const [expandedPropGroup, setExpandedPropGroup] = useState<string | null>(null);
  const [scope, setScope] = useState<'workspace' | 'all'>('workspace');

  const scopedDocs = useMemo(() => {
    const active = allDocs.filter((d) => !d.isDeleted);
    if (scope === 'all' || !activeWorkspaceId) return active;
    return active.filter((d) => !d.workspaceId || d.workspaceId === activeWorkspaceId);
  }, [allDocs, activeWorkspaceId, scope]);

  // Aggregate tags across scoped documents
  const tagIndex = useMemo(() => {
    const map = new Map<string, JotDocument[]>();
    scopedDocs.forEach((doc) => {
      const docTags = Array.isArray(doc.tags) ? doc.tags : [];
      docTags.forEach((rawTag) => {
        const clean = String(rawTag || '').trim();
        if (!clean) return;
        const existing = map.get(clean) || [];
        if (!existing.some((d) => d.id === doc.id)) {
          existing.push(doc);
        }
        map.set(clean, existing);
      });
    });

    const q = filterQuery.trim().toLowerCase();
    return Array.from(map.entries())
      .filter(([tag]) => !q || tag.toLowerCase().includes(q))
      .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  }, [scopedDocs, filterQuery]);

  // Aggregate custom properties (excluding tags) across scoped documents
  const propertyIndex = useMemo(() => {
    const map = new Map<string, { key: string; value: string; docs: JotDocument[] }>();
    scopedDocs.forEach((doc) => {
      const props = Array.isArray(doc.properties) ? doc.properties : [];
      props.forEach((prop) => {
        if (prop.type === 'tags' || prop.key.toLowerCase() === 'tags') return;
        const valStr = Array.isArray(prop.value)
          ? prop.value.join(', ')
          : prop.type === 'checkbox'
          ? prop.value
            ? 'True'
            : 'False'
          : String(prop.value ?? '').trim();
        if (!valStr) return;

        const compositeKey = `${prop.key.toLowerCase()}::${valStr.toLowerCase()}`;
        const existing = map.get(compositeKey);
        if (existing) {
          if (!existing.docs.some((d) => d.id === doc.id)) {
            existing.docs.push(doc);
          }
        } else {
          map.set(compositeKey, { key: prop.key, value: valStr, docs: [doc] });
        }
      });
    });

    const q = filterQuery.trim().toLowerCase();
    return Array.from(map.entries())
      .filter(([, entry]) => {
        if (!q) return true;
        return entry.key.toLowerCase().includes(q) || entry.value.toLowerCase().includes(q);
      })
      .sort((a, b) => b[1].docs.length - a[1].docs.length || a[1].key.localeCompare(b[1].key));
  }, [scopedDocs, filterQuery]);

  const activeTags = currentDocument?.tags || [];
  const activeCustomProps = (currentDocument?.properties || []).filter(
    (p) => p.type !== 'tags' && p.key.toLowerCase() !== 'tags'
  );

  const handleAddCurrentTag = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentDocument || !onUpdateTags) return;
    const clean = tagDraft.replace(/^#/, '').trim();
    if (!clean) return;
    if (!activeTags.includes(clean)) {
      const nextTags = [...activeTags, clean];
      onUpdateTags(nextTags);
      if (onUpdateProperties && currentDocument.properties) {
        const hasTagsProp = currentDocument.properties.some(
          (p) => p.type === 'tags' || p.key.toLowerCase() === 'tags'
        );
        const nextProps = hasTagsProp
          ? currentDocument.properties.map((p) =>
              p.type === 'tags' || p.key.toLowerCase() === 'tags' ? { ...p, value: nextTags } : p
            )
          : currentDocument.properties;
        onUpdateProperties(nextProps);
      }
    }
    setTagDraft('');
  };

  const handleRemoveCurrentTag = (tagToRemove: string) => {
    if (!currentDocument || !onUpdateTags) return;
    const nextTags = activeTags.filter((t) => t !== tagToRemove);
    onUpdateTags(nextTags);
    if (onUpdateProperties && currentDocument.properties) {
      const nextProps = currentDocument.properties.map((p) =>
        p.type === 'tags' || p.key.toLowerCase() === 'tags' ? { ...p, value: nextTags } : p
      );
      onUpdateProperties(nextProps);
    }
  };

  const handleQuickAddStatus = () => {
    if (!currentDocument || !onUpdateProperties) return;
    const existing = currentDocument.properties || [];
    if (existing.some((p) => p.key.toLowerCase() === 'status')) return;
    onUpdateProperties([
      ...existing,
      { id: `prop-${Date.now()}`, key: 'status', type: 'text', value: 'Draft' },
    ]);
  };

  const handleQuickUpdateStatus = (propId: string, nextValue: string) => {
    if (!currentDocument || !onUpdateProperties) return;
    const updated = (currentDocument.properties || []).map((p) =>
      p.id === propId ? { ...p, value: nextValue } : p
    );
    onUpdateProperties(updated);
  };

  return (
    <div className="flex-1 flex flex-col h-full min-h-0 overflow-hidden bg-slate-50 dark:bg-[#0c0d12]">
      {/* Header */}
      <div className="bg-white dark:bg-[#111218] border-b border-slate-200 dark:border-neutral-800/80 px-3 py-2 flex items-center justify-between shrink-0 text-xs">
        <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
          <Sliders className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          <span>Properties &amp; Tags</span>
        </span>

        <div className="flex items-center gap-1 bg-slate-100 dark:bg-neutral-900 p-0.5 rounded-md border border-slate-200 dark:border-neutral-800 text-[10px] font-medium">
          <button
            type="button"
            onClick={() => setScope('workspace')}
            className={`px-1.5 py-0.5 rounded transition-colors cursor-pointer ${
              scope === 'workspace'
                ? 'bg-white dark:bg-neutral-800 text-slate-900 dark:text-white shadow-2xs'
                : 'text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Workspace
          </button>
          <button
            type="button"
            onClick={() => setScope('all')}
            className={`px-1.5 py-0.5 rounded transition-colors cursor-pointer ${
              scope === 'all'
                ? 'bg-white dark:bg-neutral-800 text-slate-900 dark:text-white shadow-2xs'
                : 'text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            All Vault
          </button>
        </div>
      </div>

      {/* Filter Input */}
      <div className="px-3 py-1.5 bg-white/80 dark:bg-[#0e0f15] border-b border-slate-200 dark:border-neutral-800/80 flex items-center gap-1.5 shrink-0">
        <Search className="w-3.5 h-3.5 text-slate-400 dark:text-neutral-500 shrink-0" />
        <input
          type="text"
          value={filterQuery}
          onChange={(e) => setFilterQuery(e.target.value)}
          placeholder="Filter tags, status, or properties..."
          className="w-full bg-transparent text-xs text-slate-800 dark:text-neutral-200 placeholder-slate-400 dark:placeholder-neutral-500 focus:outline-none"
        />
        {filterQuery && (
          <button
            type="button"
            onClick={() => setFilterQuery('')}
            className="text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        )}
      </div>

      {/* Main Scrollable Body */}
      <div className="flex-1 overflow-y-auto custom-scrollbar p-3 space-y-4">
        {/* Reading Mode Visibility Preference */}
        {onTogglePropertiesInReadingMode && (
          <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-white dark:bg-[#12131a] border border-slate-200 dark:border-neutral-800/80">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-slate-800 dark:text-neutral-200 flex items-center gap-1.5">
                {showPropertiesInReadingMode ? (
                  <Eye className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                ) : (
                  <EyeOff className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                )}
                <span className="truncate">Show Properties in Reading Mode</span>
              </div>
              <p className="text-[10px] text-slate-500 dark:text-neutral-500 mt-0.5">
                Synced with View menu setting
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={showPropertiesInReadingMode}
              onClick={onTogglePropertiesInReadingMode}
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                showPropertiesInReadingMode
                  ? 'bg-emerald-600'
                  : 'bg-slate-300 dark:bg-neutral-700'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                  showPropertiesInReadingMode ? 'translate-x-4.5' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        )}

        {/* Active Document Quick Tags & Properties */}
        {currentDocument && (
          <section className="space-y-2 rounded-lg bg-white dark:bg-[#12131a] border border-slate-200 dark:border-neutral-800/80 p-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-neutral-400 truncate">
                This Document
              </h3>
              {onUpdateProperties &&
                !activeCustomProps.some((p) => p.key.toLowerCase() === 'status') && (
                  <button
                    type="button"
                    onClick={handleQuickAddStatus}
                    className="text-[10.5px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                  >
                    + Status
                  </button>
                )}
            </div>

            {/* Active Doc Tags */}
            <div className="flex flex-wrap items-center gap-1.5">
              {activeTags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 text-slate-800 dark:text-neutral-200 text-[11px] font-mono"
                >
                  <span>#{tag}</span>
                  {onUpdateTags && (
                    <button
                      type="button"
                      onClick={() => handleRemoveCurrentTag(tag)}
                      className="text-slate-400 hover:text-rose-500 cursor-pointer"
                      title="Remove tag"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  )}
                </span>
              ))}

              {onUpdateTags && (
                <form onSubmit={handleAddCurrentTag} className="inline-flex items-center">
                  <input
                    type="text"
                    value={tagDraft}
                    onChange={(e) => setTagDraft(e.target.value)}
                    placeholder="+ add tag"
                    className="w-20 bg-transparent text-[11px] font-mono text-slate-700 dark:text-neutral-200 placeholder-slate-400 dark:placeholder-neutral-600 border-b border-transparent focus:border-indigo-500 focus:outline-none px-1 py-0.5"
                  />
                </form>
              )}
            </div>

            {/* Active Doc Custom Properties */}
            {activeCustomProps.length > 0 && (
              <div className="pt-2 border-t border-slate-200/70 dark:border-neutral-800/70 space-y-1.5">
                {activeCustomProps.map((prop) => {
                  const dot = getPropertyDotClass(prop.key, prop.value);
                  const isStatus = prop.key.toLowerCase() === 'status';
                  return (
                    <div
                      key={prop.id}
                      className="flex items-center justify-between gap-2 text-[11px]"
                    >
                      <span className="font-mono text-slate-500 dark:text-neutral-400 truncate">
                        {prop.key}
                      </span>
                      {isStatus && onUpdateProperties ? (
                        <div className="flex items-center gap-1.5 shrink-0">
                          {dot && <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />}
                          <select
                            value={String(prop.value || 'Draft')}
                            onChange={(e) => handleQuickUpdateStatus(prop.id, e.target.value)}
                            className="bg-slate-50 dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 rounded px-1.5 py-0.5 text-[11px] font-medium text-slate-800 dark:text-neutral-100 focus:outline-none cursor-pointer"
                          >
                            {['Draft', 'In Review', 'Active', 'Published', 'Archived'].map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 font-medium text-slate-800 dark:text-neutral-200 truncate max-w-[160px] tabular-nums">
                          {dot && <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dot}`} />}
                          <span className="truncate">
                            {prop.type === 'checkbox'
                              ? prop.value
                                ? 'True'
                                : 'False'
                              : Array.isArray(prop.value)
                              ? prop.value.join(', ')
                              : String(prop.value ?? '—')}
                          </span>
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Workspace Tags Directory */}
        <section className="space-y-1.5">
          <div className="flex items-center justify-between px-0.5">
            <h3 className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-neutral-400 flex items-center gap-1.5">
              <Tag className="w-3 h-3" />
              <span>Tags Index</span>
            </h3>
            <span className="text-[10px] font-mono tabular-nums text-slate-400 dark:text-neutral-500">
              {tagIndex.length}
            </span>
          </div>

          {tagIndex.length === 0 ? (
            <p className="text-[11px] text-slate-400 dark:text-neutral-500 px-1 py-2">
              No tags match across notes yet.
            </p>
          ) : (
            <div className="space-y-1">
              {tagIndex.map(([tag, docs]) => {
                const isOpen = expandedTag === tag;
                return (
                  <div
                    key={tag}
                    className="rounded-lg bg-white dark:bg-[#12131a] border border-slate-200/90 dark:border-neutral-800/80 overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedTag((prev) => (prev === tag ? null : tag))}
                      className="w-full flex items-center justify-between px-2.5 py-1.5 text-xs hover:bg-slate-50 dark:hover:bg-neutral-900/80 transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-1.5 min-w-0 font-mono text-slate-800 dark:text-neutral-200">
                        {isOpen ? (
                          <ChevronDown className="w-3 h-3 text-slate-400 shrink-0" />
                        ) : (
                          <ChevronRight className="w-3 h-3 text-slate-400 shrink-0" />
                        )}
                        <span className="truncate">#{tag}</span>
                      </span>
                      <span className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-neutral-400 shrink-0">
                        {docs.length}
                      </span>
                    </button>

                    {isOpen && (
                      <div className="border-t border-slate-200/70 dark:border-neutral-800/70 bg-slate-50/70 dark:bg-neutral-950/60 p-1.5 space-y-1">
                        {docs.map((doc) => (
                          <button
                            key={doc.id}
                            type="button"
                            onClick={() =>
                              onSelectDocument?.(doc.id, {
                                preserveReadingMode: viewMode === 'reading',
                              })
                            }
                            className={`w-full flex items-center gap-2 px-2 py-1 rounded text-left text-[11px] transition-colors cursor-pointer ${
                              doc.id === currentDocument?.id
                                ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-semibold'
                                : 'text-slate-700 dark:text-neutral-300 hover:bg-white dark:hover:bg-neutral-900'
                            }`}
                          >
                            <FileText className="w-3 h-3 shrink-0 text-slate-400" />
                            <span className="truncate">{doc.title || 'Untitled'}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Workspace Properties Index */}
        <section className="space-y-1.5">
          <div className="flex items-center justify-between px-0.5">
            <h3 className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-neutral-400 flex items-center gap-1.5">
              <CheckSquare className="w-3 h-3" />
              <span>Property Values</span>
            </h3>
            <span className="text-[10px] font-mono tabular-nums text-slate-400 dark:text-neutral-500">
              {propertyIndex.length}
            </span>
          </div>

          {propertyIndex.length === 0 ? (
            <p className="text-[11px] text-slate-400 dark:text-neutral-500 px-1 py-2">
              Add properties like <span className="font-mono">status</span> or{' '}
              <span className="font-mono">due</span> to group notes here.
            </p>
          ) : (
            <div className="space-y-1">
              {propertyIndex.map(([groupKey, entry]) => {
                const isOpen = expandedPropGroup === groupKey;
                const dot = getPropertyDotClass(entry.key, entry.value);
                const isDate = entry.key.toLowerCase().includes('due') || entry.key.toLowerCase().includes('date');

                return (
                  <div
                    key={groupKey}
                    className="rounded-lg bg-white dark:bg-[#12131a] border border-slate-200/90 dark:border-neutral-800/80 overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedPropGroup((prev) => (prev === groupKey ? null : groupKey))
                      }
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs hover:bg-slate-50 dark:hover:bg-neutral-900/80 transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        {isOpen ? (
                          <ChevronDown className="w-3 h-3 text-slate-400 shrink-0" />
                        ) : (
                          <ChevronRight className="w-3 h-3 text-slate-400 shrink-0" />
                        )}
                        {dot ? (
                          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dot}`} />
                        ) : isDate ? (
                          <Calendar className="w-3 h-3 text-slate-400 shrink-0" />
                        ) : null}
                        <span className="font-mono text-[11px] text-slate-500 dark:text-neutral-400 shrink-0">
                          {entry.key}:
                        </span>
                        <span className="font-medium text-slate-800 dark:text-neutral-200 truncate">
                          {entry.value}
                        </span>
                      </span>
                      <span className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-neutral-400 shrink-0">
                        {entry.docs.length}
                      </span>
                    </button>

                    {isOpen && (
                      <div className="border-t border-slate-200/70 dark:border-neutral-800/70 bg-slate-50/70 dark:bg-neutral-950/60 p-1.5 space-y-1">
                        {entry.docs.map((doc) => (
                          <button
                            key={doc.id}
                            type="button"
                            onClick={() =>
                              onSelectDocument?.(doc.id, {
                                preserveReadingMode: viewMode === 'reading',
                              })
                            }
                            className={`w-full flex items-center gap-2 px-2 py-1 rounded text-left text-[11px] transition-colors cursor-pointer ${
                              doc.id === currentDocument?.id
                                ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-semibold'
                                : 'text-slate-700 dark:text-neutral-300 hover:bg-white dark:hover:bg-neutral-900'
                            }`}
                          >
                            <FileText className="w-3 h-3 shrink-0 text-slate-400" />
                            <span className="truncate">{doc.title || 'Untitled'}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
