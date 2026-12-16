import React, { useState, useRef, useEffect } from 'react';
import {
  ChevronDown,
  Plus,
  Check,
  User,
  Settings,
  LogOut,
  PanelLeft,
  FolderKanban,
  CreditCard,
  Sun,
  Moon,
} from 'lucide-react';
import { AppLogo } from './AppLogo';
import { PlanTier, UnisonUser, Workspace } from '../types';

export type SaasViewKey = 'dashboard' | 'notebook' | 'team' | 'usage' | 'profile';

interface SaasTopBarProps {
  activeView: SaasViewKey;
  onSelectView: (view: SaasViewKey) => void;
  user: UnisonUser;
  userPlan: PlanTier;
  workspaces: Workspace[];
  activeWorkspaceId: string;
  onSelectWorkspace: (workspaceId: string) => void;
  onCreateWorkspace: (name: string) => void;
  isSidebarCollapsed: boolean;
  onToggleSidebar: () => void;
  onOpenPlanModal: () => void;
  onOpenEditorSettings: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onSignOut: () => void;
}

export const SaasTopBar: React.FC<SaasTopBarProps> = ({
  activeView,
  onSelectView,
  user,
  userPlan,
  workspaces,
  activeWorkspaceId,
  onSelectWorkspace,
  onCreateWorkspace,
  isSidebarCollapsed,
  onToggleSidebar,
  onOpenPlanModal,
  onOpenEditorSettings,
  theme,
  onToggleTheme,
  onSignOut,
}) => {
  const [wsOpen, setWsOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [newWsName, setNewWsName] = useState('');
  const [isCreatingWs, setIsCreatingWs] = useState(false);

  const wsRef = useRef<HTMLDivElement>(null);
  const userRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (wsRef.current && !wsRef.current.contains(e.target as Node)) {
        setWsOpen(false);
        setIsCreatingWs(false);
      }
      if (userRef.current && !userRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleClickOutside);
    return () => window.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const activeWorkspace =
    workspaces.find((w) => w.id === activeWorkspaceId) || workspaces[0];

  const isLight = theme === 'light';

  const handleCreateWsSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newWsName.trim();
    if (!trimmed) return;
    onCreateWorkspace(trimmed);
    setNewWsName('');
    setIsCreatingWs(false);
    setWsOpen(false);
  };

  const initials = (user.name || user.email || 'U')
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const navItems: Array<{ key: SaasViewKey; label: string }> = [
    { key: 'dashboard', label: 'Overview' },
    { key: 'notebook', label: 'Editor' },
    { key: 'team', label: 'Team' },
    { key: 'usage', label: 'Usage' },
    { key: 'profile', label: 'Profile' },
  ];

  return (
    <header
      data-topbar="true"
      data-slate-copy-ignore="true"
      className={`h-12 shrink-0 border-b px-3 sm:px-4 flex items-center justify-between gap-4 z-30 ${
        isLight
          ? 'bg-white border-slate-200 text-slate-900'
          : 'bg-[#090b12] border-neutral-800/90 text-slate-100'
      }`}
    >
      {/* Left: Sidebar Toggle, Brand & Workspace Switcher */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label={isSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={isSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className={`p-2 rounded-lg transition-colors cursor-pointer shrink-0 ${
            isLight
              ? 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              : 'text-slate-400 hover:bg-white/10 hover:text-white'
          }`}
        >
          <PanelLeft className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => onSelectView('dashboard')}
          aria-label="JottingLabs Overview"
          className="flex items-center whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span className="sm:hidden">
            <AppLogo variant="icon" size="sm" theme={theme} />
          </span>
          <span className="hidden sm:inline-flex">
            <AppLogo variant="wordmark" size="sm" theme={theme} />
          </span>
        </button>

        <span
          className={`hidden sm:inline text-xs ${
            isLight ? 'text-slate-300' : 'text-neutral-700'
          }`}
          aria-hidden="true"
        >
          /
        </span>

        {/* Workspace Switcher */}
        <div className="relative" ref={wsRef}>
          <button
            type="button"
            onClick={() => setWsOpen((prev) => !prev)}
            className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer max-w-[190px] ${
              isLight
                ? 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-800'
                : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/10 text-slate-200'
            }`}
          >
            <FolderKanban className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
            <span className="truncate">{activeWorkspace?.name || 'My Workspace'}</span>
            <ChevronDown className="w-3.5 h-3.5 opacity-60 shrink-0" />
          </button>

          {wsOpen && (
            <div
              className={`absolute left-0 mt-1.5 w-64 rounded-xl border shadow-2xl p-1.5 z-50 ${
                isLight
                  ? 'bg-white border-slate-200 text-slate-900'
                  : 'bg-[#0e111b] border-neutral-800 text-slate-100'
              }`}
            >
              <div className="px-2.5 py-1.5 text-[11px] font-medium text-slate-400">
                Workspaces
              </div>
              <div className="max-h-52 overflow-y-auto space-y-0.5">
                {workspaces.map((ws) => {
                  const selected = ws.id === activeWorkspace?.id;
                  return (
                    <button
                      key={ws.id}
                      type="button"
                      onClick={() => {
                        onSelectWorkspace(ws.id);
                        setWsOpen(false);
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-left cursor-pointer transition-colors ${
                        selected
                          ? isLight
                            ? 'bg-indigo-50 text-indigo-700 font-semibold'
                            : 'bg-indigo-600/20 text-indigo-200 font-semibold'
                          : isLight
                          ? 'hover:bg-slate-100 text-slate-700'
                          : 'hover:bg-white/[0.06] text-slate-300'
                      }`}
                    >
                      <span className="truncate">{ws.name}</span>
                      {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>

              <div
                className={`mt-1.5 pt-1.5 border-t ${
                  isLight ? 'border-slate-200' : 'border-neutral-800'
                }`}
              >
                {isCreatingWs ? (
                  <form onSubmit={handleCreateWsSubmit} className="p-1.5 space-y-2">
                    <input
                      type="text"
                      value={newWsName}
                      onChange={(e) => setNewWsName(e.target.value)}
                      placeholder="Workspace name..."
                      autoFocus
                      className={`w-full px-2.5 py-1.5 rounded-lg text-xs border focus:outline-none focus:border-indigo-500 ${
                        isLight
                          ? 'bg-white border-slate-300 text-slate-900'
                          : 'bg-neutral-900 border-neutral-700 text-white'
                      }`}
                    />
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setIsCreatingWs(false)}
                        className="px-2.5 py-1 text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="px-2.5 py-1 text-[11px] font-semibold bg-indigo-600 hover:bg-indigo-500 text-white rounded-md cursor-pointer"
                      >
                        Create
                      </button>
                    </div>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsCreatingWs(true)}
                    className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                      isLight
                        ? 'text-indigo-600 hover:bg-slate-100'
                        : 'text-indigo-300 hover:bg-white/[0.06]'
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>New workspace</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Center: Clean View Switcher */}
      <nav
        aria-label="Workspace navigation"
        className={`hidden md:flex items-center gap-1 p-1 rounded-lg border ${
          isLight
            ? 'bg-slate-100 border-slate-200'
            : 'bg-white/[0.03] border-white/10'
        }`}
      >
        {navItems.map((item) => {
          const isActive = activeView === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onSelectView(item.key)}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                isActive
                  ? isLight
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'bg-indigo-600 text-white'
                  : isLight
                  ? 'text-slate-600 hover:text-slate-900'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* Right: Plan Action & User Menu */}
      <div className="flex items-center gap-2 shrink-0">
        {userPlan === 'free' ? (
          <button
            type="button"
            onClick={onOpenPlanModal}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Upgrade to Pro</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenPlanModal}
            className={`hidden sm:inline-flex items-center px-2.5 py-1.5 rounded-lg text-xs font-medium border cursor-pointer whitespace-nowrap shrink-0 ${
              isLight
                ? 'border-slate-200 text-slate-700 hover:bg-slate-100'
                : 'border-white/10 text-slate-300 hover:bg-white/[0.06]'
            }`}
          >
            {userPlan === 'team' || userPlan === 'developer' ? 'Team Plan' : 'Pro Plan'}
          </button>
        )}

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label="Toggle color theme"
          title="Toggle theme"
          className={`p-2 rounded-lg transition-colors cursor-pointer ${
            isLight
              ? 'text-slate-600 hover:bg-slate-100'
              : 'text-slate-400 hover:bg-white/10 hover:text-white'
          }`}
        >
          {isLight ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
        </button>

        {/* User Menu */}
        <div className="relative" ref={userRef}>
          <button
            type="button"
            onClick={() => setUserMenuOpen((prev) => !prev)}
            className={`flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-lg border transition-colors cursor-pointer ${
              isLight
                ? 'border-slate-200 hover:bg-slate-100 text-slate-800'
                : 'border-white/10 hover:bg-white/[0.06] text-slate-200'
            }`}
          >
            {user.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.name || 'User avatar'}
                referrerPolicy="no-referrer"
                className="w-6 h-6 rounded-full object-cover"
              />
            ) : (
              <span className="w-6 h-6 rounded-full bg-indigo-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                {initials}
              </span>
            )}
            <span className="hidden lg:inline text-xs font-medium max-w-[120px] truncate">
              {user.name || user.email?.split('@')[0] || 'Account'}
            </span>
            <ChevronDown className="w-3.5 h-3.5 opacity-60" />
          </button>

          {userMenuOpen && (
            <div
              className={`absolute right-0 mt-1.5 w-60 rounded-xl border shadow-2xl p-1.5 z-50 ${
                isLight
                  ? 'bg-white border-slate-200 text-slate-900'
                  : 'bg-[#0e111b] border-neutral-800 text-slate-100'
              }`}
            >
              <div
                className={`px-3 py-2 border-b mb-1 ${
                  isLight ? 'border-slate-200' : 'border-neutral-800'
                }`}
              >
                <div className="text-xs font-semibold truncate">
                  {user.name || 'Workspace Member'}
                </div>
                <div className="text-[11px] text-slate-400 truncate">
                  {user.email}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  onSelectView('profile');
                  setUserMenuOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs cursor-pointer ${
                  isLight ? 'hover:bg-slate-100' : 'hover:bg-white/[0.06]'
                }`}
              >
                <User className="w-3.5 h-3.5 text-slate-400" />
                <span>Profile &amp; Account</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onOpenPlanModal();
                  setUserMenuOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs cursor-pointer ${
                  isLight ? 'hover:bg-slate-100' : 'hover:bg-white/[0.06]'
                }`}
              >
                <CreditCard className="w-3.5 h-3.5 text-slate-400" />
                <span>
                  Subscription (
                  {userPlan === 'free'
                    ? 'Free'
                    : userPlan === 'team' || userPlan === 'developer'
                    ? 'Team'
                    : 'Pro'}
                  )
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onOpenEditorSettings();
                  setUserMenuOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs cursor-pointer ${
                  isLight ? 'hover:bg-slate-100' : 'hover:bg-white/[0.06]'
                }`}
              >
                <Settings className="w-3.5 h-3.5 text-slate-400" />
                <span>Editor Preferences</span>
              </button>

              <div
                className={`mt-1 pt-1 border-t ${
                  isLight ? 'border-slate-200' : 'border-neutral-800'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setUserMenuOpen(false);
                    onSignOut();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs text-rose-400 hover:bg-rose-950/40 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
