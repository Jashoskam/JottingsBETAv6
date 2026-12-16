import { describe, it, expect } from 'vitest';
import {
  sanitizeSafeUrl,
  sanitizeRichHtml,
  sanitizeMathOrSvgHtml,
} from '../utils/htmlSanitizer';

describe('htmlSanitizer', () => {
  it('blocks dangerous URL schemes while allowing safe links and optional data images', () => {
    expect(sanitizeSafeUrl('javascript:alert(1)')).toBe('');
    expect(sanitizeSafeUrl('  JaVaScRiPt:alert(document.cookie)')).toBe('');
    expect(sanitizeSafeUrl('vbscript:msgbox(1)')).toBe('');
    expect(sanitizeSafeUrl('data:text/html,<script>alert(1)</script>')).toBe('');
    expect(sanitizeSafeUrl('data:image/png;base64,iVBORw0KGgo=')).toBe('');
    expect(sanitizeSafeUrl('data:image/png;base64,iVBORw0KGgo=', { allowDataImage: true })).toBe(
      'data:image/png;base64,iVBORw0KGgo='
    );
    expect(sanitizeSafeUrl('https://jottinglabs.app/docs')).toBe('https://jottinglabs.app/docs');
    expect(sanitizeSafeUrl('/workspaces/123')).toBe('/workspaces/123');
    expect(sanitizeSafeUrl('#heading-1')).toBe('#heading-1');
  });

  it('strips scripts, iframes, and inline event handlers from rich HTML while keeping KaTeX spans', () => {
    const dirty =
      '<p>Formula <span class="katex" data-latex="x^2">x<sup>2</sup></span>' +
      '<img src="x" onerror="alert(1)" />' +
      '<script>fetch("/steal")</script>' +
      '<a href="javascript:alert(2)">click</a></p>';

    const clean = sanitizeRichHtml(dirty);
    expect(clean).not.toContain('<script');
    expect(clean).not.toContain('onerror');
    expect(clean).not.toContain('javascript:');
    expect(clean).toContain('data-latex="x^2"');
    expect(clean).toContain('<sup>2</sup>');
  });

  it('sanitizes KaTeX MathML and SVG output safely', () => {
    const mathHtml =
      '<span class="katex-display"><math><mrow><mi>E</mi><mo>=</mo><mi>m</mi><msup><mi>c</mi><mn>2</mn></msup></mrow></math><script>alert(9)</script></span>';
    const clean = sanitizeMathOrSvgHtml(mathHtml);
    expect(clean).not.toContain('<script');
    expect(clean).toContain('<math>');
    expect(clean).toContain('<msup>');
  });
});
