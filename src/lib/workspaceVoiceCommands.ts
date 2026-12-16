import { JotDocument, Workspace } from '../types';

export type VoiceFeedbackStyle = 'chimes' | 'spoken' | 'silent';

export type WorkspaceVoiceCommand =
  | { type: 'sidebar-left'; open: boolean | 'toggle'; label: string; spoken: string }
  | { type: 'sidebar-right'; open: boolean | 'toggle'; label: string; spoken: string }
  | { type: 'panels-all'; open: boolean; label: string; spoken: string }
  | {
      type: 'switch-tool';
      tool: 'chat' | 'code' | 'flashcards' | 'outline' | 'simulator' | 'graph';
      label: string;
      spoken: string;
    }
  | {
      type: 'switch-view';
      view: 'edit' | 'reading' | 'mindmap' | 'graph';
      label: string;
      spoken: string;
    }
  | { type: 'theme'; mode: 'dark' | 'light' | 'toggle'; label: string; spoken: string }
  | { type: 'new-note'; title?: string; label: string; spoken: string }
  | { type: 'open-note'; docId: string; docTitle: string; label: string; spoken: string }
  | { type: 'switch-workspace'; workspaceId: string; workspaceName: string; label: string; spoken: string }
  | { type: 'tab-nav'; direction: 'next' | 'prev' | 'close'; label: string; spoken: string }
  | { type: 'undo'; label: string; spoken: string }
  | { type: 'redo'; label: string; spoken: string }
  | {
      type: 'insert-block';
      blockType: 'heading' | 'todo' | 'code' | 'quote' | 'callout';
      text: string;
      label: string;
      spoken: string;
    }
  | { type: 'scroll'; direction: 'top' | 'bottom'; label: string; spoken: string }
  | { type: 'open-modal'; modal: 'settings' | 'shortcuts'; label: string; spoken: string }
  | { type: 'voice-control'; action: 'pause' | 'stop' | 'close'; label: string; spoken: string };

export interface VoiceCommandParseContext {
  documents: JotDocument[];
  workspaces: Workspace[];
  activeDocumentId?: string | null;
}

function normalizeForMatch(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function scoreNameMatch(query: string, candidate: string): number {
  const q = normalizeForMatch(query);
  const c = normalizeForMatch(candidate);
  if (!q || !c) return 0;
  if (c === q) return 100;
  if (c.startsWith(q)) return 85;
  if (c.includes(q)) return 72;
  const qTokens = q.split(' ').filter((t) => t.length >= 2);
  if (qTokens.length === 0) return 0;
  let hits = 0;
  for (const tok of qTokens) {
    if (c.includes(tok)) hits += 1;
  }
  return hits > 0 ? Math.round((hits / qTokens.length) * 65) : 0;
}

/**
 * Parses natural spoken utterances into real workspace actions while avoiding
 * false positives during normal prose dictation.
 */
export function parseWorkspaceVoiceCommand(
  rawText: string,
  ctx: VoiceCommandParseContext
): WorkspaceVoiceCommand | null {
  const cleaned = rawText
    .trim()
    .replace(/^(hey\s+workspace|workspace|please|can\s+you|could\s+you)\s+/i, '')
    .replace(/[.!?]+$/, '')
    .trim();

  if (!cleaned) return null;
  const lower = cleaned.toLowerCase();

  // Only match long utterances if they start with an explicit command verb
  const wordCount = lower.split(/\s+/).filter(Boolean).length;
  const startsWithActionVerb =
    /^(open|close|hide|show|toggle|collapse|expand|switch|go\s+to|new|create|add|insert|undo|redo|next|previous|prev|scroll|dark|light|reading|edit|graph|mind\s*map|stop|pause)\b/.test(
      lower
    );
  if (wordCount > 10 && !startsWithActionVerb) {
    return null;
  }

  // 1. Voice self-control
  if (/^(stop\s+listening|stop\s+recording|stop\s+dictating)$/.test(lower)) {
    return { type: 'voice-control', action: 'stop', label: 'Stopped listening', spoken: 'Stopped listening' };
  }
  if (/^(pause\s+listening|pause\s+recording|pause\s+dictation|pause\s+voice)$/.test(lower)) {
    return { type: 'voice-control', action: 'pause', label: 'Paused listening', spoken: 'Paused' };
  }
  if (/^(close\s+voice|hide\s+voice|close\s+voice\s+capture|dismiss\s+voice)$/.test(lower)) {
    return { type: 'voice-control', action: 'close', label: 'Closed voice capture', spoken: 'Closing voice capture' };
  }

  // 2. Sidebars & Panels
  if (/^(hide\s+(all\s+)?(sidebars|panels)|close\s+(all\s+)?(sidebars|panels)|focus\s+view|zen\s+view|full\s+screen\s+editor)$/.test(lower)) {
    return { type: 'panels-all', open: false, label: 'Collapsed all sidebars', spoken: 'Sidebars hidden' };
  }
  if (/^(show\s+(all\s+)?(sidebars|panels)|open\s+(all\s+)?(sidebars|panels))$/.test(lower)) {
    return { type: 'panels-all', open: true, label: 'Opened both sidebars', spoken: 'Sidebars opened' };
  }

  if (/^(open|show|expand)\s+(the\s+)?(left\s+)?(sidebar|file\s*tree|files|explorer|navigation|nav)$/.test(lower)) {
    return { type: 'sidebar-left', open: true, label: 'Opened left sidebar', spoken: 'Sidebar opened' };
  }
  if (/^(close|hide|collapse)\s+(the\s+)?(left\s+)?(sidebar|file\s*tree|files|explorer|navigation|nav)$/.test(lower)) {
    return { type: 'sidebar-left', open: false, label: 'Closed left sidebar', spoken: 'Sidebar closed' };
  }
  if (/^toggle\s+(the\s+)?(left\s+)?(sidebar|files)$/.test(lower)) {
    return { type: 'sidebar-left', open: 'toggle', label: 'Toggled left sidebar', spoken: 'Sidebar toggled' };
  }

  if (/^(open|show|expand)\s+(the\s+)?(right\s+)?(panel|sidebar|studio|tools|inspector)$/.test(lower)) {
    return { type: 'sidebar-right', open: true, label: 'Opened right studio panel', spoken: 'Tools panel opened' };
  }
  if (/^(close|hide|collapse)\s+(the\s+)?(right\s+)?(panel|studio|tools|inspector)$/.test(lower)) {
    return { type: 'sidebar-right', open: false, label: 'Closed right studio panel', spoken: 'Tools panel closed' };
  }
  if (/^toggle\s+(the\s+)?(right\s+)?(panel|studio|tools)$/.test(lower)) {
    return { type: 'sidebar-right', open: 'toggle', label: 'Toggled studio panel', spoken: 'Tools panel toggled' };
  }

  // 3. Switch Right Studio Tools
  if (/^(open|show|switch\s+to|go\s+to)\s+(the\s+)?(flash\s*cards?|study\s+cards?|deck)$/.test(lower)) {
    return { type: 'switch-tool', tool: 'flashcards', label: 'Switched to Flashcards', spoken: 'Flashcards opened' };
  }
  if (/^(open|show|switch\s+to|go\s+to)\s+(the\s+)?(code|code\s+runner|compiler|terminal|sandbox)$/.test(lower)) {
    return { type: 'switch-tool', tool: 'code', label: 'Switched to Code Runner', spoken: 'Code runner opened' };
  }
  if (/^(open|show|switch\s+to|go\s+to)\s+(the\s+)?(outline|table\s+of\s+contents|headings)$/.test(lower)) {
    return { type: 'switch-tool', tool: 'outline', label: 'Switched to Outline', spoken: 'Outline opened' };
  }
  if (/^(open|show|switch\s+to|go\s+to)\s+(the\s+)?(chat|assistant|ai\s+chat|ai\s+assistant)$/.test(lower)) {
    return { type: 'switch-tool', tool: 'chat', label: 'Switched to Assistant', spoken: 'Assistant opened' };
  }
  if (/^(open|show|switch\s+to|go\s+to)\s+(the\s+)?(simulator|circuit\s+simulator|circuits)$/.test(lower)) {
    return { type: 'switch-tool', tool: 'simulator', label: 'Switched to Simulator', spoken: 'Simulator opened' };
  }
  if (/^(open|show|switch\s+to|go\s+to)\s+(the\s+)?(back\s*links?|local\s+graph|links)$/.test(lower)) {
    return { type: 'switch-tool', tool: 'graph', label: 'Switched to Backlinks & Graph', spoken: 'Backlinks opened' };
  }

  // 4. Switch Views & Theme
  if (/^((switch\s+to|open|enter|enable)\s+)?(reading\s+mode|reading\s+view|reader\s+mode|preview\s+mode|preview\s+note)$/.test(lower)) {
    return { type: 'switch-view', view: 'reading', label: 'Switched to Reading view', spoken: 'Reading view' };
  }
  if (/^((switch\s+to|open|enter|back\s+to)\s+)?(edit\s+mode|editor\s+mode|editor|editing)$/.test(lower)) {
    return { type: 'switch-view', view: 'edit', label: 'Switched to Editor view', spoken: 'Editor view' };
  }
  if (/^((switch\s+to|open|show)\s+)?(knowledge\s+graph|graph\s+view|graph)$/.test(lower)) {
    return { type: 'switch-view', view: 'graph', label: 'Opened Knowledge Graph', spoken: 'Knowledge graph opened' };
  }
  if (/^((switch\s+to|open|show)\s+)?(mind\s*map|mind\s*map\s+view|canvas\s+view)$/.test(lower)) {
    return { type: 'switch-view', view: 'mindmap', label: 'Opened Mindmap view', spoken: 'Mindmap opened' };
  }

  if (/^((switch\s+to|enable|turn\s+on)\s+)?dark\s+(mode|theme)$/.test(lower)) {
    return { type: 'theme', mode: 'dark', label: 'Switched to Dark theme', spoken: 'Dark theme' };
  }
  if (/^((switch\s+to|enable|turn\s+on)\s+)?light\s+(mode|theme)$/.test(lower)) {
    return { type: 'theme', mode: 'light', label: 'Switched to Light theme', spoken: 'Light theme' };
  }
  if (/^(toggle|switch)\s+(the\s+)?theme$/.test(lower)) {
    return { type: 'theme', mode: 'toggle', label: 'Toggled workspace theme', spoken: 'Theme switched' };
  }

  // 5. Undo / Redo / Scroll / Tabs / Modals
  if (/^(undo|undo\s+that|undo\s+last(\s+change)?)$/.test(lower)) {
    return { type: 'undo', label: 'Undid last change', spoken: 'Undone' };
  }
  if (/^(redo|redo\s+that|redo\s+last(\s+change)?)$/.test(lower)) {
    return { type: 'redo', label: 'Redid last change', spoken: 'Redone' };
  }
  if (/^(scroll\s+(to\s+)?(the\s+)?top|go\s+to\s+top)$/.test(lower)) {
    return { type: 'scroll', direction: 'top', label: 'Scrolled to top', spoken: 'Top of note' };
  }
  if (/^(scroll\s+(to\s+)?(the\s+)?bottom|go\s+to\s+bottom)$/.test(lower)) {
    return { type: 'scroll', direction: 'bottom', label: 'Scrolled to bottom', spoken: 'Bottom of note' };
  }
  if (/^(next\s+tab|switch\s+to\s+next\s+tab)$/.test(lower)) {
    return { type: 'tab-nav', direction: 'next', label: 'Switched to next tab', spoken: 'Next tab' };
  }
  if (/^(previous\s+tab|prev\s+tab|last\s+tab)$/.test(lower)) {
    return { type: 'tab-nav', direction: 'prev', label: 'Switched to previous tab', spoken: 'Previous tab' };
  }
  if (/^(close\s+(this\s+|current\s+)?tab)$/.test(lower)) {
    return { type: 'tab-nav', direction: 'close', label: 'Closed active tab', spoken: 'Tab closed' };
  }
  if (/^(open|show)\s+(the\s+)?(settings|preferences|account\s+settings)$/.test(lower)) {
    return { type: 'open-modal', modal: 'settings', label: 'Opened Settings', spoken: 'Settings opened' };
  }
  if (/^(open|show)\s+(the\s+)?(shortcuts|keyboard\s+shortcuts|hotkeys)$/.test(lower)) {
    return { type: 'open-modal', modal: 'shortcuts', label: 'Opened Keyboard Shortcuts', spoken: 'Shortcuts opened' };
  }

  // 6. Create New Note (with optional spoken title)
  const newNoteMatch = cleaned.match(
    /^(?:new|create(?:\s+a)?(?:\s+new)?)\s+(?:note|jotting|document|page)(?:\s+(?:called|titled|named|about))?(?:\s+(.+))?$/i
  );
  if (newNoteMatch) {
    const rawTitle = (newNoteMatch[1] || '').trim();
    const formattedTitle = rawTitle
      ? rawTitle.charAt(0).toUpperCase() + rawTitle.slice(1)
      : undefined;
    return {
      type: 'new-note',
      title: formattedTitle,
      label: formattedTitle ? `Created note “${formattedTitle}”` : 'Created new note',
      spoken: formattedTitle ? `Created ${formattedTitle}` : 'New note created',
    };
  }

  // 7. Insert Structured Blocks into Active Note
  const todoMatch = cleaned.match(/^(?:add|insert|create|new)\s+(?:a\s+)?(?:to-?do|task|checklist\s+item)(?:\s+(.+))?$/i);
  if (todoMatch) {
    const body = (todoMatch[1] || '').trim();
    const text = body ? body.charAt(0).toUpperCase() + body.slice(1) : '';
    return {
      type: 'insert-block',
      blockType: 'todo',
      text,
      label: text ? `Added to-do: ${text}` : 'Added to-do block',
      spoken: text ? 'Task added' : 'To-do block added',
    };
  }

  const headingMatch = cleaned.match(/^(?:add|insert|create)\s+(?:a\s+)?(?:section\s+)?heading(?:\s+(.+))?$/i);
  if (headingMatch) {
    const body = (headingMatch[1] || '').trim();
    const text = body ? body.charAt(0).toUpperCase() + body.slice(1) : '';
    return {
      type: 'insert-block',
      blockType: 'heading',
      text,
      label: text ? `Inserted heading: ${text}` : 'Inserted heading block',
      spoken: 'Heading added',
    };
  }

  if (/^(add|insert|create)\s+(a\s+)?code\s+block$/i.test(cleaned)) {
    return {
      type: 'insert-block',
      blockType: 'code',
      text: '',
      label: 'Inserted code block',
      spoken: 'Code block added',
    };
  }

  const quoteMatch = cleaned.match(/^(?:add|insert|create)\s+(?:a\s+)?quote(?:\s+(.+))?$/i);
  if (quoteMatch) {
    const body = (quoteMatch[1] || '').trim();
    const text = body ? body.charAt(0).toUpperCase() + body.slice(1) : '';
    return {
      type: 'insert-block',
      blockType: 'quote',
      text,
      label: text ? `Inserted quote` : 'Inserted quote block',
      spoken: 'Quote added',
    };
  }

  const calloutMatch = cleaned.match(/^(?:add|insert|create)\s+(?:a\s+)?callout(?:\s+(.+))?$/i);
  if (calloutMatch) {
    const body = (calloutMatch[1] || '').trim();
    const text = body ? body.charAt(0).toUpperCase() + body.slice(1) : '';
    return {
      type: 'insert-block',
      blockType: 'callout',
      text,
      label: text ? `Inserted callout` : 'Inserted callout block',
      spoken: 'Callout added',
    };
  }

  // 8. Switch Workspace by Name (fuzzy match against real workspaces)
  const wsMatch = cleaned.match(/^(?:switch\s+to|open|go\s+to)\s+(?:the\s+)?workspace\s+(.+)$/i);
  if (wsMatch && wsMatch[1]) {
    const query = wsMatch[1].trim();
    let bestWs: Workspace | null = null;
    let bestScore = 0;
    for (const ws of ctx.workspaces) {
      const s = scoreNameMatch(query, ws.name);
      if (s > bestScore) {
        bestScore = s;
        bestWs = ws;
      }
    }
    if (bestWs && bestScore >= 45) {
      return {
        type: 'switch-workspace',
        workspaceId: bestWs.id,
        workspaceName: bestWs.name,
        label: `Switched workspace to “${bestWs.name}”`,
        spoken: `Workspace ${bestWs.name}`,
      };
    }
  }

  // 9. Open Existing Note by Name (fuzzy match against real notes)
  const openNoteMatch = cleaned.match(
    /^(?:open|switch\s+to|go\s+to)\s+(?:the\s+)?(?:note|jotting|document|file)?\s*(.+)$/i
  );
  if (openNoteMatch && openNoteMatch[1]) {
    const query = openNoteMatch[1].trim();
    if (query.length >= 2) {
      let bestDoc: JotDocument | null = null;
      let bestScore = 0;
      for (const doc of ctx.documents) {
        if (doc.isDeleted) continue;
        const s = scoreNameMatch(query, doc.title || '');
        if (s > bestScore) {
          bestScore = s;
          bestDoc = doc;
        }
      }
      if (bestDoc && bestScore >= 52) {
        return {
          type: 'open-note',
          docId: bestDoc.id,
          docTitle: bestDoc.title || 'Untitled',
          label: `Opened “${bestDoc.title || 'Untitled'}”`,
          spoken: `Opened ${bestDoc.title || 'note'}`,
        };
      }
    }
  }

  return null;
}

// --- Crisp Tactile Web Audio Studio Micro-Chimes & Warm Local Voice Confirmation ---

let sharedChimeCtx: AudioContext | null = null;

function getChimeAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedChimeCtx) {
    sharedChimeCtx = new Ctor();
  }
  if (sharedChimeCtx.state === 'suspended') {
    void sharedChimeCtx.resume();
  }
  return sharedChimeCtx;
}

export function playVoiceStudioChime(kind: 'start' | 'command' | 'stop'): void {
  const ctx = getChimeAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const notes =
      kind === 'start'
        ? [523.25, 659.25] // C5 -> E5 soft rising ready chime
        : kind === 'command'
        ? [587.33, 880.0] // D5 -> A5 crisp confirmation
        : [523.25, 392.0]; // C5 -> G4 gentle settling tone

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const t0 = now + idx * 0.065;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.065, t0 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.19);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.21);
    });
  } catch {
    // ignore audio playback restrictions
  }
}

export function speakVoiceConfirmation(text: string): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    const synth = window.speechSynthesis;
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    // Warm, calm, natural vocal tonality
    utterance.rate = 1.04;
    utterance.pitch = 0.98;
    utterance.volume = 0.78;
    const voices = synth.getVoices();
    const preferred =
      voices.find(
        (v) =>
          /en[-_](US|GB)/i.test(v.lang) &&
          /natural|samantha|ava|aria|allison|serena|google us english/i.test(v.name)
      ) || voices.find((v) => /^en/i.test(v.lang));
    if (preferred) utterance.voice = preferred;
    synth.speak(utterance);
  } catch {
    // ignore speech synthesis restrictions
  }
}
