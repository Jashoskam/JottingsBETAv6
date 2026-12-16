import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  CalendarDays,
  CheckSquare,
  CloudUpload,
  FileSearch,
  FolderLock,
  Mic,
  MousePointerClick,
  NotebookText,
  Radio,
  Share2,
  Smartphone,
  Sparkles,
  SpellCheck,
  Wand2,
} from 'lucide-react';
import {
  ComicHighlightText,
  ComicInlineCallout,
  SketchyCircleHighlight,
  type ComicColorKey,
} from './ComicGuideAnnotation';

interface FeatureTileItem {
  id: string;
  title: string;
  subtitle: string;
  status: 'live' | 'partial' | 'next';
  stickerText: string;
  color: ComicColorKey;
  comicNote: string;
  icon: React.ComponentType<{ className?: string }>;
}

const AI_CAPABILITY_TILES: FeatureTileItem[] = [
  {
    id: 'voice-transcribe',
    title: 'Transcribe voice notes',
    subtitle: 'Live Speech-to-Text + Gemini transcription with audio waveform directly in blocks',
    status: 'live',
    stickerText: 'Live now!',
    color: 'emerald',
    comicNote: 'Use /audio to dictate live or transcribe recordings straight into blocks!',
    icon: Mic,
  },
  {
    id: 'ask-notes',
    title: 'Ask your notes',
    subtitle: 'Answers linked to source notes & workspace context.',
    status: 'live',
    stickerText: 'Live now!',
    color: 'emerald',
    comicNote: 'Gemini 4 Copilot + Workspace Context cites [[wikilinks]] live!',
    icon: NotebookText,
  },
  {
    id: 'meeting-takeaways',
    title: 'List key takeaways and action items',
    subtitle: 'from your workspace & meeting notes',
    status: 'live',
    stickerText: 'Live now!',
    color: 'sky',
    comicNote: 'Try "Workspace Synthesis" inside AI Copilot today!',
    icon: CheckSquare,
  },
  {
    id: 'fix-grammar',
    title: 'Fix grammar, spelling,',
    subtitle: 'and improve your writing with 1-click inline polish',
    status: 'live',
    stickerText: 'Live now!',
    color: 'rose',
    comicNote: 'Highlight any text and click Polish (Grammar, Concise, Clarity, Expand)!',
    icon: SpellCheck,
  },
  {
    id: 'custom-prompts',
    title: 'Save your own',
    subtitle: 'reusable custom prompts per account inside AI Copilot',
    status: 'live',
    stickerText: 'Live now!',
    color: 'violet',
    comicNote: 'Save personal reusable prompt chips inside AI Copilot and run with 1 click!',
    icon: Wand2,
  },
];

const CORE_PLATFORM_TILES: FeatureTileItem[] = [
  {
    id: 'sync-choice',
    title: 'Your choice of sync',
    subtitle: 'Remembered Desktop/Browser folder, Browser Vault, ZIP, or Supabase Cloud.',
    status: 'live',
    stickerText: 'Live now!',
    color: 'emerald',
    comicNote: 'Click the toolbar sync pill for Local vs. Supabase Cloud timestamps!',
    icon: CloudUpload,
  },
  {
    id: 'networked-notes',
    title: 'Networked notes',
    subtitle: 'Form a Vault graph of ideas with backlinked notes',
    status: 'live',
    stickerText: 'Live now!',
    color: 'sky',
    comicNote: 'Full [[wikilinks]] + interactive Vault graph built in!',
    icon: Share2,
  },
  {
    id: 'mobile-pwa',
    title: 'Mobile PWA & iOS',
    subtitle: 'Capture ideas on the go, online or offline',
    status: 'partial',
    stickerText: 'PWA live · iOS next!',
    color: 'violet',
    comicNote: 'Installable offline PWA works today; native iOS is next!',
    icon: Smartphone,
  },
  {
    id: 'local-files',
    title: 'Local files',
    subtitle: 'Keep your notes in a folder you choose.',
    status: 'live',
    stickerText: 'Live now!',
    color: 'emerald',
    comicNote: 'Open .md files straight in your own desktop directory!',
    icon: FolderLock,
  },
  {
    id: 'daily-notes',
    title: 'Daily notes',
    subtitle: "Open or create today's dated journal in 1 click.",
    status: 'live',
    stickerText: 'Live now!',
    color: 'amber',
    comicNote: 'Hit the Calendar icon in your workspace sidebar to open Today!',
    icon: CalendarDays,
  },
  {
    id: 'open-formats',
    title: 'Open formats & code',
    subtitle: 'Standard Markdown, KaTeX, Three.js CAD & circuits.',
    status: 'live',
    stickerText: 'Live now!',
    color: 'sky',
    comicNote: '100% open .md vaults with live circuit & 3D CAD STEM blocks!',
    icon: MousePointerClick,
  },
  {
    id: 'instant-capture',
    title: 'Instant capture',
    subtitle: 'Record audio memos, PDF pins & web links in one place',
    status: 'live',
    stickerText: 'Live now!',
    color: 'rose',
    comicNote: 'Use /audio for live voice memos and /pdf-annotation for PDF margin pins!',
    icon: Radio,
  },
  {
    id: 'frictionless-search',
    title: 'Frictionless search',
    subtitle: 'Easily recall and index past notes and ideas',
    status: 'live',
    stickerText: 'Live now!',
    color: 'emerald',
    comicNote: 'Instant prefix search across blocks, tags & files is live!',
    icon: FileSearch,
  },
];

interface RoadmapCapabilitiesSectionProps {
  reducedMotion?: boolean;
  onGetStarted: (mode: 'login' | 'signup') => void;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

export const RoadmapCapabilitiesSection: React.FC<RoadmapCapabilitiesSectionProps> = ({
  reducedMotion = false,
  onGetStarted,
}) => {
  const [activeAiTile, setActiveAiTile] = useState<FeatureTileItem>(AI_CAPABILITY_TILES[0]);
  const [activeCoreTile, setActiveCoreTile] = useState<FeatureTileItem>(CORE_PLATFORM_TILES[0]);

  return (
    <section
      id="next-focus"
      className="relative scroll-mt-16 border-t border-slate-200 dark:border-sky-200/[0.1] py-16 lg:py-24"
    >
      <div className="max-w-[1140px] mx-auto px-6 sm:px-10 lg:px-12 space-y-20">
        {/* PART 1: "What can you do with JottingLabs AI?" (3 top + 2 centered bottom hairline grid) */}
        <motion.div
          initial={reducedMotion ? false : { opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.12 }}
          transition={{ duration: 0.45, ease: EASE_OUT_EXPO }}
          className="space-y-10"
        >
          <div className="text-center space-y-3 max-w-2xl mx-auto">
            <div className="flex justify-center">
              <ComicInlineCallout
                prefix={activeAiTile.status === 'live' ? 'Already works:' : 'On deck:'}
                highlight={activeAiTile.comicNote}
                color={activeAiTile.color}
                direction="right-down"
                arrowPosition="after"
                changeKey={`ai-focus-${activeAiTile.id}`}
                reducedMotion={reducedMotion}
              />
            </div>

            <h2
              className="text-2xl sm:text-4xl font-semibold text-slate-950 dark:text-white tracking-tight"
              style={{ textWrap: 'balance' }}
            >
              What can you do with{' '}
              <SketchyCircleHighlight
                color={activeAiTile.color}
                changeKey={`ai-title-${activeAiTile.id}`}
                reducedMotion={reducedMotion}
              >
                <span>JottingLabs AI?</span>
              </SketchyCircleHighlight>
            </h2>

            <p className="text-xs sm:text-sm text-slate-600 dark:text-sky-100/70">
              Hover or tap any capability below to inspect what is already live in your workspace versus our upcoming sprint focus.
            </p>
          </div>

          <div className="rounded-[28px] border border-slate-200 dark:border-white/[0.1] bg-white/95 dark:bg-[#050611] shadow-[0_18px_50px_rgba(15,23,42,0.06)] dark:shadow-[0_24px_64px_rgba(0,0,0,0.75)] overflow-hidden">
            {/* Top 3-Column Row */}
            <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-white/[0.08]">
              {AI_CAPABILITY_TILES.slice(0, 3).map((item) => {
                const Icon = item.icon;
                const isFocused = activeAiTile.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onMouseEnter={() => setActiveAiTile(item)}
                    onFocus={() => setActiveAiTile(item)}
                    onClick={() => setActiveAiTile(item)}
                    className={`group relative px-7 py-10 text-center flex flex-col items-center justify-center gap-3.5 transition-colors cursor-pointer ${
                      isFocused
                        ? 'bg-slate-50/90 dark:bg-white/[0.03]'
                        : 'hover:bg-slate-50/70 dark:hover:bg-white/[0.02]'
                    }`}
                  >
                    <div className="w-11 h-11 rounded-xl border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-white/[0.04] flex items-center justify-center text-slate-800 dark:text-slate-100 group-hover:scale-105 transition-transform">
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="space-y-1 max-w-[240px]">
                      <div className="text-base font-medium text-slate-900 dark:text-white leading-snug">
                        {item.title}
                      </div>
                      <div className="text-sm text-slate-500 dark:text-slate-400 leading-snug">
                        {item.subtitle}
                      </div>
                    </div>
                    {isFocused ? (
                      <SketchyCircleHighlight
                        color={item.color}
                        paddingClass="px-2 py-0.5"
                        reducedMotion={reducedMotion}
                      >
                        <ComicHighlightText
                          highlight={item.stickerText}
                          color={item.color}
                          rotateClass="-rotate-2"
                          sizeClass="text-sm"
                          reducedMotion={reducedMotion}
                        />
                      </SketchyCircleHighlight>
                    ) : (
                      <ComicHighlightText
                        highlight={item.stickerText}
                        color={item.color}
                        rotateClass="-rotate-1"
                        sizeClass="text-sm"
                        reducedMotion={reducedMotion}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Horizontal Hairline Divider */}
            <div className="h-px bg-slate-200 dark:bg-white/[0.08]" />

            {/* Bottom Centered 2-Column Row */}
            <div className="grid grid-cols-1 md:grid-cols-2 md:max-w-[760px] mx-auto divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-white/[0.08]">
              {AI_CAPABILITY_TILES.slice(3).map((item) => {
                const Icon = item.icon;
                const isFocused = activeAiTile.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onMouseEnter={() => setActiveAiTile(item)}
                    onFocus={() => setActiveAiTile(item)}
                    onClick={() => setActiveAiTile(item)}
                    className={`group relative px-7 py-10 text-center flex flex-col items-center justify-center gap-3.5 transition-colors cursor-pointer ${
                      isFocused
                        ? 'bg-slate-50/90 dark:bg-white/[0.03]'
                        : 'hover:bg-slate-50/70 dark:hover:bg-white/[0.02]'
                    }`}
                  >
                    <div className="w-11 h-11 rounded-xl border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-white/[0.04] flex items-center justify-center text-slate-800 dark:text-slate-100 group-hover:scale-105 transition-transform">
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="space-y-1 max-w-[240px]">
                      <div className="text-base font-medium text-slate-900 dark:text-white leading-snug">
                        {item.title}
                      </div>
                      <div className="text-sm text-slate-500 dark:text-slate-400 leading-snug">
                        {item.subtitle}
                      </div>
                    </div>
                    {isFocused ? (
                      <SketchyCircleHighlight
                        color={item.color}
                        paddingClass="px-2 py-0.5"
                        reducedMotion={reducedMotion}
                      >
                        <ComicHighlightText
                          highlight={item.stickerText}
                          color={item.color}
                          rotateClass="rotate-2"
                          sizeClass="text-sm"
                          reducedMotion={reducedMotion}
                        />
                      </SketchyCircleHighlight>
                    ) : (
                      <ComicHighlightText
                        highlight={item.stickerText}
                        color={item.color}
                        rotateClass="rotate-1"
                        sizeClass="text-sm"
                        reducedMotion={reducedMotion}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </motion.div>

        {/* PART 2: 8-Tile Core Vault & Upcoming Focus Grid */}
        <motion.div
          initial={reducedMotion ? false : { opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.12 }}
          transition={{ duration: 0.45, ease: EASE_OUT_EXPO }}
          className="space-y-8"
        >
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="space-y-2.5 max-w-2xl">
              <div className="inline-flex items-center gap-2 text-xs font-medium text-sky-700 dark:text-sky-300">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Vault Architecture · Today &amp; Next Focus</span>
              </div>
              <h2
                className="text-2xl sm:text-3xl font-semibold text-slate-950 dark:text-white tracking-tight"
                style={{ textWrap: 'balance' }}
              >
                Built for speed today, expanding with{' '}
                <SketchyCircleHighlight
                  color={activeCoreTile.color}
                  changeKey={`core-h2-${activeCoreTile.id}`}
                  reducedMotion={reducedMotion}
                >
                  <span>your next workflows.</span>
                </SketchyCircleHighlight>
              </h2>
            </div>

            <ComicInlineCallout
              prefix={activeCoreTile.status === 'live' ? 'Built in:' : 'Next sprint:'}
              highlight={activeCoreTile.comicNote}
              color={activeCoreTile.color}
              direction="left-down"
              arrowPosition="before"
              changeKey={`core-tip-${activeCoreTile.id}`}
              reducedMotion={reducedMotion}
              onClick={() => onGetStarted('signup')}
            />
          </div>

          {/* Hairline 4x2 Grid with Subtle Architectural Tick Marks */}
          <div className="relative rounded-[28px] border border-slate-200 dark:border-white/[0.1] bg-white/95 dark:bg-[#050611] shadow-[0_18px_50px_rgba(15,23,42,0.06)] dark:shadow-[0_24px_64px_rgba(0,0,0,0.75)] overflow-hidden">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:gap-px bg-slate-200/80 dark:bg-white/[0.08]">
              {CORE_PLATFORM_TILES.map((item, idx) => {
                const Icon = item.icon;
                const isFocused = activeCoreTile.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onMouseEnter={() => setActiveCoreTile(item)}
                    onFocus={() => setActiveCoreTile(item)}
                    onClick={() => setActiveCoreTile(item)}
                    className={`group relative px-7 py-9 text-left flex flex-col justify-between gap-4 transition-colors cursor-pointer bg-white dark:bg-[#050611] ${
                      isFocused
                        ? 'bg-slate-50/95 dark:bg-[#0a0d1e]'
                        : 'hover:bg-slate-50/80 dark:hover:bg-[#080a18]'
                    }`}
                  >
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <div className="w-10 h-10 rounded-xl border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-white/[0.04] flex items-center justify-center text-slate-800 dark:text-slate-100 group-hover:scale-105 transition-transform">
                          <Icon className="w-5 h-5" />
                        </div>

                        {isFocused ? (
                          <SketchyCircleHighlight
                            color={item.color}
                            paddingClass="px-1.5 py-0.5"
                            reducedMotion={reducedMotion}
                          >
                            <ComicHighlightText
                              highlight={item.stickerText}
                              color={item.color}
                              rotateClass={idx % 2 === 0 ? '-rotate-2' : 'rotate-2'}
                              sizeClass="text-xs sm:text-sm"
                              reducedMotion={reducedMotion}
                            />
                          </SketchyCircleHighlight>
                        ) : (
                          <ComicHighlightText
                            highlight={item.stickerText}
                            color={item.color}
                            rotateClass={idx % 2 === 0 ? '-rotate-2' : 'rotate-2'}
                            sizeClass="text-xs sm:text-sm"
                            reducedMotion={reducedMotion}
                          />
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <h3 className="text-base font-semibold text-slate-900 dark:text-white leading-snug">
                          {item.title}
                        </h3>
                        <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                          {item.subtitle}
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
};
