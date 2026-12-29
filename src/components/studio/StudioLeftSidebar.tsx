import React, { useState } from 'react';
import {
  Activity,
  AppWindow,
  Boxes,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FolderLock,
  FolderOpen,
  Layers,
  Palette,
  Plus,
  Search,
  Settings,
  Sparkles,
  UserCheck,
  Workflow,
} from 'lucide-react';
import type { StudioProject, UniversalProviderStatus } from '../../types/studio';

export type LeftSidebarSection =
  | 'assistant'
  | 'apps'
  | 'workflows'
  | 'brand_kits'
  | 'assets'
  | 'activity'
  | 'settings'
  | 'accounts';

interface StudioLeftSidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  width: number;
  onResizeWidth: (next: number) => void;
  projects: StudioProject[];
  activeProjectId: string;
  onSelectProject: (id: string) => void;
  onNewProject: () => void;
  onOpenModal: (section: LeftSidebarSection) => void;
  onToggleAssistant: () => void;
  connectedAppsCount: number;
  runningAgentsCount: number;
  providers: UniversalProviderStatus[];
  darkMode: boolean;
  workspaceName: string;
}

function formatRelativeShort(iso: string): string {
  const diffSec = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 120) return 'now';
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min}m`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h`;
  return `${Math.floor(hr / 24)}d`;
}

export const StudioLeftSidebar: React.FC<StudioLeftSidebarProps> = ({
  collapsed,
  onToggleCollapse,
  width,
  onResizeWidth,
  projects,
  activeProjectId,
  onSelectProject,
  onNewProject,
  onOpenModal,
  onToggleAssistant,
  connectedAppsCount,
  runningAgentsCount,
  providers,
  darkMode,
  workspaceName,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [showMoreNav, setShowMoreNav] = useState(true);
  const [scopeFilter, setScopeFilter] = useState<'all' | 'private' | 'shared'>('all');

  const filteredProjects = projects.filter((p) => {
    const matchesScope = scopeFilter === 'all' ? true : p.scope === scopeFilter;
    const matchesQuery = !searchQuery.trim() || p.title.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesScope && matchesQuery;
  });

  const handleMouseDownResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = width;
    const onMove = (ev: MouseEvent) => {
      onResizeWidth(Math.max(210, Math.min(340, startW + (ev.clientX - startX))));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  if (collapsed) {
    const collapsedBtnCls = `rounded-md p-2 transition-colors ${
      darkMode ? 'hover:bg-white/10 text-neutral-300' : 'hover:bg-black/5 text-[#141715]'
    }`;
    return (
      <aside
        className={`relative z-20 flex h-full w-12 shrink-0 flex-col items-center justify-between border-r py-3 ${
          darkMode ? 'border-white/[0.08] bg-[#111413] text-neutral-300' : 'border-black/10 bg-[#F1F1EE] text-[#141715]'
        }`}
      >
        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Expand sidebar"
            className={collapsedBtnCls}
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button type="button" onClick={onNewProject} title="New project" className={collapsedBtnCls}>
            <Plus className="w-4 h-4" />
          </button>
          <button type="button" onClick={onToggleAssistant} title="AI Assistant" className={collapsedBtnCls}>
            <Sparkles className="w-4 h-4 text-[#2E6F4E]" />
          </button>
          <button type="button" onClick={() => onOpenModal('apps')} title="Connected applications" className={collapsedBtnCls}>
            <AppWindow className="w-4 h-4" />
          </button>
          <button type="button" onClick={() => onOpenModal('workflows')} title="Workflow library" className={collapsedBtnCls}>
            <Workflow className="w-4 h-4" />
          </button>
          <button type="button" onClick={() => onOpenModal('brand_kits')} title="Brand kits" className={collapsedBtnCls}>
            <Palette className="w-4 h-4" />
          </button>
          <button type="button" onClick={() => onOpenModal('assets')} title="Assets" className={collapsedBtnCls}>
            <Layers className="w-4 h-4" />
          </button>
        </div>
        <div className="flex flex-col items-center gap-2">
          <button type="button" onClick={() => onOpenModal('settings')} title="Settings" className={collapsedBtnCls}>
            <Settings className="w-4 h-4" />
          </button>
          <button type="button" onClick={() => onOpenModal('accounts')} title="Accounts & Providers" className={collapsedBtnCls}>
            <UserCheck className="w-4 h-4" />
          </button>
        </div>
      </aside>
    );
  }

  const mutedText = darkMode ? 'text-neutral-400' : 'text-neutral-500';
  const hoverBg = darkMode ? 'hover:bg-white/[0.05]' : 'hover:bg-black/[0.04]';
  const activeBg = darkMode ? 'bg-white/[0.08] text-white' : 'bg-[#E7ECE8] text-[#141715]';

  return (
    <aside
      style={{ width }}
      className={`relative z-20 flex h-full shrink-0 flex-col border-r select-none ${
        darkMode ? 'border-white/[0.07] bg-[#0F1211] text-neutral-200' : 'border-black/[0.07] bg-[#F3F3F0] text-[#141715]'
      }`}
    >
      {/* Top action row */}
      <div className="flex items-center justify-between px-3 pt-3 pb-2">
        <button
          type="button"
          onClick={onNewProject}
          className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-[13px] font-medium ${hoverBg}`}
        >
          <Plus className="w-4 h-4" />
          <span>New project</span>
        </button>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => setShowSearch((s) => !s)}
            title="Search projects"
            className={`rounded-md p-1.5 ${hoverBg} ${mutedText}`}
          >
            <Search className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Collapse sidebar"
            className={`rounded-md p-1.5 ${hoverBg} ${mutedText}`}
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {showSearch && (
        <div className="px-3 pb-2">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter projects..."
            className={`w-full rounded-md border px-2.5 py-1 text-xs outline-none ${
              darkMode ? 'border-white/10 bg-black/30 text-white' : 'border-black/10 bg-white text-[#141715]'
            }`}
          />
        </div>
      )}

      {/* Primary Workspace Nav */}
      <nav className="space-y-0.5 px-2 text-[13px]">
        <button
          type="button"
          onClick={onToggleAssistant}
          className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 font-medium ${activeBg}`}
        >
          <Sparkles className="w-4 h-4 text-[#2E6F4E]" />
          <span>AI assistant</span>
        </button>

        <button
          type="button"
          onClick={() => onOpenModal('workflows')}
          className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 ${hoverBg}`}
        >
          <Workflow className={`w-4 h-4 ${mutedText}`} />
          <span>Workflow library</span>
        </button>

        <button
          type="button"
          onClick={() => setShowMoreNav((s) => !s)}
          className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 ${hoverBg} ${mutedText}`}
        >
          {showMoreNav ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          <span>More</span>
        </button>

        {showMoreNav && (
          <div className="space-y-0.5 pl-1">
            <button
              type="button"
              onClick={() => onOpenModal('apps')}
              className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-[12.5px] ${hoverBg}`}
            >
              <span className="flex items-center gap-2">
                <AppWindow className={`w-3.5 h-3.5 ${mutedText}`} />
                Detected apps
              </span>
              <span className={`font-mono text-[11px] tabular-nums ${mutedText}`}>{connectedAppsCount}</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenModal('brand_kits')}
              className={`flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-[12.5px] ${hoverBg}`}
            >
              <Palette className={`w-3.5 h-3.5 ${mutedText}`} />
              Brand kits
            </button>
            <button
              type="button"
              onClick={() => onOpenModal('assets')}
              className={`flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-[12.5px] ${hoverBg}`}
            >
              <Layers className={`w-3.5 h-3.5 ${mutedText}`} />
              Assets
            </button>
            <button
              type="button"
              onClick={() => onOpenModal('activity')}
              className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-[12.5px] ${hoverBg}`}
            >
              <span className="flex items-center gap-2">
                <Activity className={`w-3.5 h-3.5 ${mutedText}`} />
                Agent activity
              </span>
              {runningAgentsCount > 0 && (
                <span className="font-mono text-[11px] tabular-nums text-[#2E6F4E]">{runningAgentsCount}</span>
              )}
            </button>
          </div>
        )}
      </nav>

      {/* Private / Shared Workspace Switch */}
      <div className="mt-4 px-3">
        <div className={`mb-1.5 flex items-center justify-between text-[11px] font-medium ${mutedText}`}>
          <span>Workspaces</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setScopeFilter('all')}
              className={scopeFilter === 'all' ? 'underline underline-offset-4 font-semibold text-current' : ''}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setScopeFilter('private')}
              className={`inline-flex items-center gap-0.5 ${scopeFilter === 'private' ? 'underline underline-offset-4 font-semibold text-current' : ''}`}
            >
              <FolderLock className="w-2.5 h-2.5" /> Private
            </button>
            <button
              type="button"
              onClick={() => setScopeFilter('shared')}
              className={`inline-flex items-center gap-0.5 ${scopeFilter === 'shared' ? 'underline underline-offset-4 font-semibold text-current' : ''}`}
            >
              <FolderOpen className="w-2.5 h-2.5" /> Shared
            </button>
          </div>
        </div>
      </div>

      {/* Recent Projects List */}
      <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-1">
        {filteredProjects.map((proj) => {
          const isActive = proj.id === activeProjectId;
          const previewNode = proj.nodes.find((n) => n.thumbnailUrl || n.mediaUrl);
          return (
            <button
              key={proj.id}
              type="button"
              onClick={() => onSelectProject(proj.id)}
              className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                isActive ? `${activeBg} scale-[1.01] hover:scale-[1.022] shadow-sm` : `${hoverBg} hover:scale-[1.012]`
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`h-8 w-8 shrink-0 overflow-hidden rounded-md border flex items-center justify-center ${
                    darkMode ? 'border-white/10 bg-black/30' : 'border-black/10 bg-white'
                  }`}
                >
                  {previewNode?.thumbnailUrl || previewNode?.mediaUrl ? (
                    <img
                      src={previewNode.thumbnailUrl || previewNode.mediaUrl}
                      alt={proj.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <Boxes className={`w-3.5 h-3.5 ${mutedText}`} />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-medium">{proj.title}</div>
                  <div className={`truncate text-[10.5px] ${mutedText}`}>
                    {proj.nodes.length} nodes · {proj.scope}
                  </div>
                </div>
              </div>
              <span className={`shrink-0 font-mono text-[11px] tabular-nums ${mutedText}`}>
                {formatRelativeShort(proj.updatedAt)}
              </span>
            </button>
          );
        })}
      </div>

      {/* Footer: Workspace Identity, Provider Connections & Settings */}
      <div className={`border-t px-3 py-2.5 space-y-1 ${darkMode ? 'border-white/10' : 'border-black/10'}`}>
        <button
          type="button"
          onClick={() => onOpenModal('accounts')}
          className={`flex w-full items-center justify-between rounded-md px-1.5 py-1 text-left ${hoverBg}`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-[#2E6F4E] text-[11px] font-semibold text-white">
              {workspaceName.slice(0, 1).toUpperCase()}
            </span>
            <div className="min-w-0">
              <div className="truncate text-xs font-medium">{workspaceName}</div>
              <div className={`truncate text-[10px] ${mutedText}`}>
                {providers.filter((p) => p.available).length} providers configured
              </div>
            </div>
          </div>
          <UserCheck className={`w-3.5 h-3.5 shrink-0 ${mutedText}`} />
        </button>

        <button
          type="button"
          onClick={() => onOpenModal('settings')}
          className={`flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-xs ${hoverBg} ${mutedText}`}
        >
          <Settings className="w-3.5 h-3.5" />
          <span>Settings & Bridge security</span>
        </button>
      </div>

      {/* Drag Resize Handle */}
      <div
        onMouseDown={handleMouseDownResize}
        className="absolute top-0 right-0 h-full w-1 cursor-col-resize hover:bg-[#2E6F4E]/40"
      />
    </aside>
  );
};
