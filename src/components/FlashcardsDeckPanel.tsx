import React, { useMemo, useState, useEffect } from 'react';
import { motion, AnimatePresence, MotionConfig } from 'motion/react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Layers,
  LayoutGrid,
  Plus,
  RotateCw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { Flashcard } from '../types';

export type DifficultyFilterOption = 'All' | 'Easy' | 'Medium' | 'Hard';
export type DifficultySortOption = 'default' | 'easy-to-hard' | 'hard-to-easy';

export interface FlashcardsDeckPanelProps {
  flashcards: Flashcard[];
  documentTitle?: string;
  isGenerating?: boolean;
  onGenerateFlashcards?: () => void;
  onUpdateFlashcards?: (nextCards: Flashcard[]) => void;
}

const DIFFICULTY_RANK: Record<string, number> = {
  easy: 1,
  medium: 2,
  hard: 3,
};

const normalizeDifficulty = (raw?: string): 'Easy' | 'Medium' | 'Hard' => {
  const lower = (raw || 'medium').trim().toLowerCase();
  if (lower === 'easy') return 'Easy';
  if (lower === 'hard') return 'Hard';
  return 'Medium';
};

export function isCardDueNow(card: Flashcard, nowMs = Date.now()): boolean {
  if (!card.dueDate) return true;
  const dueMs = new Date(card.dueDate).getTime();
  return Number.isNaN(dueMs) || dueMs <= nowMs;
}

export function computeSm2Update(card: Flashcard, quality: 1 | 3 | 4 | 5): Flashcard {
  const prevReps = card.repetitions ?? 0;
  const prevInterval = card.interval ?? 0;
  const prevEase = card.easeFactor ?? 2.5;

  let nextReps = prevReps;
  let nextInterval = prevInterval;

  if (quality < 3) {
    nextReps = 0;
    nextInterval = 1;
  } else {
    if (prevReps === 0) {
      nextInterval = 1;
    } else if (prevReps === 1) {
      nextInterval = 6;
    } else {
      const mult = quality === 3 ? 0.85 : quality === 5 ? 1.25 : 1.0;
      nextInterval = Math.max(1, Math.round(prevInterval * prevEase * mult));
    }
    nextReps = prevReps + 1;
  }

  const efDelta = 0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02);
  const nextEase = Math.max(1.3, Number((prevEase + efDelta).toFixed(2)));
  const dueDate = new Date(Date.now() + nextInterval * 24 * 60 * 60 * 1000).toISOString();

  const masteryBase = card.masteryScore ?? 0;
  const nextMastery =
    quality < 3
      ? Math.max(10, masteryBase - 20)
      : Math.min(100, masteryBase + (quality === 5 ? 25 : quality === 4 ? 18 : 10));

  return {
    ...card,
    repetitions: nextReps,
    interval: nextInterval,
    easeFactor: nextEase,
    dueDate,
    lastReviewedAt: new Date().toISOString(),
    masteryScore: nextMastery,
  };
}

const getDifficultyTextStyle = (level: 'Easy' | 'Medium' | 'Hard') => {
  if (level === 'Easy') {
    return {
      textClass: 'text-emerald-700 dark:text-emerald-400',
      dotClass: 'bg-emerald-500',
      label: 'Easy',
    };
  }
  if (level === 'Hard') {
    return {
      textClass: 'text-rose-700 dark:text-rose-400',
      dotClass: 'bg-rose-500',
      label: 'Hard',
    };
  }
  return {
    textClass: 'text-amber-700 dark:text-amber-400',
    dotClass: 'bg-amber-500',
    label: 'Medium',
  };
};

interface FlippableFlashcard3DProps {
  card: Flashcard;
  index: number;
  total: number;
  isFlipped: boolean;
  onToggleFlip: () => void;
  compact?: boolean;
  onDelete?: (id: string) => void;
}

const FlippableFlashcard3D: React.FC<FlippableFlashcard3DProps> = ({
  card,
  index,
  total,
  isFlipped,
  onToggleFlip,
  compact = false,
  onDelete,
}) => {
  const level = normalizeDifficulty(card.difficulty);
  const diffStyle = getDifficultyTextStyle(level);
  const frontText = card.front || card.question || 'Untitled Question';
  const backText = card.back || card.answer || 'No answer provided yet.';
  const topicText = card.topic || card.category || card.sourceDocTitle || 'Study Note';

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onToggleFlip();
    }
  };

  return (
    <div
      className={`w-full select-none ${compact ? 'h-[156px]' : 'h-[250px]'}`}
      style={{ perspective: '1200px' }}
    >
      <motion.div
        role="button"
        tabIndex={0}
        aria-pressed={isFlipped}
        aria-label={`Flashcard ${index + 1} of ${total}: ${frontText}. Press Enter or click to flip.`}
        onClick={onToggleFlip}
        onKeyDown={handleKeyDown}
        animate={{ rotateY: isFlipped ? 180 : 0 }}
        transition={{
          type: 'spring',
          stiffness: 240,
          damping: 24,
          mass: 0.9,
        }}
        style={{ transformStyle: 'preserve-3d' }}
        className="relative w-full h-full cursor-pointer rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
      >
        {/* FRONT FACE (QUESTION) */}
        <div
          style={{
            backfaceVisibility: 'hidden',
            WebkitBackfaceVisibility: 'hidden',
          }}
          className={`absolute inset-0 w-full h-full rounded-2xl border border-slate-200 dark:border-neutral-800 bg-white dark:bg-[#141620] shadow-md dark:shadow-xl flex flex-col justify-between ${
            compact ? 'p-3.5' : 'p-5'
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-1.5 min-w-0 text-slate-500 dark:text-neutral-400">
              <span className="truncate font-medium">{topicText}</span>
              <span aria-hidden="true">·</span>
              <span className={`inline-flex items-center gap-1 font-semibold shrink-0 ${diffStyle.textClass}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${diffStyle.dotClass}`} />
                {diffStyle.label}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <span className="font-mono text-[11px] text-slate-400 dark:text-neutral-500 tabular-nums">
                {index + 1}/{total}
              </span>
              {onDelete && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDelete(card.id);
                  }}
                  className="p-1 rounded-md text-slate-400 hover:text-rose-600 dark:text-neutral-500 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
                  title="Remove flashcard"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 flex items-center justify-center overflow-y-auto custom-scrollbar my-2">
            <p
              className={`text-center font-semibold text-slate-900 dark:text-neutral-100 leading-snug ${
                compact ? 'text-xs line-clamp-3' : 'text-[15px]'
              }`}
            >
              {frontText}
            </p>
          </div>

          <div className="flex items-center justify-center gap-1.5 text-[11px] text-indigo-600 dark:text-indigo-400 font-medium">
            <RotateCw className="w-3 h-3" />
            <span>Click to reveal answer</span>
          </div>
        </div>

        {/* BACK FACE (ANSWER) */}
        <div
          style={{
            backfaceVisibility: 'hidden',
            WebkitBackfaceVisibility: 'hidden',
            transform: 'rotateY(180deg)',
          }}
          className={`absolute inset-0 w-full h-full rounded-2xl border border-indigo-200 dark:border-indigo-500/40 bg-indigo-50/90 dark:bg-[#171a2b] shadow-md dark:shadow-xl flex flex-col justify-between ${
            compact ? 'p-3.5' : 'p-5'
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-1.5 text-indigo-700 dark:text-indigo-300 font-semibold">
              <span>Answer</span>
              <span aria-hidden="true">·</span>
              <span className={diffStyle.textClass}>{diffStyle.label}</span>
            </div>
            <span className="font-mono text-[11px] text-indigo-500/80 dark:text-indigo-300/70 tabular-nums">
              {index + 1}/{total}
            </span>
          </div>

          <div className="flex-1 flex items-center justify-center overflow-y-auto custom-scrollbar my-2">
            <p
              className={`text-center text-slate-800 dark:text-neutral-100 leading-relaxed ${
                compact ? 'text-xs' : 'text-[13.5px]'
              }`}
            >
              {backText}
            </p>
          </div>

          <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500 dark:text-neutral-400 font-medium">
            <RotateCw className="w-3 h-3" />
            <span>Click to flip back</span>
          </div>
        </div>
      </motion.div>
    </div>
  );
};

export const FlashcardsDeckPanel: React.FC<FlashcardsDeckPanelProps> = ({
  flashcards,
  documentTitle,
  isGenerating = false,
  onGenerateFlashcards,
  onUpdateFlashcards,
}) => {
  const [difficultyFilter, setDifficultyFilter] = useState<DifficultyFilterOption>('All');
  const [sortOrder, setSortOrder] = useState<DifficultySortOption>('default');
  const [dueOnly, setDueOnly] = useState(false);
  const [sm2Notice, setSm2Notice] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'deck' | 'list'>('deck');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isStageFlipped, setIsStageFlipped] = useState(false);
  const [flippedMap, setFlippedMap] = useState<Record<string, boolean>>({});

  // Quick Add Card composer state
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [newQuestion, setNewQuestion] = useState('');
  const [newAnswer, setNewAnswer] = useState('');
  const [newDifficulty, setNewDifficulty] = useState<'Easy' | 'Medium' | 'Hard'>('Medium');
  const [newTopic, setNewTopic] = useState('');

  const dueCount = useMemo(() => flashcards.filter((c) => isCardDueNow(c)).length, [flashcards]);

  // Filter & Sort cards cleanly
  const visibleCards = useMemo(() => {
    const filtered = flashcards.filter((card) => {
      if (dueOnly && !isCardDueNow(card)) return false;
      if (difficultyFilter === 'All') return true;
      return normalizeDifficulty(card.difficulty) === difficultyFilter;
    });

    if (sortOrder === 'default') return filtered;

    return [...filtered].sort((a, b) => {
      const rankA = DIFFICULTY_RANK[normalizeDifficulty(a.difficulty).toLowerCase()] ?? 2;
      const rankB = DIFFICULTY_RANK[normalizeDifficulty(b.difficulty).toLowerCase()] ?? 2;
      return sortOrder === 'easy-to-hard' ? rankA - rankB : rankB - rankA;
    });
  }, [flashcards, difficultyFilter, sortOrder, dueOnly]);

  // Reset cursor & flip when filter/sort changes or card count shrinks
  useEffect(() => {
    setCurrentIndex(0);
    setIsStageFlipped(false);
  }, [difficultyFilter, sortOrder, dueOnly]);

  useEffect(() => {
    if (visibleCards.length > 0 && currentIndex >= visibleCards.length) {
      setCurrentIndex(visibleCards.length - 1);
      setIsStageFlipped(false);
    }
  }, [visibleCards.length, currentIndex]);

  const activeCard = visibleCards[currentIndex] || null;

  const handlePrevCard = () => {
    if (visibleCards.length <= 1) return;
    setIsStageFlipped(false);
    setCurrentIndex((prev) => (prev - 1 + visibleCards.length) % visibleCards.length);
  };

  const handleNextCard = () => {
    if (visibleCards.length <= 1) return;
    setIsStageFlipped(false);
    setCurrentIndex((prev) => (prev + 1) % visibleCards.length);
  };

  const handleToggleListCardFlip = (cardId: string) => {
    setFlippedMap((prev) => ({ ...prev, [cardId]: !prev[cardId] }));
  };

  const handleDeleteCard = (cardId: string) => {
    if (!onUpdateFlashcards) return;
    onUpdateFlashcards(flashcards.filter((c) => c.id !== cardId));
  };

  const handleReviewSm2 = (card: Flashcard, quality: 1 | 3 | 4 | 5) => {
    if (!onUpdateFlashcards) return;
    const updated = computeSm2Update(card, quality);
    const nextCards = flashcards.map((c) => (c.id === card.id ? updated : c));
    onUpdateFlashcards(nextCards);
    setIsStageFlipped(false);
    setSm2Notice(`Scheduled next review in ${updated.interval}d · Ease ${updated.easeFactor}`);
    window.setTimeout(() => setSm2Notice(null), 2200);
    if (!dueOnly && visibleCards.length > 1) {
      setCurrentIndex((prev) => (prev + 1) % visibleCards.length);
    }
  };

  const handleCreateCard = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateFlashcards) return;
    const q = newQuestion.trim();
    const a = newAnswer.trim();
    if (!q || !a) return;

    const created: Flashcard = {
      id: `fc-user-${Date.now()}`,
      front: q,
      back: a,
      question: q,
      answer: a,
      difficulty: newDifficulty,
      topic: newTopic.trim() || documentTitle || 'Study Note',
      category: 'concept',
      repetitions: 0,
      interval: 0,
      easeFactor: 2.5,
      dueDate: new Date().toISOString(),
      masteryScore: 0,
    };

    onUpdateFlashcards([created, ...flashcards]);
    setNewQuestion('');
    setNewAnswer('');
    setNewTopic('');
    setIsAddOpen(false);
    setCurrentIndex(0);
    setIsStageFlipped(false);
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex-1 flex flex-col h-full min-h-0 overflow-hidden bg-slate-50 dark:bg-[#0c0d12] text-slate-900 dark:text-neutral-200">
        {/* Sub-header */}
        <div className="bg-white dark:bg-[#111218] border-b border-slate-200 dark:border-neutral-800/80 px-3 py-2 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Layers className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
              SM-2 Flashcards
            </span>
            <span className="text-[11px] font-mono text-slate-500 dark:text-neutral-400 tabular-nums shrink-0">
              {visibleCards.length}/{flashcards.length}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setDueOnly((d) => !d)}
              className={`px-2 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer flex items-center gap-1 whitespace-nowrap ${
                dueOnly
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-slate-100 hover:bg-slate-200 dark:bg-neutral-900 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-300 border-slate-200 dark:border-neutral-800'
              }`}
              title="Toggle SM-2 Due Review Queue"
            >
              <Clock className="w-3 h-3" />
              <span>Due ({dueCount})</span>
            </button>

            <button
              type="button"
              onClick={() => setViewMode((v) => (v === 'deck' ? 'list' : 'deck'))}
              className="px-2 py-1 rounded-lg text-[11px] font-medium bg-slate-100 hover:bg-slate-200 dark:bg-neutral-900 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-300 border border-slate-200 dark:border-neutral-800 transition-colors cursor-pointer flex items-center gap-1 whitespace-nowrap"
              title={viewMode === 'deck' ? 'Show all cards in scrollable deck' : 'Show single-card focus mode'}
            >
              <LayoutGrid className="w-3 h-3" />
              <span>{viewMode === 'deck' ? 'All' : 'Focus'}</span>
            </button>

            {onUpdateFlashcards && (
              <button
                type="button"
                onClick={() => setIsAddOpen((v) => !v)}
                className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                  isAddOpen
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-slate-100 hover:bg-slate-200 dark:bg-neutral-900 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-300 border-slate-200 dark:border-neutral-800'
                }`}
                title="Create new flashcard"
              >
                {isAddOpen ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              </button>
            )}
          </div>
        </div>

        {/* Difficulty Filter & Sort Dropdown Bar */}
        <div className="bg-white/80 dark:bg-[#0e0f15] border-b border-slate-200 dark:border-neutral-800/80 px-3 py-2 grid grid-cols-2 gap-2 shrink-0">
          <label className="flex flex-col gap-1">
            <span className="text-[10px] font-semibold text-slate-500 dark:text-neutral-400">
              Filter difficulty
            </span>
            <select
              aria-label="Filter flashcards by difficulty level"
              value={difficultyFilter}
              onChange={(e) => setDifficultyFilter(e.target.value as DifficultyFilterOption)}
              className="w-full px-2 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 text-slate-800 dark:text-neutral-200 focus:outline-none focus:border-indigo-500 cursor-pointer"
            >
              <option value="All">All levels ({flashcards.length})</option>
              <option value="Easy">
                Easy ({flashcards.filter((c) => normalizeDifficulty(c.difficulty) === 'Easy').length})
              </option>
              <option value="Medium">
                Medium ({flashcards.filter((c) => normalizeDifficulty(c.difficulty) === 'Medium').length})
              </option>
              <option value="Hard">
                Hard ({flashcards.filter((c) => normalizeDifficulty(c.difficulty) === 'Hard').length})
              </option>
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[10px] font-semibold text-slate-500 dark:text-neutral-400">
              Sort order
            </span>
            <select
              aria-label="Sort flashcards by difficulty order"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value as DifficultySortOption)}
              className="w-full px-2 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 text-slate-800 dark:text-neutral-200 focus:outline-none focus:border-indigo-500 cursor-pointer"
            >
              <option value="default">Default order</option>
              <option value="easy-to-hard">Easy to Hard</option>
              <option value="hard-to-easy">Hard to Easy</option>
            </select>
          </label>
        </div>

        {/* Inline Add Flashcard Form */}
        {isAddOpen && onUpdateFlashcards && (
          <form
            onSubmit={handleCreateCard}
            className="bg-slate-100/90 dark:bg-[#12131c] border-b border-slate-200 dark:border-neutral-800 p-3 space-y-2 shrink-0"
          >
            <input
              type="text"
              value={newQuestion}
              onChange={(e) => setNewQuestion(e.target.value)}
              placeholder="Front question..."
              required
              className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-indigo-500"
            />
            <textarea
              rows={2}
              value={newAnswer}
              onChange={(e) => setNewAnswer(e.target.value)}
              placeholder="Back answer..."
              required
              className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-indigo-500 resize-none"
            />
            <div className="flex items-center gap-2">
              <select
                value={newDifficulty}
                onChange={(e) => setNewDifficulty(e.target.value as 'Easy' | 'Medium' | 'Hard')}
                aria-label="New flashcard difficulty"
                className="px-2 py-1.5 rounded-lg text-xs bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 text-slate-800 dark:text-neutral-200 focus:outline-none"
              >
                <option value="Easy">Easy</option>
                <option value="Medium">Medium</option>
                <option value="Hard">Hard</option>
              </select>
              <input
                type="text"
                value={newTopic}
                onChange={(e) => setNewTopic(e.target.value)}
                placeholder="Topic (optional)"
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg text-xs bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer transition-colors shrink-0"
              >
                Add
              </button>
            </div>
          </form>
        )}

        {/* Main Deck Body */}
        <div className="flex-1 overflow-y-auto custom-scrollbar p-3 space-y-3 min-h-0">
          {visibleCards.length === 0 ? (
            <div className="py-10 px-4 text-center space-y-3">
              <div className="w-10 h-10 rounded-2xl bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 flex items-center justify-center mx-auto text-slate-400 dark:text-neutral-500">
                <Layers className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <p className="text-xs font-semibold text-slate-800 dark:text-neutral-200">
                  {flashcards.length === 0
                    ? 'No flashcards in this deck yet'
                    : `No ${difficultyFilter} flashcards found`}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-neutral-400">
                  {flashcards.length === 0
                    ? 'Generate cards from your active note or create one manually.'
                    : 'Switch difficulty filter to view other cards or add a new card.'}
                </p>
              </div>
              {difficultyFilter !== 'All' && (
                <button
                  type="button"
                  onClick={() => setDifficultyFilter('All')}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer transition-colors"
                >
                  Show All Levels
                </button>
              )}
            </div>
          ) : viewMode === 'deck' && activeCard ? (
            <div className="space-y-3">
              <FlippableFlashcard3D
                key={activeCard.id}
                card={activeCard}
                index={currentIndex}
                total={visibleCards.length}
                isFlipped={isStageFlipped}
                onToggleFlip={() => setIsStageFlipped((f) => !f)}
                onDelete={onUpdateFlashcards ? handleDeleteCard : undefined}
              />

              {/* Prev / Flip / Next Stage Controls */}
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={handlePrevCard}
                  disabled={visibleCards.length <= 1}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-neutral-900 hover:bg-slate-100 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-200 border border-slate-200 dark:border-neutral-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Prev</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsStageFlipped((f) => !f)}
                  className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer transition-colors shadow-xs"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>{isStageFlipped ? 'Show Question' : 'Flip Card'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleNextCard}
                  disabled={visibleCards.length <= 1}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-neutral-900 hover:bg-slate-100 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-200 border border-slate-200 dark:border-neutral-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* SM-2 Recall Rating Controls */}
              <AnimatePresence>
                {onUpdateFlashcards && isStageFlipped && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 4 }}
                    transition={{ duration: 0.18 }}
                    className="rounded-xl border border-slate-200 dark:border-neutral-800 bg-white dark:bg-[#111218] p-2.5 space-y-2"
                  >
                    <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 dark:text-neutral-400">
                      <span>SM-2 recall rating</span>
                      <span>
                        Mastery {activeCard.masteryScore ?? 0}% · Ease {(activeCard.easeFactor ?? 2.5).toFixed(2)}
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {[
                        { label: 'Again', q: 1 as const, hint: '1d', cls: 'bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-300 border-rose-500/30' },
                        { label: 'Hard', q: 3 as const, hint: `${computeSm2Update(activeCard, 3).interval}d`, cls: 'bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/30' },
                        { label: 'Good', q: 4 as const, hint: `${computeSm2Update(activeCard, 4).interval}d`, cls: 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/30' },
                        { label: 'Easy', q: 5 as const, hint: `${computeSm2Update(activeCard, 5).interval}d`, cls: 'bg-sky-500/10 hover:bg-sky-500/20 text-sky-700 dark:text-sky-300 border-sky-500/30' },
                      ].map((btn) => (
                        <button
                          key={btn.label}
                          type="button"
                          onClick={() => handleReviewSm2(activeCard, btn.q)}
                          className={`py-1.5 px-1 rounded-lg border text-center transition-transform active:scale-95 cursor-pointer ${btn.cls}`}
                        >
                          <div className="text-[11px] font-bold">{btn.label}</div>
                          <div className="text-[9px] font-mono opacity-80">{btn.hint}</div>
                        </button>
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <AnimatePresence>
                {sm2Notice && (
                  <motion.div
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="text-center text-[11px] font-mono text-emerald-600 dark:text-emerald-400"
                  >
                    {sm2Notice}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          ) : (
            <div className="space-y-2.5">
              {visibleCards.map((card, idx) => (
                <FlippableFlashcard3D
                  key={card.id}
                  card={card}
                  index={idx}
                  total={visibleCards.length}
                  isFlipped={Boolean(flippedMap[card.id])}
                  onToggleFlip={() => handleToggleListCardFlip(card.id)}
                  compact
                  onDelete={onUpdateFlashcards ? handleDeleteCard : undefined}
                />
              ))}
            </div>
          )}
        </div>

        {/* Footer Action: Generate AI Flashcards from Active Note */}
        {onGenerateFlashcards && (
          <div className="bg-white dark:bg-[#111218] border-t border-slate-200 dark:border-neutral-800/80 px-3 py-2 shrink-0">
            <button
              type="button"
              disabled={isGenerating}
              onClick={onGenerateFlashcards}
              className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <Sparkles className={`w-3.5 h-3.5 ${isGenerating ? 'animate-spin' : ''}`} />
              <span>{isGenerating ? 'Generating Flashcards...' : 'Generate from Current Note'}</span>
            </button>
          </div>
        )}
      </div>
    </MotionConfig>
  );
};
