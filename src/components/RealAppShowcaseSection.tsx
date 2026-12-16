import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Code2,
  Layers,
  Printer,
  Sparkles,
  Workflow,
} from 'lucide-react';
import { RealWorkspaceBlockPreview } from './RealWorkspaceBlockPreview';
import {
  INITIAL_DEMO_NOTES,
  LivePdfExportStage,
  LiveWorkspaceStage,
  type DemoNote,
} from './HomescreenLiveShowcaseViews';
import {
  ComicHighlightText,
  ComicInlineCallout,
  ComicNotepadCard,
  SketchyCircleHighlight,
} from './ComicGuideAnnotation';

interface RealAppShowcaseSectionProps {
  reducedMotion?: boolean;
  onGetStarted: (mode: 'login' | 'signup') => void;
  onTryWidget?: (
    widget: 'canvas' | 'latex' | 'code' | 'table' | 'callout' | 'diagram' | 'mindmap'
  ) => void;
}

type ShowcaseViewId = 'workspace' | 'pdf';

interface ShowcaseViewItem {
  id: ShowcaseViewId;
  tabLabel: string;
  badge: string;
  title: string;
  subtitle: string;
  windowPath: string;
  icon: React.ComponentType<{ className?: string }>;
  highlights: string[];
  widgetAction?: {
    label: string;
    widget: 'canvas' | 'latex' | 'code' | 'table' | 'callout' | 'diagram' | 'mindmap';
  };
}

const SHOWCASE_VIEWS: ShowcaseViewItem[] = [
  {
    id: 'workspace',
    tabLabel: 'Living Workspace',
    badge: 'Live 3-Pane IDE',
    title: 'Markdown Vault, Rich Block Canvas & AI Copilot Side by Side',
    subtitle:
      'Click any heading, paragraph, LaTeX equation, table cell, code block, or checklist item to edit live—then switch to Print-Optimized PDF to watch every element transform into publication-grade pages.',
    windowPath: 'jottinglabs / my-workspace / RLC Step Response.md',
    icon: Layers,
    highlights: [
      'Click-to-edit headings, prose & YAML tags',
      'Live KaTeX math, tables, code & checklists',
      'Clickable [[wikilink]] note navigation',
      'Copilot synthesizes & inserts blocks live',
    ],
    widgetAction: { label: 'Open Canvas API Sandbox', widget: 'canvas' },
  },
  {
    id: 'pdf',
    tabLabel: 'Print-Optimized PDF',
    badge: 'Live Element Transformation Studio',
    title: 'Watch Every Living Block Transform into Print-Ready Typeset Pages',
    subtitle:
      'Every edit you make in Living Workspace flows directly into multi-page print sheets—converting wikilinks to citations, KaTeX to numbered equations, tables to booktabs, code to print listings, and checklists to vector marks.',
    windowPath: 'jottinglabs / export / Print-Optimized PDF Studio',
    icon: Printer,
    highlights: [
      'Full multi-page A4 / Letter / Legal layout',
      'Print Light & Dark Canvas polarity switch',
      'Smart block-break guard keeps tables & code intact',
      'Live sync with your Living Workspace edits',
    ],
  },
];

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

export const RealAppShowcaseSection: React.FC<RealAppShowcaseSectionProps> = ({
  reducedMotion = false,
  onGetStarted,
  onTryWidget,
}) => {
  const [activeId, setActiveId] = useState<ShowcaseViewId>('workspace');
  const [notes, setNotes] = useState<DemoNote[]>(INITIAL_DEMO_NOTES);
  const [activeNoteId, setActiveNoteId] = useState<string>(INITIAL_DEMO_NOTES[0].id);

  const activeView = SHOWCASE_VIEWS.find((v) => v.id === activeId) || SHOWCASE_VIEWS[0];
  const activeNote = notes.find((n) => n.id === activeNoteId) || notes[0];
  const ActiveIcon = activeView.icon;

  return (
    <section
      id="inside-app"
      className="relative scroll-mt-16 py-16 lg:py-24 border-t border-slate-200 dark:border-sky-200/[0.1]"
    >
      <div className="max-w-[1140px] mx-auto px-6 sm:px-10 lg:px-12 space-y-10">
        {/* Section Header */}
        <motion.div
          initial={reducedMotion ? false : { opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: 0.48, ease: EASE_OUT_EXPO }}
          className="flex flex-col lg:flex-row lg:items-end justify-between gap-6"
        >
          <div className="space-y-3 max-w-3xl">
            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex items-center gap-2 text-xs font-medium text-sky-700 dark:text-sky-300">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Interactive Homescreen Workspace · Live &amp; Functional</span>
              </div>
              <ComicInlineCallout
                prefix="Psst—"
                highlight="actually editable right here!"
                color="amber"
                direction="left-down"
                arrowPosition="before"
                reducedMotion={reducedMotion}
              />
            </div>
            <h2
              className="text-2xl sm:text-4xl font-semibold text-slate-900 dark:text-white tracking-tight leading-snug"
              style={{ textWrap: 'balance' }}
            >
              Author in{' '}
              <SketchyCircleHighlight
                color="sky"
                reducedMotion={reducedMotion}
              >
                <span>Living Workspace</span>
              </SketchyCircleHighlight>
              , transform cleanly into{' '}
              <SketchyCircleHighlight
                color="amber"
                reducedMotion={reducedMotion}
              >
                <span>Print-Optimized PDF</span>
              </SketchyCircleHighlight>
              .
            </h2>
            <p className="text-sm sm:text-base text-slate-600 dark:text-sky-100/75 leading-relaxed">
              Edit rich Markdown blocks, KaTeX equations, benchmark tables, runnable code, and checklists right here—then switch to Print-Optimized PDF to see every element typeset across pages.
            </p>
          </div>

          <div className="flex flex-col items-start lg:items-end gap-2">
            <ComicHighlightText
              prefix="Zero setup ·"
              highlight="try the live canvas below!"
              color="emerald"
              rotateClass="rotate-1"
              sizeClass="text-sm sm:text-[15px]"
              reducedMotion={reducedMotion}
            />
            <button
              type="button"
              onClick={() => onGetStarted('signup')}
              data-keep-light-btn="true"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-slate-900 dark:bg-white hover:bg-slate-800 dark:hover:bg-sky-50 text-white dark:text-slate-950 text-xs sm:text-sm font-semibold transition-all shadow-[0_10px_28px_rgba(15,23,42,0.16)] dark:shadow-[0_10px_30px_rgba(56,189,248,0.22)] cursor-pointer"
            >
              <span>Open Full Workspace</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </motion.div>

        {/* Clean 2-Tab Feature Switcher + Interactive Hand-Drawn Arrow Callout */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-1">
          <div className="flex flex-wrap items-center gap-3">
            <div
              role="tablist"
              aria-label="Live interactive JottingLabs workspace views"
              className="flex items-center gap-2.5"
            >
              {SHOWCASE_VIEWS.map((view) => {
                const Icon = view.icon;
                const isActive = view.id === activeId;
                return (
                  <button
                    key={view.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveId(view.id)}
                    data-keep-light-btn={isActive ? 'true' : undefined}
                    className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-xs sm:text-sm font-medium transition-all cursor-pointer whitespace-nowrap shrink-0 border ${
                      isActive
                        ? 'bg-slate-950 dark:bg-white text-white dark:text-slate-950 border-slate-950 dark:border-white shadow-[0_8px_24px_rgba(15,23,42,0.14)] dark:shadow-[0_8px_24px_rgba(56,189,248,0.22)] font-semibold'
                        : 'bg-white dark:bg-[#090C14]/90 text-slate-700 dark:text-sky-100/75 border-slate-200 dark:border-white/[0.1] hover:border-slate-300 dark:hover:border-sky-300/35 hover:text-slate-950 dark:hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{view.tabLabel}</span>
                  </button>
                );
              })}
            </div>

            <ComicInlineCallout
              changeKey={activeId}
              prefix={activeId === 'workspace' ? 'Flip tabs →' : 'Want to edit?'}
              highlight={
                activeId === 'workspace'
                  ? 'Watch blocks transform into PDF!'
                  : 'Jump back & tweak any block!'
              }
              color={activeId === 'workspace' ? 'amber' : 'sky'}
              direction="left"
              arrowPosition="before"
              reducedMotion={reducedMotion}
              onClick={() => setActiveId(activeId === 'workspace' ? 'pdf' : 'workspace')}
            />
          </div>
        </div>

        {/* Main Interactive Window Frame */}
        <div className="rounded-2xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#070A12] shadow-[0_20px_60px_rgba(15,23,42,0.08)] dark:shadow-[0_32px_90px_rgba(0,0,0,0.85)] overflow-hidden">
          {/* Desktop Window Chrome Bar */}
          <div
            data-topbar="true"
            data-slate-copy-ignore="true"
            className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#0B0F1A]"
          >
            <div className="flex items-center gap-2 min-w-0">
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-400/80 dark:bg-white/20" />
                <span className="w-2.5 h-2.5 rounded-full bg-amber-400/80 dark:bg-white/20" />
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400/80 dark:bg-white/20" />
              </div>
              <span className="ml-2 text-xs font-mono text-slate-600 dark:text-sky-200/75 truncate">
                {activeView.id === 'workspace'
                  ? `jottinglabs / my-workspace / ${activeNote.filename}`
                  : `jottinglabs / print-preview / ${activeNote.filename.replace(/\.md$/i, '.pdf')}`}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 hidden sm:inline">
                {activeNote.blocks.length} living blocks synced
              </span>
              {activeView.id === 'workspace' ? (
                <button
                  type="button"
                  onClick={() => setActiveId('pdf')}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-50 dark:bg-sky-400/15 hover:bg-sky-100 dark:hover:bg-sky-400/25 border border-sky-200 dark:border-sky-300/30 text-xs font-medium text-sky-700 dark:text-sky-200 transition-colors cursor-pointer"
                >
                  <Printer className="w-3 h-3" />
                  <span>Inspect Print Preview</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveId('workspace')}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-50 dark:bg-sky-400/15 hover:bg-sky-100 dark:hover:bg-sky-400/25 border border-sky-200 dark:border-sky-300/30 text-xs font-medium text-sky-700 dark:text-sky-200 transition-colors cursor-pointer"
                >
                  <Layers className="w-3 h-3" />
                  <span>Back to Living Workspace</span>
                </button>
              )}
              {activeView.widgetAction && onTryWidget && (
                <button
                  type="button"
                  onClick={() => onTryWidget(activeView.widgetAction!.widget)}
                  className="hidden md:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white dark:bg-white/[0.06] hover:bg-slate-50 dark:hover:bg-white/[0.12] border border-slate-200 dark:border-white/[0.12] text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                >
                  <span>{activeView.widgetAction.label}</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          {/* Live Functional Stage */}
          <AnimatePresence mode="wait">
            <motion.div
              key={activeView.id}
              initial={reducedMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? undefined : { opacity: 0, y: -4 }}
              transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
              className="w-full"
            >
              {activeView.id === 'workspace' ? (
                <LiveWorkspaceStage
                  notes={notes}
                  activeNoteId={activeNote.id}
                  onSelectNote={(id) => setActiveNoteId(id)}
                  onChangeNotes={setNotes}
                  onOpenPdfExport={() => setActiveId('pdf')}
                />
              ) : (
                <LivePdfExportStage
                  activeNote={activeNote}
                  onBackToWorkspace={() => setActiveId('workspace')}
                />
              )}
            </motion.div>
          </AnimatePresence>

          {/* Caption & Highlights Footer */}
          <div className="p-6 sm:p-7 border-t border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#090D16] grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-7 space-y-2">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                <ActiveIcon className="w-3.5 h-3.5" />
                <span>{activeView.badge}</span>
              </div>
              <h3 className="text-lg sm:text-xl font-semibold text-slate-900 dark:text-white tracking-tight">
                {activeView.title}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300/85 leading-relaxed">
                {activeView.subtitle}
              </p>
            </div>

            <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {activeView.highlights.map((item) => (
                <motion.div
                  key={item}
                  tabIndex={0}
                  initial="rest"
                  animate="rest"
                  whileHover={reducedMotion ? undefined : 'active'}
                  whileFocus={reducedMotion ? undefined : 'active'}
                  variants={
                    reducedMotion
                      ? undefined
                      : {
                          rest: { y: 0, scale: 1 },
                          active: {
                            y: -2.5,
                            scale: 1.018,
                            transition: { type: 'spring', stiffness: 420, damping: 24 },
                          },
                        }
                  }
                  className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/[0.08] hover:border-sky-300/80 dark:hover:border-sky-400/35 text-xs text-slate-700 dark:text-sky-50/90 outline-none focus-visible:ring-2 focus-visible:ring-sky-500/70 transition-colors"
                >
                  <motion.span
                    variants={
                      reducedMotion
                        ? undefined
                        : {
                            rest: { scale: 1 },
                            active: {
                              scale: 1.45,
                              transition: { type: 'spring', stiffness: 500, damping: 20 },
                            },
                          }
                    }
                    className="w-1.5 h-1.5 rounded-full bg-sky-500 dark:bg-sky-400 shrink-0"
                  />
                  <span>{item}</span>
                </motion.div>
              ))}
            </div>
          </div>
        </div>

        {/* Hand-Annotated Engineering Notepads pointing to Workspace & PDF features */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-2 items-stretch">
          <ComicNotepadCard
            variant="spiral"
            color="amber"
            rotateClass="-rotate-1"
            title="Live Canvas Field Note"
            lines={[
              'Click any heading, KaTeX equation, or cell above to edit live.',
              'Type [[wikilinks]] to jump cleanly across notes.',
              'Real engine — zero static mock screenshots.',
            ]}
            reducedMotion={reducedMotion}
            className="h-full"
          />
          <ComicNotepadCard
            variant="sticky"
            color="sky"
            rotateClass="rotate-1"
            title="Print-Ready PDF Magic"
            lines={[
              'Edits sync straight into A4 / Letter / Legal pages.',
              'Smart block-break guard keeps code & tables intact.',
              'Flip Light Paper or Dark Ink with 1 click.',
            ]}
            reducedMotion={reducedMotion}
            className="h-full"
          />
          <ComicNotepadCard
            variant="spiral"
            color="emerald"
            rotateClass="-rotate-[0.5deg]"
            title="Local-First & Yours"
            lines={[
              'Plain .md files right in your own folder.',
              'Works offline on Free — no vendor lock-in.',
              'Connect on-device Ollama whenever you want AI.',
            ]}
            reducedMotion={reducedMotion}
            className="h-full"
          />
        </div>

        {/* Live Interactive Bento Grid of Core Workspace Blocks */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="text-xs font-medium uppercase tracking-wider text-sky-700 dark:text-sky-300/90">
                Live Interactive Blocks Inside Every Note
              </div>
              <ComicInlineCallout
                prefix="Code + Diagrams"
                highlight="living inside Markdown!"
                color="violet"
                direction="left-down"
                arrowPosition="before"
                reducedMotion={reducedMotion}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Live Code & Terminal Sandbox */}
            <motion.div
              tabIndex={0}
              initial="rest"
              animate="rest"
              whileHover={reducedMotion ? undefined : 'active'}
              whileFocus={reducedMotion ? undefined : 'active'}
              variants={
                reducedMotion
                  ? undefined
                  : {
                      rest: { y: 0, scale: 1 },
                      active: {
                        y: -6,
                        scale: 1.012,
                        transition: { type: 'spring', stiffness: 360, damping: 24, mass: 0.8 },
                      },
                    }
              }
              className="group rounded-2xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#070A12] overflow-hidden flex flex-col justify-between transition-colors hover:border-sky-400/60 focus-visible:border-sky-400/80 shadow-sm hover:shadow-[0_18px_42px_rgba(15,23,42,0.1)] dark:shadow-none dark:hover:shadow-[0_22px_50px_rgba(56,189,248,0.12)] outline-none focus-visible:ring-2 focus-visible:ring-sky-500/70"
            >
              <div className="w-full bg-slate-50 dark:bg-[#05070D] border-b border-slate-200 dark:border-white/[0.08] overflow-hidden">
                <motion.div
                  variants={
                    reducedMotion
                      ? undefined
                      : {
                          rest: { scale: 1 },
                          active: {
                            scale: 1.015,
                            transition: { type: 'spring', stiffness: 340, damping: 26 },
                          },
                        }
                  }
                >
                  <RealWorkspaceBlockPreview kind="code" />
                </motion.div>
              </div>
              <div className="p-5 flex items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <motion.div
                    variants={
                      reducedMotion
                        ? undefined
                        : {
                            rest: { x: 0 },
                            active: {
                              x: 3,
                              transition: { type: 'spring', stiffness: 420, damping: 24 },
                            },
                          }
                    }
                    className="flex flex-wrap items-center gap-2"
                  >
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                      <motion.span
                        variants={
                          reducedMotion
                            ? undefined
                            : {
                                rest: { scale: 1, rotate: 0 },
                                active: {
                                  scale: 1.16,
                                  rotate: -8,
                                  transition: { type: 'spring', stiffness: 460, damping: 20 },
                                },
                              }
                        }
                        className="inline-flex"
                      >
                        <Code2 className="w-3.5 h-3.5" />
                      </motion.span>
                      <span>Live Interactive Code Block</span>
                    </div>
                    <ComicHighlightText
                      highlight="Run right in the note!"
                      color="emerald"
                      rotateClass="-rotate-1"
                      sizeClass="text-[13px]"
                      reducedMotion={reducedMotion}
                    />
                  </motion.div>
                  <motion.h4
                    variants={
                      reducedMotion
                        ? undefined
                        : {
                            rest: { y: 0 },
                            active: {
                              y: -1.5,
                              transition: { type: 'spring', stiffness: 400, damping: 24, delay: 0.02 },
                            },
                          }
                    }
                    className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white"
                  >
                    Syntax-Highlighted Code + Output Terminal
                  </motion.h4>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Edit Python, C/C++, Rust, or JavaScript right in the note and inspect execution logs side by side.
                  </p>
                </div>
                {onTryWidget && (
                  <motion.button
                    type="button"
                    variants={
                      reducedMotion
                        ? undefined
                        : {
                            rest: { scale: 1, y: 0 },
                            active: {
                              scale: 1.05,
                              y: -1,
                              transition: { type: 'spring', stiffness: 440, damping: 22 },
                            },
                          }
                    }
                    whileTap={reducedMotion ? undefined : { scale: 0.96 }}
                    onClick={() => onTryWidget('code')}
                    className="px-3 py-1.5 rounded-full bg-slate-100 dark:bg-white/[0.06] hover:bg-slate-200 dark:hover:bg-white/[0.12] border border-slate-200 dark:border-white/[0.1] text-xs font-medium text-slate-800 dark:text-white shrink-0 cursor-pointer transition-colors"
                  >
                    Sandbox
                  </motion.button>
                )}
              </div>
            </motion.div>

            {/* Live Mermaid & Freehand Diagram Canvas */}
            <motion.div
              tabIndex={0}
              initial="rest"
              animate="rest"
              whileHover={reducedMotion ? undefined : 'active'}
              whileFocus={reducedMotion ? undefined : 'active'}
              variants={
                reducedMotion
                  ? undefined
                  : {
                      rest: { y: 0, scale: 1 },
                      active: {
                        y: -6,
                        scale: 1.012,
                        transition: { type: 'spring', stiffness: 360, damping: 24, mass: 0.8 },
                      },
                    }
              }
              className="group rounded-2xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#070A12] overflow-hidden flex flex-col justify-between transition-colors hover:border-sky-400/60 focus-visible:border-sky-400/80 shadow-sm hover:shadow-[0_18px_42px_rgba(15,23,42,0.1)] dark:shadow-none dark:hover:shadow-[0_22px_50px_rgba(56,189,248,0.12)] outline-none focus-visible:ring-2 focus-visible:ring-sky-500/70"
            >
              <div className="w-full bg-slate-50 dark:bg-[#05070D] border-b border-slate-200 dark:border-white/[0.08] overflow-hidden">
                <motion.div
                  variants={
                    reducedMotion
                      ? undefined
                      : {
                          rest: { scale: 1 },
                          active: {
                            scale: 1.015,
                            transition: { type: 'spring', stiffness: 340, damping: 26 },
                          },
                        }
                  }
                >
                  <RealWorkspaceBlockPreview kind="diagram" />
                </motion.div>
              </div>
              <div className="p-5 flex items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <motion.div
                    variants={
                      reducedMotion
                        ? undefined
                        : {
                            rest: { x: 0 },
                            active: {
                              x: 3,
                              transition: { type: 'spring', stiffness: 420, damping: 24 },
                            },
                          }
                    }
                    className="flex flex-wrap items-center gap-2"
                  >
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-sky-700 dark:text-sky-300">
                      <motion.span
                        variants={
                          reducedMotion
                            ? undefined
                            : {
                                rest: { scale: 1, rotate: 0 },
                                active: {
                                  scale: 1.16,
                                  rotate: 8,
                                  transition: { type: 'spring', stiffness: 460, damping: 20 },
                                },
                              }
                        }
                        className="inline-flex"
                      >
                        <Workflow className="w-3.5 h-3.5" />
                      </motion.span>
                      <span>Live Mermaid.js &amp; Freehand Diagram</span>
                    </div>
                    <ComicHighlightText
                      highlight="Sketch + flowchart!"
                      color="sky"
                      rotateClass="rotate-1"
                      sizeClass="text-[13px]"
                      reducedMotion={reducedMotion}
                    />
                  </motion.div>
                  <motion.h4
                    variants={
                      reducedMotion
                        ? undefined
                        : {
                            rest: { y: 0 },
                            active: {
                              y: -1.5,
                              transition: { type: 'spring', stiffness: 400, damping: 24, delay: 0.02 },
                            },
                          }
                    }
                    className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white"
                  >
                    Architecture Flowcharts &amp; Sketch Canvas
                  </motion.h4>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Switch between Mermaid source editing and freehand sketching directly inside any Markdown block.
                  </p>
                </div>
                {onTryWidget && (
                  <motion.button
                    type="button"
                    variants={
                      reducedMotion
                        ? undefined
                        : {
                            rest: { scale: 1, y: 0 },
                            active: {
                              scale: 1.05,
                              y: -1,
                              transition: { type: 'spring', stiffness: 440, damping: 22 },
                            },
                          }
                    }
                    whileTap={reducedMotion ? undefined : { scale: 0.96 }}
                    onClick={() => onTryWidget('diagram')}
                    className="px-3 py-1.5 rounded-full bg-slate-100 dark:bg-white/[0.06] hover:bg-slate-200 dark:hover:bg-white/[0.12] border border-slate-200 dark:border-white/[0.1] text-xs font-medium text-slate-800 dark:text-white shrink-0 cursor-pointer transition-colors"
                  >
                    Sandbox
                  </motion.button>
                )}
              </div>
            </motion.div>

          </div>
        </div>
      </div>
    </section>
  );
};
