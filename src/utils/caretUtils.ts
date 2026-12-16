export interface ClickCaretHint {
  clientX: number;
  clientY: number;
  previewOffset?: number;
  previewRatio?: number;
  previewHeight?: number;
}

/**
 * Synchronously captures where the user clicked inside a preview container
 * BEFORE React unmounts the preview and mounts the editable input/contentEditable.
 */
export function captureClickCaretHint(
  previewRoot: HTMLElement | null,
  clientX: number,
  clientY: number
): ClickCaretHint {
  const hint: ClickCaretHint = { clientX, clientY };
  if (!previewRoot) return hint;

  const rect = previewRoot.getBoundingClientRect();
  if (rect.height > 0) {
    hint.previewHeight = rect.height;
    hint.previewRatio = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
  }

  try {
    let range: Range | null = null;
    if (typeof (document as any).caretRangeFromPoint === 'function') {
      range = (document as any).caretRangeFromPoint(clientX, clientY);
    } else if (typeof (document as any).caretPositionFromPoint === 'function') {
      const pos = (document as any).caretPositionFromPoint(clientX, clientY);
      if (pos?.offsetNode) {
        range = document.createRange();
        range.setStart(pos.offsetNode, pos.offset);
        range.collapse(true);
      }
    }

    if (range && previewRoot.contains(range.startContainer)) {
      const isRootZero = range.startContainer === previewRoot && range.startOffset === 0;
      if (!isRootZero || range.startContainer.nodeType === Node.TEXT_NODE) {
        const preCaret = range.cloneRange();
        preCaret.selectNodeContents(previewRoot);
        preCaret.setEnd(range.startContainer, range.startOffset);
        hint.previewOffset = preCaret.toString().length;
      }
    }
  } catch {
    // Ignore caret hint capture errors
  }

  return hint;
}

function getCaretRangeFromViewportPoint(x: number, y: number): Range | null {
  try {
    if (typeof (document as any).caretRangeFromPoint === 'function') {
      return (document as any).caretRangeFromPoint(x, y);
    }
    if (typeof (document as any).caretPositionFromPoint === 'function') {
      const pos = (document as any).caretPositionFromPoint(x, y);
      if (pos?.offsetNode) {
        const range = document.createRange();
        range.setStart(pos.offsetNode, pos.offset);
        range.collapse(true);
        return range;
      }
    }
  } catch {
    // ignore
  }
  return null;
}

/**
 * Finds the exact character offset within a single Text node closest to (targetX, targetY).
 */
function findClosestCharOffsetInTextNode(
  textNode: Text,
  targetX: number,
  targetY: number
): number {
  const len = textNode.nodeValue?.length ?? 0;
  if (len === 0) return 0;

  const probe = document.createRange();
  let bestOffset = 0;
  let bestScore = Number.POSITIVE_INFINITY;

  // Step through characters on lines close to targetY (text nodes in paragraphs are typically short)
  // For very long single text nodes (> 400 chars), sample every ~8 chars first to narrow window.
  let startIdx = 0;
  let endIdx = len;

  if (len > 400) {
    let coarseBest = 0;
    let coarseScore = Number.POSITIVE_INFINITY;
    for (let i = 0; i < len; i += 12) {
      probe.setStart(textNode, i);
      probe.setEnd(textNode, Math.min(len, i + 1));
      const rects = probe.getClientRects();
      for (let r = 0; r < rects.length; r++) {
        const rect = rects[r];
        const dy = targetY < rect.top ? rect.top - targetY : targetY > rect.bottom ? targetY - rect.bottom : 0;
        const cx = (rect.left + rect.right) / 2;
        const dx = Math.abs(targetX - cx);
        const score = dy * 100 + dx;
        if (score < coarseScore) {
          coarseScore = score;
          coarseBest = i;
        }
      }
    }
    startIdx = Math.max(0, coarseBest - 24);
    endIdx = Math.min(len, coarseBest + 24);
  }

  for (let i = startIdx; i < endIdx; i++) {
    probe.setStart(textNode, i);
    probe.setEnd(textNode, i + 1);
    const rects = probe.getClientRects();
    for (let r = 0; r < rects.length; r++) {
      const rect = rects[r];
      const dy = targetY < rect.top ? rect.top - targetY : targetY > rect.bottom ? targetY - rect.bottom : 0;

      // Score left edge (before char i) and right edge (after char i)
      const leftDist = Math.abs(targetX - rect.left);
      const leftScore = dy * 1000 + leftDist;
      if (leftScore < bestScore) {
        bestScore = leftScore;
        bestOffset = i;
      }

      const rightDist = Math.abs(targetX - rect.right);
      const rightScore = dy * 1000 + rightDist;
      if (rightScore < bestScore) {
        bestScore = rightScore;
        bestOffset = i + 1;
      }
    }
  }

  return bestOffset;
}

/**
 * Places the caret inside a contentEditable element at the exact clicked location,
 * avoiding the Chromium fallback bug where hitting container padding snaps to (el, 0).
 */
export function placeCaretInContentEditable(
  inputEl: HTMLElement,
  hint?: ClickCaretHint
): void {
  inputEl.focus({ preventScroll: true });

  const sel = window.getSelection();
  if (!sel) return;

  if (hint && typeof hint.clientX === 'number' && typeof hint.clientY === 'number') {
    const inputRect = inputEl.getBoundingClientRect();
    const heightDiff =
      typeof hint.previewHeight === 'number' ? Math.abs(inputRect.height - hint.previewHeight) : 0;

    // 1. Direct browser caretRangeFromPoint — ONLY trust if it hits a real Text node,
    //    layout height didn't shift noticeably, AND horizontal position matches the click
    //    (prevents Chromium snapping mid-word when clicking past the right edge of a line).
    if (heightDiff <= 24) {
      const directRange = getCaretRangeFromViewportPoint(hint.clientX, hint.clientY);
      if (
        directRange &&
        directRange.startContainer.nodeType === Node.TEXT_NODE &&
        inputEl.contains(directRange.startContainer)
      ) {
        const rangeRect = directRange.getBoundingClientRect();
        const isVerticallyClose = rangeRect.height === 0 || Math.abs(rangeRect.top - hint.clientY) <= 42;
        const textNode = directRange.startContainer as Text;
        const isAtTextEnd = directRange.startOffset >= (textNode.nodeValue?.length ?? 0);
        const clickedFarRightOfCaret = rangeRect.width >= 0 && hint.clientX > rangeRect.right + 12 && !isAtTextEnd;

        if (isVerticallyClose && !clickedFarRightOfCaret) {
          try {
            sel.removeAllRanges();
            sel.addRange(directRange);
            return;
          } catch {
            // fall through to geometric search
          }
        }
      }
    }

    // 2. Geometric nearest line/character search across all editable Text nodes inside inputEl
    const targetY =
      heightDiff > 24 && typeof hint.previewRatio === 'number' && inputRect.height > 0
        ? inputRect.top + hint.previewRatio * inputRect.height
        : hint.clientY;
    const clampedTargetY = Math.max(inputRect.top, Math.min(inputRect.bottom, targetY));

    const walker = document.createTreeWalker(inputEl, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue || node.nodeValue.length === 0) return NodeFilter.FILTER_REJECT;
        const parentEl = node.parentElement;
        if (!parentEl) return NodeFilter.FILTER_REJECT;
        if (parentEl.closest('[contenteditable="false"]')) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });

    let bestNode: Text | null = null;
    let bestLineScore = Number.POSITIVE_INFINITY;
    const probe = document.createRange();

    let current = walker.nextNode() as Text | null;
    while (current) {
      probe.selectNodeContents(current);
      const rects = probe.getClientRects();
      for (let r = 0; r < rects.length; r++) {
        const rect = rects[r];
        if (rect.width === 0 && rect.height === 0) continue;
        const dy =
          clampedTargetY < rect.top
            ? rect.top - clampedTargetY
            : clampedTargetY > rect.bottom
            ? clampedTargetY - rect.bottom
            : 0;
        const dx =
          hint.clientX < rect.left
            ? rect.left - hint.clientX
            : hint.clientX > rect.right
            ? hint.clientX - rect.right
            : 0;
        const score = dy * 1000 + dx;
        if (score < bestLineScore) {
          bestLineScore = score;
          bestNode = current;
        }
      }
      current = walker.nextNode() as Text | null;
    }

    if (bestNode) {
      const charOffset = findClosestCharOffsetInTextNode(bestNode, hint.clientX, clampedTargetY);
      try {
        const range = document.createRange();
        range.setStart(bestNode, charOffset);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
        return;
      } catch {
        // fall through
      }
    }

    // 3. Fallback by captured preview character offset if no text rects were usable
    if (typeof hint.previewOffset === 'number' && hint.previewOffset > 0) {
      let remaining = hint.previewOffset;
      const offsetWalker = document.createTreeWalker(inputEl, NodeFilter.SHOW_TEXT);
      let node = offsetWalker.nextNode() as Text | null;
      let lastNode: Text | null = null;
      while (node) {
        lastNode = node;
        const nodeLen = node.nodeValue?.length ?? 0;
        if (remaining <= nodeLen) {
          try {
            const range = document.createRange();
            range.setStart(node, remaining);
            range.collapse(true);
            sel.removeAllRanges();
            sel.addRange(range);
            return;
          } catch {
            break;
          }
        }
        remaining -= nodeLen;
        node = offsetWalker.nextNode() as Text | null;
      }
      if (lastNode) {
        try {
          const range = document.createRange();
          range.setStart(lastNode, lastNode.nodeValue?.length ?? 0);
          range.collapse(true);
          sel.removeAllRanges();
          sel.addRange(range);
          return;
        } catch {
          // ignore
        }
      }
    }
  }

  // Final fallback: end of block if no selection currently inside inputEl
  if (sel.rangeCount === 0 || !inputEl.contains(sel.anchorNode)) {
    try {
      const range = document.createRange();
      range.selectNodeContents(inputEl);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
    } catch {
      // ignore
    }
  }
}

/**
 * Places the caret inside a textarea using captured preview offset or vertical ratio.
 */
export function placeCaretInTextarea(
  textarea: HTMLTextAreaElement,
  hint?: ClickCaretHint
): void {
  textarea.focus({ preventScroll: true });
  const textLen = textarea.value.length;
  if (textLen === 0) return;

  let targetOffset: number | null = null;

  if (typeof hint?.previewOffset === 'number') {
    targetOffset = Math.max(0, Math.min(textLen, hint.previewOffset));
  } else if (typeof hint?.previewRatio === 'number') {
    const lines = textarea.value.split('\n');
    const approxLineIdx = Math.min(
      lines.length - 1,
      Math.max(0, Math.floor(hint.previewRatio * lines.length))
    );
    let offset = 0;
    for (let i = 0; i < approxLineIdx; i++) {
      offset += lines[i].length + 1;
    }
    if (hint.clientX !== undefined) {
      const rect = textarea.getBoundingClientRect();
      const relX = rect.width > 0 ? Math.max(0, Math.min(1, (hint.clientX - rect.left) / rect.width)) : 0;
      offset += Math.round(relX * (lines[approxLineIdx]?.length || 0));
    }
    targetOffset = Math.max(0, Math.min(textLen, offset));
  }

  if (targetOffset !== null) {
    try {
      textarea.setSelectionRange(targetOffset, targetOffset);
    } catch {
      // ignore
    }
  }
}
