import { describe, expect, it } from 'vitest';
import { computeSmartPageLayout, type PdfBlockMetric } from '../utils/pdfExport';

describe('computeSmartPageLayout (print-optimized PDF pagination)', () => {
  it('honors explicit manual pagebreak blocks by starting the next block at y=0 on a new page', () => {
    const blocks: PdfBlockMetric[] = [
      { id: 'b1', heightMm: 40 },
      { id: 'pb1', heightMm: 0, isPageBreak: true },
      { id: 'b2', heightMm: 50 },
    ];
    const layout = computeSmartPageLayout(blocks, 240, {
      respectPageBreaks: true,
      avoidBlockSplits: true,
    });

    expect(layout.pagesCount).toBe(2);
    expect(layout.placements).toHaveLength(2);
    expect(layout.placements[0]).toMatchObject({ blockId: 'b1', pageIndex: 0, yMm: 0 });
    expect(layout.placements[1]).toMatchObject({ blockId: 'b2', pageIndex: 1, yMm: 0 });
  });

  it('ignores manual pagebreak blocks when respectPageBreaks is disabled', () => {
    const blocks: PdfBlockMetric[] = [
      { id: 'b1', heightMm: 40 },
      { id: 'pb1', heightMm: 0, isPageBreak: true },
      { id: 'b2', heightMm: 50 },
    ];
    const layout = computeSmartPageLayout(blocks, 240, {
      respectPageBreaks: false,
      avoidBlockSplits: true,
    });

    expect(layout.pagesCount).toBe(1);
    expect(layout.placements[0].pageIndex).toBe(0);
    expect(layout.placements[1].pageIndex).toBe(0);
    expect(layout.placements[1].yMm).toBeGreaterThan(40);
  });

  it('moves an indivisible block to the next page instead of splitting it mid-block', () => {
    const blocks: PdfBlockMetric[] = [
      { id: 'b1', heightMm: 120 },
      { id: 'b2', heightMm: 95 },
      { id: 'table_block', heightMm: 60 },
    ];
    const layout = computeSmartPageLayout(blocks, 240, {
      avoidBlockSplits: true,
      blockGapMm: 4,
    });

    expect(layout.pagesCount).toBe(2);
    expect(layout.placements[0].pageIndex).toBe(0);
    expect(layout.placements[1].pageIndex).toBe(0);
    expect(layout.placements[2]).toMatchObject({
      blockId: 'table_block',
      pageIndex: 1,
      yMm: 0,
      requiresSlice: false,
    });
  });

  it('prevents orphaned headings at the bottom of a page by pushing heading + following content together', () => {
    const blocks: PdfBlockMetric[] = [
      { id: 'intro', heightMm: 205 },
      { id: 'h2_section', heightMm: 14, isHeading: true },
      { id: 'body_after_h2', heightMm: 45 },
    ];
    const layout = computeSmartPageLayout(blocks, 240, {
      avoidBlockSplits: true,
      blockGapMm: 4,
    });

    expect(layout.pagesCount).toBe(2);
    expect(layout.placements[0].pageIndex).toBe(0);
    // Heading must move to page 1 alongside its following body block
    expect(layout.placements[1]).toMatchObject({ blockId: 'h2_section', pageIndex: 1, yMm: 0 });
    expect(layout.placements[2].pageIndex).toBe(1);
  });

  it('flags oversized blocks taller than a single printable page for margin-safe slicing', () => {
    const blocks: PdfBlockMetric[] = [
      { id: 'short_intro', heightMm: 100 },
      { id: 'giant_code_listing', heightMm: 420 },
      { id: 'conclusion', heightMm: 30 },
    ];
    const layout = computeSmartPageLayout(blocks, 240, {
      avoidBlockSplits: true,
    });

    // short_intro on page 0 (>35% full -> giant block starts cleanly on page 1, spans pages 1-2)
    expect(layout.placements[1]).toMatchObject({
      blockId: 'giant_code_listing',
      pageIndex: 1,
      yMm: 0,
      requiresSlice: true,
    });
    expect(layout.pagesCount).toBeGreaterThanOrEqual(3);
  });
});
