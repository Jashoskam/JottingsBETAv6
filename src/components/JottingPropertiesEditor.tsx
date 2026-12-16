import React, { useMemo, useState } from 'react';
import {
  Tag,
  FileText,
  Hash,
  CheckSquare,
  Calendar,
  List,
  Plus,
  X,
  Trash2,
  ChevronRight,
  Copy,
  Check,
  EyeOff,
  FolderKanban,
  Edit3,
  ExternalLink,
} from 'lucide-react';
import { DocumentProperty, JotDocument, PropertyType } from '../types';

interface JottingPropertiesEditorProps {
  documentId: string;
  tags: string[];
  properties?: DocumentProperty[];
  mode?: 'edit' | 'reading';
  allDocuments?: JotDocument[];
  wordCount?: number;
  blockCount?: number;
  checklistStats?: { completed: number; total: number };
  onUpdateTags?: (tags: string[]) => void;
  onUpdateProperties?: (properties: DocumentProperty[]) => void;
  onSelectDocument?: (docId: string, options?: { preserveReadingMode?: boolean }) => void;
  onTogglePropertiesInReadingMode?: () => void;
  onOpenPropertiesExplorer?: () => void;
  onSwitchToEdit?: () => void;
}

const PROPERTY_ICONS: Record<PropertyType, React.ComponentType<{ className?: string }>> = {
  tags: Tag,
  text: FileText,
  number: Hash,
  checkbox: CheckSquare,
  date: Calendar,
  list: List,
};

const QUICK_PROPERTY_PRESETS: Array<{
  key: string;
  type: PropertyType;
  defaultValue: string | boolean | number | string[];
  label: string;
}> = [
  { key: 'status', type: 'text', defaultValue: 'Draft', label: 'Status' },
  { key: 'priority', type: 'text', defaultValue: 'Medium', label: 'Priority' },
  { key: 'due', type: 'date', defaultValue: new Date().toISOString().split('T')[0], label: 'Due Date' },
  { key: 'category', type: 'text', defaultValue: '', label: 'Category' },
  { key: 'author', type: 'text', defaultValue: '', label: 'Author' },
  { key: 'reviewed', type: 'checkbox', defaultValue: false, label: 'Reviewed' },
];

const STATUS_OPTIONS = ['Draft', 'In Review', 'Active', 'Published', 'Archived'];
const PRIORITY_OPTIONS = ['Low', 'Medium', 'High', 'Urgent'];

function getSemanticDotColor(key: string, value: unknown): string | null {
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

export const JottingPropertiesEditor: React.FC<JottingPropertiesEditorProps> = ({
  documentId,
  tags = [],
  properties = [],
  mode = 'edit',
  allDocuments = [],
  wordCount,
  blockCount,
  checklistStats,
  onUpdateTags,
  onUpdateProperties,
  onSelectDocument,
  onTogglePropertiesInReadingMode,
  onOpenPropertiesExplorer,
  onSwitchToEdit,
}) => {
  const isReadingMode = mode === 'reading';
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [tagInput, setTagInput] = useState('');
  const [isAddingProperty, setIsAddingProperty] = useState(false);
  const [newPropKey, setNewPropKey] = useState('');
  const [newPropType, setNewPropType] = useState<PropertyType>('text');
  const [listInputs, setListInputs] = useState<Record<string, string>>({});
  const [copiedYaml, setCopiedYaml] = useState(false);
  const [activeTagLookup, setActiveTagLookup] = useState<string | null>(null);

  const propertyList = useMemo((): DocumentProperty[] => {
    const list = [...properties];
    const hasTagsProp = list.some((p) => p.type === 'tags' || p.key.toLowerCase() === 'tags');

    if (!hasTagsProp && tags && tags.length > 0) {
      list.unshift({
        id: 'prop-tags-default',
        key: 'tags',
        type: 'tags',
        value: tags,
      });
    } else if (hasTagsProp) {
      return list.map((p) =>
        p.type === 'tags' || p.key.toLowerCase() === 'tags' ? { ...p, value: tags } : p
      );
    }

    return list;
  }, [properties, tags]);

  // In Reading Mode, only show properties that actually have meaningful values
  const visibleProperties = useMemo(() => {
    if (!isReadingMode) return propertyList;
    return propertyList.filter((p) => {
      if (p.type === 'tags' || p.key.toLowerCase() === 'tags') return tags.length > 0;
      if (p.type === 'checkbox') return true;
      if (p.type === 'number') return p.value !== undefined && p.value !== null && p.value !== '';
      if (p.type === 'list') return Array.isArray(p.value) && p.value.length > 0;
      return String(p.value ?? '').trim().length > 0;
    });
  }, [isReadingMode, propertyList, tags.length]);

  const relatedByActiveTag = useMemo(() => {
    if (!activeTagLookup) return [];
    const target = activeTagLookup.toLowerCase();
    return allDocuments
      .filter((d) => {
        if (d.id === documentId || d.isDeleted) return false;
        const docTags = Array.isArray(d.tags) ? d.tags : [];
        return docTags.some((t) => t.toLowerCase() === target);
      })
      .slice(0, 6);
  }, [activeTagLookup, allDocuments, documentId]);

  const availablePresets = useMemo(() => {
    const existingKeys = new Set(propertyList.map((p) => p.key.toLowerCase()));
    return QUICK_PROPERTY_PRESETS.filter((preset) => !existingKeys.has(preset.key));
  }, [propertyList]);

  const emitPropertiesChange = (updatedProps: DocumentProperty[]) => {
    onUpdateProperties?.(updatedProps);
  };

  const handleAddTag = (e?: React.KeyboardEvent | React.FormEvent) => {
    if (e && 'key' in e && e.key !== 'Enter' && e.key !== ',') {
      return;
    }
    if (e) e.preventDefault();

    const clean = tagInput.replace(/^#/, '').trim();
    if (!clean) return;

    if (!tags.includes(clean)) {
      const nextTags = [...tags, clean];
      onUpdateTags?.(nextTags);

      const hasTagsProp = propertyList.some((p) => p.type === 'tags' || p.key.toLowerCase() === 'tags');
      const updatedProps = hasTagsProp
        ? propertyList.map((p) =>
            p.type === 'tags' || p.key.toLowerCase() === 'tags' ? { ...p, value: nextTags } : p
          )
        : [
            { id: 'prop-tags-default', key: 'tags', type: 'tags' as PropertyType, value: nextTags },
            ...propertyList,
          ];
      emitPropertiesChange(updatedProps);
    }
    setTagInput('');
  };

  const handleRemoveTag = (tagToRemove: string) => {
    const nextTags = tags.filter((t) => t !== tagToRemove);
    onUpdateTags?.(nextTags);

    const updatedProps = propertyList.map((p) =>
      p.type === 'tags' || p.key.toLowerCase() === 'tags' ? { ...p, value: nextTags } : p
    );
    emitPropertiesChange(updatedProps);
    if (activeTagLookup === tagToRemove) {
      setActiveTagLookup(null);
    }
  };

  const handleUpdatePropertyValue = (propId: string, newValue: unknown) => {
    const updated = propertyList.map((p) => (p.id === propId ? { ...p, value: newValue } : p));
    emitPropertiesChange(updated);
  };

  const handleUpdatePropertyKey = (propId: string, newKey: string) => {
    const updated = propertyList.map((p) => (p.id === propId ? { ...p, key: newKey } : p));
    emitPropertiesChange(updated);
  };

  const handleDeleteProperty = (propId: string) => {
    const targetProp = propertyList.find((p) => p.id === propId);
    if (targetProp && (targetProp.type === 'tags' || targetProp.key.toLowerCase() === 'tags')) {
      onUpdateTags?.([]);
    }
    const updated = propertyList.filter((p) => p.id !== propId);
    emitPropertiesChange(updated);
  };

  const handleAddPresetProperty = (preset: (typeof QUICK_PROPERTY_PRESETS)[number]) => {
    const newProp: DocumentProperty = {
      id: `prop-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      key: preset.key,
      type: preset.type,
      value: preset.defaultValue,
    };
    emitPropertiesChange([...propertyList, newProp]);
    setIsCollapsed(false);
  };

  const handleCreateProperty = (e: React.FormEvent) => {
    e.preventDefault();
    const key = newPropKey.trim();
    if (!key) return;

    let initialVal: unknown = '';
    if (newPropType === 'tags') initialVal = tags;
    else if (newPropType === 'number') initialVal = 0;
    else if (newPropType === 'checkbox') initialVal = false;
    else if (newPropType === 'list') initialVal = [];
    else if (newPropType === 'date') initialVal = new Date().toISOString().split('T')[0];

    const newProp: DocumentProperty = {
      id: `prop-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      key,
      type: newPropType,
      value: initialVal,
    };

    emitPropertiesChange([...propertyList, newProp]);
    setNewPropKey('');
    setNewPropType('text');
    setIsAddingProperty(false);
  };

  const handleAddListItem = (propId: string, currentList: string[]) => {
    const val = (listInputs[propId] || '').trim();
    if (!val) return;
    const updatedList = [...(Array.isArray(currentList) ? currentList : []), val];
    handleUpdatePropertyValue(propId, updatedList);
    setListInputs((prev) => ({ ...prev, [propId]: '' }));
  };

  const handleRemoveListItem = (propId: string, currentList: string[], indexToRemove: number) => {
    const updatedList = currentList.filter((_, idx) => idx !== indexToRemove);
    handleUpdatePropertyValue(propId, updatedList);
  };

  const handleCopyYaml = async () => {
    const lines: string[] = ['---'];
    propertyList.forEach((p) => {
      if (p.type === 'tags' || p.key.toLowerCase() === 'tags') {
        if (tags.length > 0) {
          lines.push(`${p.key}: [${tags.map((t) => `"${t}"`).join(', ')}]`);
        }
      } else if (Array.isArray(p.value)) {
        lines.push(`${p.key}: [${p.value.map((v) => `"${String(v)}"`).join(', ')}]`);
      } else {
        lines.push(`${p.key}: ${String(p.value ?? '')}`);
      }
    });
    if (!propertyList.some((p) => p.type === 'tags' || p.key.toLowerCase() === 'tags') && tags.length > 0) {
      lines.push(`tags: [${tags.map((t) => `"${t}"`).join(', ')}]`);
    }
    lines.push('---');
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedYaml(true);
      setTimeout(() => setCopiedYaml(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const readMinutes = wordCount !== undefined ? Math.max(1, Math.ceil(wordCount / 200)) : null;

  // In Reading Mode, if there are no populated properties at all, keep it ultra-minimal or hidden cleanly
  if (isReadingMode && visibleProperties.length === 0) {
    return null;
  }

  return (
    <div
      data-properties-bar="true"
      data-properties-mode={mode}
      className={`w-full my-2 rounded-xl border transition-colors text-slate-800 dark:text-neutral-200 select-none ${
        isReadingMode
          ? 'bg-slate-50/75 dark:bg-neutral-950/70 border-slate-200/80 dark:border-neutral-800/80 px-3.5 py-2.5'
          : 'bg-white/95 dark:bg-[#111216] border-slate-200/90 dark:border-neutral-800/90 px-3.5 py-3 shadow-2xs'
      }`}
    >
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setIsCollapsed(!isCollapsed)}
            className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white transition-colors cursor-pointer group"
          >
            <ChevronRight
              className={`w-3.5 h-3.5 text-slate-400 dark:text-neutral-500 group-hover:text-slate-800 dark:group-hover:text-neutral-200 transition-transform duration-200 ${
                !isCollapsed ? 'rotate-90' : ''
              }`}
            />
            <span className="uppercase tracking-wider text-[11px] font-sans">Properties</span>
            {visibleProperties.length > 0 && (
              <span className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-neutral-400">
                ({visibleProperties.length})
              </span>
            )}
          </button>

          {/* Compact Document Metrics Strip */}
          {(wordCount !== undefined || blockCount !== undefined || (checklistStats && checklistStats.total > 0)) && (
            <div className="hidden sm:flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-neutral-400 font-mono tabular-nums border-l border-slate-200 dark:border-neutral-800 pl-2.5">
              {wordCount !== undefined && (
                <span>
                  {wordCount}w · {readMinutes}m
                </span>
              )}
              {blockCount !== undefined && (
                <>
                  <span>·</span>
                  <span>{blockCount} blocks</span>
                </>
              )}
              {checklistStats && checklistStats.total > 0 && (
                <>
                  <span>·</span>
                  <span
                    className={
                      checklistStats.completed === checklistStats.total
                        ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                        : 'text-slate-600 dark:text-neutral-300'
                    }
                  >
                    {checklistStats.completed}/{checklistStats.total} tasks
                  </span>
                </>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {propertyList.length > 0 && (
            <button
              type="button"
              onClick={handleCopyYaml}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-medium text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-neutral-800/80 transition-colors cursor-pointer"
              title="Copy YAML frontmatter"
            >
              {copiedYaml ? (
                <>
                  <Check className="w-3 h-3 text-emerald-500" />
                  <span className="text-emerald-600 dark:text-emerald-400">Copied YAML</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  <span className="hidden sm:inline">YAML</span>
                </>
              )}
            </button>
          )}

          {onOpenPropertiesExplorer && (
            <button
              type="button"
              onClick={onOpenPropertiesExplorer}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-medium text-slate-500 dark:text-neutral-400 hover:text-indigo-600 dark:hover:text-indigo-300 hover:bg-slate-100 dark:hover:bg-neutral-800/80 transition-colors cursor-pointer"
              title="Open Workspace Properties & Tags Explorer"
            >
              <FolderKanban className="w-3 h-3" />
              <span className="hidden sm:inline">Explorer</span>
            </button>
          )}

          {isReadingMode && onSwitchToEdit && (
            <button
              type="button"
              onClick={onSwitchToEdit}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-medium text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-neutral-800/80 transition-colors cursor-pointer"
              title="Switch to Edit Mode to modify properties"
            >
              <Edit3 className="w-3 h-3" />
              <span className="hidden sm:inline">Edit</span>
            </button>
          )}

          {isReadingMode && onTogglePropertiesInReadingMode && (
            <button
              type="button"
              onClick={onTogglePropertiesInReadingMode}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-medium text-slate-500 dark:text-neutral-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-neutral-800/80 transition-colors cursor-pointer"
              title="Hide properties in Reading Mode (re-enable anytime under View menu)"
            >
              <EyeOff className="w-3 h-3" />
              <span className="hidden sm:inline">Hide</span>
            </button>
          )}
        </div>
      </div>

      {/* Expanded Property Body */}
      {!isCollapsed && (
        <div className={isReadingMode ? 'mt-2.5' : 'mt-3 space-y-1.5'}>
          {isReadingMode ? (
            /* CLEAN EDITORIAL READING MODE VIEW */
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 border-t border-slate-200/70 dark:border-neutral-800/70 pt-2.5">
              {visibleProperties.map((prop) => {
                const IconComp = PROPERTY_ICONS[prop.type] || FileText;
                const dotColor = getSemanticDotColor(prop.key, prop.value);

                return (
                  <div key={prop.id} className="flex items-baseline gap-2.5 text-xs min-w-0">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-500 dark:text-neutral-400 w-24 shrink-0 truncate">
                      <IconComp className="w-3.5 h-3.5 text-slate-400 dark:text-neutral-500 shrink-0" />
                      <span className="truncate">{prop.key}</span>
                    </span>

                    <div className="flex-1 min-w-0 flex flex-wrap items-center gap-1.5">
                      {prop.type === 'tags' || prop.key.toLowerCase() === 'tags' ? (
                        tags.map((tag) => {
                          const isSelected = activeTagLookup === tag;
                          return (
                            <button
                              key={tag}
                              type="button"
                              onClick={() => setActiveTagLookup((prev) => (prev === tag ? null : tag))}
                              className={`text-xs font-mono px-1.5 py-0.5 rounded-md border transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-indigo-600 text-white border-indigo-600'
                                  : 'bg-slate-100/90 dark:bg-neutral-900 border-slate-200 dark:border-neutral-800 text-slate-700 dark:text-neutral-300 hover:border-indigo-400 dark:hover:border-indigo-600'
                              }`}
                              title="Click to see related notes sharing this tag"
                            >
                              #{tag}
                            </button>
                          );
                        })
                      ) : prop.type === 'checkbox' ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-neutral-200">
                          <span
                            className={`w-2 h-2 rounded-full ${
                              prop.value ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-neutral-700'
                            }`}
                          />
                          {prop.value ? 'Yes' : 'No'}
                        </span>
                      ) : prop.type === 'list' ? (
                        <span className="text-xs text-slate-700 dark:text-neutral-200 truncate">
                          {(Array.isArray(prop.value) ? prop.value : []).join(' · ')}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-900 dark:text-neutral-100 truncate font-sans tabular-nums">
                          {dotColor && <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`} />}
                          <span className="truncate">{String(prop.value)}</span>
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* STRUCTURED EDIT MODE ROWS */
            <>
              {propertyList.map((prop) => {
                const IconComp = PROPERTY_ICONS[prop.type] || FileText;
                const lowerKey = prop.key.toLowerCase();
                const dotColor = getSemanticDotColor(prop.key, prop.value);

                return (
                  <div
                    key={prop.id}
                    className="group flex flex-col sm:flex-row sm:items-center gap-2 py-1.5 px-2 rounded-lg hover:bg-slate-50 dark:hover:bg-neutral-900/70 transition-colors border border-transparent hover:border-slate-200/80 dark:hover:border-neutral-800"
                  >
                    {/* Key Label & Icon */}
                    <div className="flex items-center gap-2 min-w-[136px] shrink-0">
                      <IconComp className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <input
                        type="text"
                        value={prop.key}
                        onChange={(e) => handleUpdatePropertyKey(prop.id, e.target.value)}
                        className="bg-transparent text-xs font-semibold text-slate-600 dark:text-neutral-300 focus:outline-none focus:border-b focus:border-indigo-500 w-24 sm:w-28 font-mono"
                        placeholder="property"
                      />
                    </div>

                    {/* Value Editor based on Property Type */}
                    <div className="flex-1 flex flex-wrap items-center gap-1.5 min-w-0">
                      {prop.type === 'tags' || lowerKey === 'tags' ? (
                        <div className="flex flex-wrap items-center gap-1.5 w-full">
                          {tags.map((tag) => {
                            const isSelected = activeTagLookup === tag;
                            return (
                              <span
                                key={tag}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-mono border transition-colors ${
                                  isSelected
                                    ? 'bg-indigo-600 text-white border-indigo-600'
                                    : 'bg-slate-100 dark:bg-neutral-900 text-slate-800 dark:text-neutral-200 border-slate-200 dark:border-neutral-800'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => setActiveTagLookup((prev) => (prev === tag ? null : tag))}
                                  className="hover:underline cursor-pointer"
                                  title="Click to find related notes with this tag"
                                >
                                  #{tag}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveTag(tag)}
                                  className={`rounded transition-colors cursor-pointer ${
                                    isSelected
                                      ? 'text-white/80 hover:text-white'
                                      : 'text-slate-400 dark:text-neutral-500 hover:text-rose-500 dark:hover:text-rose-400'
                                  }`}
                                  title="Remove tag"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </span>
                            );
                          })}

                          <input
                            type="text"
                            value={tagInput}
                            onChange={(e) => setTagInput(e.target.value)}
                            onKeyDown={handleAddTag}
                            placeholder="+ add tag"
                            className="bg-transparent text-xs text-slate-800 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-600 focus:outline-none w-24 px-1 py-0.5 border-b border-transparent focus:border-emerald-500 font-mono"
                          />
                        </div>
                      ) : prop.type === 'checkbox' ? (
                        <label className="relative inline-flex items-center cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(prop.value)}
                            onChange={(e) => handleUpdatePropertyValue(prop.id, e.target.checked)}
                            className="sr-only peer"
                          />
                          <div className="w-8 h-4.5 bg-slate-300 dark:bg-neutral-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-3.5 peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3.5 after:w-3.5 after:transition-all peer-checked:bg-emerald-600"></div>
                          <span className="ml-2 text-xs font-medium text-slate-600 dark:text-neutral-400">
                            {prop.value ? 'True' : 'False'}
                          </span>
                        </label>
                      ) : prop.type === 'number' ? (
                        <input
                          type="number"
                          value={prop.value ?? ''}
                          onChange={(e) => handleUpdatePropertyValue(prop.id, parseFloat(e.target.value) || 0)}
                          className="bg-slate-100 dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 rounded-md px-2 py-0.5 text-xs text-slate-800 dark:text-white focus:outline-none focus:border-indigo-500 w-28 font-mono tabular-nums"
                        />
                      ) : prop.type === 'date' ? (
                        <input
                          type="date"
                          value={prop.value || ''}
                          onChange={(e) => handleUpdatePropertyValue(prop.id, e.target.value)}
                          className="bg-slate-100 dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 rounded-md px-2 py-0.5 text-xs text-slate-800 dark:text-white focus:outline-none focus:border-indigo-500 font-mono tabular-nums"
                        />
                      ) : prop.type === 'list' ? (
                        <div className="flex flex-wrap items-center gap-1.5 w-full">
                          {(Array.isArray(prop.value) ? prop.value : []).map((item: string, idx: number) => (
                            <span
                              key={idx}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-neutral-900 text-slate-800 dark:text-neutral-200 text-xs border border-slate-200 dark:border-neutral-800"
                            >
                              <span>{item}</span>
                              <button
                                type="button"
                                onClick={() => handleRemoveListItem(prop.id, prop.value, idx)}
                                className="text-slate-400 hover:text-rose-500 cursor-pointer"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                          <input
                            type="text"
                            value={listInputs[prop.id] || ''}
                            onChange={(e) => setListInputs({ ...listInputs, [prop.id]: e.target.value })}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddListItem(prop.id, prop.value);
                              }
                            }}
                            placeholder="+ add item"
                            className="bg-transparent text-xs text-slate-800 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-600 focus:outline-none w-24 px-1 py-0.5 border-b border-transparent focus:border-indigo-500"
                          />
                        </div>
                      ) : lowerKey === 'status' || lowerKey === 'priority' ? (
                        <div className="flex items-center gap-2 w-full">
                          {dotColor && <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`} />}
                          <select
                            value={
                              (lowerKey === 'status' ? STATUS_OPTIONS : PRIORITY_OPTIONS).includes(String(prop.value))
                                ? String(prop.value)
                                : '__custom__'
                            }
                            onChange={(e) => {
                              if (e.target.value !== '__custom__') {
                                handleUpdatePropertyValue(prop.id, e.target.value);
                              }
                            }}
                            className="bg-slate-100 dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 rounded-md px-2 py-0.5 text-xs font-medium text-slate-800 dark:text-neutral-100 focus:outline-none focus:border-indigo-500 cursor-pointer"
                          >
                            {(lowerKey === 'status' ? STATUS_OPTIONS : PRIORITY_OPTIONS).map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                            {!(lowerKey === 'status' ? STATUS_OPTIONS : PRIORITY_OPTIONS).includes(String(prop.value)) && (
                              <option value="__custom__">{String(prop.value || 'Custom')}</option>
                            )}
                          </select>
                          <input
                            type="text"
                            value={prop.value || ''}
                            onChange={(e) => handleUpdatePropertyValue(prop.id, e.target.value)}
                            placeholder="custom..."
                            className="bg-transparent text-xs text-slate-700 dark:text-neutral-300 focus:outline-none border-b border-transparent hover:border-slate-300 dark:hover:border-neutral-700 focus:border-indigo-500 flex-1 min-w-[80px] px-1 py-0.5"
                          />
                        </div>
                      ) : (
                        <input
                          type="text"
                          value={prop.value || ''}
                          onChange={(e) => handleUpdatePropertyValue(prop.id, e.target.value)}
                          placeholder="empty"
                          className="bg-transparent text-xs text-slate-900 dark:text-white focus:outline-none border-b border-transparent hover:border-slate-300 dark:hover:border-neutral-700 focus:border-indigo-500 w-full px-1 py-0.5"
                        />
                      )}
                    </div>

                    {/* Delete Property Button */}
                    <button
                      type="button"
                      onClick={() => handleDeleteProperty(prop.id)}
                      className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 dark:text-neutral-500 hover:text-rose-500 dark:hover:text-rose-400 rounded transition-all cursor-pointer shrink-0"
                      title="Delete property"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}

              {/* Quick Add Property Bar & Presets */}
              {!isAddingProperty ? (
                <div className="pt-1.5 flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setIsAddingProperty(true)}
                    className="text-xs text-slate-600 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white inline-flex items-center gap-1 py-1 px-2 cursor-pointer font-medium hover:bg-slate-100 dark:hover:bg-neutral-800/70 rounded-lg transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5 text-indigo-500" />
                    <span>Add property</span>
                  </button>

                  {availablePresets.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1 pl-1.5 border-l border-slate-200 dark:border-neutral-800">
                      {availablePresets.slice(0, 4).map((preset) => (
                        <button
                          key={preset.key}
                          type="button"
                          onClick={() => handleAddPresetProperty(preset)}
                          className="text-[11px] text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-neutral-800 px-1.5 py-0.5 rounded-md border border-slate-200/80 dark:border-neutral-800 transition-colors cursor-pointer"
                          title={`Add ${preset.label} (${preset.type}) property`}
                        >
                          + {preset.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <form
                  onSubmit={handleCreateProperty}
                  className="mt-2 p-2.5 bg-slate-50 dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 rounded-lg flex flex-wrap items-center gap-2"
                >
                  <input
                    type="text"
                    placeholder="Property name (e.g. status, author)"
                    value={newPropKey}
                    onChange={(e) => setNewPropKey(e.target.value)}
                    className="bg-white dark:bg-black border border-slate-300 dark:border-neutral-700 text-xs text-slate-900 dark:text-white px-2.5 py-1 rounded-md focus:outline-none focus:border-indigo-500 flex-1 min-w-[130px]"
                    autoFocus
                    required
                  />

                  <select
                    value={newPropType}
                    onChange={(e) => setNewPropType(e.target.value as PropertyType)}
                    className="bg-white dark:bg-black border border-slate-300 dark:border-neutral-700 text-xs text-slate-800 dark:text-neutral-200 px-2 py-1 rounded-md focus:outline-none focus:border-indigo-500 cursor-pointer"
                  >
                    <option value="text">Text</option>
                    <option value="tags">Tags</option>
                    <option value="number">Number</option>
                    <option value="checkbox">Checkbox</option>
                    <option value="date">Date</option>
                    <option value="list">List</option>
                  </select>

                  <div className="flex items-center gap-1.5 ml-auto">
                    <button
                      type="submit"
                      className="px-3 py-1 bg-indigo-600 hover:bg-indigo-500 text-white rounded-md text-xs font-semibold cursor-pointer transition-colors"
                    >
                      Add
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsAddingProperty(false)}
                      className="px-2 py-1 text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white text-xs cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </>
          )}

          {/* Related Notes Sharing Clicked Tag */}
          {activeTagLookup && (
            <div className="mt-2.5 pt-2 border-t border-slate-200/80 dark:border-neutral-800/80 flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-slate-600 dark:text-neutral-300">
                  Notes tagged <span className="font-mono text-indigo-600 dark:text-indigo-400">#{activeTagLookup}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setActiveTagLookup(null)}
                  className="text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                  title="Close tag lookup"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
              {relatedByActiveTag.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {relatedByActiveTag.map((doc) => (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() =>
                        onSelectDocument?.(doc.id, { preserveReadingMode: isReadingMode })
                      }
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-neutral-800 bg-slate-50 dark:bg-neutral-900 hover:border-indigo-400 dark:hover:border-indigo-500 text-xs text-slate-700 dark:text-neutral-200 transition-colors cursor-pointer"
                    >
                      <span className="truncate max-w-[180px]">{doc.title || 'Untitled'}</span>
                      <ExternalLink className="w-3 h-3 text-slate-400 shrink-0" />
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-slate-400 dark:text-neutral-500">
                  No other notes in this workspace use #{activeTagLookup} yet.
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
