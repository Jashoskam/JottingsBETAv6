import React, { useState } from 'react';
import {
  Info,
  HelpCircle,
  AlertTriangle,
  CheckCircle,
  XCircle,
  Flame,
  Lightbulb,
  ListTree,
  Quote,
  Sparkles,
  ChevronDown,
  ChevronRight,
  ClipboardList,
} from 'lucide-react';

export type JottingCalloutType =
  | 'note'
  | 'info'
  | 'todo'
  | 'abstract'
  | 'summary'
  | 'tldr'
  | 'tip'
  | 'hint'
  | 'important'
  | 'success'
  | 'check'
  | 'done'
  | 'question'
  | 'help'
  | 'faq'
  | 'warning'
  | 'caution'
  | 'attention'
  | 'failure'
  | 'fail'
  | 'missing'
  | 'danger'
  | 'error'
  | 'bug'
  | 'example'
  | 'quote'
  | 'cite';

interface CalloutStyleConfig {
  icon: React.ComponentType<{ className?: string }>;
  borderClass: string;
  bgClass: string;
  titleColorClass: string;
  defaultTitle: string;
}

const CALLOUT_STYLES: Record<string, CalloutStyleConfig> = {
  note: {
    icon: Info,
    borderClass: 'border-blue-500/70',
    bgClass: 'bg-blue-950/30 dark:bg-blue-950/40',
    titleColorClass: 'text-blue-600 dark:text-blue-400',
    defaultTitle: 'Note',
  },
  info: {
    icon: Info,
    borderClass: 'border-cyan-500/70',
    bgClass: 'bg-cyan-950/30 dark:bg-cyan-950/40',
    titleColorClass: 'text-cyan-600 dark:text-cyan-400',
    defaultTitle: 'Information',
  },
  summary: {
    icon: ClipboardList,
    borderClass: 'border-teal-500/70',
    bgClass: 'bg-teal-950/30 dark:bg-teal-950/40',
    titleColorClass: 'text-teal-600 dark:text-teal-400',
    defaultTitle: 'Summary',
  },
  abstract: {
    icon: ClipboardList,
    borderClass: 'border-teal-500/70',
    bgClass: 'bg-teal-950/30 dark:bg-teal-950/40',
    titleColorClass: 'text-teal-600 dark:text-teal-400',
    defaultTitle: 'Abstract',
  },
  tldr: {
    icon: ClipboardList,
    borderClass: 'border-teal-500/70',
    bgClass: 'bg-teal-950/30 dark:bg-teal-950/40',
    titleColorClass: 'text-teal-600 dark:text-teal-400',
    defaultTitle: 'TL;DR',
  },
  tip: {
    icon: Lightbulb,
    borderClass: 'border-emerald-500/70',
    bgClass: 'bg-emerald-950/30 dark:bg-emerald-950/40',
    titleColorClass: 'text-emerald-600 dark:text-emerald-400',
    defaultTitle: 'Tip',
  },
  hint: {
    icon: Lightbulb,
    borderClass: 'border-emerald-500/70',
    bgClass: 'bg-emerald-950/30 dark:bg-emerald-950/40',
    titleColorClass: 'text-emerald-600 dark:text-emerald-400',
    defaultTitle: 'Hint',
  },
  important: {
    icon: Sparkles,
    borderClass: 'border-purple-500/70',
    bgClass: 'bg-purple-950/30 dark:bg-purple-950/40',
    titleColorClass: 'text-purple-600 dark:text-purple-400',
    defaultTitle: 'Important',
  },
  success: {
    icon: CheckCircle,
    borderClass: 'border-emerald-500/70',
    bgClass: 'bg-emerald-950/30 dark:bg-emerald-950/40',
    titleColorClass: 'text-emerald-600 dark:text-emerald-400',
    defaultTitle: 'Success',
  },
  check: {
    icon: CheckCircle,
    borderClass: 'border-emerald-500/70',
    bgClass: 'bg-emerald-950/30 dark:bg-emerald-950/40',
    titleColorClass: 'text-emerald-600 dark:text-emerald-400',
    defaultTitle: 'Completed',
  },
  done: {
    icon: CheckCircle,
    borderClass: 'border-emerald-500/70',
    bgClass: 'bg-emerald-950/30 dark:bg-emerald-950/40',
    titleColorClass: 'text-emerald-600 dark:text-emerald-400',
    defaultTitle: 'Done',
  },
  question: {
    icon: HelpCircle,
    borderClass: 'border-amber-500/70',
    bgClass: 'bg-amber-950/30 dark:bg-amber-950/40',
    titleColorClass: 'text-amber-600 dark:text-amber-400',
    defaultTitle: 'Question',
  },
  help: {
    icon: HelpCircle,
    borderClass: 'border-amber-500/70',
    bgClass: 'bg-amber-950/30 dark:bg-amber-950/40',
    titleColorClass: 'text-amber-600 dark:text-amber-400',
    defaultTitle: 'Help',
  },
  faq: {
    icon: HelpCircle,
    borderClass: 'border-amber-500/70',
    bgClass: 'bg-amber-950/30 dark:bg-amber-950/40',
    titleColorClass: 'text-amber-600 dark:text-amber-400',
    defaultTitle: 'FAQ',
  },
  warning: {
    icon: AlertTriangle,
    borderClass: 'border-amber-500/80',
    bgClass: 'bg-amber-950/40 dark:bg-amber-950/50',
    titleColorClass: 'text-amber-600 dark:text-amber-400',
    defaultTitle: 'Warning',
  },
  caution: {
    icon: AlertTriangle,
    borderClass: 'border-amber-500/80',
    bgClass: 'bg-amber-950/40 dark:bg-amber-950/50',
    titleColorClass: 'text-amber-600 dark:text-amber-400',
    defaultTitle: 'Caution',
  },
  attention: {
    icon: AlertTriangle,
    borderClass: 'border-amber-500/80',
    bgClass: 'bg-amber-950/40 dark:bg-amber-950/50',
    titleColorClass: 'text-amber-600 dark:text-amber-400',
    defaultTitle: 'Attention',
  },
  failure: {
    icon: XCircle,
    borderClass: 'border-rose-500/80',
    bgClass: 'bg-rose-950/30 dark:bg-rose-950/40',
    titleColorClass: 'text-rose-600 dark:text-rose-400',
    defaultTitle: 'Failure',
  },
  fail: {
    icon: XCircle,
    borderClass: 'border-rose-500/80',
    bgClass: 'bg-rose-950/30 dark:bg-rose-950/40',
    titleColorClass: 'text-rose-600 dark:text-rose-400',
    defaultTitle: 'Failed',
  },
  missing: {
    icon: XCircle,
    borderClass: 'border-rose-500/80',
    bgClass: 'bg-rose-950/30 dark:bg-rose-950/40',
    titleColorClass: 'text-rose-600 dark:text-rose-400',
    defaultTitle: 'Missing',
  },
  danger: {
    icon: Flame,
    borderClass: 'border-red-600',
    bgClass: 'bg-red-950/40 dark:bg-red-950/50',
    titleColorClass: 'text-red-600 dark:text-red-400',
    defaultTitle: 'Danger',
  },
  error: {
    icon: Flame,
    borderClass: 'border-red-600',
    bgClass: 'bg-red-950/40 dark:bg-red-950/50',
    titleColorClass: 'text-red-600 dark:text-red-400',
    defaultTitle: 'Error',
  },
  bug: {
    icon: Flame,
    borderClass: 'border-rose-600',
    bgClass: 'bg-rose-950/40 dark:bg-rose-950/50',
    titleColorClass: 'text-rose-600 dark:text-rose-400',
    defaultTitle: 'Bug',
  },
  example: {
    icon: ListTree,
    borderClass: 'border-violet-500/70',
    bgClass: 'bg-violet-950/30 dark:bg-violet-950/40',
    titleColorClass: 'text-violet-600 dark:text-violet-400',
    defaultTitle: 'Example',
  },
  quote: {
    icon: Quote,
    borderClass: 'border-slate-400/70 dark:border-neutral-600',
    bgClass: 'bg-slate-100/80 dark:bg-neutral-900/60',
    titleColorClass: 'text-slate-700 dark:text-neutral-300',
    defaultTitle: 'Quote',
  },
  cite: {
    icon: Quote,
    borderClass: 'border-slate-400/70 dark:border-neutral-600',
    bgClass: 'bg-slate-100/80 dark:bg-neutral-900/60',
    titleColorClass: 'text-slate-700 dark:text-neutral-300',
    defaultTitle: 'Citation',
  },
};

interface JottingCalloutProps {
  typeStr: string;
  customTitle?: string;
  children: React.ReactNode;
  isFoldable?: boolean;
  defaultFolded?: boolean;
}

export const JottingCallout: React.FC<JottingCalloutProps> = ({
  typeStr,
  customTitle,
  children,
  isFoldable = false,
  defaultFolded = false,
}) => {
  const cleanType = typeStr.toLowerCase().trim();
  const config = CALLOUT_STYLES[cleanType] || CALLOUT_STYLES.note;
  const IconComp = config.icon;

  const [isFolded, setIsFolded] = useState(defaultFolded);

  const displayTitle = customTitle && customTitle.trim().length > 0
    ? customTitle
    : config.defaultTitle;

  return (
    <div
      className={`my-3 border-l-4 ${config.borderClass} ${config.bgClass} rounded-r-2xl p-3.5 shadow-xs transition-all select-text font-sans`}
    >
      <div
        onClick={() => isFoldable && setIsFolded(!isFolded)}
        className={`flex items-center justify-between gap-2 ${
          isFoldable ? 'cursor-pointer hover:opacity-90' : ''
        }`}
      >
        <div className="flex items-center gap-2">
          <IconComp className={`w-4 h-4 ${config.titleColorClass} shrink-0`} />
          <span className={`text-xs font-bold ${config.titleColorClass} tracking-wide uppercase`}>
            {displayTitle}
          </span>
        </div>

        {isFoldable && (
          <button
            type="button"
            className={`p-1 rounded-lg ${config.titleColorClass} hover:bg-black/10 transition-transform`}
          >
            {isFolded ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        )}
      </div>

      {!isFolded && (
        <div className="mt-2 text-xs text-slate-800 dark:text-neutral-200 leading-relaxed font-normal">
          {children}
        </div>
      )}
    </div>
  );
};
