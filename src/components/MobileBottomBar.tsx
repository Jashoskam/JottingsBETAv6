import React, { useState } from 'react';
import {
  Bot,
  Bug,
  Compass,
  FolderOpen,
  HardDrive,
  HelpCircle,
  ListTree,
  Mic,
  Moon,
  MoreHorizontal,
  PenLine,
  Plus,
  Sun,
  X,
} from 'lucide-react';

export type MobileActiveTab = 'files' | 'write' | 'ai';

interface MobileBottomBarProps {
  activeTab: MobileActiveTab;
  onSelectFiles: () => void;
  onSelectWrite: () => void;
  onCreateNew: () => void;
  onSelectAi: () => void;
  onOpenOutline: () => void;
  onOpenLocalStorage: () => void;
  onOpenHelp: () => void;
  onStartTour: () => void;
  onOpenFeedback: () => void;
  onOpenVoice?: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

export const MobileBottomBar: React.FC<MobileBottomBarProps> = ({
  activeTab,
  onSelectFiles,
  onSelectWrite,
  onCreateNew,
  onSelectAi,
  onOpenOutline,
  onOpenLocalStorage,
  onOpenHelp,
  onStartTour,
  onOpenFeedback,
  onOpenVoice,
  isDark,
  onToggleTheme,
}) => {
  const [isMoreOpen, setIsMoreOpen] = useState(false);

  const runAndClose = (fn: () => void) => {
    setIsMoreOpen(false);
    fn();
  };

  return (
    <>
      {/* Slide-Up Mobile More Sheet */}
      {isMoreOpen && (
        <div
          className="md:hidden fixed inset-0 z-[9980] bg-slate-950/50 dark:bg-black/70 backdrop-blur-[2px] flex items-end"
          onClick={() => setIsMoreOpen(false)}
        >
          <div
            role="dialog" aria-modal="true" aria-label="Workspace tools"
            className="w-full max-h-[calc(100dvh-1rem-env(safe-area-inset-top))] overflow-y-auto overscroll-contain rounded-t-2xl border-t border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#11141e] text-slate-900 dark:text-slate-100 shadow-2xl pb-[calc(env(safe-area-inset-bottom)+1rem)] pt-2.5 px-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drag Handle & Header */}
            <div className="flex flex-col items-center">
              <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-white/20 mb-2" />
              <div className="w-full flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Workspace Tools
                </span>
                <button
                  type="button"
                  onClick={() => setIsMoreOpen(false)}
                  aria-label="Close workspace tools"
                  className="p-3.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {onOpenVoice && (
                <button
                  type="button"
                  onClick={() => runAndClose(onOpenVoice)}
                  className="col-span-2 min-h-[52px] px-3 py-2.5 rounded-xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/70 dark:bg-indigo-500/12 active:scale-[0.98] flex items-center gap-2.5 text-left transition-all cursor-pointer"
                >
                  <Mic className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-indigo-900 dark:text-indigo-100 truncate">
                      Realtime Voice Capture
                    </div>
                    <div className="text-[10px] text-indigo-700/80 dark:text-indigo-300/80 truncate">
                      Speak directly into notes · 100% browser-local
                    </div>
                  </div>
                </button>
              )}

              <button
                type="button"
                onClick={() => runAndClose(onOpenOutline)}
                className="min-h-[52px] px-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-white/[0.03] active:scale-[0.98] flex items-center gap-2.5 text-left transition-all cursor-pointer"
              >
                <ListTree className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">Outline</div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    Table of contents
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => runAndClose(onOpenLocalStorage)}
                className="min-h-[52px] px-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-white/[0.03] active:scale-[0.98] flex items-center gap-2.5 text-left transition-all cursor-pointer"
              >
                <HardDrive className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">Local Vault</div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    Folder &amp; storage
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => runAndClose(onOpenHelp)}
                className="min-h-[52px] px-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-white/[0.03] active:scale-[0.98] flex items-center gap-2.5 text-left transition-all cursor-pointer"
              >
                <HelpCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">Help &amp; Docs</div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    Markdown &amp; keys
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => runAndClose(onStartTour)}
                className="min-h-[52px] px-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-white/[0.03] active:scale-[0.98] flex items-center gap-2.5 text-left transition-all cursor-pointer"
              >
                <Compass className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">Feature Tour</div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    Guided arrows
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => runAndClose(onOpenFeedback)}
                className="min-h-[52px] px-3 py-2.5 rounded-xl border border-rose-200 dark:border-rose-500/25 bg-rose-50/70 dark:bg-rose-950/25 active:scale-[0.98] flex items-center gap-2.5 text-left transition-all cursor-pointer"
              >
                <Bug className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-rose-800 dark:text-rose-200 truncate">
                    Feedback
                  </div>
                  <div className="text-[10px] text-rose-600/80 dark:text-rose-300/80 truncate">
                    Screenshot bug
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => runAndClose(onToggleTheme)}
                className="min-h-[52px] px-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-white/[0.03] active:scale-[0.98] flex items-center gap-2.5 text-left transition-all cursor-pointer"
              >
                {isDark ? (
                  <Sun className="w-4 h-4 text-amber-400 shrink-0" />
                ) : (
                  <Moon className="w-4 h-4 text-indigo-600 shrink-0" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">
                    {isDark ? 'Light Mode' : 'Dark Mode'}
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    Switch theme
                  </div>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Fixed Modern Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile workspace navigation"
        className="md:hidden shrink-0 z-[75] bg-white/95 dark:bg-[#0c0e14]/95 backdrop-blur-md border-t border-slate-200 dark:border-white/[0.08] px-1 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] select-none"
      >
        <div className="grid grid-cols-5 items-center gap-0.5 max-w-lg mx-auto">
          <button
            type="button"
            onClick={() => {
              setIsMoreOpen(false);
              onSelectFiles();
            }}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors cursor-pointer ${
              activeTab === 'files'
                ? 'text-indigo-600 dark:text-indigo-400 bg-indigo-50/80 dark:bg-indigo-500/10'
                : 'text-slate-500 dark:text-slate-400 active:bg-slate-100 dark:active:bg-white/[0.06]'
            }`}
          >
            <FolderOpen className="w-[18px] h-[18px]" />
            <span className="text-[10px] font-semibold leading-none">Files</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setIsMoreOpen(false);
              onSelectWrite();
            }}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors cursor-pointer ${
              activeTab === 'write'
                ? 'text-indigo-600 dark:text-indigo-400 bg-indigo-50/80 dark:bg-indigo-500/10'
                : 'text-slate-500 dark:text-slate-400 active:bg-slate-100 dark:active:bg-white/[0.06]'
            }`}
          >
            <PenLine className="w-[18px] h-[18px]" />
            <span className="text-[10px] font-semibold leading-none">Write</span>
          </button>

          {/* Center Primary Create Action */}
          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={() => {
                setIsMoreOpen(false);
                onCreateNew();
              }}
              aria-label="Create new note"
              className="w-11 h-11 rounded-2xl bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 text-white shadow-md flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
            >
              <Plus className="w-5 h-5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setIsMoreOpen(false);
              onSelectAi();
            }}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors cursor-pointer ${
              activeTab === 'ai'
                ? 'text-indigo-600 dark:text-indigo-400 bg-indigo-50/80 dark:bg-indigo-500/10'
                : 'text-slate-500 dark:text-slate-400 active:bg-slate-100 dark:active:bg-white/[0.06]'
            }`}
          >
            <Bot className="w-[18px] h-[18px]" />
            <span className="text-[10px] font-semibold leading-none">AI</span>
          </button>

          <button
            type="button"
            aria-expanded={isMoreOpen}
            onClick={() => setIsMoreOpen((v) => !v)}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors cursor-pointer ${
              isMoreOpen
                ? 'text-indigo-600 dark:text-indigo-400 bg-indigo-50/80 dark:bg-indigo-500/10'
                : 'text-slate-500 dark:text-slate-400 active:bg-slate-100 dark:active:bg-white/[0.06]'
            }`}
          >
            <MoreHorizontal className="w-[18px] h-[18px]" />
            <span className="text-[10px] font-semibold leading-none">More</span>
          </button>
        </div>
      </nav>
    </>
  );
};
