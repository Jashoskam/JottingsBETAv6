import React, { useState, useRef, useEffect } from 'react';
import {
  Settings,
  ChevronDown,
  SlidersHorizontal,
  X,
  GitFork,
  Network,
  BrainCircuit,
  Scale,
  Fish,
  Check,
  CircleDot,
  Grid,
  CloudCheck,
  Edit3,
  Eye,
  Plus,
  FolderPlus,
  Save,
  Trash2,
  FoldVertical,
  RotateCcw,
  Layout,
  MessageSquare,
  Smile,
  Tag,
  CornerDownRight,
  ArrowUpToLine,
  GitBranch,
  Image as ImageIcon,
  FileText,
  Search,
} from 'lucide-react';
import { DiagramLayoutMode } from './InteractiveMindmap';
import { FONT_LIBRARY, ensureFontLoaded } from '../lib/fonts';

export type MapDensity = 'comfortable' | 'compact';
export type MapStyle = 'bubbles' | 'cards' | 'outline';

export interface MindmapThemePanelProps {
  // Mindmap metadata
  fileName: string;
  onFileNameChange: (name: string) => void;
  badgeText?: string;
  saveStatus?: 'saved' | 'saving' | 'idle';

  // Mindmap files list dropdown
  mindmapFiles?: { id: string; name: string; mindmapData?: any }[];
  activeMindmapFileId?: string;
  onSelectMindmapFile?: (id: string) => void;
  onCreateNewMindmapFile?: () => void;

  // Mode states
  isReadingMode: boolean;
  onToggleReadingMode: (reading: boolean) => void;

  // File menu callbacks
  onNewMindmap: () => void;
  onSaveMindmap: () => void;
  onDeleteMindmap: () => void;
  onFoldUnfoldAll: () => void;

  // View menu callbacks & states
  showGrid: boolean;
  onToggleShowGrid: () => void;
  onAutoLayout: () => void;
  showComments: boolean;
  onToggleShowComments: () => void;
  showReactions: boolean;
  onToggleShowReactions: () => void;
  showLabels: boolean;
  onToggleShowLabels: () => void;
  onResetAllStyling: () => void;

  // Insert menu callbacks
  onInsertRootNode: () => void;
  onInsertChildNode: () => void;
  onInsertParentNode: () => void;
  onInsertSiblingNode: () => void;
  onInsertImageNode: () => void;

  // Retractable Theme Panel state
  isOpen: boolean;
  onToggleOpen: () => void;

  // Active theme tab
  activeTab: 'layout' | 'color' | 'text' | 'shape';
  onTabChange: (tab: 'layout' | 'color' | 'text' | 'shape') => void;

  // Layout properties
  layoutMode: DiagramLayoutMode;
  onLayoutModeChange: (mode: DiagramLayoutMode) => void;

  mapDensity: MapDensity;
  onMapDensityChange: (density: MapDensity) => void;

  mapStyle: MapStyle;
  onMapStyleChange: (style: MapStyle) => void;

  // Color properties
  connectorColor: string;
  onConnectorColorChange: (color: string) => void;
  canvasBg: string;
  onCanvasBgChange: (bg: string) => void;

  // Text / Font properties
  fontFamily: string;
  onFontFamilyChange: (font: string) => void;

  // Connector shape curve
  connectorCurve: 'bezier' | 'straight' | 'step';
  onConnectorCurveChange: (curve: 'bezier' | 'straight' | 'step') => void;
}

const COLOR_PALETTES = [
  { name: 'Indigo Twilight', bg: '#18191c', accent: '#818cf8', nodeBg: '#25272c' },
  { name: 'Jotting Dark', bg: '#09090b', accent: '#3b82f6', nodeBg: '#18181b' },
  { name: 'Emerald Forest', bg: '#062016', accent: '#10b981', nodeBg: '#0f392b' },
  { name: 'Rose Sunset', bg: '#1f0d18', accent: '#f43f5e', nodeBg: '#381628' },
  { name: 'Warm Cream', bg: '#faf8f5', accent: '#d97706', nodeBg: '#ffffff' },
];

export const MindmapThemePanel: React.FC<MindmapThemePanelProps> = ({
  fileName,
  onFileNameChange,
  badgeText = 'Starter',
  saveStatus = 'saved',
  mindmapFiles = [],
  activeMindmapFileId,
  onSelectMindmapFile,
  onCreateNewMindmapFile,
  isReadingMode,
  onToggleReadingMode,
  onNewMindmap,
  onSaveMindmap,
  onDeleteMindmap,
  onFoldUnfoldAll,
  showGrid,
  onToggleShowGrid,
  onAutoLayout,
  showComments,
  onToggleShowComments,
  showReactions,
  onToggleShowReactions,
  showLabels,
  onToggleShowLabels,
  onResetAllStyling,
  onInsertRootNode,
  onInsertChildNode,
  onInsertParentNode,
  onInsertSiblingNode,
  onInsertImageNode,
  isOpen,
  onToggleOpen,
  activeTab,
  onTabChange,
  layoutMode,
  onLayoutModeChange,
  mapDensity,
  onMapDensityChange,
  mapStyle,
  onMapStyleChange,
  connectorColor,
  onConnectorColorChange,
  canvasBg,
  onCanvasBgChange,
  fontFamily,
  onFontFamilyChange,
  connectorCurve,
  onConnectorCurveChange,
}) => {
  const [isSettingsMenuOpen, setIsSettingsMenuOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'file' | 'edit' | 'view' | 'insert'>('file');
  const [isFilesDropdownOpen, setIsFilesDropdownOpen] = useState(false);
  const [isEditingFileName, setIsEditingFileName] = useState(false);
  const [fontSearch, setFontSearch] = useState('');
  const [fontCategoryFilter, setFontCategoryFilter] = useState('All');
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsSettingsMenuOpen(false);
        setIsFilesDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <div className="absolute top-2.5 left-2.5 z-40 flex flex-col gap-1.5 items-start select-none font-sans" ref={dropdownRef}>
      {/* 1. TOP HEADER CONTROL BAR WITH CONSOLIDATED SETTINGS DROPDOWN & MINDMAP FILE SELECTOR */}
      <div className="bg-white/95 dark:bg-[#202227]/95 border border-neutral-200/80 dark:border-neutral-700/80 text-neutral-800 dark:text-neutral-100 rounded-xl px-2 py-1 shadow-md backdrop-blur-md flex items-center gap-1.5 transition-all flex-wrap sm:flex-nowrap">
        
        {/* Left Settings Gear & Single Consolidated Dropdown */}
        <div className="relative border-r border-neutral-200 dark:border-neutral-700/80 pr-1.5">
          <button
            onClick={() => setIsSettingsMenuOpen(!isSettingsMenuOpen)}
            className={`px-2 py-0.5 rounded-lg flex items-center gap-1 cursor-pointer font-bold text-[11px] transition-colors ${
              isSettingsMenuOpen
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 hover:bg-neutral-200 dark:hover:bg-neutral-700'
            }`}
            title="Mindmap Settings (File, Edit, View, Insert)"
          >
            <Settings className="w-3 h-3" />
            <span>Settings</span>
            <ChevronDown className="w-2.5 h-2.5 opacity-80" />
          </button>

          {/* SINGLE CONSOLIDATED SETTINGS MENU DROPDOWN */}
          {isSettingsMenuOpen && (
            <div className="absolute top-full left-0 mt-1.5 w-64 bg-white dark:bg-[#1a1b1f] border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-2xl p-2 z-50 animate-in fade-in zoom-in-95 duration-100">
              {/* Settings Sub-Header Tabs (File, Edit, View, Insert) */}
              <div className="grid grid-cols-4 bg-neutral-100 dark:bg-neutral-900 p-1 rounded-xl mb-2 text-[11px] font-bold">
                {(['file', 'edit', 'view', 'insert'] as const).map((tab) => (
                  <button
                    key={tab}
                    onClick={() => setSettingsTab(tab)}
                    className={`py-1 rounded-lg capitalize cursor-pointer transition-all text-center ${
                      settingsTab === tab
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>

              {/* FILE SECTION */}
              {settingsTab === 'file' && (
                <div className="space-y-1 animate-in fade-in duration-100">
                  <button
                    onClick={() => {
                      onNewMindmap();
                      setIsSettingsMenuOpen(false);
                    }}
                    className="w-full text-left px-3 py-2 text-xs font-medium rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-800 dark:text-neutral-200 flex items-center gap-2 cursor-pointer"
                  >
                    <FolderPlus className="w-3.5 h-3.5 text-indigo-500" />
                    <span>New Mind Map</span>
                  </button>

                  <button
                    onClick={() => {
                      onSaveMindmap();
                      setIsSettingsMenuOpen(false);
                    }}
                    className="w-full text-left px-3 py-2 text-xs font-medium rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-800 dark:text-neutral-200 flex items-center gap-2 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Save Mind Map</span>
                  </button>

                  <button
                    onClick={() => {
                      onFoldUnfoldAll();
                      setIsSettingsMenuOpen(false);
                    }}
                    className="w-full text-left px-3 py-2 text-xs font-medium rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-800 dark:text-neutral-200 flex items-center gap-2 cursor-pointer"
                  >
                    <FoldVertical className="w-3.5 h-3.5 text-amber-500" />
                    <span>Fold / Unfold All</span>
                  </button>

                  <div className="my-1 border-t border-neutral-100 dark:border-neutral-800" />

                  <button
                    onClick={() => {
                      onDeleteMindmap();
                      setIsSettingsMenuOpen(false);
                    }}
                    className="w-full text-left px-3 py-2 text-xs font-medium rounded-xl hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400 flex items-center gap-2 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Mind Map</span>
                  </button>
                </div>
              )}

              {/* EDIT SECTION */}
              {settingsTab === 'edit' && (
                <div className="space-y-1 animate-in fade-in duration-100">
                  <button
                    onClick={() => {
                      onToggleReadingMode(false);
                      setIsSettingsMenuOpen(false);
                    }}
                    className={`w-full text-left px-3 py-2 text-xs font-medium rounded-xl flex items-center justify-between cursor-pointer ${
                      !isReadingMode
                        ? 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 font-bold'
                        : 'hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-800 dark:text-neutral-200'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Edit3 className="w-3.5 h-3.5 text-indigo-500" />
                      <span>Edit Mode</span>
                    </span>
                    {!isReadingMode && <Check className="w-3.5 h-3.5" />}
                  </button>

                  <button
                    onClick={() => {
                      onToggleReadingMode(true);
                      setIsSettingsMenuOpen(false);
                    }}
                    className={`w-full text-left px-3 py-2 text-xs font-medium rounded-xl flex items-center justify-between cursor-pointer ${
                      isReadingMode
                        ? 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 font-bold'
                        : 'hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-800 dark:text-neutral-200'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Eye className="w-3.5 h-3.5 text-emerald-500" />
                      <span>Reading Mode</span>
                    </span>
                    {isReadingMode && <Check className="w-3.5 h-3.5" />}
                  </button>
                </div>
              )}

              {/* VIEW SECTION */}
              {settingsTab === 'view' && (
                <div className="space-y-1 animate-in fade-in duration-100">
                  <button
                    onClick={() => {
                      onToggleShowGrid();
                      setIsSettingsMenuOpen(false);
                    }}
                    className="w-full text-left px-3 py-2 text-xs font-medium rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-800 dark:text-neutral-200 flex items-center justify-between cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Grid className="w-3.5 h-3.5 text-indigo-500" />
                      <span>Show Grid</span>
                    </span>
                    {showGrid && <Check className="w-3.5 h-3.5 text-indigo-500" />}
                  </button>

                  <button
                    onClick={() => {
                      onAutoLayout();
                      setIsSettingsMenuOpen(false);
                    }}
                    className="w-full text-left px-3 py-2 text-xs font-medium rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-800 dark:text-neutral-200 flex items-center gap-2 cursor-pointer"
                  >
                    <Layout className="w-3.5 h-3.5 text-cyan-500" />
                    <span>Auto Layout</span>
                  </button>

                  <button
                    onClick={() => {
                      onToggleShowComments();
                      setIsSettingsMenuOpen(false);
                    }}
                    className="w-full text-left px-3 py-2 text-xs font-medium rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-800 dark:text-neutral-200 flex items-center justify-between cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <MessageSquare className="w-3.5 h-3.5 text-amber-500" />
                      <span>Show / Hide Comments</span>
                    </span>
                    {showComments && <Check className="w-3.5 h-3.5 text-amber-500" />}
                  </button>

                  <button
                    onClick={() => {
                      onToggleShowReactions();
                      setIsSettingsMenuOpen(false);
                    }}
                    className="w-full text-left px-3 py-2 text-xs font-medium rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-800 dark:text-neutral-200 flex items-center justify-between cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Smile className="w-3.5 h-3.5 text-rose-500" />
                      <span>Show Reactions</span>
                    </span>
                    {showReactions && <Check className="w-3.5 h-3.5 text-rose-500" />}
                  </button>

                  <button
                    onClick={() => {
                      onToggleShowLabels();
                      setIsSettingsMenuOpen(false);
                    }}
                    className="w-full text-left px-3 py-2 text-xs font-medium rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-800 dark:text-neutral-200 flex items-center justify-between cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Tag className="w-3.5 h-3.5 text-emerald-500" />
                      <span>Labels</span>
                    </span>
                    {showLabels && <Check className="w-3.5 h-3.5 text-emerald-500" />}
                  </button>

                  <div className="my-1 border-t border-neutral-100 dark:border-neutral-800" />

                  <button
                    onClick={() => {
                      if (!isOpen) onToggleOpen();
                      setIsSettingsMenuOpen(false);
                    }}
                    className="w-full text-left px-3 py-2 text-xs font-medium rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-800 dark:text-neutral-200 flex items-center gap-2 cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 text-purple-500" />
                    <span>Customize Layout & Style</span>
                  </button>

                  <button
                    onClick={() => {
                      onResetAllStyling();
                      setIsSettingsMenuOpen(false);
                    }}
                    className="w-full text-left px-3 py-2 text-xs font-medium rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-800 dark:text-neutral-200 flex items-center gap-2 cursor-pointer text-amber-600 dark:text-amber-400"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset All Styling</span>
                  </button>
                </div>
              )}

              {/* INSERT SECTION */}
              {settingsTab === 'insert' && (
                <div className="space-y-1 animate-in fade-in duration-100">
                  <button
                    onClick={() => {
                      onInsertRootNode();
                      setIsSettingsMenuOpen(false);
                    }}
                    className="w-full text-left px-3 py-2 text-xs font-medium rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-800 dark:text-neutral-200 flex items-center justify-between cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <ArrowUpToLine className="w-3.5 h-3.5 text-indigo-500" />
                      <span>Root Node</span>
                    </span>
                  </button>

                  <button
                    onClick={() => {
                      onInsertChildNode();
                      setIsSettingsMenuOpen(false);
                    }}
                    className="w-full text-left px-3 py-2 text-xs font-medium rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-800 dark:text-neutral-200 flex items-center justify-between cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <CornerDownRight className="w-3.5 h-3.5 text-emerald-500" />
                      <span>Child Node</span>
                    </span>
                    <kbd className="px-1.5 py-0.5 bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded text-[10px] font-mono text-neutral-500">
                      Tab
                    </kbd>
                  </button>

                  <button
                    onClick={() => {
                      onInsertParentNode();
                      setIsSettingsMenuOpen(false);
                    }}
                    className="w-full text-left px-3 py-2 text-xs font-medium rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-800 dark:text-neutral-200 flex items-center justify-between cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <GitBranch className="w-3.5 h-3.5 text-amber-500" />
                      <span>Parent Node</span>
                    </span>
                    <kbd className="px-1.5 py-0.5 bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded text-[10px] font-mono text-neutral-500">
                      Shift+Tab
                    </kbd>
                  </button>

                  <button
                    onClick={() => {
                      onInsertSiblingNode();
                      setIsSettingsMenuOpen(false);
                    }}
                    className="w-full text-left px-3 py-2 text-xs font-medium rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-800 dark:text-neutral-200 flex items-center justify-between cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Plus className="w-3.5 h-3.5 text-cyan-500" />
                      <span>Sibling Node</span>
                    </span>
                    <kbd className="px-1.5 py-0.5 bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded text-[10px] font-mono text-neutral-500">
                      Enter
                    </kbd>
                  </button>

                  <button
                    onClick={() => {
                      onInsertImageNode();
                      setIsSettingsMenuOpen(false);
                    }}
                    className="w-full text-left px-3 py-2 text-xs font-medium rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-800 dark:text-neutral-200 flex items-center justify-between cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <ImageIcon className="w-3.5 h-3.5 text-purple-500" />
                      <span>Image Node</span>
                    </span>
                    <kbd className="px-1.5 py-0.5 bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded text-[10px] font-mono text-neutral-500">
                      Option+I
                    </kbd>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* MINDMAP FILE NAME DROPDOWN (Shows all mindmap files in the jotting) */}
        <div className="relative shrink-0">
          {isEditingFileName ? (
            <input
              type="text"
              autoFocus
              value={fileName}
              onChange={(e) => onFileNameChange(e.target.value)}
              onBlur={() => setIsEditingFileName(false)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') setIsEditingFileName(false);
              }}
              className="bg-neutral-100 dark:bg-neutral-800 font-bold text-[11px] text-neutral-900 dark:text-white px-1.5 py-0.5 rounded-md border border-indigo-500 max-w-[130px] sm:max-w-[180px] focus:outline-none"
            />
          ) : (
            <button
              onClick={() => setIsFilesDropdownOpen(!isFilesDropdownOpen)}
              className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-neutral-100 dark:bg-neutral-800/80 hover:bg-neutral-200 dark:hover:bg-neutral-700/80 text-neutral-900 dark:text-white font-semibold text-[11px] cursor-pointer border border-neutral-200 dark:border-neutral-700/60 transition-all max-w-[150px] sm:max-w-[200px]"
              title="Click to view all mindmap files in this jotting"
            >
              <FileText className="w-3 h-3 text-indigo-500 shrink-0" />
              <span className="truncate">{fileName || 'Mind Map'}</span>
              <ChevronDown className="w-3 h-3 text-neutral-400 shrink-0 ml-auto" />
            </button>
          )}

          {/* MINDMAP FILES LIST DROPDOWN OVERLAY */}
          {isFilesDropdownOpen && !isEditingFileName && (
            <div className="absolute top-full left-0 mt-1.5 w-60 bg-white dark:bg-[#1a1b1f] border border-neutral-200 dark:border-neutral-800 rounded-xl shadow-2xl p-2 z-50 animate-in fade-in zoom-in-95">
              <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-neutral-400 border-b border-neutral-100 dark:border-neutral-800 mb-1 flex items-center justify-between">
                <span>Mindmap Files in Jotting</span>
                <span>{mindmapFiles.length || 1} file(s)</span>
              </div>

              <div className="space-y-1 max-h-56 overflow-y-auto custom-scrollbar">
                {mindmapFiles.length > 0 ? (
                  mindmapFiles.map((file) => (
                    <button
                      key={file.id}
                      onClick={() => {
                        if (onSelectMindmapFile) onSelectMindmapFile(file.id);
                        setIsFilesDropdownOpen(false);
                      }}
                      className={`w-full text-left px-2.5 py-1.5 text-[11px] font-medium rounded-lg flex items-center justify-between cursor-pointer transition-colors ${
                        file.id === activeMindmapFileId
                          ? 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 font-bold'
                          : 'hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-800 dark:text-neutral-200'
                      }`}
                    >
                      <span className="truncate flex items-center gap-1.5">
                        <BrainCircuit className="w-3 h-3 text-fuchsia-500 shrink-0" />
                        <span className="truncate">{file.name}</span>
                      </span>
                      {file.id === activeMindmapFileId && (
                        <Check className="w-3 h-3 text-indigo-500 shrink-0" />
                      )}
                    </button>
                  ))
                ) : (
                  <div className="px-2.5 py-1.5 text-[11px] text-neutral-400 italic">
                    {fileName} (Active)
                  </div>
                )}
              </div>

              <div className="my-1 border-t border-neutral-100 dark:border-neutral-800" />

              <div className="flex items-center gap-1 pt-1">
                <button
                  onClick={() => {
                    if (onCreateNewMindmapFile) onCreateNewMindmapFile();
                    setIsFilesDropdownOpen(false);
                  }}
                  className="flex-1 text-left px-2.5 py-1 text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 rounded-lg flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Create New Mindmap File</span>
                </button>
                <button
                  onClick={() => {
                    setIsEditingFileName(true);
                    setIsFilesDropdownOpen(false);
                  }}
                  className="px-1.5 py-1 text-[11px] text-neutral-500 hover:text-white hover:bg-neutral-800 rounded-lg cursor-pointer"
                  title="Rename current file"
                >
                  <Edit3 className="w-3 h-3" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Badge & Save Indicator */}
        <div className="flex items-center gap-1 shrink-0">
          <span className="bg-indigo-50 dark:bg-indigo-950/80 text-indigo-600 dark:text-indigo-300 font-bold text-[9px] px-1.5 py-0.5 rounded border border-indigo-200 dark:border-indigo-800/60 shadow-xs">
            {badgeText}
          </span>
          {saveStatus === 'saving' ? (
            <span className="text-[9px] text-amber-500 font-medium animate-pulse hidden sm:inline">
              Saving...
            </span>
          ) : (
            <span className="text-[9px] text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-0.5 hidden sm:inline-flex" title="Synced to Supabase under this notebook">
              <CloudCheck className="w-2.5 h-2.5 text-emerald-500" /> Supabase
            </span>
          )}
        </div>

        <div className="w-px h-3 bg-neutral-200 dark:bg-neutral-700 shrink-0" />

        {/* RIGHT TOP BAR ACTION: RETRACTABLE THEME PANEL TOGGLE ONLY */}
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            onClick={onToggleOpen}
            className={`p-1 rounded-lg cursor-pointer transition-all ${
              isOpen
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-300'
            }`}
            title={isOpen ? 'Retract Customizer' : 'Customize Layout & Theme'}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 2. CUSTOMIZE THEME CARD PANEL (RETRACTABLE) */}
      {isOpen && (
        <div className="w-[280px] sm:w-[310px] bg-white/95 dark:bg-[#1a1b1f]/95 border border-neutral-200 dark:border-neutral-800 text-neutral-900 dark:text-neutral-100 rounded-2xl p-3 shadow-2xl backdrop-blur-2xl animate-in fade-in zoom-in-95 duration-150 space-y-3 max-h-[calc(100vh-140px)] overflow-y-auto custom-scrollbar text-xs">
          {/* Card Header */}
          <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800/80 pb-2.5">
            <h3 className="font-bold text-sm text-neutral-800 dark:text-neutral-100 flex items-center gap-2">
              Customize theme
            </h3>
            <button
              onClick={onToggleOpen}
              className="p-1 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full text-neutral-400 hover:text-neutral-700 dark:hover:text-white transition-colors cursor-pointer"
              title="Close / Retract"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Navigation Segmented Control Tabs */}
          <div className="grid grid-cols-4 bg-neutral-100 dark:bg-[#25272d] p-1 rounded-xl border border-neutral-200/60 dark:border-neutral-800 text-xs font-semibold">
            {(['layout', 'color', 'text', 'shape'] as const).map((tab) => {
              const isActive = activeTab === tab;
              return (
                <button
                  key={tab}
                  onClick={() => onTabChange(tab)}
                  className={`py-1.5 rounded-lg capitalize transition-all cursor-pointer text-center ${
                    isActive
                      ? 'bg-white dark:bg-[#18191c] text-indigo-600 dark:text-indigo-400 shadow-xs font-bold'
                      : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
                  }`}
                >
                  {tab}
                </button>
              );
            })}
          </div>

          {/* TAB 1: LAYOUT */}
          {activeTab === 'layout' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              {/* Map Type */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-neutral-700 dark:text-neutral-300 block">
                  Map type
                </label>
                <div className="space-y-2">
                  {/* Standard mindmap */}
                  <button
                    onClick={() => onLayoutModeChange('mindmap')}
                    className={`w-full p-3 rounded-2xl border text-left transition-all cursor-pointer flex items-start gap-3 ${
                      layoutMode === 'mindmap'
                        ? 'border-indigo-600 dark:border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/30 ring-1 ring-indigo-500'
                        : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900/60 hover:bg-neutral-50 dark:hover:bg-neutral-800/60'
                    }`}
                  >
                    <div className="w-12 h-10 rounded-xl bg-amber-50 dark:bg-neutral-800 border border-amber-200/60 dark:border-neutral-700 flex items-center justify-center shrink-0 p-1">
                      <div className="flex items-center gap-1">
                        <div className="w-2.5 h-2.5 rounded-sm bg-amber-400" />
                        <div className="w-2 h-0.5 bg-neutral-300 dark:bg-neutral-600" />
                        <div className="w-2.5 h-2.5 rounded-sm bg-indigo-400" />
                      </div>
                    </div>
                    <div>
                      <div className="font-bold text-xs text-neutral-900 dark:text-white">
                        Standard mindmap
                      </div>
                      <div className="text-[11px] text-neutral-500 dark:text-neutral-400 leading-tight mt-0.5">
                        Central idea with radiating branches.
                      </div>
                    </div>
                  </button>

                  {/* Org chart */}
                  <button
                    onClick={() => onLayoutModeChange('orgChart')}
                    className={`w-full p-3 rounded-2xl border text-left transition-all cursor-pointer flex items-start gap-3 ${
                      layoutMode === 'orgChart'
                        ? 'border-indigo-600 dark:border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/30 ring-1 ring-indigo-500'
                        : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900/60 hover:bg-neutral-50 dark:hover:bg-neutral-800/60'
                    }`}
                  >
                    <div className="w-12 h-10 rounded-xl bg-rose-50 dark:bg-neutral-800 border border-rose-200/60 dark:border-neutral-700 flex flex-col items-center justify-center shrink-0 p-1 gap-1">
                      <div className="w-3 h-2 rounded-xs bg-rose-400" />
                      <div className="flex gap-1">
                        <div className="w-2 h-2 rounded-xs bg-indigo-400" />
                        <div className="w-2 h-2 rounded-xs bg-emerald-400" />
                      </div>
                    </div>
                    <div>
                      <div className="font-bold text-xs text-neutral-900 dark:text-white">
                        Org chart
                      </div>
                      <div className="text-[11px] text-neutral-500 dark:text-neutral-400 leading-tight mt-0.5">
                        Top-down structure for teams and workflows.
                      </div>
                    </div>
                  </button>

                  {/* Argument visualization */}
                  <button
                    onClick={() => onLayoutModeChange('argument')}
                    className={`w-full p-3 rounded-2xl border text-left transition-all cursor-pointer flex items-start gap-3 ${
                      layoutMode === 'argument'
                        ? 'border-indigo-600 dark:border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/30 ring-1 ring-indigo-500'
                        : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900/60 hover:bg-neutral-50 dark:hover:bg-neutral-800/60'
                    }`}
                  >
                    <div className="w-12 h-10 rounded-xl bg-emerald-50 dark:bg-neutral-800 border border-emerald-200/60 dark:border-neutral-700 flex items-center justify-center shrink-0 p-1 gap-1">
                      <Scale className="w-5 h-5 text-emerald-500" />
                    </div>
                    <div>
                      <div className="font-bold text-xs text-neutral-900 dark:text-white">
                        Argument visualization
                      </div>
                      <div className="text-[11px] text-neutral-500 dark:text-neutral-400 leading-tight mt-0.5">
                        Break down claims, evidence, and counterpoints.
                      </div>
                    </div>
                  </button>

                  {/* Fishbone Cause & Effect */}
                  <button
                    onClick={() => onLayoutModeChange('fishbone')}
                    className={`w-full p-3 rounded-2xl border text-left transition-all cursor-pointer flex items-start gap-3 ${
                      layoutMode === 'fishbone'
                        ? 'border-indigo-600 dark:border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/30 ring-1 ring-indigo-500'
                        : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900/60 hover:bg-neutral-50 dark:hover:bg-neutral-800/60'
                    }`}
                  >
                    <div className="w-12 h-10 rounded-xl bg-cyan-50 dark:bg-neutral-800 border border-cyan-200/60 dark:border-neutral-700 flex items-center justify-center shrink-0 p-1 gap-1">
                      <Fish className="w-5 h-5 text-cyan-500" />
                    </div>
                    <div>
                      <div className="font-bold text-xs text-neutral-900 dark:text-white">
                        Fishbone diagram
                      </div>
                      <div className="text-[11px] text-neutral-500 dark:text-neutral-400 leading-tight mt-0.5">
                        Cause and effect spine layout.
                      </div>
                    </div>
                  </button>
                </div>
              </div>

              {/* Map Density */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-neutral-700 dark:text-neutral-300 block">
                  Map density
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => onMapDensityChange('comfortable')}
                    className={`p-3 rounded-2xl border text-center transition-all cursor-pointer flex flex-col items-center gap-1.5 ${
                      mapDensity === 'comfortable'
                        ? 'border-indigo-600 dark:border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/30 ring-1 ring-indigo-500 text-neutral-900 dark:text-white font-bold'
                        : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900/60 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-50'
                    }`}
                  >
                    <div className="w-6 h-6 rounded-full border border-neutral-300 dark:border-neutral-600 flex items-center justify-center">
                      <CircleDot className="w-3.5 h-3.5 text-indigo-500" />
                    </div>
                    <span className="text-xs font-semibold">Comfortable</span>
                  </button>

                  <button
                    onClick={() => onMapDensityChange('compact')}
                    className={`p-3 rounded-2xl border text-center transition-all cursor-pointer flex flex-col items-center gap-1.5 ${
                      mapDensity === 'compact'
                        ? 'border-indigo-600 dark:border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/30 ring-1 ring-indigo-500 text-neutral-900 dark:text-white font-bold'
                        : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900/60 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-50'
                    }`}
                  >
                    <div className="w-6 h-6 rounded-full border border-neutral-300 dark:border-neutral-600 flex items-center justify-center">
                      <Grid className="w-3.5 h-3.5 text-indigo-500" />
                    </div>
                    <span className="text-xs font-semibold">Compact</span>
                  </button>
                </div>
              </div>

              {/* Map Style */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-neutral-700 dark:text-neutral-300 block">
                  Map style
                </label>
                <div className="space-y-2">
                  <button
                    onClick={() => onMapStyleChange('bubbles')}
                    className={`w-full p-3 rounded-2xl border text-left transition-all cursor-pointer flex items-start gap-3 ${
                      mapStyle === 'bubbles'
                        ? 'border-indigo-600 dark:border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/30 ring-1 ring-indigo-500'
                        : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900/60 hover:bg-neutral-50 dark:hover:bg-neutral-800/60'
                    }`}
                  >
                    <div className="w-12 h-10 rounded-xl bg-purple-50 dark:bg-neutral-800 border border-purple-200/60 dark:border-neutral-700 flex items-center justify-center shrink-0 p-1">
                      <div className="w-7 h-4 rounded-full bg-indigo-500/80 border border-indigo-300" />
                    </div>
                    <div>
                      <div className="font-bold text-xs text-neutral-900 dark:text-white">
                        Bubbles
                      </div>
                      <div className="text-[11px] text-neutral-500 dark:text-neutral-400 leading-tight mt-0.5">
                        Rounded nodes with subtle shading.
                      </div>
                    </div>
                  </button>

                  <button
                    onClick={() => onMapStyleChange('cards')}
                    className={`w-full p-3 rounded-2xl border text-left transition-all cursor-pointer flex items-start gap-3 ${
                      mapStyle === 'cards'
                        ? 'border-indigo-600 dark:border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/30 ring-1 ring-indigo-500'
                        : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900/60 hover:bg-neutral-50 dark:hover:bg-neutral-800/60'
                    }`}
                  >
                    <div className="w-12 h-10 rounded-xl bg-slate-50 dark:bg-neutral-800 border border-slate-200/60 dark:border-neutral-700 flex items-center justify-center shrink-0 p-1">
                      <div className="w-7 h-4 rounded-md bg-neutral-800 border border-neutral-600" />
                    </div>
                    <div>
                      <div className="font-bold text-xs text-neutral-900 dark:text-white">
                        Cards
                      </div>
                      <div className="text-[11px] text-neutral-500 dark:text-neutral-400 leading-tight mt-0.5">
                        Clean rectangular nodes with clear borders.
                      </div>
                    </div>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: COLOR */}
          {activeTab === 'color' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div className="space-y-2">
                <label className="text-xs font-bold text-neutral-700 dark:text-neutral-300 block">
                  Color Presets
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {COLOR_PALETTES.map((pal) => (
                    <button
                      key={pal.name}
                      onClick={() => {
                        onCanvasBgChange(pal.bg);
                        onConnectorColorChange(pal.accent);
                      }}
                      className="p-2.5 rounded-2xl border border-neutral-200 dark:border-neutral-800 hover:border-indigo-500 text-left cursor-pointer transition-all flex items-center justify-between"
                      style={{ backgroundColor: pal.bg }}
                    >
                      <span className="text-xs font-bold" style={{ color: pal.accent }}>
                        {pal.name}
                      </span>
                      <div
                        className="w-3.5 h-3.5 rounded-full border border-white/40 shadow-xs"
                        style={{ backgroundColor: pal.accent }}
                      />
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 border-t border-neutral-200 dark:border-neutral-800 pt-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-neutral-700 dark:text-neutral-300">
                    Connector Line Color
                  </span>
                  <input
                    type="color"
                    value={connectorColor}
                    onChange={(e) => onConnectorColorChange(e.target.value)}
                    className="w-7 h-7 rounded-lg cursor-pointer bg-transparent border border-neutral-300 dark:border-neutral-700"
                  />
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-neutral-700 dark:text-neutral-300">
                    Canvas Background
                  </span>
                  <input
                    type="color"
                    value={canvasBg}
                    onChange={(e) => onCanvasBgChange(e.target.value)}
                    className="w-7 h-7 rounded-lg cursor-pointer bg-transparent border border-neutral-300 dark:border-neutral-700"
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: TEXT */}
          {activeTab === 'text' && (
            <div className="space-y-3 animate-in fade-in duration-150">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-neutral-700 dark:text-neutral-300 block">
                  Font Family
                </label>
                <span className="text-[10px] text-neutral-500 font-mono">{FONT_LIBRARY.length} Available</span>
              </div>

              {/* Search Bar */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Filter font family..."
                  value={fontSearch}
                  onChange={(e) => setFontSearch(e.target.value)}
                  className="w-full bg-neutral-100 dark:bg-black border border-neutral-200 dark:border-neutral-800 rounded-xl pl-8 pr-2.5 py-1.5 text-xs text-neutral-900 dark:text-white focus:outline-none focus:border-indigo-500 font-sans"
                />
              </div>

              {/* Category Filter Chips */}
              <div className="flex items-center gap-1 overflow-x-auto pb-1 no-scrollbar text-[10px]">
                {['All', 'Sans-Serif', 'Serif', 'Monospace', 'Handwriting', 'Display'].map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setFontCategoryFilter(cat)}
                    className={`px-2 py-0.5 rounded-lg whitespace-nowrap transition-colors cursor-pointer ${
                      fontCategoryFilter === cat
                        ? 'bg-indigo-600 text-white font-bold'
                        : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {/* Scrollable Font List */}
              <div className="max-h-60 overflow-y-auto space-y-1 pr-1 custom-scrollbar">
                {FONT_LIBRARY.filter((f) => {
                  const matchesCat = fontCategoryFilter === 'All' || f.category === fontCategoryFilter;
                  const matchesSearch = f.name.toLowerCase().includes(fontSearch.toLowerCase());
                  return matchesCat && matchesSearch;
                }).map((f) => {
                  const isSelected = fontFamily.toLowerCase() === f.name.toLowerCase() || fontFamily.includes(f.name);
                  return (
                    <button
                      key={f.name}
                      onClick={() => {
                        ensureFontLoaded(f);
                        onFontFamilyChange(f.name);
                      }}
                      onMouseEnter={() => ensureFontLoaded(f)}
                      style={{ fontFamily: f.cssValue }}
                      className={`w-full text-left px-3 py-2 rounded-xl border text-xs transition-all cursor-pointer flex items-center justify-between group ${
                        isSelected
                          ? 'border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/40 font-bold text-indigo-600 dark:text-indigo-400 shadow-xs'
                          : 'border-neutral-200 dark:border-neutral-800/80 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-800/60'
                      }`}
                    >
                      <div className="flex flex-col">
                        <span>{f.name}</span>
                        <span className="text-[9px] text-neutral-400 dark:text-neutral-500 font-sans group-hover:text-neutral-500 dark:group-hover:text-neutral-400">{f.category}</span>
                      </div>
                      {isSelected && <Check className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 4: SHAPE */}
          {activeTab === 'shape' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div className="space-y-2">
                <label className="text-xs font-bold text-neutral-700 dark:text-neutral-300 block">
                  Connector Curve
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: 'bezier', label: 'Curved' },
                    { id: 'straight', label: 'Straight' },
                    { id: 'step', label: 'Orthogonal' },
                  ].map((c) => (
                    <button
                      key={c.id}
                      onClick={() => onConnectorCurveChange(c.id as any)}
                      className={`py-2 rounded-xl border text-center text-xs transition-all cursor-pointer ${
                        connectorCurve === c.id
                          ? 'border-indigo-600 bg-indigo-600 text-white font-bold'
                          : 'border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-800/60'
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
