import React, { useState } from 'react';
import { AppLogo } from '../AppLogo';
import {
  ArrowLeft,
  Download,
  Frame,
  Hand,
  Link2,
  Maximize2,
  Minimize2,
  Moon,
  MousePointer,
  PenTool,
  Search,
  Share2,
  Sun,
  Upload,
  Wifi,
  WifiOff,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { BridgeStatusReport } from '../../types/studio';

export type CanvasToolMode = 'select' | 'hand' | 'frame' | 'wire' | 'annotate';

interface CollaboratorPeer {
  id: string;
  userName: string;
  color: string;
  role: string;
}

interface StudioTopBarProps {
  projectTitle: string;
  onRenameProject: (title: string) => void;
  saveStatus: 'saved' | 'saving' | 'unsaved';
  toolMode: CanvasToolMode;
  onChangeToolMode: (mode: CanvasToolMode) => void;
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFitToScreen: () => void;
  onOpenSearch: () => void;
  onOpenShare: () => void;
  onExportBoard: () => void;
  onImportBoard: (file: File) => void;
  onOpenBridgeModal: () => void;
  onBackToEditor?: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  darkMode: boolean;
  onToggleDarkMode: (e?: React.MouseEvent<HTMLButtonElement>) => void;
  activeAgentRunning: boolean;
  bridgeStatus: BridgeStatusReport | null;
  peers: CollaboratorPeer[];
}

export const StudioTopBar: React.FC<StudioTopBarProps> = ({
  projectTitle,
  onRenameProject,
  saveStatus,
  toolMode,
  onChangeToolMode,
  zoom,
  onZoomIn,
  onZoomOut,
  onFitToScreen,
  onOpenSearch,
  onOpenShare,
  onExportBoard,
  onImportBoard,
  onOpenBridgeModal,
  onBackToEditor,
  isFullscreen,
  onToggleFullscreen,
  darkMode,
  onToggleDarkMode,
  activeAgentRunning,
  bridgeStatus,
  peers,
}) => {
  const [editingTitle, setEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState(projectTitle);

  const commitTitle = () => {
    setEditingTitle(false);
    const trimmed = draftTitle.trim();
    if (trimmed && trimmed !== projectTitle) {
      onRenameProject(trimmed);
    } else {
      setDraftTitle(projectTitle);
    }
  };

  const borderCls = darkMode
    ? 'border-white/[0.07] bg-[#0F1211]/95 text-neutral-100'
    : 'border-black/[0.07] bg-[#FAF9F7]/95 text-[#141715]';
  const btnCls = darkMode
    ? 'hover:bg-white/[0.07] text-neutral-300'
    : 'hover:bg-black/[0.05] text-neutral-700';

  return (
    <header
      data-topbar="true"
      data-slate-copy-ignore="true"
      className={`z-20 flex h-11 shrink-0 items-center justify-between border-b px-3.5 backdrop-blur-md ${borderCls}`}
    >
      {/* Left: Back switcher, Brand Logo, Project Title, Save status */}
      <div className="flex items-center gap-2.5 min-w-0">
        {onBackToEditor && (
          <button
            type="button"
            onClick={onBackToEditor}
            title="Return to Jotting Editor"
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium ${btnCls}`}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Jottings</span>
          </button>
        )}

        <a href="/labs" className="text-xs underline">Local studio</a>
        <AppLogo variant="icon" size="sm" theme={darkMode ? 'dark' : 'light'} />

        <div className="h-4 w-px bg-current opacity-15" />

        {editingTitle ? (
          <input
            autoFocus
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            onBlur={commitTitle}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitTitle();
              if (e.key === 'Escape') {
                setDraftTitle(projectTitle);
                setEditingTitle(false);
              }
            }}
            className={`rounded border px-2 py-0.5 text-sm font-semibold outline-none ${
              darkMode ? 'border-white/20 bg-black/40 text-white' : 'border-black/20 bg-white text-[#141715]'
            }`}
          />
        ) : (
          <button
            type="button"
            onClick={() => {
              setDraftTitle(projectTitle);
              setEditingTitle(true);
            }}
            className="truncate text-sm font-semibold tracking-tight hover:opacity-75 max-w-[200px]"
          >
            {projectTitle}
          </button>
        )}

        <span className={`text-[11px] font-mono ${darkMode ? 'text-neutral-400' : 'text-neutral-500'}`}>
          · {saveStatus === 'saving' ? 'Saving...' : saveStatus === 'unsaved' ? 'Unsaved' : 'Saved'}
        </span>
      </div>

      {/* Center: Canvas Tool Strip & Zoom */}
      <div
        className={`hidden md:flex items-center gap-1 rounded-lg border px-1.5 py-0.5 ${
          darkMode ? 'border-white/10 bg-[#171B19]' : 'border-black/10 bg-white/80'
        }`}
      >
        {(
          [
            { id: 'select', label: 'Select (V)', icon: MousePointer },
            { id: 'hand', label: 'Pan (H)', icon: Hand },
            { id: 'frame', label: 'Frame (F)', icon: Frame },
            { id: 'wire', label: 'Connect (W)', icon: Link2 },
            { id: 'annotate', label: 'Annotate (A)', icon: PenTool },
          ] as Array<{ id: CanvasToolMode; label: string; icon: any }>
        ).map((t) => {
          const Icon = t.icon;
          const active = toolMode === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => onChangeToolMode(t.id)}
              title={t.label}
              className={`rounded px-2 py-1 text-xs inline-flex items-center gap-1 transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                active
                  ? 'bg-[#141715] text-white dark:bg-[#2E6F4E] scale-[1.03] hover:scale-[1.06] shadow-sm'
                  : 'text-neutral-600 hover:bg-black/5 dark:text-neutral-300 dark:hover:bg-white/10 hover:scale-[1.04]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
            </button>
          );
        })}

        <div className="mx-1 h-3.5 w-px bg-black/10 dark:bg-white/15" />

        <button type="button" onClick={onZoomOut} title="Zoom out" className={`rounded p-1 ${btnCls}`}>
          <ZoomOut className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onFitToScreen}
          title="Fit canvas to screen"
          className={`rounded px-1.5 py-0.5 font-mono text-[11px] tabular-nums ${btnCls}`}
        >
          {Math.round(zoom * 100)}%
        </button>
        <button type="button" onClick={onZoomIn} title="Zoom in" className={`rounded p-1 ${btnCls}`}>
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Right: Agent status, Bridge connection, Presence, Share, Export */}
      <div className="flex items-center gap-1.5">
        {activeAgentRunning && (
          <span className="hidden lg:inline-flex items-center gap-1.5 text-[11px] font-medium text-[#2E6F4E] mr-1">
            Agent running
          </span>
        )}

        <button
          type="button"
          onClick={onOpenBridgeModal}
          title="Local Bridge & Desktop App Status"
          className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium ${
            bridgeStatus?.authorized
              ? 'border-emerald-700/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : darkMode
              ? 'border-white/10 bg-white/5 text-neutral-300'
              : 'border-black/10 bg-white text-neutral-600'
          }`}
        >
          {bridgeStatus?.authorized ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
          <span className="hidden sm:inline">
            {bridgeStatus?.authorized
              ? `Bridge · ${bridgeStatus.apps.filter((a) => a.installed).length} apps`
              : 'Bridge offline'}
          </span>
        </button>

        {peers.length > 0 && (
          <div className="hidden sm:flex items-center -space-x-1.5 px-1">
            {peers.slice(0, 4).map((p) => (
              <span
                key={p.id}
                title={`${p.userName} (${p.role})`}
                className={`inline-flex h-6 w-6 items-center justify-center rounded-full border text-[10px] font-semibold text-white ${
                  darkMode ? 'border-[#111413]' : 'border-white'
                }`}
                style={{ backgroundColor: p.color }}
              >
                {p.userName.slice(0, 1).toUpperCase()}
              </span>
            ))}
          </div>
        )}

        <button type="button" onClick={onOpenSearch} title="Search canvas (Cmd/Ctrl+F)" className={`rounded-md p-1.5 ${btnCls}`}>
          <Search className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={(e) => onToggleDarkMode(e)} title="Toggle studio theme" className={`rounded-md p-1.5 ${btnCls}`}>
          {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
        </button>
        <button type="button" onClick={onToggleFullscreen} title="Toggle fullscreen" className={`rounded-md p-1.5 ${btnCls}`}>
          {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
        </button>
        <label
          title="Import workspace (.jottinglabs.json)"
          className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium ${
            darkMode
              ? 'border-white/10 bg-[#171B19] text-neutral-200 hover:bg-white/10'
              : 'border-black/10 bg-white hover:bg-neutral-100'
          }`}
        >
          <Upload className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">Import</span>
          <input
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onImportBoard(f);
              e.target.value = '';
            }}
          />
        </label>
        <button
          type="button"
          onClick={onExportBoard}
          title="Export project JSON"
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium ${
            darkMode
              ? 'border-white/10 bg-[#171B19] text-neutral-200 hover:bg-white/10'
              : 'border-black/10 bg-white hover:bg-neutral-100'
          }`}
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">Export</span>
        </button>
        <button
          type="button"
          onClick={onOpenShare}
          className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium ${
            darkMode
              ? 'border-emerald-500/30 bg-[#2E6F4E] text-white hover:bg-[#255C40]'
              : 'border-black/10 bg-white text-[#141715] hover:bg-neutral-100'
          }`}
        >
          <Share2 className="w-3.5 h-3.5" />
          <span>Share</span>
        </button>
      </div>
    </header>
  );
};
