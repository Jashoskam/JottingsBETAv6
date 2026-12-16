import React, { useState, useEffect } from 'react';
import {
  X,
  Search,
  Check,
  Globe,
  HelpCircle,
  User,
  ShieldCheck,
  RefreshCw,
  Code,
  CheckSquare,
  List,
  Folder,
  Palette,
  Keyboard,
  Puzzle,
  Box,
  FileText,
  Sliders,
  ExternalLink,
  Sparkles,
  Info,
  Calendar,
  Layers,
  ArrowRight,
  Monitor,
  Moon,
  Sun,
  HardDrive,
  Archive,
  Download,
  Trash2
} from 'lucide-react';
import { 
  getLocalStorageUsageKB, 
  exportCompleteVaultBackup, 
  importCompleteVaultBackup 
} from '../utils/offlineStorage';
import { useAppTheme } from '../context/ThemeContext';

export interface JottingSettingsState {
  // General
  autoUpdates: boolean;
  language: string;
  isLoggedIn: boolean;
  userName: string;
  userEmail: string;

  // Editor / Tabs settings
  alwaysFocusNewTabs: boolean;
  defaultViewMode: 'edit' | 'reading';
  defaultEditingMode: 'live' | 'source';
  showEditingModeInStatusBar: boolean;
  showWordCounter: boolean;
  readableLineLength: boolean;
  strictLineBreaks: boolean;
  propertiesInDocument: 'visible' | 'hidden' | 'source';
  foldHeading: boolean;
  foldIndent: boolean;
  showLineNumbers: boolean;
  showIndentationGuides: boolean;
  rightToLeft: boolean;

  spellcheck: boolean;
  spellcheckLanguage: string;
  autoPairBrackets: boolean;
  autoPairMarkdown: boolean;
  smartIndentLists: boolean;
  indentUsingTabs: boolean;
  tabSize: number; // 2, 4, 8

  autoConvertHtml: boolean;
  vimKeyBindings: boolean;

  autoCloseCodeBlocks: boolean;
  autoCheckboxConvert: boolean;
  indentTabNestedLists: boolean;
  fontSize: number;

  // Files & Links
  newNoteLocation: 'root' | 'current' | 'folder';
  autoUpdateLinks: boolean;
  deleteStrategy: 'trash' | 'permanent';

  // Appearance
  theme: 'dark' | 'light';
  accentColor: 'indigo' | 'amber' | 'purple' | 'cyan' | 'emerald' | 'rose';
  fontFamily: 'sans' | 'serif' | 'mono';

  // Core Plugins Enabled (Real functional core plugins)
  enabledPlugins: {
    backlinks: boolean;
    canvas: boolean;
    commandPalette: boolean;
    dailyNotes: boolean;
    quickSwitcher: boolean;
    templates: boolean;
    wordCount: boolean;
  };

  // Community Plugins
  restrictedMode: boolean;

  // Daily Notes Settings
  dailyNoteFormat: string;
  dailyNoteFolder: string;
}

export const DEFAULT_SETTINGS: JottingSettingsState = {
  autoUpdates: true,
  language: 'English',
  isLoggedIn: false,
  userName: '',
  userEmail: '',

  alwaysFocusNewTabs: true,
  defaultViewMode: 'edit',
  defaultEditingMode: 'live',
  showEditingModeInStatusBar: true,
  showWordCounter: false,
  readableLineLength: true,
  strictLineBreaks: false,
  propertiesInDocument: 'visible',
  foldHeading: true,
  foldIndent: true,
  showLineNumbers: true,
  showIndentationGuides: true,
  rightToLeft: false,

  spellcheck: true,
  spellcheckLanguage: 'English (US)',
  autoPairBrackets: true,
  autoPairMarkdown: true,
  smartIndentLists: true,
  indentUsingTabs: false,
  tabSize: 4,

  autoConvertHtml: true,
  vimKeyBindings: false,

  autoCloseCodeBlocks: true,
  autoCheckboxConvert: true,
  indentTabNestedLists: true,
  fontSize: 16,

  newNoteLocation: 'root',
  autoUpdateLinks: true,
  deleteStrategy: 'trash',

  theme: 'dark',
  accentColor: 'indigo',
  fontFamily: 'sans',

  enabledPlugins: {
    backlinks: true,
    canvas: true,
    commandPalette: true,
    dailyNotes: true,
    quickSwitcher: true,
    templates: true,
    wordCount: false,
  },

  restrictedMode: false,

  dailyNoteFormat: 'YYYY-MM-DD',
  dailyNoteFolder: 'jottings',
};

interface JottingSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings?: JottingSettingsState;
  onUpdateSettings?: (updated: Partial<JottingSettingsState>) => void;
  onOpenPluginMarketplace?: () => void;
  onToggleTheme?: () => void;
}

export const JottingSettingsModal: React.FC<JottingSettingsModalProps> = ({
  isOpen,
  onClose,
  settings: propsSettings,
  onUpdateSettings,
  onOpenPluginMarketplace,
  onToggleTheme,
}) => {
  const { theme: appTheme, setTheme: setAppTheme } = useAppTheme();
  const [localSettings, setLocalSettings] = useState<JottingSettingsState>(
    propsSettings || DEFAULT_SETTINGS
  );

  const [activeTab, setActiveTab] = useState<string>('general');
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateMessage, setUpdateMessage] = useState<string | null>(null);
  const [hotkeySearch, setHotkeySearch] = useState('');

  useEffect(() => {
    if (propsSettings) {
      setLocalSettings(propsSettings);
    }
  }, [propsSettings]);

  // Escape key listener to close settings modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const updateField = <K extends keyof JottingSettingsState>(
    key: K,
    value: JottingSettingsState[K]
  ) => {
    const updated = { ...localSettings, [key]: value };
    setLocalSettings(updated);
    if (onUpdateSettings) {
      onUpdateSettings({ [key]: value });
    }
  };

  const toggleCorePlugin = (pluginKey: keyof JottingSettingsState['enabledPlugins']) => {
    const updatedPlugins = {
      ...localSettings.enabledPlugins,
      [pluginKey]: !localSettings.enabledPlugins[pluginKey],
    };
    updateField('enabledPlugins', updatedPlugins);
  };

  const handleCheckForUpdates = () => {
    setCheckingUpdate(true);
    setUpdateMessage(null);
    setTimeout(() => {
      setCheckingUpdate(false);
      setUpdateMessage('Jotting is up to date! (v1.6.3)');
      setTimeout(() => setUpdateMessage(null), 4000);
    }, 1200);
  };

  // Accent Color Map for Buttons & Toggles
  const accentClasses = {
    amber: {
      bg: 'bg-amber-600 hover:bg-amber-500',
      text: 'text-amber-500',
      border: 'border-amber-600',
      pill: 'bg-amber-600 text-white font-bold',
      toggle: 'bg-amber-600',
      link: 'text-amber-500 hover:underline',
    },
    indigo: {
      bg: 'bg-indigo-600 hover:bg-indigo-500',
      text: 'text-indigo-500',
      border: 'border-indigo-600',
      pill: 'bg-indigo-600 text-white font-bold',
      toggle: 'bg-indigo-600',
      link: 'text-indigo-400 hover:underline',
    },
    purple: {
      bg: 'bg-purple-600 hover:bg-purple-500',
      text: 'text-purple-500',
      border: 'border-purple-600',
      pill: 'bg-purple-600 text-white font-bold',
      toggle: 'bg-purple-600',
      link: 'text-purple-400 hover:underline',
    },
    cyan: {
      bg: 'bg-cyan-600 hover:bg-cyan-500',
      text: 'text-cyan-500',
      border: 'border-cyan-600',
      pill: 'bg-cyan-600 text-white font-bold',
      toggle: 'bg-cyan-600',
      link: 'text-cyan-400 hover:underline',
    },
    emerald: {
      bg: 'bg-emerald-600 hover:bg-emerald-500',
      text: 'text-emerald-500',
      border: 'border-emerald-600',
      pill: 'bg-emerald-600 text-white font-bold',
      toggle: 'bg-emerald-600',
      link: 'text-emerald-400 hover:underline',
    },
    rose: {
      bg: 'bg-rose-600 hover:bg-rose-500',
      text: 'text-rose-500',
      border: 'border-rose-600',
      pill: 'bg-rose-600 text-white font-bold',
      toggle: 'bg-rose-600',
      link: 'text-rose-400 hover:underline',
    },
  }[localSettings.accentColor];

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[180] flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-200">
      {/* Modal Container: Matches Obsidian Settings Dialog */}
      <div className="bg-[#1e1e1e] border border-neutral-800 rounded-2xl w-full max-w-5xl h-[85vh] flex flex-row overflow-hidden shadow-2xl relative font-sans text-neutral-200">
        
        {/* CLOSE BUTTON AT TOP RIGHT */}
        <button
          onClick={onClose}
          className="absolute top-3.5 right-4 z-50 p-1.5 rounded-lg bg-neutral-800/80 hover:bg-neutral-700 text-neutral-300 hover:text-white transition-colors cursor-pointer"
          title="Close Settings (Esc)"
        >
          <X className="w-5 h-5" />
        </button>

        {/* LEFT SIDEBAR CATEGORIES */}
        <div className="w-60 bg-[#181818] border-r border-neutral-800/80 flex flex-col h-full overflow-y-auto p-3 space-y-4 shrink-0 select-none custom-scrollbar">
          
          {/* Section: Options */}
          <div className="space-y-0.5">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-neutral-500 px-3 py-1.5 block">
              Options
            </span>

            {[
              { id: 'general', label: 'General' },
              { id: 'editor', label: 'Editor' },
              { id: 'files', label: 'Files and links' },
              { id: 'appearance', label: 'Appearance' },
              { id: 'hotkeys', label: 'Hotkeys' },
              { id: 'core-plugins', label: 'Core plugins' },
              { id: 'community-plugins', label: 'Community plugins' },
            ].map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`w-full text-left px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center justify-between ${
                    isActive
                      ? accentClasses.pill
                      : 'text-neutral-300 hover:bg-neutral-800/60 hover:text-white'
                  }`}
                >
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Section: Core plugins */}
          <div className="space-y-0.5 pt-2 border-t border-neutral-800/60">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-neutral-500 px-3 py-1.5 block">
              Core plugins
            </span>

            {[
              { id: 'plugin-backlinks', label: 'Backlinks' },
              { id: 'plugin-canvas', label: 'Canvas' },
              { id: 'plugin-command', label: 'Command palette' },
              { id: 'plugin-daily', label: 'Daily notes' },
              { id: 'plugin-switcher', label: 'Quick switcher' },
              { id: 'plugin-templates', label: 'Templates' },
              { id: 'plugin-wordcount', label: 'Word count' },
            ].map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`w-full text-left px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center justify-between ${
                    isActive
                      ? accentClasses.pill
                      : 'text-neutral-400 hover:bg-neutral-800/60 hover:text-white'
                  }`}
                >
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* RIGHT MAIN CONTENT PANEL */}
        <div className="flex-1 bg-[#1e1e1e] overflow-y-auto p-6 sm:p-8 custom-scrollbar space-y-6">
          
          {/* ==================== 1. GENERAL TAB ==================== */}
          {activeTab === 'general' && (
            <div className="space-y-8 animate-in fade-in duration-150">
              
              {/* App Section */}
              <div className="space-y-4">
                <h2 className="text-xl font-bold text-white tracking-tight border-b border-neutral-800 pb-2">
                  App
                </h2>

                {/* Current Version Row */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-neutral-800/60 pb-4">
                  <div className="space-y-1">
                    <div className="text-sm font-semibold text-white flex items-center gap-2">
                      <span>Current version: v1.6.3</span>
                    </div>
                    <p className="text-xs text-neutral-400">
                      (Installer version: v1.4.13)
                    </p>
                    <p className="text-xs text-emerald-400 font-medium">
                      Jotting is up to date!
                    </p>
                    <a
                      href="#changelog"
                      onClick={(e) => {
                        e.preventDefault();
                        alert('Jotting v1.6.3 Changelog:\n- Enhanced Knowledge Graph Finder\n- Improved Wikilink auto-completion\n- Updated Markdown task list rendering\n- Jotting Sync & Canvas updates.');
                      }}
                      className={`text-xs ${accentClasses.link}`}
                    >
                      Read the changelog.
                    </a>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={handleCheckForUpdates}
                      disabled={checkingUpdate}
                      className={`px-4 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-xs font-semibold text-white transition-all cursor-pointer border border-neutral-700/80 flex items-center gap-2 ${
                        checkingUpdate ? 'opacity-50' : ''
                      }`}
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
                      <span>{checkingUpdate ? 'Checking...' : 'Check for updates'}</span>
                    </button>
                  </div>
                </div>

                {updateMessage && (
                  <div className="p-3 bg-emerald-950/60 border border-emerald-800/80 rounded-xl text-xs text-emerald-300 font-mono">
                    {updateMessage}
                  </div>
                )}

                {/* Automatic updates Row */}
                <div className="flex items-center justify-between border-b border-neutral-800/60 pb-4">
                  <div className="space-y-0.5">
                    <h3 className="text-sm font-semibold text-white">Automatic updates</h3>
                    <p className="text-xs text-neutral-400">
                      Turn this off to prevent the app from checking for updates.
                    </p>
                  </div>
                  <button
                    onClick={() => updateField('autoUpdates', !localSettings.autoUpdates)}
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer flex items-center ${
                      localSettings.autoUpdates ? accentClasses.toggle : 'bg-neutral-700'
                    }`}
                  >
                    <div
                      className={`w-5 h-5 rounded-full bg-white transition-transform ${
                        localSettings.autoUpdates ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {/* Language Row */}
                <div className="flex items-center justify-between border-b border-neutral-800/60 pb-4">
                  <div className="space-y-0.5">
                    <h3 className="text-sm font-semibold text-white">Language</h3>
                    <p className="text-xs text-neutral-400">Change the display language.</p>
                    <a
                      href="#language"
                      onClick={(e) => {
                        e.preventDefault();
                        alert('To add a custom language pack, visit obsidian.md/translate or install a language plugin.');
                      }}
                      className={`text-xs ${accentClasses.link}`}
                    >
                      Learn how to add a new language to Obsidian.
                    </a>
                  </div>

                  <select
                    value={localSettings.language}
                    onChange={(e) => updateField('language', e.target.value)}
                    className="bg-[#121212] border border-neutral-700 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-500 cursor-pointer"
                  >
                    <option value="English">English</option>
                    <option value="Spanish">Español</option>
                    <option value="French">Français</option>
                    <option value="German">Deutsch</option>
                    <option value="Japanese">日本語</option>
                    <option value="Chinese">Simplified Chinese</option>
                  </select>
                </div>

                {/* Help Row */}
                <div className="flex items-center justify-between border-b border-neutral-800/60 pb-4">
                  <div className="space-y-0.5">
                    <h3 className="text-sm font-semibold text-white">Help</h3>
                    <p className="text-xs text-neutral-400">
                      Learn how to use Obsidian and get help from the community.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => alert('Opening Obsidian Official Documentation & Community Forum.')}
                      className="px-3 py-1.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-xs text-white cursor-pointer border border-neutral-700"
                    >
                      Docs &amp; Forum
                    </button>
                  </div>
                </div>
              </div>

              {/* Account Section */}
              <div className="space-y-4">
                <h2 className="text-xl font-bold text-white tracking-tight border-b border-neutral-800 pb-2">
                  Account
                </h2>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-neutral-800/60 pb-4">
                  <div className="space-y-0.5">
                    <h3 className="text-sm font-semibold text-white">Your account</h3>
                    <p className="text-xs text-neutral-400 max-w-md">
                      {localSettings.isLoggedIn
                        ? `Logged in as ${localSettings.userName} (${localSettings.userEmail}). Sync active.`
                        : "You're not logged in right now. An account is only needed for Obsidian Sync, Obsidian Publish, and early access versions."}
                    </p>
                  </div>

                  <button
                    onClick={() => {
                      if (localSettings.isLoggedIn) {
                        updateField('isLoggedIn', false);
                      } else {
                        updateField('isLoggedIn', true);
                      }
                    }}
                    className={`px-4 py-2 rounded-xl text-xs font-bold text-white transition-all cursor-pointer ${
                      localSettings.isLoggedIn ? 'bg-neutral-800 hover:bg-neutral-700' : accentClasses.bg
                    }`}
                  >
                    {localSettings.isLoggedIn ? 'Log out' : 'Log in'}
                  </button>
                </div>
              </div>

              {/* Commercial License Section */}
              <div className="space-y-4">
                <h2 className="text-xl font-bold text-white tracking-tight border-b border-neutral-800 pb-2">
                  Commercial license
                </h2>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-neutral-800/60 pb-4">
                  <div className="space-y-0.5">
                    <h3 className="text-sm font-semibold text-white">Commercial license</h3>
                    <p className="text-xs text-neutral-400 max-w-md">
                      A commercial license is required if you use Obsidian for work within a for-profit company of two or more people.
                    </p>
                    <span
                      className={`text-xs ${accentClasses.link}`}
                      title="Commercial License: ₹4,200/user/year for enterprise usage."
                    >
                      Commercial License: ₹4,200/user/year
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={onClose}
                    className={`px-5 py-2 rounded-xl text-xs font-bold text-white transition-all cursor-pointer shadow-md ${accentClasses.bg}`}
                  >
                    Manage in Settings
                  </button>
                </div>
              </div>

            </div>
          )}

          {/* ==================== 2. EDITOR TAB ==================== */}
          {activeTab === 'editor' && (
            <div className="space-y-6 animate-in fade-in duration-150">
              <h2 className="text-xl font-bold text-white tracking-tight border-b border-neutral-800 pb-2">
                Editor
              </h2>

              <div className="space-y-4">
                {/* Readable line length */}
                <div className="flex items-center justify-between border-b border-neutral-800/60 pb-3.5">
                  <div className="space-y-0.5 max-w-lg">
                    <h3 className="text-sm font-semibold text-white">Readable line length</h3>
                    <p className="text-xs text-neutral-400">
                      Limit maximum line length. Less content fits onscreen, but long blocks of text are more readable.
                    </p>
                  </div>
                  <button
                    onClick={() => updateField('readableLineLength', !localSettings.readableLineLength)}
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer flex items-center ${
                      localSettings.readableLineLength ? 'bg-[#5855E5]' : 'bg-neutral-700'
                    }`}
                  >
                    <div className={`w-5 h-5 rounded-full bg-white transition-transform ${localSettings.readableLineLength ? 'translate-x-5' : 'translate-x-0'}`} />
                  </button>
                </div>

                {/* Strict line breaks */}
                <div className="flex items-center justify-between border-b border-neutral-800/60 pb-3.5">
                  <div className="space-y-0.5 max-w-lg">
                    <h3 className="text-sm font-semibold text-white">Strict line breaks</h3>
                    <p className="text-xs text-neutral-400">
                      Markdown specs ignore single line breaks in reading view. Turn this off to make single line breaks visible.
                    </p>
                  </div>
                  <button
                    onClick={() => updateField('strictLineBreaks', !localSettings.strictLineBreaks)}
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer flex items-center ${
                      localSettings.strictLineBreaks ? 'bg-[#5855E5]' : 'bg-neutral-700'
                    }`}
                  >
                    <div className={`w-5 h-5 rounded-full bg-white transition-transform ${localSettings.strictLineBreaks ? 'translate-x-5' : 'translate-x-0'}`} />
                  </button>
                </div>

                {/* Properties in document */}
                <div className="flex items-center justify-between border-b border-neutral-800/60 pb-3.5">
                  <div className="space-y-0.5 max-w-lg">
                    <h3 className="text-sm font-semibold text-white">Properties in document</h3>
                    <p className="text-xs text-neutral-400">
                      Choose how properties are displayed within the editor. Select &ldquo;source&rdquo; to have the properties displayed as YAML.
                    </p>
                  </div>
                  <select
                    value={localSettings.propertiesInDocument || 'visible'}
                    onChange={(e) => updateField('propertiesInDocument', e.target.value as 'visible' | 'hidden' | 'source')}
                    className="bg-[#141414] border border-neutral-700 hover:border-neutral-500 rounded-xl px-3 py-1.5 text-xs font-medium text-white focus:outline-none cursor-pointer min-w-[120px]"
                  >
                    <option value="visible">Visible</option>
                    <option value="hidden">Hidden</option>
                    <option value="source">Source</option>
                  </select>
                </div>

                {/* Fold heading */}
                <div className="flex items-center justify-between border-b border-neutral-800/60 pb-3.5">
                  <div className="space-y-0.5 max-w-lg">
                    <h3 className="text-sm font-semibold text-white">Fold heading</h3>
                    <p className="text-xs text-neutral-400">
                      Lets you fold all content under a heading.
                    </p>
                  </div>
                  <button
                    onClick={() => updateField('foldHeading', !localSettings.foldHeading)}
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer flex items-center ${
                      localSettings.foldHeading ? 'bg-[#5855E5]' : 'bg-neutral-700'
                    }`}
                  >
                    <div className={`w-5 h-5 rounded-full bg-white transition-transform ${localSettings.foldHeading ? 'translate-x-5' : 'translate-x-0'}`} />
                  </button>
                </div>

                {/* Fold indent */}
                <div className="flex items-center justify-between border-b border-neutral-800/60 pb-3.5">
                  <div className="space-y-0.5 max-w-lg">
                    <h3 className="text-sm font-semibold text-white">Fold indent</h3>
                    <p className="text-xs text-neutral-400">
                      Lets you fold part of an indentation, such as lists.
                    </p>
                  </div>
                  <button
                    onClick={() => updateField('foldIndent', !localSettings.foldIndent)}
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer flex items-center ${
                      localSettings.foldIndent ? 'bg-[#5855E5]' : 'bg-neutral-700'
                    }`}
                  >
                    <div className={`w-5 h-5 rounded-full bg-white transition-transform ${localSettings.foldIndent ? 'translate-x-5' : 'translate-x-0'}`} />
                  </button>
                </div>

                {/* Show line number */}
                <div className="flex items-center justify-between border-b border-neutral-800/60 pb-3.5">
                  <div className="space-y-0.5 max-w-lg">
                    <h3 className="text-sm font-semibold text-white">Show line number</h3>
                    <p className="text-xs text-neutral-400">
                      Show line number in the gutter.
                    </p>
                  </div>
                  <button
                    onClick={() => updateField('showLineNumbers', !localSettings.showLineNumbers)}
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer flex items-center ${
                      localSettings.showLineNumbers ? 'bg-[#5855E5]' : 'bg-neutral-700'
                    }`}
                  >
                    <div className={`w-5 h-5 rounded-full bg-white transition-transform ${localSettings.showLineNumbers ? 'translate-x-5' : 'translate-x-0'}`} />
                  </button>
                </div>

                {/* Show indentation guides */}
                <div className="flex items-center justify-between border-b border-neutral-800/60 pb-3.5">
                  <div className="space-y-0.5 max-w-lg">
                    <h3 className="text-sm font-semibold text-white">Show indentation guides</h3>
                    <p className="text-xs text-neutral-400">
                      Show vertical relationship lines between bullet points for visual guidance.
                    </p>
                  </div>
                  <button
                    onClick={() => updateField('showIndentationGuides', !localSettings.showIndentationGuides)}
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer flex items-center ${
                      localSettings.showIndentationGuides ? 'bg-[#5855E5]' : 'bg-neutral-700'
                    }`}
                  >
                    <div className={`w-5 h-5 rounded-full bg-white transition-transform ${localSettings.showIndentationGuides ? 'translate-x-5' : 'translate-x-0'}`} />
                  </button>
                </div>

                {/* Right-to-left (RTL) */}
                <div className="flex items-center justify-between border-b border-neutral-800/60 pb-3.5">
                  <div className="space-y-0.5 max-w-lg">
                    <h3 className="text-sm font-semibold text-white">Right-to-left (RTL)</h3>
                    <p className="text-xs text-neutral-400">
                      Sets the text direction of notes to display in right-to-left.
                    </p>
                  </div>
                  <button
                    onClick={() => updateField('rightToLeft', !localSettings.rightToLeft)}
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer flex items-center ${
                      localSettings.rightToLeft ? 'bg-[#5855E5]' : 'bg-neutral-700'
                    }`}
                  >
                    <div className={`w-5 h-5 rounded-full bg-white transition-transform ${localSettings.rightToLeft ? 'translate-x-5' : 'translate-x-0'}`} />
                  </button>
                </div>

                {/* Section Subheading: Behavior */}
                <div className="pt-3 pb-1">
                  <h3 className="text-sm font-bold tracking-tight text-white">Behavior</h3>
                </div>

                {/* Spellcheck */}
                <div className="flex items-center justify-between border-b border-neutral-800/60 pb-3.5">
                  <div className="space-y-0.5 max-w-lg">
                    <h3 className="text-sm font-semibold text-white">Spellcheck</h3>
                    <p className="text-xs text-neutral-400">
                      Turn on the spellchecker.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => alert('Spellcheck Language Options')}
                      className="p-1 rounded hover:bg-neutral-800 text-neutral-400 hover:text-white transition-colors cursor-pointer"
                      title="Spellcheck Settings"
                    >
                      <Sliders className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => updateField('spellcheck', !localSettings.spellcheck)}
                      className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer flex items-center ${
                        localSettings.spellcheck ? 'bg-[#5855E5]' : 'bg-neutral-700'
                      }`}
                    >
                      <div className={`w-5 h-5 rounded-full bg-white transition-transform ${localSettings.spellcheck ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                  </div>
                </div>

                {/* Spellcheck languages */}
                <div className="flex items-center justify-between border-b border-neutral-800/60 pb-3.5">
                  <div className="space-y-0.5 max-w-lg">
                    <h3 className="text-sm font-semibold text-white">Spellcheck languages</h3>
                    <p className="text-xs text-neutral-400">
                      The native spellchecker will automatically detect the language being used for you on macOS.
                    </p>
                  </div>
                  <span className="text-xs font-mono text-neutral-300 bg-neutral-800 px-2.5 py-1 rounded-lg border border-neutral-700/60">
                    {localSettings.spellcheckLanguage || 'English (US)'}
                  </span>
                </div>

                {/* Auto pair brackets */}
                <div className="flex items-center justify-between border-b border-neutral-800/60 pb-3.5">
                  <div className="space-y-0.5 max-w-lg">
                    <h3 className="text-sm font-semibold text-white">Auto pair brackets</h3>
                    <p className="text-xs text-neutral-400">
                      Pair brackets and quotes automatically.
                    </p>
                  </div>
                  <button
                    onClick={() => updateField('autoPairBrackets', !localSettings.autoPairBrackets)}
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer flex items-center ${
                      localSettings.autoPairBrackets ? 'bg-[#5855E5]' : 'bg-neutral-700'
                    }`}
                  >
                    <div className={`w-5 h-5 rounded-full bg-white transition-transform ${localSettings.autoPairBrackets ? 'translate-x-5' : 'translate-x-0'}`} />
                  </button>
                </div>

                {/* Auto pair Markdown syntax */}
                <div className="flex items-center justify-between border-b border-neutral-800/60 pb-3.5">
                  <div className="space-y-0.5 max-w-lg">
                    <h3 className="text-sm font-semibold text-white">Auto pair Markdown syntax</h3>
                    <p className="text-xs text-neutral-400">
                      Pair symbols automatically for bold, italic, code, and more.
                    </p>
                  </div>
                  <button
                    onClick={() => updateField('autoPairMarkdown', !localSettings.autoPairMarkdown)}
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer flex items-center ${
                      localSettings.autoPairMarkdown ? 'bg-[#5855E5]' : 'bg-neutral-700'
                    }`}
                  >
                    <div className={`w-5 h-5 rounded-full bg-white transition-transform ${localSettings.autoPairMarkdown ? 'translate-x-5' : 'translate-x-0'}`} />
                  </button>
                </div>

                {/* Smart indent lists */}
                <div className="flex items-center justify-between border-b border-neutral-800/60 pb-3.5">
                  <div className="space-y-0.5 max-w-lg">
                    <h3 className="text-sm font-semibold text-white">Smart indent lists</h3>
                    <p className="text-xs text-neutral-400">
                      Automatically set indentation and place list items correctly.
                    </p>
                  </div>
                  <button
                    onClick={() => updateField('smartIndentLists', !localSettings.smartIndentLists)}
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer flex items-center ${
                      localSettings.smartIndentLists ? 'bg-[#5855E5]' : 'bg-neutral-700'
                    }`}
                  >
                    <div className={`w-5 h-5 rounded-full bg-white transition-transform ${localSettings.smartIndentLists ? 'translate-x-5' : 'translate-x-0'}`} />
                  </button>
                </div>

                {/* Indent using tabs */}
                <div className="flex items-center justify-between border-b border-neutral-800/60 pb-3.5">
                  <div className="space-y-0.5 max-w-lg">
                    <h3 className="text-sm font-semibold text-white">Indent using tabs</h3>
                    <p className="text-xs text-neutral-400">
                      Use tabs to indent by pressing the &ldquo;Tab&rdquo; key. Turn this off to indent using up to 4 spaces.
                    </p>
                  </div>
                  <button
                    onClick={() => updateField('indentUsingTabs', !localSettings.indentUsingTabs)}
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer flex items-center ${
                      localSettings.indentUsingTabs ? 'bg-[#5855E5]' : 'bg-neutral-700'
                    }`}
                  >
                    <div className={`w-5 h-5 rounded-full bg-white transition-transform ${localSettings.indentUsingTabs ? 'translate-x-5' : 'translate-x-0'}`} />
                  </button>
                </div>

                {/* Tab indent size */}
                <div className="flex items-center justify-between border-b border-neutral-800/60 pb-3.5">
                  <div className="space-y-0.5 max-w-lg">
                    <h3 className="text-sm font-semibold text-white">Tab indent size</h3>
                    <p className="text-xs text-neutral-400">
                      Number of spaces a tab character will render as.
                    </p>
                  </div>
                  <select
                    value={localSettings.tabSize}
                    onChange={(e) => updateField('tabSize', parseInt(e.target.value))}
                    className="bg-[#141414] border border-neutral-700 hover:border-neutral-500 rounded-xl px-3 py-1.5 text-xs font-medium text-white focus:outline-none cursor-pointer"
                  >
                    <option value={2}>2 spaces</option>
                    <option value={4}>4 spaces</option>
                    <option value={8}>8 spaces</option>
                  </select>
                </div>

                {/* Section Subheading: Advanced */}
                <div className="pt-3 pb-1">
                  <h3 className="text-sm font-bold tracking-tight text-white">Advanced</h3>
                </div>

                {/* Auto convert HTML */}
                <div className="flex items-center justify-between border-b border-neutral-800/60 pb-3.5">
                  <div className="space-y-0.5 max-w-lg">
                    <h3 className="text-sm font-semibold text-white">Auto convert HTML</h3>
                    <p className="text-xs text-neutral-400">
                      Automatically convert HTML to Markdown when pasting and drag-and-drop from webpages. Use Ctrl/Cmd+Shift+V to paste without conversion.
                    </p>
                  </div>
                  <button
                    onClick={() => updateField('autoConvertHtml', !localSettings.autoConvertHtml)}
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer flex items-center ${
                      localSettings.autoConvertHtml ? 'bg-[#5855E5]' : 'bg-neutral-700'
                    }`}
                  >
                    <div className={`w-5 h-5 rounded-full bg-white transition-transform ${localSettings.autoConvertHtml ? 'translate-x-5' : 'translate-x-0'}`} />
                  </button>
                </div>

                {/* Vim key bindings */}
                <div className="flex items-center justify-between border-b border-neutral-800/60 pb-3.5">
                  <div className="space-y-0.5 max-w-lg">
                    <h3 className="text-sm font-semibold text-white">Vim key bindings</h3>
                    <p className="text-xs text-neutral-400">
                      Allows you to use Vim key bindings when editing.
                    </p>
                  </div>
                  <button
                    onClick={() => updateField('vimKeyBindings', !localSettings.vimKeyBindings)}
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer flex items-center ${
                      localSettings.vimKeyBindings ? 'bg-[#5855E5]' : 'bg-neutral-700'
                    }`}
                  >
                    <div className={`w-5 h-5 rounded-full bg-white transition-transform ${localSettings.vimKeyBindings ? 'translate-x-5' : 'translate-x-0'}`} />
                  </button>
                </div>

                {/* Always focus new tabs */}
                <div className="flex items-center justify-between border-b border-neutral-800/60 pb-3.5">
                  <div className="space-y-0.5 max-w-lg">
                    <h3 className="text-sm font-semibold text-white">Always focus new tabs</h3>
                    <p className="text-xs text-neutral-400">
                      When you open a link in a new tab, switch to it immediately.
                    </p>
                  </div>
                  <button
                    onClick={() => updateField('alwaysFocusNewTabs', !localSettings.alwaysFocusNewTabs)}
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer flex items-center ${
                      localSettings.alwaysFocusNewTabs ? 'bg-[#5855E5]' : 'bg-neutral-700'
                    }`}
                  >
                    <div className={`w-5 h-5 rounded-full bg-white transition-transform ${localSettings.alwaysFocusNewTabs ? 'translate-x-5' : 'translate-x-0'}`} />
                  </button>
                </div>

                {/* Default view for new tabs */}
                <div className="flex items-center justify-between border-b border-neutral-800/60 pb-3.5">
                  <div className="space-y-0.5 max-w-lg">
                    <h3 className="text-sm font-semibold text-white">Default view for new tabs</h3>
                    <p className="text-xs text-neutral-400">
                      The default view that a new markdown tab gets opened in.
                    </p>
                  </div>
                  <select
                    value={localSettings.defaultViewMode}
                    onChange={(e) => updateField('defaultViewMode', e.target.value as 'edit' | 'reading')}
                    className="bg-[#141414] border border-neutral-700 hover:border-neutral-500 rounded-xl px-3 py-1.5 text-xs font-medium text-white focus:outline-none cursor-pointer min-w-[140px]"
                  >
                    <option value="edit">Editing view</option>
                    <option value="reading">Reading view</option>
                  </select>
                </div>

                {/* Default editing mode */}
                <div className="flex items-center justify-between border-b border-neutral-800/60 pb-3.5">
                  <div className="space-y-0.5 max-w-lg">
                    <h3 className="text-sm font-semibold text-white">Default editing mode</h3>
                    <p className="text-xs text-neutral-400">
                      The default editing mode a new tab will start with.
                    </p>
                  </div>
                  <select
                    value={localSettings.defaultEditingMode}
                    onChange={(e) => updateField('defaultEditingMode', e.target.value as 'live' | 'source')}
                    className="bg-[#141414] border border-neutral-700 hover:border-neutral-500 rounded-xl px-3 py-1.5 text-xs font-medium text-white focus:outline-none cursor-pointer min-w-[140px]"
                  >
                    <option value="live">Live Preview</option>
                    <option value="source">Source mode</option>
                  </select>
                </div>

                {/* Show editing mode in status bar */}
                <div className="flex items-center justify-between border-b border-neutral-800/60 pb-3.5">
                  <div className="space-y-0.5 max-w-lg">
                    <h3 className="text-sm font-semibold text-white">Show editing mode in status bar</h3>
                    <p className="text-xs text-neutral-400">
                      Show the editing mode toggle in the status bar.
                    </p>
                  </div>
                  <button
                    onClick={() => updateField('showEditingModeInStatusBar', !localSettings.showEditingModeInStatusBar)}
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer flex items-center ${
                      localSettings.showEditingModeInStatusBar ? 'bg-[#5855E5]' : 'bg-neutral-700'
                    }`}
                  >
                    <div className={`w-5 h-5 rounded-full bg-white transition-transform ${localSettings.showEditingModeInStatusBar ? 'translate-x-5' : 'translate-x-0'}`} />
                  </button>
                </div>

                {/* Word counter */}
                <div className="flex items-center justify-between border-b border-neutral-800/60 pb-3.5">
                  <div className="space-y-0.5 max-w-lg">
                    <h3 className="text-sm font-semibold text-white">Word counter</h3>
                    <p className="text-xs text-neutral-400">
                      Word counter visible or hidden in status bar (Hidden by default).
                    </p>
                  </div>
                  <select
                    value={localSettings.showWordCounter ? 'visible' : 'hidden'}
                    onChange={(e) => updateField('showWordCounter', e.target.value === 'visible')}
                    className="bg-[#141414] border border-neutral-700 hover:border-neutral-500 rounded-xl px-3 py-1.5 text-xs font-medium text-white focus:outline-none cursor-pointer min-w-[140px]"
                  >
                    <option value="hidden">Hidden</option>
                    <option value="visible">Visible</option>
                  </select>
                </div>

                {/* Font Size Slider */}
                <div className="flex items-center justify-between border-b border-neutral-800/60 pb-3.5">
                  <div className="space-y-0.5 max-w-lg">
                    <h3 className="text-sm font-semibold text-white">Font size ({localSettings.fontSize}px)</h3>
                    <p className="text-xs text-neutral-400">Adjust document text size in editor canvas.</p>
                  </div>
                  <input
                    type="range"
                    min={12}
                    max={24}
                    value={localSettings.fontSize}
                    onChange={(e) => updateField('fontSize', parseInt(e.target.value))}
                    className="w-36 accent-[#5855E5] cursor-pointer"
                  />
                </div>

              </div>
            </div>
          )}

          {/* ==================== 3. FILES AND LINKS TAB ==================== */}
          {activeTab === 'files' && (
            <div className="space-y-6 animate-in fade-in duration-150">
              <h2 className="text-xl font-bold text-white tracking-tight border-b border-neutral-800 pb-2">
                Files and links
              </h2>

              <div className="space-y-4">
                {/* Default location for new notes */}
                <div className="flex items-center justify-between border-b border-neutral-800/60 pb-4">
                  <div className="space-y-0.5">
                    <h3 className="text-sm font-semibold text-white">Default location for new notes</h3>
                    <p className="text-xs text-neutral-400">Where newly created notes are saved in vault.</p>
                  </div>
                  <select
                    value={localSettings.newNoteLocation}
                    onChange={(e) => updateField('newNoteLocation', e.target.value as any)}
                    className="bg-[#121212] border border-neutral-700 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none cursor-pointer"
                  >
                    <option value="root">Vault root</option>
                    <option value="current">Same folder as current note</option>
                    <option value="folder">Specified folder (&quot;jottings&quot;)</option>
                  </select>
                </div>

                {/* Auto Update Internal Links */}
                <div className="flex items-center justify-between border-b border-neutral-800/60 pb-4">
                  <div className="space-y-0.5">
                    <h3 className="text-sm font-semibold text-white">Auto update internal links</h3>
                    <p className="text-xs text-neutral-400">Automatically update [[wikilinks]] when a note title changes.</p>
                  </div>
                  <button
                    onClick={() => updateField('autoUpdateLinks', !localSettings.autoUpdateLinks)}
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer flex items-center ${
                      localSettings.autoUpdateLinks ? accentClasses.toggle : 'bg-neutral-700'
                    }`}
                  >
                    <div className={`w-5 h-5 rounded-full bg-white transition-transform ${localSettings.autoUpdateLinks ? 'translate-x-5' : 'translate-x-0'}`} />
                  </button>
                </div>

                {/* Deleted files strategy */}
                <div className="flex items-center justify-between border-b border-neutral-800/60 pb-4">
                  <div className="space-y-0.5">
                    <h3 className="text-sm font-semibold text-white">Deleted files strategy</h3>
                    <p className="text-xs text-neutral-400">How deleted notes are handled.</p>
                  </div>
                  <select
                    value={localSettings.deleteStrategy}
                    onChange={(e) => updateField('deleteStrategy', e.target.value as any)}
                    className="bg-[#121212] border border-neutral-700 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none cursor-pointer"
                  >
                    <option value="trash">Move to system trash</option>
                    <option value="permanent">Delete permanently</option>
                  </select>
                </div>

                {/* Section Subheading: Local Vault Storage & Backup */}
                <div className="pt-3 pb-1">
                  <h3 className="text-sm font-bold tracking-tight text-white flex items-center gap-2">
                    <HardDrive className="w-4 h-4 text-emerald-400" />
                    Local Vault Storage &amp; Data
                  </h3>
                </div>

                {/* Storage Meter & Backup Controls */}
                <div className="p-4 rounded-xl bg-[#121214] border border-neutral-800/80 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="text-xs font-semibold text-neutral-200 block">Local Device Storage Usage</span>
                      <span className="text-[11px] text-neutral-400 font-mono">
                        Estimated ~{getLocalStorageUsageKB()} KB used for notes, mindmaps &amp; workspaces
                      </span>
                    </div>
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-emerald-950/80 text-emerald-300 border border-emerald-800/60">
                      100% Private Offline
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => exportCompleteVaultBackup()}
                      className="px-3 py-2 rounded-lg bg-indigo-600/20 hover:bg-indigo-600 border border-indigo-500/40 text-indigo-200 hover:text-white text-xs font-medium transition-all flex items-center justify-center gap-2 cursor-pointer shadow-xs"
                    >
                      <Archive className="w-3.5 h-3.5" />
                      <span>Export Full Vault (.json)</span>
                    </button>

                    <label className="px-3 py-2 rounded-lg bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-neutral-200 hover:text-white text-xs font-medium transition-all flex items-center justify-center gap-2 cursor-pointer shadow-xs">
                      <Download className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Restore Vault Backup</span>
                      <input
                        type="file"
                        accept=".json"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            const text = await file.text();
                            const res = importCompleteVaultBackup(text);
                            if (res) {
                              window.location.reload();
                            } else {
                              alert("Invalid vault backup file.");
                            }
                          }
                        }}
                      />
                    </label>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ==================== 4. APPEARANCE TAB ==================== */}
          {activeTab === 'appearance' && (
            <div className="space-y-6 animate-in fade-in duration-150">
              <h2 className="text-xl font-bold text-white tracking-tight border-b border-neutral-800 pb-2">
                Appearance
              </h2>

              <div className="space-y-4">
                {/* Theme Mode Switcher (Light & Dark) */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-neutral-800/60 pb-4">
                  <div className="space-y-0.5">
                    <h3 className="text-sm font-semibold text-white">Base color scheme</h3>
                    <p className="text-xs text-neutral-400">
                      Switch the entire app, diagrams, code blocks, and SVGs between Light and Dark mode.
                    </p>
                  </div>
                  <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-black border border-slate-200 dark:border-neutral-800 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setAppTheme('light');
                        updateField('theme', 'light');
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                        appTheme === 'light'
                          ? 'bg-slate-900 text-white shadow-xs'
                          : 'text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Sun className="w-3.5 h-3.5" />
                      <span>Light</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAppTheme('dark');
                        updateField('theme', 'dark');
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                        appTheme === 'dark'
                          ? 'bg-indigo-600 text-white shadow-xs'
                          : 'text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Moon className="w-3.5 h-3.5" />
                      <span>Dark</span>
                    </button>
                  </div>
                </div>

                {/* Accent Color Picker */}
                <div className="space-y-2 border-b border-neutral-800/60 pb-4">
                  <h3 className="text-sm font-semibold text-white">Accent color</h3>
                  <p className="text-xs text-neutral-400">Choose primary highlight accent for Jotting controls.</p>
                  <div className="flex items-center gap-2 pt-1">
                    {[
                      { id: 'amber', bg: 'bg-amber-500', name: 'Amber (Jotting)' },
                      { id: 'indigo', bg: 'bg-indigo-500', name: 'Indigo' },
                      { id: 'purple', bg: 'bg-purple-500', name: 'Purple' },
                      { id: 'cyan', bg: 'bg-cyan-500', name: 'Cyan' },
                      { id: 'emerald', bg: 'bg-emerald-500', name: 'Emerald' },
                      { id: 'rose', bg: 'bg-rose-500', name: 'Rose' },
                    ].map((c) => (
                      <button
                        key={c.id}
                        onClick={() => updateField('accentColor', c.id as any)}
                        className={`w-8 h-8 rounded-full ${c.bg} cursor-pointer flex items-center justify-center transition-transform hover:scale-110 ${
                          localSettings.accentColor === c.id ? 'ring-2 ring-white ring-offset-2 ring-offset-[#1e1e1e]' : ''
                        }`}
                        title={c.name}
                      >
                        {localSettings.accentColor === c.id && <Check className="w-4 h-4 text-white" />}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Font Family */}
                <div className="flex items-center justify-between border-b border-neutral-800/60 pb-4">
                  <div className="space-y-0.5">
                    <h3 className="text-sm font-semibold text-white">Font family</h3>
                    <p className="text-xs text-neutral-400">Typography style across vault and editor.</p>
                  </div>
                  <select
                    value={localSettings.fontFamily}
                    onChange={(e) => updateField('fontFamily', e.target.value as any)}
                    className="bg-[#121212] border border-neutral-700 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none cursor-pointer font-mono"
                  >
                    <option value="sans">Inter / Sans-Serif</option>
                    <option value="serif">Playfair / Serif</option>
                    <option value="mono">Fira Code / Monospace</option>
                  </select>
                </div>

              </div>
            </div>
          )}

          {/* ==================== 5. HOTKEYS TAB ==================== */}
          {activeTab === 'hotkeys' && (
            <div className="space-y-6 animate-in fade-in duration-150">
              <div className="flex items-center justify-between border-b border-neutral-800 pb-2">
                <h2 className="text-xl font-bold text-white tracking-tight">Hotkeys</h2>
                <div className="relative w-56">
                  <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-2.5" />
                  <input
                    type="text"
                    value={hotkeySearch}
                    onChange={(e) => setHotkeySearch(e.target.value)}
                    placeholder="Filter hotkeys..."
                    className="w-full bg-[#121212] border border-neutral-700 rounded-xl pl-8 pr-3 py-1 text-xs text-white placeholder-neutral-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-2">
                {[
                  { command: 'Format Code Block (Triple backticks)', keys: 'Cmd + Shift + K' },
                  { command: 'Format Checkbox Task List', keys: 'Cmd + Shift + C' },
                  { command: 'Indent Nested List Item', keys: 'Tab' },
                  { command: 'Outdent Nested List Item', keys: 'Shift + Tab' },
                  { command: 'Open Quick Switcher', keys: 'Cmd + O' },
                  { command: 'Open Command Palette', keys: 'Cmd + P' },
                  { command: 'Launch Knowledge Graph Finder', keys: 'Cmd + G' },
                  { command: 'Toggle Left Sidebar', keys: 'Cmd + \\' },
                  { command: 'Toggle Right Sidebar', keys: 'Cmd + Shift + \\' },
                  { command: 'Save Current Document', keys: 'Cmd + S' },
                ]
                  .filter((item) => item.command.toLowerCase().includes(hotkeySearch.toLowerCase()))
                  .map((hk, idx) => (
                    <div
                      key={idx}
                      className="p-3 bg-[#141414] border border-neutral-800 rounded-xl flex items-center justify-between text-xs"
                    >
                      <span className="font-semibold text-white">{hk.command}</span>
                      <div className="flex items-center gap-2">
                        <span className="px-2.5 py-1 rounded bg-neutral-800 border border-neutral-700 font-mono text-[11px] text-amber-300 font-bold">
                          {hk.keys}
                        </span>
                        <button
                          onClick={() => alert(`Custom keybinding configured for ${hk.command}`)}
                          className="text-[11px] text-neutral-400 hover:text-white underline cursor-pointer"
                        >
                          Customize
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {/* ==================== 6. CORE PLUGINS TAB ==================== */}
          {activeTab === 'core-plugins' && (
            <div className="space-y-6 animate-in fade-in duration-150">
              <h2 className="text-xl font-bold text-white tracking-tight border-b border-neutral-800 pb-2">
                Core plugins
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  { id: 'backlinks', name: 'Backlinks', desc: 'Display backlink mentions across notes.' },
                  { id: 'canvas', name: 'Canvas & Mindmap', desc: 'Interactive concept map and visual node canvas.' },
                  { id: 'commandPalette', name: 'Command Palette', desc: 'Quick execution menu (Cmd+P).' },
                  { id: 'dailyNotes', name: 'Daily Notes', desc: 'Automated daily journal jotting generator.' },
                  { id: 'fileRecovery', name: 'File Recovery', desc: 'Snapshot history and auto-backups.' },
                  { id: 'noteComposer', name: 'Note Composer', desc: 'Merge and split Markdown note sections.' },
                  { id: 'pagePreview', name: 'Page Preview', desc: 'Hover preview over [[wikilinks]].' },
                  { id: 'quickSwitcher', name: 'Quick Switcher', desc: 'Fast document search modal (Cmd+O).' },
                  { id: 'templates', name: 'Templates', desc: 'Insert pre-built note layouts.' },
                  { id: 'wordCount', name: 'Word Count', desc: 'Live character and word counter.' },
                  { id: 'audioRecorder', name: 'Audio Recorder', desc: 'Embed voice memo recordings.' },
                ].map((plugin) => {
                  const isEnabled = localSettings.enabledPlugins[plugin.id as keyof JottingSettingsState['enabledPlugins']];
                  return (
                    <div
                      key={plugin.id}
                      className="p-3.5 bg-[#141414] border border-neutral-800 rounded-xl flex items-center justify-between gap-3"
                    >
                      <div className="space-y-0.5">
                        <span className="text-xs font-bold text-white block">{plugin.name}</span>
                        <p className="text-[11px] text-neutral-400">{plugin.desc}</p>
                      </div>

                      <button
                        onClick={() => toggleCorePlugin(plugin.id as any)}
                        className={`w-10 h-5 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 flex items-center ${
                          isEnabled ? accentClasses.toggle : 'bg-neutral-700'
                        }`}
                      >
                        <div className={`w-4 h-4 rounded-full bg-white transition-transform ${isEnabled ? 'translate-x-5' : 'translate-x-0'}`} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ==================== 7. COMMUNITY PLUGINS TAB ==================== */}
          {activeTab === 'community-plugins' && (
            <div className="space-y-6 animate-in fade-in duration-150">
              <h2 className="text-xl font-bold text-white tracking-tight border-b border-neutral-800 pb-2">
                Community plugins
              </h2>

              <div className="p-4 bg-[#141414] border border-neutral-800 rounded-2xl space-y-4">
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <h3 className="text-sm font-semibold text-white">Restricted mode</h3>
                    <p className="text-xs text-neutral-400">
                      Restricted mode protects your computer by blocking third-party community plugins.
                    </p>
                  </div>
                  <button
                    onClick={() => updateField('restrictedMode', !localSettings.restrictedMode)}
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer flex items-center ${
                      localSettings.restrictedMode ? 'bg-neutral-700' : accentClasses.toggle
                    }`}
                  >
                    <div className={`w-5 h-5 rounded-full bg-white transition-transform ${!localSettings.restrictedMode ? 'translate-x-5' : 'translate-x-0'}`} />
                  </button>
                </div>

                <div className="pt-2 border-t border-neutral-800 flex items-center justify-between">
                  <span className="text-xs text-neutral-300 font-medium">Explore Community Plugins &amp; Themes:</span>
                  <button
                    onClick={() => {
                      if (onOpenPluginMarketplace) {
                        onClose();
                        onOpenPluginMarketplace();
                      } else {
                        alert('Community Plugin Marketplace initialized.');
                      }
                    }}
                    className={`px-4 py-2 rounded-xl text-xs font-bold text-white transition-all cursor-pointer flex items-center gap-1.5 shadow-md ${accentClasses.bg}`}
                  >
                    <Puzzle className="w-3.5 h-3.5" />
                    <span>Browse Plugin Marketplace</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ==================== 8. CORE PLUGIN INDIVIDUAL SETTINGS ==================== */}
          {activeTab.startsWith('plugin-') && (
            <div className="space-y-6 animate-in fade-in duration-150">
              <h2 className="text-xl font-bold text-white tracking-tight border-b border-neutral-800 pb-2 capitalize">
                {activeTab.replace('plugin-', '')} Plugin Settings
              </h2>

              <div className="p-4 bg-[#141414] border border-neutral-800 rounded-2xl space-y-4">
                {activeTab === 'plugin-daily' && (
                  <>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-white block">Date Format</label>
                      <input
                        type="text"
                        value={localSettings.dailyNoteFormat}
                        onChange={(e) => updateField('dailyNoteFormat', e.target.value)}
                        className="w-full bg-[#121212] border border-neutral-700 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none font-mono"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-white block">New File Location</label>
                      <input
                        type="text"
                        value={localSettings.dailyNoteFolder}
                        onChange={(e) => updateField('dailyNoteFolder', e.target.value)}
                        className="w-full bg-[#121212] border border-neutral-700 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none"
                      />
                    </div>
                  </>
                )}

                {activeTab !== 'plugin-daily' && (
                  <p className="text-xs text-neutral-400 italic">
                    Configured settings for {activeTab.replace('plugin-', '')} are currently active and synced with vault environment.
                  </p>
                )}
              </div>
            </div>
          )}

        </div>
      </div>
    </div>
  );
};
